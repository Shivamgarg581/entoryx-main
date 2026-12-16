// ENTORYX search UI: category filter exact in-engine; year filters top matches (labelled); no country/language field, never faked.
import { loadSearcherViaPointerWithFallback, BASE_VERSION, BASE_PATH }
  from './browser-loader-v6.1-candidate.mjs';

export const POINTER_URL = '/search/current.json';
export const MIN_QUERY_LENGTH = 2;
export const DISPLAY_LIMIT = 10;
export const YEAR_FETCH_LIMIT = 50;
export const YEAR_MIN = 1000;
export const YEAR_MAX = 2100;

/** Category options: URL value -> engine kindFilter code (null = all). */
export const KIND_OPTIONS = [
  { value: '', label: 'All categories', kind: null, kindFilter: null },
  { value: 'movie', label: 'Movies', kind: 'Movie', kindFilter: 0 },
  { value: 'person', label: 'People', kind: 'Person', kindFilter: 1 },
  { value: 'series', label: 'Series', kind: 'Series', kindFilter: 2 },
  { value: 'song', label: 'Songs', kind: 'Song', kindFilter: 3 },
  { value: 'album', label: 'Albums', kind: 'Album', kindFilter: 4 },
  { value: 'artist', label: 'Artists', kind: 'Artist', kindFilter: 5 },
  { value: 'company', label: 'Companies', kind: 'Company', kindFilter: 6 },
  { value: 'ott', label: 'OTT', kind: 'OTT', kindFilter: 7 },
  { value: 'game', label: 'Games', kind: 'Game', kindFilter: 8 },
  { value: 'anime', label: 'Anime', kind: 'Anime', kindFilter: 9 },
  { value: 'manga', label: 'Manga', kind: 'Manga', kindFilter: 10 },
  { value: 'character', label: 'Characters', kind: 'Character', kindFilter: 11 },
  { value: 'franchise', label: 'Franchises', kind: 'Franchise', kindFilter: 12 },
  { value: 'esports', label: 'Esports', kind: 'Esports', kindFilter: 13 },
  { value: 'comic', label: 'Comics', kind: 'Comic', kindFilter: 14 },
  { value: 'book', label: 'Books', kind: 'Book', kindFilter: 15 },
  { value: 'event', label: 'Events', kind: 'Event', kindFilter: 16 },
  { value: 'podcast', label: 'Podcasts', kind: 'Podcast', kindFilter: 17 },
  { value: 'label', label: 'Labels', kind: 'Label', kindFilter: 18 },
  { value: 'author', label: 'Authors', kind: 'Author', kindFilter: 19 },
  { value: 'venue', label: 'Venues', kind: 'Venue', kindFilter: 20 },
];

