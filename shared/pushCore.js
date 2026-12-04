// Web Push scheduling core. Pure logic: storage, queue and sender are injected (see pushInfra.js),
// so it runs on Vercel (Upstash Redis + QStash + web-push) and in tests/dev (memory + timers).
//
// Flow: the client subscribes (POST subscribe), then schedules items (POST schedule). We store the item
// and ask the queue to call POST fire at the due time. fire sends the Web Push to the phone, which
// shows the notification even when the app is closed.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DEVICE_RE = /^[a-zA-Z0-9-]{16,64}$/;
const KINDS = new Set(['reminder', 'alarm', 'event', 'timer', 'email', 'test']);
const MAX_DELAY_SEC = 6 * 24 * 3600; // QStash free plan allows up to 7 days; longer reminders re-queue themselves
const FIRE_WINDOW_MS = 90 * 1000;

export const ACTIONS = {
  alarm: [
    { action: 'done', title: 'Stop' },
    { action: 'snooze', title: 'Snooze 10 min' },
  ],
  reminder: [
    { action: 'done', title: 'Done' },
    { action: 'snooze', title: 'Snooze 10 min' },
  ],
  event: [
    { action: 'open', title: 'Open' },
    { action: 'snooze', title: 'Snooze 10 min' },
  ],
  timer: [{ action: 'done', title: 'Dismiss' }],
  email: [
    { action: 'open', title: 'Open app' },
    { action: 'done', title: 'Dismiss' },
  ],
  test: [{ action: 'open', title: 'Open app' }],
};

const clip = (v, n) => String(v ?? '').slice(0, n);
const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** Verify an Upstash QStash JWT (HS256) against the raw request body. */
export function verifyQstash(rawBody, signature, keys, now = Date.now()) {
  if (!signature) return false;
  const parts = signature.split('.');
  if (parts.length !== 3) return false;
  const [h, p, s] = parts;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  } catch {
    return false;
  }
  if (claims.iss !== 'Upstash') return false;
  if (claims.exp && claims.exp * 1000 < now) return false;
  if (claims.nbf && claims.nbf * 1000 > now + 60000) return false;
  if (claims.body !== b64url(createHash('sha256').update(rawBody).digest())) return false;
  const sig = Buffer.from(s, 'base64url');
  return keys.filter(Boolean).some((k) => {
    const expect = createHmac('sha256', k).update(`${h}.${p}`).digest();
    return expect.length === sig.length && timingSafeEqual(expect, sig);
  });
}

export function buildPayload(rem, deviceId, key) {
  return {
    title: rem.title,
    body: rem.body,
    tag: `${rem.kind}-${key}`,
    kind: rem.kind,
    url: rem.url || '/',
    at: rem.at,
    timestamp: Date.parse(rem.at) || Date.now(),
    deviceId,
    key,
    actions: rem.actions || ACTIONS[rem.kind] || [],
    requireInteraction: ['reminder', 'alarm', 'timer', 'event'].includes(rem.kind),
    vibrate: rem.kind === 'alarm' ? [600, 200, 600, 200, 600, 200, 600, 200, 600] : rem.kind === 'timer' ? [300, 120, 300, 120, 300] : [160, 80, 160],
  };
}

