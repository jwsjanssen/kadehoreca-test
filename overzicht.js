/* Overzicht per locatie (alleen management): wat er in huis is, wat er is ingekocht, wat er is verkocht,
   en waar iets niet klopt. Leest alleen; tellen gebeurt op voorraad/?p=<plek>, facturen op inkoop/, kassa op verkoop/.
   - In huis: de laatste afgeronde telling per afdeling (bar, keuken), aantal × prijs bij die telling.
   - Ingekocht: goedgekeurde factuurregels (DV_KADE.purchases) in de gekozen periode, excl. btw.
   - Verkocht: kassarapporten (alleen waar die er zijn, nu FLOATS bar) naar rato van de periode, en de drankomzet
     die bij de tellingen is ingevuld.
   - Afwijkingen: kassa tegenover echt verbruik, meer geteld dan er kon zijn, geleverd anders dan de facturen,
     ingekocht maar niet geteld, facturen die wachten, tellingen die te lang geleden zijn, producten zonder prijs. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,K=window.DV_KADE,CATS=window.DV_CATS||[];
var view=document.getElementById('view');
if(!SES){view.innerHTML='';return}
var QLOC=(/[?&]loc=([a-z]+)/.exec(location.search)||[])[1];
var LOCS=(function(){var a={floats:'FLOATS',altstadt:'ALTSTADT'},o={};(SES.locs||Object.keys(a)).forEach(function(l){if(a[l])o[l]=a[l]});return o})(),DEPTS=[['bar','Bar'],['keuken','Keuken']];
var MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],DAGEN=['zo','ma','di','wo','do','vr','za'];
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
var S={db:null,catalog:{},counts:{},logs:{},vk:{},ready:{n:false,c:false,l:false,v:false},
  loc:LOCS[QLOC]?QLOC:LOCS[ls('ov.loc')]?ls('ov.loc'):Object.keys(LOCS)[0],per:'30',view:'overzicht',dept:'all',q:'',afw:false,all:false};

function $(s,r){return (r||document).querySelector(s)}
function $all(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
var nf=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1});
function num(n){return n==null||isNaN(n)?'–':nf.format(Math.round(n*10)/10===0?0:n)}
function eur(n){if(n==null||isNaN(n))return '–';return new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:Math.abs(n)>=100?0:2,minimumFractionDigits:Math.abs(n)>=100?0:2}).format(n)}
function seur(n){return (n>0.5?'+':'')+eur(n)}
function n0(v){return typeof v==='number'&&isFinite(v)?v:0}
function r2(n){return Math.round(n*100)/100}
function dShort(iso){var d=new Date(iso);return isNaN(d)?'':DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function days(a,b){return (Date.parse(b)-Date.parse(a))/86400000}
function wk(w){return +String(w).slice(6)}

/* ---------- gegevens ---------- */
function items(){return (S.catalog[S.loc]&&S.catalog[S.loc].items)||{}}
function prod(id){var it=items(),p=it[id],n=0;while(p&&p.mergedInto&&it[p.mergedInto]&&n++<5){id=p.mergedInto;p=it[id]}return p&&typeof p==='object'?p:null}
function realId(id){var it=items(),p=it[id],n=0;while(p&&p.mergedInto&&it[p.mergedInto]&&n++<5){id=p.mergedInto;p=it[id]}return id}
function priceOf(c,id){if(c&&c.prices&&typeof c.prices[id]==='number')return c.prices[id];var p=prod(id);return p&&typeof p.price==='number'?p.price:null}
function volOf(p){
  if(!p)return null;if(typeof p.vol==='number'&&p.vol>0)return p.vol;
  var m=/(\d+(?:[.,]\d+)?)\s*(l|cl|ml)\b/i.exec(p.unit||'');if(!m)return null;
  var n=parseFloat(m[1].replace(',','.')),u=m[2].toLowerCase();return u==='l'?n:u==='cl'?n/100:n/1000;
}
function since(){var d=+S.per;return new Date(Date.now()-d*86400000).toISOString()}
function purch(){return K.purchases(S.logs,S.loc).map(function(x){x.pid=realId(x.pid);var p=prod(x.pid);x.dept=K.deptOf(p);return x})}
function openCount(dept){var id=K.countId(S.loc,dept,K.todayWeek()),c=S.counts[id];return c&&c.status!=='done'?{id:id,c:c}:null}

