/* ENTORYX Discover: filter + explainable random pick over https://search.entoryx.bond/data/discover-data.json */
(function () {
  "use strict";
  var grid = document.getElementById("discover-grid");
  var countEl = document.getElementById("discover-count");
  var pickEl = document.getElementById("discover-pick");
  if (!grid) return;
  var DATA = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function filters() {
    return {
      genre: document.getElementById("f-genre").value,
      language: document.getElementById("f-language").value,
      country: document.getElementById("f-country").value,
      decade: document.getElementById("f-decade").value,
      year: document.getElementById("f-year").value.trim(),
      franchise: document.getElementById("f-franchise").value,
      platform: document.getElementById("f-platform").value
    };
  }
  /* film row: [title,url,year,genre,language,country,franchise]
     ott row:  [title,url,year,platform,kind,status] */
  function matchFilm(f, q) {
    if (q.platform) return false; // platform filter applies to OTT listings only
    if (q.genre && f[3] !== q.genre) return false;
    if (q.language && f[4] !== q.language) return false;
    if (q.country && f[5] !== q.country) return false;
    if (q.franchise && f[6] !== q.franchise) return false;
    if (q.year && String(f[2]) !== q.year) return false;
    if (q.decade && (!f[2] || Math.floor(f[2] / 10) * 10 + "s" !== q.decade)) return false;
    return true;
  }
  function matchOtt(o, q) {
    if (q.genre || q.language || q.country || q.franchise) return false;
    if (q.platform && o[3] !== q.platform) return false;
    if (q.year && String(o[2]) !== q.year) return false;
    if (q.decade && (!o[2] || Math.floor(o[2] / 10) * 10 + "s" !== q.decade)) return false;
    return true;
  }
  function whyFilm(f, q) {
    var parts = [];
    if (q.genre) parts.push("genre is " + f[3]);
    if (q.language) parts.push("primary language is " + f[4]);
    if (q.country) parts.push("first listed country is " + f[5]);
    if (q.year) parts.push("release year is " + f[2]);
    else if (q.decade) parts.push("released in the " + q.decade + " (" + f[2] + ")");
    if (q.franchise) parts.push("part of the " + f[6] + " franchise");
    if (!parts.length) parts.push("no filters set — a uniform random draw from the whole discover pool");
    return "Why this pick: " + parts.join("; ") + ".";
  }
  function whyOtt(o, q) {
    var parts = [];
    if (q.platform) parts.push("listed on " + o[3]);
    if (q.year) parts.push("year is " + o[2]);
    else if (q.decade) parts.push("in the " + q.decade);
    parts.push("OTT status: " + o[5]);
    return "Why this pick: " + parts.join("; ") + ".";
  }
  function metaFilm(f) {
    return [f[2], f[3], f[4], f[5], f[6]].filter(Boolean).join(" · ");
  }
  function card(title, url, meta, why) {
    var fav = window.EntoryxList && window.EntoryxList.has("favourites", url);
    var wl = window.EntoryxList && window.EntoryxList.has("watchlater", url);
    return '<article class="card"><div class="body"><h3><a href="' + esc(url) + '">' + esc(title) + "</a></h3>"
      + '<p class="cm">' + esc(meta) + "</p>"
      + (why ? '<p class="meta">' + esc(why) + "</p>" : "")
      + '<button type="button" class="btn glass" data-save="favourites" data-url="' + esc(url)
      + '" data-title="' + esc(title) + '" data-meta="' + esc(meta) + '" aria-pressed="' + !!fav + '">'
      + (fav ? "★ Favourited" : "☆ Favourite") + "</button> "
      + '<button type="button" class="btn glass" data-save="watchlater" data-url="' + esc(url)
      + '" data-title="' + esc(title) + '" data-meta="' + esc(meta) + '" aria-pressed="' + !!wl + '">'
      + (wl ? "✓ Watch Later" : "+ Watch Later") + "</button>"
      + "</div></article>";
  }
  function wireSave(scope) {
    scope.querySelectorAll("[data-save]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!window.EntoryxList) return;
        var on = window.EntoryxList.toggle(btn.getAttribute("data-save"), {
          url: btn.getAttribute("data-url"), title: btn.getAttribute("data-title"), meta: btn.getAttribute("data-meta")
        });
        btn.setAttribute("aria-pressed", String(on));
        btn.textContent = btn.getAttribute("data-save") === "favourites"
          ? (on ? "★ Favourited" : "☆ Favourite") : (on ? "✓ Watch Later" : "+ Watch Later");
        var live = document.getElementById("list-live");
        if (live) live.textContent = (on ? "Saved to " : "Removed from ")
          + (btn.getAttribute("data-save") === "favourites" ? "Favourites." : "Watch Later.");
      });
    });
  }
  function currentMatches() {
    var q = filters();
    var films = DATA.films.filter(function (f) { return matchFilm(f, q); });
    var ott = DATA.ott.filter(function (o) { return matchOtt(o, q); });
    return { q: q, films: films, ott: ott, total: films.length + ott.length };
  }
  function render() {
    if (!DATA) return;
    var m = currentMatches();
    countEl.textContent = m.total.toLocaleString("en-IN") + " matching titles in the discover pool"
      + " (" + m.films.length.toLocaleString("en-IN") + " films · " + m.ott.length + " OTT listings). Showing first 60.";
    var shown = m.films.slice(0, 60).map(function (f) { return card(f[0], f[1], metaFilm(f), null); })
      .concat(m.ott.slice(0, Math.max(0, 60 - m.films.length)).map(function (o) {
        return card(o[0], o[1], [o[3], o[4], o[5], o[2]].filter(Boolean).join(" · "), null);
      }));
    grid.innerHTML = shown.length ? shown.join("")
      : '<p class="meta">No titles in the pool match all of those filters together. Try removing one filter.</p>';
    wireSave(grid);
  }
  function surprise() {
    if (!DATA) return;
    var m = currentMatches();
    if (!m.total) {
      pickEl.innerHTML = '<p class="meta">No match to pick from — loosen a filter first.</p>';
      return;
    }
    var idx = Math.floor(Math.random() * m.total);
    var html;
    if (idx < m.films.length) {
      var f = m.films[idx];
      html = "<h2>Your random pick</h2><div class='grid'>" + card(f[0], f[1], metaFilm(f), whyFilm(f, m.q)) + "</div>";
    } else {
      var o = m.ott[idx - m.films.length];
      html = "<h2>Your random pick</h2><div class='grid'>"
        + card(o[0], o[1], [o[3], o[4], o[5], o[2]].filter(Boolean).join(" · "), whyOtt(o, m.q)) + "</div>";
    }
    pickEl.innerHTML = html;
    wireSave(pickEl);
  }

  fetch("https://search.entoryx.bond/data/discover-data.json").then(function (r) {
    if (!r.ok) throw new Error("pool " + r.status);
    return r.json();
  }).then(function (data) {
    DATA = data;
    render();
  }).catch(function () {
    countEl.textContent = "The discover pool could not be loaded. Browse the catalogue by genre, language, country or year using the links below.";
  });

  ["f-genre", "f-language", "f-country", "f-decade", "f-franchise", "f-platform"].forEach(function (id) {
    document.getElementById(id).addEventListener("change", render);
  });
  document.getElementById("f-year").addEventListener("input", render);
  document.getElementById("discover-random").addEventListener("click", surprise);
  document.getElementById("discover-clear").addEventListener("click", function () {
    ["f-genre", "f-language", "f-country", "f-decade", "f-franchise", "f-platform"].forEach(function (id) {
      document.getElementById(id).value = "";
    });
    document.getElementById("f-year").value = "";
    pickEl.innerHTML = "";
    render();
  });
})();
