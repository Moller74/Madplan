// Service Worker til Vores Madplan
// Skift CACHE_VERSION (f.eks. 'v4') når du uploader en ny index.html eller andre filer til GitHub,
// så telefoner og browsere automatisk rydder gammel cache og henter den nye udgave.
const CACHE_PREFIX = 'vores-madplan-';
const CACHE_VERSION = 'v3';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

// Kernefiler, som appen skal bruge (ligger i samme mappe som sw.js)
const PRECACHE_FILES = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// Installer: hent friske kopier uden om browserens gamle HTTP-cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const results = await Promise.allSettled(
        PRECACHE_FILES.map(async (url) => {
          const req = new Request(url, { cache: 'reload' });
          const res = await fetch(req);
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} for ${url}`);
          }
          // Gem ikke viderestillede svar (kan give fejl i Safari)
          if (!res.redirected) {
            await cache.put(url, res);
          }
        })
      );

      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          console.warn('[SW] Kunne ikke cache:', PRECACHE_FILES[i], result.reason);
        }
      });

      await self.skipWaiting();
    })
  );
});

// Aktivér: slet kun gamle caches for denne app (beskytter andre sider på samme GitHub Pages-domæne)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

// Tillad manuel opdatering via besked, hvis det tilføjes senere
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Håndter netværkskald (Network-first for egne filer, direkte netværk for alt eksternt)
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Kun GET-kald
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // Ignorér ikke-web kald som data:, blob: og browser-udvidelser
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Eksterne kald (Firebase, Open Food Facts, stregkodescanner-CDN og opskriftslinks)
  // går altid direkte på nettet uden om cachen
  if (url.origin !== self.location.origin) return;

  // Cache aldrig selve Service Worker-filen, så opdateringer altid opdages
  const swUrl = new URL('./sw.js', self.registration.scope);
  if (url.pathname === swUrl.pathname) return;

  // Hold kun håndtering inden for appens egen mappe (GitHub Pages undermappe)
  if (!url.href.startsWith(self.registration.scope)) return;

  const isNavigation = request.mode === 'navigate';

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        const fetchReq = isNavigation
          ? new Request(request.url, { cache: 'no-cache' })
          : new Request(request, { cache: 'no-cache' });

        const networkResponse = await fetch(fetchReq);

        // Gem kun gyldige, ikke-viderestillede 200-svar fra samme origin
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic' &&
          !networkResponse.redirected
        ) {
          const copy = networkResponse.clone();
          const cacheKey = isNavigation ? './index.html' : request;
          cache.put(cacheKey, copy).catch(() => {});
        }

        return networkResponse;
      } catch (_) {
        // Offline fallback: prøv først nøjagtigt match i cachen
        const cached = await cache.match(request, { ignoreSearch: isNavigation });
        if (cached) return cached;

        if (isNavigation) {
          const fallbackPage =
            (await cache.match('./index.html')) ||
            (await cache.match('./'));
          if (fallbackPage) return fallbackPage;

          return new Response(
            '<!DOCTYPE html><html lang="da"><head><meta charset="UTF-8">' +
              '<meta name="viewport" content="width=device-width,initial-scale=1">' +
              '<title>Vores Madplan (Offline)</title></head>' +
              '<body style="font-family:sans-serif;text-align:center;padding:40px 20px;color:#1f2920;background:#f4f6f2;">' +
              '<h2>Ingen internetforbindelse</h2>' +
              '<p>Kunne ikke hente Vores Madplan lige nu. Prøv igen, når du er online.</p>' +
              '</body></html>',
            {
              status: 503,
              statusText: 'Offline',
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            }
          );
        }

        return new Response('Offline', {
          status: 503,
          statusText: 'Offline'
        });
      }
    })()
  );
});
