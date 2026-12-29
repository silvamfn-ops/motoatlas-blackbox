// Service Worker minimalista e seguro para instalação PWA Android (WebAPK)
// Estratégia network-first sem precache rígido para não afetar o Safari iOS 15.8.8
const CACHE_NAME = 'motoatlas-blackbox-shell-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Ignorar pedidos não-GET, tiles externos, APIs e esquemas não-HTTP
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Para navegação (HTML), tenta rede primeiro e usa cache apenas se estiver offline
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match(event.request) || caches.match('./index.html'))
    );
    return;
  }

  // Restantes assets locais: network-first transparente
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
