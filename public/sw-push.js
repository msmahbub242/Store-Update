// Service Worker extension for Web Push & Notification Click handling
// Loaded inside Workbox SW via importScripts

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'Felix Store Alert',
    body: 'New update from Admin.',
    url: '/',
    priority: 'normal',
    sender: 'Admin',
    tag: 'felix-admin-push',
  };

  try {
    const parsed = event.data.json();
    payload = {
      title: String(parsed.title || 'Felix Store Alert'),
      body: String(parsed.body || ''),
      url: String(parsed.url || '/'),
      priority: String(parsed.priority || 'normal'),
      sender: String(parsed.sender || 'Admin'),
      tag: String(parsed.tag || `felix-push-${Date.now()}`),
    };
  } catch {
    payload.body = event.data.text();
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    renotify: true,
    requireInteraction: payload.priority === 'urgent',
    vibrate: payload.priority === 'urgent' ? [250, 100, 250, 100, 250] : [180, 90, 180],
    data: {
      url: payload.url,
      priority: payload.priority,
      sender: payload.sender,
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          if (targetUrl && targetUrl !== '/' && 'navigate' in client) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
