// v4: the offline fallback moved from /offline.html (which the legacy .html
// redirect rewrote into a 404) to the /offline route.
const CACHE_NAME = "citiviser-shell-v4";
const OFFLINE_URL = "/offline";
const OWNED_CACHE_PREFIX = "citiviser-shell-";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add(OFFLINE_URL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(OWNED_CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Never intercept API calls, assets, POSTs, or cross-origin requests. Only a
// failed same-origin page navigation receives the static offline explainer.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request).catch(async () => {
      const fallback = await caches.match(OFFLINE_URL);
      return fallback || new Response("Citiviser needs an internet connection.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    })
  );
});
