/* Verkoop uit de kassa naast de voorraad leggen. Eén pagina: verkoop/?p=<plek> (plekken met verkoop:true).
   1. Rapporten: het productrapport van de kassa (PDF) uploaden. De site leest het in de browser uit; het bestand zelf
      wordt niet bewaard, alleen per kassaknop het aantal en de omzet.
   2. Koppelingen: per kassaknop eenmalig vastleggen wat er uit de barvoorraad gaat (bv. Merlot glas = 15 cl Merlot),
      of dat de knop niet uit de barvoorraad komt (eten), of dat het product per rapport wisselt (wisseltap).
   3. Verschillen: per periode tussen twee afgeronde tellingen: verbruik volgens de kassa naast het echte verbruik
      (vorige telling + geleverd - deze telling), met het verschil in eenheden en in euro's.
   Gegevens (zie backend.js):
     verkoop/<plek>                      {map:{<knop>:{name,skip,wissel,parts:{<productId>:<eenheden per verkoop>},at,by}}}
     verkoop/<plek>_<van>-<tot>          een rapport: {from,to,gross,disc,total,company,addr,at,by,pick:{<knop>:<productId>},
                                          lines:{<knop>:{name,pids,qty,total,vat}}}     <van>/<tot> = JJJJMMDDTHHMM
   <knop> is de naam van de kassaknop in kleine letters zonder leestekens (de kassacode is niet uniek genoeg).
   Tellingen en producten komen uit counts/ en catalog/ (dezelfde als op de voorraadpagina). */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null;
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES){view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.verkoop});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Voor deze afdeling wordt de verkoop nog niet bijgehouden.</p></div>';var t0=document.querySelector('.tabs');if(t0)t0.hidden=true;return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var LOC=P.loc.toLowerCase(),DEPT=KEY.slice(KEY.indexOf('-')+1),MGMT=!!SES.mgmt;
var CATS=window.DV_CATS||[],K=window.DV_KADE;
var PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

var S={db:null,docs:{},catalog:null,counts:{},ready:{v:false,c:false,n:false},view:'verschil',per:0,q:'',showAll:false,pending:null,busy:false};
var MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],DAGEN=['zo','ma','di','wo','do','vr','za'];
var toastT;

/* ---------- hulpfuncties ---------- */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function $all(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function r2(n){return Math.round(n*100)/100}
function slug(s){return String(s).normalize('NFKD').replace(/[^\x00-\x7F]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)}
var nf=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1}),nf2=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
function num(n){return n==null||isNaN(n)?'–':nf.format(n)}
function sgn(n){return (n>0.049?'+':'')+num(n)}
function eur(n){if(n==null||isNaN(n))return '–';return new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',minimumFractionDigits:Math.abs(n)>=1000?0:2,maximumFractionDigits:Math.abs(n)>=1000?0:2}).format(n)}
function seur(n){return (n>0.5?'+':'')+eur(n)}
function eur0(n){return new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(Math.round(n||0))}
function p2(n){return (n<10?'0':'')+n}
function dShort(iso){var d=new Date(iso);return isNaN(d)?'':DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function dTime(iso){var d=new Date(iso);return isNaN(d)?'':dShort(iso)+' '+p2(d.getHours())+':'+p2(d.getMinutes())}
function days(a,b){return (Date.parse(b)-Date.parse(a))/86400000}
function toast(msg){var t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function openModal(html,cls){var m=$('#modal');m.innerHTML='<div class="sheet'+(cls?' '+cls:'')+'" role="dialog" aria-modal="true" tabindex="-1">'+html+'</div>';m.hidden=false;var f=$('.sheet',m);if(f)f.focus()}
function closeModal(){var m=$('#modal');m.hidden=true;m.innerHTML='';render()}
function modalOpen(){return !$('#modal').hidden}
function naamVeld(id){return '<div class="field"><label for="'+id+'">Je naam</label><input class="input" id="'+id+'" autocomplete="name" maxlength="60" value="'+esc((ls('naam')||'').trim())+'"></div>'}
function put(path,patch){return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)})}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---------- producten en tellingen ---------- */
function items(){return (S.catalog&&S.catalog.items)||{}}
function prod(id){var p=items()[id];return p&&typeof p==='object'?p:null}
function barItems(){
  var it=items(),out=[];
  Object.keys(it).forEach(function(id){var p=it[id];if(p&&typeof p==='object'&&(p.dept||'bar')===DEPT&&p.active!==false)out.push({id:id,p:p})});
  out.sort(function(a,b){var x=CATS.indexOf(a.p.cat),y=CATS.indexOf(b.p.cat);return (x<0?999:x)-(y<0?999:y)||String(a.p.name).localeCompare(String(b.p.name))});
  return out;
}
/* liters per eenheid, uit het veld vol of uit de eenheid ("fles 75 cl", "fust 20 l") */
function volOf(p){
  if(!p)return null;if(typeof p.vol==='number'&&p.vol>0)return p.vol;
  var m=/(\d+(?:[.,]\d+)?)\s*(l|cl|ml)\b/i.exec(p.unit||'');if(!m)return null;
  var n=parseFloat(m[1].replace(',','.')),u=m[2].toLowerCase();return u==='l'?n:u==='cl'?n/100:n/1000;
}
function unitWord(p){return String((p&&p.unit)||'stuk').split(' ')[0]||'stuk'}
/* waarin je een hoeveelheid invult: cl (flessen, fusten), g (zak 1 kg, bak 500 g), stuks (doos 250 zakjes) of de eenheid zelf;
   per = hoeveel daarvan in één eenheid zit. Opgeslagen wordt altijd in eenheden van het product. */
