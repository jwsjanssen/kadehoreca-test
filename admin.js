/* Medewerkers en codes (alleen ADMIN). Eén lijst met namen, per naam de afdelingen; elke medewerker heeft een eigen code
   (4 tot 6 cijfers) en één of meer afdelingen. Met die code logt iemand in en is de naam meteen bekend.
   De codes staan alleen als hash in de database (voorraad_medewerkers); hier zie je een code alleen op het
   moment dat je hem maakt. Oude afdelingscodes blijven werken tot je ze hier uitzet. Zie supabase/medewerkers.sql. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,view=document.getElementById('view');
if(!SES||!SES.admin){view.innerHTML='';return}
var PLEKKEN=window.DV_PLEKKEN||[],BEHEER=window.DV_BEHEER||{},INDELING=window.DV_INDELING||[];
var S={q:'',f:'',api:null,list:null,err:false,edit:null,busy:false,db:null,lb:{},lbReady:false};
var LOGS=PLEKKEN.filter(function(p){return p.log}),LB=window.DV_LOGBOEK||{};
var toastT;
function $(s,r){return (r||document).querySelector(s)}
function $all(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function toast(m){var t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function area(k){if(k==='management')return 'Admin';if(BEHEER[k])return 'Management';var p=PLEKKEN.filter(function(x){return x.key===k})[0];return p?p.area:k}
function full(k){
  if(k==='management')return 'Admin';
  var r=k;INDELING.forEach(function(L){L.groepen.forEach(function(g){if(g.items.indexOf(k)>=0)r=L.loc+(g.label?' · '+g.label:'')+' · '+area(k)})});return r;
}
/* alle afdelingen in de volgorde van het inlogscherm, met ADMIN als laatste */
function nodes(){var o=[];INDELING.forEach(function(L){L.groepen.forEach(function(g){o.push({head:L.loc+(g.label?' · '+g.label:''),items:g.items})})});o.push({head:'Admin',items:['management']});return o}
function newCode(){var a=new Uint32Array(1);crypto.getRandomValues(a);return String(1000+a[0]%9000)}