/* één afdeling: laatste telling, vorige telling, waarde in huis en het verbruik tussen de twee */
function deptInfo(dept){
  var dc=K.doneCounts(S.counts,S.loc,dept),last=dc[dc.length-1]||null,prev=dc[dc.length-2]||null,o={dept:dept,dc:dc,last:last,prev:prev,val:0,n:0,noPrice:[],use:null,neg:[],rows:{}};
  if(last){
    var q=last.c.qty||{};
    Object.keys(q).forEach(function(id){var a=q[id];if(typeof a!=='number'||!(a>0))return;var pr=priceOf(last.c,id);o.n++;if(pr==null){var p=prod(id);if(p)o.noPrice.push(p.name)}else o.val+=a*pr});
  }
  if(last&&prev){
    var b=prev.c.qty||{},e=last.c.qty||{},inn=K.effInn(last.c,S.counts),ids={},u=0;
    [b,e,inn].forEach(function(m){Object.keys(m).forEach(function(id){ids[id]=1})});
    Object.keys(ids).forEach(function(id){
      if(typeof e[id]!=='number')return;var p=prod(id);if(!p)return;
      var act=n0(b[id])+n0(inn[id])-e[id],pr=priceOf(last.c,id);
      o.rows[id]={begin:n0(b[id]),inn:n0(inn[id]),end:e[id],act:act,price:pr};
      if(pr!=null)u+=act*pr;
      if(act<-0.05)o.neg.push({id:id,p:p,act:act});
    });
    o.use=u;
  }
  return o;
}

/* kassa (alleen plekken met verkoop:true): rapporten, koppelingen en het verbruik per product */
function vkKey(){return S.loc+'-bar'}
function vkOn(){return (window.DV_PLEKKEN||[]).some(function(p){return p.key===vkKey()&&p.verkoop})}
function vkMap(){var c=S.vk[vkKey()];return (c&&c.map)||{}}
function vkReports(){var k=vkKey()+'_';return Object.keys(S.vk).filter(function(id){var d=S.vk[id];return id.indexOf(k)===0&&d&&d.from&&!d.gone}).map(function(id){return S.vk[id]})}
function vkParts(e){var o={};if(e&&e.parts)Object.keys(e.parts).forEach(function(id){if(typeof e.parts[id]==='number'&&e.parts[id]>0)o[id]=e.parts[id]});return o}
function vkLinked(e){return !!e&&(e.skip||e.wissel>0||Object.keys(vkParts(e)).length>0)}
/* verbruik per product volgens de kassa; factor = welk deel van het rapport meetelt */
function vkUse(d,fac,exp){
  var L=d.lines||{},M=vkMap(),open=0;
  Object.keys(L).forEach(function(k){
    var l=L[k],e=M[k];if(!l||!(l.qty>0))return;
    if(!vkLinked(e)){open++;return}if(e.skip)return;
    if(e.wissel>0){var pid=d.pick&&d.pick[k],p=prod(pid),v=volOf(p);if(p&&v){pid=realId(pid);exp[pid]=(exp[pid]||0)+fac*l.qty*e.wissel/100/v}return}
    var ps=vkParts(e);Object.keys(ps).forEach(function(id){var r=realId(id);exp[r]=(exp[r]||0)+fac*l.qty*ps[id]});
  });
  return open;
}
function overlap(d,a,b){var x=Math.max(Date.parse(d.from),Date.parse(a)),y=Math.min(Date.parse(d.to),Date.parse(b));return Math.max(0,(y-x)/86400000)}
/* verkocht in de periode: omzet (incl. btw) en stuks per product, naar rato van de overlap */
function vkPeriod(){
  var a=since(),b=new Date().toISOString(),o={omzet:0,n:0,exp:{},open:0};
  vkReports().forEach(function(d){var len=days(d.from,d.to);if(!(len>0))return;var f=overlap(d,a,b)/len;if(!(f>0))return;o.n++;o.omzet+=n0(d.total)*f;o.open+=vkUse(d,f,o.exp)});
  return o;
}
/* kassa tegenover echt in de laatste periode tussen twee tellingen (bar) */
function vkVsReal(bar){
  if(!bar.last||!bar.prev||!vkOn())return null;
  var a=bar.prev.at,b=bar.last.at,exp={},n=0;
  vkReports().forEach(function(d){var m=(Date.parse(d.from)+Date.parse(d.to))/2;if(m>Date.parse(a)&&m<=Date.parse(b)){n++;vkUse(d,1,exp)}});
  if(!n)return {none:true,a:a,b:b};
  var rows=[],tot=0;
  Object.keys(exp).forEach(function(id){var r=bar.rows[id],p=prod(id);if(!r||!p||r.price==null)return;var diff=r.act-exp[id],val=diff*r.price;tot+=val;rows.push({id:id,p:p,diff:diff,val:val})});
  rows.sort(function(x,y){return Math.abs(y.val)-Math.abs(x.val)});
  return {a:a,b:b,tot:tot,rows:rows};
}

