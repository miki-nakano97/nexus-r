// NEXUS-R sin conexión (30/11/2026). Solo se registra en https (NEXUS en internet; ver app/pwa.tsx).
// - Páginas y lecturas de /api: primero la red (5 s); si no hay, lo último guardado en este aparato.
// - Archivos estáticos: lo guardado al instante y se refresca por detrás.
// - Nunca guarda: inicio/cierre de sesión, la vuelta de Google, Cloudflare Access, el envío del búnker, rangos de bytes,
//   respuestas que no sean 200 del mismo origen. Al cerrar sesión se borra todo lo guardado.
const CACHE = 'nexus-r-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/favicon.svg'];
const NEVER = [/^\/signin-with-chatgpt/, /^\/signout-with-chatgpt/, /^\/auth\//, /^\/cdn-cgi\//, /^\/__nexus\//, /^\/api\/bunker\/sync/, /^\/api\/steam(\/|$)/];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => undefined)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data === 'nexus:forget') event.waitUntil(caches.delete(CACHE));
});

const cacheable = res => res && res.ok && res.status === 200 && res.type === 'basic';

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))]);
    if (cacheable(res)) cache.put(request, res.clone());
    return res;
  } catch (error) {
    const hit = await cache.match(request, { ignoreVary: true }) || (fallbackUrl && await cache.match(fallbackUrl));
    if (hit) return hit;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const fresh = fetch(request).then(res => { if (cacheable(res)) cache.put(request, res.clone()); return res; }).catch(() => hit);
  return hit || fresh;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || NEVER.some(r => r.test(url.pathname))) {
    // Al salir, y también al entrar (puede ser otra persona en el mismo navegador), se olvida lo guardado.
    if (url.pathname.startsWith('/signout-with-chatgpt') || url.pathname.startsWith('/auth/')) caches.delete(CACHE);
    return;
  }
  if (request.mode === 'navigate') return event.respondWith(networkFirst(request, '/'));
  if (url.pathname.startsWith('/api/')) return event.respondWith(networkFirst(request));
  if (/\.(js|css|woff2?|png|jpe?g|webp|svg|ico|webmanifest)$/.test(url.pathname) || url.pathname.startsWith('/assets/'))
    return event.respondWith(staleWhileRevalidate(request));
});
