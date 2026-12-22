/* Gedeelde rekenregels voor voorraad, inkoop, verkoop en het overzicht (window.DV_KADE).
   - Producten met dezelfde naam en dezelfde tel-eenheid zijn hetzelfde product (mergeKey).
   - Inkoop: de goedgekeurde factuurregels (inkooplog, st 'v') met het product waaraan ze gekoppeld zijn.
     Hoeveelheid in tel-eenheden = aantal × f; kosten = regelbedrag excl. btw (korting zit erin).
   - Gemiddelde inkoopprijs = totaal regelbedrag ÷ totaal tel-eenheden over de laatste 90 dagen (gewogen).
   - Geleverd bij een telling: wat het team zelf invult (inn) gaat voor; anders wat de goedgekeurde facturen
     erbij hebben gezet (fact:{<factuur>:{<product>:aantal}}). Een levering na de laatste telling staat bij de
     eerstvolgende week; wordt er later geteld (de keuken telt eens per maand), dan telt alles uit de open
     tellingen tussen de vorige en deze telling mee (strayInn), en zet tools/inkoop-verwerken.js het daarna goed. */
(function(G){
'use strict';
function slug(s){return String(s==null?'':s).normalize('NFKD').replace(/[^\x00-\x7F]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function unitKey(u){return String(u||'stuk').toLowerCase().replace(/,/g,'.').replace(/\s+/g,'').replace(/^(flesje|fles)(\d)/,'fles$2')}
function mergeKey(p){return slug(p&&p.name)+'|'+unitKey(p&&p.unit)}
function n0(v){return typeof v==='number'&&isFinite(v)?v:0}
function r4(n){return Math.round(n*10000)/10000}
var WEEK=7*86400000;
function monUTC(d){var x=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));x.setUTCDate(x.getUTCDate()-((x.getUTCDay()+6)%7));return x}
function weekIdOf(d){var mon=monUTC(d),th=new Date(mon.getTime()+3*86400000),y=th.getUTCFullYear();var w=Math.floor((th-Date.UTC(y,0,1))/WEEK)+1;return y+'-W'+(w<10?'0':'')+w}
function todayWeek(){var n=new Date();return weekIdOf(new Date(Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())))}
function weekStart(w){var m=/^(\d{4})-W(\d{2})$/.exec(w||'');if(!m)return null;var mon1=monUTC(new Date(Date.UTC(+m[1],0,4)));return new Date(mon1.getTime()+(+m[2]-1)*WEEK).toISOString()}
function deptOf(p){return (p&&p.dept)||'bar'}
/* hoe vaak een afdeling telt: 'week' (bar) of 'maand' (keuken); zie DV_DEPTS in plekken.js */
function telFreq(dept){var d=(G.DV_DEPTS||[]).filter(function(x){return x.key===(dept||'bar')})[0];return d&&d.tel==='maand'?'maand':'week'}
/* telt deze afdeling haar voorraad (bar, keuken)? andere afdelingen krijgen geen geleverde aantallen */
function counted(dept){return (G.DV_DEPTS||[]).some(function(x){return x.key===(dept||'bar')&&!!x.tel})}
function nextWeek(w){var s=weekStart(w);return s?weekIdOf(new Date(Date.parse(s)+WEEK)):null}
function countId(loc,dept,week){return loc+(dept&&dept!=='bar'?'-'+dept:'')+'_'+week}

/* geleverd volgens de facturen, per product */
function factInn(c){var o={},f=c&&c.fact;if(f&&typeof f==='object')Object.keys(f).forEach(function(fid){var m=f[fid];if(m&&typeof m==='object')Object.keys(m).forEach(function(pid){if(typeof m[pid]==='number')o[pid]=r4((o[pid]||0)+m[pid])})});return o}
/* geleverd zoals het meetelt: zelf ingevuld gaat voor, anders uit de facturen */
/* geleverd volgens de facturen in open (niet afgeronde) tellingen ná week `from` en vóór week `to` */
function strayInn(counts,loc,dept,from,to){
  var o={};if(!from||!to)return o;
  Object.keys(counts||{}).forEach(function(id){var c=counts[id];
    if(!c||c.loc!==loc||(c.dept||'bar')!==(dept||'bar')||c.status==='done'||!c.week||id!==countId(loc,dept,c.week)||!(c.week>from&&c.week<to))return;
    var f=factInn(c);Object.keys(f).forEach(function(pid){o[pid]=r4((o[pid]||0)+f[pid])})});
  return o;
}
/* geleverd zoals het meetelt: zelf ingevuld gaat voor, anders uit de facturen; met `counts` erbij ook wat in
   open tellingen tussen de vorige afgeronde telling en deze staat */
function effInn(c,counts){
  var o=factInn(c),m=(c&&c.inn)||{};
  if(counts&&c&&c.week){var d=doneCounts(counts,c.loc,c.dept),prev=null;d.forEach(function(x){if(x.week<c.week)prev=x});
    if(prev){var s=strayInn(counts,c.loc,c.dept,prev.week,c.week);Object.keys(s).forEach(function(pid){o[pid]=r4((o[pid]||0)+s[pid])})}}
  Object.keys(m).forEach(function(pid){if(typeof m[pid]==='number')o[pid]=m[pid]});return o;
}

/* afgeronde tellingen van een locatie en afdeling, oud naar nieuw */
function doneCounts(counts,loc,dept){
  return Object.keys(counts||{}).map(function(id){var c=counts[id];return c&&{id:id,c:c}}).filter(function(x){
    return x&&x.c.loc===loc&&(x.c.dept||'bar')===(dept||'bar')&&x.c.status==='done'&&x.c.week&&x.id===countId(loc,dept,x.c.week)})
    .map(function(x){return {id:x.id,week:x.c.week,c:x.c,at:x.c.closedAt||weekStart(x.c.week)}})
    .sort(function(a,b){return a.week<b.week?-1:1});
}
/* bij welke telling hoort een levering van deze datum: de eerste afgeronde telling erna; ligt hij vóór de
   allereerste telling, dan zit hij al in de beginvoorraad (null); na de laatste telling: de telling van deze week,
   maar nooit de week van die laatste telling zelf (die is al afgerond) */
function targetWeek(counts,loc,dept,date){
  var d=doneCounts(counts,loc,dept),day=String(date||'').slice(0,10);
  if(!d.length)return null;   /* nog nooit geteld: alles zit straks in de eerste telling */
  for(var i=0;i<d.length;i++){var cl=String(d[i].at).slice(0,10);if(day<=cl){if(i===0)return null;return d[i].week}}
  var tw=todayWeek(),nw=d.length?nextWeek(d[d.length-1].week):null;
  return nw&&nw>tw?nw:tw;
}

/* alle goedgekeurde inkoopregels van een locatie */
function purchases(logs,loc){
  var out=[];
  Object.keys(logs||{}).forEach(function(doc){
    if(doc.split('_')[0]!==loc)return;var F=(logs[doc]&&logs[doc].f)||{};
    Object.keys(F).forEach(function(fid){var v=F[fid];if(!v||typeof v!=='object'||v.gone||v.st!=='v')return;
      var L=v.L||{};Object.keys(L).forEach(function(lid){var l=L[lid];if(!l||!l.pid||(l.r!=='link'&&l.r!=='new'))return;if(l.t&&l.t!=='p')return;
        var f=l.f>0?l.f:1,q=typeof l.q==='number'?l.q:null;if(q==null)return;
        var net=typeof l.n==='number'?l.n:(typeof l.e==='number'?l.e*q:null);
        out.push({fid:fid,lid:lid,pid:l.pid,date:v.date||v.sent||'',sup:v.sup||'',credit:v.kind==='c',units:r4(q*f),net:net,desc:l.d||''})});
    });
  });
  return out.sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0});
}
/* gemiddelde inkoopprijs per tel-eenheid over de laatste `days` dagen tot en met `until` (gewogen naar aantal) */
function avgCost(purch,pid,until,days,extra){
  var end=until?String(until).slice(0,10):'9999',start=new Date(Date.parse((until||new Date().toISOString()).slice(0,10))-(days||90)*86400000).toISOString().slice(0,10),u=0,n=0,k=0;
  (purch||[]).concat(extra||[]).forEach(function(x){if(x.pid!==pid||x.credit||!(x.units>0)||!(x.net>0))return;var d=String(x.date).slice(0,10);if(d>end||d<start)return;u+=x.units;n+=x.net;k++});
  return u>0?{avg:r4(n/u),units:r4(u),net:Math.round(n*100)/100,n:k}:null;
}
/* groepen van actieve producten met dezelfde naam en tel-eenheid binnen één locatie */
function dupGroups(items){
  var g={};Object.keys(items||{}).forEach(function(id){var p=items[id];if(!p||typeof p!=='object'||p.active===false||p.mergedInto)return;var k=deptOf(p)+'#'+mergeKey(p);(g[k]=g[k]||[]).push(id)});
  return Object.keys(g).filter(function(k){return g[k].length>1}).map(function(k){return g[k]});
}
G.DV_KADE={slug:slug,telFreq:telFreq,counted:counted,nextWeek:nextWeek,strayInn:strayInn,unitKey:unitKey,mergeKey:mergeKey,n0:n0,weekIdOf:weekIdOf,todayWeek:todayWeek,weekStart:weekStart,deptOf:deptOf,countId:countId,
  factInn:factInn,effInn:effInn,doneCounts:doneCounts,targetWeek:targetWeek,purchases:purchases,avgCost:avgCost,dupGroups:dupGroups};
})(typeof window!=='undefined'?window:globalThis);
