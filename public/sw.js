// ============================================================
// Service Worker – Experiment 3 PWA
// Part b: Static asset caching (Cache-First)
// Part c: Runtime API caching (Network-First with fallback)
// ============================================================

const STATIC_CACHE  = 'pwa-static-v1';
const API_CACHE     = 'pwa-api-v1';
const RUNTIME_CACHE = 'pwa-runtime-v1';

// Assets to pre-cache on install (app shell)
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

// API origins to cache at runtime (Network-First)
const API_ORIGINS = [
  'jsonplaceholder.typicode.com',
];

// ─── INSTALL ───────────────────────────────────────────────
// Pre-cache the app shell immediately
self.addEventListener('install', (event) => {
  console.log('[SW] Installing – pre-caching static assets');
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())   // activate immediately
  );
});

// ─── ACTIVATE ──────────────────────────────────────────────
// Remove old caches that no longer match current versions
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating – clearing old caches');
  const validCaches = [STATIC_CACHE, API_CACHE, RUNTIME_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())  // take control immediately
  );
});

// ─── FETCH ─────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests & browser-extension requests
  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;

  // Part c – API: Network-First with cache fallback
  if (API_ORIGINS.some((origin) => url.hostname.includes(origin))) {
    event.respondWith(networkFirstAPI(request));
    return;
  }

  // Part b – Static: Cache-First for local assets
  event.respondWith(cacheFirstStatic(request));
});

// ─── STRATEGY: Cache-First (Static Assets) ─────────────────
// Checks cache first; fetches from network only on miss,
// then stores in cache for future offline use.
async function cacheFirstStatic(request) {
  const cached = await caches.match(request);
  if (cached) {
    console.log('[SW] Cache-First hit:', request.url);
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type !== 'opaque') {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Last resort: return the cached root for navigation requests
    if (request.mode === 'navigate') {
      const fallback = await caches.match('/index.html');
      if (fallback) return fallback;
    }
    return new Response('Offline – resource not available', { status: 503 });
  }
}

// ─── STRATEGY: Network-First (API Responses) ───────────────
// Always tries the network first; on failure, serves cached
// API data. If nothing is cached, returns a 503 JSON response.
async function networkFirstAPI(request) {
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      console.log('[SW] Network-First – caching API:', request.url);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      console.log('[SW] Network-First – serving cached API:', request.url);
      return cached;
    }
    // Nothing in cache – return structured offline JSON
    return new Response(
      JSON.stringify({
        offline: true,
        message: 'You are offline and this data has not been cached yet.',
        timestamp: new Date().toISOString(),
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}
