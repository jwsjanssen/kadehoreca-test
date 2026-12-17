/* Dervingslogboek per keuken: wat er weggegooid, kapot, gestolen of verkeerd geboekt is, per week bijgehouden.
   Eén pagina: derving/?p=<plek> (Jan Willem, december 2026: voor de keuken van FLOATS en van ALTSTADT).
   Per regel: datum en tijdstip, naam medewerker, artikel, aantal en eenheid, oorzaak en actie of opmerking.
   Gegevens (zie backend.js):
     derving/<plek>_<JJJJ>-W<ww>   {page,e:{<id>:{at,day,by,x,pid,n,u,cat,note,v,edit,gone,goneBy,goneAt}}}
       week = de ISO-week van de datum van de derving; x = artikel (vrije tekst), pid = product uit de productlijst
       (catalog/<locatie>) als de naam daarmee overeenkomt; v = geschatte waarde op het moment van opslaan
       (inkoopprijs excl. btw × aantal, alleen als de eenheid past); pm = zelf ingevulde prijs per eenheid als de
       productlijst geen bruikbare prijs heeft (dan v = aantal × pm). Zo'n prijs gaat niet naar de productlijst.
   Verwijderen is doorhalen (gone): de regel blijft in de database staan. */
(function(){
'use strict';

var PLEKKEN=window.DV_PLEKKEN||[];
var KEY=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var P=PLEKKEN.filter(function(p){return p.key===KEY&&p.derving})[0];
var DAGEN=['zo','ma','di','wo','do','vr','za'],DAG=['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'],
    MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var CATS=[{k:'tht',l:'THT of bedorven',s:'THT/bedorven'},{k:'buffet',l:'Te lang op buffet',s:'Buffet'},{k:'breuk',l:'Breuk en schade',s:'Breuk en schade'},{k:'diefstal',l:'Diefstal',s:'Diefstal'},{k:'admin',l:'Administratieve fout',s:'Administratief'}];
var CAT={};CATS.forEach(function(c){CAT[c.k]=c});
var UNITS=['stuk','kg','gram','liter','portie','fles','pak','doos'];
var WEKEN=12;   /* het overzicht toont zoveel weken */

var S={dirty:false,db:null,dl:null,view:'week',week:null,logs:{},logsLoaded:false,items:{},catLoaded:false};
var chain={},toastT;

/* ---------- hulpjes ---------- */
function $(s,r){return (r||document).querySelector(s)}
function $all(s,r){return [].slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function toast(msg){var t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function openModal(html){var m=$('#modal');m.innerHTML='<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">'+html+'</div>';m.hidden=false;var f=$('.sheet',m);if(f)f.focus()}
function closeModal(){var m=$('#modal');m.hidden=true;m.innerHTML='';S.dirty=false}
/* Sluiten terwijl er iets is ingevuld dat nog niet is opgeslagen (buiten het kader getikt, Escape of Annuleren):
   eerst vragen, zodat niemand per ongeluk alles kwijt is (Jan Willem, 9 december 2026). */
function tryClose(){
  if(!S.dirty||!$('#d-save')){closeModal();return}
  var w=$('#d-warn');
  if(!w){$('#d-btns').insertAdjacentHTML('beforebegin','<div class="note warn" id="d-warn" role="alert"><p style="margin:0 0 10px"><b>Nog niet opgeslagen.</b> Als je nu sluit, ben je kwijt wat je hebt ingevuld.</p>'
    +'<div class="rowflex"><button type="button" class="btn primary" id="d-keep">Verder invullen</button><button type="button" class="btn danger" id="d-drop">Niet opslaan en sluiten</button></div></div>');w=$('#d-warn')}
  var sh=$('#modal .sheet');if(sh)sh.scrollTop=sh.scrollHeight;$('#d-keep').focus();
}
function modalOpen(){return !$('#modal').hidden}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function hm(d){return p2(d.getHours())+':'+p2(d.getMinutes())}
function today(){return ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function addDays(s,n){var d=toDate(s);d.setDate(d.getDate()+n);return ymd(d)}
function wday(s){var d=toDate(s).getDay();return d===0?7:d}
function isoWeek(s){var d=toDate(s);d.setDate(d.getDate()+4-wday(s));var y=d.getFullYear(),w=Math.ceil(((d-new Date(y,0,1,12))/864e5+1)/7);return y+'-W'+p2(w)}
/* maandag van een ISO-week */
function weekMon(w){var m=/^(\d{4})-W(\d{2})$/.exec(w);var j4=ymd(new Date(+m[1],0,4,12));return addDays(addDays(j4,1-wday(j4)),(+m[2]-1)*7)}
function addWeeks(w,n){return isoWeek(addDays(weekMon(w),n*7))}
function weekNr(w){return +w.slice(6)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function longDay(s){var d=toDate(s),w=DAG[d.getDay()];return w.charAt(0).toUpperCase()+w.slice(1)+' '+d.getDate()+' '+MND[d.getMonth()]}
function weekRange(w){var a=weekMon(w),b=addDays(a,6),da=toDate(a),db=toDate(b);
  return da.getMonth()===db.getMonth()?da.getDate()+'–'+db.getDate()+' '+MND[db.getMonth()]+' '+db.getFullYear():da.getDate()+' '+MND[da.getMonth()]+' – '+db.getDate()+' '+MND[db.getMonth()]+' '+db.getFullYear()}
function uid(p){return p+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function parseQty(v){v=String(v==null?'':v).trim().replace(',','.').replace(/\s/g,'');if(!/^\d{1,5}(\.\d{1,3})?$/.test(v))return null;var n=parseFloat(v);return isFinite(n)&&n>0?n:null}
function parseEur(v){v=String(v==null?'':v).trim().replace(/€|\s/g,'').replace(',','.');if(!/^\d{1,4}(\.\d{1,2})?$/.test(v))return null;var n=parseFloat(v);return isFinite(n)&&n>0?n:null}
function nl(n){return String(Math.round(n*1000)/1000).replace('.',',')}
function eur(x){return '€ '+(Math.round((x||0)*100)/100).toFixed(2).replace('.',',')}
function atOf(day,time){var a=day.split('-'),t=/^(\d{1,2}):(\d{2})$/.exec(time||'');return new Date(+a[0],+a[1]-1,+a[2],t?+t[1]:12,t?+t[2]:0).toISOString()}
function norm(s){return String(s||'').toLowerCase().replace(/\s+/g,' ').trim()}
function qtyText(e){return nl(e.n)+' '+e.u}

/* ---------- productlijst: keukenproducten van deze locatie ---------- */
function products(){
  var it=S.items,a=[];
  Object.keys(it).forEach(function(id){var p=it[id];if(p&&p.name&&p.dept==='keuken'&&p.active!==false&&!p.mergedInto)a.push({id:id,name:p.name,unit:p.unit||'stuk',price:typeof p.price==='number'?p.price:null})});
  return a.sort(function(x,y){return x.name.localeCompare(y.name,'nl')});
}
function productByName(x){var k=norm(x);return products().filter(function(p){return norm(p.name)===k})[0]||null}
function ukey(u){return String(u||'').toLowerCase().replace(/\s+/g,'').replace(/^stuks$/,'stuk').replace(/^gr(am)?$/,'g').replace(/^(l|liter)$/,'l')}
/* geschatte waarde: alleen als de eenheid gelijk is aan die van het product (of gram tegen kg) */
function value(p,n,u){
  if(!p||p.price===null)return null;
  var a=ukey(u),b=ukey(p.unit);
  if(a===b)return Math.round(n*p.price*100)/100;
  if(a==='g'&&b==='kg')return Math.round(n/1000*p.price*100)/100;
  if(a==='kg'&&b==='g')return Math.round(n*1000*p.price*100)/100;
  return null;
}

/* ---------- gegevens ---------- */
function entries(){
  var a=[];
  Object.keys(S.logs).forEach(function(doc){var es=(S.logs[doc]&&S.logs[doc].e)||{};Object.keys(es).forEach(function(id){var e=es[id];
    if(e&&e.day&&e.at&&!e.gone&&typeof e.n==='number')a.push({id:id,doc:doc,week:doc.slice(KEY.length+1),at:e.at,day:e.day,by:e.by||'',x:e.x||'',pid:e.pid||'',n:e.n,u:e.u||'',cat:e.cat||'',note:e.note||'',v:typeof e.v==='number'?e.v:null,pm:typeof e.pm==='number'?e.pm:null,edit:e.edit||null})})});
  return a.sort(function(x,y){return x.at<y.at?1:-1});
}
function find(id){return entries().filter(function(e){return e.id===id})[0]}
function weekEntries(w){return entries().filter(function(e){return e.week===w})}
function write(path,patch){
  function go(){return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)})}
  function attempt(){return go().then(null,function(e){
    if(e&&e.code==='unavailable')return new Promise(function(res){setTimeout(res,1500)}).then(go);
    throw e;
  })}
  var p=(chain[path]||Promise.resolve()).then(attempt,attempt);
  chain[path]=p.then(null,function(){});
  return p;
}
function saveEntry(doc,id,fields){var e={};e[id]=fields;return write('derving/'+doc,{page:KEY,e:e})}
/* eerder genoteerde artikelen die niet in de productlijst staan */
function suggestions(){
  var seen={},a=[];
  products().forEach(function(p){seen[norm(p.name)]=1});
  entries().forEach(function(e){var k=norm(e.x);if(k&&!seen[k]){seen[k]=1;a.push(e.x)}});
  return a.slice(0,60);
}
function sum(es){
  var o={n:es.length,v:0,nv:0,cat:{}};
  CATS.forEach(function(c){o.cat[c.k]={n:0,v:0,p:0}});
  es.forEach(function(e){var c=o.cat[e.cat]||(o.cat[e.cat]={n:0,v:0,p:0});c.n++;if(e.v!==null){c.v+=e.v;c.p++;o.v+=e.v}else o.nv++});
  return o;
}

/* ---------- weergave ---------- */
function render(){
  $all('.tabs a').forEach(function(a){if(a.getAttribute('href')==='#'+S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  if(!S.logsLoaded||!S.catLoaded){$('#view').innerHTML='<div class="empty"><h3>Derving laden…</h3><p>Het dervingslogboek en de productlijst worden opgehaald.</p></div>';return}
  if(S.view==='overzicht')renderOverview();else renderWeek();
}
/* een bedrag, of een streepje als er geen enkele regel met prijs is */
function money(x){return x.p?eur(x.v):'geen prijs'}
function catPill(k){var c=CAT[k];return '<span class="pill'+(k==='diefstal'?' bad':k==='tht'||k==='buffet'?' warn':'')+'">'+esc(c?c.s:k)+'</span>'}
function entryRow(e){
  return '<li><button type="button" class="hrow" data-eid="'+esc(e.id)+'"><span class="htime num">'+hm(new Date(e.at))+'</span>'
    +'<span class="hmain"><b translate="no">'+esc(e.x)+'</b><span class="hsub">'+esc(qtyText(e))+(e.v!==null?' · '+esc(eur(e.v))+(e.pm!==null?' (eigen prijs)':''):'')+(e.by?' · <span translate="no">'+esc(e.by)+'</span>':'')+'</span>'
    +(e.note?'<span class="hsub" translate="no">'+esc(e.note)+'</span>':'')+'</span>'+catPill(e.cat)+'</button></li>';
}
function renderWeek(){
  var w=S.week,cur=w===isoWeek(today()),es=weekEntries(w),s=sum(es);
  var h='<section class="stack">'
    +'<div class="daybar"><button class="iconbtn" id="wprev" aria-label="Vorige week">‹</button>'
    +'<div class="dy"><b>'+(cur?'Deze week · ':'')+'Week '+weekNr(w)+'</b><span class="muted">'+esc(weekRange(w))+' · '+esc(P.loc+' '+P.area.toLowerCase())+'</span></div>'
    +'<button class="iconbtn" id="wnext" aria-label="Volgende week"'+(cur?' disabled':'')+'>›</button></div>';
  if(!cur)h+='<div class="note warn spread"><span>Je bekijkt een eerdere week.</span><button class="btn" id="towk">Naar deze week</button></div>';
  h+='<button type="button" class="btn primary dv-add" data-new>+ Derving noteren</button>';
  h+='<div class="stats"><div class="stat"><span class="v num">'+s.n+'</span><span class="l">'+(s.n===1?'regel':'regels')+'</span></div>'
    +'<div class="stat"><span class="v num">'+esc(eur(s.v))+'</span><span class="l">geschatte waarde'+(s.nv?' ('+s.nv+' zonder prijs)':'')+'</span></div>'
    +'<div class="stat"><span class="v num"'+(s.cat.diefstal.n?' style="color:var(--bad)"':'')+'>'+s.cat.diefstal.n+'</span><span class="l">diefstal</span></div></div>';
  if(es.length){
    h+='<div class="card stack"><h3>Per oorzaak</h3><ul class="dvcats">'+CATS.map(function(c){var x=s.cat[c.k];
      return '<li><span>'+esc(c.l)+'</span><span class="num muted">'+x.n+' × </span><b class="num">'+(x.n?esc(money(x)):'–')+'</b></li>'}).join('')+'</ul></div>';
  }
  h+='<div class="stack"><h3>Genoteerd in week '+weekNr(w)+'</h3>';
  if(!es.length)h+='<div class="card"><p class="muted">'+(cur?'Nog niets genoteerd deze week.':'Niets genoteerd in deze week.')+'</p></div>';
  else{
    var days=[];es.forEach(function(e){if(days.indexOf(e.day)<0)days.push(e.day)});
    days.forEach(function(d){h+='<div class="dvday">'+esc(longDay(d))+'</div><ul class="rows">'+es.filter(function(e){return e.day===d}).map(entryRow).join('')+'</ul>'});
  }
  h+='</div>';
  h+='<div class="rowflex"><button class="btn" id="csv"'+(es.length?'':' disabled')+'>Download week '+weekNr(w)+' (CSV)</button><span class="muted" style="font-size:13px">Alle regels van deze week, te openen in Excel.</span></div></section>';
  $('#view').innerHTML=h;
}
function renderOverview(){
  var last=isoWeek(today()),ws=[];for(var i=0;i<WEKEN;i++)ws.push(addWeeks(last,-i));
  var tot=sum(entries().filter(function(e){return ws.indexOf(e.week)>=0}));
  var h='<section class="stack"><div><h2>Overzicht</h2><span class="muted">'+esc(P.loc+' '+P.area.toLowerCase())+' · de laatste '+WEKEN+' weken</span></div>';
  h+='<div class="stats"><div class="stat"><span class="v num">'+tot.n+'</span><span class="l">regels</span></div>'
    +'<div class="stat"><span class="v num">'+esc(eur(tot.v))+'</span><span class="l">geschatte waarde</span></div>'
    +'<div class="stat"><span class="v num">'+esc(eur(tot.n?tot.v/WEKEN:0))+'</span><span class="l">gemiddeld per week</span></div></div>';
  h+='<div class="gridwrap" tabindex="0" role="region" aria-label="Derving per week"><table class="mgrid dvgrid"><thead><tr><th class="dev">Week</th>'
    +CATS.map(function(c){return '<th>'+esc(c.s)+'</th>'}).join('')+'<th>Totaal</th></tr></thead><tbody>';
  ws.forEach(function(w){
    var s=sum(weekEntries(w));
    h+='<tr><th class="dev" scope="row"><button type="button" class="linkbtn" data-week="'+w+'">Week '+weekNr(w)+'</button><div class="muted" style="font-weight:500;font-size:11.5px">'+esc(weekRange(w))+'</div></th>'
      +CATS.map(function(c){var x=s.cat[c.k];return '<td'+(c.k==='diefstal'&&x.n?' class="bad"':'')+'>'+(x.n?x.n+'<div class="muted">'+esc(money(x))+'</div>':'<span class="muted">–</span>')+'</td>'}).join('')
      +'<td><b>'+s.n+'</b>'+(s.n?'<div class="muted">'+esc(s.n>s.nv?eur(s.v):'geen prijs')+'</div>':'')+'</td></tr>';
  });
  h+='</tbody></table></div>';
  h+='<p class="muted" style="font-size:13px">De waarde is een schatting: aantal × inkoopprijs (excl. btw) uit de productlijst, of × de prijs die bij het noteren zelf is ingevuld. Tik op een week om de regels te zien.</p></section>';
  $('#view').innerHTML=h;
}

/* --- formulier --- */
function field(id,label,inner,small){return '<div class="field"><label for="'+id+'">'+label+'</label>'+inner+(small?'<small id="'+id+'-s">'+small+'</small>':'')+'</div>'}
function unitOptions(sel,extra){
  var us=UNITS.slice();if(extra&&us.indexOf(extra)<0)us.unshift(extra);if(sel&&us.indexOf(sel)<0)us.unshift(sel);
  return us.map(function(u){return '<option value="'+esc(u)+'"'+(u===(sel||'stuk')?' selected':'')+'>'+esc(u)+'</option>'}).join('');
}
function openEntry(id){
  var e=id?find(id):null;if(id&&!e)return;
  var now=new Date(),day=e?e.day:(S.week===isoWeek(today())?today():addDays(weekMon(S.week),6)),p=e&&e.pid&&S.items[e.pid]?productByName(S.items[e.pid].name):null;
  var h='<h2>'+(e?'Derving aanpassen':'Derving noteren')+'</h2>';
  h+='<div class="grid2 dvpair">'+field('d-day','Datum','<input class="input" id="d-day" type="date" max="'+today()+'" value="'+esc(day)+'">')
    +field('d-time','Tijdstip','<input class="input" id="d-time" type="time" value="'+esc(e?hm(new Date(e.at)):hm(now))+'">')+'</div>';
  h+='<div class="field"><label for="d-naam">Naam medewerker</label><input class="input" id="d-naam" autocomplete="name" maxlength="60" value="'+esc(e?e.by:(ls('naam')||'').trim())+'"></div>';
  h+=field('d-x','Artikel','<input class="input" id="d-x" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="Typ om te zoeken, bv. kip" value="'+esc(e?e.x:'')+'" aria-controls="d-hits"><div class="dvhits" id="d-hits" role="listbox" aria-label="Producten" hidden></div>','Kies uit de productlijst als het kan, dan rekent de site de waarde uit.');
  h+='<div class="grid2 dvpair">'+field('d-n','Aantal','<input class="input" id="d-n" inputmode="decimal" autocomplete="off" placeholder="bv. 2,5" value="'+(e?esc(nl(e.n)):'')+'">')
    +field('d-u','Eenheid','<select class="input" id="d-u">'+unitOptions(e?e.u:'stuk',p&&p.unit)+'</select>')+'</div>';
  h+='<div class="field"><span class="flabel" id="d-cat-l">Oorzaak</span><div class="dvseg" role="group" aria-labelledby="d-cat-l" id="d-cat">'
    +CATS.map(function(c){return '<button type="button" data-cat="'+c.k+'" aria-pressed="'+(e&&e.cat===c.k?'true':'false')+'">'+esc(c.l)+'</button>'}).join('')+'</div></div>';
  h+=field('d-note','Actie of opmerking','<input class="input" id="d-note" autocomplete="off" maxlength="300" placeholder="bv. weggegooid, leverancier gebeld" value="'+esc(e?e.note:'')+'">');
  h+='<div class="field" id="d-pwrap" hidden><label for="d-pm" id="d-pl">Prijs per stuk (excl. btw)</label><input class="input" id="d-pm" inputmode="decimal" autocomplete="off" placeholder="bv. 1,25" value="'+(e&&e.pm!==null?esc(String(e.pm.toFixed(2)).replace('.',',')):'')+'"><small id="d-pm-s"></small></div>';
  h+='<p class="note" id="d-val" hidden></p>';
  if(e&&e.edit)h+='<p class="muted" style="font-size:13px;margin:0">Aangepast door <span translate="no">'+esc(e.edit.by||'')+'</span>.</p>';
  h+='<p class="gate-msg" id="d-msg" role="alert" style="min-height:0"></p>';
  h+='<div class="spread" id="d-btns">'+(e?'<button class="btn danger" id="d-del">Verwijderen</button>':'<span></span>')+'<span class="rowflex"><button class="btn ghost" data-close>Annuleren</button><button class="btn primary" id="d-save">Opslaan</button></span></div>';
  openModal(h);
  $('#modal .sheet').setAttribute('data-eid',id||'');
  syncForm(false);
  setTimeout(function(){if(!e){var f=$('#d-x');if(f)f.focus()}},50);
}
/* artikel gekozen uit de productlijst: eenheid van het product voorstellen en de waarde tonen */
/* Zoeklijst onder het artikelveld. Een <datalist> werkt op telefoons slecht (iPhone toont hem nauwelijks),
   daarom een eigen lijst: producten uit de productlijst en eerder genoteerde artikelen die passen bij wat je typt. */
function hits(q){
  q=norm(q);if(q.length<2)return [];
  var words=q.split(' '),seen={},a=[];
  function ok(name){var n=norm(name);return words.every(function(w){return n.indexOf(w)>=0})}
  function rank(name){var n=norm(name);return n.indexOf(q)===0?0:(' '+n).indexOf(' '+words[0])>=0?1:2}
  products().forEach(function(p){var k=norm(p.name)+'|'+p.unit;if(!seen[k]&&ok(p.name)){seen[k]=1;a.push({name:p.name,sub:'per '+p.unit+(p.price!==null?' · '+eur(p.price):' · zonder prijs'),r:rank(p.name)})}});
  suggestions().forEach(function(x){if(ok(x))a.push({name:x,sub:'eerder genoteerd',r:rank(x)+3})});
  return a.sort(function(x,y){return x.r-y.r||x.name.localeCompare(y.name,'nl')}).slice(0,8);
}
function showHits(){
  var x=$('#d-x'),box=$('#d-hits');if(!x||!box)return;
  var a=hits(x.value),exact=productByName(x.value);
  if(!a.length||(exact&&a.length===1&&norm(a[0].name)===norm(x.value))){box.hidden=true;box.innerHTML='';return}
  box.innerHTML=a.map(function(h){return '<button type="button" role="option" class="dvhit" data-hit="'+esc(h.name)+'"><b translate="no">'+esc(h.name)+'</b><small>'+esc(h.sub)+'</small></button>'}).join('');
  box.hidden=false;
}
function syncForm(pickUnit){
  var x=$('#d-x');if(!x)return;
  var p=productByName(x.value),u=$('#d-u'),hint=$('#d-x-s'),val=$('#d-val');
  if(p&&pickUnit){
    if(![].some.call(u.options,function(o){return o.value===p.unit}))u.insertAdjacentHTML('afterbegin','<option value="'+esc(p.unit)+'">'+esc(p.unit)+'</option>');
    u.value=p.unit;
  }
  if(hint)hint.textContent=p?'Uit de productlijst: per '+p.unit+(p.price!==null?', '+eur(p.price)+' excl. btw':', zonder prijs')+'.':'Kies uit de productlijst als het kan, dan rekent de site de waarde uit.';
  var n=parseQty($('#d-n').value),v=p&&n?value(p,n,u.value):null;
  /* geen prijs uit de productlijst (onbekend artikel, product zonder prijs of andere eenheid): zelf een prijs invullen */
  var auto=p&&value(p,1,u.value)!==null,pw=$('#d-pwrap');
  pw.hidden=auto;
  if(!auto){
    $('#d-pl').textContent='Prijs per '+u.value+' (excl. btw)';
    $('#d-pm-s').textContent=(!p?'Dit artikel staat niet in de productlijst.':p.price===null?'Dit product heeft nog geen prijs in de productlijst.':'De eenheid past niet bij de productlijst ('+p.unit+').')+' Vul de prijs in als je hem weet, dan telt de waarde mee.';
  }
  var pm=auto?null:parseEur($('#d-pm').value);
  if(auto)val.hidden=!n,val.textContent=n?'Geschatte waarde: '+eur(v)+' (inkoopprijs excl. btw).':'';
  else{val.hidden=!(n&&pm);if(n&&pm)val.textContent='Waarde: '+eur(Math.round(n*pm*100)/100)+' (zelf ingevulde prijs).'}
}
function doSave(){
  var sheet=$('#modal .sheet'),id=sheet.getAttribute('data-eid'),old=id?find(id):null,msg=$('#d-msg');
  msg.textContent='';
  var nf=$('#d-naam'),naam=nf.value.trim();
  var x=$('#d-x').value.trim().replace(/\s+/g,' '),n=parseQty($('#d-n').value),u=$('#d-u').value,
      catB=$('#d-cat [aria-pressed="true"]'),day=$('#d-day').value,time=$('#d-time').value;
  if(!naam){msg.textContent='Vul je naam in.';nf.focus();return}
  if(!x){msg.textContent='Vul het artikel in.';$('#d-x').focus();return}
  if(n===null){msg.textContent='Vul bij aantal een getal in, bijvoorbeeld 2 of 0,5.';$('#d-n').focus();return}
  if(!catB){msg.textContent='Kies de oorzaak.';$('#d-cat button').focus();return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>today()){msg.textContent='Kies een datum, vandaag of eerder.';$('#d-day').focus();return}
  if(!/^\d{1,2}:\d{2}$/.test(time)){msg.textContent='Vul het tijdstip in.';$('#d-time').focus();return}
  var p0=productByName(x),auto=value(p0,n,u),pm=null,pmRaw=$('#d-pm').value.trim();
  if(auto===null&&pmRaw){pm=parseEur(pmRaw);if(pm===null){msg.textContent='Vul bij prijs een bedrag in, bijvoorbeeld 1,25. Of laat het leeg.';$('#d-pm').focus();return}}
  ls('naam',naam);
  var p=p0,at=atOf(day,time);
  if(Date.parse(at)>Date.now()+60000){msg.textContent='Dat tijdstip is nog niet geweest.';$('#d-time').focus();return}
  var e={at:at,day:day,by:old?old.by:naam,x:x,pid:p?p.id:null,n:n,u:u,cat:catB.getAttribute('data-cat'),note:$('#d-note').value.trim(),v:auto!==null?auto:pm!==null?Math.round(n*pm*100)/100:null,pm:auto===null?pm:null};
  if(old)e.edit={by:naam,at:new Date().toISOString()};
  var doc=KEY+'_'+isoWeek(day),b=$('#d-save');b.disabled=true;b.textContent='Opslaan…';
  var job;
  if(old&&old.doc!==doc){
    /* andere week gekozen: de regel verhuist naar het document van die week */
    job=saveEntry(doc,uid('d'),e).then(function(){return saveEntry(old.doc,old.id,{gone:true,goneBy:naam,goneAt:new Date().toISOString(),moved:doc})});
  }else job=saveEntry(doc,old?old.id:uid('d'),e);
  job.then(function(){
    closeModal();if(!old){S.week=isoWeek(day)}render();
    toast(old?'Aangepast.':'Derving genoteerd'+(e.v!==null?' ('+eur(e.v)+').':'.'));
  },function(){b.disabled=false;b.textContent='Opslaan';msg.textContent='Opslaan lukt niet. Controleer je internetverbinding.'});
}
function askDelete(){
  $('#d-btns').outerHTML='<div class="note bad" id="d-btns"><p style="margin-bottom:10px"><b>Deze regel verwijderen?</b> Hij verdwijnt uit het dervingslogboek.</p><div class="rowflex"><button class="btn" data-close>Nee, laat staan</button><button class="btn danger" id="d-del2">Ja, verwijderen</button></div></div>';
}
function doDelete(){
  var e=find($('#modal .sheet').getAttribute('data-eid')),b=$('#d-del2'),naam=($('#d-naam').value||ls('naam')||'').trim();if(!e)return;
  if(!naam){$('#d-msg').textContent='Vul je naam in.';return}
  b.disabled=true;
  saveEntry(e.doc,e.id,{gone:true,goneBy:naam,goneAt:new Date().toISOString()}).then(function(){closeModal();render();toast('Regel verwijderd.')},function(){b.disabled=false;toast('Verwijderen lukt niet. Controleer je internetverbinding.')});
}
function buildCsv(w){
  var L=[['Week','Datum','Tijdstip','Locatie','Plek','Naam medewerker','Artikel','Aantal','Eenheid','Oorzaak','Actie of opmerking','Geschatte waarde (excl. btw)','In productlijst','Prijs zelf ingevuld (per eenheid)']];
  function q(v){v=String(v==null?'':v);return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
  weekEntries(w).slice().reverse().forEach(function(e){
    L.push([weekNr(w),e.day,hm(new Date(e.at)),P.loc,P.area,e.by,e.x,nl(e.n),e.u,CAT[e.cat]?CAT[e.cat].l:e.cat,e.note,e.v!==null?String(e.v.toFixed(2)).replace('.',','):'',e.pid?'ja':'nee',e.pm!==null?String(e.pm.toFixed(2)).replace('.',','):'']);
  });
  return '﻿'+L.map(function(r){return r.map(q).join(';')}).join('\r\n');
}

/* ---------- bediening ---------- */
function setView(v){if(v!=='overzicht')v='week';S.view=v;render();window.scrollTo(0,0)}
document.addEventListener('click',function(ev){
  var el=ev.target.closest('a[href^="#"]');
  if(el&&el.closest('.tabs')){ev.preventDefault();var v=el.getAttribute('href').slice(1);try{history.replaceState(null,'',location.pathname+location.search+'#'+v)}catch(e){}setView(v);return}
  el=ev.target.closest('button');if(!el)return;
  if(el.hasAttribute('data-close')){tryClose();return}
  if(el.hasAttribute('data-hit')){var xi=$('#d-x');xi.value=el.getAttribute('data-hit');S.dirty=true;var bx=$('#d-hits');bx.hidden=true;bx.innerHTML='';syncForm(true);var nn=$('#d-n');if(nn&&!nn.value)nn.focus();return}
  if(el.id==='d-keep'){var w=$('#d-warn');if(w)w.remove();var f=$('#d-x');if(f&&!f.value)f.focus();return}
  if(el.id==='d-drop'){closeModal();return}
  if(el.id==='wprev'){S.week=addWeeks(S.week,-1);render();return}
  if(el.id==='wnext'){var nx=addWeeks(S.week,1);if(nx<=isoWeek(today()))S.week=nx;render();return}
  if(el.id==='towk'){S.week=isoWeek(today());render();return}
  if(el.hasAttribute('data-week')){S.week=el.getAttribute('data-week');try{history.replaceState(null,'',location.pathname+location.search+'#week')}catch(e){}setView('week');return}
  if(el.hasAttribute('data-new')){openEntry(null);return}
  if(el.hasAttribute('data-eid')){openEntry(el.getAttribute('data-eid'));return}
  if(el.hasAttribute('data-cat')){S.dirty=true;$all('button',el.parentNode).forEach(function(b){b.setAttribute('aria-pressed',b===el?'true':'false')});return}
  if(el.id==='d-save'){doSave();return}
  if(el.id==='d-del'){askDelete();return}
  if(el.id==='d-del2'){doDelete();return}
  if(el.id==='csv'){
    var data=buildCsv(S.week),name='derving-'+KEY+'-'+S.week+'.csv';
    (S.dl?S.dl.save({filename:name,data:data}):Promise.reject()).then(null,function(){toast('Downloaden lukt niet op dit apparaat.')});return;
  }
});
document.addEventListener('input',function(ev){if(ev.target.closest('#modal'))S.dirty=true;var id=ev.target.id;if(id==='d-x'||id==='d-n'||id==='d-pm')syncForm(id==='d-x');if(id==='d-x')showHits()});
/* zoeklijst dicht als je buiten het artikelveld tikt */
document.addEventListener('pointerdown',function(ev){var bx=$('#d-hits');if(bx&&!bx.hidden&&!ev.target.closest('#d-hits')&&ev.target.id!=='d-x'){bx.hidden=true}});
document.addEventListener('change',function(ev){if(ev.target.closest('#modal'))S.dirty=true;if(ev.target.id==='d-u')syncForm(false)});
document.addEventListener('keydown',function(ev){
  if(ev.key==='Escape'&&modalOpen()){tryClose();return}
  if(ev.key==='Enter'&&modalOpen()&&ev.target.tagName==='INPUT'){ev.preventDefault();doSave()}
});
$('#modal').addEventListener('click',function(ev){if(ev.target===this)tryClose()});
/* ook bij weggaan van de pagina (menu, herladen) waarschuwt de browser zelf */
window.addEventListener('beforeunload',function(ev){if(S.dirty&&modalOpen()&&$('#d-save')){ev.preventDefault();ev.returnValue=''}});
window.addEventListener('hashchange',function(){var v=location.hash.slice(1);if(v&&v!==S.view)setView(v)});

/* ---------- start ---------- */
function fail(t,p){$('#view').innerHTML='<div class="empty"><h3>'+esc(t)+'</h3><p>'+esc(p)+'</p></div>'}
if(!P){
  var hh='<div class="card stack"><h2>Kies een keuken</h2><ul class="rows">';
  PLEKKEN.filter(function(p){return p.derving&&(!window.DV_SESSION||window.DV_SESSION.sees(p.key))}).forEach(function(p){hh+='<li class="prow"><a class="pmain" style="text-decoration:none;color:inherit;display:block" href="?p='+p.key+'"><b>'+esc(p.loc+' '+p.area.toLowerCase())+'</b></a></li>'});
  $('#view').innerHTML=hh+'</ul></div>';$('.tabs').hidden=true;$('#where').hidden=true;return;
}
document.body.setAttribute('data-page',KEY);document.body.setAttribute('data-loc',P.loc.toLowerCase());
document.title='Derving '+P.loc+' '+P.area.toLowerCase();
$('#where').textContent=P.loc+' · '+P.area;
S.week=isoWeek(today());
if(location.hash==='#overzicht')S.view='overzicht';
if(!window.claude||!window.claude.use){fail('De website is niet goed geladen','Laad de pagina opnieuw. Blijft dit terugkomen, meld het bij de eigenaar.');return}
render();
Promise.all([window.claude.use('db'),window.claude.use('downloads')]).then(function(r){
  S.db=r[0];S.dl=r[1];
  if(!S.db){fail('De website is niet goed geladen','Laad de pagina opnieuw. Blijft dit terugkomen, meld het bij de eigenaar.');return}
  S.db.doc('catalog/'+P.loc.toLowerCase()).onSnapshot(function(s){S.items=(s.exists&&s.data().items)||{};S.catLoaded=true;if(!modalOpen())render()});
  S.db.collection('derving').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.logs=o;S.logsLoaded=true;if(!modalOpen())render();
  });
});
/* een scherm dat openstaat springt bij een nieuwe week mee */
var lastWk=isoWeek(today());
setInterval(function(){var w=isoWeek(today());if(w!==lastWk){if(S.week===lastWk)S.week=w;lastWk=w;if(!modalOpen())render()}},60000);
})();
