/* Logboek van de receptie: belangrijke opmerkingen van gasten en collega's, met de actie die nodig is.
   Op elke pagina van de receptie staat rechtsonder een kleine knop "Logboek"; een tik maakt hem groot
   (notitie schrijven, zien wat er openstaat). De hele lijst staat op logboek/?p=<plek>; daar opent management
   elke ochtend het overzicht: alle open acties en alles wat sinds gisteren 07:00 is genoteerd.
   Gegevens (zie backend.js):
     logboek/<plek>             instelling: {page, to:['<naam>',…], afd:['<afdeling>',…]}  de namen bij "Gericht aan"
                                (staan niet in de code) en de afdelingen; beide aan te passen in Admin › Medewerkers en codes
     logboek/<plek>_<JJJJ-MM>   notities, in de maand van noteren:
        {page, e:{<id>:{t,room,guest,text,action,dept,solved,to:[…],urgent,by,foto,
                        foto = aantal foto's (1-3) in logfoto/<plek>_<id>-<nr> {page,img,w,h}; verkleind tot 800 px,
                        ze komen niet mee met het gewone laden en worden pas opgehaald als iemand ze bekijkt
                        dept = afdeling waar het over gaat (Receptie, Housekeeping, Kamers, Ontbijt, Restaurant, Algemeen); solved = bij het noteren al opgelost (dan staat done er meteen)
                        f:{<id>:{t,by,text}}        aanvullingen
                        done:{at,by,note}           afgehandeld
                        reopen:{at,by,note}         weer opengezet (geldt als het na done ligt)
                        gone,goneBy,goneNote}}}     verwijderd, alleen door management
                        ho = bij een overdracht van de startpagina: '<JJJJ-MM-DD>_<UUMM>' (zie DV_DIENST in plekken.js)
   Een notitie wordt niet achteraf herschreven: verbeteren of aanvullen gaat met een aanvulling, zodat altijd
   te zien blijft wat er wanneer is genoteerd. De rekenregels (open, sinds gisteren) staan in plekken.js: DV_LOGBOEK.
   Een afdeling met logVan schrijft en leest in het logboek van die andere plek (FLOATS: de receptie, ALTSTADT: de bar),
   zodat elke afdeling via de knop rechtsonder iets kan melden. Een afdeling met logFilter (technische dienst) ziet
   alleen de notities voor haar afdeling; dat filtert de database zelf. Verwijderen kan alleen management. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null,C=window.DV_LOGBOEK;
var MODULE=document.body.getAttribute('data-module')||'',PAGE=MODULE==='log';
var view=PAGE?document.getElementById('view'):null,where=document.getElementById('where');
if(!SES||!C||!window.claude||!window.claude.use){if(view&&!SES)view.innerHTML='';return}
var metLog=PLEKKEN.filter(function(p){return p.log});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||document.body.getAttribute('data-page')||'';
function logOf(k){var p=PLEKKEN.filter(function(x){return x.key===k})[0];return p&&p.logVan?p.logVan:k}
/* management: het logboek van de afdeling op deze pagina, anders het enige logboek binnen het eigen onderdeel */
function mgmtKey(){
  if(pageKey)return logOf(pageKey);
  var ks=[];PLEKKEN.forEach(function(p){if(!SES.sees(p.key))return;var k=logOf(p.key);if(ks.indexOf(k)<0&&metLog.some(function(m){return m.key===k}))ks.push(k)});
  return ks.length===1?ks[0]:'';
}
var KEY=SES.mgmt?mgmtKey():logOf(SES.plek);
var P=metLog.filter(function(p){return p.key===KEY})[0];
var OWN=SES.mgmt?null:PLEKKEN.filter(function(x){return x.key===SES.plek})[0],LF=OWN&&OWN.logFilter||'';
if(PAGE&&where)where.textContent=P?(SES.mgmt?P.loc+' · Logboek':SES.label):SES.label;
if(!P){if(view)view.innerHTML='<div class="empty"><h3>Geen logboek</h3><p>Voor deze afdeling is er geen logboek.</p></div>';return}
if(PAGE)document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt,ROOT=SES.root||'../';

/* de opmaak hoort bij dit bestand, zodat het logboek op elke pagina hetzelfde werkt */
(function(){
  var src=(document.currentScript&&document.currentScript.src)||'',l=document.createElement('link');
  l.rel='stylesheet';l.href=src?src.replace(/logboek\.js(\?.*)?$/,'logboek.css'):ROOT+'logboek.css';document.head.appendChild(l);
})();

var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],
    MAAND=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
