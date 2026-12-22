/* Menu bovenaan elke pagina: één knop linksboven met alle onderdelen.
   Opbouw: rooster, en daaronder één locatie tegelijk: de afdelingen (uitklappen) en wat voor de hele locatie geldt (logboek, voorraad).
   De plekken komen uit plekken.js; de opmaak staat in menu.css. */
(function(){
'use strict';
var top=document.querySelector('.top'),brand=document.querySelector('.top .brand');
if(!top||!brand)return;
var PLEKKEN=window.DV_PLEKKEN||[];
var here=document.body.getAttribute('data-page')||(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var mod=document.body.getAttribute('data-module')||(here?'temp':'voorraad');   /* start | voorraad | inkoop | temp | check | haccp | derving | park | log | kamer | borg | verkoop */
var base=mod==='start'?'':'../';
/* wie is er ingelogd: een afdeling ziet alleen haar eigen plek, management alles */
var SES=window.DV_SESSION||null,mgmt=!SES||SES.mgmt,ink=!SES||SES.inkoop;
var own=SES&&!SES.mgmt?PLEKKEN.filter(function(p){return p.key===SES.plek})[0]:null;
function sees(k){return !SES||SES.sees(k)}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}

var btn=document.createElement('button');
btn.type='button';btn.id='menu-btn';btn.className='menu-btn';
btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','menu-panel');
btn.innerHTML='<span class="menu-ico" aria-hidden="true"><i></i><i></i><i></i></span><span class="menu-txt">Menu</span>';
brand.insertBefore(btn,brand.firstChild);
top.classList.add('has-menu');

function link(href,title,sub,cur){return '<a class="menu-link" href="'+href+'"'+(cur?' aria-current="page"':'')+'><span><b>'+title+'</b><small>'+sub+'</small></span>'+(cur?'<span class="menu-here">Je bent hier</span>':'<span class="menu-go" aria-hidden="true">›</span>')+'</a>'}
var h='<div class="wrap"><nav class="menu-card" aria-label="Alle onderdelen">'
  +link(base||'./','Start',SES?esc(SES.label):'Overzicht',mod==='start')
  ;
/* voorraad (tellen, overzicht en inkoop) staat bij Bar en Keuken van elke locatie, alleen voor managers (Jan Willem, 9 december 2026) */
var qloc=(/[?&]loc=([a-z]+)/.exec(location.search)||[])[1]||'';
/* rooster en uren: iedereen die is ingelogd; de klok (tablet) alleen voor Admin om een tablet te koppelen */
if(SES)h+='<div class="menu-group">Rooster</div>'+link(base+'rooster/','Rooster en uren',SES.mgmt?'Roosters maken en publiceren, geklokte uren controleren':'Je diensten en het rooster van je afdeling',mod==='rooster')
  +(SES.admin?link(base+'klok/','Klok (tablet)','Een tablet koppelen om in en uit te klokken',mod==='klok'):'');
/* per locatie: eerst de afdelingen (tik = uitklappen, één tegelijk), dan wat voor de hele locatie geldt (logboek, voorraad).
   Eén locatie tegelijk in beeld; wie bij beide kan, wisselt bovenaan (Jan Willem, 9 december 2026). */
var LOCS=[];PLEKKEN.forEach(function(p){if(sees(p.key)&&LOCS.indexOf(p.loc)<0)LOCS.push(p.loc)});
var herePlek=PLEKKEN.filter(function(p){return p.key===here})[0];
function hasLoc(l){return LOCS.some(function(x){return x.toLowerCase()===l})}
var curLoc=(herePlek&&herePlek.loc.toLowerCase())||qloc||'';
if(!hasLoc(curLoc))try{curLoc=localStorage.getItem('dv.menuloc')||''}catch(e){curLoc=''}
if(!hasLoc(curLoc))curLoc=(SES&&SES.loc)||'';
if(!hasLoc(curLoc))curLoc=LOCS.length?LOCS[0].toLowerCase():'';
function item(label,href,cur){return '<a class="menu-sub" href="'+href+'"'+(cur?' aria-current="page"':'')+'>'+label+'</a>'}
function isCur(list){return list.some(function(x){return x.indexOf('aria-current')>0})}
function group(title,list,open){return '<details class="menu-afd" name="menu-afd"'+(open?' open':'')+'><summary><b>'+title+'</b></summary><div class="menu-subs">'+list.join('')+'</div></details>'}
if(LOCS.length)h+='<div class="menu-group">'+(LOCS.length>1?'Locatie':esc(LOCS[0]))+'</div>';
if(LOCS.length>1)h+='<div class="menu-locs" role="group" aria-label="Locatie">'+LOCS.map(function(l){return '<button type="button" data-menuloc="'+l.toLowerCase()+'" aria-pressed="'+(l.toLowerCase()===curLoc)+'">'+esc(l)+'</button>'}).join('')+'</div>';
LOCS.forEach(function(L){
  var lk=L.toLowerCase(),ps=PLEKKEN.filter(function(p){return p.loc===L&&sees(p.key)});
  var s='<div class="menu-loc" data-loc="'+lk+'"'+(lk===curLoc?'':' hidden')+'>',afd='',heel='';
  ps.forEach(function(p){
    var cur=p.key===here,it=[];
    if(p.checks!==false)it.push(item('Checklijsten',base+'checklijst/?p='+p.key,cur&&mod==='check'));
    if(p.temp)it.push(item('Temperaturen',base+p.key+'/',cur&&mod==='temp'));
    if(p.haccp)it.push(item('HACCP',base+'haccp/?p='+p.key,cur&&mod==='haccp'));
    if(p.derving)it.push(item('Derving',base+'derving/?p='+p.key,cur&&mod==='derving'));
    if(p.kassa)it.push(item('Kassa tellen',base+'kassa/?p='+p.key,cur&&mod==='kassa'));
    if(p.turf)it.push(item('Turven',base+'turf/?p='+p.key,cur&&mod==='turf'));
    if(p.verkoop)it.push(item('Verkoop',base+'verkoop/?p='+p.key,cur&&mod==='verkoop'));
    if(p.park)it.push(item('Parkeren',base+'parkeren/?p='+p.key,cur&&mod==='park'));
    if(p.kamers)it.push(item('Kamercontrole',base+'kamercontrole/?p='+p.key,cur&&mod==='kamer'),item('Kamerborg',base+'kamerborg/?p='+p.key,cur&&mod==='borg'));
    if(p.gevonden)it.push(item('Gevonden voorwerpen',base+'gevonden/?p='+p.key,cur&&mod==='gevonden'));
    if(p.stage)it.push(item('Mijn stage',base+'stage/',mod==='stage'&&own&&own.key===p.key));
    if(!it.length)return;
    afd+=group(esc(p.area),it,isCur(it)||(own&&own.key===p.key)||(cur&&mod!=='log'));
  });
  if(afd)s+='<div class="menu-sublabel">Afdelingen</div>'+afd;
  /* het logboek is één logboek per locatie: medewerkers openen het via hun eigen afdeling, management via de afdeling die het bijhoudt */
  var lp=(own&&own.loc===L&&(own.log||own.logVan))?own:(ps.filter(function(p){return p.log})[0]||ps.filter(function(p){return p.logVan})[0]);
  if(lp)heel+=link(base+'logboek/?p='+lp.key,'Logboek','Meldingen en overdracht van alle afdelingen',mod==='log'&&!!herePlek&&herePlek.loc===L);
  var vp=ps.filter(function(p){return p.voorraad});
  if(SES&&SES.mgmt&&vp.length){
    var vi=vp.map(function(p){return item('Tellen · '+esc(p.area),base+'voorraad/?p='+p.key,mod==='voorraad'&&here===p.key)});
    if(SES.inkoop)vi.push(item('Voorraadoverzicht',base+'overzicht/?loc='+lk,mod==='overzicht'&&curLoc===lk),item('Inkoop uit facturen',base+'inkoop/?loc='+lk,mod==='inkoop'&&curLoc===lk));
    heel+=group('Voorraad',vi,isCur(vi));
  }
  if(heel)s+='<div class="menu-sublabel">Hele locatie</div>'+heel;
  h+=s+'</div>';
});
/* stagebegeleiding: elke medewerker van FLOATS kan begeleider zijn; de stage zelf laat alleen de eigen dossiers zien */
if(SES&&(SES.admin||SES.loc==='floats')&&!(own&&own.stage))h+='<div class="menu-group">Stage</div>'+link(base+'stage/','Stagebegeleiding',SES.mgmt?'Dossiers, begeleiders en de inhoud van het programma':'De stagiairs die jij begeleidt',mod==='stage');
if(SES&&SES.admin)h+='<div class="menu-group">Admin</div>'+link(base+'admin/','Medewerkers en codes','Wie mag waar inloggen, met een eigen code',mod==='admin');
if(SES)h+='<div class="menu-foot"><span>Ingelogd als <b>'+(SES.naam?'<span translate="no">'+esc(SES.naam)+'</span> · ':'')+esc(SES.label)+'</b></span><button type="button" class="menu-out" id="menu-out">Uitloggen</button></div>';
h+='</nav></div>';
var panel=document.createElement('div');
panel.id='menu-panel';panel.className='menu-panel';panel.hidden=true;panel.innerHTML=h;
top.appendChild(panel);

/* de afdelingsnaam rechtsboven brengt je naar het overzicht van die afdeling (de startpagina) */
var whereEl=document.getElementById('where');
if(whereEl&&SES&&mod!=='start'){
  var goHome=function(){location.href=(base||'./')+(mgmt&&here?'?p='+here:'')};
  whereEl.setAttribute('role','link');whereEl.tabIndex=0;whereEl.classList.add('where-link');whereEl.title='Naar het overzicht';
  whereEl.addEventListener('click',goHome);
  whereEl.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();goHome()}});
}

