// ENTORYX Universal Search v6.1-aliasword — PROTOTYPE (STAGING ONLY).
// Copy of stream-ab2/search/search-v6.mjs with ONE functional change for the
// alias word-entry merge candidate (see merge_alias_words.py /
// ACCEPTANCE_GATES.md): new flag F_ALIAS_WORD=64. When set, the entry's
// search field (a mid-alias token, e.g. native-script) is added as a scoring
// target capped at T_WORD (incl. fragment-in-query for combining-mark
// scripts); without the bit, behaviour is identical to v6
// (860/770 exact re-run is gate G3, NOT yet run for this file).
// Original v6 header follows.
// ENTORYX Universal Search v6 — JavaScript port (STAGING ONLY, not deployed).
// Single file: v4 base (below) + SearcherV6 subclass at end, port of
// stream-ab/search/search_v6.py. Use SearcherV6; SearcherV4 kept as base.
//
// Faithful port of the Python reference implementation:
//   search-prototype/common.py          (normalization / encoding)
//   search-prototype/search.py          (Searcher: shard picking, headline
//                                        trigram fallback)
//   search-prototype/mission12/search_v4.py (SearcherV4 scoring/rescues)
// Index format: search-prototype/index-v4 (manifest_compact.json preferred,
// full manifest.json also accepted).
//
// No dependencies. Runs in browsers and Node >= 18. All I/O goes through an
// injected loader so the same code is testable headlessly and cacheable by a
// service worker in production:
//
//   loader(path) -> Promise<{ bytes: number, data: any }>
//     path  e.g. "shards/s-64-61-6e-67.json.gz", "trigram_all/t-0308.json.gz"
//     bytes gzip bytes actually transferred for that file (Python parity:
//           file size on disk; browser loader reports compressed byteLength)
//     data  parsed JSON (already gunzipped by the loader)
//
// Byte accounting mirrors the Python prototype exactly:
//   bytes_fetched  logical bytes of every file the search touched
//                  (counted even on in-session cache hits, as Python does)
//   bytes_network  bytes for cache misses only (what actually downloads;
//                  0 on a warm repeat of the same query)
// The manifest is loaded once per session and reported separately
// (searcher.manifestBytes), matching evaluate.py.

export const KINDS = ['Movie', 'Person', 'Series', 'Song', 'Album', 'Artist', 'Company', 'OTT',
                      'Game', 'Anime', 'Manga', 'Character', 'Franchise', 'Esports', 'Comic', 'Book'];
export const F_ALIAS = 1, F_WORD = 2, F_PROVISIONAL = 4, F_HEADLINE = 8,
             F_WIKI = 16, F_JOINED = 32, F_ALIAS_WORD = 64;
const KIND_PRIOR = [20, 8, 16, 6, 4, 7, 10, 12, 14, 14, 12, 16, 12, 12, 12, 11];            // v4 prior
const KIND_PRIOR_V3 = [12, 10, 11, 4, 3, 5, 6, 7, 8, 8, 7, 9, 7, 7, 7, 6];        // headline-fallback prior
const ARTICLES = new Set(['the', 'a', 'an']);
const SPECIAL = { 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'đ': 'd',
                  'ł': 'l', 'þ': 'th', 'ð': 'd', 'ı': 'i' };

// ---------- common.py port ----------

// Python len() counts code points; JS .length counts UTF-16 units.
export const cpLen = (s) => [...s].length;
const cpFirst = (s) => [...s][0] ?? '';

const ASCII_RE = /^[\x00-\x7f]*$/;
export function fold(s) {
  if (!s) return '';
  s = String(s);
  if (ASCII_RE.test(s)) return s.toLowerCase();   // fast path, identical result
  s = s.normalize('NFC').toLowerCase();
  let out = '';
  for (const ch of s) {
    if (Object.prototype.hasOwnProperty.call(SPECIAL, ch)) { out += SPECIAL[ch]; continue; }
    if (ch.codePointAt(0) < 0x250) {
      // NFKD then drop combining marks (Python unicodedata.combining() != 0;
      // in this range those are exactly Mn/Me marks).
      for (const c of ch.normalize('NFKD')) {
        if (!/[\p{Mn}\p{Me}]/u.test(c)) out += c;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

const ALNUM_RE = /[\p{L}\p{N}]/u;   // Python str.isalnum() approximation
export function normalize(s) {
  const f = fold(s);
  if (ASCII_RE.test(f)) return f.replace(/[^a-z0-9]+/g, ' ').trim();
  let out = '';
  for (const ch of f) out += ALNUM_RE.test(ch) ? ch : ' ';
  return out.replace(/\s+/g, ' ').trim();
}

export function stripArticle(norm) {
  const parts = norm.split(' ');
  if (parts.length > 1 && ARTICLES.has(parts[0])) return parts.slice(1).join(' ');
  return norm;
}
export const filingNorm = (s) => stripArticle(normalize(s));
export const alnum = (norm) => norm.replace(/ /g, '');
export function slugify(s) {
  return fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
export function trigrams(norm) {
  const s = [...('  ' + norm + ' ')];
  const out = [];
  for (let i = 0; i + 3 <= s.length; i++) out.push(s.slice(i, i + 3).join(''));
  return out;
}
const _enc = new TextEncoder();
export function fnv1a(s) {
  let h = 2166136261;
  for (const b of _enc.encode(s)) {
    h ^= b;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
export function levenshtein(a, b, cap = 3) {
  const A = [...a], B = [...b];
  if (Math.abs(A.length - B.length) > cap) return cap + 1;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    let lo = i;
    for (let j = 1; j <= B.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1)));
      lo = Math.min(lo, cur[cur.length - 1]);
    }
    if (lo > cap) return cap + 1;
    prev = cur;
  }
  return prev[B.length];
}

// ---------- search_v4.py helpers ----------

const PAREN_RE = /\s*\([^()]*\)\s*$/;
export function baseTitle(title) {
  let t = title;
  for (;;) {
    const n = t.replace(PAREN_RE, '').trim();
    if (n === t || !n) return t;
    t = n;
  }
}

// Optimal string alignment (Levenshtein + adjacent transposition).
export function osaDistance(a, b, cap = 2) {
  const A = [...a], B = [...b];
  if (Math.abs(A.length - B.length) > cap) return cap + 1;
  let prev2 = null;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i, ...Array(B.length).fill(0)];
    let lo = i;
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) {
        cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      }
      lo = Math.min(lo, cur[j]);
    }
    if (lo > cap) return cap + 1;
    prev2 = prev; prev = cur;
  }
  return prev[B.length];
}

