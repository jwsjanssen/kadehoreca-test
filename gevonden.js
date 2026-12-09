/* Gevonden voorwerpen (receptie FLOATS), 9 december 2026.
   gevonden/?p=<plek>  (data-module="gevonden")  wat er is gevonden, waar het nu ligt en wat ermee is gebeurd.
   Gegevens (zie backend.js en supabase/gevonden.sql):
     gevonden/<plek>_<JJJJ-MM>   voorwerpen, in de maand van registreren:
        {page, v:{<id>:{t,d,wat,waar,kamer,gast,opg,waarde,foto,by,
                        t = wanneer geregistreerd, d = datum gevonden (JJJJ-MM-DD); waar = Kamer, Restaurant, …; opg = waar het
                        is opgeborgen; waarde = waardevol (in de kluis); foto = aantal foto's in logfoto/<plek>_<id>-<nr>
                        st:'bewaard'|'opgehaald'|'opgestuurd'|'weg', af:{at,by,note}   afgehandeld (opgehaald, opgestuurd, weggedaan)
                        gone,goneBy}}}   verwijderd, alleen door management
   Na de bewaartermijn (TERMIJN maanden na de datum van vinden) staat een voorwerp bij "Over de termijn": opruimen of
   aan een goed doel geven. De startpagina van de receptie telt wat er in bewaring is en wat over de termijn is. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null;
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES){view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.gevonden});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Deze afdeling houdt geen gevonden voorwerpen bij.</p></div>';return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt;

var TERMIJN=3;   /* bewaartermijn in maanden */
var WAAR=['Kamer','Restaurant','Bar','Lobby','Terras','Overig'];
var AF={opgehaald:['Opgehaald','Opgehaald door de gast','Wie heeft het opgehaald?','Bijvoorbeeld: de gast zelf, of iemand namens de gast'],
        opgestuurd:['Opgestuurd','Opgestuurd','Waarheen en met welk trackingnummer?','Bijvoorbeeld: PostNL, trackingnummer …'],
        weg:['Weggedaan','Weggedaan','Weggegooid, of aan welk goed doel gegeven?','Bijvoorbeeld: kledingbak, Leger des Heils']};