function load(){
  S.api.call('lijst').then(function(d){S.list=d||{medewerkers:[],afdelingscodes:[]};S.err=false;render()},function(){S.err=true;render()});
}
function render(){
  if(S.err){view.innerHTML='<div class="empty"><h3>Laden lukt niet</h3><p>Controleer je internetverbinding en probeer het opnieuw.</p><button type="button" class="btn" data-go="reload">Opnieuw</button></div>';return}
  if(!S.list){view.innerHTML='<div class="empty"><h3>Medewerkers laden…</h3><p>De medewerkers en hun afdelingen worden opgehaald.</p></div>';return}
  var n=(S.list.medewerkers||[]).filter(function(m){return m.actief}).length;
  var h='<section class="stack"><div class="spread mw-head"><div><h2>Medewerkers en codes</h2><p class="muted"><span>Iedereen logt in met een eigen code; de naam is dan meteen bekend.</span> <span>'+n+' actieve medewerkers.</span></p></div>'
    +'<button type="button" class="btn primary" data-new="">Medewerker toevoegen</button></div>';
  var old=(S.list.afdelingscodes||[]).filter(function(k){return k!=='management'});
  if(old.length)h+='<div class="note"><span>De oude afdelingscodes werken nog bij '+old.length+' afdelingen.</span> <span>Zet ze per afdeling uit zodra iedereen daar een eigen code heeft.</span></div>';
  /* één lijst met namen; per naam de afdelingen, gegroepeerd per locatie (Jan Willem, 9 december 2026) */
  var opts='<option value="">Alle afdelingen</option>'+nodes().map(function(g){return '<optgroup label="'+esc(g.head)+'">'+g.items.map(function(k){return '<option value="'+k+'"'+(S.f===k?' selected':'')+'>'+esc(full(k))+'</option>'}).join('')+'</optgroup>'}).join('');
  h+='<div class="card mw-card"><div class="mw-tools"><input class="input" id="mw-q" type="search" placeholder="Zoek op naam" autocomplete="off" value="'+esc(S.q)+'" aria-label="Zoek op naam">'
    +'<select class="input" id="mw-f" aria-label="Toon afdeling">'+opts+'</select></div><ul class="mw-list" id="mw-list"></ul></div>';
  if(old.length)h+='<div class="card mw-oldcard"><b>Oude afdelingscodes</b>'+old.map(function(k){return '<div class="mw-old"><span>'+esc(full(k))+'</span><button type="button" class="btn ghost" data-old="'+k+'">Uitzetten</button></div>'}).join('')+'</div>';
  h+=logHtml();
  h+='<div class="card mw-uitleg"><h3>Zo werkt het</h3><ul><li>Bij het inloggen kiest iemand de afdeling en voert de eigen code in. Het apparaat onthoudt de afdeling.</li>'
    +'<li>Na 5 minuten zonder tikken vraagt de site opnieuw de code, zodat een collega niet op jouw naam verder werkt. Admin blijft ingelogd.</li>'
    +'<li>Management ziet alles van de afdelingen eronder. Restaurant- en ALTSTADT-management zien ook de inkoop en het overzicht van hun locatie.</li>'
    +'<li>Een code zie je alleen bij het maken. Kwijt? Maak een nieuwe.</li></ul></div>';
  view.innerHTML=h+'</section>';
  renderList();
}
function tags(m){
  var pl=m.plekken||[];
  if(pl.indexOf('management')>=0)return '<span class="mw-tag adm">Admin · alle afdelingen</span>';
  var o=[];nodes().forEach(function(g){var hit=g.items.filter(function(k){return pl.indexOf(k)>=0});
    if(hit.length)o.push('<span class="mw-tag"><b>'+esc(g.head)+'</b> '+hit.map(function(k){return '<span>'+esc(area(k))+'</span>'}).join(', ')+'</span>')});
  return o.join('')||'<span class="mw-tag none">Geen afdeling</span>';
}
function renderList(){
  var ul=$('#mw-list');if(!ul)return;
  var q=(S.q||'').trim().toLowerCase();
  var ms=(S.list.medewerkers||[]).filter(function(m){
    if(q&&String(m.naam||'').toLowerCase().indexOf(q)<0)return false;
    if(S.f&&(m.plekken||[]).indexOf(S.f)<0&&(m.plekken||[]).indexOf('management')<0)return false;
    return true;
  }).sort(function(a,b){return (b.actief?1:0)-(a.actief?1:0)||String(a.naam).localeCompare(String(b.naam),'nl',{sensitivity:'base'})});
  ul.innerHTML=ms.length?ms.map(function(m){
    return '<li><button type="button" class="mw-row'+(m.actief?'':' off')+'" data-edit="'+esc(m.id)+'"><span class="mw-name">'+nm(m.naam)+'</span><span class="mw-tags">'+tags(m)+'</span>'
      +(m.actief?(m.code?'':'<span class="pill warn">geen code</span>'):'<span class="pill">niet actief</span>')+'<span class="menu-go" aria-hidden="true">›</span></button></li>'}).join('')
    :'<li class="muted mw-none">Geen medewerkers gevonden.</li>';
}