/** Normalise a raw input value for searching / state decisions. */
export function normalizeQuery(raw) {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

/** 'empty' | 'too-short' | 'ready' for a raw input value. */
export function queryState(raw) {
  const q = normalizeQuery(raw);
  if (q.length === 0) return 'empty';
  if (q.length < MIN_QUERY_LENGTH) return 'too-short';
  return 'ready';
}

export const TOO_SHORT_HINT =
  'Type at least two characters to search.';

/** Valid category URL value, or '' (all) for anything unrecognised. */
export function normalizeKind(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  return KIND_OPTIONS.some((o) => o.value === v) ? v : '';
}

/** Engine kindFilter code for a category value (null = all categories). */
export function kindFilterFor(raw) {
  const v = normalizeKind(raw);
  return KIND_OPTIONS.find((o) => o.value === v).kindFilter;
}

/** Human label for a category value ('Movies', 'All categories', …). */
export function kindLabelFor(raw) {
  const v = normalizeKind(raw);
  return KIND_OPTIONS.find((o) => o.value === v).label;
}

/**
 * Validate a year filter input.
 * Empty -> { ok: true, year: null } (no year filter).
 * A 4-digit year in [YEAR_MIN, YEAR_MAX] -> { ok: true, year }.
 * Anything else -> { ok: false, year: null, message }.
 */
export function validateYear(raw) {
  const s = String(raw ?? '').trim();
  if (s === '') return { ok: true, year: null, message: '' };
  if (!/^\d{4}$/.test(s)) {
    return { ok: false, year: null,
             message: 'Enter a four-digit year, or leave the year blank.' };
  }
  const year = Number(s);
  if (year < YEAR_MIN || year > YEAR_MAX) {
    return { ok: false, year: null,
             message: `Enter a year between ${YEAR_MIN} and ${YEAR_MAX}, or leave the year blank.` };
  }
  return { ok: true, year, message: '' };
}

/** Engine options for a filter state: exact kind, wider fetch for year. */
export function searchOptionsFor({ kind = '', year = null } = {}) {
  return {
    kindFilter: kindFilterFor(kind),
    limit: year ? YEAR_FETCH_LIMIT : DISPLAY_LIMIT,
  };
}

/** Exact-year filter over fetched results (year null = unchanged copy). */
export function applyYearFilter(results, year) {
  if (!year) return [...results];
  return results.filter((r) => Number(r.year) === year);
}

/** Query string for a search state (empty q/kind/year omitted). */
export function buildSearchParams({ q = '', kind = '', year = null } = {}) {
  const p = new URLSearchParams();
  const query = normalizeQuery(q);
  if (query) p.set('q', query);
  const k = normalizeKind(kind);
  if (k) p.set('kind', k);
  if (year) p.set('year', String(year));
  return p.toString();
}

/**
 * Parse a search state from a query string / URLSearchParams.
 * Unknown kind -> all categories; invalid year -> year null but the raw
 * value is kept in yearRaw so the UI can show what was in the URL.
 */
export function parseSearchParams(search) {
  const p = search instanceof URLSearchParams
    ? search : new URLSearchParams(String(search ?? ''));
  const yearRaw = (p.get('year') ?? '').trim();
  const y = validateYear(yearRaw);
  return {
    q: normalizeQuery(p.get('q') ?? ''),
    kind: normalizeKind(p.get('kind') ?? ''),
    year: y.ok ? y.year : null,
    yearRaw,
    yearValid: y.ok,
  };
}

/**
 * Next focus index for arrow/Home/End/PageUp/PageDown keys.
 * -1 = the input itself. Page keys move by 5, clamped to the list.
 */
export function moveIndex(current, key, count) {
  if (count <= 0) return -1;
  switch (key) {
    case 'ArrowDown': return current < count - 1 ? current + 1 : current;
    case 'ArrowUp': return current > 0 ? current - 1 : -1;
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'PageDown': return Math.min(current + 5, count - 1);
    case 'PageUp': return current - 5 >= 0 ? current - 5 : -1;
    default: return current;
  }
}

/** Text equivalent of one result row (title, kind, year). */
export function resultLabel(r) {
  const bits = [r.title];
  if (r.kind) bits.push(r.kind);
  if (r.year) bits.push(String(r.year));
  return bits.join(', ');
}

/**
 * Screen-reader announcement for a completed search.
 * opts: { kind, year, fetchedCount } — when a year filter was applied,
 * the announcement states it filtered the top YEAR_FETCH_LIMIT matches
 * (fetchedCount = matches before the year filter), so a zero or small
 * count is never mistaken for "nothing exists in that year".
 */
export function announcement(count, query, top, opts = {}) {
  const kind = normalizeKind(opts.kind ?? '');
  const scope = [
    kind ? ` in ${kindLabelFor(kind).toLowerCase()}` : '',
    opts.year ? ` from ${opts.year}` : '',
  ].join('');
  if (count === 0) {
    if (opts.year) {
      return `No results for "${query}"${scope} among the top ` +
        `${YEAR_FETCH_LIMIT} matches. Try removing the year, or a ` +
        'different spelling or a shorter search.';
    }
    return `No results for "${query}"${scope}. Try a different spelling or a shorter search.`;
  }
  let head = `${count} result${count === 1 ? '' : 's'} for "${query}"${scope}.`;
  if (opts.year) {
    head += ` Filtered from the top ${YEAR_FETCH_LIMIT} matches` +
      (typeof opts.fetchedCount === 'number'
        ? ` (${opts.fetchedCount} before the year filter).` : '.');
  }
  return top ? `${head} Top result: ${resultLabel(top)}.` : head;
}



/** Display label for a result kind, falling back to its URL section. */
export function kindDisplayLabel(res) {
  const opt = KIND_OPTIONS.find((o) => o.kind === res.kind);
  if (opt) return opt.label.replace(/s$/, '');
  const m = String(res.url || '').match(/entoryx\.bond\/([^/]+)\//);
  const byPath = { movie: 'Movie', series: 'Series', person: 'Person', song: 'Song',
    album: 'Album', 'music-artist': 'Artist', company: 'Company', ott: 'OTT',
    game: 'Game', anime: 'Anime', manga: 'Manga', character: 'Character',
    franchise: 'Franchise', esports: 'Esports', comic: 'Comic', book: 'Book',
    event: 'Event', podcast: 'Podcast', label: 'Label', author: 'Author',
    venue: 'Venue', ceremony: 'Ceremony', category: 'Award category' };
  return (m && byPath[m[1]]) || 'ENTORYX';
}
export const EMPTY_HINT = 'Search movies, series, people, songs, albums, artists, ' +
  'companies, OTT, games, anime, manga, characters, franchises, esports, comics, ' +
  'books, events, podcasts, labels, authors and venues.';

/** Related-query suggestions for typo/partial rescue: shorter forms of
 *  the query (drop last/first word, first word only, punctuation-free).
 *  Never includes the query itself; each is >= MIN_QUERY_LENGTH. */
export function relatedQueries(raw) {
  const q = normalizeQuery(raw);
  const words = q.split(' ').filter(Boolean);
  const out = [];
  const add = (s) => { s = normalizeQuery(s);
    if (s.length >= MIN_QUERY_LENGTH && s.toLowerCase() !== q.toLowerCase()
        && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s); };
  if (words.length > 1) { add(words.slice(0, -1).join(' ')); add(words[0]); add(words.slice(1).join(' ')); }
  add(q.replace(/[^\p{L}\p{N} ]+/gu, ' '));
  if (words.length === 1 && q.length > 4) add(q.slice(0, -1));
  return out.slice(0, 4);
}

/** Per-kind counts of a result set, for disambiguation filter chips. */
export function kindCounts(results) {
  const by = new Map();
  for (const r of results || []) {
    const opt = KIND_OPTIONS.find((o) => o.kind === r.kind);
    if (!opt) continue;
    by.set(opt.value, (by.get(opt.value) || 0) + 1);
  }
  return [...by.entries()].map(([value, count]) => ({
    value, count, label: KIND_OPTIONS.find((o) => o.value === value).label,
  })).sort((a, b) => b.count - a.count);
}

/** Normalised titles appearing more than once (same name, different records). */
export function duplicateTitles(results) {
  const seen = new Map();
  for (const r of results || []) {
    const k = String(r.title || '').trim().toLowerCase();
    if (k) seen.set(k, (seen.get(k) || 0) + 1);
  }
  return [...seen.entries()].filter(([, n]) => n > 1).map(([title]) => title);
}

export function partialNote(fetchErrors) {
  if (!fetchErrors || fetchErrors.length === 0) return '';
  return 'Some results could not be loaded (connection problem). ' +
    'Showing partial results; reconnect and search again for the full list.';
}

if (typeof document !== 'undefined') {
  const form = document.getElementById('search-form');
  const input = document.getElementById('search-input');
  const kindSelect = document.getElementById('search-kind');
  const yearInput = document.getElementById('search-year');
  const count = document.getElementById('search-count');
  const box = document.getElementById('search-results');
  const alertBox = document.getElementById('search-alert');
  const suggestBox = document.getElementById('search-suggest');
  const clearBtn = document.getElementById('search-clear');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let searcherPromise = null;
  let debounce = null;
  let seq = 0;
  let pendingQuery = null; // query scheduled but not yet run
  let searchingTimer = null;

  const ensureSearcher = () => (searcherPromise ??=
    loadSearcherViaPointerWithFallback(new URL(POINTER_URL, location.href).href, {
      fallback: { version: BASE_VERSION, baseUrl: new URL(BASE_PATH, location.href).href },
    }).then((r) => {
      if (r.fellBack) console.warn('search pointer fallback:', r.fallbackReason);
      return r.searcher;
    }));

  const currentFilters = () => ({
    kind: kindSelect ? normalizeKind(kindSelect.value) : '',
    year: yearInput ? validateYear(yearInput.value) : { ok: true, year: null },
  });

  function syncUrl(query, kind, year) {
    const qs = buildSearchParams({ q: query, kind, year });
    const url = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, '', url);
  }

  function clearResults(message = '') {
    seq++; // invalidate any in-flight search so it cannot repaint
    pendingQuery = null;
    clearTimeout(searchingTimer);
    box.replaceChildren();
    if (suggestBox) suggestBox.replaceChildren();
    box.removeAttribute('aria-busy');
    alertBox.textContent = '';
    alertBox.hidden = true;
    count.textContent = message;
  }

  async function run(query) {
    const { kind, year } = currentFilters();
    if (!year.ok) {
      if (yearInput) yearInput.setAttribute('aria-invalid', 'true');
      clearResults(year.message);
      return;
    }
    if (yearInput) yearInput.removeAttribute('aria-invalid');
    syncUrl(query, kind, year.year);
    const mine = ++seq;
    pendingQuery = null;
    box.setAttribute('aria-busy', 'true');
    // Keep previous results/count while searching; only show a
    // "Searching…" status if this search is genuinely slow, so fast
    // intermediate queries never flash count or empty-state UI.
    clearTimeout(searchingTimer);
    searchingTimer = setTimeout(() => {
      if (mine === seq && query) count.textContent = `Searching for "${query}"…`;
    }, 400);
    try {
      const searcher = await ensureSearcher();
      const r = await searcher.search(
        query, searchOptionsFor({ kind, year: year.year }));
      if (mine !== seq) return; // stale response, a newer query owns the UI
      // A newer query is already scheduled (user still typing) or the
      // input no longer matches: never paint its transient empty
      // state / count — the settled query will render instead.
      if (pendingQuery !== null || normalizeQuery(input.value) !== query) return;
      clearTimeout(searchingTimer);
      const shown = applyYearFilter(r.results, year.year);
      box.replaceChildren();
      if (shown.length === 0) {
        const p = document.createElement('p');
        p.className = 'nores';
        p.textContent = year.year
          ? `No results for "${query}" from ${year.year} among the top ${YEAR_FETCH_LIMIT} matches.`
          : `No results for "${query}". Try a different spelling, a shorter search, or another category.`;
        box.append(p);
        const hint = document.createElement('p'); hint.className = 'shnt';
        hint.textContent = EMPTY_HINT; box.append(hint);
        if (kind || year.year) {
          const clr = document.createElement('button');
          clr.type = 'button'; clr.className = 'schip';
          clr.textContent = 'Clear category & year filters';
          clr.addEventListener('click', () => {
            if (kindSelect) kindSelect.value = '';
            if (yearInput) yearInput.value = '';
            schedule(true); input.focus();
          });
          box.append(clr);
        }
      }
      for (const res of shown) box.append(resultLink(res));
      count.textContent = announcement(shown.length, query, shown[0], {
        kind, year: year.year, fetchedCount: r.results.length,
      });
      renderSuggestions(query, shown, searcher, mine);
      const note = partialNote(r.fetch_errors);
      alertBox.textContent = note;
      alertBox.hidden = !note;
    } catch (err) {
      if (mine !== seq) return;
      clearTimeout(searchingTimer);
      // Manifest/pointer failure with no fallback: visible, never silent.
      alertBox.textContent = 'Search is unavailable right now (index could not be loaded). ' +
        'Browse the hubs above, or try again when you are back online.';
      alertBox.hidden = false;
      count.textContent = '';
    } finally {
      if (mine === seq) box.removeAttribute('aria-busy');
    }
  }


  function resultLink(res) {
    const a = document.createElement('a');
    a.href = res.url || '#';
    a.setAttribute('aria-label', resultLabel(res));
    const tp = document.createElement('span'); tp.className = 'tp'; tp.textContent = kindDisplayLabel(res); /* s121 labels */
    const tt = document.createElement('span'); tt.className = 'tt'; tt.textContent = res.title;
    tt.dir = 'auto';
    const tm = document.createElement('span'); tm.className = 'tm'; tm.textContent = res.year || '';
    a.append(tp, tt, tm);
    return a;
  }

  // Suggestions / disambiguation: kind filter chips when results span
  // categories, a same-name note for duplicate titles, and related-query
  // chips when few/no results (typo/partial rescue). On zero results the
  // first related query is also tried and its top matches shown, clearly
  // labelled as related — never counted as exact results.
  async function renderSuggestions(query, shown, searcher, mine) {
    if (!suggestBox) return;
    suggestBox.replaceChildren();
    const { kind } = currentFilters();
    const counts = kindCounts(shown);
    if (!kind && counts.length > 1) {
      const p = document.createElement('p'); p.className = 'shnt';
      p.textContent = 'Narrow by category: ';
      for (const c of counts) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'schip';
        b.textContent = `${c.label} (${c.count})`;
        b.addEventListener('click', () => { if (kindSelect) kindSelect.value = c.value; schedule(true); });
        p.append(b, document.createTextNode(' '));
      }
      suggestBox.append(p);
    }
    if (duplicateTitles(shown).length) {
      const p = document.createElement('p'); p.className = 'shnt';
      p.textContent = 'Same name, different records below — check the category and year to pick the right one.';
      suggestBox.append(p);
    }
    if (shown.length < 3) {
      const rel = relatedQueries(query);
      if (rel.length) {
        const p = document.createElement('p'); p.className = 'shnt';
        p.textContent = shown.length ? 'Related searches: ' : 'Try a related search: ';
        for (const rq of rel) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'schip'; b.textContent = rq;
          b.addEventListener('click', () => { input.value = rq; input.focus(); schedule(true); });
          p.append(b, document.createTextNode(' '));
        }
        suggestBox.append(p);
      }
      if (shown.length === 0 && rel.length && searcher) {
        try {
          const rr = await searcher.search(rel[0], searchOptionsFor({ kind, year: null }));
          if (mine !== seq || normalizeQuery(input.value) !== query) return;
          const top = (rr.results || []).slice(0, 5);
          if (top.length) {
            const h = document.createElement('p'); h.className = 'shnt';
            h.textContent = `Related suggestions for \u201c${rel[0]}\u201d:`;
            suggestBox.append(h);
            const list = document.createElement('div'); list.className = 'sres';
            for (const res of top) list.append(resultLink(res));
            suggestBox.append(list);
          }
        } catch { /* related rescue is best-effort; exact state already shown */ }
      }
    }
  }

  // Re-run (or explain) whenever query/filters settle into a valid state.
  function schedule(immediate = false) {
    clearTimeout(debounce);
    const state = queryState(input.value);
    const { kind, year } = currentFilters();
    if (state === 'ready') {
      if (!year.ok) {
        // Partial year while typing: wait for a complete year or submit.
        if (!immediate) return;
        clearResults(year.message);
        if (yearInput) yearInput.setAttribute('aria-invalid', 'true');
        return;
      }
      if (immediate) run(normalizeQuery(input.value));
      else {
        pendingQuery = normalizeQuery(input.value);
        debounce = setTimeout(() => run(normalizeQuery(input.value)), 250);
      }
    } else {
      syncUrl(state === 'too-short' ? normalizeQuery(input.value) : '',
              kind, year.ok ? year.year : null);
      if (state === 'too-short') {
        debounce = setTimeout(() => clearResults(TOO_SHORT_HINT), immediate ? 0 : 250);
      } else {
        clearResults(EMPTY_HINT);
      }
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    schedule(true);
  });
  const syncClear = () => { if (clearBtn) clearBtn.hidden = !input.value; };
  input.addEventListener('input', () => { syncClear(); schedule(false); });
  if (clearBtn) clearBtn.addEventListener('click', () => {
    input.value = ''; syncClear(); input.focus(); schedule(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
      e.preventDefault(); input.focus(); input.select();
    }
  });
  if (kindSelect) kindSelect.addEventListener('change', () => schedule(true));
  if (yearInput) {
    yearInput.addEventListener('input', () => {
      yearInput.removeAttribute('aria-invalid');
      schedule(false);
    });
    yearInput.addEventListener('change', () => schedule(true));
  }

  // Keyboard: ArrowDown from input into results; arrows/Home/End/PageUp/
  // PageDown within; Escape returns focus to the input (and clears the
  // query if already there; category/year filters are kept).
  const links = () => [...box.querySelectorAll('a')];
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && links().length) { e.preventDefault(); links()[0].focus(); }
    if (e.key === 'Escape') { input.value = ''; schedule(true); }
  });
  box.addEventListener('keydown', (e) => {
    const ls = links();
    const cur = ls.indexOf(document.activeElement);
    if (cur < 0) return;
    if (e.key === 'Escape') { e.preventDefault(); input.focus(); return; }
    const next = moveIndex(cur, e.key, ls.length);
    if (next !== cur) {
      e.preventDefault();
      (next === -1 ? input : ls[next]).focus({ preventScroll: reducedMotion });
    }
  });

  if ('serviceWorker' in navigator) {
    // Root-scope SW so it controls /search/ and any future search surface.
    navigator.serviceWorker.register('/sw-search.js').catch((e) =>
      console.warn('search SW registration failed (search still works online):', e));
  }

  // Restore q/kind/year from the URL (shared links, back/forward landing).
  const initial = parseSearchParams(location.search);
  if (kindSelect) kindSelect.value = initial.kind;
  if (yearInput && initial.yearRaw) {
    yearInput.value = initial.yearRaw;
    if (!initial.yearValid) yearInput.setAttribute('aria-invalid', 'true');
  }
  if (initial.q) {
    input.value = initial.q;
    if (clearBtn) clearBtn.hidden = false;
    if (queryState(initial.q) === 'ready') {
      if (initial.yearValid) run(initial.q);
      else clearResults(validateYear(initial.yearRaw).message);
    } else {
      clearResults(TOO_SHORT_HINT);
    }
  }
}
