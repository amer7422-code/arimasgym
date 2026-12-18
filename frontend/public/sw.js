/*
 * LIVE-SYNC-01: the staff console's service worker. Owner's decision (Dec 18): keep the APP CODE ONLY on
 * staff devices, so screens open when the connection drops, and never keep member, payment or any other
 * personal data.
 *
 * What it keeps: the console page (/admin/ and /admin/index.html) and its built files under /admin/assets/.
 * What it never touches: every other address, which includes every API call (/members, /payments, /auth...).
 * Those requests go straight to the network as if this file did not exist, so nothing they return is stored.
 *
 * - The page: network first, the kept copy only when the network fails (so a new release shows at once).
 * - Built files: their names change with every release, so a kept copy is always the right one.
 * - Settings > General > "Prepare screens for offline" off unregisters this worker and deletes its copies.
 */

const CACHE = 'arimas-admin-code-v1';
const SCOPE_PATH = '/admin/';
const PAGE_PATHS = new Set(['/admin/', '/admin/index.html']);
const MAX_ENTRIES = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request('/admin/', { cache: 'reload' }))).catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('arimas-admin-code-') && name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

function isCode(url) {
  if (url.origin !== self.location.origin) return false;
  if (PAGE_PATHS.has(url.pathname)) return true;
  return url.pathname.startsWith(`${SCOPE_PATH}assets/`);
}

async function keep(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const keys = await cache.keys();
  // Old releases' files: drop the oldest beyond the limit.
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old);
}

async function pageFirst(request) {
  try {
    const response = await fetch(request);
    void keep(new Request('/admin/'), response.clone());
    return response;
  } catch (error) {
    const kept = await caches.match('/admin/');
    if (kept) return kept;
    throw error;
  }
}

async function codeFirst(request) {
  const kept = await caches.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  void keep(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!isCode(url)) return; // API calls and anything else: untouched, never stored.
  if (request.mode === 'navigate' || PAGE_PATHS.has(url.pathname)) {
    event.respondWith(pageFirst(request));
    return;
  }
  event.respondWith(codeFirst(request));
});
