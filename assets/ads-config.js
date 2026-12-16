/* ================================================================
   ENTORYX — ads configuration + site controls (one file per package)

   *** ADS GO-LIVE — the ONLY file to edit ***
   1. Set ADSENSE_PUBLISHER_ID to the owner's AdSense publisher ID
      (e.g. "pub-1234567890123456").
   2. Set the three AD_SLOTS values to the ad-unit IDs created in
      the AdSense dashboard for the placements below.
   3. Put the matching ads.txt line at the main package root.
   While ADSENSE_PUBLISHER_ID is empty, no ad code loads at all:
   every slot renders as the labelled placeholder styled in the
   page, exactly as approved. When an ID is present, this loader
   injects the AdSense library once and fills each slot in place.
   ================================================================ */
var ADSENSE_PUBLISHER_ID = "pub-4955491745019521";   // owner's AdSense ID (set 2026-12-10)
var AD_SLOTS = {
  "leaderboard": "",                      // below-header / hub banner
  "incontent":   "",                      // between sections on detail pages
  "footer":      ""                       // above the site footer
};

(function () {
  "use strict";

  /* ---------------- ads loader (activates only with an ID) -------- */
  function initAds() {
    var slots = document.querySelectorAll(".ad[data-ad-slot]");
    if (!slots.length) return;
    if (!ADSENSE_PUBLISHER_ID) return;    // placeholders stay as rendered
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-" + ADSENSE_PUBLISHER_ID;
    s.crossOrigin = "anonymous";
    document.head.appendChild(s);
    slots.forEach(function (el) {
      var slotId = AD_SLOTS[el.getAttribute("data-ad-slot")] || "";
      if (!slotId) { el.style.display = "none"; return; }  // no unit yet: stay hidden, no empty box
      el.innerHTML = "";
      el.classList.add("ad-live");
      var ins = document.createElement("ins");
      ins.className = "adsbygoogle";
      ins.style.display = "block";
      ins.setAttribute("data-ad-client", "ca-" + ADSENSE_PUBLISHER_ID);
      ins.setAttribute("data-ad-slot", slotId);
      ins.setAttribute("data-ad-format", "auto");
      ins.setAttribute("data-full-width-responsive", "true");
      el.appendChild(ins);
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
  }

  /* ---------------- local stores ---------------------------------- */
  var FKEY = "entoryx:favs", LKEY = "entoryx:later", CKEY = "entoryx:collections";
  function read(k, dflt) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? dflt : v; } catch (e) { return dflt; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function has(list, slug) { return list.some(function (x) { return x.slug === slug; }); }

  function toast(msg) {
    var t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function esc(s) { var d = document.createElement("div"); d.textContent = s == null ? "" : String(s); return d.innerHTML; }

  /* ---------------- favourite / watch-later toggles --------------- */
  function paintToggles() {
    document.querySelectorAll(".tgl,.mini").forEach(function (b) {
      var list = read(b.dataset.kind === "fav" ? FKEY : LKEY, []);
      var on = has(list, b.dataset.slug);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      // Keep the visible label in sync with the saved state — a saved
      // Watch Later / Favourite button must not keep reading as unsaved.
      var isMini = b.classList.contains("mini");
      var label;
      if (b.dataset.kind === "fav") label = on ? (isMini ? "✓ Saved" : " Favourite ✓") : (isMini ? "♥ Save" : " Favourite");
      else label = on ? (isMini ? "✓ Saved" : " Watch Later ✓") : (isMini ? "+ Later" : " Watch Later");
      var node = null;
      for (var i = b.childNodes.length - 1; i >= 0; i--) {
        if (b.childNodes[i].nodeType === 3 && b.childNodes[i].textContent.trim()) { node = b.childNodes[i]; break; }
      }
      if (node) node.textContent = label;
      else if (isMini) b.textContent = label;
    });
  }
  function toggle(kind, item) {
    var key = kind === "fav" ? FKEY : LKEY, list = read(key, []);
    if (has(list, item.slug)) {
      list = list.filter(function (x) { return x.slug !== item.slug; });
      toast("Removed from " + (kind === "fav" ? "Favourites" : "Watch Later"));
    } else {
      list.push(item);
      toast("Saved to " + (kind === "fav" ? "Favourites" : "Watch Later"));
    }
    write(key, list); paintToggles(); renderYourList(); renderSaved();
  }
  document.querySelectorAll(".tgl,.mini").forEach(function (b) {
    b.addEventListener("click", function () {
      toggle(b.dataset.kind, { slug: b.dataset.slug, title: b.dataset.title, url: b.dataset.url || "", type: b.dataset.type || "" });
    });
  });

  /* ---------------- collections ----------------------------------- */
  var modal = null, pendingItem = null;
  function closeModal() { if (modal) { modal.classList.remove("open"); pendingItem = null; } }
  function openCollections(item) {
    pendingItem = item;
    if (!modal) {
      modal = document.createElement("div");
      modal.className = "modal";
      modal.innerHTML = '<div class="box"><button class="x" type="button" aria-label="Close">&times;</button>' +
        '<h3>Save to a collection</h3><div class="small">Collections live in this browser only.</div>' +
        '<div class="coll-list"></div>' +
        '<input class="coll-new" type="text" maxlength="60" placeholder="New collection name">' +
        '<button class="btn pri coll-create" type="button" style="margin-top:12px;width:100%;justify-content:center">Create &amp; save</button></div>';
      document.body.appendChild(modal);
      modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });
      modal.querySelector(".x").addEventListener("click", closeModal);
      modal.querySelector(".coll-create").addEventListener("click", function () {
        var name = modal.querySelector(".coll-new").value.trim();
        if (!name) { toast("Type a collection name first"); return; }
        var cols = read(CKEY, []);
        var c = cols.filter(function (x) { return x.name.toLowerCase() === name.toLowerCase(); })[0];
        if (!c) { c = { name: name, items: [] }; cols.push(c); }
        addToCollection(c, cols);
      });
    }
    var list = modal.querySelector(".coll-list");
    var cols = read(CKEY, []);
    list.innerHTML = cols.length ? "" : '<p class="small" style="margin-top:10px">No collections yet — create one below.</p>';
    cols.forEach(function (c) {
      var row = document.createElement("div");
      row.className = "mi";
      row.innerHTML = "<span>" + esc(c.name) + "</span><span class=\"small\">" + c.items.length + " saved</span>";
      row.addEventListener("click", function () { addToCollection(c, read(CKEY, [])); });
      list.appendChild(row);
    });
    modal.querySelector(".coll-new").value = "";
    modal.classList.add("open");
  }
  function addToCollection(c, cols) {
    if (!pendingItem) return;
    // re-resolve the collection inside the freshest store copy
    var target = cols.filter(function (x) { return x.name === c.name; })[0];
    if (!target) { target = { name: c.name, items: [] }; cols.push(target); }
    if (has(target.items, pendingItem.slug)) { toast("Already in " + target.name); }
    else { target.items.push(pendingItem); toast("Saved to " + target.name); }
    write(CKEY, cols);
    closeModal(); renderSaved();
  }
  document.querySelectorAll(".coll-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      openCollections({ slug: b.dataset.slug, title: b.dataset.title, url: b.dataset.url || "", type: b.dataset.type || "" });
    });
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });

  /* ---------------- share ------------------------------------------ */
  document.querySelectorAll(".share-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      var data = { title: document.title, url: location.href };
      if (navigator.share) { navigator.share(data).catch(function () {}); }
      else if (navigator.clipboard) { navigator.clipboard.writeText(location.href).then(function () { toast("Link copied"); }); }
      else { toast("Copy the address-bar link to share"); }
    });
  });

  /* ---------------- home: Your List panel -------------------------- */
  function renderYourList() {
    var box = document.getElementById("yourlist-items");
    if (!box) return;
    var favs = read(FKEY, []), later = read(LKEY, []), html = "";
    function rows(list, label) {
      if (!list.length) return "";
      var h = '<div class="yk" style="margin:8px 0 2px;font-weight:700;color:var(--mut)">' + label + "</div>";
      list.forEach(function (x) {
        var ini = x.title.split(" ").map(function (w) { return w[0]; }).slice(0, 2).join("");
        h += '<div class="yl-it"><div class="yl-th" style="background:linear-gradient(140deg,#3b2a63,#571f43)">' + esc(ini) + "</div>" +
             '<div><div class="yt">' + (x.url ? '<a href="' + esc(x.url) + '">' + esc(x.title) + "</a>" : esc(x.title)) + '</div><div class="yk">Saved on this device</div></div></div>';
      });
      return h;
    }
    html = rows(favs, "Favourites") + rows(later, "Watch Later");
    box.innerHTML = html || '<p class="yl-empty">Nothing saved yet — tap ♥ Favourite or + Watch Later on any title and it will appear here.</p>';
  }

  /* ---------------- saved page ------------------------------------- */
  function renderSaved() {
    var root = document.getElementById("saved-root");
    if (!root) return;
    function itemRow(x, store, collName) {
      var attrs = 'data-store="' + store + '" data-slug="' + esc(x.slug) + '"' + (collName ? ' data-coll="' + esc(collName) + '"' : "");
      return '<div class="saved-it">' + (x.type ? '<span class="tp">' + esc(x.type) + "</span>" : "") +
        '<span class="tt">' + (x.url ? '<a href="' + esc(x.url) + '">' + esc(x.title) + "</a>" : esc(x.title)) + "</span>" +
        '<button class="rm" type="button" ' + attrs + ">Remove</button></div>";
    }
    function section(title, list, store, collName) {
      if (!list.length) return "";
      return '<div class="saved-sec"><h2>' + esc(title) + "</h2>" + list.map(function (x) { return itemRow(x, store, collName); }).join("") + "</div>";
    }
    var favs = read(FKEY, []), later = read(LKEY, []), cols = read(CKEY, []);
    var html = section("Favourites", favs, "fav") + section("Watch Later", later, "later");
    cols.forEach(function (c) { html += section("Collection · " + c.name, c.items, "coll", c.name); });
    root.innerHTML = html || '<p class="yl-empty" style="margin-top:16px">Nothing saved yet. Use ♥ Favourite, + Watch Later or + Collection on any film, series or person page and it will be listed here.</p>';
    root.querySelectorAll(".rm").forEach(function (b) {
      b.addEventListener("click", function () {
        var store = b.dataset.store, slug = b.dataset.slug;
        if (store === "coll") {
          var cs = read(CKEY, []);
          cs.forEach(function (c) { if (c.name === b.dataset.coll) c.items = c.items.filter(function (x) { return x.slug !== slug; }); });
          cs = cs.filter(function (c) { return c.items.length; });
          write(CKEY, cs);
        } else {
          var key = store === "fav" ? FKEY : LKEY;
          write(key, read(key, []).filter(function (x) { return x.slug !== slug; }));
        }
        paintToggles(); renderYourList(); renderSaved();
        toast("Removed");
      });
    });
  }

  /* ---------------- hero cycling ----------------------------------- */
  var slides = document.querySelectorAll(".hero-slide"), dots = document.querySelectorAll(".hdot"), cur = 0, timer = null;
  function go(n) {
    if (!slides.length) return;
    slides[cur].classList.remove("on"); if (dots[cur]) dots[cur].classList.remove("on");
    cur = (n + slides.length) % slides.length;
    slides[cur].classList.add("on"); if (dots[cur]) dots[cur].classList.add("on");
    restart();
  }
  function restart() { clearInterval(timer); if (slides.length > 1) timer = setInterval(function () { go(cur + 1); }, 7000); }
  var prev = document.getElementById("hprev"), next = document.getElementById("hnext");
  if (prev) prev.addEventListener("click", function () { go(cur - 1); });
  if (next) next.addEventListener("click", function () { go(cur + 1); });
  dots.forEach(function (d, i) { d.addEventListener("click", function () { go(i); }); });
  if (slides.length) restart();

  /* ---------------- boot ------------------------------------------- */
  paintToggles();
  renderYourList();
  renderSaved();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initAds);
  else initAds();
})();

