/* Sleutelcontrole van de garage, per dienst: tussen 06:00 en 07:00, 14:00 en 15:00 en 22:00 en 23:00 vraagt
   de site of alle parkeersleutels aanwezig zijn; bij "nee" volgt direct de vraag welke sleutel mist.
   Op elke pagina van de receptie (start, checklijsten, parkeren); management ziet de vraag alleen op de parkeerpagina.
   Gegevens: parklog/<plek>_sl-<JJJJ>  {page, k:{<JJJJ-MM-DDTHH>:{ok:true|false, missing:[<plek-id>], note, at, by, was}}}
   De tijdvakken staan in plekken.js (window.DV_SLEUTELTIJD).
   De uitkomst staat in Parkeren > Controle. Testen buiten het tijdvak: zet ?sleutels=1 achter het adres. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null,MODULE=document.body.getAttribute('data-module')||'';
if(!SES||!window.claude||!window.claude.use)return;
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'',parks=PLEKKEN.filter(function(p){return p.park});
var KEY=SES.mgmt?(MODULE==='park'?(pageKey||(parks.length===1?parks[0].key:'')):''):SES.plek;
if(!parks.some(function(p){return p.key===KEY}))return;
var TIJD=window.DV_SLEUTELTIJD,SNOOZE=10*60000,FORCE=/[?&]sleutels=1\b/.test(location.search);
if(!TIJD)return;
var S={db:null,cfg:null,logs:{},ready:false,el:null,step:1,snooze:0,slot:null};
/* 'Later' blijft gelden als je naar een andere pagina gaat */
try{S.snooze=+sessionStorage.getItem('dv.kcLater')||0}catch(e){}

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function p2(n){return (n<10?'0':'')+n}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function docId(slot){return KEY+'_sl-'+slot.day.slice(0,4)}
function record(slot){return TIJD.all(S.logs,KEY)[slot.key]||null}
/* niet midden in het typen of over een ander venster heen: dan komt de vraag bij de volgende controle */
function busy(){
  if(document.querySelector('.kc'))return true;
  var m=document.getElementById('modal');if(m&&!m.hidden)return true;
  var a=document.activeElement;return !!a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&a.id!=='naam';
}
function spots(){
  var o=(S.cfg&&S.cfg.spots)||{};
  return Object.keys(o).map(function(id){var s=o[id]||{};return {id:id,nr:String(s.nr||'?'),garage:s.garage||'',hold:s.hold||'',ord:typeof s.ord==='number'?s.ord:999,gone:s.gone}})
    .filter(function(s){return !s.gone}).sort(function(a,b){return a.ord-b.ord});
}
/* Normaal levert de gast de sleutel na het parkeren weer in, ook bij een langer verblijf. Heeft de receptie
   bij Parkeren "Sleutel mee" aangezet (keyGuest), dan is die sleutel bij de gast en hoort hij niet aan de
   receptie te liggen. Wie de plek nu huurt staat erbij om te weten bij wie je een missende sleutel navraagt. */
