const VERSION = '1.1.0';
const PREFIX = 'star-diary-shell-';
const CACHE = PREFIX + VERSION;
const ROOT = new URL('./', self.location.href);
const FILES = [
  './index.html', './docs/user-guide.html', './manifest.webmanifest', './css/styles.css', './css/cosmic.css', './assets/deep-field.svg',
  './js/app.js', './js/living-universe.js', './js/drafts.js', './js/protection.js', './js/book.js', './js/backup-center.js', './js/backup-v4.js', './js/celestial.js', './js/utils.js', './js/cosmic-controls.js', './js/analytics.js', './js/observatory.js', './js/database.js', './js/backup.js',
  './js/calendar.js', './js/memory-model.js', './js/memories.js', './js/recap.js', './js/recap-art.js', './js/recap-export.js', './js/orbit.js', './js/orbit-art.js', './js/orbit-model.js', './js/galaxy.js', './js/universe.js', './js/moon.js', './js/editor.js', './js/records.js', './js/settings.js',
  './assets/constellation.svg', './assets/icons/icon-192.png',
  './assets/icons/icon-512.png', './assets/icons/maskable-512.png'
].map(path => new URL(path, ROOT).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(FILES.map(path => new Request(path,{cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== ROOT.origin) return;
  const shell = new URL('./index.html',ROOT).href;
  const path = event.request.mode === 'navigate' && [ROOT.pathname,shell.slice(ROOT.origin.length)].includes(url.pathname)
    ? shell : url.href;
  if (!FILES.includes(path)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(path)) || fetch(event.request)));
});
