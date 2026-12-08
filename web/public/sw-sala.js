/* Service Worker sala: cache de anuncios WAV únicos + fragmentos fallback */
const CACHE = "lbc-sala-voz-v6";
const PRECACHE = [
  "/voz/A.wav",
  "/voz/B.wav",
  "/voz/C.wav",
  "/voz/D.wav",
  "/voz/E.wav",
  "/voz/P.wav",
  "/voz/R.wav",
  "/voz/box.wav",
  "/voz/0.wav",
  "/voz/1.wav",
  "/voz/2.wav",
  "/voz/3.wav",
  "/voz/4.wav",
  "/voz/5.wav",
  "/voz/6.wav",
  "/voz/7.wav",
  "/voz/8.wav",
  "/voz/9.wav",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith("lbc-sala-voz-") && k !== CACHE)
          .map((k) => caches.delete(k)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const isVozFrag = url.pathname.startsWith("/voz/");
  const isAnuncio = url.pathname.startsWith("/api/sala/anuncio/");
  if (!isVozFrag && !isAnuncio) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (!res.ok) return res;
        const copy = res.clone();
        void caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return res;
      });
    }),
  );
});