/* standaard afdelingen (plekken.js); Admin kan ze aanpassen (instelling afd) */
var AFD0=(P&&P.logAfd)||C.afd0||['Algemeen'];
var MAXFOTO=3,FOTOPX=800,FOTOQ=0.6;
var S={pics:[],fotos:{},showFoto:{},db:null,cfg:null,docs:{},ready:false,open:false,formOpen:false,filter:'open',month:null,q:'',who:'',fdept:'',inline:null,to:[],depts:[],solved:null,root:null};
var toastT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s){return S.root?S.root.querySelector(s):null}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function tijd(iso){var d=new Date(iso);return isNaN(d)?'':p2(d.getHours())+':'+p2(d.getMinutes())}
function dag(iso){var d=new Date(iso);return isNaN(d)?'':DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function dagTijd(iso){return dag(iso)+' '+tijd(iso)}
function newId(){return 'l'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function toast(msg){
  var t=document.getElementById('toast');
  if(!t){t=document.createElement('div');t.id='toast';t.setAttribute('role','status');t.setAttribute('aria-live','polite');document.body.appendChild(t)}
  t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200);
}
function afd(){if(LF)return [LF];var a=S.cfg&&S.cfg.afd;a=Array.isArray(a)?a.filter(function(x){return typeof x==='string'&&x.trim()}):[];return a.length?a:AFD0}
function names(){var a=S.cfg&&S.cfg.to;return Array.isArray(a)?a.filter(function(x){return typeof x==='string'&&x.trim()}):[]}
function all(){var es=C.entries(S.docs,KEY);return LF?es.filter(function(x){return x.depts.indexOf(LF)>=0||x.to.indexOf(LF)>=0}):es}

/* ---------- concept: wat je aan het typen was blijft staan als je naar een andere pagina gaat ---------- */
function draftGet(){try{return JSON.parse(sessionStorage.getItem('dv.lbDraft')||'null')||{}}catch(e){return {}}}
function draftSet(o){try{if(o)sessionStorage.setItem('dv.lbDraft',JSON.stringify(o));else sessionStorage.removeItem('dv.lbDraft')}catch(e){}}
function draftKeep(){
  var f=$('#lb-form');if(!f)return;
  var o={room:$('#lb-room').value,guest:$('#lb-guest').value,text:$('#lb-text').value,action:$('#lb-action').value,to:S.to,urgent:$('#lb-urgent').checked,depts:S.depts,solved:S.solved};
  draftSet(o.room||o.guest||o.text||o.action||o.to.length||o.urgent||o.depts.length||o.solved!==null?o:null);
}

/* ---------- formulier ---------- */
function toHtml(){
  var ns=names();if(!ns.length)return '';
  return '<div class="field"><span class="lb-lab" id="lb-to-l">Gericht aan <small>niets gekozen = voor iedereen</small></span><div class="lb-to" role="group" aria-labelledby="lb-to-l">'
    +ns.map(function(n){return '<button type="button" class="lb-chip" data-to="'+esc(n)+'" aria-pressed="'+(S.to.indexOf(n)>=0)+'">'+esc(n)+'</button>'}).join('')+'</div></div>';
}
function formHtml(){
  var d=draftGet();S.to=Array.isArray(d.to)?d.to.filter(function(n){return names().indexOf(n)>=0}):[];
  S.depts=LF?[LF]:Array.isArray(d.depts)?d.depts.filter(function(a){return afd().indexOf(a)>=0}):[];S.solved=typeof d.solved==='boolean'?d.solved:null;
  return '<form class="lb-form" id="lb-form" novalidate>'
    +'<div class="lb-row2"><div class="field"><label for="lb-room">Kamer</label><input class="input" id="lb-room" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="hotelgast" value="'+esc(d.room||'')+'"></div>'
    +'<div class="field"><label for="lb-guest">Naam gast</label><input class="input" id="lb-guest" autocomplete="off" maxlength="80" value="'+esc(d.guest||'')+'"></div></div>'
    +'<div class="field"><label for="lb-text">Probleem of opmerking</label><textarea class="input" id="lb-text" rows="3" maxlength="1500" placeholder="Wat is er gebeurd of gezegd?">'+esc(d.text||'')+'</textarea></div>'
    +'<div class="field"><label for="lb-action">Actie die nodig is of nodig is geweest</label><textarea class="input" id="lb-action" rows="2" maxlength="600" placeholder="Wat moet er nog gebeuren, of wat heb je al gedaan?">'+esc(d.action||'')+'</textarea></div>'
    +'<div class="field"><span class="lb-lab">Foto <small>optioneel, hooguit '+MAXFOTO+'</small></span><div class="lb-pics" id="lb-pics">'+picsHtml()+'</div></div>'
    +'<div class="field"><span class="lb-lab" id="lb-sol-l">Is het opgelost?</span><div class="lb-to" role="group" aria-labelledby="lb-sol-l">'
      +'<button type="button" class="lb-chip ok" data-solved="ja" aria-pressed="'+(S.solved===true)+'">Ja, opgelost</button><button type="button" class="lb-chip no" data-solved="nee" aria-pressed="'+(S.solved===false)+'">Nee, nog open</button></div></div>'
    +'<div class="field"><span class="lb-lab" id="lb-dept-l">Afdeling <small>'+(LF?'':'één of meer')+'</small></span><div class="lb-to" role="group" aria-labelledby="lb-dept-l" id="lb-deptbox">'+deptChips()+'</div></div>'
    +'<div id="lb-tobox">'+toHtml()+'</div>'
    +'<label class="lb-urgent"><input type="checkbox" id="lb-urgent"'+(d.urgent?' checked':'')+'><span><b>Dringend</b> <small>moet vandaag nog worden opgepakt</small></span></label>'
    +'<div class="field"><label for="lb-naam">Je naam</label><input class="input" id="lb-naam" autocomplete="name" maxlength="60" value="'+esc((ls('naam')||'').trim())+'"></div>'
    +'<p class="muted lb-hint">De tijd wordt automatisch genoteerd.</p>'
    +'<p class="gate-msg" id="lb-msg" role="alert" style="min-height:0"></p>'
    +'<button class="btn primary" type="submit" id="lb-save">Opslaan in het logboek</button></form>';
}
function msg(t){var m=$('#lb-msg');if(m)m.textContent=t}

/* ---------- foto's: verkleind in de browser (hooguit 800 px, jpeg), zodat een foto ± 50 kB is ---------- */
function picsHtml(){
  return S.pics.map(function(p,i){return '<span class="lb-pic"><img src="'+p.img+'" alt="Foto '+(i+1)+'"><button type="button" class="lb-picx" data-picdel="'+i+'" aria-label="Foto '+(i+1)+' weghalen">×</button></span>'}).join('')
    +(S.pics.length<MAXFOTO?'<label class="btn lb-addpic"><span aria-hidden="true">📷</span> <span>Foto toevoegen</span><input type="file" accept="image/*" class="vh lb-file"></label>':'');
}
function picsSync(){var b=$('#lb-pics');if(b)b.innerHTML=picsHtml()}
function shrink(file){
  return new Promise(function(res,rej){
    var url=URL.createObjectURL(file),im=new Image();
    im.onload=function(){
      var w=im.naturalWidth,h=im.naturalHeight,k=Math.min(1,FOTOPX/Math.max(w,h)),c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
      var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
      URL.revokeObjectURL(url);res({img:c.toDataURL('image/jpeg',FOTOQ),w:c.width,h:c.height});
    };
    im.onerror=function(){URL.revokeObjectURL(url);rej(new Error('geen foto'))};
    im.src=url;
  });
}
function addPics(input){
  var fs=[].slice.call(input.files||[]).filter(function(f){return /^image\//.test(f.type)||/\.(jpe?g|png|heic|webp)$/i.test(f.name)}).slice(0,MAXFOTO-S.pics.length);
  input.value='';if(!fs.length)return;
  msg('Foto verkleinen…');
  fs.reduce(function(p,f){return p.then(function(){return shrink(f).then(function(x){S.pics.push(x)})})},Promise.resolve())
    .then(function(){msg('');picsSync()},function(){msg('Deze foto kan niet worden gelezen. Probeer een andere.');picsSync()});
}
function fotoPath(x,i){return 'logfoto/'+x.doc.split('_')[0]+'_'+x.id+'-'+i}
function fotosHtml(x){
  if(!x.foto)return '';
  if(!S.showFoto[x.id])return '<button type="button" class="btn ghost lb-fotobtn" data-foto="'+esc(x.id)+'"><span aria-hidden="true">📷</span> '+(x.foto===1?'Foto bekijken':x.foto+' foto\'s bekijken')+'</button>';
  var h='<div class="lb-fotos">';
  for(var i=1;i<=x.foto;i++){var p=fotoPath(x,i),f=S.fotos[p],cap=x.fcap[i-1];
    /* een foto uit de kamercontrole heeft een bijschrift: bij welk punt hij hoort */
    if(cap)h+='<figure class="lb-fig">';
    h+=f&&f!=='busy'&&f!=='err'?'<button type="button" class="lb-thumb" data-big="'+esc(p)+'"><img src="'+f+'" alt="Foto '+i+' bij deze notitie"></button>'
      :'<span class="lb-thumb lb-wait" data-fp="'+esc(p)+'">'+(f==='err'?'Foto niet gevonden':'Laden…')+'</span>';
    if(cap)h+='<figcaption>'+esc(cap)+'</figcaption></figure>'}
  return h+'</div>';
}
function loadFotos(x){
  for(var i=1;i<=x.foto;i++)(function(p){
    if(S.fotos[p]&&S.fotos[p]!=='err')return;
    S.fotos[p]='busy';
    S.db.foto(p).then(function(d){S.fotos[p]=d&&d.img?d.img:'err';fotoFill(p)},function(){S.fotos[p]='err';fotoFill(p)});
  })(fotoPath(x,i));
}
/* de foto invullen zonder de lijst opnieuw te tekenen (iemand kan net een aanvulling typen) */
function fotoFill(p){
  if(!S.root)return;var f=S.fotos[p];
  [].forEach.call(S.root.querySelectorAll('[data-fp]'),function(el){
    if(el.getAttribute('data-fp')!==p)return;
    if(f==='err'){el.textContent='Foto niet gevonden';return}
    var b=document.createElement('button');b.type='button';b.className='lb-thumb';b.setAttribute('data-big',p);
    var im=document.createElement('img');im.src=f;im.alt='Foto bij deze notitie';b.appendChild(im);el.parentNode.replaceChild(b,el);
  });
}
function bigFoto(p){
  var f=S.fotos[p];if(!f||f==='busy'||f==='err')return;
  var o=document.createElement('div');o.className='lb-big';o.setAttribute('role','dialog');o.setAttribute('aria-label','Foto');
  o.innerHTML='<img alt="Foto bij de notitie"><button type="button" class="lb-x" aria-label="Foto sluiten">×</button>';
  o.querySelector('img').src=f;
  function close(){o.remove();document.removeEventListener('keydown',key,true)}
  function key(ev){if(ev.key==='Escape'){ev.stopPropagation();close()}}
  o.addEventListener('click',close);document.addEventListener('keydown',key,true);
  document.body.appendChild(o);o.querySelector('button').focus();
}
function saveNew(){
  var text=$('#lb-text').value.trim(),nf=$('#lb-naam'),nm=nf.value.trim(),btn=$('#lb-save');
  if(!text){msg('Vul in wat het probleem of de opmerking is.');$('#lb-text').focus();return}
  if(S.solved===null){msg('Kies of het is opgelost.');return}
  if(!S.depts.length){msg('Kies de afdeling.');return}
  S.depts.sort(function(p,q){return afd().indexOf(p)-afd().indexOf(q)});
  if(!nm){msg('Vul je naam in.');nf.focus();return}
  ls('naam',nm);
  var now=new Date(),id=newId(),e={},pics=S.pics.slice(),rec={foto:pics.length,t:now.toISOString(),dept:S.depts[0],depts:S.depts.slice(),solved:S.solved,room:$('#lb-room').value.trim(),guest:$('#lb-guest').value.trim(),text:text,action:$('#lb-action').value.trim(),to:S.to.slice(),urgent:$('#lb-urgent').checked&&!S.solved,by:nm};
  if(S.solved)rec.done={at:rec.t,by:nm,note:''};
  e[id]=rec;
  var path='logboek/'+KEY+'_'+ymd(now).slice(0,7),patch={page:KEY,e:e};
  if(!pics.length)delete rec.foto;
  btn.disabled=true;btn.textContent=pics.length?'Foto\'s opslaan…':'Opslaan…';msg('');
  /* eerst de foto's (elk een eigen document), dan pas de notitie */
  Promise.all(pics.map(function(p,i){var fp='logfoto/'+KEY+'_'+id+'-'+(i+1);S.fotos[fp]=p.img;return S.db.doc(fp).set({page:KEY,img:p.img,w:p.w,h:p.h})}))
  .then(function(){return S.db.doc(path).get()}).then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)}).then(function(){
    draftSet(null);S.to=[];S.depts=LF?[LF]:[];S.solved=null;S.pics=[];
    var box=$('#lb-formbox');if(box)box.innerHTML=formHtml();
    if(PAGE){S.formOpen=false;syncForm()}
    toast('Genoteerd in het logboek.');renderList(true);
  },function(){btn.disabled=false;btn.textContent='Opslaan in het logboek';msg('Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.')});
}

