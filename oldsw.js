// Service Worker til Vores Madplan
// Skift versionsnummer (f.eks. v2) når du opdaterer app-filerne,
// så telefonerne rydder gammel cache automatisk.
const CACHE_NAME = 'vores-madplan-v1';

// Kernefiler der forsøges gemt i cache ved installation
const CORE_FILES = [
  './',
  './index.html',
  './manifest.json'
];

// Valgfrie ikonfiler (installationen fejler ikke, hvis de mangler endnu)
const OPTIONAL_FILES = [
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        [...CORE_FILES, ...OPTIONAL_FILES].map((url) => cache.add(url))
      );
    })
  );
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
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Håndter kun almindelige GET-kald
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Lad eksterne kald (f.eks. opskriftslinks, Firebase/Supabase og CDN'er)
  // gå direkte på nettet uden om cachen
  if (url.origin !== self.location.origin) return;

  // Network-first: hent altid nyeste udgave først, og brug cache hvis telefonen er offline
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) return cachedResponse;

        // Ved side-navigation uden net faldes der tilbage til appens forside
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }

        return new Response('Ingen internetforbindelse', {
          status: 503,
          statusText: 'Offline'
        });
      })
  );
});
