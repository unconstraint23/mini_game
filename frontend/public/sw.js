const CACHE_NAME = "neuropulse-pwa-v2.0.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./audio/cues/swap.m4a",
  "./audio/cues/ready.m4a",
  "./audio/cues/start.m4a",
  "./audio/cues/complete.m4a",
  "./audio/cues/num_3.m4a",
  "./audio/cues/num_2.m4a",
  "./audio/cues/num_1.m4a",
  "./audio/cues/item_hongqiu.m4a",
  "./audio/cues/item_lanqiu.m4a",
  "./audio/cues/col_hong.m4a",
  "./audio/cues/col_lan.m4a",
  "./audio/cues/col_lv.m4a",
  "./audio/cues/col_huang.m4a",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML navigations so new deployments arrive promptly; fallback to cache offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Cache-first for static assets (JS/CSS/icons/offline audio cues)
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
