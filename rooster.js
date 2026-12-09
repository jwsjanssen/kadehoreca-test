/* Rooster en uren (Jan Willem, 9 december 2026). Naar voorbeeld van het rooster per team in Eitje.
   Tabs:
   - Rooster: per week, per afdeling een rij met zeven dagen. Management roostert de afdelingen van het eigen onderdeel
     (Admin alles): dienst toevoegen, wijzigen, vorige week kopiëren en publiceren. Een medewerker ziet de
     gepubliceerde diensten van de eigen afdeling(en).
   - Mijn diensten: de komende vier weken en de eigen geklokte tijden.
   - Uren (management): per medewerker gepland tegenover geklokt, afwijkingen, corrigeren met reden, goedkeuren en CSV.
   Alles via de functies voorraad_rooster_* en voorraad_uren_* (supabase/rooster.sql); de database bepaalt wat je ziet. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,view=document.getElementById('view');
if(!SES){view.innerHTML='';return}
var PLEKKEN=window.DV_PLEKKEN||[];
var ORDER=PLEKKEN.map(function(p){return p.key});
var S={api:null,dl:null,tab:'week',week:null,data:null,uren:null,mijn:null,f:'',err:false,edit:null,loading:false};
var toastT;
var DAGEN=['zo','ma','di','wo','do','vr','za'],DAG=['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

function $(s,r){return (r||document).querySelector(s)}
function $all(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function toast(m){var t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function today(){return ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function addDays(s,n){var d=toDate(s);d.setDate(d.getDate()+n);return ymd(d)}
function wday(s){var d=toDate(s).getDay();return d===0?7:d}
function isoWeek(s){var d=toDate(s);d.setDate(d.getDate()+4-wday(s));var y=d.getFullYear(),w=Math.ceil(((d-new Date(y,0,1,12))/864e5+1)/7);return y+'-W'+p2(w)}
function weekMon(w){var m=/^(\d{4})-W(\d{2})$/.exec(w);var j4=ymd(new Date(+m[1],0,4,12));return addDays(addDays(j4,1-wday(j4)),(+m[2]-1)*7)}
function addWeeks(w,n){return isoWeek(addDays(weekMon(w),n*7))}
function weekNr(w){return +w.slice(6)}
function weekRange(w){var a=weekMon(w),b=addDays(a,6),da=toDate(a),db=toDate(b);
  return da.getMonth()===db.getMonth()?da.getDate()+'–'+db.getDate()+' '+MND[db.getMonth()]+' '+db.getFullYear():da.getDate()+' '+MND[da.getMonth()]+' – '+db.getDate()+' '+MND[db.getMonth()]+' '+db.getFullYear()}
function dayShort(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function dayLong(s){var d=toDate(s),w=DAG[d.getDay()];return w.charAt(0).toUpperCase()+w.slice(1)+' '+d.getDate()+' '+MND[d.getMonth()]}
function mins(t){var a=t.split(':');return +a[0]*60+ +a[1]}
function shiftMin(d){var m=mins(d.eind)-mins(d.begin);if(m<=0)m+=1440;return Math.max(0,m-(d.pauze||0))}
function dur(m){m=Math.round(m);var neg=m<0;m=Math.abs(m);return (neg?'-':'')+Math.floor(m/60)+':'+p2(m%60)}
function hm(t){var d=new Date(t);return p2(d.getHours())+':'+p2(d.getMinutes())}
function localDay(t){return ymd(new Date(t))}
function plek(k){return PLEKKEN.filter(function(p){return p.key===k})[0]}
function area(k){var p=plek(k);return p?p.area:k}
function full(k){var p=plek(k);return p?p.loc+' · '+p.area:k}
function ik(){return (S.data&&S.data.ik)||(S.uren&&S.uren.ik)||{}}
function beheer(){return ik().beheer||[]}
function canEdit(k){return beheer().indexOf(k)>=0}
function zie(){var z=ik().zie||[];return ORDER.filter(function(k){return z.indexOf(k)>=0})}

/* ---------- laden ---------- */
function load(){
  if(!S.api)return;
  var w=S.week,van=weekMon(w),tot=addDays(van,6);S.loading=true;
  var calls=[S.api.call('rooster_lezen',{p_van:van,p_tot:tot})];
  if(S.tab==='uren'||S.tab==='mijn')calls.push(S.api.call('uren_lezen',S.tab==='mijn'?{p_van:addDays(today(),-27),p_tot:today()}:{p_van:van,p_tot:tot}));
  if(S.tab==='mijn')calls.push(S.api.call('rooster_lezen',{p_van:today(),p_tot:addDays(today(),27)}));
  Promise.all(calls).then(function(r){
    if(w!==S.week)return;
    S.loading=false;S.err=false;S.data=r[0];
    if(S.tab==='uren')S.uren=r[1];
    if(S.tab==='mijn'){S.uren=r[1];S.mijn=r[2]}
    render();
  },function(){S.loading=false;S.err=true;render()});
}