function meas(p){
  var v=volOf(p);if(v)return {per:v*100,u:'cl'};
  var m=/(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i.exec((p&&p.unit)||'');if(m){var n=parseFloat(m[1].replace(',','.'));return {per:m[2].toLowerCase()==='kg'?n*1000:n,u:'g'}}
  m=/(\d+)\s*(zakjes|zakje|st|stuks|stuk|cups|sticks)\b/i.exec((p&&p.unit)||'');if(m&&+m[1]>1)return {per:+m[1],u:m[2].toLowerCase()==='st'?'stuks':m[2].toLowerCase()};
  return {per:1,u:unitWord(p)};
}
function pName(id){var p=prod(id);return p?p.name+' ('+p.unit+')':'Onbekend product'}
/* de tellingen van deze afdeling: bar = <locatie>_<week>, andere afdeling = <locatie>-<afdeling>_<week> */
function doneCounts(){
  var pre=LOC+(DEPT==='bar'?'':'-'+DEPT)+'_';
  return Object.keys(S.counts).filter(function(id){var c=S.counts[id];return id.indexOf(pre)===0&&/^\d{4}-W\d{2}$/.test(id.slice(pre.length))&&c&&c.status==='done'})
    .map(function(id){var c=S.counts[id];return {id:id,week:id.slice(pre.length),c:c,at:c.closedAt||weekStart(id.slice(pre.length))}})
    .sort(function(a,b){return a.week<b.week?-1:1});
}
function weekStart(w){var m=/^(\d{4})-W(\d{2})$/.exec(w),y=+m[1],d=new Date(Date.UTC(y,0,4)),k=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-k+(+m[2]-1)*7);return d.toISOString()}
function periods(){var d=doneCounts(),o=[];for(var i=d.length-1;i>0;i--)o.push({prev:d[i-1],cur:d[i]});return o}
function priceOf(c,id){if(c&&c.prices&&typeof c.prices[id]==='number')return c.prices[id];var p=prod(id);return p&&typeof p.price==='number'?p.price:null}
function n0(v){return typeof v==='number'?v:0}

/* ---------- rapporten en koppelingen ---------- */
function cfg(){return S.docs[KEY]||{}}
function mapOf(k){var m=cfg().map||{};return m[k]||null}
function parts(e){var o={};if(e&&e.parts)Object.keys(e.parts).forEach(function(id){if(typeof e.parts[id]==='number'&&e.parts[id]>0)o[id]=e.parts[id]});return o}
function linked(e){return !!e&&(e.skip||e.wissel>0||Object.keys(parts(e)).length>0)}
function reports(){
  return Object.keys(S.docs).filter(function(id){return id.indexOf(KEY+'_')===0&&S.docs[id]&&S.docs[id].from&&!S.docs[id].gone})
    .map(function(id){var d=S.docs[id];return {id:id,d:d}}).sort(function(a,b){return a.d.from<b.d.from?1:-1});
}
function knoppen(){
  var o={};
  reports().forEach(function(r){var L=r.d.lines||{};Object.keys(L).forEach(function(k){var l=L[k];if(!l)return;var x=o[k]||(o[k]={k:k,name:l.name,qty:0,total:0,last:r.d.from,pids:{}});x.qty+=n0(l.qty);x.total+=n0(l.total);(l.pids||[]).forEach(function(p){x.pids[p]=1})})});
  return Object.keys(o).map(function(k){return o[k]});
}
/* omzet excl. btw van de knoppen die uit de voorraad komen; korting naar rato */
function drankOmzet(d){
  var L=d.lines||{},f=d.gross>0?d.total/d.gross:1,s=0,open=0;
  Object.keys(L).forEach(function(k){var l=L[k],e=mapOf(k);if(!l||!(l.total>0))return;if(!linked(e)){open+=l.total;return}if(e.skip)return;s+=l.total/(1+(n0(l.vat)/100))});
  return {omzet:r2(s*f),open:open};
}
/* verbruik volgens de kassa in een rapport: per product, plus wat nog niet gekoppeld is */
function kassaVerbruik(d){
  var L=d.lines||{},exp={},los=[],wis=[];
  Object.keys(L).forEach(function(k){
    var l=L[k],e=mapOf(k);if(!l||!(l.qty>0))return;
    if(!linked(e)){los.push({k:k,name:l.name,qty:l.qty});return}
    if(e.skip)return;
    if(e.wissel>0){var pid=d.pick&&d.pick[k],p=prod(pid),v=volOf(p);if(!p||!v){wis.push({k:k,name:l.name});return}exp[pid]=(exp[pid]||0)+l.qty*e.wissel/100/v;return}
    var ps=parts(e);Object.keys(ps).forEach(function(id){exp[id]=(exp[id]||0)+l.qty*ps[id]});
  });
  return {exp:exp,los:los,wis:wis};
}
/* rapporten die bij een periode tussen twee tellingen horen: het midden van het rapport valt in de periode */
function reportsIn(a,b){return reports().filter(function(r){var m=(Date.parse(r.d.from)+Date.parse(r.d.to))/2;return m>Date.parse(a)&&m<=Date.parse(b)}).reverse()}
function overlap(r,a,b){return Math.max(0,days(new Date(Math.max(Date.parse(r.d.from),Date.parse(a))).toISOString(),new Date(Math.min(Date.parse(r.d.to),Date.parse(b))).toISOString()))}

