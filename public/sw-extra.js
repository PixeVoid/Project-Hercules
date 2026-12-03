// Extra service-worker logic, imported into the Workbox SW.
// Tapping a reminder notification focuses the app (or opens it).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/?tab=today';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.postMessage({ type: 'notification-click', data: event.notification.data || {} });
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
