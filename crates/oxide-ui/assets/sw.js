// Oxide-OS Service Worker — Offline Shell Cache
// - Immutable hashed static assets (.wasm, .js, .css, .woff2, .webp): cache-first
// - /api/* and authenticated RPC/server-fn endpoints: strict network-only (no-store)
// - HTML navigations: network-first with offline shell fallback
const CACHE_NAME = "oxide-os-v2-static";
const SHELL_URLS = ["/", "/login"];
const STATIC_EXT = /\.(?:wasm|js|css|woff2|webp|svg|png|ico)$/i;

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_CACHE") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET") {
    return;
  }
  // Never cache authenticated API / Dioxus server-fn responses across role switches
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_server") ||
    url.pathname.startsWith("/_dioxus/") ||
    url.searchParams.has("__data") ||
    req.headers.get("accept")?.includes("application/json") ||
    req.headers.get("accept")?.includes("application/cbor")
  ) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }
  // Cache-first for static assets
  if (STATIC_EXT.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }
  // Network-first for HTML navigations
  event.respondWith(
    fetch(req, { cache: "no-store" }).catch(() => caches.match(req))
  );
});
