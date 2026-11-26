// Offline cache for the web version. Bump VERSION whenever app files or data change.
const VERSION = 'shabd-1.0.0-b2';
const CORE = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/data.js', 'js/store.js', 'js/ui.js', 'js/native.js', 'js/practice.js', 'js/feed.js', 'css/scene.css', 'css/plant.svg', 'css/vine.svg', 'fonts/cormorant-500.woff2', 'fonts/cormorant-600.woff2', 'fonts/cormorant-500-italic.woff2',
  'data/index.json', 'manifest.webmanifest', 'icons/icon-192.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// cache-first for everything same-origin (word shards are cached the first time they are opened)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok) c.put(e.request, res.clone());
    return res;
  }));
});
