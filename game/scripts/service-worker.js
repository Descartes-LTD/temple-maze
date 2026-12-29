// The production build injects the exact file list and a content-based cache name.
const assets = new Set(FILES);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" })))),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("temple-maze-shell-") && name !== VERSION) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (req.method !== "GET" || url.origin !== self.location.origin || !assets.has(path)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      return (await cache.match(path)) ?? fetch(req);
    })(),
  );
});
