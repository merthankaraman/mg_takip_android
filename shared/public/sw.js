const CACHE = 'mgtakip-shell-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Network-first: never serve a stale dashboard. Only an offline navigation
// gets a tiny fallback page; API and data requests simply fail while offline.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).catch(() => {
      if (event.request.mode === 'navigate') {
        return new Response(
          '<!doctype html><meta charset="utf-8"><title>MG Takip</title><body style="background:#070a0f;color:#dbe4ec;font-family:system-ui;padding:24px"><h2>Bağlantı yok</h2><p>MG Takip şu anda çevrimdışı. İnternet bağlantısını kontrol edip tekrar dene.</p></body>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
      }
      return new Response('', { status: 503 });
    }),
  );
});