/* ---------- PDF uitlezen ---------- */
function loadPdfjs(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  return new Promise(function(res,rej){
    var s=document.createElement('script');s.src=PDFJS+'pdf.min.js';
    s.onload=function(){if(!window.pdfjsLib)return rej(new Error('pdf'));window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS+'pdf.worker.min.js';res(window.pdfjsLib)};
    s.onerror=function(){rej(new Error('pdf'))};document.head.appendChild(s);
  });
}
/* tekst per regel: stukjes tekst met dezelfde hoogte op de pagina, van links naar rechts */
function pdfLines(buf){
  return loadPdfjs().then(function(lib){return lib.getDocument({data:buf}).promise}).then(function(doc){
    var all=[],chain=Promise.resolve();
    for(var i=1;i<=doc.numPages;i++)(function(n){chain=chain.then(function(){return doc.getPage(n).then(function(pg){return pg.getTextContent()}).then(function(tc){
      var rows=[];
      tc.items.forEach(function(it){if(!it.str||!it.str.trim())return;var y=it.transform[5],x=it.transform[4],r=null;
        for(var j=0;j<rows.length;j++)if(Math.abs(rows[j].y-y)<2.5){r=rows[j];break}
        if(!r){r={y:y,parts:[]};rows.push(r)}r.parts.push({x:x,s:it.str})});
      rows.sort(function(a,b){return b.y-a.y});
      rows.forEach(function(r){r.parts.sort(function(a,b){return a.x-b.x});all.push(r.parts.map(function(p){return p.s.trim()}).join(' ').replace(/\s+/g,' '))});
    })})})(i);
    return chain.then(function(){return all});
  });
}
function kDate(s){var m=/(\d{1,2})-(\d{1,2})-(\d{2,4})\s+(\d{1,2}):(\d{2})(?:\s*([+-]\d{2})(\d{2}))?/.exec(s);if(!m)return null;
  var y=+m[3];if(y<100)y+=2000;var tz=m[6]?m[6]+':'+m[7]:'+01:00';
  var d=new Date(y+'-'+p2(+m[2])+'-'+p2(+m[1])+'T'+p2(+m[4])+':'+m[5]+':00'+tz);return isNaN(d)?null:d.toISOString()}
