// Check Save v1.2.0 — Offline Service Worker (Web/PWA only; skipped inside native Capacitor)
const CACHE_NAME = 'check-save-v1.2.0';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './database.js',
  './portions.js',
  './core.js',
  './js/icons.js',
  './js/i18n.js',
  './js/storage.js',
  './js/charts.js',
  './js/photos.js',
  './js/modals.js',
  './js/food.js',
  './js/views.js',
  './js/onboarding.js',
  './js/app.js',
  './manifest.webmanifest',
  './fonts/fonts.css',
  './fonts/GolosText-cyrillic.woff2',
  './fonts/GolosText-latin.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put('./index.html', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then(c => c || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req)
        .then(res => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