/* ---------- afwijkingen ---------- */
function afwijkingen(info,P){
  var out=[],now=Date.now(),loc=S.loc;
  function add(lvl,dept,t,link,lab){out.push({lvl:lvl,dept:dept,t:t,link:link,lab:lab})}
  var tel=function(d){return '../voorraad/?p='+loc+'-'+d};
  DEPTS.forEach(function(D){
    var o=info[D[0]];
    if(!o.last){add('warn',D[0],'<span>Nog geen afgeronde telling.</span>',tel(D[0]),'Tellen');return}
    var ago=Math.floor((now-Date.parse(o.last.at))/86400000);
    var mnd=K.telFreq(D[0])==='maand';if(ago>(mnd?38:10))add('warn',D[0],'<span>De laatste telling is '+ago+' dagen geleden.</span> <span>'+(mnd?'De keuken telt eens per maand.':'De bar telt elke week.')+'</span>',tel(D[0]),'Tellen');
    if(o.neg.length){o.neg.sort(function(a,b){return a.act-b.act});
      add('bad',D[0],'<span>Meer geteld dan er kon zijn bij '+o.neg.length+' producten (week '+wk(o.last.week)+'):</span> '+o.neg.slice(0,4).map(function(x){return nm(x.p.name)+' ('+num(x.act)+')'}).join(', ')+(o.neg.length>4?' …':'.')+' <span>Vaak is een levering niet ingevuld of een telling verkeerd.</span>',tel(D[0]),'Bekijken')}
    /* geleverd zelf ingevuld, maar anders dan de facturen */
    [o.last,openCount(D[0])].forEach(function(x){if(!x)return;var f=K.factInn(x.c),m=x.c.inn||{},d=[];
      Object.keys(m).forEach(function(id){if(typeof m[id]==='number'&&typeof f[id]==='number'&&Math.abs(m[id]-f[id])>0.01){var p=prod(id);if(p)d.push(nm(p.name)+' ('+num(m[id])+' / '+num(f[id])+')')}});
      if(d.length)add('warn',D[0],'<span>Geleverd ingevuld wijkt af van de facturen (ingevuld / factuur), telling week '+wk(x.c.week)+':</span> '+d.slice(0,4).join(', ')+(d.length>4?' …':''),tel(D[0]),'Bekijken')});
    /* ingekocht vóór de laatste telling, maar niet meegeteld */
    var lastDay=String(o.last.at).slice(0,10),q=o.last.c.qty||{},nc={};
    P.forEach(function(x){if(x.dept!==D[0]||x.credit)return;var p=prod(x.pid);if(!p||p.count===false||p.active===false)return;
      var d=String(x.date).slice(0,10);if(d>lastDay||days(d,lastDay)>45)return;if(typeof q[x.pid]!=='number')nc[x.pid]=p.name});
    var nk=Object.keys(nc);
    if(nk.length)add('warn',D[0],'<span>Ingekocht maar niet geteld bij de laatste telling ('+nk.length+'):</span> '+nk.slice(0,5).map(function(id){return nm(nc[id])}).join(', ')+(nk.length>5?' …':''),tel(D[0]),'Bekijken');
    if(o.noPrice.length)add('warn',D[0],'<span>'+o.noPrice.length+' getelde producten hebben geen prijs; die tellen niet mee in de waarde.</span>',tel(D[0]),'Bekijken');
  });
  var vr=vkVsReal(info.bar);
  if(vr&&vr.none)add('warn','bar','<span>Geen kassarapport voor de periode tussen de laatste twee tellingen.</span>','../verkoop/?p='+vkKey()+'#rapporten','Uploaden');
  else if(vr&&Math.abs(vr.tot)>25)add(vr.tot>0?'bad':'warn','bar','<span>'+(vr.tot>0?'Er is voor '+esc(eur(vr.tot))+' meer uit de bar gegaan dan de kassa verkocht.':'Er is voor '+esc(eur(-vr.tot))+' minder uit de bar gegaan dan de kassa verkocht.')+'</span> <span>Grootste verschillen:</span> '
    +vr.rows.slice(0,3).map(function(r){return nm(r.p.name)+' ('+esc(seur(r.val))+')'}).join(', '),'../verkoop/?p='+vkKey(),'Bekijken');
  var wait=0;Object.keys(S.logs).forEach(function(doc){if(doc.split('_')[0]!==loc)return;var F=(S.logs[doc]&&S.logs[doc].f)||{};Object.keys(F).forEach(function(fid){var v=F[fid];if(v&&!v.gone&&v.st==='n')wait++})});
  if(wait)add('warn','','<span>'+(wait===1?'1 factuur wacht op beoordeling; die telt nog niet mee als ingekocht.':wait+' facturen wachten op beoordeling; die tellen nog niet mee als ingekocht.')+'</span>','../inkoop/','Beoordelen');
  return out.sort(function(a,b){return (a.lvl==='bad'?0:1)-(b.lvl==='bad'?0:1)});
}