function isOpen(){return !panel.hidden}
/* het paneel ligt over de pagina, direct onder de rij met de menuknop; de kaart scrollt binnen het scherm */
function place(){var r=(top.querySelector('.top-in')||top).getBoundingClientRect();var b=Math.max(0,Math.round(r.bottom));panel.style.setProperty('--menu-top',b+'px');panel.style.top=b+'px'}
window.addEventListener('resize',function(){if(isOpen())place()});
function open(){place();panel.hidden=false;btn.setAttribute('aria-expanded','true');var f=panel.querySelector('a');if(f)f.focus()}
function close(focusBtn){if(!isOpen())return;panel.hidden=true;btn.setAttribute('aria-expanded','false');if(focusBtn)btn.focus()}
btn.addEventListener('click',function(ev){ev.stopPropagation();if(isOpen())close();else open()});
panel.addEventListener('click',function(ev){
  if(ev.target.closest('#menu-out')){if(SES&&SES.logout)SES.logout();return}
  /* wisselen van locatie in het menu (onthouden op dit apparaat) */
  var lb=ev.target.closest('[data-menuloc]');
  if(lb){ev.stopPropagation();var l=lb.getAttribute('data-menuloc');
    Array.prototype.forEach.call(panel.querySelectorAll('[data-menuloc]'),function(b){b.setAttribute('aria-pressed',String(b===lb))});
    Array.prototype.forEach.call(panel.querySelectorAll('.menu-loc'),function(d){d.hidden=d.getAttribute('data-loc')!==l});
    try{localStorage.setItem('dv.menuloc',l)}catch(e){}return}
  var a=ev.target.closest('a');
  /* buiten de kaart getikt, of op de pagina waar je al bent: alleen sluiten */
  if(!a){if(!ev.target.closest('.menu-card'))close();return}
  ev.stopPropagation();
  if(a.getAttribute('aria-current')==='page'){ev.preventDefault();close(true)}
});
document.addEventListener('click',function(ev){if(isOpen()&&!ev.target.closest('.top'))close()});
/* één afdeling tegelijk open (ook in browsers die details name= nog niet kennen) */
panel.addEventListener('toggle',function(ev){var d=ev.target;if(!d.open||!d.classList||!d.classList.contains('menu-afd'))return;Array.prototype.forEach.call(panel.querySelectorAll('details.menu-afd[open]'),function(x){if(x!==d)x.open=false})},true);
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&isOpen()){ev.stopPropagation();close(true)}},true);
})();