/* ---------- notities tonen ---------- */
function match(x){
  if(S.who&&x.to.indexOf(S.who)<0)return false;
  if(S.fdept&&x.depts.indexOf(S.fdept)<0)return false;
  if(!S.q)return true;
  var q=S.q.toLowerCase();
  return [x.room,x.guest,x.text,x.action,x.by,x.depts.join(' '),x.to.join(' ')].concat(x.f.map(function(f){return f.text+' '+f.by})).join(' ').toLowerCase().indexOf(q)>=0;
}
function inlineHtml(x){
  var k=S.inline.kind,lab={done:'Hoe is het opgelost? <small>optioneel</small>',f:'Aanvulling',reopen:'Waarom staat dit weer open? <small>optioneel</small>',del:'Reden van verwijderen <small>optioneel</small>'}[k];
  var go={done:'Opgelost',f:'Aanvulling opslaan',reopen:'Weer openzetten',del:'Verwijderen'}[k];
  return '<div class="lb-inline"><div class="field"><label for="lb-i-text">'+lab+'</label><textarea class="input" id="lb-i-text" rows="2" maxlength="800"></textarea></div>'
    +'<div class="field"><label for="lb-i-naam">Je naam</label><input class="input" id="lb-i-naam" autocomplete="name" maxlength="60" value="'+esc((ls('naam')||'').trim())+'"></div>'
    +'<p class="gate-msg" id="lb-i-msg" role="alert" style="min-height:0"></p>'
    +'<div class="lb-btns"><button type="button" class="btn '+(k==='del'?'danger':'primary')+'" data-act="go">'+go+'</button><button type="button" class="btn" data-act="cancel">Annuleren</button></div></div>';
}
function entryHtml(x,metDag){
  var who=[x.room?'Kamer '+x.room:'',x.guest].filter(Boolean).join(' · ');
  var pills=(x.ho?'<span class="pill">Overdracht '+esc(x.ho.slice(11,13)+':'+x.ho.slice(13,15))+'</span>':'')+(x.open&&x.urgent?'<span class="pill bad">Dringend</span>':'')+(x.open?'<span class="pill warn">Nog open</span>':x.done?'<span class="pill good">Opgelost</span>':'')
    +x.depts.map(function(d){return '<span class="pill">'+esc(d)+'</span>'}).join('')+(x.to.length?'<span class="pill">Voor '+esc(x.to.join(', '))+'</span>':'');
  var h='<article class="lb-e'+(x.open?(x.urgent?' urgent':' open'):x.done?' done':'')+'" data-id="'+esc(x.id)+'" data-doc="'+esc(x.doc)+'">'
    +'<div class="lb-top"><b class="lb-time">'+esc(metDag?dagTijd(x.t):tijd(x.t))+'</b>'+(who?'<span class="lb-who">'+esc(who)+'</span>':'')+'<span class="lb-pills">'+pills+'</span></div>'
    +'<p class="lb-text" translate="no">'+esc(x.text)+'</p>'
    +(x.action?'<p class="lb-act"><b>Actie:</b> '+esc(x.action)+'</p>':'')
    +fotosHtml(x)
    +'<p class="lb-meta">Genoteerd door '+esc(x.by||'onbekend')+'</p>';
  x.f.forEach(function(f){h+='<p class="lb-f"><b>'+esc(dagTijd(f.t)+' · '+f.by)+':</b> '+esc(f.text)+'</p>'});
  if(x.done)h+='<p class="lb-f lb-ok"><b>'+(x.done.at===x.t?'Bij het noteren al opgelost':'Opgelost door '+esc(x.done.by||'onbekend')+' op '+esc(dagTijd(x.done.at)))+(x.done.note?':':'')+'</b> '+esc(x.done.note||'')+'</p>';
  else if(x.reopen&&x.reopen.at)h+='<p class="lb-f"><b>Weer opengezet door '+esc(x.reopen.by||'onbekend')+' op '+esc(dagTijd(x.reopen.at))+(x.reopen.note?':':'')+'</b> '+esc(x.reopen.note||'')+'</p>';
  if(S.inline&&S.inline.id===x.id)h+=inlineHtml(x);
  else h+='<div class="lb-btns">'+(x.open?'<button type="button" class="btn" data-act="done">Opgelost</button>':'')
    +'<button type="button" class="btn ghost" data-act="f">Aanvulling</button>'
    +(x.done?'<button type="button" class="btn ghost" data-act="reopen">Weer openzetten</button>':'')
    +(MGMT?'<button type="button" class="btn ghost" data-act="del">Verwijderen</button>':'')+'</div>';
  return h+'</article>';
}
function byDay(list){
  var h='',cur='';
  list.forEach(function(x){var d=ymd(new Date(x.t));if(d!==cur){cur=d;h+='<h3 class="lb-day">'+esc(dag(x.t))+'</h3>'}h+=entryHtml(x,false)});
  return h;
}
function openFirst(a,b){return (b.urgent-a.urgent)||(a.t<b.t?-1:a.t>b.t?1:0)}
function listHtml(){
  if(!S.ready)return '<p class="muted">Logboek laden…</p>';
  var es=all().filter(match),since=C.since(new Date()),h='';
  var open=es.filter(function(x){return x.open}).sort(openFirst);
  if(!PAGE){
    var day=new Date(Date.now()-864e5).toISOString(),rest=es.filter(function(x){return !x.open&&x.t>=day});
    if(!open.length&&!rest.length)return '<p class="muted">Er staat niets open en er is de laatste 24 uur niets genoteerd.</p>';
    if(open.length)h+='<h3 class="lb-day">Nog open · '+open.length+'</h3>'+open.map(function(x){return entryHtml(x,true)}).join('');
    if(rest.length)h+='<h3 class="lb-day">Laatste 24 uur</h3>'+rest.map(function(x){return entryHtml(x,true)}).join('');
    return h;
  }
  if(S.filter==='alles'){
    var m=S.month||ymd(new Date()).slice(0,7),a=m.split('-'),inM=es.filter(function(x){return ymd(new Date(x.t)).slice(0,7)===m});
    h='<div class="lb-month"><button type="button" class="btn" data-m="-1" aria-label="Vorige maand">‹</button><b>'+MAAND[+a[1]-1]+' '+a[0]+'</b><button type="button" class="btn" data-m="1" aria-label="Volgende maand">›</button></div>';
    return h+(inM.length?byDay(inM):'<p class="muted">Geen notities in deze maand'+(S.q||S.who?' die bij je zoekopdracht passen':'')+'.</p>');
  }
  if(S.filter==='open')return open.length?open.map(function(x){return entryHtml(x,true)}).join(''):'<div class="note good">Er staat niets open.</div>';
  var fresh=es.filter(function(x){return !x.open&&x.t>=since});
  h='<div class="note '+(open.some(function(x){return x.urgent})?'bad':open.length?'warn':'good')+'" role="status"><b>'+(open.length?open.length+(open.length===1?' punt staat':' punten staan')+' nog open':'Er staat niets open')+'.</b> Sinds gisteren 07:00 '+(es.filter(function(x){return x.t>=since}).length)+' genoteerd.</div>';
  if(open.length)h+='<h3 class="lb-day">Nog open · '+open.length+'</h3>'+open.map(function(x){return entryHtml(x,true)}).join('');
  h+='<h3 class="lb-day">Overige notities sinds gisteren 07:00</h3>'+(fresh.length?fresh.map(function(x){return entryHtml(x,true)}).join(''):'<p class="muted">Geen andere notities.</p>');
  return h;
}
function renderList(force){
  var el=$('#lb-list');if(!el)return;
  /* niet verversen terwijl iemand een aanvulling of afhandeling typt */
  if(!force&&S.inline&&el.querySelector('.lb-inline'))return;
  el.innerHTML=listHtml();
  var b=$('.lb-badge');
  if(b){var st=C.state(S.docs,KEY,new Date());b.textContent=st.open||'';b.hidden=!st.open;b.classList.toggle('bad',st.urgent>0);
    var fab=$('#lb-fab');if(fab)fab.setAttribute('aria-label','Logboek'+(st.open?', '+st.open+' open':''))}
  if(S.inline){var f=$('#lb-i-text');if(f)f.focus()}
}
function find(id){return all().filter(function(x){return x.id===id})[0]}
function inlineSave(btn){
  var x=find(S.inline.id),k=S.inline.kind,txt=$('#lb-i-text').value.trim(),nf=$('#lb-i-naam'),nm=nf.value.trim(),m=$('#lb-i-msg');
  if(!x){S.inline=null;renderList(true);return}
  if(k==='f'&&!txt){m.textContent='Vul de aanvulling in.';$('#lb-i-text').focus();return}
  if(!nm){m.textContent='Vul je naam in.';nf.focus();return}
  ls('naam',nm);
  var now=new Date().toISOString(),p={};
  if(k==='done')p.done={at:now,by:nm,note:txt};
  else if(k==='reopen')p.reopen={at:now,by:nm,note:txt};
  else if(k==='del'){p.gone=now;p.goneBy=nm;p.goneNote=txt}
  else{p.f={};p.f[newId()]={t:now,by:nm,text:txt}}
  var e={};e[x.id]=p;btn.disabled=true;
  S.db.doc('logboek/'+x.doc).update({e:e}).then(function(){
    S.inline=null;renderList(true);
    toast({done:'Opgelost.',reopen:'Staat weer open.',del:'Notitie verwijderd.',f:'Aanvulling opgeslagen.'}[k]);
  },function(){btn.disabled=false;m.textContent='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.'});
}

