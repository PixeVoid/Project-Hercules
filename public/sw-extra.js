// Extra service-worker logic, imported into the Workbox SW (see vite.config.js importScripts).
// Real Web Push: the server sends a payload at the reminder's due time and this shows the banner,
// even when the app is closed. Action buttons (Done / Snooze) work straight from the notification.

const ICON = '/icons/icon-192.png';
const BADGE = '/icons/badge-96.png';

// ---- tiny IndexedDB helper: the SW can update reminders in Dexie's database directly ----
function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('talktodo');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onupgradeneeded = () => r.transaction.abort(); // never create or upgrade the DB from here
  });
}
async function patchReminder(id, patch) {
  try {
    const db = await openDb();
    if (!db.objectStoreNames.contains('reminders')) return db.close();
    await new Promise((resolve) => {
      const tx = db.transaction('reminders', 'readwrite');
      const st = tx.objectStore('reminders');
      const get = st.get(id);
      get.onsuccess = () => get.result && st.put({ ...get.result, ...patch });
      tx.oncomplete = tx.onerror = tx.onabort = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    /* the page will reconcile on next open */
  }
}
const reminderId = (key) => {
  const m = /^r(\d+)$/.exec(key || '');
  return m ? Number(m[1]) : null;
};
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});

// ---- push: show the banner ----
self.addEventListener('push', (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    p = { title: 'Talk-to-Do', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const visible = wins.filter((c) => c.visibilityState === 'visible');
      // App is open and in front: its own in-app alert (reminders, timers) or toast handles it.
      if (visible.length && p.kind !== 'test') {
        visible.forEach((c) => c.postMessage({ type: 'push-received', payload: p }));
        return;
      }
      const max = (self.Notification && Notification.maxActions) || 2;
      await self.registration.showNotification(p.title || 'Talk-to-Do', {
        body: p.body || '',
        icon: ICON,
        badge: BADGE,
        tag: p.tag || undefined,
        renotify: !!p.tag,
        requireInteraction: !!p.requireInteraction,
        vibrate: p.vibrate || [160, 80, 160],
        timestamp: p.timestamp || Date.now(),
        actions: (p.actions || []).slice(0, max),
        data: p,
      });
    })(),
  );
});

// ---- tap or action button ----
self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  const d = n.data || {};
  n.close();
  event.waitUntil(
    (async () => {
      const id = reminderId(d.key);
      if (event.action === 'done') {
        if (id !== null) await patchReminder(id, { fired: 1 });
        if (d.deviceId && d.key) await post('/api/push/cancel', { deviceId: d.deviceId, key: d.key });
        return;
      }
      if (event.action === 'snooze') {
        const at = new Date(Date.now() + 10 * 60000).toISOString();
        if (id !== null) await patchReminder(id, { at, fired: 0 });
        if (d.deviceId && d.key) await post('/api/push/snooze', { deviceId: d.deviceId, key: d.key, minutes: 10, fallback: { title: d.title, body: d.body, kind: d.kind, url: d.url } });
        return;
      }
      // default tap or "Open": focus the app, or open it at the right place
      const url = d.url || '/';
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of wins) {
        if ('focus' in c) {
          c.postMessage({ type: 'notification-click', data: d });
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});

// ---- the browser rotated the push subscription: register the new one ----
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const meta = await caches.open('ttd-meta').then((c) => c.match('/__meta')).then((r) => (r ? r.json() : null));
      if (!meta || !meta.deviceId || !meta.publicKey) return;
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: meta.publicKey });
      await post('/api/push/subscribe', { deviceId: meta.deviceId, subscription: sub.toJSON() });
    })(),
  );
});
