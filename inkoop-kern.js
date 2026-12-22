/* Kern van de inkoop uit facturen (window.DV_INKOOP), gedeeld door de pagina inkoop/ en het script
   tools/inkoop-verwerken.js dat na de dagelijkse ronde automatisch verwerkt.
   DV_INKOOP(ctx) met ctx = {cat:{<loc>:catalog-document}, cfg:{<loc>:inkoop-document}, logs:{<doc>:inkooplog-document},
   counts:{<id>:telling}}; de functies lezen ctx steeds opnieuw, dus wijzigingen in ctx tellen meteen mee.
   Gebruikt window.DV_KADE (kade.js). */
(function(G){
'use strict';
var ALIAS={'g-b-yerseke':'g-b','heineken-en-sligro':'sligro','heineken':'sligro','rombouts-den-leeuw':'rombouts'};
var ABBR={FL:'fles',BL:'blik',ZK:'zak',PK:'pak',DS:'doos',PT:'pot',EM:'emmer',KP:'pak',BK:'bak',ST:'stuk',VT:'fust',KR:'krat',TR:'tray',RL:'rol',TB:'tube',BS:'bus',KK:'koker',CN:'can'};
function slug(s){return String(s==null?'':s).normalize('NFKD').replace(/[^\x00-\x7F]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function r4(n){return Math.round(n*10000)/10000}
G.DV_INKOOP=function(S){
var K=G.DV_KADE,idxCache={};
function supKey(s){var k=slug(s);return ALIAS[k]||k}
function refKey(sup,a,d){a=String(a||'').replace(/^0+/,'');return supKey(sup)+'~'+(a?'a'+a:'d'+slug(d).slice(0,60))}
function sentence(s){s=String(s||'').toLowerCase().replace(/\s+/g,' ').trim();return s.charAt(0).toUpperCase()+s.slice(1)}
function items(loc){var c=S.cat[loc];return (c&&c.items)||{}}
function index(loc){
  var c=S.cat[loc];if(!c)return {};
  if(idxCache[loc]&&idxCache[loc].src===c)return idxCache[loc].map;
  var map={},it=items(loc);
  Object.keys(it).forEach(function(pid){var p=it[pid];if(!p||typeof p!=='object')return;
    if(p.sup&&p.art)map[refKey(p.sup,p.art,'')]=pid;
    if(p.refs)Object.keys(p.refs).forEach(function(rk){map[rk]=pid});
  });
  idxCache[loc]={src:c,map:map};return map;
}
/* actieve producten op afdeling + naam + tel-eenheid: dezelfde naam en eenheid is hetzelfde product */
var nameCache={};
function byName(loc){
  var c=S.cat[loc];if(!c)return {};if(nameCache[loc]&&nameCache[loc].src===c)return nameCache[loc].map;
  var map={},it=items(loc);Object.keys(it).sort().forEach(function(pid){var p=it[pid];if(!p||typeof p!=='object'||p.active===false||p.mergedInto)return;var k=K.deptOf(p)+'#'+K.mergeKey(p);if(!map[k])map[k]=pid});
  nameCache[loc]={src:c,map:map};return map;
}
function skips(loc){return (S.cfg[loc]&&S.cfg[loc].skip)||{}}
function lines(inv){var L=inv.v.L||{};return Object.keys(L).sort().map(function(id){return {id:id,l:L[id]||{}}})}
function prodLines(inv){return lines(inv).filter(function(x){return x.l.t==='p'||!x.l.t})}
function guessF(l){var m=/^(\d+)\s*[A-Za-z]/.exec(l.p||'');return m&&+m[1]>1&&l.c?+m[1]:1}
function proposal(inv,l){
  var sg=l.sg||{},m=/^(\d+)\s*([A-Za-z]+)/.exec(l.p||''),w=m?ABBR[m[2].toUpperCase()]:'';
  var unit=sg.unit||((w||'stuk')+(l.c&&!/stuks/i.test(l.c)?' '+String(l.c).toLowerCase():''));
  return {name:sg.name||sentence(l.d),cat:sg.cat||'Overig',dept:sg.dept||inv.v.dept||(inv.loc==='onbekend'?'algemeen':'keuken'),
    unit:unit,f:sg.f>0?sg.f:guessF(l),count:sg.count!==false};
}
/* wat gebeurt er met deze regel: gekozen door de beoordelaar, of anders automatisch bepaald */
function decide(inv,l){
  var it=items(inv.loc),rk=refKey(inv.v.sup,l.a,l.d);
  if(l.r==='skip')return {r:'skip',rem:l.rem!==false,rk:rk};
  if(l.r==='link'&&l.pid&&it[l.pid])return {r:'link',pid:l.pid,f:l.f>0?l.f:guessF(l),rk:rk};
  if(l.r==='new')return {r:'new',sg:proposal(inv,l),rk:rk};
  var pid=index(inv.loc)[rk];
  if(pid&&it[pid]){var rf=it[pid].refs&&it[pid].refs[rk];return {r:'link',pid:pid,f:rf&&rf.f>0?rf.f:(l.sg&&l.sg.f>0?l.sg.f:guessF(l)),rk:rk,auto:true}}
  if(skips(inv.loc)[rk])return {r:'skip',rem:false,rk:rk,auto:true};
  var sg=proposal(inv,l),same=byName(inv.loc)[(sg.dept||'keuken')+'#'+K.mergeKey(sg)];
  if(same&&it[same])return {r:'link',pid:same,f:sg.f,rk:rk,auto:true,byName:true};
  return {r:'new',sg:sg,rk:rk,auto:true};
}
/* inkoopprijs per tel-eenheid uit de regel: regelbedrag ÷ aantal (dan zit korting erin), anders de stuksprijs */
function unitCost(l,f){
  f=f>0?f:1;
  if(typeof l.n==='number'&&typeof l.q==='number'&&l.q>0&&l.n>0)return r4(l.n/l.q/f);
  if(typeof l.e==='number'&&l.e>0&&!(l.q<0))return r4(l.e/f);
  return null;
}
function odd(oldP,newP){return typeof oldP==='number'&&oldP>0&&newP!=null&&(newP/oldP>3||newP/oldP<1/3)}
function tally(inv){
  /* neu = aantal verschillende nieuwe producten (hetzelfde product kan op meerdere regels staan); keys = welke dat zijn */
  var t={link:0,neu:0,skip:0,odd:0,other:0,keys:{}};
  lines(inv).forEach(function(x){
    if(x.l.t&&x.l.t!=='p'){t.other++;return}
    var d=decide(inv,x.l);
    if(d.r==='link'){t.link++;if(odd(items(inv.loc)[d.pid].price,unitCost(x.l,d.f)))t.odd++}else if(d.r==='skip')t.skip++;else if(!t.keys[d.rk]){t.keys[d.rk]=1;t.neu++}
  });
  return t;
}
/* een creditnota hoort alleen bij de voorraad als er een bekend product op staat; anders is het een creditnota voor een dienst */
function isOther(x){
  var v=x.v;if(v.st==='v')return false;
  if(v.st==='o'||v.kind==='d'||v.kind==='x')return true;
  if(v.kind==='c'&&v.st!=='n2'){var t=tally(x);return t.link+t.skip===0}
  return false;
}
function packName(l,f){if(!(f>1))return 'stuk';var m=/^\d+\s*([A-Za-z]+)/.exec(l.p||'');var w=m?m[1].toUpperCase():'';return w==='VT'?'fust':w==='KR'?'krat':'doos'}
function buildApprove(inv){
  var loc=inv.loc,it=items(loc),P={},SK={},L={},made={},now=new Date().toISOString(),n={neu:0,upd:0,skip:0},date=inv.v.date||inv.v.sent||'',i=0,ex=[];
  prodLines(inv).forEach(function(x){
    var l=x.l,d=decide(inv,l),rk=d.rk;
    if(d.r==='skip'){if(d.rem)SK[rk]={d:String(l.d||'').slice(0,80),at:now};L[x.id]={r:'skip'};n.skip++;return}
    var pid,f,cost;
    if(d.r==='link'){
      pid=d.pid;f=d.f;cost=unitCost(l,f);
      var cur=it[pid],p=P[pid]||(P[pid]={});
      p.refs=p.refs||{};p.refs[rk]={f:f};
      if(cost!=null&&inv.v.kind!=='c'&&(!cur.pdate||date>=cur.pdate)&&!(p.pdate&&p.pdate>date)){p.plast=cost;p.pdate=date;p.est=false}
      if(!cur.sup)p.sup=inv.v.sup;
      n.upd++;
    }else{
      var sg=d.sg;f=sg.f>0?sg.f:1;cost=unitCost(l,f);pid=made[rk];
      if(!pid){
        pid=made[rk]=loc.charAt(0)+'-'+(slug(sg.name+' '+sg.unit)||'product').slice(0,60)+'-'+Math.random().toString(36).slice(2,6);
        var refs={};refs[rk]={f:f};
        P[pid]={name:String(sg.name||sentence(l.d)).slice(0,80),cat:sg.cat||'Overig',unit:String(sg.unit||'stuk').slice(0,40),price:cost,par:null,
          pack:f>1?Math.round(f):1,packName:packName(l,f),sup:String(inv.v.sup||'').slice(0,40),art:String(l.a||'').slice(0,30),
          dept:sg.dept||'keuken',count:sg.count!==false,active:true,ord:(Date.now()+(i++))%1e9,refs:refs,pdate:date,src:'factuur'};
        n.neu++;
      }else if(cost!=null&&P[pid].price==null)P[pid].price=cost;
    }
    L[x.id]={r:d.r,pid:pid,f:f};
    if(typeof l.q==='number'){var u=Math.round(l.q*f*10000)/10000;ex.push({pid:pid,date:date,units:u,net:typeof l.n==='number'?l.n:(typeof l.e==='number'?l.e*l.q:null),credit:inv.v.kind==='c'})}
  });
  /* inkoopprijs = gemiddelde van de laatste 90 dagen, gewogen naar aantal (korting zit in het regelbedrag) */
  var purch=K.purchases(S.logs,loc);
  Object.keys(P).forEach(function(pid){
    var cur=it[pid]||{},until=[cur.pdate||'',P[pid].pdate||'',date].sort().pop(),a=K.avgCost(purch,pid,until,90,ex);if(!a)return;
    if(typeof cur.price==='number'&&Math.abs(cur.price-a.avg)>0.0001)P[pid].pprev=cur.price;
    P[pid].price=a.avg;P[pid].pavg={n:a.n,units:a.units,at:now.slice(0,10)};
  });
  /* geleverd: bij de telling van de afdeling waar de levering bij hoort */
  var FA={};
  ex.forEach(function(e){
    var pr=P[e.pid]&&P[e.pid].name?P[e.pid]:it[e.pid]||{};if(pr.count===false||!(e.units)||loc==='onbekend')return;
    var dept=K.deptOf(Object.assign({},it[e.pid],P[e.pid]));if(!K.counted(dept))return;var wk=K.targetWeek(S.counts,loc,dept,date);if(!wk)return;
    var id=K.countId(loc,dept,wk),f=FA[id]||(FA[id]={loc:loc,dept:dept,week:wk,m:{}});f.m[e.pid]=Math.round(((f.m[e.pid]||0)+e.units)*10000)/10000;
  });
  return {loc:loc,P:P,SK:SK,L:L,n:n,now:now,FA:FA};
}
return {slug:slug,supKey:supKey,refKey:refKey,sentence:sentence,items:items,index:index,byName:byName,skips:skips,lines:lines,prodLines:prodLines,
  guessF:guessF,proposal:proposal,decide:decide,unitCost:unitCost,odd:odd,tally:tally,isOther:isOther,packName:packName,buildApprove:buildApprove};
};
})(typeof window!=='undefined'?window:globalThis);