/* ================================================================
   ENTORYX — settings, recently viewed, browse filters, shortcuts
   (added 2026-12-10; all state stays in this browser)
   ================================================================ */
(function () {
  "use strict";
  var SKEY = "entoryx:settings", RKEY = "entoryx:recent";
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ---------------- settings: text size + motion ----------------- */
  var settings = read(SKEY, {});
  function applySettings() {
    document.documentElement.classList.toggle("bigtext", settings.text === "large");
    document.documentElement.classList.toggle("nomotion", settings.motion === "reduced");
    document.querySelectorAll("[data-set-text]").forEach(function (b) {
      var on = (b.getAttribute("data-set-text") === "large") === (settings.text === "large");
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    document.querySelectorAll("[data-set-motion]").forEach(function (b) {
      var on = (b.getAttribute("data-set-motion") === "reduced") === (settings.motion === "reduced");
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  document.querySelectorAll("[data-set-text]").forEach(function (b) {
    b.addEventListener("click", function () { settings.text = b.getAttribute("data-set-text"); write(SKEY, settings); applySettings(); });
  });
  document.querySelectorAll("[data-set-motion]").forEach(function (b) {
    b.addEventListener("click", function () { settings.motion = b.getAttribute("data-set-motion"); write(SKEY, settings); applySettings(); });
  });
  document.querySelectorAll("[data-clear-data]").forEach(function (b) {
    b.addEventListener("click", function () {
      ["entoryx:favs", "entoryx:later", "entoryx:collections", RKEY, SKEY].forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      location.reload();
    });
  });
  applySettings();

  /* ---------------- recently viewed ------------------------------ */
  var tgl = document.querySelector(".tgl[data-slug]");
  if (tgl) {
    var item = { slug: tgl.getAttribute("data-slug"), title: tgl.getAttribute("data-title"),
                 url: tgl.getAttribute("data-url"), type: tgl.getAttribute("data-type") };
    if (item.slug && item.title) {
      var rec = read(RKEY, []).filter(function (x) { return x.slug !== item.slug; });
      rec.unshift(item); write(RKEY, rec.slice(0, 12));
    }
  }
  var recSec = document.querySelector("[data-recent-sec]");
  if (recSec) {
    var items = read(RKEY, []);
    if (items.length) {
      var grid = recSec.querySelector("[data-recent-grid]");
      grid.innerHTML = items.map(function (x) {
        return '<article class="card"><a href="' + esc(x.url) + '"><div class="poster">' +
          '<div class="artfill" style="background:linear-gradient(135deg,#8b5cf6,#ec4899)"></div>' +
          '<div class="pt">' + esc(x.title) + '</div></div>' +
          '<div class="ct">' + esc(x.title) + '</div><div class="cm">' + esc(x.type || "") + '</div></a></article>';
      }).join("");
      recSec.hidden = false;
    }
  }

  /* ---------------- browse filter bars --------------------------- */
  document.querySelectorAll(".filterbar").forEach(function (bar) {
    var grid = bar.parentElement.querySelector(".grid");
    if (!grid) return;
    var cards = Array.prototype.slice.call(grid.children);
    var count = bar.querySelector("[data-fcount]");
    function val(name) { var s = bar.querySelector('[data-f="' + name + '"]'); return s ? s.value : ""; }
    function apply() {
      var genre = val("genre"), decade = val("decade"), lang = val("lang"), occ = val("occ"), sort = val("sort");
      var shown = 0;
      cards.forEach(function (c) {
        var ok = true, d = c.dataset;
        if (genre && (d.genres || "").split("|").indexOf(genre) === -1) ok = false;
        if (decade && (!d.year || Math.floor(parseInt(d.year, 10) / 10) * 10 !== parseInt(decade, 10))) ok = false;
        if (lang && (d.lang || "").split("|").indexOf(lang) === -1) ok = false;
        if (occ && (d.occ || "").split("|").indexOf(occ) === -1) ok = false;
        c.style.display = ok ? "" : "none"; if (ok) shown++;
      });
      if (sort) {
        var key = { "gross": "gross", "year-desc": "year", "year-asc": "year", "title": "title",
                    "credits": "credits", "credits-asc": "credits", "name": "name" }[sort];
        var dir = (sort === "year-asc" || sort === "credits-asc") ? 1 : -1;
        var sorted = cards.slice().sort(function (a, b) {
          var av = a.dataset[key], bv = b.dataset[key];
          if (key === "title" || key === "name") return String(av || "").localeCompare(String(bv || ""));
          return ((parseFloat(av) || 0) - (parseFloat(bv) || 0)) * dir;
        });
        sorted.forEach(function (c) { grid.appendChild(c); });
      }
      if (count) count.textContent = shown + " of " + cards.length + " on this page";
    }
    bar.querySelectorAll("select").forEach(function (s) { s.addEventListener("change", apply); });
    var jump = bar.querySelector("[data-jump]");
    if (jump) jump.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var total = parseInt(bar.getAttribute("data-total"), 10) || 1;
      var n = parseInt(jump.querySelector("input").value, 10);
      if (!n || n < 1) n = 1; if (n > total) n = total;
      var base = bar.getAttribute("data-base");
      location.href = n <= 1 ? base : base + "/page/" + n;
    });
    apply();
  });

  /* ---------------- shortcuts + back to top ---------------------- */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target, tag = (t && t.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
    var s = document.querySelector("#search-input") || document.querySelector('input[type="search"]');
    if (s) { e.preventDefault(); s.focus(); }
  });
  var top = document.createElement("button");
  top.id = "toTop"; top.type = "button"; top.textContent = "↑ Top"; top.setAttribute("aria-label", "Back to top");
  top.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: settings.motion === "reduced" ? "auto" : "smooth" }); });
  document.body.appendChild(top);
  window.addEventListener("scroll", function () { top.classList.toggle("show", window.scrollY > 700); }, { passive: true });
})();