/* ---------- logboek: afdelingen en de namen bij "Gericht aan" (document logboek/<plek>) ---------- */
function lbList(p,k){
  var c=S.lb[p]||{},a=Array.isArray(c[k])?c[k].filter(function(x){return typeof x==='string'&&x.trim()}):[];
  var P=LOGS.filter(function(x){return x.key===p})[0];
  return a.length||k!=='afd'?a:((P&&P.logAfd)||LB.afd0||[]).slice();
}
function lbBlock(p,k,title,sub){
  var a=lbList(p,k);
  return '<div class="lbl"><b>'+title+'</b><small class="muted">'+sub+'</small>'
    +(a.length?'<ul class="lbl-list">'+a.map(function(x,i){
      return '<li><span>'+nm(x)+'</span><span class="lbl-btns">'
        +'<button type="button" class="lbl-b" data-lb="up" data-p="'+p+'" data-k="'+k+'" data-i="'+i+'" aria-label="'+esc(x)+' omhoog"'+(i?'':' disabled')+'>↑</button>'
        +'<button type="button" class="lbl-b" data-lb="down" data-p="'+p+'" data-k="'+k+'" data-i="'+i+'" aria-label="'+esc(x)+' omlaag"'+(i<a.length-1?'':' disabled')+'>↓</button>'
        +'<button type="button" class="lbl-b" data-lb="del" data-p="'+p+'" data-k="'+k+'" data-i="'+i+'" aria-label="'+esc(x)+' weghalen">×</button></span></li>'}).join('')+'</ul>'
      :'<p class="muted mw-none">Nog niets.</p>')
    +'<div class="rowflex lbl-add"><label class="vh" for="lbin-'+p+'-'+k+'">'+title+' toevoegen</label><input class="input" id="lbin-'+p+'-'+k+'" data-p="'+p+'" data-k="'+k+'" maxlength="40" autocomplete="off" placeholder="'+(k==='afd'?'Nieuwe afdeling':'Naam')+'">'
    +'<button type="button" class="btn" data-lb="add" data-p="'+p+'" data-k="'+k+'">Toevoegen</button></div></div>';
}
function logHtml(){
  if(!LOGS.length)return '';
  var h='<h3 class="mw-h">Logboek</h3><div class="mw-grid">';
  LOGS.forEach(function(P){
    var samen=[P.area].concat(PLEKKEN.filter(function(x){return x.logVan===P.key}).map(function(x){return x.area})).join(', ');
    h+='<div class="card mw-node lbl-card"><div><b>'+esc(P.loc+' · Logboek')+'</b><br><small class="muted">Voor: '+esc(samen)+'</small></div>'
      +(S.lbReady?lbBlock(P.key,'afd','Afdelingen','Kies je bij een notitie. Oude notities houden hun afdeling.')
        +lbBlock(P.key,'to','Gericht aan','De collega\'s aan wie je een notitie kunt richten.'):'<p class="muted">Laden…</p>')+'</div>';
  });
  return h+'</div>';
}
function lbSave(p,k,a,done){
  if(!S.db){toast('Dat lukt nu niet.');return}
  var path='logboek/'+p,o={page:p};o[k]=a;
  S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(o):S.db.doc(path).set(o)})
    .then(function(){toast(done||'Opgeslagen.')},function(){toast('Opslaan lukt niet. Controleer je internetverbinding.')});
}
function lbAct(b){
  var p=b.getAttribute('data-p'),k=b.getAttribute('data-k'),act=b.getAttribute('data-lb'),a=lbList(p,k),i=+b.getAttribute('data-i');
  if(act==='add'){
    var f=document.getElementById('lbin-'+p+'-'+k),v=(f.value||'').replace(/\s+/g,' ').trim();
    if(!v){f.focus();return}
    if(a.some(function(x){return x.toLowerCase()===v.toLowerCase()})){toast(v+' staat er al.');return}
    a.push(v);S.lb[p]=S.lb[p]||{};S.lb[p][k]=a;render();lbSave(p,k,a,v+' toegevoegd.');
    var g=document.getElementById('lbin-'+p+'-'+k);if(g)g.focus();return;
  }
  if(act==='del'){
    if(k==='afd'&&a.length<=1){toast('Er moet minstens één afdeling blijven.');return}
    var x=a.splice(i,1)[0];S.lb[p]=S.lb[p]||{};S.lb[p][k]=a;render();lbSave(p,k,a,x+' weggehaald.');return;
  }
  var j=act==='up'?i-1:i+1;if(j<0||j>=a.length)return;
  var t=a[i];a[i]=a[j];a[j]=t;S.lb[p]=S.lb[p]||{};S.lb[p][k]=a;render();lbSave(p,k,a,'Volgorde opgeslagen.');
}

