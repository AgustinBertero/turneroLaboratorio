/* SW llamador: shell mínima para criterio de instalación / reopen */
const CACHE = "lbc-llamador-shell-v1";
const PRECACHE = [
  "/icons/llamador-192.png",
  "/icons/llamador-512.png",
  "/brand/logo-lbc-white.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/ws") return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (url.pathname.startsWith("/llamador")) {
          return (
            (await caches.match("/llamador/index.html")) ||
            Response.error()
          );
        }
        return Response.error();
      }),
  );
});
