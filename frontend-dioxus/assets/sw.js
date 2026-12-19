// Oxide-OS Minimal Static PWA Service Worker (< 75 lines, zero framework runtime)
// Caches ONLY static shell/WASM/CSS/WebP/font assets; NEVER caches `/api/*` responses.
const CACHE_NAME = 'oxide-os-wasm-v1';
const STATIC_EXT_RE = /\.(?:wasm|css|js|webp|png|svg|woff2|ico|webmanifest)$/i;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['/']).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Hard security rule: never intercept or cache authenticated ERP API traffic
  if (url.pathname.startsWith('/api/')) return;

  // Cache-first for immutable hashed WASM / CSS / WebP / font assets
  if (STATIC_EXT_RE.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        });
      })
    );
    return;
  }

  // Network-first with offline shell fallback for SPA navigations
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/') || new Response('Offline', { status: 503 }))
    );
  }
});