/* ENTORYX regional house promo + share (free, no paid ads) */
(function(){try{
var tz=(Intl.DateTimeFormat().resolvedOptions().timeZone||""),lang=(navigator.language||"en").toLowerCase();
var region=/Kolkata|Calcutta/.test(tz)||lang.indexOf("-in")>0?"India":/Seoul/.test(tz)||lang.indexOf("ko")===0?"Korea":/Tokyo/.test(tz)||lang.indexOf("ja")===0?"Japan":/London|Europe/.test(tz)?"UK & Europe":/America|Toronto|Vancouver/.test(tz)?"US & Hollywood":"Global";
var picks={
"India":[["King — 24 Dec","Shah Rukh Khan's next, release & booking updates","https://movies9.entoryx.bond/movie/king/"],["December OTT releases","Every confirmed premiere this month","https://entoryx.bond/ott/december-2026/"],["Trending in India","Pulse: what India is searching","https://entoryx.bond/pulse/"]],
"US & Hollywood":[["Avengers: Doomsday","Release dates by country","https://movies9.entoryx.bond/movie/avengers-doomsday/"],["Dune: Part Three","18 Dec — dates & previews","https://movies9.entoryx.bond/movie/dune-part-three/"],["Forecast","Next 24h to 12 months of releases","https://entoryx.bond/forecast/"]],
"Korea":[["December OTT releases","Korean & global premieres","https://entoryx.bond/ott/december-2026/"],["Discover","Find your next series or film","https://entoryx.bond/discover/"],["Pulse","Trending now, source-labelled","https://entoryx.bond/pulse/"]],
"Japan":[["Anime & manga","Series, films and adaptations","https://entoryx.bond/discover/"],["December OTT releases","This month's premieres","https://entoryx.bond/ott/december-2026/"],["Pulse","Trending now, source-labelled","https://entoryx.bond/pulse/"]],
"UK & Europe":[["December OTT releases","Emily in Paris S6 and more","https://entoryx.bond/ott/december-2026/"],["Forecast","Upcoming releases near you","https://entoryx.bond/forecast/"],["Pulse","Trending now, source-labelled","https://entoryx.bond/pulse/"]],
"Global":[["Trending upcoming movies","Doomsday, Dune, King and more","https://entoryx.bond/pulse/"],["December OTT releases","Confirmed premieres worldwide","https://entoryx.bond/ott/december-2026/"],["Discover ENTORYX","Movies, games, anime, music","https://entoryx.bond/discover/"]]};
function render(){
 if(document.querySelector(".promo"))return;
 var host=document.querySelector("main")||document.body; if(!host)return;
 var s=document.createElement("section");s.className="promo";s.setAttribute("aria-label","ENTORYX picks for your region");
 var cards=(picks[region]||picks.Global).map(function(p){return '<a href="'+p[2]+'?utm_source=entoryx-promo&utm_medium=house&utm_campaign=regional"><b>'+p[0]+'</b>'+p[1]+'</a>'}).join("");
 s.innerHTML="<h2>ENTORYX picks for "+region+"</h2><p>Free to explore — new movies & OTT premieres for your region. No paid promotion.</p><div class=cards>"+cards+"</div>";
 var bar=document.createElement("div");bar.className="sharebar";
 var url=encodeURIComponent(location.href.split("?")[0]+"?utm_source=share&utm_medium=organic"),title=encodeURIComponent(document.title+" — ENTORYX");
 bar.innerHTML="<button type=button class=share-btn>Share</button>"
 +'<a target=_blank rel="noopener" href="https://wa.me/?text='+title+"%20"+url+'">WhatsApp</a>'
 +'<a target=_blank rel="noopener" href="https://twitter.com/intent/tweet?text='+title+"&url="+url+'">X</a>'
 +'<a target=_blank rel="noopener" href="https://t.me/share/url?url='+url+"&text="+title+'">Telegram</a>'
 +'<a target=_blank rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u='+url+'">Facebook</a>';
 s.appendChild(bar);
 bar.querySelector(".share-btn").addEventListener("click",function(){var d={title:document.title,text:document.title+" — ENTORYX",url:location.href.split("?")[0]+"?utm_source=share&utm_medium=organic"};if(navigator.share)navigator.share(d).catch(function(){});else if(navigator.clipboard)navigator.clipboard.writeText(d.url);});
 var anchor=document.querySelector(".ad[data-ad-slot=leaderboard]");
 if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(s,anchor.nextSibling);else host.appendChild(s);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",render);else render();
}catch(e){}})();
