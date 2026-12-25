/// <reference lib="webworker" />
// Offline shell. Each build precaches its own files under a versioned cache. A new worker activates only when
// the page asks (src/pwa.ts) or every tab is closed, and it keeps the previous release's cache, so a screen in
// use is never swapped underneath the person.
import { staleCaches, strategyFor } from './core/sw-routes';

declare const self: ServiceWorkerGlobalScope;
/** Both are written into sw.js by the build (vite.config.ts). */
declare const __PRECACHE__: string[];
declare const __VERSION__: string;

const PREFIX = 'memoria-shell-';
const CACHE = `${PREFIX}${__VERSION__}`;
/** Saved in a cache once its release has been active. A release that only ever waited has none. */
const ACTIVATED = '/__activated__';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(__PRECACHE__.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE);
    const activated: string[] = [];
    for (const key of old) if (await caches.match(ACTIVATED, { cacheName: key })) activated.push(key);
    for (const key of staleCaches(old, activated)) await caches.delete(key);
    await (await caches.open(CACHE)).put(ACTIVATED, new Response(''));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.origin === self.location.origin && (event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const strategy = strategyFor(event.request, self.location.origin);
  if (strategy === 'shell') event.respondWith(shell(event.request));
  else if (strategy === 'cache-first') event.respondWith(cacheFirst(event));
});

/** Every screen is the one page, so the saved page answers at once; updates arrive with the next worker. */
async function shell(request: Request): Promise<Response> {
  return (await caches.match('/', { cacheName: CACHE })) ?? fetch(request);
}

/** Large lazy chunks and models are not precached; they are kept after their first use. */
async function cacheFirst(event: FetchEvent): Promise<Response> {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request, { ignoreVary: true });
  if (cached) return cached;
  // A tab still on the previous release asks for its files. Only hashed names are safe to take from an old cache.
  if (new URL(event.request.url).pathname.startsWith('/assets/')) {
    const earlier = await caches.match(event.request, { ignoreVary: true });
    if (earlier) return earlier;
  }
  const response = await fetch(event.request);
  // A missing asset is answered with the app page; caching that as a script would break the app until the next
  // release. A partial (206) answer cannot be cached at all.
  if (response.status === 200 && !response.headers.get('content-type')?.startsWith('text/html')) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}