const ROMAN_RULES = [
  ['ph', 'f'], ['f', 'ph'], ['v', 'w'], ['w', 'v'], ['z', 'j'], ['j', 'z'],
  ['aa', 'a'], ['ee', 'i'], ['oo', 'u'], ['sh', 's'], ['chh', 'ch'],
  ['kh', 'k'], ['bh', 'b'], ['dh', 'd'], ['th', 't'], ['q', 'k'], ['x', 'ks'],
];
export function romanVariants(qnorm, limit = 3) {
  const out = [];
  for (const [a, b] of ROMAN_RULES) {
    if (qnorm.includes(a)) {
      const v = qnorm.replace(a, b);   // first occurrence, as Python replace(...,1)
      if (v !== qnorm && !out.includes(v)) out.push(v);
    }
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- manifest decoding ----------

function b64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// Compact manifest: shard sizes are raw (non-delta) varints, base64 packed.
export function decodeVarintList(b64) {
  const data = b64ToBytes(b64);
  const out = [];
  let i = 0;
  while (i < data.length) {
    let shift = 0, val = 0;
    for (;;) {
      const b = data[i++];
      val += (b & 0x7f) * 2 ** shift; shift += 7;
      if (!(b & 0x80)) break;
    }
    out.push(val);
  }
  return out;
}
// Trigram postings: delta-varint encoded ids, base64 packed.
export function decodeDeltaVarints(b64) {
  const data = b64ToBytes(b64);
  const out = [];
  let prev = 0, i = 0;
  while (i < data.length) {
    let shift = 0, val = 0;
    for (;;) {
      const b = data[i++];
      val += (b & 0x7f) * 2 ** shift; shift += 7;
      if (!(b & 0x80)) break;
    }
    prev += val;
    out.push(prev);
  }
  return out;
}

export function decodeManifest(m) {
  let shardKeys, shardBytes;
  if (m.shard_keys_joined !== undefined) {           // compact manifest
    shardKeys = m.shard_keys_joined === '' ? [] : m.shard_keys_joined.split('\n');
    shardBytes = decodeVarintList(m.shard_bytes_varint_b64);
  } else {                                            // full manifest
    shardKeys = m.shard_keys;
    shardBytes = m.shard_bytes;
  }
  if (shardKeys.length !== shardBytes.length) {
    throw new Error(`manifest shard key/byte count mismatch: ${shardKeys.length} vs ${shardBytes.length}`);
  }
  return { ...m, shard_keys: shardKeys, shard_bytes: shardBytes };
}

// ---------- searcher ----------

// Memoised normalization (Python lru_cache equivalents; shard scans repeat
// titles). Bounded: cleared wholesale at the cap, which only costs speed.
function memo(fn, cap = 400000) {
  const cache = new Map();
  return (s) => {
    let v = cache.get(s);
    if (v === undefined) {
      if (cache.size >= cap) cache.clear();
      v = fn(s);
      cache.set(s, v);
    }
    return v;
  };
}
const _fn = memo(filingNorm);
const _nz = memo(normalize);
const _fold = memo(fold);

// Python tuple sort on (-score, title.lower()): code-point order, stable.
function cmpCodePoints(a, b) {
  const A = [...a], B = [...b];
  const n = Math.min(A.length, B.length);
  for (let i = 0; i < n; i++) {
    const d = A[i].codePointAt(0) - B[i].codePointAt(0);
    if (d) return d;
  }
  return A.length - B.length;
}

export class SearcherV4 {
  /**
   * @param {object} manifest raw manifest JSON (compact or full)
   * @param {(path:string)=>Promise<{bytes:number,data:any}>} loader
   * @param {object} [opts] { manifestBytes, tolerateFetchErrors }
   *   tolerateFetchErrors: offline/partial mode — a failed shard fetch is
   *   recorded in fetch_errors and the search continues with what it has
   *   instead of throwing. Default false (Python parity for acceptance).
   */
  constructor(manifest, loader, opts = {}) {
    this.m = decodeManifest(manifest);
    this.loader = loader;
    this.manifestBytes = opts.manifestBytes ?? null;
    this.tolerateFetchErrors = !!opts.tolerateFetchErrors;
    this.shardBytes = new Map(this.m.shard_keys.map((k, i) => [k, this.m.shard_bytes[i]]));
    this.cache = new Map();       // path -> {bytes, data}; session cache
    this._qRaw = '';
    this._networkBytes = 0;       // reset per search
    this._fetchErrors = [];
  }

  clearCache() { this.cache.clear(); }

  async _load(sub, fname) {
    const path = `${sub}/${fname}`;
    let hit = this.cache.get(path);
    if (!hit) {
      hit = await this.loader(path);
      this.cache.set(path, hit);
      this._networkBytes += hit.bytes;
    }
    return hit;                   // {bytes, data}
  }

  static shardFname(key) {
    return 's-' + [...key].map((c) => c.codePointAt(0).toString(16)).join('-') + '.json.gz';
  }

  pickShards(token) {
    const keys = this.m.shard_keys;
    if (cpLen(token) < 2) {
      return [keys.filter((k) => k.replace(/\*+$/, '').startsWith(token)), true];
    }
    let best = null, bestLen = -1;
    const under = [];
    for (const key of keys) {
      const eff = key.replace(/\*+$/, '');
      if (token.startsWith(eff) && cpLen(eff) > bestLen) {
        if (key.endsWith('*') && best !== null && !best.endsWith('*')) {
          // star bucket only wins if no longer real key matches
        } else {
          best = key; bestLen = cpLen(eff);
        }
      }
      if (eff.startsWith(token) && cpLen(eff) > cpLen(token)) under.push(key);
    }
    if (best !== null && bestLen >= Math.min(cpLen(token), 2)) return [[best], false];
    if (under.length) return [under, true];
    return [best ? [best] : [], false];
  }

  // ---- v4 scoring (entry: [search, canonOrEmpty, year, kind, slug, host, flags, rank]) ----
  scoreEntry(e, qnorm, qtoks) {
    const [search, canon0, year, kind, , , flags, rank] = e;
    const canon = canon0 || search;
    if (flags & F_JOINED) {
      if (qtoks.length !== 1) return null;
      const joined = alnum(_fn(canon));
      let s;
      if (joined === qnorm) s = 945;
      else if (joined.startsWith(qnorm) && cpLen(qnorm) >= 7 && cpLen(qnorm) >= 0.75 * cpLen(joined)) {
        s = 760 - Math.min(60, (cpLen(joined) - cpLen(qnorm)) * 3);
      } else return null;
      return s + rank * 2 + KIND_PRIOR[kind] + (flags & F_HEADLINE ? 55 : 0);
    }
    const targets = [];
    if (!(flags & F_WORD)) targets.push(_fn(search));
    targets.push(_fn(canon));
    const bt = baseTitle(canon);
    if (bt !== canon) targets.push(_fn(bt));
    if (!(flags & F_WORD) && search !== canon) {
      const bs = baseTitle(search);
      if (bs !== search) targets.push(_fn(bs));
    }
    const exactA = _fn(search), exactB = _fn(canon);
    let best = -1;
    for (const t of targets.filter((v, i) => targets.indexOf(v) === i)) {
      if (!t) continue;
      const ttoks = t.split(' ');
      let s;
      if (t === qnorm) {
        s = (t === exactA || t === exactB) ? 1000 : 995;
      } else if (t.startsWith(qnorm)) {
        s = 850 - Math.min(110, (cpLen(t) - cpLen(qnorm)) * 5);
      } else if (qtoks.every((qt) => ttoks.includes(qt))) {
        const pos = Math.min(...qtoks.map((qt) => ttoks.indexOf(qt)));
        if (qtoks.length === 1) {
          s = 832 - Math.min(25, pos * 5) - Math.min(35, Math.floor(cpLen(t) / 2));
        } else {
          s = 760 - Math.min(25, pos * 5) - Math.min(35, Math.floor(cpLen(t) / 2));
          if (qtoks.length === ttoks.length) s += 80;
        }
      } else if (qtoks.every((qt) => ttoks.some((tt) => tt.startsWith(qt)))) {
        s = ttoks[0].startsWith(qtoks[0]) ? 700 : 665;
        s -= Math.min(40, Math.floor(cpLen(t) / 2));
        s += 15 * Math.min(2, qtoks.filter((qt) => ttoks.includes(qt)).length);
      } else if (t.includes(qnorm)) {
        s = 520 - Math.min(30, Math.floor(cpLen(t) / 3));
      } else {
        continue;
      }
      if (s > best) best = s;
    }
    if (best < 0) return null;
    best += rank * 2 + KIND_PRIOR[kind];
    if (flags & F_HEADLINE) best += 55;
    if (flags & F_ALIAS) best -= 12;
    if (flags & F_WORD) best -= 8;
    const qRaw = this._qRaw || qnorm;
    const tRaw = _nz(canon);
    const qFirst = qRaw.split(' ')[0], tFirst = tRaw.split(' ')[0];
    const qArt = ARTICLES.has(qFirst) && qRaw.includes(' ') ? qFirst : null;
    const tArt = ARTICLES.has(tFirst) && tRaw.includes(' ') ? tFirst : null;
    if (qArt && tArt === qArt) best += 25;
    else if (qArt && !tArt) best -= 45;
    else if (tArt && !qArt) best -= 45;
    if (best >= 900 && [0, 2, 3, 4, 8, 9, 10].includes(kind) && year) {
      best += Math.min(16, Math.max(0, Math.floor((Math.trunc(year) - 1960) / 4)));
    }
    if (flags & F_ALIAS) {
      // soft cap; Python floor division
      best = best > 1005 ? 1005 + Math.floor((best - 1005) / 10) : best;
    }
    return best;
  }

  typoScan(ents, qnorm, qtoks) {
    const out = [];
    const qFirst = cpFirst(qnorm);
    for (const e of ents) {
      const canon = e[1] || e[0];
      if (!e[0] || (_fold(cpFirst(e[0])) !== qFirst &&
                    !/^(the |a |an )/.test(e[0].toLowerCase()))) continue;
      if (Math.abs(cpLen(canon) - cpLen(qnorm)) > 6 &&
          Math.abs(cpLen(e[0]) - cpLen(qnorm)) > 6) continue;
      for (const t of [_fn(e[0]), _fn(canon)].filter((v, i, a) => a.indexOf(v) === i)) {
        if (!t || cpFirst(t) !== qFirst) continue;
        const ttoks = t.split(' ');
        const cands = qtoks.length === 1 ? [...ttoks, t] : [t];
        let appended = false;
        for (const c of cands) {
          if (Math.abs(cpLen(c) - cpLen(qnorm)) <= 2) {
            const d = osaDistance(qnorm, c, 2);
            if (d <= 2) {
              out.push([540 - d * 70 + (c === t ? 25 : 0) + e[7] * 2 + KIND_PRIOR[e[3]] +
                        (e[6] & F_HEADLINE ? 55 : 0) - (e[6] & F_ALIAS ? 12 : 0), e]);
              appended = true;
              break;
            }
          }
        }
        if (appended) break;
      }
    }
    return out;
  }

  // ---- all-catalogue trigram fallback (index-v4) ----
  async trigramAllFallback(qnorm, kindFilter, fetched) {
    const cfg = this.m.trigram_all;
    if (!cfg) return [];
    const tris = [...new Set(trigrams(qnorm))];
    const internal = tris.filter((t) => !t.includes(' '));
    const poolTris = internal.length >= 3 ? internal : tris;
    let picks;
    if (poolTris.length > 5) {
      const step = poolTris.length / 5;
      picks = [0, 1, 2, 3, 4].map((i) => poolTris[Math.floor(i * step)]);
    } else picks = poolTris;
    picks = [...new Set(picks)];
    const nBuckets = cfg.buckets;
    const overlap = new Map();          // encoded cid*2+headline_bit -> count
    for (const tri of picks) {
      const bi = fnv1a(tri) % nBuckets;
      const fname = `t-${String(bi).padStart(4, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('trigram_all', fname); }
      catch (err) { if (!this._tolerate(err, `trigram_all/${fname}`)) throw err; continue; }
      fetched.push([`trigram_all/t-${String(bi).padStart(4, '0')}`, loaded.bytes]);
      const b64 = loaded.data[tri];
      if (!b64) continue;
      for (const enc of decodeDeltaVarints(b64)) {
        overlap.set(enc, (overlap.get(enc) || 0) + 1);
      }
    }
    if (!overlap.size) return [];
    const per = cfg.per_shard;
    const rankedEnc = [...overlap.entries()]
      .sort((a, b) => (b[1] - a[1]) || ((b[0] % 2) - (a[0] % 2)) || (a[0] - b[0]))
      .slice(0, 80);
    const cands = rankedEnc.map(([enc]) => Math.floor(enc / 2));
    const overlapByCid = new Map(rankedEnc.map(([enc, cnt]) => [Math.floor(enc / 2), cnt]));
    const needed = [];
    for (const cid of cands) {
      const si = Math.floor(cid / per);
      if (!needed.includes(si)) needed.push(si);
      if (needed.length >= 6) break;
    }
    const dataMap = new Map();
    for (const si of needed) {
      const fname = `c-${String(si).padStart(4, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('canon_data', fname); }
      catch (err) { if (!this._tolerate(err, `canon_data/${fname}`)) throw err; continue; }
      fetched.push([`canon_data/c-${String(si).padStart(4, '0')}`, loaded.bytes]);
      loaded.data.forEach((e, j) => dataMap.set(si * per + j, e));
    }
    const out = [];
    const qtoks = qnorm.split(' ');
    const qjoined = alnum(qnorm);
    for (const cid of cands) {
      const e = dataMap.get(cid);
      if (!e) continue;
      // e: [title, year, kind, slug, host, flags, rank]
      if (kindFilter !== null && e[2] !== kindFilter) continue;
      const t = _fn(e[0]);
      const d = osaDistance(qnorm, t, 3);
      const dJoin = osaDistance(qjoined, alnum(t), 3);
      const tokOk = qtoks.every((qt) =>
        t.split(' ').some((tt) => osaDistance(qt, tt, 2) <= 2));
      if (d <= 3 || dJoin <= 2 || tokOk) {
        const dd = Math.min(d, dJoin + (qtoks.length === 1 ? 0 : 1));
        const score = 560 - Math.min(dd, 3) * 60 + overlapByCid.get(cid) * 12 +
                      e[6] * 2 + KIND_PRIOR[e[2]] + (e[5] & F_HEADLINE ? 55 : 0);
        out.push([score, [e[0], '', e[1], e[2], e[3] || slugify(e[0]), e[4], e[5], e[6]], true]);
      }
    }
    return out;
  }

  // ---- headline-only trigram fallback (v3 indexes; unused when trigram_all present) ----
  async trigramFallback(qnorm, kindFilter, fetched) {
    const tris = trigrams(qnorm);
    let picks = tris.length > 3
      ? [tris[Math.floor(tris.length / 4)], tris[Math.floor(tris.length / 2)],
         tris[Math.floor((3 * tris.length) / 4)]]
      : tris;
    picks = [...new Set(picks)];
    const nBuckets = this.m.trigram.buckets;
    const overlap = new Map();
    for (const tri of picks) {
      const bi = fnv1a(tri) % nBuckets;
      const fname = `t-${String(bi).padStart(3, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('trigram', fname); }
      catch (err) { if (!this._tolerate(err, `trigram/${fname}`)) throw err; continue; }
      fetched.push([`trigram/t-${String(bi).padStart(3, '0')}`, loaded.bytes]);
      const b64 = loaded.data[tri];
      if (!b64) continue;
      for (const hid of decodeDeltaVarints(b64)) overlap.set(hid, (overlap.get(hid) || 0) + 1);
    }
    if (!overlap.size) return [];
    const per = this.m.headline.per_shard;
    // Counter.most_common: count desc, ties by first-insertion order (stable sort)
    const cands = [...overlap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([h]) => h);
    const shardCov = new Map();
    for (const hid of cands) {
      const si = Math.floor(hid / per);
      shardCov.set(si, (shardCov.get(si) || 0) + 1);
    }
    const needed = [...shardCov.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([si]) => si);
    const head = new Map();
    for (const si of needed) {
      const fname = `h-${String(si).padStart(3, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('headline', fname); }
      catch (err) { if (!this._tolerate(err, `headline/${fname}`)) throw err; continue; }
      fetched.push([`headline/h-${String(si).padStart(3, '0')}`, loaded.bytes]);
      loaded.data.forEach((e, j) => head.set(si * per + j, e));
    }
    const HK = ['Album', 'Artist', 'Movie', 'Person', 'Series', 'Song'];
    const out = [];
    const qtoks = qnorm.split(' ');
    for (const hid of cands) {
      const e = head.get(hid);
      if (!e) continue;
      const [title, year, , slug, hkind] = e;
      const kindName = HK[hkind];
      const kind = KINDS.indexOf(kindName);
      if (kindFilter !== null && kind !== kindFilter) continue;
      const t = _fn(title);
      const d = levenshtein(qnorm, t, 3);
      const tokOk = qtoks.every((qt) =>
        t.split(' ').some((tt) => levenshtein(qt, tt, 2) <= 2));
      if (d <= 3 || tokOk) {
        const score = 430 - Math.min(d, 3) * 50 + overlap.get(hid) * 15 +
                      (kind >= 0 ? KIND_PRIOR_V3[kind] : 0);
        const y4 = String(year).slice(0, 4);
        out.push([score, [title, '', /^\d+$/.test(y4) ? parseInt(y4, 10) : 0,
                          kind, slug, -1, 0, 5], true]);
      }
    }
    return out;
  }

  _tolerate(err, path) {
    if (!this.tolerateFetchErrors) return false;
    this._fetchErrors.push({ path, error: String(err && err.message || err) });
    return true;
  }

  // ---- main search (v4 flow) ----
  async search(query, opts = {}) {
    const kindFilter = opts.kindFilter ?? null;
    const limit = opts.limit ?? 10;
    const allowDefer = opts.allowDefer ?? true;
    const t0 = performance.now();
    this._networkBytes = 0;
    this._fetchErrors = [];
    this._qRaw = normalize(query);
    const qnorm = filingNorm(query);
    const qtoks = qnorm ? qnorm.split(' ') : [];
    const fetched = [];
    const results = new Map();          // slug\0kind -> [score, entry, viaTrigram]
    let deferred = false;
    let typoBest = -1;

    const absorb = (scored) => {
      for (const [s, e] of scored) {
        const canon = e[1] || e[0];
        const slug = e[4] || slugify(canon);
        const k = slug + '\0' + e[3] + '\0' + e[5];
        if (!results.has(k) || s > results.get(k)[0]) results.set(k, [s, e, false]);
      }
    };
    const bestScore = () => {
      let b = -1;
      for (const [s] of results.values()) if (s > b) b = s;
      return b;
    };
    const scanShard = async (key, qn, qts, penalty = 0, label = 'shard') => {
      const fname = SearcherV4.shardFname(key);
      let loaded;
      try { loaded = await this._load('shards', fname); }
      catch (err) {
        if (!this._tolerate(err, `shards/${fname}`)) throw err;
        return [];
      }
      fetched.push([`${label}:${key}`, loaded.bytes]);
      const ents = loaded.data;
      const scored = [];
      for (const e of ents) {
        if (kindFilter !== null && e[3] !== kindFilter) continue;
        const s = this.scoreEntry(e, qn, qts);
        if (s !== null) scored.push([s - penalty, e]);
      }
      if (!scored.length || scored.reduce((m, [s]) => Math.max(m, s), -Infinity) < 650) {
        let typo = this.typoScan(
          ents.filter((e) => kindFilter === null || e[3] === kindFilter), qn, qts);
        typo = typo.map(([s, e]) => [s - penalty, e]);
        if (typo.length) typoBest = Math.max(typoBest, typo.reduce((m, [s]) => Math.max(m, s), -Infinity));
        scored.push(...typo);
      }
      absorb(scored);
      return scored;
    };

    if (qtoks.length && cpLen(alnum(qtoks[0])) >= 1) {
      let [keys, short] = this.pickShards(alnum(qnorm));
      const total = keys.reduce((sum, k) => sum + (this.shardBytes.get(k) || 0), 0);
      if (short && allowDefer && total > 128 * 1024) {
        deferred = true;
        keys = [];
      }
      for (const key of keys) await scanShard(key, qnorm, qtoks);
    }
    let best = bestScore();

    // multi-token rescue via later token shard (first token mistyped)
    if (best < 620 && typoBest < 430 && !deferred && qtoks.length >= 2) {
      const rescueToks = [...new Set(qtoks.slice(1).filter((t) => cpLen(t) >= 3))]
        .sort((a, b) => cpLen(b) - cpLen(a)).slice(0, 2);
      for (const rescueTok of rescueToks) {
        if (bestScore() >= 500) break;
        const [keys] = this.pickShards(rescueTok);
        for (const key of keys.slice(0, 1)) {
          const fname = SearcherV4.shardFname(key);
          let loaded;
          try { loaded = await this._load('shards', fname); }
          catch (err) {
            if (!this._tolerate(err, `shards/${fname}`)) throw err;
            continue;
          }
          fetched.push([`rescue-shard:${key}`, loaded.bytes]);
          for (const e of loaded.data) {
            if (kindFilter !== null && e[3] !== kindFilter) continue;
            const canon = e[1] || e[0];
            if (!(e[0] + ' ' + canon).toLowerCase().includes(rescueTok)) continue;
            for (const t of [_fn(e[0]), _fn(canon)].filter((v, i, a) => a.indexOf(v) === i)) {
              const ttoks = t.split(' ');
              let quality = 0;
              for (const qt of qtoks) {
                if (ttoks.includes(qt)) quality += 30;
                else if (ttoks.some((tt) => tt.startsWith(qt))) quality += 18;
                else if (ttoks.some((tt) => osaDistance(qt, tt, 1) <= 1)) quality += 10;
                else if (ttoks.some((tt) => osaDistance(qt, tt, 2) <= 2)) quality += 0;
                else { quality = -999; break; }
              }
              if (quality > -999) {
                const s = 460 + quality + e[7] * 2 + KIND_PRIOR[e[3]] +
                          (e[6] & F_HEADLINE ? 55 : 0);
                absorb([[s, e]]);
                break;
              }
            }
          }
        }
      }
      best = bestScore();
    }

    // romanization variant rescue (weak results, latin query)
    if (best < 520 && !deferred && qnorm && /^[\x00-\x7f]$/.test(cpFirst(qnorm))) {
      const seenKeys = new Set(
        fetched.filter(([f]) => f.includes(':')).map(([f]) => f.split(/:(.*)/s)[1]));
      for (const variant of romanVariants(qnorm, 2)) {
        if (bestScore() >= 700) break;
        const vtoks = variant.split(' ');
        const [keys] = this.pickShards(alnum(variant));
        for (const key of keys.slice(0, 1)) {
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          this._qRaw = variant;
          await scanShard(key, variant, vtoks, 45, 'roman-shard');
          this._qRaw = normalize(query);
        }
      }
      best = bestScore();
    }

    // trigram fallback: all-catalogue if present, else headline-only
    if (best < 560 && typoBest < 470 && !deferred) {
      let cands = [];
      if (this.m.trigram_all) {
        cands = await this.trigramAllFallback(qnorm, kindFilter, fetched);
      } else if (best < 400 && typoBest < 370) {
        cands = await this.trigramFallback(qnorm, kindFilter, fetched);
      }
      const existing = new Set([...results.keys()].map((k) => k.split('\0')[0]));
      for (const [s, e, via] of cands) {
        if (existing.has(e[4])) continue;
        const k = e[4] + '\0' + e[3] + '\0' + e[5];
        if (!results.has(k) || s > results.get(k)[0]) results.set(k, [s, e, via]);
      }
    }

    const ranked = [...results.values()].sort((x, y) =>
      (y[0] - x[0]) ||
      cmpCodePoints((x[1][1] || x[1][0]).toLowerCase(), (y[1][1] || y[1][0]).toLowerCase()));
    const hosts = this.m.hosts || [];
    const out = ranked.slice(0, limit).map(([s, e, via]) => {
      const canon = e[1] || e[0];
      const slug = e[4] || slugify(canon);
      const hostIdx = e[5];
      return {
        title: canon, matched: e[0], year: e[2],
        kind: e[3] >= 0 ? KINDS[e[3]] : 'Artist',
        slug, flags: e[6], score: s, via_trigram: via,
        host_idx: hostIdx,
        // hosts[] entries are URL prefixes ending in /<kind>/; -1 = unknown
        // host (series/songs/albums/live-added in index-v4) -> no URL yet.
        url: hostIdx >= 0 && hosts[hostIdx] ? hosts[hostIdx] + slug + '/' : null,
      };
    });
    return {
      query, results: out, fetched,
      bytes_fetched: fetched.reduce((sum, [, b]) => sum + b, 0),
      bytes_network: this._networkBytes,
      fetch_errors: this._fetchErrors,
      deferred_short_query: deferred,
      ms: Math.round((performance.now() - t0) * 10) / 10,
    };
  }
}

// ---------- v6 (port of stream-ab/search/search_v6.py, STAGING ONLY) ----------
// Lexicographic tiers, length-gated typo quality, IDF trigram candidates,
// transposition rescue. Index format unchanged (index-v5-patched).
export const T_SUB = 1, T_TYPO = 2, T_PREFIX = 3, T_WORD = 4, T_VARIANT = 5, T_EXACT = 6;
const pyRound = (x) => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };

export function tokQuality(qt, tt) {
  if (qt === tt) return 1.0;
  if (cpLen(qt) >= 3 && tt.startsWith(qt)) return 0.88 - 0.02 * Math.min(5, cpLen(tt) - cpLen(qt));
  if (cpLen(tt) >= 3 && qt.startsWith(tt)) return 0.84 - 0.02 * Math.min(5, cpLen(qt) - cpLen(tt));
  const d = osaDistance(qt, tt, 2);
  if (d > 2) return null;
  const sim = 1.0 - d / Math.max(cpLen(qt), cpLen(tt));
  if (cpLen(qt) <= 5 && d > 1) return null;
  if (sim < 0.66 && !(d === 1 && cpLen(qt) >= 2)) return null;
  return d === 1 ? Math.max(sim, 0.55) : sim;
}
export function approxQuality(qtoks, ttoks) {
  if (!qtoks.length || !ttoks.length) return null;
  let total = 0;
  for (const qt of qtoks) {
    let best = null;
    for (const tt of ttoks) {
      if (Math.abs(cpLen(qt) - cpLen(tt)) > 2 && !tt.startsWith(qt) && !qt.startsWith(tt)) continue;
      const q = tokQuality(qt, tt);
      if (q !== null && (best === null || q > best)) { best = q; if (best === 1.0) break; }
    }
    if (best === null) return null;
    total += best;
  }
  return total / qtoks.length;
}
export function typoScore(quality, extraTokens, e) {
  let s = 500 + 300 * quality - 18 * extraTokens;
  s += e[7] * 2 + KIND_PRIOR[e[3]];
  if (e[6] & F_HEADLINE) s += 35;
  if (e[6] & F_ALIAS) s -= 12;
  return pyRound(s);
}

export class SearcherV6 extends SearcherV4 {
  scoreEntryTiered(e, qnorm, qtoks) {
    const [search, canon0, year, kind, , , flags, rank] = e;
    const canon = canon0 || search;
    const qRaw = this._qRaw || qnorm;
    if (flags & F_JOINED) {
      if (qtoks.length !== 1) return null;
      const joined = alnum(_fn(canon));
      if (joined === qnorm) return [945 + rank * 2 + KIND_PRIOR[kind] + (flags & F_HEADLINE ? 55 : 0), T_VARIANT];
      if (joined.startsWith(qnorm) && cpLen(qnorm) >= 7 && cpLen(qnorm) >= 0.75 * cpLen(joined)) {
        const s = 760 - Math.min(60, (cpLen(joined) - cpLen(qnorm)) * 3);
        return [s + rank * 2 + KIND_PRIOR[kind] + (flags & F_HEADLINE ? 55 : 0), T_PREFIX];
      }
      return null;
    }
    const targets = [];
    if (!(flags & F_WORD) || (flags & F_ALIAS_WORD)) targets.push([_fn(search), 'search']);
    targets.push([_fn(canon), 'canon']);
    if (canon.includes('(')) { const bt = baseTitle(canon); if (bt !== canon) targets.push([_fn(bt), 'base']); }
    if (!(flags & F_WORD) && search !== canon && search.includes('(')) {
      const bs = baseTitle(search); if (bs !== search) targets.push([_fn(bs), 'base']);
    }
    let best = null; // [tier, score]
    if ((flags & F_ALIAS_WORD) && qtoks.length > 1 &&
        qtoks.includes(_fn(search))) {
      best = [T_WORD, 800];
    }
    const seen = new Set();
    for (const [t, src] of targets) {
      const key = t + '\0' + src;
      if (!t || seen.has(key)) continue;
      seen.add(key);
      const ttoks = t.split(' ');
      let tier, s;
      if (t === qnorm) {
        if ((flags & F_WORD) && src === 'search') { tier = T_WORD; s = 832; }
        else if (src === 'base' || (flags & F_ALIAS)) { tier = T_VARIANT; s = 995; }
        else if (_nz(canon) === qRaw || (src === 'search' && _nz(search) === qRaw)) { tier = T_EXACT; s = 1000; }
        else { tier = T_VARIANT; s = 998; }
      } else if (t.startsWith(qnorm)) {
        const boundary = cpLen(t) > cpLen(qnorm) && [...t][cpLen(qnorm)] === ' ';
        s = 850 - Math.min(110, (cpLen(t) - cpLen(qnorm)) * 5);
        tier = (flags & F_ALIAS_WORD) && src === 'search' ? T_WORD
          : (boundary && !(flags & F_ALIAS)) ? T_WORD : T_PREFIX;
      } else if (qtoks.every((qt) => ttoks.includes(qt))) {
        const pos = Math.min(...qtoks.map((qt) => ttoks.indexOf(qt)));
        if (qtoks.length === 1) s = 832 - Math.min(25, pos * 5) - Math.min(35, Math.floor(cpLen(t) / 2));
        else { s = 760 - Math.min(25, pos * 5) - Math.min(35, Math.floor(cpLen(t) / 2)); if (qtoks.length === ttoks.length) s += 80; }
        tier = ((flags & F_ALIAS_WORD) && src === 'search') ? T_WORD
          : (flags & F_ALIAS) ? T_PREFIX : T_WORD;
      } else if (qtoks.every((qt) => ttoks.some((tt) => tt.startsWith(qt)))) {
        s = ttoks[0].startsWith(qtoks[0]) ? 700 : 665;
        s -= Math.min(40, Math.floor(cpLen(t) / 2));
        s += 15 * Math.min(2, qtoks.filter((qt) => ttoks.includes(qt)).length);
        tier = T_PREFIX;
      } else if (t.includes(qnorm)) {
        s = 520 - Math.min(30, Math.floor(cpLen(t) / 3));
        tier = T_SUB;
      } else continue;
      if (best === null || tier > best[0] || (tier === best[0] && s > best[1])) best = [tier, s];
    }
    if (best === null) return null;
    let [tier, s] = best;
    s += rank * 2 + KIND_PRIOR[kind];
    if (flags & F_HEADLINE) s += 55;
    if (flags & F_ALIAS) s -= 12;
    if (flags & F_WORD) s -= 8;
    const qFirst = qRaw.split(' ')[0], tRaw = _nz(canon), tFirst = tRaw.split(' ')[0];
    const qArt = ARTICLES.has(qFirst) && qRaw.includes(' ') ? qFirst : null;
    const tArt = ARTICLES.has(tFirst) && tRaw.includes(' ') ? tFirst : null;
    if (qArt && tArt === qArt) s += 25;
    else if (qArt && !tArt) s -= 45;
    else if (tArt && !qArt) s -= 45;
    if (s >= 900 && [0, 2, 3, 4, 8, 9, 10].includes(kind) && year) {
      s += Math.min(16, Math.max(0, Math.floor((Math.trunc(year) - 1960) / 4)));
    }
    return [s, tier];
  }
  scoreEntry(e, qnorm, qtoks) { const r = this.scoreEntryTiered(e, qnorm, qtoks); return r ? r[0] : null; }

  typoScanV6(ents, qnorm, qtoks) {
    const out = [];
    const q0 = cpFirst(qnorm);
    for (const e of ents) {
      if (e[6] & F_JOINED) continue;
      const canon = e[1] || e[0];
      if (!e[0] || (cpFirst(e[0]).toLowerCase() !== q0 && cpFirst(canon).toLowerCase() !== q0 &&
                    !/^(the |a |an )/.test(e[0].toLowerCase()))) continue;
      if (Math.abs(cpLen(e[0]) - cpLen(qnorm)) > 16 && Math.abs(cpLen(canon) - cpLen(qnorm)) > 16) continue;
      let bestQ = null, bestExtra = 0;
      for (const t of [_fn(e[0]), _fn(canon)].filter((v, i, a) => a.indexOf(v) === i)) {
        if (!t || cpFirst(t) !== q0) continue;
        const qa = [...qnorm].slice(0, 3), ta = [...t].slice(0, 3);
        let same = 0; for (let i = 0; i < Math.min(qa.length, ta.length); i++) if (qa[i] === ta[i]) same++;
        if (same < 2) continue;
        const ttoks = t.split(' ');
        if (qtoks.length === 1) {
          for (const c of [...ttoks, t]) {
            if (Math.abs(cpLen(c) - cpLen(qnorm)) <= 2) {
              const q = tokQuality(qnorm, c);
              if (q !== null && q < 1.0 && (bestQ === null || q > bestQ)) { bestQ = q; bestExtra = Math.max(0, ttoks.length - 1); }
            }
          }
        } else {
          const q = approxQuality(qtoks, ttoks);
          if (q !== null && q < 1.0 && (bestQ === null || q > bestQ)) { bestQ = q; bestExtra = Math.max(0, ttoks.length - qtoks.length); }
        }
      }
      if (bestQ !== null) out.push([typoScore(bestQ, bestExtra, e), T_TYPO, e]);
    }
    return out;
  }

  async trigramV6(qnorm, qtoks, kindFilter, fetched) {
    const cfg = this.m.trigram_all;
    if (!cfg) return [];
    const tris = [...new Set(trigrams(qnorm))];
    const internal = tris.filter((t) => !t.includes(' '));
    const boundary = [];
    for (const tok of qtoks.slice(1)) {
      if (cpLen(tok) <= 2) for (const b of [' ' + tok, tok + ' ']) if (tris.includes(b)) boundary.push(b);
    }
    const picks = [...new Set([...internal.slice(0, 6), ...boundary])].slice(0, 8);
    if (!picks.length) return [];
    const weighted = new Map();
    for (const tri of picks) {
      const bi = fnv1a(tri) % cfg.buckets;
      const fname = `t-${String(bi).padStart(4, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('trigram_all', fname); }
      catch (err) { if (!this._tolerate(err, `trigram_all/${fname}`)) throw err; continue; }
      fetched.push([`trigram_all/t-${String(bi).padStart(4, '0')}`, loaded.bytes]);
      const b64 = loaded.data[tri];
      if (!b64) continue;
      const ids = decodeDeltaVarints(b64);
      const idf = Math.log(1 + 514746 / (1 + ids.length));
      for (const enc of ids) {
        const cid = Math.floor(enc / 2);
        weighted.set(cid, (weighted.get(cid) || 0) + idf + (enc % 2 ? 0.5 : 0));
      }
    }
    if (!weighted.size) return [];
    // Counter.most_common(200): weight desc, ties by insertion order (stable sort)
    const ranked = [...weighted.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([cid]) => cid);
    const per = cfg.per_shard;
    const needed = []; let covered = 0;
    for (const cid of ranked) {
      const si = Math.floor(cid / per);
      if (!needed.includes(si)) { if (needed.length >= 12) continue; needed.push(si); }
      covered++;
      if (covered >= 160) break;
    }
    const dataMap = new Map();
    for (const si of needed) {
      const fname = `c-${String(si).padStart(4, '0')}.json.gz`;
      let loaded;
      try { loaded = await this._load('canon_data', fname); }
      catch (err) { if (!this._tolerate(err, `canon_data/${fname}`)) throw err; continue; }
      fetched.push([`canon_data/c-${String(si).padStart(4, '0')}`, loaded.bytes]);
      loaded.data.forEach((e, j) => dataMap.set(si * per + j, e));
    }
    const out = [];
    for (const cid of ranked) {
      const e = dataMap.get(cid);
      if (!e) continue;
      if (kindFilter !== null && e[2] !== kindFilter) continue;
      const t = _fn(e[0]);
      const ttoks = t.split(' ');
      let q = approxQuality(qtoks, ttoks);
      if (q === null || q >= 1.0) {
        if (qtoks.length === 1) {
          const qj = tokQuality(qnorm, alnum(t));
          if (qj !== null && qj < 1.0) q = qj; else continue;
        } else continue;
      }
      const entry = [e[0], '', e[1], e[2], e[3] || slugify(e[0]), e[4], e[5], e[6]];
      out.push([typoScore(q, Math.max(0, ttoks.length - qtoks.length), entry), T_TYPO, entry, true]);
    }
    return out;
  }

  async search(query, opts = {}) {
    const kindFilter = opts.kindFilter ?? null;
    const limit = opts.limit ?? 10;
    const allowDefer = opts.allowDefer ?? true;
    const t0 = performance.now();
    this._networkBytes = 0;
    this._fetchErrors = [];
    this._qRaw = normalize(query);
    const qnorm = filingNorm(query);
    const qtoks = qnorm ? qnorm.split(' ') : [];
    const fetched = [];
    const results = new Map(); // slug\0kind -> [score, tier, entry, via]
    let deferred = false;
    const absorb = (scored) => {
      for (const [s, tier, e] of scored) {
        const canon = e[1] || e[0];
        const slug = e[4] || slugify(canon);
        const k = slug + '\0' + e[3] + '\0' + e[5];
        if (!results.has(k) || tier > results.get(k)[1] || (tier === results.get(k)[1] && s > results.get(k)[0])) {
          results.set(k, [s, tier, e, false]);
        }
      }
    };
    const bestPair = () => {
      let bt = -1, bs = 0;
      for (const [s, tier] of results.values()) if (tier > bt || (tier === bt && s > bs)) { bt = tier; bs = s; }
      return [bt, bs];
    };
    const strongPrefix = () => { const [bt, bs] = bestPair(); return bt === T_PREFIX && bs >= 790; };
    const scanShard = async (key, qn, qts, penalty = 0, label = 'shard') => {
      const fname = SearcherV4.shardFname(key);
      let loaded;
      try { loaded = await this._load('shards', fname); }
      catch (err) { if (!this._tolerate(err, `shards/${fname}`)) throw err; return []; }
      fetched.push([`${label}:${key}`, loaded.bytes]);
      const ents = loaded.data;
      const scored = [];
      for (const e of ents) {
        if (kindFilter !== null && e[3] !== kindFilter) continue;
        const r = this.scoreEntryTiered(e, qn, qts);
        if (r !== null) scored.push([r[0] - penalty, r[1], e]);
      }
      absorb(scored);
      const [btier] = bestPair();
      let strong = 0; for (const [, t] of results.values()) if (t >= T_WORD) strong++;
      if (btier < T_EXACT && (btier < T_WORD || strong < 10)) {
        const typo = this.typoScanV6(ents.filter((e) => kindFilter === null || e[3] === kindFilter), qn, qts);
        absorb(typo.map(([s, tier, e]) => [s - penalty, tier, e]));
      }
      return scored;
    };

    if (qtoks.length && cpLen(alnum(qtoks[0])) >= 1) {
      let [keys, short] = this.pickShards(alnum(qnorm));
      const total = keys.reduce((sum, k) => sum + (this.shardBytes.get(k) || 0), 0);
      if (short && allowDefer && total > 128 * 1024) { deferred = true; keys = []; }
      for (const key of keys) await scanShard(key, qnorm, qtoks);
    }

    // multi-token rescue via later exact token (deterministic order)
    {
      let [btier, bscore] = bestPair();
      if (qtoks.length >= 2 && !deferred && btier < T_VARIANT &&
          !(btier >= T_WORD && bscore >= 780) && !strongPrefix()) {
        const rescueToks = [...new Set(qtoks.slice(1).filter((t) => cpLen(t) >= 3))]
          .sort((a, b) => (cpLen(b) - cpLen(a)) || cmpCodePoints(a, b)).slice(0, 2);
        for (const rescueTok of rescueToks) {
          [btier, bscore] = bestPair();
          if (btier >= T_WORD && bscore >= 780) break;
          if (btier === T_TYPO && bscore >= 760) break;
          const [keys] = this.pickShards(rescueTok);
          for (const key of keys.slice(0, 1)) {
            const fname = SearcherV4.shardFname(key);
            let loaded;
            try { loaded = await this._load('shards', fname); }
            catch (err) { if (!this._tolerate(err, `shards/${fname}`)) throw err; continue; }
            fetched.push([`rescue-shard:${key}`, loaded.bytes]);
            const scored = [];
            for (const e of loaded.data) {
              if (kindFilter !== null && e[3] !== kindFilter) continue;
              if (e[6] & F_JOINED) continue;
              const canon = e[1] || e[0];
              const targets = [_fn(canon)];
              if (!(e[6] & F_WORD) || (e[6] & F_ALIAS_WORD)) targets.push(_fn(e[0]));
              if ((e[6] & F_ALIAS_WORD) && _fn(e[0]) === rescueTok) {
                scored.push([800 + e[7] * 2 + KIND_PRIOR[e[3]] +
                  (e[6] & F_HEADLINE ? 55 : 0) - 20, T_WORD, e]);
                continue;
              }
              for (const t of [...new Set(targets)]) {
                const ttoks = t.split(' ');
                if (!ttoks.includes(rescueTok)) continue;
                const q = approxQuality(qtoks, ttoks);
                if (q !== null && q < 1.0) {
                  scored.push([typoScore(q, Math.max(0, ttoks.length - qtoks.length), e), T_TYPO, e]);
                  break;
                }
              }
            }
            absorb(scored);
          }
        }
      }
    }

    // romanization variant rescue (weak results, latin query)
    {
      const [btier, bscore] = bestPair();
      if (bscore < 620 && btier < T_WORD && !deferred && !strongPrefix() &&
          qnorm && /^[\x00-\x7f]$/.test(cpFirst(qnorm))) {
        const seenKeys = new Set(fetched.filter(([f]) => f.includes(':')).map(([f]) => f.slice(f.indexOf(':') + 1)));
        const variants = romanVariants(qnorm, 3)
          .filter((v) => !(qnorm.startsWith('x') && v.startsWith('ks'))).slice(0, 2);
        for (const variant of variants) {
          const [bt] = bestPair();
          if (bt >= T_WORD) break;
          const [keys] = this.pickShards(alnum(variant));
          for (const key of keys.slice(0, 1)) {
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            this._qRaw = variant;
            await scanShard(key, variant, variant.split(' '), 45, 'roman-shard');
            this._qRaw = normalize(query);
          }
        }
      }
    }

    // adjacent-transposition variant rescue (single token, weak only)
    {
      const [btier, bscore] = bestPair();
      if (!deferred && qtoks.length === 1 && cpLen(qnorm) >= 5 && btier < T_WORD &&
          !strongPrefix() && !(btier === T_TYPO && bscore >= 790)) {
        const qa = [...qnorm];
        const variants = [];
        for (let i = 0; i < qa.length - 1; i++) {
          if (qa[i] === qa[i + 1]) continue;
          const v = [...qa.slice(0, i), qa[i + 1], qa[i], ...qa.slice(i + 2)].join('');
          const [keys, short] = this.pickShards(alnum(v));
          if (keys.length && !short) variants.push([this.shardBytes.get(keys[0]) || 0, v, keys[0]]);
        }
        const uniq = [...new Map(variants.map((x) => [JSON.stringify(x), x])).values()]
          .sort((a, b) => (a[0] - b[0]) || cmpCodePoints(a[1], b[1]) || cmpCodePoints(a[2], b[2]));
        let spent = 0;
        for (const [est, variant, key] of uniq) {
          if (spent + est > 48 * 1024) continue;
          if (fetched.some(([f]) => f === `shard:${key}`)) continue;
          spent += est;
          this._qRaw = variant;
          await scanShard(key, variant, [variant], 30, 'transpose-shard');
          this._qRaw = normalize(query);
          const [bt] = bestPair();
          if (bt >= T_VARIANT) break;
        }
      }
    }

    // gated trigram typo candidates
    {
      const [btier, bscore] = bestPair();
      if (!deferred && qnorm && btier < T_WORD && !strongPrefix() &&
          !(btier === T_TYPO && bscore >= (qtoks.length === 1 ? 790 : 750))) {
        const existing = new Set([...results.keys()].map((k) => k.split('\0')[0]));
        for (const [s, tier, e, via] of await this.trigramV6(qnorm, qtoks, kindFilter, fetched)) {
          if (existing.has(e[4])) continue;
          const k = e[4] + '\0' + e[3] + '\0' + e[5];
          if (!results.has(k) || tier > results.get(k)[1] || (tier === results.get(k)[1] && s > results.get(k)[0])) {
            results.set(k, [s, tier, e, via]);
          }
        }
      }
    }

    const ranked = [...results.values()].sort((x, y) =>
      (y[1] - x[1]) || (y[0] - x[0]) ||
      cmpCodePoints((x[2][1] || x[2][0]).toLowerCase(), (y[2][1] || y[2][0]).toLowerCase()));
    const hosts = this.m.hosts || [];
    const out = ranked.slice(0, limit).map(([s, tier, e, via]) => {
      const canon = e[1] || e[0];
      const slug = e[4] || slugify(canon);
      const hostIdx = e[5];
      return {
        title: canon, matched: e[0], year: e[2],
        kind: e[3] >= 0 ? KINDS[e[3]] : 'Artist',
        slug, flags: e[6], score: s, tier, via_trigram: via,
        host_idx: hostIdx,
        url: hostIdx >= 0 && hosts[hostIdx] ? hosts[hostIdx] + slug + '/' : null,
      };
    });
    return {
      query, results: out, fetched,
      bytes_fetched: fetched.reduce((sum, [, b]) => sum + b, 0),
      bytes_network: this._networkBytes,
      fetch_errors: this._fetchErrors,
      deferred_short_query: deferred,
      ms: Math.round((performance.now() - t0) * 10) / 10,
    };
  }
}