function parseReport(lines){
  var txt=lines.join('\n'),r={lines:{},n:0};
  var per=/from:\s*([\d-]+\s+[\d:]+\s*[+-]\d{4})\s*to:\s*([\d-]+\s+[\d:]+\s*[+-]\d{4})/i.exec(txt);
  if(!/PRODUCT SUMMARY REPORT/i.test(txt)||!per)return null;
  r.from=kDate(per[1]);r.to=kDate(per[2]);
  function amt(re){var m=re.exec(txt);return m?parseFloat(m[1]):null}
  r.gross=amt(/Total without discounts:\s*(-?[\d.]+)/i);r.disc=amt(/Total discounts:\s*(-?[\d.]+)/i);r.total=amt(/=\s*Total:\s*(-?[\d.]+)/i);
  var co=/Company ID:\s*(\d+)/i.exec(txt);r.company=co?co[1]:'';
  var at=lines.indexOf(lines.filter(function(l){return /^Company ID/i.test(l)})[0]);r.addr=at>0?lines.slice(at+1,at+3).join(', '):'';
  var on=false;
  lines.forEach(function(l){
    if(/^PRODUCT\s+PID\s+AMOUNT/i.test(l)){on=true;return}
    if(!on)return;
    var m=/^(.*?)\s+(\S+)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+\.\d{2})\s+(-?\d+\.\d{2})$/.exec(l);if(!m)return;
    var raw=m[1],name=raw.replace(/\[.*$/,'').trim(),vat=/\[(\d+)%/.exec(raw),k=slug(name);if(!k)return;
    var x=r.lines[k]||(r.lines[k]={name:name,pids:[],qty:0,total:0,vat:vat?+vat[1]:null});
    if(x.pids.indexOf(m[2])<0)x.pids.push(m[2]);
    x.qty=r2(x.qty+parseFloat(m[3]));x.total=r2(x.total+parseFloat(m[5]));if(x.vat==null&&vat)x.vat=+vat[1];r.n++;
  });
  return r.n?r:null;
}
function repId(r){function f(iso){var d=new Date(iso);return d.getFullYear()+p2(d.getMonth()+1)+p2(d.getDate())+'T'+p2(d.getHours())+p2(d.getMinutes())}return KEY+'_'+f(r.from)+'-'+f(r.to)}
function readFiles(files){
  var list=[].slice.call(files||[]).filter(function(f){return /\.pdf$/i.test(f.name)||f.type==='application/pdf'});
  if(!list.length){toast('Kies het productrapport als PDF.');return}
  S.busy=true;render();
  var out=[],bad=[],chain=Promise.resolve();
  list.forEach(function(f){chain=chain.then(function(){return f.arrayBuffer().then(pdfLines).then(function(L){var r=parseReport(L);if(r)out.push(r);else bad.push(f.name)},function(){bad.push(f.name)})})});
  chain.then(function(){
    S.busy=false;
    if(!out.length){render();openModal('<h2>Dit rapport kan ik niet lezen</h2><p>Kies in de kassa het <b>productrapport</b> (Product summary report) en download het als PDF.</p>'+(bad.length?'<p class="muted">'+bad.map(esc).join(', ')+'</p>':'')+'<div class="rowflex"><button type="button" class="btn" data-go="close">Sluiten</button></div>');return}
    out.sort(function(a,b){return a.from<b.from?-1:1});S.pending={list:out,bad:bad};render();previewUpload();
  },function(){S.busy=false;render();toast('Het rapport kon niet worden gelezen. Probeer het opnieuw.')});
}
function previewUpload(){
  var pd=S.pending;if(!pd)return;
  var known=cfg().addr||'',h='<h2>'+(pd.list.length>1?pd.list.length+' rapporten opslaan':'Rapport opslaan')+'</h2>';
  pd.list.forEach(function(r){
    var id=repId(r),dup=!!S.docs[id]&&!S.docs[id].gone,nw=Object.keys(r.lines).filter(function(k){return !linked(mapOf(k))}).length;
    h+='<div class="card vk-pre"><b>'+esc(dTime(r.from))+' – '+esc(dTime(r.to))+'</b>'
      +'<span>'+r.n+' regels · omzet '+esc(eur(r.total))+(r.disc?' <span class="muted">(na '+esc(eur(r.disc))+' korting)</span>':'')+'</span>'
      +(r.addr?'<span class="muted">'+nm(r.addr)+'</span>':'')
      +(known&&r.addr&&slug(r.addr)!==slug(known)?'<span class="note warn">Dit rapport komt van een ander adres dan de vorige ('+nm(known)+'). Klopt de locatie?</span>':'')
      +(dup?'<span class="note warn">Dit rapport is al eerder opgeslagen. Opnieuw opslaan vervangt het.</span>':'')
      +(nw?'<span class="note">'+nw+' kassaknoppen zijn nog niet gekoppeld. Dat kan na het opslaan, bij Koppelingen.</span>':'')+'</div>';
  });
  if(pd.bad.length)h+='<p class="note warn">Niet gelezen: '+pd.bad.map(esc).join(', ')+'</p>';
  h+=naamVeld('vk-un')+'<p class="gate-msg" id="vk-um" role="alert" style="min-height:0"></p><div class="rowflex"><button type="button" class="btn primary" id="vk-usave">Opslaan</button><button type="button" class="btn" data-go="cancel-up">Annuleren</button></div>';
  openModal(h);
}
function saveUpload(btn){
  var pd=S.pending,naam=$('#vk-un').value.trim();if(!pd)return;
  if(!naam){$('#vk-um').textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  var now=new Date().toISOString(),chain=Promise.resolve();
  pd.list.forEach(function(r){
    var id=repId(r),old=S.docs[id],d={from:r.from,to:r.to,gross:r.gross,disc:r.disc,total:r.total,company:r.company,addr:r.addr,at:now,by:naam,lines:r.lines,pick:(old&&old.pick)||{},gone:null};
    chain=chain.then(function(){return S.db.doc('verkoop/'+id).set(d)});
  });
  var last=pd.list[pd.list.length-1];
  if(last.addr&&!cfg().addr)chain=chain.then(function(){return put('verkoop/'+KEY,{addr:last.addr,company:last.company||''})});
  chain.then(function(){S.pending=null;closeModal();toast(pd.list.length>1?'Rapporten opgeslagen.':'Rapport opgeslagen.')},function(){btn.disabled=false;$('#vk-um').textContent=FOUT});
}

/* ---------- weergave ---------- */
function setTabs(){$all('.tabs a').forEach(function(a){if(a.getAttribute('href')==='#'+S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')})}
function loaded(){return S.ready.v&&S.ready.c&&S.ready.n}
function render(){
  if(modalOpen())return;
  var foc=document.activeElement,qid=foc&&foc.id==='vk-q'?foc.id:null,pos=qid?foc.selectionStart:0;
  view.innerHTML=!loaded()?'<div class="empty"><h3>Verkoop laden…</h3><p>Rapporten, tellingen en producten worden opgehaald.</p></div>'
    :S.view==='rapporten'?renderRapporten():S.view==='koppelen'?renderKoppelen():S.view==='producten'?renderProducten():renderVerschil();
  if(qid){var el=$('#'+qid);if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch(e){}}}
  setTabs();
}

/* --- Verschillen --- */
function renderVerschil(){
  var ps=periods(),h='<section class="stack"><div><h2>Verkoop en voorraad</h2><p class="muted">Wat volgens de kassa is verkocht, naast wat er echt uit de voorraad is gegaan.</p></div>';
  if(!ps.length){
    var n=doneCounts().length;
    return h+'<div class="card stack"><h3>Nog geen periode om te vergelijken</h3><p>Daarvoor zijn twee afgeronde tellingen nodig. '+(n?'Er is nu één afgeronde telling. Na de volgende telling staat hier de eerste vergelijking.':'Er is nog geen afgeronde telling.')+'</p>'
      +'<p class="muted">Zet ondertussen de kassarapporten erin en koppel de kassaknoppen, dan is alles klaar.</p><div class="rowflex"><a class="btn" href="#rapporten">Rapporten</a><a class="btn" href="#koppelen">Koppelingen</a></div></div></section>';
  }
  if(S.per>=ps.length)S.per=0;
  var pr=ps[S.per],a=pr.prev.at,b=pr.cur.at,rs=reportsIn(a,b),cov=0,len=days(a,b);
  rs.forEach(function(r){cov+=overlap(r,a,b)});
  h+='<div class="vk-per"><button type="button" class="iconbtn" data-per="1" aria-label="Vorige periode"'+(S.per>=ps.length-1?' disabled':'')+'>‹</button>'
    +'<div><b>'+esc(dTime(a))+' – '+esc(dTime(b))+'</b><span class="muted">Tussen de tellingen van week '+(+pr.prev.week.slice(6))+' en week '+(+pr.cur.week.slice(6))+'</span></div>'
    +'<button type="button" class="iconbtn" data-per="-1" aria-label="Volgende periode"'+(S.per<=0?' disabled':'')+'>›</button></div>';
  if(!rs.length)return h+'<div class="note warn">Voor deze periode is nog geen kassarapport opgeslagen. Download in de kassa het productrapport van '+esc(dShort(a))+' tot '+esc(dShort(b))+' en zet het bij <a href="#rapporten">Rapporten</a>.</div></section>';
  var exp={},los={},wis={},omz=0,open=0;
  rs.forEach(function(r){var k=kassaVerbruik(r.d);Object.keys(k.exp).forEach(function(id){exp[id]=(exp[id]||0)+k.exp[id]});k.los.forEach(function(x){los[x.k]=x.name});k.wis.forEach(function(x){wis[x.k]=r});var o=drankOmzet(r.d);omz+=o.omzet;open+=o.open});
  var cov2=Math.abs(cov-len)/len;
  h+='<div class="note'+(cov2>0.1?' warn':'')+'"><span>Kassarapporten: '+rs.map(function(r){return esc(dShort(r.d.from))+' – '+esc(dShort(r.d.to))}).join(', ')+'.</span> <span>Ze dekken '+num(cov)+' van de '+num(len)+' dagen tussen de tellingen.</span>'
    +(cov2>0.1?' <span>Het verschil is daardoor minder betrouwbaar. Het beste is een rapport van precies de vorige telling tot deze telling.</span>':'')+'</div>';
  var nl=Object.keys(los).length,nw=Object.keys(wis).length;
  if(nl)h+='<div class="note warn spread"><span>'+nl+' kassaknoppen zijn nog niet gekoppeld; die tellen niet mee.</span><a class="btn" href="#koppelen">Koppelen</a></div>';
  if(nw)h+='<div class="note warn spread"><span>Kies welk fust er op de wisseltap zat.</span><a class="btn" href="#rapporten">Kiezen</a></div>';
  var c=pr.cur.c,pv=pr.prev.c,rows=[],te=0,ta=0,einn=K?K.effInn(c):(c.inn||{});
  Object.keys(exp).forEach(function(id){
    var p=prod(id);if(!p)return;
    var end=c.qty&&typeof c.qty[id]==='number'?c.qty[id]:null,begin=n0(pv.qty&&pv.qty[id]),inn=n0(einn[id]),act=end==null?null:r2(begin+inn-end),price=priceOf(c,id);
    var diff=act==null?null:act-exp[id];
    rows.push({id:id,p:p,exp:exp[id],act:act,diff:diff,price:price,val:diff!=null&&price!=null?diff*price:null,begin:begin,inn:inn,end:end});
    if(price!=null){te+=exp[id]*price;if(act!=null)ta+=act*price}
  });
  rows.sort(function(x,y){return Math.abs(n0(y.val))-Math.abs(n0(x.val))||Math.abs(n0(y.diff))-Math.abs(n0(x.diff))});
  var dv=ta-te,omzetC=typeof c.omzet==='number'?c.omzet:null;
  h+='<div class="stats vk-stats"><div class="stat"><span class="l">Volgens de kassa verbruikt</span><span class="v num">'+esc(eur0(te))+'</span><span class="l">inkoopwaarde</span></div>'
    +'<div class="stat"><span class="l">Echt verbruikt</span><span class="v num">'+esc(eur0(ta))+'</span><span class="l">van dezelfde producten</span></div>'
    +'<div class="stat"><span class="l">Verschil</span><span class="v num '+(dv>25?'vk-bad':dv<-25?'vk-warn':'')+'">'+(dv>0.5?'+':'')+esc(eur0(dv))+'</span><span class="l">'+(dv>0?'meer weg dan verkocht':dv<0?'minder weg dan verkocht':'')+'</span></div></div>';
  h+='<div class="card spread vk-omzet"><div><b>Drankomzet volgens de kassa: '+esc(eur(omz))+'</b><span class="muted"><span>excl. btw, na korting.</span>'+(open>0?' <span>Zonder '+esc(eur(open))+' van knoppen die nog niet gekoppeld zijn.</span>':'')
    +' <span>'+(omzetC!=null?'Bij de telling staat nu '+esc(eur(omzetC))+'.':'Bij de telling is nog geen drankomzet ingevuld.')+'</span></span></div>'
    +(omzetC==null||Math.abs(omzetC-omz)>0.5?'<button type="button" class="btn" data-omzet="'+esc(pr.cur.id)+'" data-v="'+r2(omz)+'">Gebruik bij de telling</button>':'<span class="pill good">Ingevuld</span>')+'</div>';
  if(!rows.length)return h+'<p class="muted">Er zijn nog geen kassaknoppen aan producten gekoppeld.</p></section>';
  var show=S.showAll?rows:rows.slice(0,25);
  h+='<div class="card vk-tbl-wrap"><table class="vk-tbl"><thead><tr><th>Product</th><th class="r">Kassa</th><th class="r">Echt</th><th class="r">Verschil</th></tr></thead><tbody>'
    +show.map(function(r){
      var cls=r.val==null?'':r.val>15?'vk-bad':r.val<-15?'vk-warn':'';
      return '<tr><td>'+nm(r.p.name)+'<small><span translate="no">'+esc(r.p.unit)+'</span> · <span>'+(r.act==null?'niet geteld':'begin '+num(r.begin)+(r.inn?' + geleverd '+num(r.inn):'')+' − eind '+num(r.end))+'</span></small></td>'
        +'<td class="r num">'+num(r.exp)+'</td><td class="r num">'+num(r.act)+'</td><td class="r num '+cls+'">'+(r.diff==null?'–':sgn(r.diff))+(r.val==null?'':'<small>'+esc(seur(r.val))+'</small>')+'</td></tr>'}).join('')
    +'</tbody></table></div>';
  if(rows.length>25)h+='<button type="button" class="btn ghost" data-go="all">'+(S.showAll?'Minder tonen':'Alle '+rows.length+' producten tonen')+'</button>';
  h+='<div class="card vk-uitleg"><h3>Zo lees je dit</h3><ul>'
    +'<li><b>Kassa</b>: wat er volgens de verkochte drankjes uit de voorraad had moeten gaan, in flessen, fusten of stuks.</li>'
    +'<li><b>Echt</b>: vorige telling + geleverd − deze telling.</li>'
    +'<li><b>Verschil</b> boven nul: er is meer weg dan er is afgerekend (weggegeven, gemorst, breuk, of een verkeerde knop). Onder nul: er is minder weg dan verkocht; vaak is dan een levering of telling niet goed ingevuld, of de koppeling klopt niet.</li>'
    +'<li>Kleine verschillen bij tapbier en open flessen zijn normaal (schuim, inschenken).</li></ul></div>';
  return h+'</section>';
}

/* --- Rapporten --- */
function renderRapporten(){
  var rs=reports(),h='<section class="stack"><div class="spread"><div><h2>Kassarapporten</h2><p class="muted">Het productrapport uit de kassa, als PDF.</p></div>'
    +'<label class="btn primary vk-file'+(S.busy?' is-busy':'')+'"><input type="file" id="vk-file" accept="application/pdf,.pdf" multiple'+(S.busy?' disabled':'')+'>'+(S.busy?'Rapport lezen…':'Rapport uploaden')+'</label></div>';
  h+='<div class="card vk-uitleg"><h3>Zo werkt het</h3><ul><li>Download na de telling in de kassa het <b>productrapport</b> (Product summary report) als PDF.</li>'
    +'<li>Kies als periode het liefst <b>van de vorige telling tot deze telling</b>. Per week (maandag 04:00 tot maandag 04:00) kan ook.</li>'
    +'<li>Upload het hier. Het bestand wordt niet bewaard, alleen de aantallen en de omzet per kassaknop.</li></ul></div>';
  if(!rs.length)return h+'<div class="card"><p class="muted">Nog geen rapporten.</p></div></section>';
  h+='<ul class="vk-list">'+rs.map(function(r){
    var d=r.d,L=d.lines||{},keys=Object.keys(L),open=keys.filter(function(k){return !linked(mapOf(k))}).length,
        wk=keys.filter(function(k){var e=mapOf(k);return e&&e.wissel>0&&L[k]&&L[k].qty>0});
    var pick=wk.map(function(k){var cur=d.pick&&d.pick[k];
      return '<div class="field vk-pick"><label for="pk-'+esc(r.id+k)+'">'+nm(L[k].name)+' ('+num(L[k].qty)+'×): welk fust zat erop?</label><select class="input" id="pk-'+esc(r.id+k)+'" data-pick="'+esc(r.id)+'" data-k="'+esc(k)+'"><option value="">Kies het fust</option>'
        +barItems().filter(function(x){return x.p.cat==='Tapbier'||x.id===cur}).map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===cur?' selected':'')+'>'+esc(x.p.name+' ('+x.p.unit+')')+'</option>'}).join('')+'</select></div>'}).join('');
    return '<li class="card vk-rep"><div class="spread"><div><b>'+esc(dTime(d.from))+' – '+esc(dTime(d.to))+'</b><span class="muted">'+keys.length+' kassaknoppen · omzet '+esc(eur(d.total))+' · opgeslagen op '+esc(dShort(d.at))+' door '+nm(d.by||'')+'</span></div>'
      +'<span class="rowflex">'+(open?'<span class="pill warn">'+open+' niet gekoppeld</span>':'<span class="pill good">Alles gekoppeld</span>')+'<button type="button" class="btn ghost" data-del="'+esc(r.id)+'">Verwijderen</button></span></div>'+pick+'</li>'}).join('')+'</ul>';
  return h+'</section>';
}
function askDel(id){
  var d=S.docs[id];if(!d)return;
  openModal('<h2>Rapport verwijderen</h2><p>'+esc(dTime(d.from))+' – '+esc(dTime(d.to))+'</p><p class="muted">Het rapport telt daarna niet meer mee. Je kunt het later opnieuw uploaden.</p>'+naamVeld('vk-dn')
    +'<p class="gate-msg" id="vk-dm" role="alert" style="min-height:0"></p><div class="rowflex"><button type="button" class="btn danger" data-delgo="'+esc(id)+'">Verwijderen</button><button type="button" class="btn" data-go="close">Annuleren</button></div>');
}
function doDel(id,btn){
  var naam=$('#vk-dn').value.trim();if(!naam){$('#vk-dm').textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  S.db.doc('verkoop/'+id).update({gone:new Date().toISOString(),goneBy:naam}).then(function(){closeModal();toast('Rapport verwijderd.')},function(){btn.disabled=false;$('#vk-dm').textContent=FOUT});
}

/* --- Producten: alles wat er via de kassa is verkocht, over de gekozen rapporten --- */
function renderProducten(){
  var rs=reports(),h='<section class="stack"><div><h2>Verkochte producten</h2><p class="muted">Alle kassaknoppen uit de opgeslagen kassarapporten, met aantal en omzet.</p></div>';
  if(!rs.length)return h+'<div class="card"><p class="muted">Upload eerst een kassarapport.</p><a class="btn" href="#rapporten">Rapporten</a></div></section>';
  var per=S.vper||'all',now=Date.now(),lim={'30':30,'90':90,'365':365}[per];
  var sel=rs.filter(function(r){return !lim||now-Date.parse(r.d.to)<=lim*86400000});
  h+='<div class="seg soft" role="group" aria-label="Periode">'+[['30','30 dagen'],['90','90 dagen'],['365','Jaar'],['all','Alles']].map(function(x){return '<button type="button" data-vper="'+x[0]+'" aria-pressed="'+(per===x[0])+'">'+x[1]+'</button>'}).join('')+'</div>';
  var o={},tot=0;
  sel.forEach(function(r){var L=r.d.lines||{};Object.keys(L).forEach(function(k){var l=L[k];if(!l)return;var x=o[k]||(o[k]={k:k,name:l.name,qty:0,total:0});x.qty+=n0(l.qty);x.total+=n0(l.total);tot+=n0(l.total)})});
  var ks=Object.keys(o).map(function(k){return o[k]}),q=slug(S.q);
  h+='<p class="muted"><span>'+sel.length+' rapporten</span> · <span>'+ks.length+' kassaknoppen</span> · <span>omzet '+esc(eur(tot))+' incl. btw</span></p>';
  h+='<input class="input" id="vk-q" type="search" placeholder="Zoek een product" autocomplete="off" value="'+esc(S.q)+'">';
  if(q)ks=ks.filter(function(x){return x.k.indexOf(q)>=0||slug(partText(mapOf(x.k))).indexOf(q)>=0});
  ks.sort(function(a,b){return b.total-a.total});
  if(!ks.length)return h+'<p class="muted">Niets gevonden.</p></section>';
  h+='<div class="card ptbl-wrap"><table class="ptbl"><thead><tr><th>Kassaknop</th><th class="r">Verkocht</th><th class="r">Omzet</th></tr></thead><tbody>'
    +ks.map(function(x){var e=mapOf(x.k);return '<tr><td>'+nm(x.name)+'<small>'+(linked(e)?(e.skip||e.wissel>0?esc(partText(e)):nm(partText(e))):'<span>niet gekoppeld</span>')+'</small></td><td class="r num">'+num(x.qty)+'</td><td class="r num">'+esc(eur(x.total))+'</td></tr>'}).join('')
    +'</tbody></table></div>';
  return h+'</section>';
}

/* --- Koppelingen --- */
function partText(e){
  if(!e)return '';
  if(e.skip)return 'Niet uit de barvoorraad';
  if(e.wissel>0)return 'Wisseltap: '+num(e.wissel)+' cl, fust per rapport kiezen';
  var ps=parts(e);
  return Object.keys(ps).map(function(id){var p=prod(id),m=meas(p),a=r2(ps[id]*m.per);return nf2.format(a)+' '+(a===1&&/jes$/.test(m.u)?m.u.slice(0,-1):m.u)+' '+(p?p.name:'?')}).join(' + ');
}
function renderKoppelen(){
  var ks=knoppen(),q=slug(S.q);
  var h='<section class="stack"><div><h2>Koppelingen</h2><p class="muted">Per kassaknop: wat gaat er uit de barvoorraad bij één verkoop?</p></div>';
  if(!ks.length)return h+'<div class="card"><p class="muted">Upload eerst een kassarapport; dan verschijnen hier de kassaknoppen.</p><a class="btn" href="#rapporten">Rapporten</a></div></section>';
  h+='<input class="input" id="vk-q" type="search" placeholder="Zoek een kassaknop" autocomplete="off" value="'+esc(S.q)+'">';
  if(q)ks=ks.filter(function(x){return x.k.indexOf(q)>=0||slug(partText(mapOf(x.k))).indexOf(q)>=0});
  var groups=[['Nog te koppelen',function(x){return !linked(mapOf(x.k))}],['Uit de barvoorraad',function(x){var e=mapOf(x.k);return linked(e)&&!e.skip}],['Niet uit de barvoorraad',function(x){var e=mapOf(x.k);return linked(e)&&e.skip}]];
  groups.forEach(function(g){
    var l=ks.filter(g[1]).sort(function(a,b){return b.total-a.total});if(!l.length)return;
    h+='<h3 class="vk-gh">'+g[0]+' <span class="muted">'+l.length+'</span></h3><ul class="vk-list">'+l.map(function(x){var e=mapOf(x.k);
      return '<li><button type="button" class="vk-row" data-map="'+esc(x.k)+'"><span class="vk-main"><b>'+nm(x.name)+'</b><span class="muted">'+(linked(e)?(e.skip||e.wissel>0?esc(partText(e)):nm(partText(e)))+(e.guess?' <span class="pill warn">voorstel</span>':''):num(x.qty)+' verkocht · '+esc(eur(x.total)))+'</span></span><span class="menu-go" aria-hidden="true">›</span></button></li>'}).join('')+'</ul>';
  });
  return h+'</section>';
}
function prodOptions(sel){
  var cat='',h='<option value="">Kies een product</option>';
  barItems().forEach(function(x){if(x.p.cat!==cat){if(cat)h+='</optgroup>';cat=x.p.cat;h+='<optgroup label="'+esc(cat||'Overig')+'">'}h+='<option value="'+esc(x.id)+'"'+(x.id===sel?' selected':'')+'>'+esc(x.p.name+' ('+x.p.unit+')')+'</option>'});
  if(sel&&!barItems().some(function(x){return x.id===sel}))h+='<option value="'+esc(sel)+'" selected>'+esc(pName(sel))+'</option>';
  return h+(cat?'</optgroup>':'');
}
function partRow(id,u){
  var p=prod(id),m=meas(p),val=u==null?'':r2(u*m.per);
  return '<div class="vk-part"><select class="input vk-ps">'+prodOptions(id)+'</select><div class="vk-amt"><input class="input vk-pa" inputmode="decimal" autocomplete="off" value="'+esc(String(val).replace('.',','))+'" aria-label="Hoeveelheid"><span class="vk-u">'+(id?esc(m.u):'')+'</span></div><button type="button" class="btn ghost" data-go="rmpart" aria-label="Weghalen">✕</button></div>';
}
function openMap(k){
  var x=knoppen().filter(function(y){return y.k===k})[0];if(!x)return;
  var e=mapOf(k)||{},mode=e.skip?'skip':e.wissel>0?'wissel':'parts',ps=parts(e),ids=Object.keys(ps);
  openModal('<h2>'+nm(x.name)+'</h2><p class="muted">'+num(x.qty)+' verkocht in de rapporten · '+esc(eur(x.total))+' · kassacode '+nm(Object.keys(x.pids).join(', '))+'</p>'
    +'<div class="vk-modes" role="radiogroup" aria-label="Soort">'
    +['parts:Uit de barvoorraad','wissel:Wisseltap (fust wisselt)','skip:Niet uit de barvoorraad'].map(function(s){var a=s.split(':');return '<button type="button" class="btn" role="radio" data-mode="'+a[0]+'" aria-checked="'+(mode===a[0])+'">'+a[1]+'</button>'}).join('')+'</div>'
    +'<div id="vk-m-parts"'+(mode!=='parts'?' hidden':'')+' class="stack"><p class="muted vk-help">Per verkoop: hoeveel gaat er uit welk product? Flessen en fusten in cl (glas wijn 15 cl, shot 4 cl, tapbier 25 cl), koffie en kruiden in gram, flesjes en blikjes in stuks (1 flesje).</p><div id="vk-parts">'+(ids.length?ids.map(function(id){return partRow(id,ps[id])}).join(''):partRow('',null))+'</div><button type="button" class="btn ghost" data-go="addpart">+ Product erbij</button></div>'
    +'<div id="vk-m-wissel"'+(mode!=='wissel'?' hidden':'')+' class="field"><label for="vk-wcl">Cl per verkoop</label><input class="input" id="vk-wcl" inputmode="decimal" value="'+esc(String(e.wissel||25).replace('.',','))+'"><small>Welk fust erop zat, kies je per rapport bij Rapporten.</small></div>'
    +'<p id="vk-m-skip"'+(mode!=='skip'?' hidden':'')+' class="muted">Bijvoorbeeld eten, een menu of een knop van € 0. Deze knop telt niet mee in de vergelijking en niet in de drankomzet.</p>'
    +naamVeld('vk-mn')+'<p class="gate-msg" id="vk-mm" role="alert" style="min-height:0"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-mapsave="'+esc(k)+'">Opslaan</button><button type="button" class="btn" data-go="close">Annuleren</button></div>','tall');
  $('#modal').setAttribute('data-mode',mode);
}
function num2(s){s=String(s||'').trim().replace(',','.');return /^\d*\.?\d+$/.test(s)?parseFloat(s):NaN}
function saveMap(k,btn){
  var x=knoppen().filter(function(y){return y.k===k})[0],mode=$('#modal').getAttribute('data-mode'),naam=$('#vk-mn').value.trim(),msg=$('#vk-mm');
  if(!naam){msg.textContent='Vul je naam in.';return}
  var old=mapOf(k)||{},e={name:x?x.name:old.name,skip:mode==='skip',wissel:null,parts:{},guess:null,at:new Date().toISOString(),by:naam};
  Object.keys(old.parts||{}).forEach(function(id){e.parts[id]=null});
  if(mode==='wissel'){var w=num2($('#vk-wcl').value);if(!(w>0)){msg.textContent='Vul in hoeveel cl er per verkoop uit het fust gaat.';return}e.wissel=w}
  if(mode==='parts'){
    var ok=0,bad='';
    $all('#vk-parts .vk-part').forEach(function(r){
      var id=$('.vk-ps',r).value,a=num2($('.vk-pa',r).value);if(!id&&!$('.vk-pa',r).value.trim())return;
      if(!id){bad='Kies bij elke regel een product.';return}
      if(!(a>0)){bad='Vul bij elke regel een hoeveelheid in.';return}
      e.parts[id]=Math.round(a/meas(prod(id)).per*1e6)/1e6;ok++;
    });
    if(bad){msg.textContent=bad;return}
    if(!ok){msg.textContent='Kies minstens één product, of kies "Niet uit de barvoorraad".';return}
  }
  ls('naam',naam);btn.disabled=true;
  var m={};m[k]=e;
  put('verkoop/'+KEY,{map:m}).then(function(){closeModal();toast('Koppeling opgeslagen.')},function(){btn.disabled=false;msg.textContent=FOUT});
}

/* ---------- gebeurtenissen ---------- */
document.addEventListener('click',function(ev){
  var el=ev.target.closest('button');
  if(!el||!ev.target.closest('#view,#modal'))return;
  var go=el.getAttribute('data-go');
  if(go==='close'){closeModal();return}
  if(go==='cancel-up'){S.pending=null;closeModal();return}
  if(go==='all'){S.showAll=!S.showAll;render();return}
  if(go==='addpart'){$('#vk-parts').insertAdjacentHTML('beforeend',partRow('',null));var l=$all('#vk-parts .vk-ps');l[l.length-1].focus();return}
  if(go==='rmpart'){var r=el.closest('.vk-part');if($all('#vk-parts .vk-part').length>1)r.remove();else{$('.vk-ps',r).value='';$('.vk-pa',r).value='';$('.vk-u',r).textContent=''}return}
  if(el.hasAttribute('data-mode')){var m=el.getAttribute('data-mode');$('#modal').setAttribute('data-mode',m);$all('[data-mode]',$('#modal')).forEach(function(b){b.setAttribute('aria-checked',String(b===el))});
    ['parts','wissel','skip'].forEach(function(x){$('#vk-m-'+x).hidden=x!==m});return}
  if(el.hasAttribute('data-vper')){S.vper=el.getAttribute('data-vper');render();return}
  if(el.hasAttribute('data-per')){S.per=Math.max(0,S.per+(+el.getAttribute('data-per')));S.showAll=false;render();return}
  if(el.hasAttribute('data-map')){openMap(el.getAttribute('data-map'));return}
  if(el.hasAttribute('data-mapsave')){saveMap(el.getAttribute('data-mapsave'),el);return}
  if(el.id==='vk-usave'){saveUpload(el);return}
  if(el.hasAttribute('data-del')){askDel(el.getAttribute('data-del'));return}
  if(el.hasAttribute('data-delgo')){doDel(el.getAttribute('data-delgo'),el);return}
  if(el.hasAttribute('data-omzet')){
    var id=el.getAttribute('data-omzet'),v=+el.getAttribute('data-v');el.disabled=true;
    S.db.doc('counts/'+id).update({omzet:v}).then(function(){toast('Drankomzet ingevuld bij de telling.')},function(){el.disabled=false;toast(FOUT)});
  }
});
document.addEventListener('change',function(ev){
  var t=ev.target;
  if(t.id==='vk-file'){readFiles(t.files);t.value='';return}
  if(t.classList&&t.classList.contains('vk-ps')){var p=prod(t.value),u=t.closest('.vk-part').querySelector('.vk-u');u.textContent=t.value?meas(p).u:'';return}
  if(t.hasAttribute&&t.hasAttribute('data-pick')){
    var rid=t.getAttribute('data-pick'),k=t.getAttribute('data-k'),pk={};pk[k]=t.value||null;
    S.db.doc('verkoop/'+rid).update({pick:pk}).then(function(){toast('Fust opgeslagen.')},function(){toast(FOUT)});
  }
});
view.addEventListener('input',function(ev){if(ev.target.id==='vk-q'){S.q=ev.target.value;render()}});
/* een PDF op de pagina slepen werkt ook */
document.addEventListener('dragover',function(ev){if(S.view==='rapporten')ev.preventDefault()});
document.addEventListener('drop',function(ev){if(S.view!=='rapporten')return;ev.preventDefault();if(ev.dataTransfer&&ev.dataTransfer.files)readFiles(ev.dataTransfer.files)});
$('#modal').addEventListener('click',function(ev){if(ev.target.id==='modal'){S.pending=null;closeModal()}});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&modalOpen()){ev.stopPropagation();S.pending=null;closeModal()}});
function fromHash(){var v=location.hash.slice(1);S.view=v==='rapporten'||v==='koppelen'||v==='producten'?v:'verschil'}
window.addEventListener('hashchange',function(){fromHash();S.q='';if(modalOpen()){S.pending=null;var m=$('#modal');m.hidden=true;m.innerHTML=''}render();window.scrollTo(0,0)});
fromHash();render();

if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('verkoop').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id===KEY||d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready.v=true;render();
  });
  db.collection('counts').limit(1000).onSnapshot(function(qs){var o={};qs.docs.forEach(function(d){o[d.id]=d.data()});S.counts=o;S.ready.c=true;render()});
  db.doc('catalog/'+LOC).onSnapshot(function(s){S.catalog=s.exists?s.data():{items:{}};S.ready.n=true;render()});
});
})();