/* Niet per ongeluk kwijt: een invulvenster (#modal) sluit niet zomaar als er iets is ingevuld dat nog niet is opgeslagen.
   Geldt op alle pagina's voor buiten het kader tikken, Escape en Annuleren/Sluiten; eerst een waarschuwing met
   "Verder invullen" of "Niet opslaan en sluiten" (Jan Willem, 9 december 2026). De derving heeft dit al zelf. */
(function(){
'use strict';
var m=document.getElementById('modal');
if(!m||document.body.getAttribute('data-module')==='derving')return;
var dirty=false,pass=false,again=null;
function fields(){return m.querySelector('input:not([type=hidden]):not([type=search]):not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled]),select:not([disabled])')}
function guard(){return dirty&&!m.hidden&&!!fields()}
function warn(redo){
  again=redo;
  var sh=m.querySelector('.sheet')||m,w=m.querySelector('#uw-warn');
  if(!w){sh.insertAdjacentHTML('beforeend','<div class="note warn" id="uw-warn" role="alert"><p style="margin:0 0 10px"><b>Nog niet opgeslagen.</b> Als je nu sluit, ben je kwijt wat je hebt ingevuld.</p>'
    +'<div class="rowflex"><button type="button" class="btn primary" id="uw-keep">Verder invullen</button><button type="button" class="btn danger" id="uw-drop">Niet opslaan en sluiten</button></div></div>');w=m.querySelector('#uw-warn')}
  if(sh.scrollHeight>sh.clientHeight)sh.scrollTop=sh.scrollHeight;else w.scrollIntoView({block:'nearest'});
  var k=m.querySelector('#uw-keep');if(k)k.focus();
}
function mark(ev){if(m.contains(ev.target)&&ev.target.matches&&ev.target.matches('input,textarea,select')&&ev.target.type!=='search')dirty=true}
document.addEventListener('input',mark,true);
document.addEventListener('change',mark,true);
document.addEventListener('click',function(ev){
  if(pass)return;
  var t=ev.target;
  if(t.id==='uw-keep'){ev.stopImmediatePropagation();var w=m.querySelector('#uw-warn');if(w)w.remove();again=null;return}
  if(t.id==='uw-drop'){ev.stopImmediatePropagation();var r=again;again=null;dirty=false;var w2=m.querySelector('#uw-warn');if(w2)w2.remove();pass=true;try{if(r)r()}finally{pass=false}return}
  if(!m.contains(t))return;
  /* knoppen die iets aanzetten (ja/nee, keuzes) tellen ook als invullen */
  var b=t.closest('button');
  if(b&&(b.hasAttribute('aria-pressed')||b.hasAttribute('aria-checked')))dirty=true;
  if(!guard())return;
  var closer=t===m?m:(b&&(b.hasAttribute('data-close')||b.getAttribute('data-go')==='close')?b:null);
  if(!closer)return;
  ev.preventDefault();ev.stopImmediatePropagation();
  warn(function(){closer.click()});
},true);
document.addEventListener('keydown',function(ev){
  if(pass||ev.key!=='Escape'||!guard())return;
  ev.preventDefault();ev.stopImmediatePropagation();
  warn(function(){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))});
},true);
/* venster dicht of een nieuw venster: opnieuw beginnen */
new MutationObserver(function(){if(m.hidden){dirty=false;again=null}}).observe(m,{attributes:true,attributeFilter:['hidden']});
window.addEventListener('beforeunload',function(ev){if(guard()){ev.preventDefault();ev.returnValue=''}});
})();
