const CACHE_NAME = 'school-erp-shell-v6';
const STATIC_ASSETS = [
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/icon.svg',
  '/api/branding/crest',
  '/assets/aistudio/rajabari_hat_exact_logo_loader_a9f06f80.html',
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Offline — School ERP Portal</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;}
    .card{max-width:380px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:28px;text-align:center;box-shadow:0 12px 30px rgba(15,23,42,.08);}
    h1{font-size:18px;margin:0 0 8px;}
    p{font-size:13px;color:#475569;line-height:1.5;margin:0 0 20px;}
    button{background:#004f7b;color:#fff;border:none;border-radius:12px;padding:10px 18px;font-weight:700;font-size:13px;cursor:pointer;}
  </style>
</head>
<body>
  <div class="card">
    <h1>Connection temporarily unavailable</h1>
    <p>Please check your internet connection or wait a moment while the portal reconnects.</p>
    <button onclick="window.location.reload()">Try Again</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(STATIC_ASSETS.map((asset) => cache.add(asset))))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Stale-while-revalidate for school crest & loader assets so branding/loader never flicker or stall
  if (url.pathname === '/api/branding/crest' || url.pathname === '/api/branding/loader-asset') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(request)) || (await cache.match(url.pathname));
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        return net || caches.match(url.pathname) || new Response('', { status: 503 });
      })
    );
    return;
  }

  // Never intercept or cache other API routes or Next.js internal dynamic data requests
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/data/')) {
    return;
  }

  const isImmutableHashedChunk =
    url.pathname.startsWith('/_next/static/') &&
    (/[.-][0-9a-f]{8,}\./i.test(url.pathname) || url.pathname.startsWith('/_next/static/media/'));

  if (STATIC_ASSETS.includes(url.pathname) || isImmutableHashedChunk) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && isImmutableHashedChunk) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => undefined);
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first with 4.5s timeout fallback for pages so slow mobile networks recover gracefully
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4500);
        try {
          const networkResponse = await fetch(request, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (networkResponse && networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => undefined);
          }
          return networkResponse;
        } catch {
          clearTimeout(timeoutId);
          const cached = await caches.match(request);
          if (cached) return cached;
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // Other same-origin non-API GET requests: network first with cache fallback
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      return new Response('Resource temporarily unavailable.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    })
  );
});
