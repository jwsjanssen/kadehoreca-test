/* Doorlopende taken: elke 30 minuten, de hele dag, krijgt de afdeling bovenaan een pop-up met de punten
   die steeds nagelopen moeten worden (bij de receptie: WhatsApp, e-mail, logboek). Ze staan daarom niet
   meer in de checklijsten. Alleen voor een ingelogde afdeling, op al haar pagina's; management krijgt hem niet.
   Instelling:  check/<plek>.rem                 {every:30, items:{<id>:{text,info,from,to,ord,gone}}}
                from/to ('HH:MM') = alleen in dat deel van de dag; loopt het over middernacht, dan to < from
   Uitkomst:    checklog/<plek>_rt-<JJJJ-MM>     {r:{<DD>:{<HHMM>:{v:{<id>:true|false},at,by}}}}
   De rekenregels (welk blok, welke punten) staan in plekken.js: window.DV_DOORLOPEND_*.
   Proefdraaien op een al afgehandeld blok: zet ?doorlopend=1 achter het adres. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,T=window.DV_DOORLOPEND;
if(!SES||SES.mgmt||!T||!window.claude||!window.claude.use)return;
var KEY=SES.plek,SNOOZE=5*60000,FORCE=/[?&]doorlopend=1\b/.test(location.search);
var S={db:null,cfg:null,logs:{},ready:false,el:null,snooze:0,slot:null,forced:false};
/* 'Later' blijft gelden als je naar een andere pagina gaat */
try{S.snooze=+sessionStorage.getItem('dv.rtLater')||0}catch(e){}

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function rec(slot){return T.record(S.logs,KEY,slot)}
/* niet midden in het typen of over een ander venster heen: dan komt de vraag bij de volgende controle */
function busy(){
  if(document.querySelector('.kc'))return true;
  var m=document.getElementById('modal');if(m&&!m.hidden)return true;
  var a=document.activeElement;return !!a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.id!=='naam';
}
function due(){
  if(!S.ready||S.el||Date.now()<S.snooze)return false;
  var slot=T.slot(new Date());
  if(!T.items(S.cfg,slot.hm).length)return false;
  if(rec(slot)&&!(FORCE&&!S.forced))return false;
  return !busy();
}
function close(){if(S.el){S.el.remove();S.el=null}}
function open(manual){
  if(!S.ready||S.el)return;
  var slot=T.slot(new Date()),items=T.items(S.cfg,slot.hm);
  if(!items.length)return;
  if(!manual&&busy())return;
  S.slot=slot;S.forced=true;
  var nm=(ls('naam')||'').trim(),old=rec(slot);
  S.el=document.createElement('div');S.el.className='kc';S.el.setAttribute('role','dialog');S.el.setAttribute('aria-modal','true');S.el.setAttribute('aria-labelledby','rt-h');
  S.el.innerHTML='<div class="kc-card rt-card"><h2 id="rt-h">Doorlopende taken · '+esc(slot.label)+'</h2><p class="kc-q">Loop deze punten nu na en vink ze af.</p>'
    +'<div class="kc-spots rt-items">'+items.map(function(it){
      return '<label class="kc-spot rt-item"><input type="checkbox" value="'+esc(it.id)+'"'+(old&&old.v&&old.v[it.id]?' checked':'')+'><span><b>'+esc(it.text)+'</b>'+(it.info?'<small>'+esc(it.info)+'</small>':'')+'</span></label>'}).join('')+'</div>'
    +'<div class="field"><label for="rt-naam">Je naam</label><input class="input" id="rt-naam" autocomplete="name" maxlength="60" value="'+esc(nm)+'"></div>'
    +'<p class="gate-msg" id="rt-msg" role="alert" style="min-height:0"></p>'
    +'<div class="kc-btns"><button type="button" class="btn primary" id="rt-all">Alles nagelopen</button><button type="button" class="btn" id="rt-save" hidden>Opslaan wat is aangevinkt</button></div>'
    +'<button type="button" class="gate-back" id="rt-later">Later, vraag het over 5 minuten opnieuw</button></div>';
  document.body.appendChild(S.el);
  S.el.addEventListener('click',onClick);
  S.el.addEventListener('change',sync);
  S.el.addEventListener('keydown',function(ev){if(ev.key==='Escape'){ev.stopPropagation();later()}});
  sync();
  var f=S.el.querySelector(nm?'#rt-all':'#rt-naam');if(f)f.focus();
}
function boxes(){return [].slice.call(S.el.querySelectorAll('.rt-item input'))}
function sync(){
  var b=boxes(),n=b.filter(function(c){return c.checked}).length,sv=S.el.querySelector('#rt-save');
  sv.hidden=!(n>0&&n<b.length);sv.textContent='Opslaan: '+n+' van '+b.length+' nagelopen';
}
function later(){S.snooze=Date.now()+SNOOZE;try{sessionStorage.setItem('dv.rtLater',String(S.snooze))}catch(e){}close()}
function msg(t){var m=S.el&&S.el.querySelector('#rt-msg');if(m)m.textContent=t}
function save(all,btn){
  var f=S.el.querySelector('#rt-naam'),nm=f.value.trim();
  if(!nm){msg('Vul eerst je naam in.');f.focus();return}
  ls('naam',nm);var pf=document.getElementById('naam');if(pf&&!pf.value)pf.value=nm;
  var v={};boxes().forEach(function(c){v[c.value]=all?true:c.checked});
  var slot=S.slot,path='checklog/'+T.docId(KEY,slot),d={},r={};
  d[slot.hm]={v:v,at:new Date().toISOString(),by:nm};r[slot.day.slice(8)]=d;
  var patch={page:KEY,r:r},lab=btn.textContent;btn.disabled=true;btn.textContent='Opslaan…';
  S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)}).then(function(){
    close();
    var t=document.getElementById('toast');
    if(t){t.textContent='Doorlopende taken van '+slot.label+' opgeslagen.';t.hidden=false;setTimeout(function(){t.hidden=true},4000)}
  },function(){btn.disabled=false;btn.textContent=lab;msg('Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.')});
}
function onClick(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.id==='rt-later'){later();return}
  if(el.id==='rt-all'){save(true,el);return}
  if(el.id==='rt-save'){save(false,el)}
}
function tick(){
  /* het halve uur is voorbij terwijl de vraag nog openstond: sluit hem, het nieuwe blok komt vanzelf */
  if(S.el&&S.slot&&T.slot(new Date()).key!==S.slot.key&&!document.querySelector('.rt-item input:checked'))close();
  if(due())open(false);
}

window.DV_DOORLOPEND_OPEN=function(){open(true)};
window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  var a=false,b=false;function ready(){if(a&&b&&!S.ready){S.ready=true;tick()}}
  db.doc('check/'+KEY).onSnapshot(function(s){S.cfg=s.exists?s.data():null;a=true;ready()});
  db.collection('checklog').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_rt-')===0)o[d.id]=d.data()});
    S.logs=o;b=true;ready();
    /* een collega heeft dit blok intussen afgehandeld */
    if(S.el&&S.slot&&rec(S.slot)&&!FORCE&&!document.querySelector('.rt-item input:checked'))close();
  });
  setInterval(tick,20000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)tick()});
});
})();
