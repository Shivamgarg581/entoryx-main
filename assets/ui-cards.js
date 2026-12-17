/* ENTORYX UI Cards enhancement: plain single-line lists -> readable cards/chips.
   Progressive enhancement only: all links/text stay in the HTML for SEO/no-JS. */
(function(){
"use strict";
document.body.classList.add("uc-page");
var root=document.querySelector("main")||document.querySelector("article")||document.body;
function skip(el){return !el||el.closest("header,nav,footer,aside,form,.uc-grid,.uc-chips,.share,[class*=share],[class*=promo],[class*=sidebar]");}
function clean(s){return (s||"").replace(/\s+/g," ").trim();}
function card(a,desc){
  var c=document.createElement("a");c.className="uc-card";c.href=a.getAttribute("href")||"#";
  if(a.target)c.target=a.target; if(a.rel)c.rel=a.rel;
  var title=clean(a.textContent)||"Open";
  var ico=document.createElement("span");ico.className="uc-ico";ico.setAttribute("aria-hidden","true");
  ico.textContent=(title.match(/[A-Za-z0-9]/)||["E"])[0].toUpperCase();
  var box=document.createElement("span");
  var b=document.createElement("b");b.textContent=title;box.appendChild(b);
  desc=clean(desc).replace(/^[-—·:]\s*/,"");
  if(desc&&desc.toLowerCase()!==title.toLowerCase()){var s=document.createElement("span");s.textContent=desc;box.appendChild(s);}
  c.appendChild(ico);c.appendChild(box);return c;
}
/* 1) Lists -> card grids */
root.querySelectorAll("ul,ol").forEach(function(list){
  if(skip(list))return;
  var items=[].slice.call(list.children).filter(function(li){return li.tagName==="LI";});
  if(!items.length)return;
  var grid=document.createElement("div");grid.className="uc-grid";
  items.forEach(function(li){
    var links=li.querySelectorAll("a[href]");
    if(links.length===1){
      var desc=clean(li.textContent).replace(clean(links[0].textContent),"");
      grid.appendChild(card(links[0],desc));
    }else if(links.length>1){
      links.forEach(function(a){grid.appendChild(card(a,""));});
    }else{
      var d=document.createElement("div");d.className="uc-card";
      d.innerHTML="<span><b></b></span>";d.querySelector("b").textContent=clean(li.textContent);
      grid.appendChild(d);
    }
  });
  list.replaceWith(grid);
});
/* 2) Paragraphs that are really link rows (a · b · c) -> chips; single short link -> card */
root.querySelectorAll("p").forEach(function(p){
  if(skip(p))return;
  var links=p.querySelectorAll("a[href]");
  if(!links.length)return;
  var text=clean(p.textContent);
  var linkText=[].map.call(links,function(a){return clean(a.textContent);}).join(" ");
  var ratio=linkText.length/Math.max(text.length,1);
  if(links.length>=2&&ratio>0.55){
    var chips=document.createElement("div");chips.className="uc-chips";
    links.forEach(function(a){var ch=document.createElement("a");ch.className="uc-chip";ch.href=a.getAttribute("href");ch.textContent=clean(a.textContent);chips.appendChild(ch);});
    p.replaceWith(chips);
  }else if(links.length===1&&text.length<=150&&ratio>0.4){
    var grid=document.createElement("div");grid.className="uc-grid";
    grid.appendChild(card(links[0],text.replace(clean(links[0].textContent),"")));
    p.replaceWith(grid);
  }
});
/* merge adjacent card grids */
root.querySelectorAll(".uc-grid + .uc-grid").forEach(function(g){
  var prev=g.previousElementSibling;
  while(g.firstChild)prev.appendChild(g.firstChild);
  g.remove();
});
/* 3) Lead paragraph + section panels around h2 groups (direct children only) */
var h1=root.querySelector("h1");
if(h1){var n=h1.nextElementSibling;while(n&&n.tagName!=="P")n=n.nextElementSibling;if(n)n.classList.add("uc-lead");}
var container=root;
var best=0;
root.querySelectorAll("div,section").forEach(function(d){
  var c=[].filter.call(d.children,function(x){return x.tagName==="H2";}).length;
  if(c>best){best=c;container=d;}
});
if(best>=1){
  container.classList.add("uc-wrap");
  var kids=[].slice.call(container.children),section=null;
  kids.forEach(function(el){
    if(el.tagName==="H2"){section=document.createElement("section");section.className="uc-section";container.insertBefore(section,el);section.appendChild(el);}
    else if(section&&el.tagName!=="H1"){section.appendChild(el);}
  });
}else if(root!==document.body){root.classList.add("uc-wrap");}
/* 4) Tables -> scrollable rounded panels */
root.querySelectorAll("table").forEach(function(t){
  if(skip(t)||t.parentElement.classList.contains("uc-tablewrap"))return;
  var w=document.createElement("div");w.className="uc-tablewrap";t.replaceWith(w);w.appendChild(t);
});
})();
