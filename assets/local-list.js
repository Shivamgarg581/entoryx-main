/* ENTORYX unified saved list (entoryx-unified-saved-v2, 2026-12-15).
   Browser-only (localStorage), no account, nothing uploaded.
   Unifies the two pre-existing main-origin stores so every saved item
   shows in one list across categories:
     - detail-page buttons (assets/ads-config.js): entoryx:favs,
       entoryx:later, entoryx:collections, entoryx:recent
       items {slug,title,url,type}
     - Discover/Calendar list (this file, v1): entoryx.favourites.v1,
       entoryx.watchlater.v1, entoryx.recent.v1, entoryx.settings.v1
       items {url,title,meta,added}
   Reads merge both (deduped by URL); remove/clear act on both.
   localStorage is per-origin: items saved on a section subdomain
   (e.g. movies.entoryx.bond) cannot be read here directly — use that
   section's "Export my list" and Import below to bring them in;
   section exports (favourites/watchlater/collections) are accepted. */
(function () {
  "use strict";
  var KEYS = {
    favourites: "entoryx.favourites.v1",
    watchlater: "entoryx.watchlater.v1",
    recent: "entoryx.recent.v1",
    settings: "entoryx.settings.v1"
  };
  var LEGACY = {
    favourites: "entoryx:favs",
    watchlater: "entoryx:later",
    recent: "entoryx:recent",
    collections: "entoryx:collections",
    settings: "entoryx:settings"
  };
  var RECENT_CAP = 24;

  function readRaw(key) {
    try {
      var raw = window.localStorage.getItem(key);
      var val = raw ? JSON.parse(raw) : [];
      return Array.isArray(val) ? val : [];
    } catch (e) { return []; }
  }
  function write(key, val) {
    try { window.localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function valid(item) {
    return item && typeof item.url === "string" && /^https:\/\/[a-z0-9.-]*entoryx\.bond\//.test(item.url)
      && typeof item.title === "string" && item.title.length > 0;
  }
  var TYPE_BY_PATH = {
    movie: "Movie", series: "Series", person: "Person", song: "Song",
    album: "Album", "music-artist": "Artist", artist: "Artist",
    company: "Company", ceremony: "Ceremony", category: "Award category",
    concert: "Concert", event: "Event", festival: "Festival",
    game: "Game", book: "Book", author: "Author", podcast: "Podcast",
    anime: "Anime", manga: "Manga", franchise: "Franchise", ott: "OTT"
  };
  function typeOf(item) {
    if (item.type) return String(item.type);
    var m = String(item.url || "").match(/^https:\/\/[a-z0-9.-]*entoryx\.bond\/([^/]+)\//);
    if (m && TYPE_BY_PATH[m[1]]) return TYPE_BY_PATH[m[1]];
    return item.meta ? String(item.meta) : "Saved";
  }
  function normalize(item) {
    return {
      url: item.url, title: item.title, type: typeOf(item),
      meta: item.meta || "", slug: item.slug || "",
      added: item.added || item.viewed || ""
    };
  }
  /* Merged, deduped view of one list across both stores. */
  function unified(name) {
    var seen = {}, out = [];
    readRaw(KEYS[name]).concat(LEGACY[name] ? readRaw(LEGACY[name]) : [])
      .forEach(function (x) {
        if (!valid(x) || seen[x.url]) return;
        seen[x.url] = true; out.push(normalize(x));
      });
    return out;
  }
  function collections() {
    return readRaw(LEGACY.collections)
      .filter(function (c) { return c && c.name && Array.isArray(c.items); })
      .map(function (c) {
        return { name: String(c.name), items: c.items.filter(valid).map(normalize) };
      })
      .filter(function (c) { return c.items.length; });
  }
  function removeEverywhere(name, url) {
    [KEYS[name], LEGACY[name]].forEach(function (key) {
      if (key) write(key, readRaw(key).filter(function (x) { return !x || x.url !== url; }));
    });
  }
  function toggle(listName, item) {
    if (!valid(item)) return false;
    if (has(listName, item.url)) { removeEverywhere(listName, item.url); return false; }
    var list = readRaw(KEYS[listName]);
    list.unshift({ url: item.url, title: item.title, meta: item.meta || item.type || "",
                   added: new Date().toISOString() });
    write(KEYS[listName], list);
    if (item.slug && LEGACY[listName]) { /* keep detail-page buttons painted */
      var legacy = readRaw(LEGACY[listName]);
      if (!legacy.some(function (x) { return x && x.slug === item.slug; })) {
        legacy.push({ slug: item.slug, title: item.title, url: item.url, type: typeOf(item) });
        write(LEGACY[listName], legacy);
      }
    }
    return true;
  }
  function has(listName, url) {
    return unified(listName).some(function (x) { return x.url === url; });
  }
  function recordRecent(item) {
    if (!valid(item)) return;
    var list = readRaw(KEYS.recent).filter(function (x) { return x.url !== item.url; });
    list.unshift({ url: item.url, title: item.title, meta: item.meta || "", viewed: new Date().toISOString() });
    write(KEYS.recent, list.slice(0, RECENT_CAP));
  }
  function exportData() {
    return {
      app: "ENTORYX local list", version: 1, unified: 2,
      exported: new Date().toISOString(),
      favourites: unified("favourites"), watchlater: unified("watchlater"),
      collections: collections(), recent: unified("recent")
    };
  }
  /* Accepts this export and per-section exports from detail subdomains
     ({favourites,watchlater,collections} of {slug,title,url,type}). */
  function importData(data) {
    if (!data || data.version !== 1) return { ok: false, error: "Not an ENTORYX local-list export (version 1)." };
    var counts = {};
    ["favourites", "watchlater", "recent"].forEach(function (name) {
      var incoming = Array.isArray(data[name]) ? data[name].filter(valid) : [];
      var merged = unified(name), seen = {};
      merged.forEach(function (x) { seen[x.url] = true; });
      incoming.forEach(function (x) {
        if (!seen[x.url]) { merged.push(normalize(x)); seen[x.url] = true; }
      });
      if (name === "recent") merged = merged.slice(0, RECENT_CAP);
      write(KEYS[name], merged);
      counts[name] = merged.length;
    });
    var cols = collections(), byName = {};
    cols.forEach(function (c) { byName[c.name.toLowerCase()] = c; });
    (Array.isArray(data.collections) ? data.collections : []).forEach(function (c) {
      if (!c || !c.name || !Array.isArray(c.items)) return;
      var target = byName[String(c.name).toLowerCase()];
      if (!target) { target = { name: String(c.name), items: [] }; cols.push(target); byName[target.name.toLowerCase()] = target; }
      var seen = {};
      target.items.forEach(function (x) { seen[x.url] = true; });
      c.items.filter(valid).forEach(function (x) {
        if (!seen[x.url]) { target.items.push(normalize(x)); seen[x.url] = true; }
      });
    });
    write(LEGACY.collections, cols);
    counts.collections = cols.length;
    return { ok: true, counts: counts };
  }
  function clearAll() {
    [KEYS, LEGACY].forEach(function (set) {
      Object.keys(set).forEach(function (k) {
        try { window.localStorage.removeItem(set[k]); } catch (e) {}
      });
    });
  }

  window.EntoryxList = {
    KEYS: KEYS, LEGACY_KEYS: LEGACY, read: readRaw, toggle: toggle, has: has,
    recordRecent: recordRecent, exportData: exportData, importData: importData,
    clearAll: clearAll, collections: collections,
    favourites: function () { return unified("favourites"); },
    watchlater: function () { return unified("watchlater"); },
    recent: function () { return unified("recent").slice(0, RECENT_CAP); }
  };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function card(item, listName) {
    return '<article class="card"><div class="body"><h3><a href="' + esc(item.url) + '">' + esc(item.title) + "</a></h3>"
      + '<p class="cm">' + esc(item.type) + (item.meta && item.meta !== item.type ? " · " + esc(item.meta) : "") + "</p>"
      + (listName ? '<button type="button" class="btn glass" data-list-remove="' + listName + '" data-url="'
          + esc(item.url) + '" data-title="' + esc(item.title) + '">Remove</button>' : "")
      + "</div></article>";
  }

  var activeFilter = "All";
  function renderSaved() {
    var root = document.getElementById("saved-root");
    if (!root) return;
    var fav = window.EntoryxList.favourites(), wl = window.EntoryxList.watchlater(),
        cols = collections();
    var types = ["All"];
    fav.concat(wl).forEach(function (x) { if (types.indexOf(x.type) < 0) types.push(x.type); });
    cols.forEach(function (c) { c.items.forEach(function (x) {
      if (types.indexOf(x.type) < 0) types.push(x.type); }); });
    if (types.indexOf(activeFilter) < 0) activeFilter = "All";
    function keep(x) { return activeFilter === "All" || x.type === activeFilter; }
    var html = "";
    if (types.length > 2) {
      html += '<p class="chipsrow" role="group" aria-label="Filter saved items by category">'
        + types.map(function (t) {
            return '<button type="button" class="btn glass" data-saved-filter="' + esc(t)
              + '" aria-pressed="' + (t === activeFilter) + '">' + esc(t) + "</button>";
          }).join(" ") + "</p>";
    }
    html += '<h2>Favourites (' + fav.length + ")</h2>";
    html += fav.length ? '<div class="grid">' + fav.filter(keep).map(function (i) { return card(i, "favourites"); }).join("") + "</div>"
      : '<p class="meta">No favourites yet. Use the Favourite button on any film, series, person, song or other detail page, or on a Discover pick.</p>';
    html += '<h2>Watch Later (' + wl.length + ")</h2>";
    html += wl.length ? '<div class="grid">' + wl.filter(keep).map(function (i) { return card(i, "watchlater"); }).join("") + "</div>"
      : '<p class="meta">Your watchlist is empty. Add titles from a detail page, Discover or the release calendar.</p>';
    cols.forEach(function (c) {
      var items = c.items.filter(keep);
      if (!items.length) return;
      html += "<h2>Collection · " + esc(c.name) + " (" + c.items.length + ")</h2>"
        + '<div class="grid">' + items.map(function (i) { return card(i, null); }).join("") + "</div>";
    });
    root.innerHTML = html;
    root.querySelectorAll("[data-saved-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeFilter = btn.getAttribute("data-saved-filter"); renderSaved();
      });
    });
    root.querySelectorAll("[data-list-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        removeEverywhere(btn.getAttribute("data-list-remove"), btn.getAttribute("data-url"));
        renderSaved(); renderRecent();
        announce("Removed from your list.");
      });
    });
  }
  function renderRecent() {
    document.querySelectorAll("[data-recent-sec]").forEach(function (sec) {
      var grid = sec.querySelector("[data-recent-grid]");
      var items = window.EntoryxList.recent();
      if (!grid) return;
      if (!items.length) { sec.hidden = true; return; }
      sec.hidden = false;
      grid.innerHTML = items.map(function (i) { return card(i, null); }).join("");
    });
  }
  function announce(msg) {
    var el = document.getElementById("list-live");
    if (el) el.textContent = msg;
  }

  function wireSavedControls() {
    var exp = document.querySelector("[data-export-list]");
    if (exp) exp.addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(window.EntoryxList.exportData(), null, 1)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "entoryx-my-list.json";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      announce("Your list was exported as entoryx-my-list.json.");
    });
    var imp = document.querySelector("[data-import-list]");
    if (imp) imp.addEventListener("change", function () {
      var file = imp.files && imp.files[0];
      if (!file) return;
      file.text().then(function (txt) {
        var res;
        try { res = window.EntoryxList.importData(JSON.parse(txt)); }
        catch (e) { res = { ok: false, error: "That file is not valid JSON." }; }
        announce(res.ok ? "Imported. Favourites: " + res.counts.favourites + ", Watch Later: " + res.counts.watchlater
                            + ", Collections: " + res.counts.collections + "."
                        : "Import failed: " + res.error);
        renderSaved(); renderRecent();
      });
    });
    document.querySelectorAll("[data-clear-data]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!window.confirm("Clear your ENTORYX list, history and settings stored in this browser? This cannot be undone.")) return;
        window.EntoryxList.clearAll();
        renderSaved(); renderRecent();
        announce("Your local ENTORYX data was cleared.");
      });
    });
    document.querySelectorAll("[data-set-text],[data-set-motion]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var s = {};
        try { s = JSON.parse(window.localStorage.getItem(KEYS.settings) || "{}"); } catch (e) {}
        if (btn.hasAttribute("data-set-text")) s.text = btn.getAttribute("data-set-text");
        if (btn.hasAttribute("data-set-motion")) s.motion = btn.getAttribute("data-set-motion");
        try { window.localStorage.setItem(KEYS.settings, JSON.stringify(s)); } catch (e) {}
        applySettings();
        announce("Setting saved in this browser.");
      });
    });
  }
  function applySettings() {
    var s = {};
    try { s = JSON.parse(window.localStorage.getItem(KEYS.settings) || "{}"); } catch (e) {}
    document.documentElement.style.fontSize = s.text === "large" ? "18px" : "";
    document.documentElement.classList.toggle("reduce-motion", s.motion === "reduced");
  }

  /* Record recently-viewed when a catalogue link is followed from a page
     that loads this script (home, discover, calendar, timeline, stats, saved). */
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a) return;
    var href = a.getAttribute("href") || "";
    if (!/^https:\/\/[a-z0-9.-]*entoryx\.bond\/(movie|series|person|ott|franchise|music-artist|song|album)\//.test(href)) return;
    var title = (a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (title) recordRecent({ url: href, title: title });
  });

  document.addEventListener("DOMContentLoaded", function () {
    applySettings(); renderSaved(); renderRecent(); wireSavedControls();
  });
})();