var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var MAXFOTO=3,FOTOPX=800,FOTOQ=0.6;
var S={db:null,docs:{},fotos:{},show:{},pics:[],ready:false,filter:/termijn/.test(location.hash)?'termijn':'bewaard',q:'',form:false,waar:'',act:null,del:null,busy:false,pend:false};
var toastT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function today(){return ymd(new Date())}
function toDate(s){var a=String(s).split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function dayLabel(s){if(!s)return '';var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():'')}
function dagen(s){return Math.max(0,Math.round((toDate(today())-toDate(s))/864e5))}
function grens(){var d=toDate(today());d.setMonth(d.getMonth()-TERMIJN);return ymd(d)}
function n(x,een,meer){return x+' '+(x===1?een:meer)}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function newId(){return 'g'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function naam(){return (SES.naam||ls('naam')||'').trim()}
function toast(msg){var t=$('#toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function put(path,patch){return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)})}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---------- gegevens ---------- */
function items(){
  var out=[];
  Object.keys(S.docs).forEach(function(doc){
    var v=(S.docs[doc]||{}).v||{};
    Object.keys(v).forEach(function(id){
      var x=v[id];if(!x||typeof x!=='object'||x.gone||!x.wat)return;
      out.push({id:id,doc:doc,t:x.t||'',d:/^\d{4}-\d{2}-\d{2}$/.test(x.d||'')?x.d:String(x.t||'').slice(0,10),wat:x.wat,waar:x.waar||'',kamer:x.kamer||'',gast:x.gast||'',opg:x.opg||'',
        waarde:!!x.waarde,foto:x.foto>0?Math.min(+x.foto,MAXFOTO):0,by:x.by||'',st:AF[x.st]?x.st:'bewaard',af:x.af&&x.af.at?x.af:null});
    });
  });
  return out.sort(function(a,b){return a.d<b.d?1:a.d>b.d?-1:a.t<b.t?1:-1});
}
function over(x){return x.st==='bewaard'&&x.d<=grens()}
function filtered(all){
  var q=S.q.toLowerCase();
  return all.filter(function(x){
    if(S.filter==='bewaard'&&x.st!=='bewaard')return false;
    if(S.filter==='termijn'&&!over(x))return false;
    if(S.filter==='af'&&x.st==='bewaard')return false;
    if(!q)return true;
    return [x.wat,x.kamer?'kamer '+x.kamer:'',x.gast,x.opg,x.waar,x.af?x.af.note:''].join(' ').toLowerCase().indexOf(q)>=0;
  });
}

/* ---------- formulier: nieuw voorwerp ---------- */
function formHtml(){
  var w=S.waar;
  return '<form class="gv-form" id="gv-form" novalidate>'
    +'<div class="field"><label for="gv-wat">Wat is er gevonden?</label><input class="input" id="gv-wat" maxlength="120" autocomplete="off" placeholder="Bijvoorbeeld: zwarte oplader, zilveren ring, blauwe trui"></div>'
    +'<div class="field"><span class="lb-lab" id="gv-waar-l">Waar gevonden?</span><div class="lb-to" role="group" aria-labelledby="gv-waar-l">'
      +WAAR.map(function(a){return '<button type="button" class="lb-chip" data-waar="'+a+'" aria-pressed="'+(w===a)+'">'+a+'</button>'}).join('')+'</div></div>'
    +'<div class="gv-row2"><div class="field"'+(w==='Kamer'?'':' hidden')+' id="gv-kamerbox"><label for="gv-kamer">Kamernummer</label><input class="input" id="gv-kamer" inputmode="numeric" maxlength="10" autocomplete="off"></div>'
    +'<div class="field"><label for="gv-d">Datum gevonden</label><input class="input" type="date" id="gv-d" max="'+today()+'" value="'+today()+'"></div></div>'
    +'<div class="field"><label for="gv-gast">Van wie is het? <small>als je het weet: naam gast</small></label><input class="input" id="gv-gast" maxlength="80" autocomplete="off"></div>'
    +'<div class="field"><label for="gv-opg">Waar ligt het nu?</label><input class="input" id="gv-opg" maxlength="80" autocomplete="off" placeholder="Bijvoorbeeld: kast achter de receptie, bak 2" value="'+esc(ls('gvOpg')||'')+'"></div>'
    +'<label class="lb-urgent"><input type="checkbox" id="gv-waarde"><span><b>Waardevol</b> <small>sieraden, geld, telefoon, laptop, paspoort: leg het in de kluis</small></span></label>'
    +'<div class="field"><span class="lb-lab">Foto <small>optioneel, hooguit '+MAXFOTO+'</small></span><div class="lb-pics" id="gv-pics">'+picsHtml()+'</div></div>'
    +(SES.naam?'':'<div class="field"><label for="gv-naam">Je naam</label><input class="input" id="gv-naam" autocomplete="name" maxlength="60" value="'+esc(naam())+'"></div>')
    +'<p class="gate-msg" id="gv-msg" role="alert" style="min-height:0"></p>'
    +'<button class="btn primary" type="submit" id="gv-save">Opslaan</button></form>';
}
function msg(t){var m=$('#gv-msg');if(m)m.textContent=t}
function picsHtml(){
  return S.pics.map(function(p,i){return '<span class="lb-pic"><img src="'+p.img+'" alt="Foto '+(i+1)+'"><button type="button" class="lb-picx" data-picdel="'+i+'" aria-label="Foto '+(i+1)+' weghalen">×</button></span>'}).join('')
    +(S.pics.length<MAXFOTO?'<label class="btn lb-addpic"><span aria-hidden="true">📷</span> <span>Foto toevoegen</span><input type="file" accept="image/*" class="vh gv-file"></label>':'');
}
function picsSync(){var b=$('#gv-pics');if(b)b.innerHTML=picsHtml()}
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
function saveNew(){
  var wat=$('#gv-wat').value.trim(),d=$('#gv-d').value,opg=$('#gv-opg').value.trim(),nf=$('#gv-naam'),by=SES.naam||(nf?nf.value.trim():'');
  if(!wat){msg('Vul in wat er is gevonden.');$('#gv-wat').focus();return}
  if(!S.waar){msg('Kies waar het is gevonden.');return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>today()){msg('Kies de datum waarop het is gevonden.');$('#gv-d').focus();return}
  if(!opg){msg('Vul in waar het nu ligt, zodat een collega het terugvindt.');$('#gv-opg').focus();return}
  if(!by){msg('Vul je naam in.');nf.focus();return}
  if(!SES.naam)ls('naam',by);
  ls('gvOpg',opg);
  var now=new Date(),id=newId(),pics=S.pics.slice(),rec={t:now.toISOString(),d:d,wat:wat,waar:S.waar,kamer:S.waar==='Kamer'?$('#gv-kamer').value.trim():'',gast:$('#gv-gast').value.trim(),
    opg:opg,waarde:$('#gv-waarde').checked,by:by,st:'bewaard'};
  if(pics.length)rec.foto=pics.length;
  var v={};v[id]=rec;
  var btn=$('#gv-save');btn.disabled=true;btn.textContent=pics.length?'Foto\'s opslaan…':'Opslaan…';msg('');
  Promise.all(pics.map(function(p,i){var fp='logfoto/'+KEY+'_'+id+'-'+(i+1);S.fotos[fp]=p.img;return S.db.doc(fp).set({page:KEY,img:p.img,w:p.w,h:p.h})}))
  .then(function(){return put('gevonden/'+KEY+'_'+ymd(now).slice(0,7),{page:KEY,v:v})}).then(function(){
    S.pics=[];S.waar='';S.form=false;S.filter='bewaard';$('#gv-formbox').innerHTML=formHtml();syncForm();syncSeg();
    toast(rec.waarde?'Opgeslagen. Vergeet niet: waardevol, dus in de kluis.':'Opgeslagen bij de gevonden voorwerpen.');renderList(true);
  },function(){btn.disabled=false;btn.textContent='Opslaan';msg(FOUT)});
}

/* ---------- de lijst ---------- */
function fotoPath(x,i){return 'logfoto/'+KEY+'_'+x.id+'-'+i}
function fotosHtml(x){
  if(!x.foto)return '';
  if(!S.show[x.id])return '<button type="button" class="btn ghost lb-fotobtn" data-foto="'+esc(x.id)+'"><span aria-hidden="true">📷</span> '+(x.foto===1?'Foto bekijken':x.foto+' foto\'s bekijken')+'</button>';
  var h='<div class="lb-fotos">';
  for(var i=1;i<=x.foto;i++){var p=fotoPath(x,i),f=S.fotos[p];
    h+=f&&f!=='busy'&&f!=='err'?'<button type="button" class="lb-thumb" data-big="'+esc(p)+'"><img src="'+f+'" alt="Foto '+i+' van het voorwerp"></button>'
      :'<span class="lb-thumb lb-wait" data-fp="'+esc(p)+'">'+(f==='err'?'Foto niet gevonden':'Laden…')+'</span>'}
  return h+'</div>';
}
function loadFotos(x){
  for(var i=1;i<=x.foto;i++)(function(p){
    if(S.fotos[p]&&S.fotos[p]!=='err')return;
    S.fotos[p]='busy';
    S.db.foto(p).then(function(d){S.fotos[p]=d&&d.img?d.img:'err';renderList(true)},function(){S.fotos[p]='err';renderList(true)});
  })(fotoPath(x,i));
}
function bigFoto(p){
  var f=S.fotos[p];if(!f||f==='busy'||f==='err')return;
  var o=document.createElement('div');o.className='lb-big';o.setAttribute('role','dialog');o.setAttribute('aria-label','Foto');
  o.innerHTML='<img alt="Foto van het voorwerp"><button type="button" class="lb-x" aria-label="Foto sluiten">×</button>';
  o.querySelector('img').src=f;
  function close(){o.remove();document.removeEventListener('keydown',key,true)}
  function key(ev){if(ev.key==='Escape'){ev.stopPropagation();close()}}
  o.addEventListener('click',close);document.addEventListener('keydown',key,true);
  document.body.appendChild(o);o.querySelector('button').focus();
}
function stPill(x){
  if(x.st==='bewaard')return over(x)?'<span class="pill bad">Over de termijn · '+dagen(x.d)+' dagen</span>':'<span class="pill">'+(dagen(x.d)?'In bewaring · '+n(dagen(x.d),'dag','dagen'):'Vandaag gevonden')+'</span>';
  return '<span class="pill good">'+esc(AF[x.st][0])+'</span>';
}
function actHtml(x){
  var a=AF[S.act.kind];
  return '<form class="gv-act" data-actform="'+esc(x.id)+'" novalidate><b>'+esc(a[1])+'</b>'
    +'<label class="vh" for="gv-note">'+esc(a[2])+'</label><span class="muted gv-q">'+esc(a[2])+'</span>'
    +'<input class="input" id="gv-note" maxlength="200" autocomplete="off" placeholder="'+esc(a[3])+'" value="'+esc(S.act.note||'')+'">'
    +(SES.naam?'':'<label class="gv-naam"><span>Je naam</span><input class="input" id="gv-anaam" autocomplete="name" maxlength="60" value="'+esc(S.act.naam!=null?S.act.naam:naam())+'"></label>')
    +'<p class="gate-msg" role="alert" style="min-height:0">'+esc(S.act.msg||'')+'</p>'
    +'<div class="lb-btns"><button type="submit" class="btn primary"'+(S.busy?' disabled':'')+'>Opslaan</button><button type="button" class="btn" data-actx>Annuleren</button></div></form>';
}
function itemHtml(x){
  var waar=x.waar==='Kamer'&&x.kamer?'kamer '+x.kamer:x.waar.toLowerCase();
  var h='<article class="gv-e st-'+x.st+(over(x)?' over':'')+'" data-id="'+esc(x.id)+'">'
    +'<div class="gv-top"><b class="gv-wat" translate="no">'+esc(x.wat)+'</b><span class="lb-pills">'+(x.waarde&&x.st==='bewaard'?'<span class="pill warn">Waardevol · kluis</span>':'')+stPill(x)+'</span></div>'
    +'<p class="gv-meta"><span>Gevonden '+esc(dayLabel(x.d))+'</span> · <span>'+esc(waar)+'</span>'+(x.by?' · <span>door</span> '+nm(x.by):'')+'</p>'
    +(x.st==='bewaard'?'<p class="gv-opg"><b>Ligt in:</b> '+nm(x.opg)+'</p>':'')
    +(x.gast?'<p class="gv-opg"><b>Van:</b> '+nm(x.gast)+'</p>':'')
    +fotosHtml(x);
  if(x.af)h+='<p class="lb-f lb-ok"><b>'+esc(AF[x.st][0])+' op '+esc(dayLabel(x.af.at.slice(0,10)))+' door '+nm(x.af.by||'onbekend')+(x.af.note?':':'')+'</b> '+(x.af.note?nm(x.af.note):'')+'</p>';
  if(S.act&&S.act.id===x.id)h+=actHtml(x);
  else{
    h+='<div class="lb-btns gv-btns">';
    if(x.st==='bewaard')h+='<button type="button" class="btn" data-act="opgehaald">Opgehaald</button><button type="button" class="btn" data-act="opgestuurd">Opgestuurd</button><button type="button" class="btn'+(over(x)?' primary':'')+'" data-act="weg">Weggedaan</button>';
    else h+='<button type="button" class="btn ghost" data-undo>Toch nog in bewaring</button>';
    if(MGMT)h+='<button type="button" class="btn ghost danger" data-del>'+(S.del===x.id?'Zeker? Tik nog eens':'Verwijderen')+'</button>';
    h+='</div>';
  }
  return h+'</article>';
}
function syncSeg(){
  var all=items(),c={bewaard:0,termijn:0,af:0,alle:all.length};
  all.forEach(function(x){if(x.st==='bewaard')c.bewaard++;else c.af++;if(over(x))c.termijn++});
  [].forEach.call(view.querySelectorAll('[data-f]'),function(b){
    var f=b.getAttribute('data-f');b.setAttribute('aria-pressed',String(f===S.filter));
    var s=b.querySelector('small');if(s)s.textContent=c[f];
    if(f==='termijn')b.hidden=!c.termijn&&S.filter!=='termijn';
  });
}
function renderList(force){
  var box=$('#gv-list');if(!box)return;
  /* niet opnieuw tekenen terwijl iemand in de lijst iets typt */
  var ae=document.activeElement;
  if(!force&&ae&&box.contains(ae)&&/INPUT|TEXTAREA/.test(ae.tagName)){S.pend=true;return}
  S.pend=false;
  if(!S.ready){box.innerHTML='<p class="muted">Laden…</p>';return}
  syncSeg();
  var all=items(),L=filtered(all);
  if(!L.length){
    box.innerHTML='<div class="empty"><h3>'+(S.q?'Niets gevonden':S.filter==='bewaard'?'Niets in bewaring':S.filter==='termijn'?'Niets over de termijn':S.filter==='af'?'Nog niets afgehandeld':'Nog geen gevonden voorwerpen')+'</h3>'
      +'<p>'+(S.q?'Probeer een ander woord.':S.filter==='bewaard'?'Alles wat is gevonden, is opgehaald, opgestuurd of weggedaan.':'Tik op Nieuw voorwerp om iets te registreren.')+'</p></div>';
    return;
  }
  box.innerHTML=(S.filter==='termijn'?'<p class="note warn">Deze voorwerpen liggen langer dan '+TERMIJN+' maanden. Gooi ze weg of geef ze aan een goed doel, en tik dan op Weggedaan.</p>':'')
    +L.map(itemHtml).join('');
}

/* ---------- pagina ---------- */
function syncForm(){
  var box=$('#gv-formbox'),b=$('#gv-new');
  box.hidden=!S.form;b.textContent=S.form?'Sluiten':'Nieuw voorwerp';b.setAttribute('aria-expanded',String(S.form));
}
function build(){
  view.innerHTML='<section class="stack gv"><div class="lb-head"><div><h2>Gevonden voorwerpen</h2><span class="muted">Wat er is gevonden, waar het nu ligt en wat ermee is gebeurd. Bewaartermijn: '+TERMIJN+' maanden.</span></div>'
    +'<button type="button" class="btn primary" id="gv-new" aria-controls="gv-formbox">Nieuw voorwerp</button></div>'
    +'<div class="card" id="gv-formbox" hidden>'+formHtml()+'</div>'
    +'<div class="lb-tools"><div class="seg soft" role="group" aria-label="Wat wil je zien">'
      +'<button type="button" data-f="bewaard" aria-pressed="true">In bewaring <small></small></button>'
      +'<button type="button" data-f="termijn" aria-pressed="false" hidden>Over de termijn <small></small></button>'
      +'<button type="button" data-f="af" aria-pressed="false">Afgehandeld <small></small></button>'
      +'<button type="button" data-f="alle" aria-pressed="false">Alles</button></div>'
    +'<input class="input" id="gv-q" type="search" placeholder="Zoek op voorwerp, kamer of naam" aria-label="Zoeken in gevonden voorwerpen"></div>'
    +'<div id="gv-list" class="gv-list"></div></section>';
  syncForm();renderList(true);
}
function find(id){return items().filter(function(x){return x.id===id})[0]}
function patch(x,o){var v={};v[x.id]=o;return put('gevonden/'+x.doc,{page:KEY,v:v})}
function saveAct(x){
  var nf=$('#gv-anaam'),by=SES.naam||(nf?nf.value.trim():''),note=($('#gv-note')||{}).value||'';
  S.act.note=note;if(nf)S.act.naam=nf.value;
  if(!by){S.act.msg='Vul je naam in.';renderList(true);var f=$('#gv-anaam');if(f)f.focus();return}
  if(!SES.naam)ls('naam',by);
  var kind=S.act.kind;S.busy=true;S.act.msg='';renderList(true);
  patch(x,{st:kind,af:{at:new Date().toISOString(),by:by,note:note.trim()}}).then(function(){
    S.busy=false;S.act=null;renderList(true);toast(AF[kind][0]+': '+x.wat);
  },function(){S.busy=false;S.act.msg=FOUT;renderList(true)});
}
view.addEventListener('click',function(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.id==='gv-new'){S.form=!S.form;syncForm();if(S.form)$('#gv-wat').focus();return}
  if(el.hasAttribute('data-waar')){S.waar=el.getAttribute('data-waar');
    [].forEach.call(view.querySelectorAll('[data-waar]'),function(b){b.setAttribute('aria-pressed',String(b===el))});
    $('#gv-kamerbox').hidden=S.waar!=='Kamer';if(S.waar==='Kamer')$('#gv-kamer').focus();return}
  if(el.hasAttribute('data-picdel')){S.pics.splice(+el.getAttribute('data-picdel'),1);picsSync();return}
  if(el.hasAttribute('data-f')){S.filter=el.getAttribute('data-f');S.act=null;S.del=null;renderList(true);return}
  if(el.hasAttribute('data-big')){bigFoto(el.getAttribute('data-big'));return}
  var art=el.closest('[data-id]'),x=art&&find(art.getAttribute('data-id'));if(!x)return;
  if(el.hasAttribute('data-foto')){S.show[x.id]=true;loadFotos(x);renderList(true);return}
  if(el.hasAttribute('data-act')){S.act={id:x.id,kind:el.getAttribute('data-act'),note:'',msg:''};S.del=null;renderList(true);var f=$('#gv-note');if(f)f.focus();return}
  if(el.hasAttribute('data-actx')){S.act=null;renderList(true);return}
  if(el.hasAttribute('data-undo')){patch(x,{st:'bewaard',af:null}).then(function(){toast('Weer in bewaring: '+x.wat);renderList(true)},function(){toast(FOUT)});return}
  if(el.hasAttribute('data-del')){
    if(S.del!==x.id){S.del=x.id;renderList(true);return}
    S.del=null;patch(x,{gone:new Date().toISOString(),goneBy:naam()||SES.label}).then(function(){toast('Verwijderd.');renderList(true)},function(){toast(FOUT)});
  }
});
view.addEventListener('submit',function(ev){
  ev.preventDefault();
  if(ev.target.id==='gv-form'){saveNew();return}
  var id=ev.target.getAttribute('data-actform'),x=id&&find(id);
  if(x&&S.act&&!S.busy)saveAct(x);
});
view.addEventListener('input',function(ev){
  if(ev.target.id==='gv-q'){S.q=ev.target.value.trim();renderList(true);return}
  if(ev.target.id==='gv-note'&&S.act)S.act.note=ev.target.value;
  if(ev.target.id==='gv-anaam'&&S.act)S.act.naam=ev.target.value;
});
view.addEventListener('change',function(ev){if(ev.target.classList.contains('gv-file'))addPics(ev.target)});
view.addEventListener('focusout',function(){setTimeout(function(){if(S.pend)renderList(false)},0)});

build();
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('gevonden').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready=true;renderList(false);
  });
});
})();
