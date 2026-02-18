const CACHE = 'app-shell-v2';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/offline.html'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k!==CACHE).map(k => caches.delete(k)))).then(()=> self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Always try network first for navigation/HTML to avoid stale app shell (critical for font/link updates)
  const isNavigation = req.mode === 'navigate' || (url.origin === self.location.origin && (url.pathname === '/' || url.pathname.endsWith('.html')));
  if (isNavigation) {
    event.respondWith((async () => {
      try {
        const network = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put(req, network.clone());
        return network;
      } catch {
        return (await caches.match(req)) || (await caches.match('/index.html')) || (await caches.match('/offline.html'));
      }
    })());
    return;
  }

  // For static assets: cache first, then network and cache.
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const network = await fetch(req);
      if (url.origin === self.location.origin) {
        const cache = await caches.open(CACHE);
        cache.put(req, network.clone());
      }
      return network;
    } catch {
      return caches.match('/offline.html');
    }
  })());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'IdeaHub Lunch', body: event.data.text() } };
  }
  const data = payload || {};
  const notif = data.notification || {};
  const title = notif.title || data.title || 'IdeaHub Lunch';
  const body = notif.body || data.body || 'New update available';
  const icon = notif.icon || '/icons/icon-192.png';
  const badge = notif.badge || '/icons/icon-192.png';
  const clickUrl = (data.fcmOptions && data.fcmOptions.link) || (notif.data && notif.data.clickUrl) || '/';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      data: { clickUrl },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const clickUrl = (event.notification && event.notification.data && event.notification.data.clickUrl) || '/';
  event.waitUntil((async () => {
    const allClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      if (client.url.includes(self.location.origin) && 'focus' in client) {
        client.focus();
        client.postMessage({ type: 'OPEN_ACTIVITY' });
        return;
      }
    }
    if (clients.openWindow) {
      await clients.openWindow(clickUrl);
    }
  })());
});
