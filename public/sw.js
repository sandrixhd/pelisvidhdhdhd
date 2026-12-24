const CACHE = "pelisvidhd-v14";
const SHELL = [
  "/offline.html",
  "/manifest.webmanifest",
  "/assets/css/styles-v14.css?v=20261224-14",
  "/assets/js/app-v14.js?v=20261224-14",
  "/assets/js/api.js",
  "/assets/js/icons.js",
  "/assets/fonts/inter-latin.woff2?v=20261224-14",
  "/assets/fonts/sora-latin-ext.woff2",
  "/assets/favicon.svg?v=20261224-14",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/tmdb-logo.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }).catch(() => cached);
        return cached || network;
      }),
    );
  }
});
