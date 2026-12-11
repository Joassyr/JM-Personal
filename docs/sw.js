// Service worker: la app funciona sin conexión (cache-first del "app shell").
// Sube CACHE cuando cambies archivos para forzar la actualización.
const CACHE = 'rumbo-v3';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/main.js', './js/store.js', './js/sync/index.js',
  './js/lib/dom.js', './js/lib/date.js', './js/lib/icons.js', './js/lib/images.js',
  './js/data/config.js', './js/data/content.js', './js/data/phrases.js', './js/data/seed.js', './js/data/rewards.js',
  './js/domain/goals.js', './js/domain/habits.js', './js/domain/finance.js', './js/domain/evidence.js', './js/domain/xp.js', './js/domain/seed.js', './js/domain/rewards.js',
  './js/ui/sheet.js', './js/ui/today.js', './js/ui/goals.js', './js/ui/finance.js',
  './js/ui/focus.js', './js/ui/settings.js', './js/ui/proof.js', './js/ui/log.js', './js/ui/stages.js', './js/ui/rewards.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