function renters(){
  var out={},d=new Date(),td=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
  Object.keys(S.logs).forEach(function(id){
    var bs=S.logs[id]&&S.logs[id].b;if(!bs)return;
    Object.keys(bs).forEach(function(bid){var b=bs[bid];if(b&&!b.gone&&!b.noshow&&b.kind!=='blok'&&b.keyOut&&b.spot&&b.from<=td&&td<=b.to&&!(b.to===td&&b.keyBack))out[b.spot]=b});
  });
  return out;
}
function withGuest(b){return !!(b&&b.keyGuest&&!b.keyBack)}
function label(s){return s.nr+(s.garage?' '+s.garage:'')}
function due(){
  if(!S.ready||S.el)return false;
  if(Date.now()<S.snooze)return false;
  var slot=TIJD.slot(new Date());
  return (FORCE||slot.open)&&!record(slot)&&!busy();
}
function close(){if(S.el){S.el.remove();S.el=null}}
function draw(){
  var ss=spots(),out=renters(),gast=ss.filter(function(s){return withGuest(out[s.id])}),hier=ss.filter(function(s){return !s.hold&&!withGuest(out[s.id])}),vast=ss.filter(function(s){return s.hold&&!withGuest(out[s.id])});
  var nm=(ls('naam')||'').trim(),h;
  if(S.step===1){
    h='<h2 id="kc-h">Sleutelcontrole garage · '+esc(S.slot.label)+'</h2><p class="kc-q">Zijn alle sleutels van de garage aanwezig?</p>'
      +'<div class="note kc-list"><div><b>Alle '+hier.length+' sleutels horen aan de receptie te liggen:</b> '+(hier.length?esc(hier.map(label).join(' · ')):'geen')+'</div>'
      +(gast.length?'<div class="kc-gast"><b>🔑 Bij de gast (hoeft niet aan de receptie te liggen):</b> '+gast.map(function(s){var b=out[s.id];return esc(label(s)+' ('+(b.name||'gast')+(b.room?', kamer '+b.room:'')+')')}).join(' · ')+'</div>'
        :'<div>Een sleutel blijft niet bij de gast, tenzij dat bij Parkeren is aangezet.</div>')
      +(vast.length?'<div><b>Vaste plek:</b> '+vast.map(function(s){return esc(label(s)+' ('+s.hold+')')}).join(' · ')+'</div>':'')+'</div>'
      +'<div class="field"><label for="kc-naam">Je naam</label><input class="input" id="kc-naam" autocomplete="name" maxlength="60" value="'+esc(nm)+'"></div>'
      +'<p class="gate-msg" id="kc-msg" role="alert" style="min-height:0"></p>'
      +'<div class="kc-btns"><button type="button" class="btn primary" id="kc-ja">Ja, alles is aanwezig</button><button type="button" class="btn danger" id="kc-nee">Nee, er mist een sleutel</button></div>'
      +'<button type="button" class="gate-back" id="kc-later">Later, vraag het over 10 minuten opnieuw</button>';
  }else{
    h='<h2 id="kc-h">Welke sleutel mist?</h2><p class="muted" style="margin-top:-6px">Vink elke sleutel aan die niet aan de receptie ligt.</p>'
      +'<div class="kc-spots">'+ss.filter(function(s){return !withGuest(out[s.id])}).map(function(s){var b=out[s.id];
        return '<label class="kc-spot"><input type="checkbox" value="'+esc(s.id)+'"><span><b>'+esc(label(s))+'</b><small>'+esc(b?'plek verhuurd aan '+(b.name||'gast')+(b.room?', kamer '+b.room:''):s.hold?'vast voor '+s.hold:'plek is vrij')+'</small></span></label>'}).join('')+'</div>'
      +(gast.length?'<p class="muted" style="font-size:13.5px">Niet in de lijst, want bij de gast: '+esc(gast.map(label).join(', '))+'.</p>':'')
      +'<div class="field"><label for="kc-note">Opmerking (optioneel)</label><input class="input" id="kc-note" autocomplete="off" maxlength="200" placeholder="bv. gast van kamer 12 is nog niet terug"></div>'
      +'<p class="gate-msg" id="kc-msg" role="alert" style="min-height:0"></p>'
      +'<div class="kc-btns"><button type="button" class="btn" id="kc-terug">Terug</button><button type="button" class="btn primary" id="kc-save">Opslaan</button></div>';
  }
  S.el.querySelector('.kc-card').innerHTML=h;
  var f=S.el.querySelector(S.step===1?(nm?'#kc-ja':'#kc-naam'):'.kc-spot input');if(f)f.focus();
}
function open(){
  if(!S.ready||S.el)return;
  S.step=1;S.slot=TIJD.slot(new Date());
  S.el=document.createElement('div');S.el.className='kc';S.el.setAttribute('role','dialog');S.el.setAttribute('aria-modal','true');S.el.setAttribute('aria-labelledby','kc-h');
  S.el.innerHTML='<div class="kc-card"></div>';
  document.body.appendChild(S.el);
  S.el.addEventListener('click',onClick);
  S.el.addEventListener('keydown',function(ev){if(ev.key==='Escape'){ev.stopPropagation();later()}});
  draw();
}
function later(){S.snooze=Date.now()+SNOOZE;try{sessionStorage.setItem('dv.kcLater',String(S.snooze))}catch(e){}close()}
function msg(t){var m=S.el&&S.el.querySelector('#kc-msg');if(m)m.textContent=t}
function name(){
  var f=S.el.querySelector('#kc-naam'),nm=f?f.value.trim():(ls('naam')||'').trim();
  if(!nm){msg('Vul eerst je naam in.');if(f)f.focus();return null}
  ls('naam',nm);var pf=document.getElementById('naam');if(pf&&!pf.value)pf.value=nm;
  return nm;
}
function save(rec,btn){
  var slot=S.slot,old=record(slot),path='parklog/'+docId(slot),k={},o=renters(),g=Object.keys(o).filter(function(id){return withGuest(o[id])});
  if(g.length)rec.guest=g;
  if(old&&old.ok===false&&!old.was)rec.was={missing:old.missing||[],note:old.note||'',at:old.at||'',by:old.by||''};
  k[slot.key]=rec;
  var patch={page:KEY,k:k},lab=btn.textContent;btn.disabled=true;btn.textContent='Opslaan…';
  S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)}).then(function(){
    close();
    var t=document.getElementById('toast');
    if(t){t.textContent=rec.ok?'Sleutelcontrole opgeslagen: alles aanwezig.':'Sleutelcontrole opgeslagen. De missende sleutel staat in Parkeren bij Controle.';t.hidden=false;setTimeout(function(){t.hidden=true},5000)}
  },function(){btn.disabled=false;btn.textContent=lab;msg('Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.')});
}
function onClick(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.id==='kc-later'){later();return}
  if(el.id==='kc-terug'){S.step=1;draw();return}
  if(el.id==='kc-ja'){var nm=name();if(!nm)return;save({ok:true,missing:[],note:'',at:new Date().toISOString(),by:nm},el);return}
  if(el.id==='kc-nee'){if(!name())return;S.step=2;draw();return}
  if(el.id==='kc-save'){
    var miss=[].slice.call(S.el.querySelectorAll('.kc-spot input:checked')).map(function(c){return c.value});
    if(!miss.length){msg('Vink aan welke sleutel mist.');return}
    save({ok:false,missing:miss,note:S.el.querySelector('#kc-note').value.trim(),at:new Date().toISOString(),by:(ls('naam')||'').trim()},el);
  }
}
function tick(){if(due())open()}

window.DV_SLEUTELS={open:open,key:KEY};
window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  var got=0;function ready(){if(++got>=2){S.ready=true;tick()}}
  var a=false,b=false;
  db.doc('park/'+KEY).onSnapshot(function(s){S.cfg=s.exists?s.data():null;if(!a){a=true;ready()}});
  db.collection('parklog').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.logs=o;if(!b){b=true;ready()}
    /* een collega heeft de controle intussen gedaan: de vraag hoeft niet meer open te staan */
    if(S.el&&S.step===1&&S.slot&&record(S.slot)&&!FORCE)close();
  });
  setInterval(tick,20000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)tick()});
});
})();
