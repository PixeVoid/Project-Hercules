// Client side of Web Push: subscribe this device, and register reminders/events/timers/nudges with the
// server so their banners arrive at the due time even when the app is closed.
import { format } from 'date-fns';

const LS = { device: 'ttd-device', on: 'ttd-push', queue: 'ttd-push-queue', nudges: 'ttd-nudges' };

export const deviceId = () => {
  let id = localStorage.getItem(LS.device);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(LS.device, id);
  }
  return id;
};

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const pushEnabled = () => localStorage.getItem(LS.on) === '1' && pushSupported() && Notification.permission === 'granted';
export const nudgesOn = () => localStorage.getItem(LS.nudges) !== '0';
export const setNudges = (v) => localStorage.setItem(LS.nudges, v ? '1' : '0');

async function api(path, body) {
  const r = await fetch(`/api/push/${path}`, { method: body ? 'POST' : 'GET', headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { status: r.status });
  return data;
}

export const getServerConfig = () => api('config');

const urlB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

/** Ask permission, subscribe, tell the server, and register everything already scheduled. */
export async function enablePush() {
  if (!pushSupported()) throw new Error(isIOS() && !isStandalone() ? 'On iPhone, add Talk-to-Do to your Home Screen first, then enable notifications.' : 'This browser does not support push notifications.');
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser or site settings.');
  const cfg = await getServerConfig();
  if (!cfg.push || !cfg.publicKey) throw new Error('Push is not configured on the server yet (VAPID keys missing).');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // a subscription made with a different VAPID key cannot be reused
    const cur = sub.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (cur && cur !== cfg.publicKey) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(cfg.publicKey) });
  await api('subscribe', { deviceId: deviceId(), subscription: sub.toJSON() });
  const cache = await caches.open('ttd-meta');
  await cache.put('/__meta', new Response(JSON.stringify({ deviceId: deviceId(), publicKey: cfg.publicKey })));
  localStorage.setItem(LS.on, '1');
  window.dispatchEvent(new Event('ttd-push-change'));
  const { syncAll } = await import('./pushSync.js');
  syncAll().catch(() => {});
  return { scheduler: cfg.scheduler, store: cfg.store };
}

export async function disablePush() {
  localStorage.setItem(LS.on, '0');
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    await sub?.unsubscribe();
    await api('unsubscribe', { deviceId: deviceId() });
  } catch {
    /* already gone */
  }
  window.dispatchEvent(new Event('ttd-push-change'));
}

export async function testPush() {
  await api('test', { deviceId: deviceId() });
}

// ---- scheduling, with a small retry queue for when the phone is offline ----
const loadQ = () => {
  try {
    return JSON.parse(localStorage.getItem(LS.queue) || '[]');
  } catch {
    return [];
  }
};
const saveQ = (q) => localStorage.setItem(LS.queue, JSON.stringify(q.slice(-100)));

async function send(op) {
  await api(op.path, { deviceId: deviceId(), ...op.body });
}
async function run(op) {
  if (!pushEnabled()) return;
  try {
    await send(op);
  } catch (e) {
    if (e.status && e.status < 500 && e.status !== 429) return; // permanent problem: drop it
    saveQ([...loadQ().filter((q) => !(q.path === op.path && q.body.key === op.body.key)), op]);
  }
}
export async function flushQueue() {
  const q = loadQ();
  if (!q.length || !pushEnabled() || !navigator.onLine) return;
  saveQ([]);
  for (const op of q) await run(op);
}
addEventListener('online', flushQueue);

const when = (iso) => format(new Date(iso), 'EEE, h:mm a');

export const schedulePush = ({ key, at, title, body, kind, url }) => {
  const t = Date.parse(at);
  if (Number.isNaN(t) || t < Date.now() - 60000) return;
  return run({ path: 'schedule', body: { key, at: new Date(t).toISOString(), title, body, kind, url } });
};
export const cancelPush = (key) => run({ path: 'cancel', body: { key } });

// item -> notification text
export const reminderPush = (r) => ({ key: `r${r.id}`, at: r.at, kind: r.alarm ? 'alarm' : 'reminder', title: r.alarm ? `⏰ ${r.text}` : r.text, body: `${r.alarm ? 'Alarm' : 'Reminder'} · ${when(r.at)}`, url: '/?tab=home' });
export const eventPush = (e) => {
  const start = Date.parse(e.start);
  const lead = start - 15 * 60000 > Date.now() ? 15 : 0;
  return {
    key: `e${e.id}`,
    at: new Date(start - lead * 60000).toISOString(),
    kind: 'event',
    title: lead ? `${e.title} in 15 min` : e.title,
    body: `${format(new Date(start), 'h:mm a')}${e.location ? ` · ${e.location}` : ''}`,
    url: '/?tab=home',
  };
};
export const timerPush = (t) => ({ key: `t${t.id}`, at: new Date(t.endsAt).toISOString(), kind: 'timer', title: t.label ? `${t.label}: time's up` : "Time's up", body: `${t.minutes} minute timer finished`, url: '/?tab=home' });
export const emailNudgePush = ({ to, subject }) => ({
  key: `m${Date.now().toString(36)}`,
  at: new Date(Date.now() + 30 * 60000).toISOString(),
  kind: 'email',
  title: `Did you send your email to ${to}?`,
  body: subject || 'Your draft is waiting in your mail app.',
  url: '/?tab=home',
});