/* ---------- weergave ---------- */
function loaded(){return S.ready.n&&S.ready.c&&S.ready.l&&S.ready.v}
function setHead(){
  $('#locseg').innerHTML=Object.keys(LOCS).map(function(l){return '<button type="button" data-loc="'+l+'" aria-pressed="'+(l===S.loc)+'">'+LOCS[l]+'</button>'}).join('');
  document.body.setAttribute('data-loc',S.loc);
  $all('.tabs a').forEach(function(a){if(a.getAttribute('href')==='#'+S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
function perSeg(){return '<div class="seg soft" role="group" aria-label="Periode">'+[['7','7 dagen'],['30','30 dagen'],['90','90 dagen'],['365','Jaar']].map(function(o){return '<button type="button" data-per="'+o[0]+'" aria-pressed="'+(S.per===o[0])+'">'+o[1]+'</button>'}).join('')+'</div>'}
function render(){
  var foc=document.activeElement,qid=foc&&foc.id==='ov-q',pos=qid?foc.selectionStart:0;
  setHead();
  view.innerHTML=!loaded()?'<div class="empty"><h3>Overzicht laden…</h3><p>Tellingen, facturen en kassarapporten worden opgehaald.</p></div>':S.view==='producten'?renderProducten():renderOverzicht();
  if(qid){var el=$('#ov-q');if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch(e){}}}
}
function renderOverzicht(){
  var info={},P=purch(),a=since(),inP=P.filter(function(x){return String(x.date).slice(0,10)>=a.slice(0,10)}),tot=0,huis=0;
  DEPTS.forEach(function(D){info[D[0]]=deptInfo(D[0]);huis+=info[D[0]].val});
  inP.forEach(function(x){tot+=(x.credit?-1:1)*n0(x.net)});
  var vk=vkOn()?vkPeriod():null,omzC=0,nC=0;
  DEPTS.forEach(function(D){info[D[0]].dc.forEach(function(x){if(typeof x.c.omzet==='number'&&String(x.at)>=a){omzC+=x.c.omzet;nC++}})});
  var h='<section class="stack"><div class="spread ov-head"><div><h2>'+LOCS[S.loc]+'</h2><p class="muted">In huis volgens de laatste telling; ingekocht en verkocht over de gekozen periode.</p></div>'+perSeg()+'</div>';
  h+='<div class="stats ov-stats"><div class="stat"><span class="l">In huis</span><span class="v num">'+esc(eur(huis))+'</span><span class="l">inkoopwaarde, bar en keuken</span></div>'
    +'<div class="stat"><span class="l">Ingekocht</span><span class="v num">'+esc(eur(tot))+'</span><span class="l">'+inP.length+' factuurregels, excl. btw</span></div>'
    +'<div class="stat"><span class="l">Verkocht</span><span class="v num">'+(vk&&vk.n?esc(eur(vk.omzet)):nC?esc(eur(omzC)):'–')+'</span><span class="l">'+(vk&&vk.n?'kassa bar, incl. btw':nC?'drankomzet bij '+nC+' tellingen':'nog geen kassagegevens')+'</span></div></div>';
  /* afwijkingen */
  var af=afwijkingen(info,P);
  h+='<h3 class="ov-h">Afwijkingen <span class="muted">'+af.length+'</span></h3>';
  h+=af.length?'<ul class="ov-list">'+af.map(function(x){var dl=x.dept?(x.dept==='bar'?'Bar':'Keuken'):'Inkoop';
      return '<li class="note '+(x.lvl==='bad'?'bad':'warn')+' ov-af"><div><b>'+dl+'</b> <span class="ov-t">'+x.t+'</span></div>'+(x.link?'<a class="btn" href="'+esc(x.link)+'">'+x.lab+'</a>':'')+'</li>'}).join('')+'</ul>'
    :'<div class="note good">Geen afwijkingen gevonden.</div>';
  /* per afdeling */
  h+='<h3 class="ov-h">Per afdeling</h3><div class="ov-depts">';
  DEPTS.forEach(function(D){
    var o=info[D[0]],since0=o.last?String(o.last.at):null,ink=0,inkN=0,oc=openCount(D[0]);
    P.forEach(function(x){if(x.dept===D[0]&&(!since0||String(x.date).slice(0,10)>since0.slice(0,10))){ink+=(x.credit?-1:1)*n0(x.net);inkN++}});
    h+='<div class="card stack ov-dept"><div class="spread"><h3>'+D[1]+'</h3><a class="btn" href="../voorraad/?p='+S.loc+'-'+D[0]+'">'+(oc?'Telling afmaken':'Tellen')+'</a></div>'
      +(o.last?'<p class="muted">Laatste telling: week '+wk(o.last.week)+', '+esc(dShort(o.last.at))+'</p>':'<p class="muted">Nog geen afgeronde telling.</p>')
      +'<dl class="ov-dl"><div><dt>In huis</dt><dd class="num">'+(o.last?esc(eur(o.val)):'–')+'<small>'+o.n+' producten</small></dd></div>'
      +'<div><dt>Verbruikt</dt><dd class="num">'+(o.use!=null?esc(eur(o.use)):'–')+'<small>'+(o.prev?'week '+wk(o.prev.week)+' → '+wk(o.last.week):'na twee tellingen')+'</small></dd></div>'
      +'<div><dt>Ingekocht sinds telling</dt><dd class="num">'+esc(eur(ink))+'<small>'+inkN+' factuurregels</small></dd></div></dl></div>';
  });
  h+='</div>';
  return h+'</section>';
}

/* --- Producten: alles per product, met in huis, ingekocht, verbruikt en verkocht --- */
function renderProducten(){
  var info={},P=purch(),a=since().slice(0,10),it=items(),vk=vkOn()?vkPeriod():null,rows=[];
  DEPTS.forEach(function(D){info[D[0]]=deptInfo(D[0])});
  var buy={};P.forEach(function(x){if(String(x.date).slice(0,10)<a)return;var b=buy[x.pid]||(buy[x.pid]={u:0,e:0});var s=x.credit?-1:1;b.u+=s*x.units;b.e+=s*n0(x.net)});
  Object.keys(it).forEach(function(id){
    var p=it[id];if(!p||typeof p!=='object'||p.mergedInto)return;var dept=K.deptOf(p);if(dept!=='bar'&&dept!=='keuken')return;
    var o=info[dept],q=o.last&&o.last.c.qty&&typeof o.last.c.qty[id]==='number'?o.last.c.qty[id]:null,pr=priceOf(o.last&&o.last.c,id),r=o.rows[id]||null,b=buy[id]||null,sold=vk&&dept==='bar'&&vk.exp[id]!=null?vk.exp[id]:null;
    if(p.active===false&&q==null&&!b)return;
    var flags=[];
    if(r&&r.act<-0.05)flags.push('meer geteld dan kon');
    if(b&&b.u>0&&o.last&&q==null&&p.count!==false)flags.push('niet geteld');
    if(q>0&&pr==null)flags.push('geen prijs');
    rows.push({id:id,p:p,dept:dept,q:q,val:q!=null&&pr!=null?q*pr:null,b:b,r:r,sold:sold,flags:flags});
  });
  var qs=K.slug(S.q);
  var list=rows.filter(function(x){return (S.dept==='all'||x.dept===S.dept)&&(!S.afw||x.flags.length)&&(!qs||K.slug(x.p.name+' '+(x.p.sup||'')+' '+(x.p.cat||'')).indexOf(qs)>=0)});
  list.sort(function(x,y){var c=CATS.indexOf(x.p.cat),d=CATS.indexOf(y.p.cat);return (x.dept<y.dept?-1:x.dept>y.dept?1:0)||((c<0?999:c)-(d<0?999:d))||String(x.p.name).localeCompare(String(y.p.name))});
  var h='<section class="stack"><div class="spread ov-head"><div><h2>Alle producten</h2><p class="muted">'+LOCS[S.loc]+' · <span>in huis bij de laatste telling, ingekocht en verkocht over de gekozen periode</span></p></div>'+perSeg()+'</div>'
    +'<div class="rowflex ov-filter"><div class="seg soft" role="group" aria-label="Afdeling">'+[['all','Alles'],['bar','Bar'],['keuken','Keuken']].map(function(o){return '<button type="button" data-dept="'+o[0]+'" aria-pressed="'+(S.dept===o[0])+'">'+o[1]+'</button>'}).join('')+'</div>'
    +'<label class="ov-chk"><input type="checkbox" id="ov-afw"'+(S.afw?' checked':'')+'> Alleen afwijkingen</label></div>'
    +'<input class="input" id="ov-q" type="search" placeholder="Zoek een product, leverancier of categorie" autocomplete="off" value="'+esc(S.q)+'">';
  if(!list.length)return h+'<p class="muted">Geen producten gevonden.</p></section>';
  var show=S.all?list:list.slice(0,150),cat=null;
  h+='<p class="muted">'+list.length+' producten</p><div class="card ptbl-wrap"><table class="ptbl ov-tbl"><thead><tr><th>Product</th><th class="r">In huis</th><th class="r">Ingekocht</th><th class="r">Verbruikt</th>'+(vk?'<th class="r">Kassa</th>':'')+'</tr></thead><tbody>'
    +show.map(function(x){
      var g=(S.dept==='all'?(x.dept==='bar'?'Bar':'Keuken')+' · ':'')+(x.p.cat||'Overig'),head='';
      if(g!==cat){cat=g;head='<tr class="ov-cat"><th colspan="'+(vk?5:4)+'">'+esc(g)+'</th></tr>'}
      return head+'<tr><td>'+nm(x.p.name)+'<small><span translate="no">'+esc(x.p.unit||'')+'</span>'+(x.flags.length?' · '+x.flags.map(function(f){return '<span class="pill warn">'+f+'</span>'}).join(' '):'')+'</small></td>'
        +'<td class="r num">'+(x.q==null?'–':num(x.q))+(x.val!=null?'<small>'+esc(eur(x.val))+'</small>':'')+'</td>'
        +'<td class="r num">'+(x.b?num(x.b.u)+'<small>'+esc(eur(x.b.e))+'</small>':'–')+'</td>'
        +'<td class="r num'+(x.r&&x.r.act<-0.05?' bad':'')+'">'+(x.r?num(x.r.act):'–')+'</td>'
        +(vk?'<td class="r num">'+(x.sold!=null?num(x.sold):'–')+'</td>':'')+'</tr>'}).join('')
    +'</tbody></table></div>';
  if(list.length>150)h+='<button type="button" class="btn ghost" data-all="1">'+(S.all?'Minder tonen':'Alle '+list.length+' producten tonen')+'</button>';
  h+='<div class="card ov-uitleg"><h3>Zo lees je dit</h3><ul><li><b>In huis</b>: het aantal bij de laatste afgeronde telling van die afdeling, met de inkoopwaarde.</li>'
    +'<li><b>Ingekocht</b>: tel-eenheden uit goedgekeurde facturen in de gekozen periode, excl. btw. Dezelfde naam en eenheid tellen als één product.</li>'
    +'<li><b>Verbruikt</b>: vorige telling + geleverd − laatste telling.</li>'
    +(vk?'<li><b>Kassa</b>: wat er volgens de verkochte kassaknoppen uit de bar ging, in de gekozen periode.</li>':'')+'</ul></div>';
  return h+'</section>';
}

/* ---------- gebeurtenissen ---------- */
document.addEventListener('click',function(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.hasAttribute('data-loc')){S.loc=el.getAttribute('data-loc');ls('ov.loc',S.loc);S.all=false;render();return}
  if(!ev.target.closest('#view'))return;
  if(el.hasAttribute('data-per')){S.per=el.getAttribute('data-per');render();return}
  if(el.hasAttribute('data-dept')){S.dept=el.getAttribute('data-dept');S.all=false;render();return}
  if(el.hasAttribute('data-all')){S.all=!S.all;render()}
});
view.addEventListener('input',function(ev){if(ev.target.id==='ov-q'){S.q=ev.target.value;S.all=false;render()}});
view.addEventListener('change',function(ev){if(ev.target.id==='ov-afw'){S.afw=ev.target.checked;render()}});
function fromHash(){S.view=location.hash.slice(1)==='producten'?'producten':'overzicht'}
window.addEventListener('hashchange',function(){fromHash();render();window.scrollTo(0,0)});
fromHash();render();

if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  function coll(name,key,fn){db.collection(name).limit(1000).onSnapshot(function(qs){var o={};qs.docs.forEach(function(d){if(!fn||fn(d.id))o[d.id]=d.data()});S[key]=o;S.ready[key==='catalog'?'n':key==='counts'?'c':key==='logs'?'l':'v']=true;render()})}
  coll('catalog','catalog');coll('counts','counts');coll('inkooplog','logs');coll('verkoop','vk');
});
})();
