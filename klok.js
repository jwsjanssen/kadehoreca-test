/* Klokken op de vaste tablet van een locatie (FLOATS of ALTSTADT). Jan Willem, 9 december 2026.
   - Admin koppelt de tablet één keer (ingelogd als Admin op de tablet, deze pagina openen). De tablet krijgt een eigen
     sleutel die hier op het apparaat blijft staan; daarna wordt Admin op de tablet uitgelogd.
   - Een medewerker typt de eigen code, ziet de dienst van vandaag en tikt Inklokken of Uitklokken.
   - Alleen een gekoppelde tablet kan klokken; de database controleert de sleutel en de code (voorraad_klok_*).
   De code blijft alleen in het geheugen en is na elke actie weer leeg. */
(function(){
'use strict';
var view=document.getElementById('view'),where=document.getElementById('where');
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null,cfg=window.DV_CONFIG||{};
var KEY=cfg.test?'dv.testklokapp':'dv.klokapp';
var LOCS={floats:'FLOATS',altstadt:'ALTSTADT'};
var S={api:null,rpc:null,key:null,tab:null,code:'',step:'code',who:null,busy:false,msg:'',done:null,dev:null};
var resetT,clockT,pollT;
function $(s,r){return (r||document).querySelector(s)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function ls(v){try{if(v===undefined)return localStorage.getItem(KEY);if(v===null)localStorage.removeItem(KEY);else localStorage.setItem(KEY,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function hm(t){var d=new Date(t);return p2(d.getHours())+':'+p2(d.getMinutes())}
function dur(min){min=Math.max(0,Math.round(min));return Math.floor(min/60)+':'+p2(min%60)}
function area(k){var p=PLEKKEN.filter(function(x){return x.key===k})[0];return p?p.area:''}
var DAG=['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'],MND=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
function today(){var d=new Date();var w=DAG[d.getDay()];return w.charAt(0).toUpperCase()+w.slice(1)+' '+d.getDate()+' '+MND[d.getMonth()]}

/* ---------- tablet koppelen (Admin) ---------- */
function renderKoppel(){
  where.textContent='Niet gekoppeld';
  if(!SES||!SES.admin){
    view.innerHTML='<div class="card kl-setup"><h2>Deze tablet is nog niet gekoppeld</h2>'
      +'<p>Klokken kan alleen op een vaste tablet in de zaak. Log op deze tablet één keer in als <b>Admin</b> en open daarna deze pagina (Menu › Klok) om hem aan FLOATS of ALTSTADT te koppelen.</p>'
      +'<p><a class="btn primary" href="../">Naar inloggen</a></p></div>';
    return;
  }
  var h='<div class="card kl-setup"><h2>Deze tablet koppelen</h2><p class="muted">Na het koppelen kunnen medewerkers op deze tablet in- en uitklokken met hun eigen code. Je wordt op deze tablet uitgelogd als Admin.</p>'
    +'<div class="field"><span class="lbl">Locatie</span><div class="kl-locs" role="group" aria-label="Locatie">'
    +Object.keys(LOCS).map(function(k){return '<button type="button" class="btn kl-loc" data-loc="'+k+'" aria-pressed="false">'+LOCS[k]+'</button>'}).join('')+'</div></div>'
    +'<div class="field"><label for="kl-naam">Naam van de tablet</label><input class="input" id="kl-naam" maxlength="60" placeholder="bv. Tablet receptie" autocomplete="off"></div>'
    +'<p class="gate-msg" id="kl-msg" role="alert"></p><button type="button" class="btn primary" data-go="koppel">Koppelen</button></div>';
  h+='<div class="card kl-devs"><h3>Gekoppelde tablets</h3><div id="kl-devs"><p class="muted">Laden…</p></div></div>';
  view.innerHTML=h;
  loadDevs();
}
function loadDevs(){
  if(!S.rpc)return;
  S.rpc.call('klok_apparaten').then(function(list){
    var el=$('#kl-devs');if(!el)return;
    list=list||[];
    el.innerHTML=list.length?'<ul class="kl-devlist">'+list.map(function(d){
      return '<li class="'+(d.actief?'':'off')+'"><span><b>'+esc(d.naam)+'</b> · '+LOCS[d.loc]+'<small class="muted">'+(d.actief?(d.laatst?'Laatst gebruikt '+new Date(d.laatst).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'}):'Nog niet gebruikt'):'Uitgezet')+'</small></span>'
        +(d.actief?'<button type="button" class="btn ghost" data-off="'+esc(d.id)+'">Uitzetten</button>':'')+'</li>'}).join('')+'</ul>'
      :'<p class="muted">Nog geen tablets gekoppeld.</p>';
  },function(){var el=$('#kl-devs');if(el)el.innerHTML='<p class="muted">Laden lukt niet.</p>'});
}
function koppel(btn){
  var msg=$('#kl-msg'),b=document.querySelector('.kl-loc[aria-pressed="true"]');
  if(!b){msg.textContent='Kies de locatie.';return}
  btn.disabled=true;msg.textContent='';
  S.rpc.call('klok_koppelen',{p_loc:b.getAttribute('data-loc'),p_naam:$('#kl-naam').value.trim()}).then(function(r){
    if(!r||!r.ok||!r.sleutel){btn.disabled=false;msg.textContent='Koppelen lukt niet.';return}
    ls(r.sleutel);
    /* Admin uitloggen op deze tablet: hier mag alleen nog geklokt worden */
    try{['dv.token','dv.plek','dv.sesnaam','dv.testtoken','dv.testplek','dv.testsesnaam','dv.naam'].forEach(function(k){localStorage.removeItem(k)})}catch(e){}
    location.reload();
  },function(){btn.disabled=false;msg.textContent='Koppelen lukt niet. Controleer je internetverbinding.'});
}

/* ---------- klokken ---------- */
function loadTab(){
  return S.api.call('tablet',{p_sleutel:S.key}).then(function(r){
    if(!r||!r.ok){if(r&&r.reason==='tablet'){ls(null);S.key=null;renderKoppel()}return}
    S.tab=r;where.textContent=LOCS[r.loc]+' · Klok';document.body.setAttribute('data-loc',r.loc);
    renderAanwezig();
  },function(){});
}
function render(){
  clearTimeout(resetT);
  var h='<div class="kl"><section class="kl-main card">';
  h+='<div class="kl-time"><b id="kl-clock" class="num">'+hm(Date.now())+'</b><span>'+today()+'</span></div>';
  if(S.step==='code'){
    h+='<h2 class="kl-h">Typ je code</h2><div class="kl-dots" aria-live="polite">'+dots()+'</div>'
      +'<p class="kl-msg" role="alert">'+esc(S.msg)+'</p>'
      +'<div class="kl-pad">'+[1,2,3,4,5,6,7,8,9].map(function(n){return '<button type="button" class="kl-key" data-k="'+n+'">'+n+'</button>'}).join('')
      +'<button type="button" class="kl-key kl-del" data-k="del" aria-label="Wissen">⌫</button><button type="button" class="kl-key" data-k="0">0</button>'
      +'<button type="button" class="kl-key kl-ok" data-k="ok"'+(S.code.length<4||S.busy?' disabled':'')+'>OK</button></div>';
  }else if(S.step==='kies'){
    h+='<h2 class="kl-h">Wie ben je?</h2><p class="muted">Deze code hoort bij meer dan één persoon.</p><div class="kl-kies">'
      +S.who.map(function(m){return '<button type="button" class="btn kl-big" data-mw="'+esc(m.id)+'">'+nm(m.naam)+'</button>'}).join('')+'</div>'
      +'<button type="button" class="btn ghost" data-go="reset">Annuleren</button>';
  }else if(S.step==='wie'){
    var w=S.who,dn=w.dienst;
    h+='<h2 class="kl-h">Hoi '+nm(w.naam)+'</h2>'
      +(dn?'<p class="kl-dienst">Je dienst vandaag: <b>'+esc(dn.begin)+'–'+esc(dn.eind)+'</b> · '+esc(area(dn.plek))+'</p>':'<p class="kl-dienst muted">Geen dienst in het rooster vandaag.</p>')
      +(w.in?'<p class="kl-status">Ingeklokt sinds <b>'+hm(w.sinds)+'</b> ('+dur((Date.now()-Date.parse(w.sinds))/60000)+' uur)</p>'
        +'<button type="button" class="btn kl-big kl-uit" data-go="uit"'+(S.busy?' disabled':'')+'>Uitklokken</button>'
        :'<p class="kl-status">Je bent niet ingeklokt.</p><button type="button" class="btn kl-big kl-in" data-go="in"'+(S.busy?' disabled':'')+'>Inklokken</button>')
      +'<p class="kl-msg" role="alert">'+esc(S.msg)+'</p><button type="button" class="btn ghost" data-go="reset">Annuleren</button>';
  }else if(S.step==='klaar'){
    var d=S.done;
    h+='<div class="kl-done '+d.gedaan+'"><span class="kl-check" aria-hidden="true">✓</span>'
      +(d.gedaan==='in'?'<h2 class="kl-h">Ingeklokt om '+hm(d.tijd)+'</h2><p><span>Fijne dienst,</span> '+nm(d.naam)+'!</p>'
        :'<h2 class="kl-h">Uitgeklokt om '+hm(d.tijd)+'</h2><p><span>Tot de volgende keer,</span> '+nm(d.naam)+'.</p><p class="muted">Geklokt: '+dur((Date.parse(d.tijd)-Date.parse(d.sinds))/60000)+' uur</p>')
      +'</div>';
  }
  h+='</section><aside class="kl-side card"><h3>Nu aanwezig</h3><div id="kl-aanw"></div></aside></div>';
  view.innerHTML=h;
  renderAanwezig();
  if(S.step!=='code')resetT=setTimeout(reset,S.step==='klaar'?5000:30000);
}
function dots(){var n=Math.max(4,S.code.length),h='';for(var i=0;i<n;i++)h+='<i class="'+(i<S.code.length?'on':'')+'"></i>';return h}
function renderAanwezig(){
  var el=$('#kl-aanw');if(!el)return;
  var a=(S.tab&&S.tab.aanwezig)||[];
  el.innerHTML=a.length?'<ul class="kl-aanw">'+a.map(function(x){return '<li><b>'+nm(x.naam)+'</b><span class="muted">'+(x.plek?esc(area(x.plek))+' · ':'')+'sinds '+hm(x.sinds)+'</span></li>'}).join('')+'</ul>'
    :'<p class="muted">Nog niemand ingeklokt.</p>';
}
function reset(){S.code='';S.step='code';S.who=null;S.msg='';S.done=null;S.busy=false;render();loadTab()}
function press(k){
  if(S.step!=='code'||S.busy)return;
  if(k==='del')S.code=S.code.slice(0,-1);
  else if(k==='ok'){check();return}
  else if(S.code.length<6)S.code+=k;
  S.msg='';
  var d=$('.kl-dots');if(d)d.innerHTML=dots();
  var ok=$('.kl-ok');if(ok)ok.disabled=S.code.length<4;
  var m=$('.kl-msg');if(m)m.textContent='';
}
var REASON={wrong:'Deze code kennen we niet op deze locatie.',locked:'Te veel foute codes. Wacht een kwartier en probeer het opnieuw.',tablet:'Deze tablet is niet (meer) gekoppeld.',
  al_in:'Je bent al ingeklokt.',niet_in:'Je bent niet ingeklokt.'};
function fail(r){
  S.busy=false;
  if(r&&r.reason==='tablet'){ls(null);S.key=null;renderKoppel();return}
  if(S.step==='code'){S.code='';S.msg=REASON[r&&r.reason]||'Dat lukt nu niet. Probeer het opnieuw.';render();return}
  S.msg=REASON[r&&r.reason]||'Dat lukt nu niet. Probeer het opnieuw.';render();
}
function check(mw){
  if(S.code.length<4)return;
  S.busy=true;var ok=$('.kl-ok');if(ok)ok.disabled=true;
  S.api.call('code',{p_sleutel:S.key,p_code:S.code,p_mw:mw||null,p_actie:null}).then(function(r){
    if(!r||!r.ok)return fail(r);
    S.busy=false;S.msg='';
    if(r.kies){S.step='kies';S.who=r.kies;render();return}
    S.step='wie';S.who=r;render();
  },function(){fail(null)});
}
function act(a){
  if(S.busy||!S.who)return;
  S.busy=true;render();
  S.api.call('code',{p_sleutel:S.key,p_code:S.code,p_mw:S.who.id,p_actie:a}).then(function(r){
    if(!r||!r.ok)return fail(r);
    S.busy=false;S.code='';S.step='klaar';S.done=r;render();loadTab();
  },function(){fail(null)});
}

document.addEventListener('click',function(ev){
  var b=ev.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-k')){press(b.getAttribute('data-k'));return}
  if(b.hasAttribute('data-mw')){check(b.getAttribute('data-mw'));return}
  if(b.hasAttribute('data-loc')){[].forEach.call(document.querySelectorAll('.kl-loc'),function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});return}
  if(b.hasAttribute('data-off')){
    if(b.getAttribute('data-sure')!=='1'){b.setAttribute('data-sure','1');b.textContent='Zeker? Tik nog eens';return}
    b.disabled=true;S.rpc.call('klok_apparaat_uit',{p_id:b.getAttribute('data-off')}).then(loadDevs,loadDevs);return}
  var go=b.getAttribute('data-go');
  if(go==='koppel')koppel(b);
  else if(go==='reset')reset();
  else if(go==='in'||go==='uit')act(go);
});
document.addEventListener('keydown',function(ev){
  if(!S.key||S.step!=='code'||ev.target.tagName==='INPUT')return;
  if(/^[0-9]$/.test(ev.key)){press(ev.key);ev.preventDefault()}
  else if(ev.key==='Backspace'){press('del');ev.preventDefault()}
  else if(ev.key==='Enter'){press('ok');ev.preventDefault()}
});
['pointerdown','keydown'].forEach(function(e){document.addEventListener(e,function(){if(S.step==='wie'||S.step==='kies'){clearTimeout(resetT);resetT=setTimeout(reset,30000)}},true)});

Promise.all([window.claude.use('klok'),window.claude.use('rpc')]).then(function(r){
  S.api=r[0];S.rpc=r[1];S.key=ls();
  if(!S.api){view.innerHTML='<div class="empty"><h3>Klokken lukt nu niet</h3><p>Controleer de internetverbinding en laad de pagina opnieuw.</p></div>';return}
  if(!S.key){renderKoppel();return}
  render();loadTab();
  clockT=setInterval(function(){var c=$('#kl-clock');if(c)c.textContent=hm(Date.now())},10000);
  pollT=setInterval(function(){if(!document.hidden&&S.step==='code')loadTab()},30000);
});
})();
