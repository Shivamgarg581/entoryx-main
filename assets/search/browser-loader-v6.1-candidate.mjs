// Browser loader for SearcherV6.1 alias-word candidate (STAGING ONLY).
// Round 5: copy of stream-ab3 browser-loader-v6.mjs, import repointed to the
// checkpoint-local v6.1 searcher, candidate constants added, and an explicit
// last-known-good pointer fallback added for G7 rehearsal (see below).
// Original round-3 header: adapted from js-port/browser-loader.mjs (v4).
// Fetches <baseUrl>/<path> where path is e.g. "shards/s-....json.gz".
// The service worker (service-worker-v6.js) intercepts these fetches and
// serves repeat shard requests cache-first, so bytes_network reported by
// the searcher is an upper bound once the SW cache is warm across sessions
// (the page cannot see SW cache hits; use PerformanceResourceTiming
// transferSize === 0 to detect them if exact metering is ever needed).
import { SearcherV6 } from './search-v6.1-aliasword.mjs';

export const BASE_VERSION = 'prototype-8-universal-eff7-20261215';
export const BASE_PATH = 'https://search.entoryx.bond/candidate-r8-eff7-20261215/';
export const CANDIDATE_VERSION = 'prototype-9-universal-eff7-20261215';
export const CANDIDATE_PATH = 'https://search.entoryx.bond/candidate-r9-eff7-20261215/';

export class SearchFetchError extends Error {
  constructor(path, status) {
    super(`search fetch failed: ${path} (HTTP ${status})`);
    this.path = path;
    this.status = status;
  }
}

async function gunzipJson(buf) {
  const bytes = new Uint8Array(buf);
  const isGzip = bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) {
    // Server already decoded (Content-Encoding: gzip) or served plain JSON.
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable in this browser');
  }
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

export function browserLoader(baseUrl, fetchImpl = fetch) {
  const base = baseUrl.replace(/\/?$/, '/');
  return async (relPath) => {
    const res = await fetchImpl(base + relPath);
    if (!res.ok) throw new SearchFetchError(relPath, res.status);
    const buf = await res.arrayBuffer();
    return { bytes: buf.byteLength, data: await gunzipJson(buf) };
  };
}

/**
 * Load manifest_compact.json once per session and return a ready searcher.
 * tolerateFetchErrors defaults to true in the browser: offline with an
 * uncached shard degrades to partial results + fetch_errors, never a crash.
 * A manifest failure still throws: without a manifest there is no shard map,
 * and silently searching nothing would hide a broken deployment.
 */
export async function loadBrowserSearcher(baseUrl, opts = {}) {
  const base = baseUrl.replace(/\/?$/, '/');
  const fetchImpl = opts.fetchImpl || fetch;
  const res = await fetchImpl(base + (opts.manifestName || 'manifest_compact.json'));
  if (!res.ok) throw new SearchFetchError('manifest_compact.json', res.status);
  const manifest = await res.json();
  return new SearcherV6(manifest, browserLoader(base, fetchImpl), {
    tolerateFetchErrors: true,
    ...opts,
  });
}

/**
 * Version pointer: a tiny current.json served network-first (SW) naming the
 * live index version + base path, e.g.
 *   {"version":"prototype-5-patched-staging","base":"/search/index-v5-patched/"}
 * Deploy = publish new versioned path, then flip pointer. Rollback = flip
 * pointer back; versioned paths are immutable, so no file is ever mutated
 * under a cached client. A session that already loaded a manifest keeps
 * using that version's shard set until reload (no mixed-version search).
 * Relative base is resolved against the pointer URL.
 */
export async function resolvePointer(pointerUrl, fetchImpl = fetch) {
  const res = await fetchImpl(pointerUrl, { cache: 'no-store' });
  if (!res.ok) throw new SearchFetchError('current.json', res.status);
  const ptr = await res.json();
  if (!ptr || typeof ptr.version !== 'string' || typeof ptr.base !== 'string') {
    throw new Error('invalid search version pointer');
  }
  return { version: ptr.version, baseUrl: new URL(ptr.base, pointerUrl).href };
}

export async function loadSearcherViaPointer(pointerUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  const { version, baseUrl } = await resolvePointer(pointerUrl, fetchImpl);
  const searcher = await loadBrowserSearcher(baseUrl, { ...opts, fetchImpl });
  if (searcher.m.version !== version) {
    throw new Error(
      `pointer/manifest version mismatch: pointer ${version}, manifest ${searcher.m.version}`);
  }
  return { searcher, version, baseUrl };
}

/**
 * Pointer load with explicit last-known-good fallback (round-5 G7 addition).
 * The strict loadSearcherViaPointer above still throws on a corrupt/missing
 * pointer or pointer/manifest mismatch (visible failure, no guessing). This
 * wrapper is for the rehearsed deploy shape only: caller supplies the
 * fallback {version, baseUrl} it last verified (normally the base version);
 * on ANY pointer-path failure it loads that fallback, verifies its manifest
 * version, and reports fellBack + reason so the failure is never silent.
 * If the fallback itself fails, that error propagates.
 */
export async function loadSearcherViaPointerWithFallback(pointerUrl, opts = {}) {
  const fetchImpl = opts.fetchImpl || fetch;
  try {
    const r = await loadSearcherViaPointer(pointerUrl, { ...opts, fetchImpl });
    return { ...r, fellBack: false, fallbackReason: null };
  } catch (err) {
    const fb = opts.fallback;
    if (!fb || typeof fb.version !== 'string' || typeof fb.baseUrl !== 'string') throw err;
    const searcher = await loadBrowserSearcher(fb.baseUrl, { ...opts, fetchImpl });
    if (searcher.m.version !== fb.version) {
      throw new Error(
        `fallback pointer/manifest version mismatch: fallback ${fb.version}, manifest ${searcher.m.version} (original error: ${err.message})`);
    }
    return { searcher, version: fb.version, baseUrl: fb.baseUrl,
             fellBack: true, fallbackReason: String(err && err.message || err) };
  }
}
