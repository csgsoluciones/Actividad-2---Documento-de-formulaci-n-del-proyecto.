/* Diebold Inspector · Service Worker */
const CACHE_NAME = 'diebold-inspector-v1.6.91';
const APP_SHELL = [
  './',
  './index.html',
  './assets/css/styles.css',
  './assets/js/app.js',
  './assets/js/firebase-service.js',
  './assets/vendor/html2pdf.bundle.min.js',
  './manifest.webmanifest',
  './assets/icons/icon.svg',
  './assets/icons/icon-maskable.svg',
  './assets/icons/brand-logo.svg',
  './assets/icons/brand-logo.png',
  './assets/icons/brand-logo-light.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // `cache: 'reload'` evita reutilizar respuestas viejas de la caché HTTP
      // del navegador al instalar una nueva versión del app shell.
      .then((cache) => Promise.all(APP_SHELL.map((asset) =>
        fetch(new Request(asset, { cache: 'reload' })).then((response) => {
          if (!response || !response.ok) {
            throw new Error(`No se pudo precachear ${asset}: ${response && response.status}`);
          }
          return cache.put(asset, response);
        })
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // Network-first: siempre intenta la red para evitar servir archivos viejos.
  event.respondWith(
    fetch(request).then((response) => {
      if (response && response.status === 200) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => caches.match(request).then((cached) => cached || caches.match('./')))
  );
});