/* ---------- gedeelde bediening ---------- */
function onClick(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.hasAttribute('data-to')){
    var n=el.getAttribute('data-to'),i=S.to.indexOf(n);if(i>=0)S.to.splice(i,1);else S.to.push(n);
    el.setAttribute('aria-pressed',String(i<0));draftKeep();return;
  }
  if(el.hasAttribute('data-dept')){
    if(LF)return;
    var dn=el.getAttribute('data-dept'),di=S.depts.indexOf(dn);if(di>=0)S.depts.splice(di,1);else S.depts.push(dn);
    el.setAttribute('aria-pressed',String(di<0));msg('');draftKeep();return;
  }
  if(el.hasAttribute('data-solved')){
    S.solved=el.getAttribute('data-solved')==='ja';
    [].forEach.call(el.parentNode.children,function(b){b.setAttribute('aria-pressed',String(b===el))});msg('');draftKeep();return;
  }
  if(el.hasAttribute('data-picdel')){S.pics.splice(+el.getAttribute('data-picdel'),1);picsSync();return}
  if(el.hasAttribute('data-foto')){var fx=find(el.getAttribute('data-foto'));if(fx){S.showFoto[fx.id]=true;loadFotos(fx);var w=document.createElement('div');w.innerHTML=fotosHtml(fx);el.parentNode.replaceChild(w.firstChild,el)}return}
  if(el.hasAttribute('data-big')){bigFoto(el.getAttribute('data-big'));return}
  var act=el.getAttribute('data-act');
  if(act==='cancel'){S.inline=null;renderList(true);return}
  if(act==='go'){inlineSave(el);return}
  if(act){var art=el.closest('.lb-e');if(art){S.inline={id:art.getAttribute('data-id'),kind:act};renderList(true)}return}
  if(el.hasAttribute('data-m')){
    var a=(S.month||ymd(new Date()).slice(0,7)).split('-'),d=new Date(+a[0],+a[1]-1+ +el.getAttribute('data-m'),1,12);
    S.month=ymd(d).slice(0,7);renderList(true);return;
  }
  if(el.hasAttribute('data-f')){
    S.filter=el.getAttribute('data-f');S.inline=null;
    [].forEach.call(S.root.querySelectorAll('[data-f]'),function(b){b.setAttribute('aria-pressed',String(b===el))});
    renderList(true);return;
  }
  if(el.id==='lb-new'){S.formOpen=!S.formOpen;syncForm();if(S.formOpen){var t=$('#lb-text');if(t)t.focus()}return}
  if(el.id==='lb-print'){window.print();return}
  if(el.id==='lb-fab'){toggle(!S.open);return}
  if(el.id==='lb-x'){toggle(false)}
}
function bind(){
  S.root.addEventListener('click',onClick);
  S.root.addEventListener('submit',function(ev){if(ev.target.id==='lb-form'){ev.preventDefault();saveNew()}});
  S.root.addEventListener('input',function(ev){
    if(ev.target.id==='lb-q'){S.q=ev.target.value.trim();renderList(true);return}
    if(ev.target.closest('#lb-form'))draftKeep();
  });
  S.root.addEventListener('change',function(ev){
    if(ev.target.id==='lb-who'){S.who=ev.target.value;renderList(true)}
    else if(ev.target.id==='lb-dept'){S.fdept=ev.target.value;renderList(true)}
    else if(ev.target.id==='lb-urgent')draftKeep();
    else if(ev.target.classList.contains('lb-file'))addPics(ev.target);
  });
}
function deptChips(){return afd().map(function(a){return '<button type="button" class="lb-chip" data-dept="'+esc(a)+'" aria-pressed="'+(S.depts.indexOf(a)>=0)+'">'+esc(a)+'</button>'}).join('')}
function deptOpts(){return '<option value="">Afdeling: alle</option>'+afd().map(function(a){return '<option'+(S.fdept===a?' selected':'')+'>'+esc(a)+'</option>'}).join('')}
function whoHtml(){
  var ns=names();
  return '<option value="">Gericht aan: alle</option>'+ns.map(function(n){return '<option'+(S.who===n?' selected':'')+'>'+esc(n)+'</option>'}).join('');
}
/* de namen bij "Gericht aan" komen uit de database en kunnen later binnenkomen dan de pagina */
function syncNames(){
  var box=$('#lb-tobox');if(box)box.innerHTML=toHtml();
  var w=$('#lb-who');if(w){w.innerHTML=whoHtml();w.hidden=!names().length}
  /* de afdelingen kunnen ook later binnenkomen of door Admin zijn aangepast */
  var db=$('#lb-deptbox');if(db)db.innerHTML=deptChips();
  var fd=$('#lb-dept');if(fd)fd.innerHTML=deptOpts();
}

