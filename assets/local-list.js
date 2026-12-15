/* ENTORYX local list: bookmarks (favourites), watchlist, recently viewed.
   Browser-only (localStorage). No account, nothing uploaded.
   Keys are versioned; export/import/clear are user-triggered only. */
(function () {
  "use strict";
  var KEYS = {
    favourites: "entoryx.favourites.v1",
    watchlater: "entoryx.watchlater.v1",
    recent: "entoryx.recent.v1",
    settings: "entoryx.settings.v1"
  };
  var RECENT_CAP = 24;

  function read(key) {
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
  function toggle(listName, item) {
    if (!valid(item)) return false;
    var list = read(KEYS[listName]);
    var i = list.findIndex(function (x) { return x.url === item.url; });
    if (i >= 0) { list.splice(i, 1); write(KEYS[listName], list); return false; }
    list.unshift({ url: item.url, title: item.title, meta: item.meta || "", added: new Date().toISOString() });
    write(KEYS[listName], list);
    return true;
  }
  function has(listName, url) {
    return read(KEYS[listName]).some(function (x) { return x.url === url; });
  }
  function recordRecent(item) {
    if (!valid(item)) return;
    var list = read(KEYS.recent).filter(function (x) { return x.url !== item.url; });
    list.unshift({ url: item.url, title: item.title, meta: item.meta || "", viewed: new Date().toISOString() });
    write(KEYS.recent, list.slice(0, RECENT_CAP));
  }
  function exportData() {
    return {
      app: "ENTORYX local list", version: 1, exported: new Date().toISOString(),
      favourites: read(KEYS.favourites), watchlater: read(KEYS.watchlater), recent: read(KEYS.recent)
    };
  }
  function importData(data) {
    if (!data || data.version !== 1) return { ok: false, error: "Not an ENTORYX local-list export (version 1)." };
    var counts = {};
    ["favourites", "watchlater", "recent"].forEach(function (name) {
      var incoming = Array.isArray(data[name]) ? data[name].filter(valid) : [];
      var merged = read(KEYS[name]);
      var seen = {};
      merged.forEach(function (x) { seen[x.url] = true; });
      incoming.forEach(function (x) { if (!seen[x.url]) { merged.push(x); seen[x.url] = true; } });
      if (name === "recent") merged = merged.slice(0, RECENT_CAP);
      write(KEYS[name], merged);
      counts[name] = merged.length;
    });
    return { ok: true, counts: counts };
  }
  function clearAll() {
    Object.keys(KEYS).forEach(function (k) {
      try { window.localStorage.removeItem(KEYS[k]); } catch (e) {}
    });
  }

  window.EntoryxList = {
    KEYS: KEYS, read: read, toggle: toggle, has: has, recordRecent: recordRecent,
    exportData: exportData, importData: importData, clearAll: clearAll,
    favourites: function () { return read(KEYS.favourites); },
    watchlater: function () { return read(KEYS.watchlater); },
    recent: function () { return read(KEYS.recent); }
  };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function card(item, listName) {
    return '<article class="card"><div class="body"><h3><a href="' + esc(item.url) + '">' + esc(item.title) + "</a></h3>"
      + (item.meta ? '<p class="cm">' + esc(item.meta) + "</p>" : "")
      + (listName ? '<button type="button" class="btn glass" data-list-remove="' + listName + '" data-url="'
          + esc(item.url) + '" data-title="' + esc(item.title) + '">Remove</button>' : "")
      + "</div></article>";
  }

  function renderSaved() {
    var root = document.getElementById("saved-root");
    if (!root) return;
    var fav = window.EntoryxList.favourites(), wl = window.EntoryxList.watchlater();
    var html = "";
    html += '<h2>Favourites (' + fav.length + ")</h2>";
    html += fav.length ? '<div class="grid">' + fav.map(function (i) { return card(i, "favourites"); }).join("") + "</div>"
      : '<p class="meta">No favourites yet. Use the Favourite button on a Discover pick, or bookmark from the calendar.</p>';
    html += '<h2>Watch Later (' + wl.length + ")</h2>";
    html += wl.length ? '<div class="grid">' + wl.map(function (i) { return card(i, "watchlater"); }).join("") + "</div>"
      : '<p class="meta">Your watchlist is empty. Add titles from Discover or the release calendar.</p>';
    root.innerHTML = html;
    root.querySelectorAll("[data-list-remove]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        window.EntoryxList.toggle(btn.getAttribute("data-list-remove"),
          { url: btn.getAttribute("data-url"), title: btn.getAttribute("data-title") });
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
        announce(res.ok ? "Imported. Favourites: " + res.counts.favourites + ", Watch Later: " + res.counts.watchlater + "."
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
     that loads this script (home, discover, calendar, timeline, stats, saved).
     Detail pages on catalogue subdomains do not load it yet. */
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
