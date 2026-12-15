/* Liedblatt – Web-App: Seiten im Gerät zwischenspeichern, damit sie auch ohne Internet starten.
   Online wird immer zuerst die aktuelle Fassung geladen. */
const CACHE = 'liedblatt-v1';
const FILES = ['./', './index.html', './manifest.webmanifest', './kurs/', './kurs/index.html', './kurs/manifest.webmanifest',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon-32.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => null))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match(new URL('./', r.url).href.endsWith('/kurs/') ? './kurs/index.html' : './index.html') : undefined))));
});
