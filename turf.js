/* Turven (ALTSTADT bar, december 2026): snel aanslaan wat er verkocht wordt, bijvoorbeeld bij een event.
   turf/?p=<plek>  (data-module="turf")
   - Turven: grote tegels per product. Kies eventueel eerst een aantal (2–6, of ? om zelf een getal in te vullen; daarna weer 1).
     Tik de producten van een bestelling aan (het cijfer op de tegel is wat er in de
     bestelling zit) en tik op Bevestig bestelling: dan gaat het naar het totaal en zijn de cijfers weg, zodat niemand
     twijfelt of er al geturfd is (Jan Willem, 17 december 2026). De laatste bestellingen van dit apparaat staan eronder
     en kunnen ongedaan worden gemaakt.
   - Producten klaarzetten en wijzigen: alleen management, ook in de database (logcheck).
   - Events: je start een event met een naam en turft daarop. Er kunnen meer events tegelijk open zijn; elk apparaat
     kiest zelf op welk event het turft (Jan Willem, 17 december 2026). Management sluit een event af (of opent het weer).
   - Overzicht: per event hoeveel er van elk product is aangeslagen (alle apparaten samen), met bedrag als er een prijs
     is, per barmedewerker en per uur.
   - Producten: management zet de producten klaar (naam, pictogram, kleur, prijs), verbergt of verwijdert ze.
   Gegevens (zie backend.js en supabase/turf.sql):
     turf/<plek>_kaart                 {page, p:{<id>:{naam,prijs,ic,kl,volg,uit,gone}}}
     turf/<plek>_ev-<event>            {page, naam, start, by, dicht:{at,by}, gone}     event = 'e' + letters/cijfers
     turf/<plek>_<event>_<apparaat>    {page, ev, dev, t:{<id>:{p,n,t,by,o,gone}}}   o = de bestelling
     (de eerste avond werd er per dag geturfd: turf/<plek>_<JJJJ-MM-DD>_<apparaat>; die staan in het overzicht als
      afgesloten event "Turven <dag>")
   Elk apparaat schrijft alleen zijn eigen document. Zo kunnen meer barmedewerkers tegelijk turven zonder elkaar te
   overschrijven. Het apparaat bewaart zijn aanslagen ook zelf (localStorage) en stuurt steeds het hele document,
   zodat een aanslag zonder internet niet verloren gaat: hij gaat mee zodra er weer verbinding is. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null;
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES){view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.turf});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Deze afdeling turft hier niet.</p></div>';return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt;

var ICONEN=['🍺','🍻','🍷','🥂','🍾','🍸','🍹','🥃','🍶','🧉','🥤','🧃','💧','☕','🍵','🥛','🍋','🍊','🥨','🍟','🌭','🍕','🥪','🧀','🍿','🍫','🍦','🎟️','⭐','🎁'];
var AANTAL=[2,3,4,5,6];   /* snelkeuze voor het aantal; ? = zelf een aantal invullen (Jan Willem, 17 december 2026) */
var KLEUR={geel:'#F6E7B0',oranje:'#F8D2B4',rood:'#F2C4C4',paars:'#DCCFEA',blauw:'#C8DCEF',groen:'#CFE5CF',grijs:'#E3DFDA'};
var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var S={db:null,docs:{},ready:false,tab:'turf',order:{},mult:1,ask:false,ev:null,q:{},first:true,evForm:false,edit:null,sure:null,flash:null,err:false,busy:false,dirty:false,pend:false};
var toastT,flashT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);if(v===null)localStorage.removeItem('dv.'+k);else localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function toDate(s){var a=String(s).split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function hm(iso){var d=new Date(iso);return isNaN(d)?'':p2(d.getHours())+':'+p2(d.getMinutes())}
function eur(x){return '€ '+(Math.round(x*100)/100).toFixed(2).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'.')}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function naam(){return (SES.naam||ls('naam')||'').trim()}
function newId(c){return c+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function toast(msg){var t=$('#toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},3000)}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---------- dit apparaat ---------- */
var DEV=ls('turfdev');
if(!/^[a-z0-9]{6,12}$/.test(DEV||'')){DEV=Math.random().toString(36).slice(2,10).replace(/[^a-z0-9]/g,'')||('d'+Date.now().toString(36));ls('turfdev',DEV)}
var CURK='turf.ev.'+KEY;   /* op welk event dit apparaat turft */
var mine={ev:null,t:{}};
function lsKey(ev){return 'turf.'+KEY+'.'+ev+'.'+DEV}
function readT(ev){try{return JSON.parse(ls(lsKey(ev))||'{}')||{}}catch(e){return {}}}
function loadMine(){
  var ev=ls(CURK)||null;if(mine.ev===ev)return;
  mine={ev:ev,t:ev?readT(ev):{}};
}
function keepMine(){if(mine.ev)ls(lsKey(mine.ev),JSON.stringify(mine.t))}
/* wat de server van dit apparaat heeft maar het apparaat zelf niet (bijvoorbeeld na het wissen van de browser) */
function adopt(){
  if(!mine.ev)return;
  var d=S.docs[KEY+'_'+mine.ev+'_'+DEV],t=(d&&d.t)||{},add=false;
  Object.keys(t).forEach(function(id){
    var x=t[id];if(!x||typeof x!=='object')return;
    if(!mine.t[id]){mine.t[id]=x;add=true}
    else if(x.gone&&!mine.t[id].gone){mine.t[id].gone=x.gone;add=true}
  });
  if(add)keepMine();
}
/* versturen: per event het hele document van dit apparaat, één tegelijk; mislukt = over 5 seconden opnieuw */
function flush(){
  if(!S.db||S.busy)return;
  var ev=Object.keys(S.q)[0];if(!ev)return;
  delete S.q[ev];S.busy=true;
  S.db.doc('turf/'+KEY+'_'+ev+'_'+DEV).set({page:'turf',ev:ev,dev:DEV,t:readT(ev)}).then(function(){
    S.busy=false;if(S.err&&!Object.keys(S.q).length){S.err=false;status()}
    flush();
  },function(){
    S.busy=false;S.q[ev]=1;if(!S.err){S.err=true;status()}
    setTimeout(flush,5000);
  });
}
var flushT;
function later(){if(mine.ev)S.q[mine.ev]=1;clearTimeout(flushT);flushT=setTimeout(flush,250)}
/* na het laden: alles wat dit apparaat heeft en de server nog niet, alsnog versturen */
function catchUp(){
  try{Object.keys(localStorage).forEach(function(k){
    var pre='dv.turf.'+KEY+'.',suf='.'+DEV;
    if(k.indexOf(pre)!==0||k.slice(-suf.length)!==suf)return;
    var ev=k.slice(pre.length,-suf.length);if(!/^e[a-z0-9]+$/.test(ev))return;
    var t=readT(ev),srv=((S.docs[KEY+'_'+ev+'_'+DEV]||{}).t)||{};
    if(Object.keys(t).some(function(id){return !srv[id]||(!!t[id].gone!==!!srv[id].gone)}))S.q[ev]=1;
  })}catch(e){}
  flush();
}

/* ---------- gegevens ---------- */
function kaart(){return ((S.docs[KEY+'_kaart']||{}).p)||{}}
function prods(all){
  var p=kaart();
  return Object.keys(p).filter(function(id){var x=p[id];return x&&typeof x==='object'&&x.naam&&!x.gone&&(all||!x.uit)})
    .map(function(id){var x=p[id];return {id:id,naam:x.naam,prijs:+x.prijs>0?+x.prijs:0,ic:x.ic||'',kl:KLEUR[x.kl]?x.kl:'grijs',volg:+x.volg||0,uit:!!x.uit}})
    .sort(function(a,b){return a.volg-b.volg||(a.naam<b.naam?-1:1)});
}
/* alle aanslagen van een event, alle apparaten samen (dit apparaat uit het eigen geheugen, dat is het nieuwst) */
var TAPDOC=/^(\d{4}-\d{2}-\d{2}|e[a-z0-9]+)_([a-z0-9]+)$/;
function taps(ev){
  var out=[];
  function add(t,dev){Object.keys(t||{}).forEach(function(id){var x=t[id];if(x&&typeof x==='object'&&!x.gone&&x.p&&+x.n>0)out.push({id:id,dev:dev,p:x.p,n:+x.n,t:x.t||'',by:x.by||'',o:x.o||id})})}
  Object.keys(S.docs).forEach(function(id){
    if(id.indexOf(KEY+'_')!==0)return;
    var m=TAPDOC.exec(id.slice(KEY.length+1));
    if(!m||m[1]!==ev)return;
    if(m[2]===DEV&&mine.ev===ev)return;
    add(S.docs[id].t,m[2]);
  });
  if(mine.ev===ev)add(mine.t,DEV);
  return out.sort(function(a,b){return a.t<b.t?1:-1});
}
/* de events: open eerst, daarna de nieuwste */
function events(){
  var out=[],dagen={};
  Object.keys(S.docs).forEach(function(id){
    if(id.indexOf(KEY+'_')!==0)return;
    var rest=id.slice(KEY.length+1),x=S.docs[id],m;
    if((m=/^ev-(e[a-z0-9]+)$/.exec(rest))&&x&&x.naam&&!x.gone)out.push({id:m[1],naam:x.naam,start:x.start||'',by:x.by||'',dicht:x.dicht&&x.dicht.at?x.dicht:null});
    else if((m=TAPDOC.exec(rest))&&/^\d/.test(m[1]))dagen[m[1]]=1;
  });
  Object.keys(dagen).forEach(function(d){out.push({id:d,naam:'Turven '+dayLabel(d),start:d+'T12:00:00',by:'',dicht:{at:d},oud:true})});
  return out.sort(function(a,b){return (!!a.dicht-!!b.dicht)||(a.start<b.start?1:-1)});
}
function evById(id){return events().filter(function(e){return e.id===id})[0]||null}
function cur(){var e=mine.ev?evById(mine.ev):null;return e&&!e.dicht?e:null}
function when(iso){var d=new Date(iso);if(isNaN(d))return '';var t=ymd(d);return dayLabel(t)+' '+hm(iso)}
function counts(list){var c={};list.forEach(function(x){c[x.p]=(c[x.p]||0)+x.n});return c}

/* ---------- turven ---------- */
function tabsHtml(){
  var t=[['turf','Turven'],['tot','Overzicht']];if(MGMT)t.push(['kaart','Producten']);
  return '<div class="seg soft tu-tabs" role="group">'+t.map(function(x){return '<button type="button" data-tab="'+x[0]+'" aria-pressed="'+(S.tab===x[0])+'">'+x[1]+'</button>'}).join('')+'</div>';
}
function pickHtml(){
  var open=events().filter(function(e){return !e.dicht});
  var h='<div class="card tu-pick"><h3>Op welk event turf je?</h3>'+
    (open.length?'<div class="tu-evs">'+open.map(function(e){return '<button type="button" class="tu-ev" data-kies="'+esc(e.id)+'"><b translate="no">'+esc(e.naam)+'</b><small>'+esc('Gestart '+when(e.start)+(e.by?' door '+e.by:''))+'</small></button>'}).join('')+'</div>'
      :'<p class="muted">Er is nog geen event open. Start hieronder een nieuw event.</p>')+'</div>';
  h+='<form class="card tu-evform" id="tu-evform" autocomplete="off"><h3>Nieuw event</h3><div class="tu-evrow"><input class="input" id="tu-evnaam" maxlength="40" placeholder="Naam van het event, bijvoorbeeld: Kerstborrel theater"><button type="submit" class="btn primary">Start event</button></div></form>';
  return h;
}
function turfHtml(){
  var E=cur();if(!E)return pickHtml();
  var ps=prods(false);
  var head='<div class="tu-evbar"><span class="tu-evname"><small>Event</small><b translate="no">'+esc(E.naam)+'</b></span><button type="button" class="btn small" data-wissel="1">Ander event</button></div>';
  if(!ps.length)return head+'<div class="card empty"><h3>Er staan nog geen producten klaar</h3><p>'+(MGMT?'Zet eerst de producten klaar die je gaat verkopen.':'De manager zet de producten klaar.')+'</p>'+
    (MGMT?'<button type="button" class="btn primary" data-tab="kaart">Producten toevoegen</button>':'')+'</div>';
  var all=prods(true),byId={};all.forEach(function(p){byId[p.id]=p});
  /* de cijfers op de tegels zijn alleen de bestelling die nog bevestigd moet worden; daarna zijn ze weg */
  var eigen=S.mult>1&&AANTAL.indexOf(S.mult)<0;
  var h=head+'<div class="tu-mult" role="group" aria-label="Aantal"><span class="tu-mlabel">Aantal</span>'+AANTAL.map(function(n){return '<button type="button" data-mult="'+n+'" aria-pressed="'+(S.mult===n)+'">'+n+'</button>'}).join('')+
    (S.ask?'<form id="tu-askf" class="tu-ask"><input class="input" id="tu-ask" inputmode="numeric" pattern="[0-9]*" maxlength="3" placeholder="?" aria-label="Aantal"><button type="submit" class="btn primary">OK</button></form>'
      :'<button type="button" data-ask="1" aria-pressed="'+eigen+'">'+(eigen?S.mult:'?')+'</button>')+'</div>';
  if(S.mult>1)h+='<p class="tu-mhint">Het volgende product telt '+S.mult+' keer.</p>';
  var o=S.order;h+='<div class="tu-grid">'+ps.map(function(p){
    return '<button type="button" class="tu-tile'+(o[p.id]?' in':'')+(S.flash===p.id?' flash':'')+'" data-p="'+esc(p.id)+'" style="--kl:'+KLEUR[p.kl]+'">'+
      (o[p.id]?'<span class="tu-badge">'+o[p.id]+'</span>':'')+
      '<span class="tu-ic" aria-hidden="true">'+esc(p.ic||p.naam.charAt(0))+'</span><span class="tu-naam" translate="no">'+esc(p.naam)+'</span>'+
      (p.prijs?'<span class="tu-prijs">'+eur(p.prijs)+'</span>':'')+'</button>';
  }).join('')+'</div>';
  var ids=Object.keys(o).filter(function(id){return o[id]>0&&byId[id]}),stuks=0,bedrag=0;
  ids.forEach(function(id){stuks+=o[id];bedrag+=o[id]*byId[id].prijs});
  h+=ids.length?'<div class="card tu-order"><ul class="tu-ol">'+ids.map(function(id){var p=byId[id];
      return '<li><span class="tu-on"><b>'+o[id]+'×</b> '+esc(p.ic)+' '+nm(p.naam)+'</span>'+(p.prijs?'<span class="tu-op">'+eur(o[id]*p.prijs)+'</span>':'')+
        '<span class="tu-opm"><button type="button" data-min="'+esc(id)+'" aria-label="Eén minder">−</button><button type="button" data-plus="'+esc(id)+'" aria-label="Eén meer">+</button></span></li>'}).join('')+'</ul>'+
      '<div class="tu-obtn"><button type="button" class="btn ghost" data-wis="1">Wissen</button><button type="button" class="btn primary tu-ok" data-ok="1"><span>Bevestig bestelling</span><small>'+esc(stuks+(stuks===1?' stuk':' stuks')+(bedrag?' · '+eur(bedrag):''))+'</small></button></div></div>'
    :'<p class="muted tu-tip">Tik op de producten van de bestelling en tik daarna op Bevestig bestelling.</p>';
  /* de laatste bevestigde bestellingen van dit apparaat, per bestelling */
  var grp={},order=[];
  taps(mine.ev).filter(function(x){return x.dev===DEV}).forEach(function(x){if(!grp[x.o]){grp[x.o]={t:x.t,r:[]};order.push(x.o)}grp[x.o].r.push(x)});
  var last=order.slice(0,5);
  h+='<div class="card tu-last"><div class="tu-lhd"><h3>Laatste bestellingen op dit apparaat</h3><span id="tu-status" class="pill'+(S.err?' warn':'')+'">'+(S.err?'Nog niet opgeslagen, probeert opnieuw':'Opgeslagen')+'</span></div>'+
    (last.length?'<ul class="tu-ll">'+last.map(function(k){var g=grp[k];return '<li><span><span class="muted">'+hm(g.t)+'</span> '+g.r.map(function(x){var p=byId[x.p];return '<b>'+x.n+'×</b> '+(p?nm(p.naam):'Onbekend product')}).join(', ')+'</span><button type="button" class="btn small ghost" data-undo="'+esc(k)+'">Ongedaan maken</button></li>'}).join('')+'</ul>'
      :'<p class="muted tu-none">Nog geen bestellingen op dit event.</p>')+'</div>';
  return h;
}
function status(){var s=$('#tu-status');if(!s)return;s.className='pill'+(S.err?' warn':'');s.textContent=S.err?'Nog niet opgeslagen, probeert opnieuw':'Opgeslagen'}
function tap(pid){
  var p=prods(false).filter(function(x){return x.id===pid})[0];if(!p)return;
  S.order[pid]=(S.order[pid]||0)+S.mult;S.mult=1;S.ask=false;S.flash=pid;
  if(navigator.vibrate)try{navigator.vibrate(10)}catch(e){}
  renderAll(true);
  clearTimeout(flashT);flashT=setTimeout(function(){S.flash=null;var t=$('.tu-tile.flash');if(t)t.classList.remove('flash')},300);
}
function confirmOrder(){
  loadMine();if(!cur()){toast('Dit event is afgesloten. Kies een ander event.');S.order={};renderAll(true);return}
  var byId={},o=S.order,oid=newId('o'),t=new Date().toISOString(),stuks=0;prods(true).forEach(function(p){byId[p.id]=p});
  Object.keys(o).forEach(function(id){if(o[id]>0&&byId[id]){mine.t[newId('a')]={p:id,n:o[id],t:t,by:naam(),o:oid};stuks+=o[id]}});
  if(!stuks)return;
  keepMine();later();S.order={};
  if(navigator.vibrate)try{navigator.vibrate([20,40,20])}catch(e){}
  toast('Bestelling bevestigd: '+stuks+(stuks===1?' stuk':' stuks'));
  renderAll(true);
}

/* ---------- overzicht ---------- */
function totHtml(){
  var evs=events();
  if(!evs.length)return '<div class="card empty"><h3>Nog geen events</h3><p>Start een event op het tabblad Turven.</p></div>';
  if(!S.ev||!evById(S.ev))S.ev=(cur()||evs[0]).id;
  var E=evById(S.ev),list=taps(S.ev),c=counts(list),all=prods(true),byId={},kaartAll=kaart();
  all.forEach(function(p){byId[p.id]=p});
  var h='<div class="tu-days">'+evs.slice(0,20).map(function(e){return '<button type="button" class="btn small'+(e.id===S.ev?' primary':'')+'" data-ev="'+esc(e.id)+'"><span translate="no">'+esc(e.naam)+'</span>'+(e.dicht?'':' ●')+'</button>'}).join('')+'</div>';
  h+='<div class="card tu-evhd"><div><h3 translate="no">'+esc(E.naam)+'</h3><p class="muted">'+esc((E.oud?'Geturfd op '+dayLabel(E.id):'Gestart '+when(E.start)+(E.by?' door '+E.by:''))+(E.dicht&&!E.oud?' · afgesloten '+when(E.dicht.at)+(E.dicht.by?' door '+E.dicht.by:''):''))+'</p></div>'+
    '<span class="pill'+(E.dicht?'':' good')+'">'+(E.dicht?'Afgesloten':'Open')+'</span>'+
    (MGMT&&!E.oud?'<button type="button" class="btn small'+(E.dicht?'':' danger')+'" data-dicht="'+esc(E.id)+'">'+(E.dicht?'Weer openen':S.sure==='dicht'+E.id?'Zeker? Tik nog eens':'Event afsluiten')+'</button>':'')+'</div>';
  if(!list.length)return h+'<div class="card empty"><h3>Nog niets aangeslagen</h3><p>Voor dit event is er nog niets geturfd.</p></div>';
  /* producten in de volgorde van de kaart, daarna wat er niet meer op staat */
  var ids=all.map(function(p){return p.id}).filter(function(id){return c[id]});
  Object.keys(c).forEach(function(id){if(ids.indexOf(id)<0)ids.push(id)});
  var tot=0,stuks=0,prijsloos=false;
  var rows=ids.map(function(id){
    var p=byId[id]||(kaartAll[id]&&kaartAll[id].naam?{naam:kaartAll[id].naam,ic:kaartAll[id].ic||'',prijs:+kaartAll[id].prijs||0}:{naam:'Onbekend product',ic:'',prijs:0});
    var b=p.prijs*c[id];tot+=b;stuks+=c[id];if(!p.prijs)prijsloos=true;
    return '<tr><td><span class="tu-tic" aria-hidden="true">'+esc(p.ic)+'</span> '+nm(p.naam)+'</td><td class="num">'+c[id]+'</td><td class="num">'+(p.prijs?eur(p.prijs):'–')+'</td><td class="num">'+(p.prijs?eur(b):'–')+'</td></tr>';
  }).join('');
  h+='<div class="tu-stats"><div class="card"><span class="muted">Aangeslagen</span><b>'+stuks+'</b></div>'+(tot?'<div class="card"><span class="muted">Bedrag</span><b>'+eur(tot)+'</b>'+(prijsloos?'<small class="muted">Producten zonder prijs tellen hier niet mee.</small>':'')+'</div>':'')+'</div>';
  h+='<div class="card"><h3>Per product</h3><div class="tu-tw"><table class="tu-t"><thead><tr><th>Product</th><th class="num">Aantal</th><th class="num">Prijs</th><th class="num">Bedrag</th></tr></thead><tbody>'+rows+
    '</tbody><tfoot><tr><td>Totaal</td><td class="num">'+stuks+'</td><td></td><td class="num">'+(tot?eur(tot):'–')+'</td></tr></tfoot></table></div></div>';
  /* per uur */
  var uur={};list.forEach(function(x){var d=new Date(x.t);if(isNaN(d))return;var k=d.getHours();uur[k]=(uur[k]||0)+x.n});
  var uk=Object.keys(uur).map(Number).sort(function(a,b){return ((a+18)%24)-((b+18)%24)}),mx=Math.max.apply(null,uk.map(function(k){return uur[k]}).concat([1]));
  h+='<div class="tu-two"><div class="card"><h3>Per uur</h3><ul class="tu-bars">'+uk.map(function(k){return '<li><span class="tu-bl">'+p2(k)+':00</span><span class="tu-bar"><i style="width:'+Math.max(4,Math.round(uur[k]/mx*100))+'%"></i></span><b>'+uur[k]+'</b></li>'}).join('')+'</ul></div>';
  var wie={};list.forEach(function(x){var k=x.by||'';wie[k]=(wie[k]||0)+x.n});
  var wk=Object.keys(wie).sort(function(a,b){return wie[b]-wie[a]});
  if(wk.length>1||wk[0])h+='<div class="card"><h3>Per barmedewerker</h3><ul class="tu-ll">'+wk.map(function(k){return '<li><span>'+(k?nm(k):'<span class="muted">Zonder naam</span>')+'</span><b>'+wie[k]+'</b></li>'}).join('')+'</ul></div>';
  return h+'</div>';
}

function startEv(){
  var n=($('#tu-evnaam').value||'').trim();
  if(!n){toast('Geef het event een naam.');$('#tu-evnaam').focus();return}
  if(!S.db){toast(FOUT);return}
  var id=newId('e'),b=$('#tu-evform button');if(b)b.disabled=true;
  S.db.doc('turf/'+KEY+'_ev-'+id).set({page:'turf',naam:n,start:new Date().toISOString(),by:naam()}).then(function(){
    ls(CURK,id);S.order={};S.mult=1;loadMine();S.ev=id;toast('Event gestart: '+n);renderAll(true);window.scrollTo(0,0);
  },function(){if(b)b.disabled=false;toast(FOUT)});
}

/* ---------- producten (management) ---------- */
function kaartHtml(){
  var ps=prods(true),e=S.edit,h='';
  if(e){
    h+='<form class="card tu-form" id="tu-form" autocomplete="off"><h3>'+(e.id?'Product aanpassen':'Nieuw product')+'</h3>'+
      '<div class="tu-frow"><div class="field"><label for="tu-naam">Naam</label><input class="input" id="tu-naam" maxlength="30" value="'+esc(e.naam||'')+'" placeholder="Bijvoorbeeld: Bier 25 cl"></div>'+
      '<div class="field tu-pf"><label for="tu-prijs">Prijs <small>(mag leeg)</small></label><input class="input" id="tu-prijs" inputmode="decimal" value="'+(e.prijs?String(e.prijs).replace('.',','):'')+'" placeholder="0,00"></div></div>'+
      '<div class="field"><label>Pictogram</label><div class="tu-icons">'+ICONEN.map(function(i){return '<button type="button" data-ic="'+i+'" aria-pressed="'+(e.ic===i)+'">'+i+'</button>'}).join('')+'</div></div>'+
      '<div class="field"><label>Kleur</label><div class="tu-kleuren">'+Object.keys(KLEUR).map(function(k){return '<button type="button" data-kl="'+k+'" aria-pressed="'+(e.kl===k)+'" style="background:'+KLEUR[k]+'" aria-label="'+k+'"></button>'}).join('')+'</div></div>'+
      '<div class="tu-fbtn"><button type="submit" class="btn primary">Opslaan</button><button type="button" class="btn ghost" data-cancel="1">Annuleren</button></div></form>';
  }else h+='<button type="button" class="btn primary tu-new" data-new="1">+ Product toevoegen</button>';
  if(!ps.length)return h+(e?'':'<div class="card empty"><h3>Nog geen producten</h3><p>Voeg de producten toe die je gaat verkopen. Ze komen als grote tegels op het turfscherm, in deze volgorde.</p></div>');
  /* volgorde: hetzelfde raster als het turfscherm; sleep een tegel naar een andere plek (Jan Willem, 17 december 2026) */
  var zicht=ps.filter(function(p){return !p.uit});
  if(!e&&zicht.length>1)h+='<div class="card tu-sortc"><h3>Volgorde op het turfscherm</h3><p class="muted tu-hint">Houd een tegel vast en sleep hem naar een andere plek. De nieuwe volgorde wordt meteen opgeslagen.</p>'+
    '<div class="tu-grid tu-sort">'+zicht.map(function(p){return '<div class="tu-tile tu-stile" data-sid="'+esc(p.id)+'" style="--kl:'+KLEUR[p.kl]+'"><span class="tu-ic" aria-hidden="true">'+esc(p.ic||p.naam.charAt(0))+'</span><span class="tu-naam" translate="no">'+esc(p.naam)+'</span><span class="tu-grip" aria-hidden="true">⠿</span></div>'}).join('')+'</div></div>';
  h+='<ul class="card tu-plist">'+ps.map(function(p,i){
    return '<li class="'+(p.uit?'uit':'')+'"><span class="tu-pic" style="background:'+KLEUR[p.kl]+'" aria-hidden="true">'+esc(p.ic||p.naam.charAt(0))+'</span>'+
      '<span class="tu-pn">'+nm(p.naam)+'<small>'+(p.prijs?eur(p.prijs):'geen prijs')+(p.uit?' · verborgen':'')+'</small></span>'+
      '<span class="tu-pa"><button type="button" class="btn small" data-up="'+esc(p.id)+'"'+(i?'':' disabled')+' aria-label="Omhoog">↑</button><button type="button" class="btn small" data-down="'+esc(p.id)+'"'+(i<ps.length-1?'':' disabled')+' aria-label="Omlaag">↓</button>'+
      '<button type="button" class="btn small" data-edit="'+esc(p.id)+'">Aanpassen</button><button type="button" class="btn small" data-uit="'+esc(p.id)+'">'+(p.uit?'Tonen':'Verbergen')+'</button>'+
      '<button type="button" class="btn small danger" data-del="'+esc(p.id)+'">'+(S.sure==='del'+p.id?'Zeker? Tik nog eens':'Verwijderen')+'</button></span></li>';
  }).join('')+'</ul><p class="muted tu-hint">Verbergen haalt een product van het turfscherm; wat er al is aangeslagen blijft in het overzicht staan.</p>';
  return h;
}
function putKaart(patch){
  var path='turf/'+KEY+'_kaart';
  return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update({p:patch}):S.db.doc(path).set({page:'turf',p:patch})});
}
function saveProd(){
  var e=S.edit,naamV=($('#tu-naam').value||'').trim(),pr=($('#tu-prijs').value||'').trim().replace(/\s|€/g,'').replace(',','.');
  if(!naamV){toast('Vul een naam in.');$('#tu-naam').focus();return}
  var prijs=pr===''?0:Math.round(parseFloat(pr)*100)/100;
  if(pr!==''&&!(prijs>=0&&prijs<10000)){toast('De prijs klopt niet.');$('#tu-prijs').focus();return}
  var id=e.id||newId('p'),ps=prods(true),old=kaart()[id]||{};
  var x={naam:naamV,prijs:prijs,ic:e.ic||'',kl:e.kl||'grijs',volg:e.id?(+old.volg||0):(ps.length?Math.max.apply(null,ps.map(function(p){return p.volg}))+1:1),uit:!!old.uit};
  var patch={};patch[id]=x;
  putKaart(patch).then(function(){S.edit=null;toast('Opgeslagen.');renderAll(true)},function(){toast(FOUT)});
}
function move(id,dir){
  var ps=prods(true),i=ps.map(function(p){return p.id}).indexOf(id),j=i+dir;if(i<0||j<0||j>=ps.length)return;
  var a=ps[i];ps[i]=ps[j];ps[j]=a;var patch={};ps.forEach(function(p,k){patch[p.id]={volg:k+1}});
  putKaart(patch).then(function(){renderAll(true)},function(){toast(FOUT)});
}

/* ---------- tekenen ---------- */
function renderAll(force){
  if(S.drag){S.pend=true;return}
  if(!force&&view.contains(document.activeElement)&&/INPUT|TEXTAREA/.test(document.activeElement.tagName)){S.pend=true;return}
  S.pend=false;loadMine();
  if(!S.ready){view.innerHTML='<div class="empty"><h3>Turven laden…</h3></div>';return}
  var y=window.scrollY;
  view.innerHTML='<div class="tu">'+tabsHtml()+(S.tab==='tot'?totHtml():S.tab==='kaart'&&MGMT?kaartHtml():turfHtml())+'</div>';
  if(force)window.scrollTo(0,y);
}

view.addEventListener('click',function(ev){
  var el=ev.target.closest('button');if(!el||!view.contains(el))return;var a;
  if((a=el.getAttribute('data-p'))){tap(a);return}
  if((a=el.getAttribute('data-mult'))){S.mult=S.mult===+a?1:+a;S.ask=false;renderAll(true);return}
  if(el.hasAttribute('data-ask')){if(S.mult>1&&AANTAL.indexOf(S.mult)<0){S.mult=1;renderAll(true);return}S.ask=true;renderAll(true);var f=$('#tu-ask');if(f)f.focus();return}
  if((a=el.getAttribute('data-plus'))){S.order[a]=(S.order[a]||0)+1;renderAll(true);return}
  if((a=el.getAttribute('data-min'))){S.order[a]=Math.max(0,(S.order[a]||0)-1);if(!S.order[a])delete S.order[a];renderAll(true);return}
  if(el.hasAttribute('data-wis')){S.order={};S.mult=1;renderAll(true);return}
  if(el.hasAttribute('data-ok')){confirmOrder();return}
  if((a=el.getAttribute('data-tab'))){S.tab=a;S.edit=null;S.sure=null;renderAll(true);window.scrollTo(0,0);return}
  if((a=el.getAttribute('data-undo'))){var g=new Date().toISOString(),hit=false;Object.keys(mine.t).forEach(function(id){var x=mine.t[id];if((x.o||id)===a&&!x.gone){x.gone=g;hit=true}});if(hit){keepMine();later();toast('Bestelling ongedaan gemaakt.');renderAll(true)}return}
  if((a=el.getAttribute('data-ev'))){S.ev=a;S.sure=null;renderAll(true);return}
  if((a=el.getAttribute('data-kies'))){ls(CURK,a);S.order={};S.mult=1;loadMine();adopt();renderAll(true);window.scrollTo(0,0);return}
  if(el.hasAttribute('data-wissel')){if(Object.keys(S.order).length&&S.sure!=='wissel'){S.sure='wissel';toast('Er staat nog een bestelling open. Tik nog eens om die te wissen en van event te wisselen.');return}
    S.sure=null;S.order={};S.mult=1;ls(CURK,null);loadMine();renderAll(true);window.scrollTo(0,0);return}
  if(!MGMT)return;
  if((a=el.getAttribute('data-dicht'))){var E=evById(a);if(!E||E.oud)return;
    if(!E.dicht&&S.sure!=='dicht'+a){S.sure='dicht'+a;renderAll(true);return}
    S.sure=null;S.db.doc('turf/'+KEY+'_ev-'+a).update({dicht:E.dicht?null:{at:new Date().toISOString(),by:naam()||SES.label}}).then(function(){toast(E.dicht?'Het event is weer open.':'Het event is afgesloten.');renderAll(true)},function(){toast(FOUT)});return}
  if(el.hasAttribute('data-new')){S.edit={ic:'',kl:'geel'};renderAll(true);var f=$('#tu-naam');if(f)f.focus();return}
  if(el.hasAttribute('data-cancel')){S.edit=null;renderAll(true);return}
  if((a=el.getAttribute('data-ic'))){S.edit.ic=S.edit.ic===a?'':a;[].forEach.call(view.querySelectorAll('[data-ic]'),function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-ic')===S.edit.ic))});return}
  if((a=el.getAttribute('data-kl'))){S.edit.kl=a;[].forEach.call(view.querySelectorAll('[data-kl]'),function(b){b.setAttribute('aria-pressed',String(b===el))});return}
  if((a=el.getAttribute('data-edit'))){var p=prods(true).filter(function(x){return x.id===a})[0];if(p){S.edit={id:p.id,naam:p.naam,prijs:p.prijs,ic:p.ic,kl:p.kl};renderAll(true);window.scrollTo(0,0)}return}
  if((a=el.getAttribute('data-up'))){move(a,-1);return}
  if((a=el.getAttribute('data-down'))){move(a,1);return}
  if((a=el.getAttribute('data-uit'))){var q=kaart()[a],pt={};if(q){pt[a]={uit:!q.uit};putKaart(pt).then(function(){renderAll(true)},function(){toast(FOUT)})}return}
  if((a=el.getAttribute('data-del'))){
    if(S.sure!=='del'+a){S.sure='del'+a;renderAll(true);return}
    S.sure=null;var pd={};pd[a]={gone:new Date().toISOString()};putKaart(pd).then(function(){toast('Verwijderd.');renderAll(true)},function(){toast(FOUT)});
  }
});
view.addEventListener('submit',function(ev){ev.preventDefault();
  if(ev.target.id==='tu-askf'){var v=parseInt(($('#tu-ask').value||'').replace(/\D/g,''),10);S.ask=false;S.mult=v>0&&v<1000?v:1;renderAll(true);return}
  if(ev.target.id==='tu-evform'){startEv();return}
  if(ev.target.id==='tu-form'){var e=S.edit;e.naam=$('#tu-naam').value;saveProd()}});
/* slepen in het volgorde-raster (muis, vinger en pen) */
view.addEventListener('pointerdown',function(ev){
  var t=ev.target.closest('.tu-sort .tu-stile');if(!t||!MGMT||(ev.button&&ev.button!==0))return;
  ev.preventDefault();S.drag={el:t,x:ev.clientX,y:ev.clientY,moved:false,start:[].map.call(t.parentNode.children,function(c){return c.getAttribute('data-sid')}).join()};
});
document.addEventListener('pointermove',function(ev){
  var d=S.drag;if(!d)return;
  if(!d.moved){if(Math.abs(ev.clientX-d.x)+Math.abs(ev.clientY-d.y)<6)return;d.moved=true;d.el.classList.add('drag');document.body.classList.add('tu-dragging')}
  ev.preventDefault();
  var under=document.elementFromPoint(ev.clientX,ev.clientY),t=under&&under.closest('.tu-sort .tu-stile');
  if(!t||t===d.el)return;
  var kids=[].slice.call(t.parentNode.children),a=kids.indexOf(d.el),b=kids.indexOf(t);
  t.parentNode.insertBefore(d.el,a<b?t.nextSibling:t);
},{passive:false});
function endDrag(){
  var d=S.drag;if(!d)return;S.drag=null;
  d.el.classList.remove('drag');document.body.classList.remove('tu-dragging');
  var ids=[].map.call(d.el.parentNode.children,function(c){return c.getAttribute('data-sid')});
  if(!d.moved||ids.join()===d.start){if(S.pend)renderAll(false);return}
  var rest=prods(true).filter(function(p){return ids.indexOf(p.id)<0}).map(function(p){return p.id}),patch={};
  ids.concat(rest).forEach(function(id,k){patch[id]={volg:k+1}});
  putKaart(patch).then(function(){toast('Volgorde opgeslagen.');renderAll(true)},function(){toast(FOUT);renderAll(true)});
}
document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
view.addEventListener('focusout',function(){setTimeout(function(){if(S.pend)renderAll(false)},0)});
window.addEventListener('online',function(){if(Object.keys(S.q).length)flush()});

loadMine();renderAll(true);
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('turf').limit(2000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready=true;loadMine();adopt();
    if(S.first){S.first=false;catchUp()}
    renderAll(false);
  });
});
})();
