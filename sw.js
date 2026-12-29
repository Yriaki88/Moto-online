// XJ6 Navigator service worker (V0.6.0)
// Network first for the app's own files: a new app.js on GitHub is used immediately when online,
// the last downloaded copy is used when offline. Map tiles, radar, routing and weather are never cached here.
const CACHE = 'xj6-pwa-v060';
const CORE = ['./', './index.html', './app.js'];

self.addEventListener('install', e => {
  // Pre-cache the core files; a missing file must not stop the installation
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Remove caches of older versions
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // external services: browser handles them normally
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
  );
});
