// Service Worker: App offline verfügbar machen, Texterkennungs-Dateien cachen
const V = 'mtg-scanner-v1.2.0';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'mtg-libs' && k !== 'mtg-data').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Scryfall-API immer live (Preise), Kartenbilder normal über Browser-Cache
  if (u.hostname === 'api.scryfall.com') return;
  // Bibliothek + Sprachdaten von jsDelivr dauerhaft cachen
  if (u.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open('mtg-libs').then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  if (u.origin === location.origin) {
    // Netz zuerst (Updates), Cache als Rückfall
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  }
});
