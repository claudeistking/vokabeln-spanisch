// VERSION und DATEIEN trägt werkzeug/build.mjs ein.
const VERSION = '252b8877c7';
const DATEIEN = ["./","app.js","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","manifest.webmanifest","schrift-lizenz.txt","schrift.woff2","style.css","woerter.js"];
const CACHE = 'vokabeln-' + VERSION;
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(DATEIEN.map(f => new Request(f, { cache: 'reload' }))))
));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('vokabeln-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
