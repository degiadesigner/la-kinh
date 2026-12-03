// Each deployment that changes an app asset must use a new cache version.
const prefix = 'la-kinh:' + self.registration.scope + ':';
const cacheName = prefix + '2.0.0';
const files = ['index.html', 'compass.css', 'compass.js', 'manifest.json', 'lakinh.webp', 'icon-app.png', 'mo-tren-dien-thoai.png', 'vendor/lunar.min.js'];
const appFiles = new Set(files.map(path => new URL(path, self.registration.scope).href));
const home = new URL('index.html', self.registration.scope).href;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(path => new Request(path, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  const key = url.href === self.registration.scope ? home : url.href;
  if (!appFiles.has(key)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) || fetch(request)));
});
