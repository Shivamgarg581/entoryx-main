/* ENTORYX Timeline: franchise / career / decade chronologies.
   Date precision is labelled; entries are year- or decade-precision only. */
(function () {
  "use strict";
  var kindEl = document.getElementById("tl-kind");
  var pickEl = document.getElementById("tl-pick");
  var pickWrap = document.getElementById("tl-pick-wrap");
  var metaEl = document.getElementById("tl-meta");
  var out = document.getElementById("tl-out");
  if (!kindEl) return;
  var DATA = null;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fillPicks() {
    var kind = kindEl.value;
    pickWrap.style.display = kind === "decade" ? "none" : "";
    if (!DATA || kind === "decade") { render(); return; }
    var items = kind === "franchise" ? DATA.franchises : DATA.careers;
    pickEl.innerHTML = items.map(function (it, i) {
      return '<option value="' + i + '">' + esc(it.name) + " (" + it.films.length + " films)</option>";
    }).join("");
    render();
  }
  function render() {
    if (!DATA) return;
    var kind = kindEl.value;
    if (kind === "decade") {
      metaEl.textContent = "Decade-precision: catalogue record counts per release decade (not worldwide production totals).";
      out.innerHTML = '<ul class="fx-tl">' + DATA.decades.map(function (d) {
        return '<li><span class="fx-year">' + esc(d.decade) + 's</span><a href="' + esc(d.url) + '">'
          + Number(d.count).toLocaleString("en-IN") + " films in the catalogue</a></li>";
      }).join("") + "</ul>";
      return;
    }
    var items = kind === "franchise" ? DATA.franchises : DATA.careers;
    var it = items[Number(pickEl.value || 0)];
    if (!it) { out.innerHTML = ""; return; }
    var years = it.films.map(function (f) { return f[2]; });
    var span = Math.min.apply(null, years) + "–" + Math.max.apply(null, years);
    metaEl.innerHTML = "";
    var note = kind === "franchise"
      ? it.name + ": " + it.films.length + " linked films, " + span + ". Year-precision dates as stored in the catalogue."
      : it.name + ": " + it.films.length + " linked film credits shown of " + it.credits
        + " credits on the profile, " + span + ". Year-precision dates; roles as stored. Profile lists are capped, so long careers are partial.";
    metaEl.textContent = note;
    out.innerHTML = '<p class="meta"><a href="' + esc(it.url) + '">Open the full '
      + (kind === "franchise" ? "franchise page" : "profile") + "</a></p>"
      + '<ol class="fx-tl">' + it.films.map(function (f) {
        return '<li><span class="fx-year">' + f[2] + '</span><a href="' + esc(f[1]) + '">' + esc(f[0]) + "</a>"
          + (f[3] ? ' <span class="meta">· ' + esc(f[3]) + "</span>" : "") + "</li>";
      }).join("") + "</ol>";
  }

  fetch("https://search.entoryx.bond/data/timeline-data.json").then(function (r) {
    if (!r.ok) throw new Error("timeline " + r.status);
    return r.json();
  }).then(function (data) { DATA = data; fillPicks(); })
    .catch(function () {
      metaEl.textContent = "Timeline data could not be loaded. The decade list below still works.";
    });
  kindEl.addEventListener("change", fillPicks);
  pickEl.addEventListener("change", render);
})();