/* ---------- de pagina (logboek/?p=<plek>) ---------- */
function syncForm(){
  var box=$('#lb-formbox'),b=$('#lb-new');if(!box)return;
  box.hidden=!S.formOpen;if(b){b.textContent=S.formOpen?'Sluiten':'Nieuwe notitie';b.setAttribute('aria-expanded',String(S.formOpen))}
}
function buildPage(){
  S.root=view;
  var d=draftGet();S.formOpen=!!(d.text||d.action||d.room||d.guest||(d.depts&&d.depts.length)||typeof d.solved==='boolean');
  view.innerHTML='<section class="stack lb-page"><div class="lb-head"><div><h2>Logboek</h2><span class="muted">Belangrijke opmerkingen van gasten en collega\'s, met de actie en of het is opgelost.</span></div>'
    +'<button type="button" class="btn primary" id="lb-new" aria-controls="lb-formbox">Nieuwe notitie</button></div>'
    +'<div class="card" id="lb-formbox" hidden>'+formHtml()+'</div>'
    +'<div class="lb-tools"><div class="seg soft" role="group" aria-label="Wat wil je zien"><button type="button" data-f="ochtend" aria-pressed="false">Overzicht</button><button type="button" data-f="open" aria-pressed="true">Nog open</button><button type="button" data-f="alles" aria-pressed="false">Alles</button></div>'
    +'<select class="input" id="lb-who" aria-label="Gericht aan" hidden>'+whoHtml()+'</select>'
    +'<select class="input" id="lb-dept" aria-label="Afdeling">'+deptOpts()+'</select>'
    +'<input class="input" id="lb-q" type="search" placeholder="Zoek op kamer, naam of tekst" aria-label="Zoeken in het logboek">'
    +'<button type="button" class="btn" id="lb-print">Afdrukken</button></div>'
    +'<div id="lb-list" class="lb-list"></div></section>';
  bind();syncForm();syncNames();renderList(true);
}

