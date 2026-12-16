(function(){try{
"use strict";if(window.__e121)return;window.__e121=1;
var NAV=[["Watch",[["Movies","/movies/"],["Series","/series/"],["OTT","/ott/"],["Upcoming","/upcoming/"],["Calendar","/calendar/"],["Discover","/discover/"],["K-Drama","/kdrama/"],["Drama","/drama/"],["Adult-rated (18+)","/adult-rated/"]]],
["People & Music",[["Celebrities","/celebrities/"],["Creators","/creators/"],["Music","https://music.entoryx.bond/"],["Podcasts","/podcasts/"]]],
["More divisions",[["Games","/games/"],["Esports","/esports/"],["Anime","/anime/"],["Manga","/manga/"],["Comics","/comics/"],["Books","/books/"],["Companies","https://companies.entoryx.bond/"],["Awards","https://awards.entoryx.bond/"]]],
["Trending & tools",[["Today","/today/"],["Trending","/trending/"],["World","/world/"],["Pulse","/pulse/"],["News","/news/"],["Markets","/markets/"],["Politics","/politics/"],["Forecast","/forecast/"],["Rankings","/rankings/"],["Search","/search/"],["Your List","/saved/"]]]];
NAV.forEach(function(g){g[1].forEach(function(l){if(l[1].charAt(0)==="/")l[1]="https://entoryx.bond"+l[1]})});
var TYPES={movie:"Movie",series:"Series",person:"Person",song:"Song",album:"Album","music-artist":"Artist",artist:"Artist",company:"Company",ceremony:"Ceremony",category:"Award category",concert:"Concert",event:"Event",festival:"Festival",game:"Game",book:"Book",author:"Author",podcast:"Podcast",anime:"Anime",manga:"Manga",franchise:"Franchise",ott:"OTT",character:"Character",comic:"Comic",esports:"Esports",label:"Label",venue:"Venue"};
function read(k){try{var v=JSON.parse(localStorage.getItem(k));return Array.isArray(v)?v:[]}catch(e){return[]}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function decode(s){var t=document.createElement("textarea");t.innerHTML=String(s||"");return t.value}
function cleanTitle(raw){
var s=decode(raw).replace(/\s+/g," ").trim().replace(/\s*\|\s*ENTORYX\s*$/i,"");
if(s.length>55&&s.indexOf(" · ")>0)s=s.split(" · ")[0].trim();
s=s.replace(/\s+(19|20)\d{2}$/,"");
for(var n=Math.floor(s.length/2);n>=3;n--){var p=s.slice(0,n);if(s.slice(n).trim().indexOf(p.trim())===0&&p.trim().length>=3){s=p.trim().replace(/\s+(19|20)\d{2}$/,"");break}}
return s.slice(0,140).trim();
}
function normUrl(u){
try{var x=new URL(u,location.href);if(!/(^|\.)entoryx\.bond$/.test(x.hostname))return "";
x.protocol="https:";x.hash="";var q=[];x.searchParams.forEach(function(v,k){if(k.indexOf("utm_")!==0)q.push(k+"="+encodeURIComponent(v))});
x.search=q.length?"?"+q.join("&"):"";
if(!/\.[a-z0-9]+$/i.test(x.pathname)&&x.pathname.slice(-1)!=="/")x.pathname+="/";
return x.href}catch(e){return""}
}
function slugOf(u){var p=u.replace(/^https:\/\/[^/]+\//,"").replace(/\/$/,"").split("/");return p.length>1?p[p.length-1]:""}
function typeOf(u,t){if(t)return String(t);var m=u.match(/^https:\/\/[^/]+\/([^/]+)\//);return(m&&TYPES[m[1]])||"Saved"}
function cleanItem(x){
if(!x||typeof x!=="object")return null;
var url=normUrl(x.url||"");if(!url)return null;
var title=cleanTitle(x.title||"");
if(!title||/^(saved|favourite|watch later|\d{4})$/i.test(title))return null;
return{url:url,title:title,type:typeOf(url,x.type),slug:x.slug||slugOf(url),
viewedAt:x.viewedAt||x.viewed||x.added||""};
}
function dedupe(items,cap){var seen={},out=[];items.forEach(function(x){var c=cleanItem(x);
if(c&&!seen[c.url]){seen[c.url]=1;out.push(c)}});return cap?out.slice(0,cap):out}
var recent=dedupe(read("entoryx:recent").concat(read("entoryx.recent.v1")),24);
var v2=null;try{v2=JSON.parse(localStorage.getItem("entoryx:recent.v2"))}catch(e){}
if(v2&&Array.isArray(v2.items))recent=dedupe(v2.items.concat(recent),24);
function saveRecent(){write("entoryx:recent.v2",{v:2,items:recent});
write("entoryx:recent",recent.map(function(x){return{slug:x.slug,title:x.title,url:x.url,type:x.type}}));
write("entoryx.recent.v1",recent.map(function(x){return{url:x.url,title:x.title,meta:x.type,viewed:x.viewedAt}}))}
saveRecent();
[["entoryx:favs","entoryx.favourites.v1"],["entoryx:later","entoryx.watchlater.v1"]].forEach(function(pair){
var merged=dedupe(read(pair[0]).concat(read(pair[1])));
if(merged.length||localStorage.getItem(pair[0])!==null)
write(pair[0],merged.map(function(x){return{slug:x.slug,title:x.title,url:x.url,type:x.type}}));
if(merged.length||localStorage.getItem(pair[1])!==null)
write(pair[1],merged.map(function(x){return{url:x.url,title:x.title,meta:x.type,added:x.viewedAt}}));
});
var cols=read("entoryx:collections").filter(function(c){return c&&c.name&&Array.isArray(c.items)})
.map(function(c){return{name:String(c.name).slice(0,60),items:dedupe(c.items)}})
.filter(function(c){return c.items.length});
if(localStorage.getItem("entoryx:collections")!==null)write("entoryx:collections",cols);
var tgl=document.querySelector(".tgl[data-slug],.coll-btn[data-slug]");
if(tgl){var cur=cleanItem({slug:tgl.getAttribute("data-slug"),title:tgl.getAttribute("data-title"),
url:tgl.getAttribute("data-url")||location.href,type:tgl.getAttribute("data-type")});
if(cur){cur.viewedAt=new Date().toISOString();
recent=dedupe([cur].concat(recent),24);saveRecent()}}
function renderRecent(){
document.querySelectorAll("[data-recent-sec]").forEach(function(sec){
var grid=sec.querySelector("[data-recent-grid]");if(!grid)return;
if(!recent.length){sec.hidden=true;return}
sec.hidden=false;
grid.innerHTML=recent.map(function(x){
return '<article class="card"><div class="body"><h3><a href="'+esc(x.url)+'">'+esc(x.title)+'</a></h3>'+
'<p class="cm">'+esc(x.type)+'</p><button type="button" class="btn glass e121-rm" data-e121-rm="'+esc(x.url)+
'" aria-label="Remove '+esc(x.title)+' from Recently Viewed">Remove</button></div></article>'}).join("");
var head=sec.querySelector(".sec-h")||sec;
if(!sec.querySelector("[data-e121-clear]")){
var b=document.createElement("button");b.type="button";b.className="btn glass";
b.setAttribute("data-e121-clear","");b.textContent="Clear history";
b.addEventListener("click",function(){recent=[];saveRecent();renderRecent();
var live=document.getElementById("list-live");if(live)live.textContent="Recently Viewed cleared."});
head.appendChild(b)}
grid.querySelectorAll("[data-e121-rm]").forEach(function(btn){
btn.addEventListener("click",function(){
recent=recent.filter(function(x){return x.url!==btn.getAttribute("data-e121-rm")});
saveRecent();renderRecent()})});
});
}
renderRecent();
document.querySelectorAll(".avatar").forEach(function(a){
a.setAttribute("aria-label","Your List — saved in this browser, no account");
a.setAttribute("title","Your List — saved in this browser, no account")});
document.querySelectorAll(".logo").forEach(function(a){
if(!a.getAttribute("aria-label"))a.setAttribute("aria-label","ENTORYX home")});
var bar=document.querySelector(".topbar .top-actions")||document.querySelector(".topbar");
if(!document.querySelector("[data-e121-explore]")){
var btn=document.createElement("button");btn.type="button";btn.className="tbtn e121-explore";
btn.setAttribute("data-e121-explore","");btn.setAttribute("aria-expanded","false");
btn.setAttribute("aria-haspopup","dialog");btn.innerHTML="<span>Explore</span>";
var drawer=document.createElement("div");drawer.className="e121-drawer";drawer.hidden=true;
drawer.setAttribute("role","dialog");drawer.setAttribute("aria-modal","true");
drawer.setAttribute("aria-label","Explore ENTORYX");
var here=location.origin+location.pathname;
drawer.innerHTML='<div class="e121-panel"><div class="e121-head"><span class="e121-brand">ENTORYX</span>'+
'<button type="button" class="btn glass" data-e121-close aria-label="Close Explore menu">Close</button></div>'+
NAV.map(function(g){return "<h3>"+esc(g[0])+'</h3><nav class="e121-links" aria-label="'+esc(g[0])+'">'+
g[1].map(function(l){var cur2=here===l[1]?' aria-current="page"':"";
return '<a href="'+l[1]+'"'+cur2+">"+esc(l[0])+"</a>"}).join("")+"</nav>"}).join("")+
'<p class="meta">Your favourites, watchlist and history are stored only in this browser — no account, nothing uploaded.</p>'+
'<p><button type="button" class="btn glass" data-e121-export>Export my list from this site (JSON)</button></p></div>';
document.body.appendChild(drawer);
function open(){drawer.hidden=false;btn.setAttribute("aria-expanded","true");
var f=drawer.querySelector("[data-e121-close]");if(f)f.focus()}
function close(){drawer.hidden=true;btn.setAttribute("aria-expanded","false");btn.focus()}
btn.addEventListener("click",function(){drawer.hidden?open():close()});
drawer.addEventListener("click",function(e){if(e.target===drawer)close()});
var cb=drawer.querySelector("[data-e121-close]");if(cb)cb.addEventListener("click",close);
document.addEventListener("keydown",function(e){
if(e.key==="Escape"&&!drawer.hidden)close();
if(e.key==="Tab"&&!drawer.hidden){var f=drawer.querySelectorAll("a[href],button");
if(!f.length)return;var first=f[0],last=f[f.length-1];
if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
var eb=drawer.querySelector("[data-e121-export]");if(eb)eb.addEventListener("click",function(){
var data={app:"ENTORYX local list",version:1,exported:new Date().toISOString(),origin:location.origin,
favourites:dedupe(read("entoryx:favs").concat(read("entoryx.favourites.v1"))),
watchlater:dedupe(read("entoryx:later").concat(read("entoryx.watchlater.v1"))),
collections:cols,recent:recent};
var a=document.createElement("a");
a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:"application/json"}));
a.download="entoryx-my-list.json";document.body.appendChild(a);a.click();a.remove();
setTimeout(function(){URL.revokeObjectURL(a.href)},4000)});
var tab=document.querySelector(".tabbar");
if(tab){var more=document.createElement("button");more.type="button";more.className="e121-more";
more.innerHTML="<span>More</span>";more.setAttribute("aria-label","More — explore all ENTORYX divisions");
more.addEventListener("click",open);tab.appendChild(more)}
if(bar)bar.insertBefore(btn,bar.firstChild);else{btn.className+=" e121-float";document.body.appendChild(btn)}
}
window.Entoryx121={nav:NAV,recent:function(){return recent.slice()},renderRecent:renderRecent,
clearRecent:function(){recent=[];saveRecent();renderRecent()},cleanTitle:cleanTitle,normUrl:normUrl};
}catch(e){}})();