export function createPush({ env = {}, store, queue, sender, now = () => Date.now() }) {
  const ok = (json = { ok: true }) => ({ status: 200, json });
  const bad = (status, error) => ({ status, json: { error } });
  const validDevice = (id) => typeof id === 'string' && DEVICE_RE.test(id);

  async function publishFire(deviceId, key, v, atMs) {
    const notBefore = Math.floor(Math.min(atMs, now() + MAX_DELAY_SEC * 1000) / 1000);
    await queue.publish('/api/push/fire', { deviceId, key, v }, Math.max(notBefore, Math.floor(now() / 1000)));
  }

  async function saveAndQueue(deviceId, key, fields, prevV = 0) {
    const atMs = Date.parse(fields.at);
    const rem = { ...fields, v: prevV + 1 };
    const ttl = Math.max(3600, Math.min(400 * 86400, Math.ceil((atMs - now()) / 1000) + 2 * 86400));
    await store.set(`rem:${deviceId}:${key}`, rem, ttl);
    await publishFire(deviceId, key, rem.v, atMs);
    return rem;
  }

  return {
    config() {
      return ok({ publicKey: env.VAPID_PUBLIC_KEY || null, push: !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY), scheduler: queue.name, store: store.name });
    },

    async subscribe({ deviceId, subscription }) {
      if (!validDevice(deviceId)) return bad(400, 'bad deviceId');
      if (!subscription?.endpoint || !/^https:\/\//.test(subscription.endpoint) || !subscription.keys?.p256dh || !subscription.keys?.auth) return bad(400, 'bad subscription');
      await store.set(`sub:${deviceId}`, { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth }, createdAt: now() }, 400 * 86400);
      return ok();
    },

    async unsubscribe({ deviceId }) {
      if (!validDevice(deviceId)) return bad(400, 'bad deviceId');
      await store.del(`sub:${deviceId}`);
      return ok();
    },

    async schedule({ deviceId, key, at, title, body, kind = 'reminder', url, actions }) {
      if (!validDevice(deviceId)) return bad(400, 'bad deviceId');
      if (!key || String(key).length > 64) return bad(400, 'bad key');
      if (!KINDS.has(kind)) return bad(400, 'bad kind');
      const atMs = Date.parse(at);
      if (Number.isNaN(atMs)) return bad(400, 'bad time');
      if (!title) return bad(400, 'missing title');
      if (!(await store.get(`sub:${deviceId}`))) return bad(404, 'no subscription for this device');
      const prev = await store.get(`rem:${deviceId}:${key}`);
      const fields = { title: clip(title, 120), body: clip(body, 300), kind, at: new Date(atMs).toISOString(), url: clip(url || '/', 200) };
      if (Array.isArray(actions)) fields.actions = actions.slice(0, 3).map((a) => ({ action: clip(a.action, 20), title: clip(a.title, 30) }));
      const rem = await saveAndQueue(deviceId, String(key), fields, prev?.v || 0);
      return ok({ ok: true, v: rem.v });
    },

    async cancel({ deviceId, key }) {
      if (!validDevice(deviceId) || !key) return bad(400, 'bad request');
      await store.del(`rem:${deviceId}:${key}`); // a queued fire sees the missing record and does nothing
      return ok();
    },

    async snooze({ deviceId, key, minutes = 10, fallback }) {
      if (!validDevice(deviceId) || !key) return bad(400, 'bad request');
      const mins = Math.max(1, Math.min(240, Number(minutes) || 10));
      const prev = await store.get(`rem:${deviceId}:${key}`);
      const base = prev || (fallback && fallback.title ? { title: clip(fallback.title, 120), body: clip(fallback.body, 300), kind: KINDS.has(fallback.kind) ? fallback.kind : 'reminder', url: clip(fallback.url || '/', 200) } : null);
      if (!base) return bad(404, 'nothing to snooze');
      const at = new Date(now() + mins * 60000).toISOString();
      const rem = await saveAndQueue(deviceId, String(key), { ...base, at, body: base.body }, prev?.v || 0);
      return ok({ ok: true, at, v: rem.v });
    },

    async test({ deviceId }) {
      if (!validDevice(deviceId)) return bad(400, 'bad deviceId');
      const sub = await store.get(`sub:${deviceId}`);
      if (!sub) return bad(404, 'not subscribed');
      try {
        await sender.send(sub, buildPayload({ title: 'Notifications are on', body: 'Reminders will reach you even when Talk-to-Do is closed.', kind: 'test', at: new Date(now()).toISOString() }, deviceId, 'test'));
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await store.del(`sub:${deviceId}`);
        return bad(502, `push failed (${e.statusCode || e.message})`);
      }
      return ok();
    },

    /** Called by the queue at the due time. rawBody is needed to verify the signature. */
    async fire(rawBody, headers) {
      if (!(await queue.verify(rawBody, headers))) return bad(401, 'bad signature');
      let msg;
      try {
        msg = JSON.parse(rawBody);
      } catch {
        return bad(400, 'bad body');
      }
      const { deviceId, key, v } = msg;
      if (!validDevice(deviceId) || !key) return bad(400, 'bad message');
      const rem = await store.get(`rem:${deviceId}:${key}`);
      if (!rem || rem.v !== v) return ok({ ok: true, ignored: true }); // cancelled, edited or snoozed since
      const atMs = Date.parse(rem.at);
      if (atMs - now() > FIRE_WINDOW_MS) {
        await publishFire(deviceId, key, rem.v, atMs); // long reminder: hop again
        return ok({ ok: true, requeued: true });
      }
      const sub = await store.get(`sub:${deviceId}`);
      if (!sub) return ok({ ok: true, ignored: true, why: 'no subscription' });
      try {
        await sender.send(sub, buildPayload(rem, deviceId, key));
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          await store.del(`sub:${deviceId}`);
          return ok({ ok: true, dropped: 'subscription gone' });
        }
        return bad(500, `push failed (${e.statusCode || e.message})`); // let the queue retry
      }
      // keep reminders/events around for a day so "Snooze" from the banner can re-arm them
      if (['reminder', 'alarm', 'event'].includes(rem.kind)) await store.set(`rem:${deviceId}:${key}`, { ...rem, sent: true }, 86400);
      else await store.del(`rem:${deviceId}:${key}`);
      return ok({ ok: true, sent: true });
    },
  };
}
