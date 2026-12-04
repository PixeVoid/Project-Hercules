// Concrete storage / queue / sender for shared/pushCore.js.
//  - Production: Upstash Redis (REST), Upstash QStash (delayed HTTP calls), web-push (VAPID).
//  - Dev and tests: in-memory store and setTimeout queue.
import { createPush, verifyQstash } from './pushCore.js';

// ---------- storage ----------
export function memoryStore() {
  const m = new Map();
  return {
    name: 'memory',
    async get(k) {
      const e = m.get(k);
      if (!e) return null;
      if (e.exp && e.exp < Date.now()) return m.delete(k) && null;
      return e.val;
    },
    async set(k, val, ttlSec) {
      m.set(k, { val: JSON.parse(JSON.stringify(val)), exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 });
    },
    async del(k) {
      m.delete(k);
    },
  };
}

export function upstashStore(env) {
  const url = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '').replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  const cmd = async (args) => {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || `Redis HTTP ${r.status}`);
    return d.result;
  };
  return {
    name: 'upstash',
    async get(k) {
      const v = await cmd(['GET', k]);
      return v ? JSON.parse(v) : null;
    },
    async set(k, val, ttlSec) {
      await cmd(ttlSec ? ['SET', k, JSON.stringify(val), 'EX', String(Math.floor(ttlSec))] : ['SET', k, JSON.stringify(val)]);
    },
    async del(k) {
      await cmd(['DEL', k]);
    },
  };
}

// ---------- queue ----------
function publicBase(env) {
  const b = env.PUBLIC_BASE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) || (env.VERCEL_URL && `https://${env.VERCEL_URL}`);
  return b ? b.replace(/\/+$/, '') : null;
}

export function qstashQueue(env) {
  const base = (env.QSTASH_URL || 'https://qstash.upstash.io').replace(/\/+$/, '');
  return {
    name: 'qstash',
    async publish(path, payload, notBeforeSec) {
      const dest = publicBase(env);
      if (!dest) throw new Error('PUBLIC_BASE_URL is not set');
      const r = await fetch(`${base}/v2/publish/${dest}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.QSTASH_TOKEN}`, 'content-type': 'application/json', 'Upstash-Not-Before': String(notBeforeSec), 'Upstash-Retries': '3' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error(`QStash HTTP ${r.status}: ${(await r.text()).slice(0, 120)}`);
    },
    async verify(rawBody, headers) {
      return verifyQstash(rawBody, headers['upstash-signature'], [env.QSTASH_CURRENT_SIGNING_KEY, env.QSTASH_NEXT_SIGNING_KEY]);
    },
  };
}

/** Dev/test queue: fires through `fireFn(rawBody, headers)` after the delay (only while the process lives). */
export function memoryQueue() {
  const q = { name: 'memory', fireFn: null, timers: new Set(), log: [] };
  q.publish = async (path, payload, notBeforeSec) => {
    q.log.push({ path, payload, notBeforeSec });
    const delay = Math.max(0, notBeforeSec * 1000 - Date.now());
    const t = setTimeout(() => {
      q.timers.delete(t);
      q.fireFn?.(JSON.stringify(payload), { 'x-local-queue': 'ok' }).catch((e) => console.warn('[push] local fire failed:', e.message));
    }, Math.min(delay, 2 ** 31 - 1));
    t.unref?.();
    q.timers.add(t);
  };
  q.verify = async (_raw, headers) => headers['x-local-queue'] === 'ok';
  return q;
}

// ---------- sender ----------
export function webPushSender(env) {
  let wp;
  return {
    async send(subscription, payload) {
      if (!wp) {
        const mod = await import('web-push');
        wp = mod.default || mod;
      }
      wp.setVapidDetails(env.VAPID_SUBJECT || 'mailto:admin@example.com', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
      await wp.sendNotification(subscription, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
    },
  };
}

// ---------- assembly ----------
let cached;
export function getPush(env = process.env) {
  if (cached) return cached;
  const haveRedis = !!((env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL) && (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN));
  const haveQstash = !!(env.QSTASH_TOKEN && env.QSTASH_CURRENT_SIGNING_KEY);
  const store = haveRedis ? upstashStore(env) : memoryStore();
  const queue = haveQstash ? qstashQueue(env) : memoryQueue();
  const push = createPush({ env, store, queue, sender: webPushSender(env) });
  if (queue.name === 'memory') queue.fireFn = (raw, headers) => push.fire(raw, headers);
  cached = push;
  return push;
}

/** Shared HTTP dispatcher for api/push/[action].js and the Vite dev server. */
export async function handlePush(action, { method, rawBody, headers }, env = process.env) {
  const push = getPush(env);
  if (action === 'config') return push.config();
  if (method !== 'POST') return { status: 405, json: { error: 'POST only' } };
  if (action === 'fire') return push.fire(rawBody, headers);
  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return { status: 400, json: { error: 'bad json' } };
  }
  if (typeof push[action] !== 'function' || action === 'fire' || action === 'config') return { status: 404, json: { error: 'unknown action' } };
  try {
    return await push[action](body);
  } catch (e) {
    console.error('[push]', action, e.message);
    return { status: 500, json: { error: 'server error' } };
  }
}

export { createPush };
