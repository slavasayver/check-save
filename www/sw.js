// Check Save v1.3.0 — Offline Service Worker (Web/PWA only; skipped inside native Capacitor)
const CACHE_NAME = 'check-save-v1.3.0';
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
  );
});

self.addEventListener('message', event => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('check-save-') && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Serve index.html strictly from the active versioned CACHE_NAME first:
    // eliminates HTML-vs-JS split-brain during upgrades and resists captive portals.
    event.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match('./index.html').then(cachedHtml => {
          if (cachedHtml) return cachedHtml;
          const hasAbort = typeof AbortController !== 'undefined';
          const ctrl = hasAbort ? new AbortController() : null;
          const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
          return fetch(req, ctrl ? { signal: ctrl.signal } : undefined)
            .then(res => {
              if (timer) clearTimeout(timer);
              if (res && res.ok && !res.redirected) return res;
              return cache.match('./').then(r => r || res);
            })
            .catch(() => {
              if (timer) clearTimeout(timer);
              return cache.match('./').then(r => r || new Response('', { status: 503, statusText: 'Offline' }));
            });
        })
      )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(c => c.match(req)).then(cached => {
      if (cached) return cached;
      return fetch(req)
        .then(res => {
          const ctype = (res && res.headers && res.headers.get('content-type')) || '';
          const isStaticAsset = /\.(js|css|woff2|png|jpg|jpeg|svg|webmanifest)$/i.test(url.pathname);
          if (res && res.ok && res.type === 'basic' && !res.redirected && !(isStaticAsset && /text\/html/i.test(ctype))) {
            const clone = res.clone();
            caches.open(CACHE_NAME)
              .then(c => c.put(req, clone))
              .catch(err => console.warn('[CheckSave SW] cache put skipped:', err));
          }
          return res;
        })
        .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
