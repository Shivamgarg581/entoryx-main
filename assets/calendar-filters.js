/* ENTORYX calendar filters: type + release-status.
   Movie/series chips carry a catalogue date ("dated") — only OTT listings
   have a verified confirmed/reported/postponed/TBA status, taken from each
   OTT page's own wording (map injected by the page as #cal-status-map). */
(function () {
  "use strict";
  var typeEl = document.getElementById("cal-f-type");
  var statusEl = document.getElementById("cal-f-status");
  var countEl = document.getElementById("cal-f-count");
  if (!typeEl || !statusEl) return;
  var statusMap = {};
  var mapEl = document.getElementById("cal-status-map");
  if (mapEl) { try { statusMap = JSON.parse(mapEl.textContent); } catch (e) {} }

  function chipType(chip) {
    if (chip.classList.contains("t-ott")) return "ott";
    if (chip.classList.contains("t-ser")) return "series";
    return "movie";
  }
  function chipStatus(chip) {
    var href = chip.getAttribute("href") || "";
    var m = href.match(/\/ott\/([^/]+)\//);
    if (m && statusMap[m[1]]) return statusMap[m[1]];
    return "dated";
  }
  function apply() {
    var type = typeEl.value, status = statusEl.value, shown = 0, total = 0;
    document.querySelectorAll(".cal-chip").forEach(function (chip) {
      total++;
      var ok = (type === "all" || chipType(chip) === type)
        && (status === "all" || chipStatus(chip) === status
            || (status === "confirmed" && chipStatus(chip) === "released"));
      chip.style.display = ok ? "" : "none";
      if (ok) shown++;
    });
    document.querySelectorAll("[data-cal-row]").forEach(function (row) {
      var ok = (type === "all" || row.getAttribute("data-cal-type") === type)
        && (status === "all" || row.getAttribute("data-cal-status") === status);
      row.style.display = ok ? "" : "none";
    });
    if (countEl) {
      countEl.textContent = shown + " of " + total + " dated calendar entries match"
        + (type === "anime" || type === "games" || type === "music"
          ? " — this division has no dated entries in the catalogue yet." : ".");
    }
  }
  typeEl.addEventListener("change", apply);
  statusEl.addEventListener("change", apply);
  apply();
})();