/* ---------- de knop rechtsonder (alle andere pagina's van de receptie) ---------- */
function toggle(on){
  S.open=on;var p=$('.lb-panel'),fab=$('#lb-fab');
  p.hidden=!on;fab.setAttribute('aria-expanded',String(on));S.root.classList.toggle('is-open',on);
  if(on){var box=$('#lb-formbox');if(!box.firstChild)box.innerHTML=formHtml();syncNames();renderList(true);var t=$('#lb-text');if(t)t.focus()}
  else{S.inline=null;fab.focus()}
}
function buildWidget(){
  var w=document.createElement('div');w.className='lb-w';S.root=w;
  w.innerHTML='<button type="button" class="lb-fab" id="lb-fab" aria-expanded="false" aria-controls="lb-panel"><span class="lb-ico" aria-hidden="true"></span>Logboek<span class="lb-badge" hidden></span></button>'
    +'<section class="lb-panel" id="lb-panel" role="dialog" aria-label="Logboek" hidden><header class="lb-ph"><h2>Logboek</h2><a href="'+ROOT+'logboek/?p='+(SES.mgmt?KEY:SES.plek)+'">Hele logboek</a><button type="button" class="lb-x" id="lb-x" aria-label="Logboek sluiten">×</button></header>'
    +'<div class="lb-body"><div id="lb-formbox"></div><div id="lb-list" class="lb-list"></div></div></section>';
  document.body.appendChild(w);
  bind();
  w.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&S.open){ev.stopPropagation();toggle(false)}});
  renderList(true);
}

if(PAGE)buildPage();else buildWidget();
window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.doc('logboek/'+KEY).onSnapshot(function(s){S.cfg=s.exists?s.data():null;syncNames()});
  db.collection('logboek').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready=true;renderList(false);
  });
  /* het overzicht schuift mee met de klok */
  setInterval(function(){if(!document.hidden)renderList(false)},300000);
});
})();