/* ---------- toevoegen en wijzigen ---------- */
function openEdit(id,plek){
  var m=id?(S.list.medewerkers||[]).filter(function(x){return x.id===id})[0]:null;
  S.edit={id:id||null};
  var sel=m?m.plekken:(plek?[plek]:[]),code=m?'':newCode();
  var h='<h2>'+(m?'Medewerker wijzigen':'Medewerker toevoegen')+'</h2>'
    +'<div class="field"><label for="mw-naam">Naam</label><input class="input" id="mw-naam" maxlength="60" autocomplete="off" value="'+esc(m?m.naam:'')+'"></div>'
    +'<fieldset class="mw-fs"><legend>Afdelingen</legend>'+nodes().map(function(g){return '<div class="mw-fg"><b>'+esc(g.head)+'</b>'+g.items.map(function(k){
      return '<label class="mw-chk"><input type="checkbox" value="'+k+'"'+(sel.indexOf(k)>=0?' checked':'')+'> '+esc(area(k))+'</label>'}).join('')+'</div>'}).join('')+'</fieldset>'
    +'<div class="field"><label for="mw-code">'+(m?'Nieuwe code (leeg laten = code blijft)':'Code')+'</label><div class="rowflex"><input class="input mw-code" id="mw-code" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" value="'+code+'"><button type="button" class="btn" data-go="gen">Maak code</button></div><small class="muted">4 tot 6 cijfers. Geef de code persoonlijk door.</small></div>'
    +(m?'<label class="mw-chk"><input type="checkbox" id="mw-actief"'+(m.actief?' checked':'')+'> Actief (kan inloggen)</label>':'')
    +'<p class="gate-msg" id="mw-msg" role="alert"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-go="save">Opslaan</button><button type="button" class="btn" data-go="close">Annuleren</button>'
    +(m?'<button type="button" class="btn danger mw-del" data-go="del">Verwijderen</button>':'')+'</div>';
  var md=$('#modal');md.innerHTML='<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">'+h+'</div>';md.hidden=false;
  setTimeout(function(){var f=$('#mw-naam');if(f)f.focus()},30);
}
function closeModal(){var m=$('#modal');m.hidden=true;m.innerHTML='';S.edit=null}
var REASON={naam:'Vul een naam in.',plekken:'Kies minstens één afdeling.',code:'De code moet 4 tot 6 cijfers hebben.',dubbel:'Deze code is al in gebruik bij iemand van dezelfde afdeling. Kies een andere.',weg:'Deze medewerker bestaat niet meer.'};
function save(btn){
  var naam=$('#mw-naam').value.trim(),pl=$all('.mw-fs input:checked').map(function(i){return i.value}),code=$('#mw-code').value.trim(),act=$('#mw-actief'),msg=$('#mw-msg');
  if(!naam){msg.textContent=REASON.naam;return}
  if(!pl.length){msg.textContent=REASON.plekken;return}
  if((code||!S.edit.id)&&!/^[0-9]{4,6}$/.test(code)){msg.textContent=REASON.code;return}
  btn.disabled=true;msg.textContent='';
  S.api.call('opslaan',{p_id:S.edit.id,p_naam:naam,p_plekken:pl,p_actief:act?act.checked:true,p_code:code||null}).then(function(r){
    btn.disabled=false;
    if(!r||!r.ok){msg.textContent=REASON[r&&r.reason]||'Opslaan lukt niet.';return}
    if(code){var md=$('#modal');md.innerHTML='<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"><h2>Code voor '+nm(naam)+'</h2><p class="mw-show" translate="no">'+esc(code)+'</p><p class="muted">Geef deze code persoonlijk door. Hij is hierna niet meer te zien.</p><button type="button" class="btn primary" data-go="close">Klaar</button></div>'}
    else{closeModal();toast('Opgeslagen.')}
    load();
  },function(){btn.disabled=false;msg.textContent='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.'});
}
function del(btn){
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Zeker weten? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('verwijderen',{p_id:S.edit.id}).then(function(){closeModal();toast('Medewerker verwijderd.');load()},function(){btn.disabled=false;$('#mw-msg').textContent='Verwijderen lukt niet.'});
}
function oldOff(btn){
  var k=btn.getAttribute('data-old');
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Zeker? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('afdelingscode_uit',{p_plek:k}).then(function(){toast('Oude code van '+full(k)+' staat uit.');load()},function(){btn.disabled=false;toast('Dat lukt nu niet.')});
}

document.addEventListener('click',function(ev){
  var b=ev.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-new')){openEdit(null,b.getAttribute('data-new'));return}
  if(b.hasAttribute('data-edit')){openEdit(b.getAttribute('data-edit'));return}
  if(b.hasAttribute('data-old')){oldOff(b);return}
  if(b.hasAttribute('data-lb')){lbAct(b);return}
  var go=b.getAttribute('data-go');
  if(go==='close')closeModal();
  else if(go==='gen')$('#mw-code').value=newCode();
  else if(go==='save')save(b);
  else if(go==='del')del(b);
  else if(go==='reload'){S.err=false;S.list=null;render();load()}
});
document.addEventListener('input',function(ev){if(ev.target.id==='mw-q'){S.q=ev.target.value;renderList()}});
document.addEventListener('change',function(ev){if(ev.target.id==='mw-f'){S.f=ev.target.value;renderList()}});
$('#modal').addEventListener('click',function(ev){if(ev.target.id==='modal')closeModal()});
document.addEventListener('keydown',function(ev){
  if(ev.key==='Escape'&&!$('#modal').hidden)closeModal();
  if(ev.key==='Enter'&&ev.target.id&&ev.target.id.indexOf('lbin-')===0){ev.preventDefault();var b=ev.target.parentNode.querySelector('[data-lb="add"]');if(b)lbAct(b)}
});
render();
if(window.claude&&window.claude.use){
  window.claude.use('admin').then(function(api){if(!api)return;S.api=api;load()});
  window.claude.use('db').then(function(db){
    if(!db)return;S.db=db;
    LOGS.forEach(function(P){db.doc('logboek/'+P.key).onSnapshot(function(s){
      S.lb[P.key]=s.exists?s.data():{};S.lbReady=true;
      /* niet opnieuw tekenen terwijl iemand een naam typt */
      var a=document.activeElement;if(a&&a.id&&(a.id.indexOf('lbin-')===0&&a.value||a.id==='mw-q'))return;
      if(S.list)render();
    })});
  });
}
})();
