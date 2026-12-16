// ENTORYX Universal Search v6.1 — MULTI-BASE service worker prototype
// (STAGING ONLY, round 6). Extension of service-worker-v6.1-candidate.js
// (single SEARCH_BASE) to intercept several versioned SEARCH_BASEs at once,
// so offline cache-first keeps working after a pointer rollback (candidate
// -> base) WITHOUT re-templating/redeploying the SW. Not deployed; Node vm
// tested only (test_sw_multibase.mjs), no real-browser claim.
//
// Design (deltas from single-base, everything else preserved):
//   * CONFIG.BASES: [{base, version}, ...] — default: base index +
//     r6 eff7 split candidate. Legacy injection {SEARCH_BASE, INDEX_VERSION}
//     still accepted (single-entry BASES) for compatibility.
//   * Per-base versioned caches: entoryx-search-precache-<version> and
//     entoryx-search-runtime-<version> for EACH configured base; a request
//     is routed to the longest matching base prefix (same origin only), so
//     versions never share a cache and cannot mix within a session (the
//     manifest a page loaded names its shard set, as before).
//   * Install precaches manifest_compact.json for every configured base
//     (still no shard precache, no skipWaiting on install). Install-time
//     precache failure (quota/network) rejects install — visible, as before.
//   * current.json pointer(s): parent of each base (deduped), network-first,
//     cached in a dedicated entoryx-search-pointer cache (the pointer sits
//     above versions; it must survive either version's cache lifecycle).
//     Offline: last cached pointer, else 504 offline_uncached.
//   * Manifests network-first into their own base's precache; shards/
//     trigram_all/canon_data/trigram/headline *.json.gz cache-first into
//     their own base's runtime, trimmed oldest-first to
//     MAX_RUNTIME_ENTRIES *per base* (worst-case runtime entries scale
//     with the number of configured bases — deploy config should keep
//     BASES to the live + rollback versions only).
//   * Activate deletes entoryx-search-* caches that are not a configured
//     base's precache/runtime and not the pointer cache; unrelated caches
//     untouched; clients.claim. Removing a base from BASES in a later SW
//     deploy is therefore how an old version's caches are retired.
//   * cache.put/trim failures (quota) are best-effort: the network
//     response is still returned (round-5 fix preserved for shard,
//     manifest and pointer paths).
//   * Everything else (pages, images, cross-origin, non-GET, JS under a
//     base, unconfigured version paths): pass through untouched.
// Deployment must template CONFIG.BASES (base path + version must match
// each manifest.version). Tests inject self.__ENTORYX_SEARCH_SW_CONFIG__.
'use strict';

const INJECTED = (typeof self !== 'undefined' &&
                  self.__ENTORYX_SEARCH_SW_CONFIG__) || {};
const CONFIG = Object.assign({
  BASES: [
    { base: 'https://search.entoryx.bond/candidate-r21-eff7-20261215/',
      version: 'prototype-21-universal-eff7-20261215' },
    { base: 'https://search.entoryx.bond/candidate-r22-eff7-20261215/',
      version: 'prototype-22-universal-eff7-20261215' },
  ],
  MAX_RUNTIME_ENTRIES: 800,
  PRECACHE: ['manifest_compact.json'],
}, INJECTED);
if (!INJECTED.BASES && INJECTED.SEARCH_BASE && INJECTED.INDEX_VERSION) {
  CONFIG.BASES = [{ base: INJECTED.SEARCH_BASE, version: INJECTED.INDEX_VERSION }];
}

const CACHE_PREFIX = 'entoryx-search-';
const POINTER_CACHE = `${CACHE_PREFIX}pointer`;
const SHARD_RE = /\/(shards|trigram_all|canon_data|trigram|headline)\/[^/]+\.json\.gz$/;
const precacheName = (b) => `${CACHE_PREFIX}precache-${b.version}`;
const runtimeName = (b) => `${CACHE_PREFIX}runtime-${b.version}`;

function searchUrl(base, path) {
  return new URL(path, base.base).href;
}
// Longest-prefix match so nested/overlapping bases route deterministically.
function matchBase(url) {
  let best = null;
  for (const b of CONFIG.BASES) {
    const baseUrl = new URL(b.base, self.location.origin);
    if (url.origin === baseUrl.origin &&
        url.pathname.startsWith(baseUrl.pathname) &&
        (!best || baseUrl.pathname.length > new URL(best.base, self.location.origin).pathname.length)) best = b;
  }
  return best;
}
function isPointerRequest(url) {
  if (url.origin !== self.location.origin) return false;
  // current.json lives one level above each versioned base: /search/current.json
  return url.pathname === '/search/current.json';
}
function offlineResponse(pathname) {
  return new Response(
    JSON.stringify({ error: 'offline_uncached', path: pathname }),
    { status: 504, headers: { 'Content-Type': 'application/json' } });
}

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - CONFIG.MAX_RUNTIME_ENTRIES;
  for (let i = 0; i < excess; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request, base) {
  const cache = await caches.open(runtimeName(base));
  const hit = await cache.match(request);
  if (hit) return hit;
  let response;
  try {
    response = await fetch(request);
  } catch (err) {
    return offlineResponse(new URL(request.url).pathname);
  }
  if (response.ok) {
    try {
      await cache.put(request, response.clone());
      await trimRuntimeCache(cache);
    } catch (err) { /* quota/trim failure: serve network response uncached */ }
  }
  return response;
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      try { await cache.put(request, response.clone()); }
      catch (err) { /* quota failure: serve network response uncached */ }
    }
    return response;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    return offlineResponse(new URL(request.url).pathname);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    for (const base of CONFIG.BASES) {
      const cache = await caches.open(precacheName(base));
      await cache.addAll(CONFIG.PRECACHE.map((p) => searchUrl(base, p)));
    }
    // Deliberately no skipWaiting(): page posts SKIP_WAITING when safe.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([POINTER_CACHE]);
    for (const base of CONFIG.BASES) {
      keep.add(precacheName(base));
      keep.add(runtimeName(base));
    }
    for (const name of await caches.keys()) {
      if (name.startsWith(CACHE_PREFIX) && !keep.has(name)) {
        await caches.delete(name);   // retired/obsolete version caches
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isPointerRequest(url)) {
    event.respondWith(networkFirst(request, POINTER_CACHE));
    return;
  }
  const base = matchBase(url);
  if (!base) return;                 // pass through (incl. unconfigured versions)
  if (url.pathname.endsWith('/manifest_compact.json') ||
      url.pathname.endsWith('/manifest.json')) {
    event.respondWith(networkFirst(request, precacheName(base)));
  } else if (SHARD_RE.test(url.pathname)) {
    event.respondWith(cacheFirst(request, base));
  }
  // Other files under a base (JS bundle etc.): pass through.
});