/* ---------- tabs ---------- */
function setTab(){
  var t=(location.hash||'#week').slice(1);
  if(['week','mijn','uren'].indexOf(t)<0)t='week';
  S.tab=t;
  $all('.tabs a').forEach(function(a){if(a.getAttribute('href')==='#'+t)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
function tabsVisible(){var u=$('#tab-uren');if(u)u.hidden=!beheer().length}

function render(){
  tabsVisible();
  if(S.err){view.innerHTML='<div class="empty"><h3>Laden lukt niet</h3><p>Controleer je internetverbinding en probeer het opnieuw.</p><button type="button" class="btn" data-go="reload">Opnieuw</button></div>';return}
  if(!S.data){view.innerHTML='<div class="empty"><h3>Rooster laden…</h3><p>De diensten worden opgehaald.</p></div>';return}
  if(S.tab==='uren'&&!beheer().length){location.hash='#week';return}
  view.innerHTML=S.tab==='mijn'?renderMijn():S.tab==='uren'?renderUren():renderWeek();
}
function weekBar(){
  var cur=isoWeek(today());
  return '<div class="daybar"><button type="button" class="btn iconbtn" data-week="-1" aria-label="Vorige week">‹</button>'
    +'<div class="dy"><b>'+(S.week===cur?'Deze week · ':'')+'Week '+weekNr(S.week)+'</b><span class="muted">'+weekRange(S.week)+'</span></div>'
    +'<button type="button" class="btn iconbtn" data-week="1" aria-label="Volgende week">›</button>'
    +(S.week!==cur?'<button type="button" class="btn ghost rs-now" data-week="0">Naar deze week</button>':'')+'</div>';
}

/* ---------- rooster per week ---------- */
function renderWeek(){
  var van=weekMon(S.week),days=[0,1,2,3,4,5,6].map(function(i){return addDays(van,i)}),td=today();
  var ds=S.data.diensten||[],me=ik().id,pl=zie(),bh=beheer();
  if(S.f&&pl.indexOf(S.f)>=0)pl=[S.f];
  var concept=ds.filter(function(d){return !d.pub&&canEdit(d.plek)&&(!S.f||d.plek===S.f)}).length;
  var h='<section class="stack">'+weekBar();
  if(zie().length>1||bh.length){
    h+='<div class="rs-tools">';
    if(zie().length>1)h+='<select class="input rs-f" id="rs-f" aria-label="Toon afdeling"><option value="">Alle afdelingen</option>'
      +zie().map(function(k){return '<option value="'+k+'"'+(S.f===k?' selected':'')+'>'+esc(full(k))+'</option>'}).join('')+'</select>';
    if(bh.length){
      h+='<button type="button" class="btn" data-go="copy">Vorige week kopiëren</button>';
      h+=concept?'<button type="button" class="btn primary" data-go="pub">Publiceren ('+concept+')</button>':'<span class="pill good">Alles gepubliceerd</span>';
    }
    h+='</div>';
    if(concept)h+='<p class="note"><span>'+concept+' '+(concept===1?'dienst is':'diensten zijn')+' nog niet gepubliceerd.</span> <span>Medewerkers zien die pas na publiceren.</span></p>';
  }
  if(!pl.length)h+='<div class="card empty"><h3>Geen rooster</h3><p>Je bent nog niet aan een afdeling gekoppeld. Vraag het management om je toe te voegen.</p></div>';
  pl.forEach(function(k){
    var mine=ds.filter(function(d){return d.plek===k});
    var tot=mine.reduce(function(s,d){return s+shiftMin(d)},0),edit=canEdit(k);
    h+='<div class="card rs-team"><div class="spread rs-thead"><h3>'+esc(full(k))+'</h3><span class="muted">'+mine.length+' '+(mine.length===1?'dienst':'diensten')+' · '+dur(tot)+' uur</span></div><div class="rs-grid">';
    days.forEach(function(day){
      var list=mine.filter(function(d){return d.datum===day}),dm=list.reduce(function(s,d){return s+shiftMin(d)},0);
      h+='<div class="rs-day'+(day===td?' today':'')+'"><div class="rs-dh"><b>'+dayShort(day)+'</b>'+(dm?'<small class="muted">'+dur(dm)+'</small>':'')+'</div>';
      list.forEach(function(d){
        h+='<button type="button" class="rs-shift'+(d.pub?'':' concept')+(me&&d.mw===me?' mine':'')+(d.vrij&&!d.naam?' open':'')+'"'+(edit?' data-edit="'+esc(d.id)+'"':' data-view="'+esc(d.id)+'"')+'>'
          +'<b class="num">'+esc(d.begin)+'–'+esc(d.eind)+'</b>'+(d.pauze?'<small class="muted"> ('+d.pauze+')</small>':'')
          +'<span class="rs-who">'+(d.naam?nm(d.naam):'<i>Open dienst</i>')+'</span>'
          +(d.notitie?'<small class="rs-note">'+esc(d.notitie)+'</small>':'')
          +(d.pub?'':'<small class="rs-tag">concept</small>')+'</button>';
      });
      if(edit)h+='<button type="button" class="rs-add" data-new="'+k+'|'+day+'" aria-label="Dienst toevoegen op '+esc(dayLong(day))+'">+</button>';
      h+='</div>';
    });
    h+='</div></div>';
  });
  return h+'</section>';
}

/* ---------- dienst toevoegen / wijzigen ---------- */
function openModal(html){var m=$('#modal');m.innerHTML='<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">'+html+'</div>';m.hidden=false}
function closeModal(){var m=$('#modal');m.hidden=true;m.innerHTML='';S.edit=null}
function people(k){
  var all=(S.data.medewerkers||[]);
  var a=all.filter(function(m){return m.plekken.indexOf(k)>=0}),b=all.filter(function(m){return m.plekken.indexOf(k)<0});
  return {a:a,b:b};
}
function mwOptions(k,sel,vrij){
  var p=people(k);
  function o(m){return '<option value="'+esc(m.id)+'"'+(m.id===sel?' selected':'')+'>'+esc(m.naam)+'</option>'}
  return '<option value="">Open dienst (nog niemand)</option>'
    +(p.a.length?'<optgroup label="'+esc(area(k))+'">'+p.a.map(o).join('')+'</optgroup>':'')
    +(p.b.length?'<optgroup label="Andere afdelingen">'+p.b.map(o).join('')+'</optgroup>':'')
    +'<option value="__vrij"'+(vrij?' selected':'')+'>Andere naam (bv. ZZP)</option>';
}
function openShift(id,k,day){
  var d=id?(S.data.diensten||[]).filter(function(x){return x.id===id})[0]:null;
  if(d){k=d.plek;day=d.datum}
  S.edit={id:id||null};
  var vrij=!!(d&&d.vrij&&d.naam);
  var h='<h2>'+(d?'Dienst wijzigen':'Dienst toevoegen')+'</h2>'
    +'<div class="grid2"><div class="field"><label for="rs-plek">Afdeling</label><select class="input" id="rs-plek">'+beheer().filter(function(x){return ORDER.indexOf(x)>=0}).sort(function(a,b){return ORDER.indexOf(a)-ORDER.indexOf(b)}).map(function(x){return '<option value="'+x+'"'+(x===k?' selected':'')+'>'+esc(full(x))+'</option>'}).join('')+'</select></div>'
    +'<div class="field"><label for="rs-dag">Datum</label><input class="input" type="date" id="rs-dag" value="'+esc(day)+'"></div></div>'
    +'<div class="grid3"><div class="field"><label for="rs-b">Begin</label><input class="input" type="time" id="rs-b" value="'+esc(d?d.begin:'')+'" step="300"></div>'
    +'<div class="field"><label for="rs-e">Eind</label><input class="input" type="time" id="rs-e" value="'+esc(d?d.eind:'')+'" step="300"></div>'
    +'<div class="field"><label for="rs-p">Pauze</label><select class="input" id="rs-p">'+[0,15,30,45,60,90].map(function(n){return '<option value="'+n+'"'+((d?d.pauze:30)===n?' selected':'')+'>'+n+' min</option>'}).join('')+'</select></div></div>'
    +'<div class="rs-quick" aria-label="Snel kiezen">'+[['07:00','15:00'],['09:00','17:00'],['15:00','23:00'],['23:00','07:00']].map(function(t){return '<button type="button" class="btn ghost" data-quick="'+t[0]+'|'+t[1]+'">'+t[0]+'–'+t[1]+'</button>'}).join('')+'</div>'
    +'<div class="field"><label for="rs-mw">Medewerker</label><select class="input" id="rs-mw">'+mwOptions(k,d&&d.mw,vrij)+'</select></div>'
    +'<div class="field" id="rs-vrijw"'+(vrij?'':' hidden')+'><label for="rs-vrij">Naam</label><input class="input" id="rs-vrij" maxlength="60" autocomplete="off" value="'+esc(vrij?d.naam:'')+'" placeholder="bv. ZZP nachtreceptie"></div>'
    +'<div class="field"><label for="rs-n">Opmerking (mag leeg)</label><input class="input" id="rs-n" maxlength="300" autocomplete="off" value="'+esc(d&&d.notitie||'')+'" placeholder="bv. Als het rustig is eerder naar huis"></div>'
    +'<p class="muted" id="rs-len"></p>'
    +'<label class="rs-chk"><input type="checkbox" id="rs-pub"'+(d&&d.pub?' checked':'')+'> Meteen publiceren (medewerkers zien de dienst direct)</label>'
    +'<p class="gate-msg" id="rs-msg" role="alert"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-go="save">Opslaan</button><button type="button" class="btn" data-close>Annuleren</button>'
    +(d?'<button type="button" class="btn danger rs-del" data-go="del">Verwijderen</button>':'')+'</div>';
  openModal(h);syncLen();
  setTimeout(function(){var f=$('#rs-b');if(f&&!f.value)f.focus()},30);
}
function viewShift(id){
  var d=(S.data.diensten||[]).filter(function(x){return x.id===id})[0];if(!d)return;
  openModal('<h2>'+esc(dayLong(d.datum))+'</h2><p><b class="num">'+esc(d.begin)+'–'+esc(d.eind)+'</b> · '+esc(full(d.plek))+'</p>'
    +'<p>'+(d.naam?nm(d.naam):'Open dienst')+(d.pauze?' · <span>pauze</span> '+d.pauze+' min':'')+' · '+dur(shiftMin(d))+' uur</p>'
    +(d.notitie?'<p class="note">'+esc(d.notitie)+'</p>':'')+'<button type="button" class="btn" data-close>Sluiten</button>');
}
function syncLen(){
  var b=$('#rs-b'),e=$('#rs-e'),el=$('#rs-len');if(!b||!el)return;
  el.textContent=b.value&&e.value&&b.value!==e.value?'Lengte: '+dur(shiftMin({begin:b.value,eind:e.value,pauze:+$('#rs-p').value}))+' uur (zonder pauze)'+(mins(e.value)<=mins(b.value)?' · eindigt de volgende dag':''):'';
}
var RSN={rechten:'Je mag deze afdeling niet roosteren.',tijd:'Vul een begin- en eindtijd in (niet gelijk).',medewerker:'Deze medewerker is niet (meer) actief.',naam:'De naam is te lang.',weg:'Deze dienst bestaat niet meer.'};
function saveShift(btn){
  var msg=$('#rs-msg'),k=$('#rs-plek').value,day=$('#rs-dag').value,b=$('#rs-b').value,e=$('#rs-e').value,mw=$('#rs-mw').value,vrij=$('#rs-vrij').value.trim();
  if(!day){msg.textContent='Kies een datum.';return}
  if(!b||!e||b===e){msg.textContent=RSN.tijd;return}
  if(mw==='__vrij'&&!vrij){msg.textContent='Vul de naam in.';return}
  btn.disabled=true;msg.textContent='';
  S.api.call('rooster_opslaan',{p_id:S.edit.id,p_plek:k,p_datum:day,p_begin:b.slice(0,5),p_eind:e.slice(0,5),p_pauze:+$('#rs-p').value,
    p_mw:mw&&mw!=='__vrij'?mw:null,p_naam:mw==='__vrij'?vrij:null,p_notitie:$('#rs-n').value,p_pub:$('#rs-pub').checked}).then(function(r){
    btn.disabled=false;
    if(!r||!r.ok){msg.textContent=RSN[r&&r.reason]||'Opslaan lukt niet.';return}
    closeModal();toast('Dienst opgeslagen.');
    if(isoWeek(day)!==S.week){S.week=isoWeek(day)}
    load();
  },function(){btn.disabled=false;msg.textContent='Opslaan lukt niet. Controleer je internetverbinding.'});
}
function delShift(btn){
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Zeker weten? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('rooster_verwijderen',{p_id:S.edit.id}).then(function(r){
    if(!r||!r.ok){btn.disabled=false;$('#rs-msg').textContent=RSN[r&&r.reason]||'Verwijderen lukt niet.';return}
    closeModal();toast('Dienst verwijderd.');load();
  },function(){btn.disabled=false;$('#rs-msg').textContent='Verwijderen lukt niet.'});
}
function publish(btn){
  var van=weekMon(S.week);btn.disabled=true;
  S.api.call('rooster_publiceren',{p_van:van,p_tot:addDays(van,6),p_plekken:S.f?[S.f]:[]}).then(function(r){
    toast((r&&r.n||0)+' '+((r&&r.n)===1?'dienst':'diensten')+' gepubliceerd.');load();
  },function(){btn.disabled=false;toast('Publiceren lukt niet.')});
}
function copyWeek(btn){
  var n=(S.data.diensten||[]).filter(function(d){return canEdit(d.plek)&&(!S.f||d.plek===S.f)}).length;
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent=n?'Er staan al '+n+' diensten. Toch kopiëren? Tik nog eens':'Week '+weekNr(addWeeks(S.week,-1))+' kopiëren? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('rooster_kopieren',{p_van:weekMon(addWeeks(S.week,-1)),p_naar:weekMon(S.week),p_plekken:S.f?[S.f]:[]}).then(function(r){
    toast(r&&r.ok?(r.n||0)+' '+(r.n===1?'dienst':'diensten')+' gekopieerd als concept.':'Kopiëren lukt niet.');load();
  },function(){btn.disabled=false;toast('Kopiëren lukt niet.')});
}

/* ---------- mijn diensten ---------- */
function renderMijn(){
  var me=ik().id,h='<section class="stack">';
  if(!me)return h+'<div class="card empty"><h3>Geen persoonlijke code</h3><p>Je eigen diensten en uren zie je als je inlogt met je eigen code.</p></div></section>';
  var ds=((S.mijn&&S.mijn.diensten)||[]).filter(function(d){return d.mw===me&&d.pub});
  h+='<div class="card"><h3>Mijn diensten</h3><p class="muted">De komende vier weken.</p>';
  if(!ds.length)h+='<p class="muted rs-none">Er staan nog geen diensten voor je in het rooster.</p>';
  else h+='<ul class="rs-mylist">'+ds.map(function(d){
    return '<li'+(d.datum===today()?' class="today"':'')+'><span class="rs-mydate">'+esc(dayLong(d.datum))+'</span><b class="num">'+esc(d.begin)+'–'+esc(d.eind)+'</b><span class="muted">'+esc(full(d.plek))+(d.pauze?' · <span>pauze</span> '+d.pauze+' min':'')+'</span>'+(d.notitie?'<small>'+esc(d.notitie)+'</small>':'')+'</li>'}).join('')+'</ul>';
  h+='</div>';
  var ks=((S.uren&&S.uren.klok)||[]).filter(function(k){return k.mw===me}).reverse();
  var tot=ks.reduce(function(s,k){return s+worked(k)},0);
  h+='<div class="card"><div class="spread"><h3>Mijn geklokte uren</h3><span class="muted">laatste 4 weken · '+dur(tot)+' uur</span></div>';
  if(!ks.length)h+='<p class="muted rs-none">Nog niets geklokt. Klokken doe je op de tablet in de zaak.</p>';
  else h+='<ul class="rs-mylist">'+ks.map(function(k){
    return '<li><span class="rs-mydate">'+esc(dayLong(localDay(k.in)))+'</span><b class="num">'+hm(k.in)+'–'+(k.uit?hm(k.uit):'…')+'</b><span class="muted">'+(k.uit?dur(worked(k))+' uur':'nog ingeklokt')+(k.goed?' · <span>goedgekeurd</span>':'')+'</span></li>'}).join('')+'</ul>';
  return h+'</div></section>';
}

/* ---------- uren (management) ---------- */
/* de dienst bij een geklokte tijd: de gekoppelde dienst, anders een dienst van dezelfde persoon op dezelfde dag */
function dienstOf(k){
  var ds=(S.uren&&S.uren.diensten)||[];
  return ds.filter(function(d){return d.id===k.dienst})[0]||ds.filter(function(d){return d.mw===k.mw&&d.datum===localDay(k.in)})[0]||null;
}
function pauzeOf(k){if(k.pauze!=null)return k.pauze;var d=dienstOf(k);return d?d.pauze:0}
function worked(k){if(!k.uit)return 0;return Math.max(0,(Date.parse(k.uit)-Date.parse(k.in))/60000-pauzeOf(k))}
function flags(k){
  var f=[],d=dienstOf(k);
  if(!k.uit)f.push(Date.now()-Date.parse(k.in)>16*3600000?['bad','vergeten uit te klokken']:['good','nu ingeklokt']);
  if(!d)f.push(['warn','zonder dienst']);
  else{
    var start=toDate(d.datum);start.setHours(+d.begin.slice(0,2),+d.begin.slice(3),0,0);
    var late=(Date.parse(k.in)-start.getTime())/60000;if(late>5)f.push(['warn',Math.round(late)+' min te laat']);
  }
  if(k.correcties&&k.correcties.length)f.push(['','gecorrigeerd']);
  return f;
}
function renderUren(){
  var van=weekMon(S.week),days=[0,1,2,3,4,5,6].map(function(i){return addDays(van,i)});
  var U=S.uren||{klok:[],diensten:[]},ks=U.klok||[],ds=(U.diensten||[]).filter(function(d){return d.mw});
  if(S.f){ks=ks.filter(function(k){return k.plek===S.f});ds=ds.filter(function(d){return d.plek===S.f})}
  var ppl={};
  ds.forEach(function(d){(ppl[d.mw]=ppl[d.mw]||{id:d.mw,naam:d.naam})});
  ks.forEach(function(k){(ppl[k.mw]=ppl[k.mw]||{id:k.mw,naam:k.naam})});
  var list=Object.keys(ppl).map(function(id){return ppl[id]}).sort(function(a,b){return String(a.naam).localeCompare(String(b.naam),'nl')});
  var open=ks.filter(function(k){return k.uit&&!k.goed});
  var h='<section class="stack">'+weekBar()+'<div class="rs-tools">';
  if(zie().length>1)h+='<select class="input rs-f" id="rs-f" aria-label="Toon afdeling"><option value="">Alle afdelingen</option>'
    +beheer().filter(function(k){return ORDER.indexOf(k)>=0}).sort(function(a,b){return ORDER.indexOf(a)-ORDER.indexOf(b)}).map(function(k){return '<option value="'+k+'"'+(S.f===k?' selected':'')+'>'+esc(full(k))+'</option>'}).join('')+'</select>';
  h+='<button type="button" class="btn" data-go="addtime">+ Tijd toevoegen</button>'
    +'<button type="button" class="btn" data-go="csv">Download week '+weekNr(S.week)+' (CSV)</button>'
    +(open.length?'<button type="button" class="btn primary" data-go="approve">Goedkeuren ('+open.length+')</button>':'')+'</div>';
  var tp=ds.reduce(function(s,d){return s+shiftMin(d)},0),tk=ks.reduce(function(s,k){return s+worked(k)},0);
  h+='<div class="stats"><div class="stat"><span class="v num">'+dur(tp)+'</span><span class="muted">gepland</span></div><div class="stat"><span class="v num">'+dur(tk)+'</span><span class="muted">geklokt</span></div>'
    +'<div class="stat"><span class="v num">'+ks.filter(function(k){return flags(k).some(function(f){return f[0]==='bad'||f[0]==='warn'})}).length+'</span><span class="muted">om te controleren</span></div></div>';
  if(!list.length)return h+'<div class="card empty"><h3>Nog geen uren deze week</h3><p>Hier komen de geplande diensten en de geklokte tijden van je afdelingen.</p></div></section>';
  h+='<div class="card rs-uren"><div class="rs-utable" role="table" aria-label="Uren per medewerker"><div class="rs-urow rs-uhead" role="row"><span role="columnheader">Medewerker</span>'
    +days.map(function(d){return '<span role="columnheader">'+dayShort(d)+'</span>'}).join('')+'<span role="columnheader">Week</span></div>';
  list.forEach(function(p){
    var pd=ds.filter(function(d){return d.mw===p.id}),pk=ks.filter(function(k){return k.mw===p.id});
    h+='<div class="rs-urow" role="row"><span class="rs-uname" role="rowheader">'+nm(p.naam)+'</span>';
    days.forEach(function(day){
      var dd=pd.filter(function(d){return d.datum===day}),kk=pk.filter(function(k){return localDay(k.in)===day});
      h+='<span class="rs-ucell" role="cell"><span class="rs-dl">'+dayShort(day)+'</span>'
        +dd.map(function(d){return '<small class="rs-plan">'+esc(d.begin)+'–'+esc(d.eind)+(d.pub?'':' <span>(concept)</span>')+'</small>'}).join('')
        +kk.map(function(k){var fl=flags(k);
          return '<button type="button" class="rs-klok'+(k.goed?' ok':'')+(fl.some(function(f){return f[0]==='bad'})?' bad':fl.some(function(f){return f[0]==='warn'})?' warn':'')+'" data-klok="'+esc(k.id)+'">'
            +'<b class="num">'+hm(k.in)+'–'+(k.uit?hm(k.uit):'…')+'</b>'+(k.uit?'<small>'+dur(worked(k))+'</small>':'')
            +(fl.length?'<small class="rs-fl">'+fl.map(function(f){return esc(f[1])}).join(' · ')+'</small>':'')+(k.goed?'<small class="rs-fl">✓ <span>goedgekeurd</span></small>':'')+'</button>'}).join('')
        +'</span>';
    });
    var a=pd.reduce(function(s,d){return s+shiftMin(d)},0),b=pk.reduce(function(s,k){return s+worked(k)},0);
    h+='<span class="rs-utot" role="cell"><b class="num">'+dur(b)+'</b><small class="muted">van '+dur(a)+'</small>'+(a&&Math.abs(b-a)>=15?'<small class="'+(b>a?'rs-plus':'rs-min')+'">'+(b>a?'+':'')+dur(b-a)+'</small>':'')+'</span></div>';
  });
  return h+'</div></div><p class="muted rs-uitleg">Gewerkt = geklokte tijd min de pauze uit het rooster. Tik op een geklokte tijd om hem te corrigeren of weg te halen; een correctie vraagt altijd een reden.</p></section>';
}
function toLocalInput(t){var d=new Date(t);return {day:ymd(d),time:p2(d.getHours())+':'+p2(d.getMinutes())}}
function openTime(id){
  var k=id?((S.uren&&S.uren.klok)||[]).filter(function(x){return x.id===id})[0]:null;
  S.edit={id:id||null,klok:k};
  var mws=(S.data.medewerkers||[]),inn=k?toLocalInput(k.in):{day:today(),time:''},uit=k&&k.uit?toLocalInput(k.uit):{time:''};
  var pls=beheer().filter(function(x){return ORDER.indexOf(x)>=0}).sort(function(a,b){return ORDER.indexOf(a)-ORDER.indexOf(b)});
  var h='<h2>'+(k?'Geklokte tijd corrigeren':'Tijd toevoegen')+'</h2>'
    +(k?'<p><b>'+nm(k.naam)+'</b></p>':'<div class="field"><label for="ut-mw">Medewerker</label><select class="input" id="ut-mw"><option value="">Kies…</option>'+mws.map(function(m){return '<option value="'+esc(m.id)+'">'+esc(m.naam)+'</option>'}).join('')+'</select></div>')
    +'<div class="grid2"><div class="field"><label for="ut-plek">Afdeling</label><select class="input" id="ut-plek">'+pls.map(function(x){return '<option value="'+x+'"'+(k&&k.plek===x?' selected':'')+'>'+esc(full(x))+'</option>'}).join('')+'</select></div>'
    +'<div class="field"><label for="ut-dag">Datum</label><input class="input" type="date" id="ut-dag" value="'+esc(inn.day)+'"></div></div>'
    +'<div class="grid3"><div class="field"><label for="ut-in">In</label><input class="input" type="time" id="ut-in" value="'+esc(inn.time)+'"></div>'
    +'<div class="field"><label for="ut-uit">Uit</label><input class="input" type="time" id="ut-uit" value="'+esc(uit.time)+'"></div>'
    +'<div class="field"><label for="ut-p">Pauze (min)</label><input class="input" type="number" id="ut-p" min="0" max="240" step="5" value="'+esc(k?pauzeOf(k):'')+'" placeholder="uit rooster"></div></div>'
    +'<p class="muted">Uit leeg laten = nog ingeklokt. Eindigt de tijd na middernacht, dan telt de uittijd voor de volgende dag.</p>'
    +'<div class="field"><label for="ut-r">Reden</label><input class="input" id="ut-r" maxlength="200" autocomplete="off" placeholder="bv. Vergeten uit te klokken, volgens rooster"></div>'
    +(k&&k.correcties&&k.correcties.length?'<div class="rs-hist"><b>Eerder gecorrigeerd</b><ul>'+k.correcties.map(function(c){return '<li>'+new Date(c.at).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'})+' · '+nm(c.door||'')+': '+esc(c.reden||'')+(c.oud?' <span class="muted">(was '+hm(c.oud.in)+'–'+(c.oud.uit?hm(c.oud.uit):'…')+')</span>':'')+'</li>'}).join('')+'</ul></div>':'')
    +'<p class="gate-msg" id="ut-msg" role="alert"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-go="savetime">Opslaan</button><button type="button" class="btn" data-close>Annuleren</button>'
    +(k?'<button type="button" class="btn danger rs-del" data-go="deltime">Weghalen</button>':'')+'</div>';
  openModal(h);
}
var UTN={reden:'Vul een reden in.',tijd:'De tijden kloppen niet (uit moet na in, en hooguit 20 uur).',rechten:'Je mag de uren van deze afdeling niet wijzigen.',medewerker:'Kies een medewerker.',weg:'Deze tijd bestaat niet meer.'};
function saveTime(btn){
  var msg=$('#ut-msg'),day=$('#ut-dag').value,ti=$('#ut-in').value,to=$('#ut-uit').value,r=$('#ut-r').value.trim(),pz=$('#ut-p').value;
  var mw=S.edit.klok?S.edit.klok.mw:($('#ut-mw')||{}).value;
  if(!mw){msg.textContent=UTN.medewerker;return}
  if(!day||!ti){msg.textContent='Vul de datum en de tijd van inklokken in.';return}
  if(!r){msg.textContent=UTN.reden;return}
  var a=toDate(day);a.setHours(+ti.slice(0,2),+ti.slice(3,5),0,0);
  var b=null;if(to){b=toDate(day);b.setHours(+to.slice(0,2),+to.slice(3,5),0,0);if(b<=a)b.setDate(b.getDate()+1)}
  btn.disabled=true;msg.textContent='';
  S.api.call('uren_opslaan',{p_id:S.edit.id,p_mw:mw,p_plek:$('#ut-plek').value,p_in:a.toISOString(),p_uit:b?b.toISOString():null,p_pauze:pz===''?null:Math.max(0,Math.min(240,+pz)),p_reden:r}).then(function(x){
    btn.disabled=false;
    if(!x||!x.ok){msg.textContent=UTN[x&&x.reason]||'Opslaan lukt niet.';return}
    closeModal();toast('Opgeslagen.');load();
  },function(){btn.disabled=false;msg.textContent='Opslaan lukt niet. Controleer je internetverbinding.'});
}
function delTime(btn){
  var r=$('#ut-r').value.trim(),msg=$('#ut-msg');
  if(!r){msg.textContent='Vul eerst bij Reden in waarom deze tijd weg moet.';$('#ut-r').focus();return}
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent='Zeker weten? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('uren_verwijderen',{p_id:S.edit.id,p_reden:r}).then(function(x){
    if(!x||!x.ok){btn.disabled=false;msg.textContent=UTN[x&&x.reason]||'Weghalen lukt niet.';return}
    closeModal();toast('Tijd weggehaald.');load();
  },function(){btn.disabled=false;msg.textContent='Weghalen lukt niet.'});
}
function approve(btn){
  var ids=((S.uren&&S.uren.klok)||[]).filter(function(k){return k.uit&&!k.goed&&(!S.f||k.plek===S.f)}).map(function(k){return k.id});
  if(btn.getAttribute('data-sure')!=='1'){btn.setAttribute('data-sure','1');btn.textContent=ids.length+' tijden goedkeuren? Tik nog eens';return}
  btn.disabled=true;
  S.api.call('uren_goedkeuren',{p_ids:ids}).then(function(r){toast((r&&r.n||0)+' goedgekeurd.');load()},function(){btn.disabled=false;toast('Goedkeuren lukt niet.')});
}
function csv(){
  var U=S.uren||{klok:[]},ks=(U.klok||[]).filter(function(k){return !S.f||k.plek===S.f});
  function c(v){v=String(v==null?'':v);return /[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
  function dec(m){return (Math.round(m/60*100)/100).toFixed(2).replace('.',',')}
  var rows=[['Medewerker','Afdeling','Datum','In','Uit','Pauze (min)','Gewerkt (uren)','Gepland','Goedgekeurd door','Correcties']];
  ks.forEach(function(k){var d=dienstOf(k);
    rows.push([k.naam,full(k.plek||''),localDay(k.in),hm(k.in),k.uit?hm(k.uit):'',pauzeOf(k),k.uit?dec(worked(k)):'',d?d.begin+'-'+d.eind:'',k.goed||'',(k.correcties||[]).map(function(x){return x.reden}).join(' / ')])});
  var tot={};ks.forEach(function(k){tot[k.naam]=(tot[k.naam]||0)+worked(k)});
  rows.push([]);rows.push(['Totaal per medewerker']);
  Object.keys(tot).sort().forEach(function(n){rows.push([n,'','','','','',dec(tot[n])])});
  var txt='﻿'+rows.map(function(r){return r.map(c).join(';')}).join('\r\n');
  var name='uren_'+S.week+(S.f?'_'+S.f:'')+'.csv';
  if(S.dl)S.dl.save({data:txt,filename:name}).then(null,function(){toast('Downloaden lukt niet.')});
}

/* ---------- gebeurtenissen ---------- */
document.addEventListener('click',function(ev){
  var b=ev.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-week')){var n=+b.getAttribute('data-week');S.week=n===0?isoWeek(today()):addWeeks(S.week,n);S.data=S.data;render();load();return}
  if(b.hasAttribute('data-new')){var a=b.getAttribute('data-new').split('|');openShift(null,a[0],a[1]);return}
  if(b.hasAttribute('data-edit')){openShift(b.getAttribute('data-edit'));return}
  if(b.hasAttribute('data-view')){viewShift(b.getAttribute('data-view'));return}
  if(b.hasAttribute('data-klok')){openTime(b.getAttribute('data-klok'));return}
  if(b.hasAttribute('data-quick')){var q=b.getAttribute('data-quick').split('|');$('#rs-b').value=q[0];$('#rs-e').value=q[1];$('#rs-b').dispatchEvent(new Event('input',{bubbles:true}));syncLen();return}
  if(b.hasAttribute('data-close')){closeModal();return}
  var go=b.getAttribute('data-go');
  if(go==='save')saveShift(b);
  else if(go==='del')delShift(b);
  else if(go==='pub')publish(b);
  else if(go==='copy')copyWeek(b);
  else if(go==='addtime')openTime(null);
  else if(go==='savetime')saveTime(b);
  else if(go==='deltime')delTime(b);
  else if(go==='approve')approve(b);
  else if(go==='csv')csv();
  else if(go==='reload'){S.err=false;render();load()}
});
document.addEventListener('change',function(ev){
  var t=ev.target;
  if(t.id==='rs-f'){S.f=t.value;render();return}
  if(t.id==='rs-mw'){var w=$('#rs-vrijw');if(w)w.hidden=t.value!=='__vrij';if(t.value==='__vrij'){var f=$('#rs-vrij');if(f)f.focus()}return}
  if(t.id==='rs-plek'){var mw=$('#rs-mw'),cur=mw.value;mw.innerHTML=mwOptions(t.value,cur,cur==='__vrij');return}
  if(t.id==='rs-b'||t.id==='rs-e'||t.id==='rs-p')syncLen();
});
document.addEventListener('input',function(ev){if(ev.target.id==='rs-b'||ev.target.id==='rs-e')syncLen()});
$('#modal').addEventListener('click',function(ev){if(ev.target.id==='modal')closeModal()});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&!$('#modal').hidden)closeModal()});
window.addEventListener('hashchange',function(){var old=S.tab;setTab();if(S.tab!==old){if(S.tab==='mijn')S.mijn=null;render();load()}});

var where=document.getElementById('where');if(where)where.textContent=SES.label;
var wk=/[?&]w=(\d{4}-W\d{2})/.exec(location.search);
S.week=wk?wk[1]:isoWeek(today());
setTab();render();
Promise.all([window.claude.use('rpc'),window.claude.use('downloads')]).then(function(r){
  S.api=r[0];S.dl=r[1];
  if(!S.api){S.err=true;render();return}
  load();
  /* collega's roosteren tegelijk: elke minuut verversen als er geen venster open is */
  setInterval(function(){if(!document.hidden&&$('#modal').hidden)load()},60000);
});
})();
