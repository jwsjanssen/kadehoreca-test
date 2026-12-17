/* Kamercontrole en kamerborg (receptie). Twee pagina's, één bestand:
     kamercontrole/?p=<plek>  (data-module="kamer")  elke dag een aantal kamers (standaard 5) controleren met een
                              scorekaart: per punt een score van 1 tot 5, en de techniek met ja of nee
     kamerborg/?p=<plek>      (data-module="borg")   contante kamerborg: wie, welke kamer, aankomst, vertrek, bedrag,
                              en wanneer het is terugbetaald
   Gegevens en rekenregels: DV_KAMERS in plekken.js. Opmaak: kamers.css.
   Een controle wordt niet achteraf herschreven; verwijderen kan alleen management (met reden).
   Een aandachtspunt (score 1 of 2, of iets dat niet werkt) krijgt een foto en een korte toelichting, en gaat bij het
   opslaan meteen als melding naar het logboek: de schoonmaakpunten naar Kamers + Housekeeping, de techniek naar
   Kamers + Technische dienst (die ziet alleen die melding). De foto's staan bij de melding (logfoto/…, zoals in het
   logboek) en de controle onthoudt waar: fp {<punt>:[pad]}, log {hk,td:{doc,id}}. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null,R=window.DV_KAMERS;
var MODULE=document.body.getAttribute('data-module')||'',BORG=MODULE==='borg';
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES||!R){if(!SES)view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.kamers});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Deze afdeling heeft geen kamercontrole of kamerborg.</p></div>';var t0=document.querySelector('.tabs');if(t0)t0.hidden=true;return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt;

var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],
    MAAND=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
var S={db:null,docs:{},logs:{},fotos:{},cfg:null,ready:false,view:BORG?'borg':'vandaag',month:null,q:'',form:null};
var toastT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function today(){return ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function addMonths(m,n){var d=toDate(m+'-01');d.setMonth(d.getMonth()+n);return ymd(d).slice(0,7)}
function dayLabel(s){if(!s)return '';var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function tijd(iso){var d=new Date(iso);return isNaN(d)?'':p2(d.getHours())+':'+p2(d.getMinutes())}
function newId(p){return p+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function dec(x){return x==null?'–':(Math.round(x*10)/10).toFixed(1).replace('.',',')}
function eur(x){var s=(Math.round((x||0)*100)/100).toFixed(2).replace('.',',');return '€ '+s.replace(/,00$/,'')}
function parseEur(s){s=String(s||'').replace(/[€\s]/g,'').replace(',','.');return /^\d+(\.\d{1,2})?$/.test(s)?+s:NaN}
function n(x,een,meer){return x+' '+(x===1?een:meer)}
function nm(s){return '<span translate="no">'+esc(s)+'</span>'}
function toast(msg){var t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function openModal(html){var m=$('#modal');m.innerHTML='<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">'+html+'</div>';m.hidden=false;var f=$('.sheet',m);if(f)f.focus()}
function closeModal(){var m=$('#modal');m.hidden=true;m.innerHTML='';if(S.ready&&!S.form)render()}
function modalOpen(){return !$('#modal').hidden}
function naamVeld(id){return '<div class="field"><label for="'+id+'">Je naam</label><input class="input" id="'+id+'" autocomplete="name" maxlength="60" value="'+esc((ls('naam')||'').trim())+'"></div>'}
/* opslaan: het maanddocument bestaat misschien nog niet */
function put(path,patch){return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)})}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---- foto's: verkleind in de browser tot hooguit 800 px (jpeg, ± 50 kB), net als in het logboek ---- */
var FOTOPX=800,FOTOQ=0.6,PERPUNT=2,MAXFOTO=10;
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
function bigFoto(src){
  var o=document.createElement('div');o.className='lb-big';o.setAttribute('role','dialog');o.setAttribute('aria-label','Foto');
  o.innerHTML='<img alt="Foto"><button type="button" class="lb-x iconbtn" aria-label="Foto sluiten">×</button>';
  o.querySelector('img').src=src;
  function close(){o.remove();document.removeEventListener('keydown',key,true)}
  function key(ev){if(ev.key==='Escape'){ev.stopPropagation();close()}}
  o.addEventListener('click',close);document.addEventListener('keydown',key,true);
  document.body.appendChild(o);o.querySelector('button').focus();
}

/* ================= kamercontrole ================= */
var PUNTEN=R.punten(),TXT={};
PUNTEN.concat(R.JANEE).forEach(function(p){TXT[p.k]=p.text});
function checks(){return R.checks(S.docs,KEY)}
function ptxt(c,k){return (c&&c.txt&&c.txt[k])||TXT[k]||k}
/* de meldingen in het logboek die bij een controle horen, en of ze al zijn opgelost */
function meldingen(c){
  var lg=c.raw&&c.raw.log;if(!lg||!window.DV_LOGBOEK)return [];
  var es=window.DV_LOGBOEK.entries(S.logs,KEY);
  return Object.keys(lg).map(function(k){var m=lg[k]||{},e=es.filter(function(x){return x.id===m.id})[0];return {soort:k,e:e||null}});
}
function scorePill(avg){var g=R.grade(avg);return '<span class="pill '+g[0]+'">'+dec(avg)+' · '+g[1]+'</span>'}
function attPill(c){
  var a=c.low.length+c.nee.length,ms=meldingen(c),nf=fotoTal(c);
  var h=nf?'<span class="pill">📷 '+nf+'</span>':'';
  if(ms.length&&ms.every(function(m){return m.e&&!m.e.open}))return h+'<span class="pill good">Opgelost</span>';
  return h+(a?'<span class="pill bad">'+n(a,'aandachtspunt','aandachtspunten')+'</span>':'');
}
function fotoTal(c){var fp=(c.raw&&c.raw.fp)||{},k=0;Object.keys(fp).forEach(function(x){k+=(fp[x]||[]).length});return k}
function rowHtml(c,metDag){
  return '<li><button type="button" class="rc-row" data-open="'+esc(c.id)+'"><span class="rc-main"><b><span>Kamer</span> '+nm(c.room)+'</b>'
    +'<span class="rc-meta"><span>'+esc(metDag?dayLabel(c.day)+' '+tijd(c.t):tijd(c.t))+'</span><span><span>Door</span> '+nm(c.by)+'</span>'+(c.hk?'<span><span>Schoongemaakt door</span> '+nm(c.hk)+'</span>':'')+'</span></span>'
    +'<span class="rc-pills">'+scorePill(c.avg)+attPill(c)+'</span><span class="menu-go" aria-hidden="true">›</span></button></li>';
}
function renderToday(){
  var td=today(),cs=checks().filter(function(c){return c.day===td}),doel=R.doel(S.cfg),k=cs.length,dots='';
  for(var i=0;i<Math.max(doel,k);i++)dots+='<i class="'+(i<k?'on':'')+'"></i>';
  var h='<section class="stack"><div class="spread"><div><h2>Kamercontrole</h2><span class="muted">'+esc(dayLabel(td))+'</span></div><button type="button" class="btn primary" data-go="form">Kamer controleren</button></div>';
  if(!S.ready)return h+'<div class="card"><p class="muted">Kamercontrole laden…</p></div></section>';
  h+='<div class="note rc-prog '+(k>=doel?'good':'warn')+'" role="status"><span class="rc-dots" aria-hidden="true">'+dots+'</span><span><b>'+k+' van '+doel+' kamers gecontroleerd.</b> <span>'+(k>=doel?'Het doel van vandaag is gehaald.':'Nog '+(doel-k)+' te gaan.')+'</span></span></div>';
  h+=cs.length?'<ul class="rc-list">'+cs.map(function(c){return rowHtml(c,false)}).join('')+'</ul>':'<div class="card"><p class="muted">Vandaag is er nog geen kamer gecontroleerd.</p></div>';
  h+='<div class="card rc-how"><h3>Zo werkt het</h3><ul>'
    +'<li>Controleer elke dag '+doel+' kamers die net zijn schoongemaakt, het liefst van verschillende schoonmakers.</li>'
    +'<li>Geef elk punt een score: 1 slecht, 2 matig, 3 redelijk, 4 goed, 5 perfect.</li>'
    +'<li>Test airco, verlichting en tv, en kies Ja of Nee.</li>'
    +'<li>Een score van 1 of 2, of iets dat niet werkt, is een aandachtspunt. Maak er een foto van en schrijf kort wat er mis is.</li>'
    +'<li>Na het opslaan staan de aandachtspunten met de foto\'s meteen als melding in het logboek: schoonmaak bij Housekeeping, techniek bij de Technische dienst.</li></ul></div>';
  return h+'</section>';
}

/* ---- scorekaart ---- */
function draftGet(){try{return JSON.parse(sessionStorage.getItem('dv.rcDraft')||'null')}catch(e){return null}}
function draftSet(o){try{if(o)sessionStorage.setItem('dv.rcDraft',JSON.stringify(o));else sessionStorage.removeItem('dv.rcDraft')}catch(e){}}
function formKeep(){
  var f=S.form;if(!f)return;
  var r=$('#rc-room'),h=$('#rc-hk'),t=$('#rc-note');
  if(r)f.room=r.value;if(h)f.hk=h.value;if(t)f.note=t.value;
  [].forEach.call(document.querySelectorAll('.rc-x'),function(x){f.x[x.getAttribute('data-x')]=x.value});
  draftSet(f.room||f.hk||f.note||Object.keys(f.s).length||Object.keys(f.yn).length||Object.keys(f.p).length?f:null);
}
function isAtt(k){var f=S.form;return typeof f.s[k]==='number'?f.s[k]<=2:f.yn[k]===false}
function fotoCount(){var f=S.form,n=0;Object.keys(f.p||{}).forEach(function(k){if(k==='overig'||isAtt(k))n+=f.p[k].length});return n}
function formStats(){
  var f=S.form,ks=PUNTEN.filter(function(p){return typeof f.s[p.k]==='number'}),sum=0;
  ks.forEach(function(p){sum+=f.s[p.k]});
  return {done:ks.length,avg:ks.length?sum/ks.length:null,low:ks.filter(function(p){return f.s[p.k]<=2}),
    nee:R.JANEE.filter(function(p){return f.yn[p.k]===false}),yn:R.JANEE.filter(function(p){return typeof f.yn[p.k]==='boolean'}).length};
}
function totalHtml(){
  var st=formStats(),g=R.grade(st.avg),att=st.low.length+st.nee.length;
  return '<span class="rc-score '+g[0]+'"><b>'+dec(st.avg)+'</b><small>'+(st.avg==null?'Score':g[1])+'</small></span>'
    +'<span class="rc-tot-t"><span>'+st.done+' van '+PUNTEN.length+' punten gescoord</span>'+(att?'<span class="rc-att">'+n(att,'aandachtspunt','aandachtspunten')+'</span>':'')+'</span>';
}
function syncTotal(){
  var t=$('#rc-total');if(t)t.innerHTML=totalHtml();
  var st=formStats(),lb=$('#rc-logbox');if(lb)lb.hidden=!(st.low.length+st.nee.length+((S.form.p.overig||[]).length));
}
/* het blok met foto en toelichting onder een punt: alleen bij een aandachtspunt */
function picsHtml(k){
  var f=S.form,ps=f.p[k]||[],vol=ps.length>=PERPUNT||fotoCount()>=MAXFOTO;
  return ps.map(function(p,i){return '<span class="lb-pic"><button type="button" class="rc-thumb" data-bigsrc="'+k+':'+i+'" aria-label="Foto '+(i+1)+' groot bekijken"><img src="'+p.img+'" alt=""></button><button type="button" class="lb-picx" data-picdel="'+k+':'+i+'" aria-label="Foto '+(i+1)+' weghalen">×</button></span>'}).join('')
    +(vol?'':'<label class="btn rc-addpic"><span aria-hidden="true">📷</span> <span>'+(ps.length?'Nog een foto':'Foto maken')+'</span><input type="file" accept="image/*" capture="environment" class="vh" data-pic="'+k+'"></label>');
}
function extraHtml(k){
  return '<div class="rc-pics">'+picsHtml(k)+'</div>'
    +(k==='overig'?'':'<input class="input rc-x" data-x="'+k+'" maxlength="200" autocomplete="off" placeholder="Wat is er mis? (optioneel)" aria-label="Toelichting" value="'+esc((S.form.x||{})[k]||'')+'">');
}
function syncExtra(k){
  var b=document.getElementById('x-'+k);if(!b)return;
  var on=isAtt(k);b.hidden=!on;
  if(on&&!b.firstChild)b.innerHTML=extraHtml(k);
}
/* alle fotoblokken bijwerken: bij het maximum verdwijnt overal de knop Foto maken */
function picsSync(){
  [].forEach.call(document.querySelectorAll('.rc-extra'),function(el){var b=el.querySelector('.rc-pics');if(b&&!el.hidden)b.innerHTML=picsHtml(el.id.slice(2))});
  syncTotal();
}
function addPic(input){
  var k=input.getAttribute('data-pic'),f=S.form,file=(input.files||[])[0];input.value='';if(!file||!f)return;
  rcMsg('Foto verkleinen…');
  shrink(file).then(function(x){f.p[k]=(f.p[k]||[]).concat([x]).slice(0,PERPUNT);rcMsg('');formKeep();picsSync()},
    function(){rcMsg('Deze foto kan niet worden gelezen. Probeer een andere.')});
}
function renderForm(){
  var f=S.form,h='<section class="stack rc-form"><button type="button" class="gate-back" data-go="back">‹ Terug</button>'
    +'<div><h2>Kamer controleren</h2><span class="muted">Scorekaart van '+esc(dayLabel(today()))+'</span></div>'
    +'<div class="card"><div class="grid2"><div class="field"><label for="rc-room">Kamer</label><input class="input" id="rc-room" inputmode="numeric" autocomplete="off" maxlength="10" value="'+esc(f.room||'')+'"></div>'
    +'<div class="field"><label for="rc-hk">Schoongemaakt door <small>optioneel</small></label><input class="input" id="rc-hk" autocomplete="off" maxlength="60" value="'+esc(f.hk||'')+'"></div></div></div>'
    +'<p class="rc-legend"><span>1 slecht</span><span>2 matig</span><span>3 redelijk</span><span>4 goed</span><span>5 perfect</span></p>';
  R.GROEPEN.forEach(function(g){
    h+='<div class="rc-group"><h3>'+esc(g.name)+'</h3><ul class="rc-items">'+g.items.map(function(p){
      var v=f.s[p.k],b='';for(var i=1;i<=5;i++)b+='<button type="button" class="rc-b s'+i+'" data-k="'+p.k+'" data-v="'+i+'" aria-pressed="'+(v===i)+'" aria-label="'+i+' '+R.LABELS[i].toLowerCase()+'">'+i+'</button>';
      return '<li class="rc-item'+(typeof v==='number'?' set':'')+'"><span class="rc-q" id="q-'+p.k+'">'+esc(p.text)+'</span><span class="rc-sc" role="group" aria-labelledby="q-'+p.k+'">'+b+'</span>'
        +'<div class="rc-extra" id="x-'+p.k+'"'+(typeof v==='number'&&v<=2?'>'+extraHtml(p.k):' hidden>')+'</div></li>';
    }).join('')+'</ul></div>';
  });
  h+='<div class="rc-group"><h3>Techniek</h3><ul class="rc-items">'+R.JANEE.map(function(p){
    var v=f.yn[p.k];
    return '<li class="rc-item'+(typeof v==='boolean'?' set':'')+'"><span class="rc-q" id="q-'+p.k+'">'+esc(p.text)+'</span><span class="rc-sc rc-yn" role="group" aria-labelledby="q-'+p.k+'">'
      +'<button type="button" class="rc-b ja" data-yn="'+p.k+'" data-v="1" aria-pressed="'+(v===true)+'">Ja</button><button type="button" class="rc-b nee" data-yn="'+p.k+'" data-v="0" aria-pressed="'+(v===false)+'">Nee</button></span>'
      +'<div class="rc-extra" id="x-'+p.k+'"'+(v===false?'>'+extraHtml(p.k):' hidden>')+'</div></li>';
  }).join('')+'</ul></div>';
  h+='<div class="card stack"><div class="field"><label for="rc-note">Opmerking <small>optioneel</small></label><textarea class="input" id="rc-note" rows="3" maxlength="800" placeholder="Wat viel op, wat moet er gebeuren?">'+esc(f.note||'')+'</textarea>'
    +'<div class="rc-extra" id="x-overig">'+extraHtml('overig')+'</div></div>'
    +(P.log?'<div class="note rc-lognote" id="rc-logbox" hidden><b>Gaat meteen naar het logboek.</b> <span>Na het opslaan staan de aandachtspunten met de foto\'s als melding in het logboek: schoonmaak bij Housekeeping, techniek bij de Technische dienst. De melding blijft open tot het is opgelost.</span></div>':'')
    +naamVeld('rc-naam')+'<p class="gate-msg" id="rc-msg" role="alert" style="min-height:0"></p></div>'
    +'<div class="rc-total"><div class="rc-total-in" id="rc-total" aria-live="polite">'+totalHtml()+'</div><button type="button" class="btn primary" id="rc-save">Opslaan</button></div></section>';
  view.innerHTML=h;syncTotal();
  var r=$('#rc-room');if(r&&!r.value)r.focus();
}
function rcMsg(t){var m=$('#rc-msg');if(m)m.textContent=t}
function saveCheck(btn){
  formKeep();
  var f=S.form,st=formStats(),room=(f.room||'').trim(),nf=$('#rc-naam'),naam=nf.value.trim();
  if(!room){rcMsg('Vul het kamernummer in.');$('#rc-room').focus();return}
  var miss=PUNTEN.length-st.done;
  if(miss){rcMsg(miss===1?'Nog 1 punt zonder score.':'Nog '+miss+' punten zonder score.');var q=PUNTEN.filter(function(p){return typeof f.s[p.k]!=='number'})[0];var el=$('#q-'+q.k);if(el)el.scrollIntoView({block:'center',behavior:'smooth'});return}
  if(st.yn<R.JANEE.length){rcMsg('Kies bij airco, verlichting en tv Ja of Nee.');return}
  if(!naam){rcMsg('Vul je naam in.');nf.focus();return}
  ls('naam',naam);
  /* de nummers blijven bij een tweede poging gelijk, zodat er niets dubbel in het logboek komt */
  f.ids=f.ids||{c:newId('k'),hk:newId('l'),td:newId('l')};
  var now=new Date(),day=ymd(now),txt={},x={},rec,ov=f.p.overig||[];
  PUNTEN.concat(R.JANEE).forEach(function(p){txt[p.k]=p.text});
  st.low.concat(st.nee).forEach(function(p){var t=((f.x||{})[p.k]||'').trim();if(t)x[p.k]=t});
  rec={t:now.toISOString(),day:day,room:room,hk:(f.hk||'').trim(),by:naam,s:f.s,yn:f.yn,note:(f.note||'').trim(),txt:txt};
  if(Object.keys(x).length)rec.x=x;
  /* meldingen: schoonmaak (en de opmerking met foto) naar Housekeeping, techniek naar de Technische dienst */
  var fotos=[],meld={},fp={},logDoc='logboek/'+KEY+'_'+day.slice(0,7);
  function line(p,v){return p.text+': '+v+(x[p.k]?' – '+x[p.k]:'')}
  function maak(soort,punten,depts,kop,lines){
    var nid=f.ids[soort],cap=[],nr=0;
    punten.forEach(function(k){(k==='overig'?ov:(f.p[k]||[])).forEach(function(ph){nr++;var path='logfoto/'+KEY+'_'+nid+'-'+nr;
      fotos.push({path:path,ph:ph});cap.push(k==='overig'?'Opmerking':TXT[k]);(fp[k]=fp[k]||[]).push(path)})});
    var e={t:rec.t,dept:depts[0],depts:depts,solved:false,room:room,guest:'',text:kop+'\n- '+lines.join('\n- '),action:'',to:[],urgent:false,by:naam,kc:f.ids.c};
    if(nr){e.foto=nr;e.fcap=cap}
    meld[soort]=e;
  }
  var kop='Kamercontrole (score '+dec(st.avg)+(rec.hk?', schoongemaakt door '+rec.hk:'')+')';
  if(P.log){
    var hkL=st.low.map(function(p){return line(p,f.s[p.k])}),tdL=st.nee.map(function(p){return line(p,'nee')});
    if(hkL.length||ov.length){
      if(rec.note)hkL.push('Opmerking: '+rec.note);else if(!hkL.length)hkL.push('Zie foto');
      maak('hk',st.low.map(function(p){return p.k}).concat(['overig']),hkL.length&&st.low.length?['Kamers','Housekeeping']:['Kamers'],kop,hkL);
    }
    if(tdL.length){if(rec.note&&!meld.hk)tdL.push('Opmerking: '+rec.note);maak('td',st.nee.map(function(p){return p.k}),['Kamers','Technische dienst'],kop,tdL)}
  }
  var lg={};Object.keys(meld).forEach(function(k){lg[k]={doc:logDoc.slice(8),id:f.ids[k]}});
  if(Object.keys(lg).length)rec.log=lg;
  if(Object.keys(fp).length)rec.fp=fp;
  var c={};c[f.ids.c]=rec;btn.disabled=true;btn.textContent=fotos.length?'Foto\'s opslaan…':'Opslaan…';rcMsg('');
  /* eerst de foto's, dan de meldingen, dan de controle zelf */
  Promise.all(fotos.map(function(o){S.fotos[o.path]=o.ph.img;return S.db.doc(o.path).set({page:KEY,img:o.ph.img,w:o.ph.w,h:o.ph.h})}))
  .then(function(){
    if(!Object.keys(meld).length)return;
    var e={};Object.keys(meld).forEach(function(k){e[f.ids[k]]=meld[k]});
    return put(logDoc,{page:KEY,e:e});
  }).then(function(){return put('kamer/'+KEY+'_kc-'+day.slice(0,7),{page:KEY,c:c})}).then(function(){
    var nm=Object.keys(meld).length;
    draftSet(null);S.form=null;S.view='vandaag';render();window.scrollTo(0,0);
    toast(nm?'Kamercontrole opgeslagen. '+(nm===1?'1 melding':nm+' meldingen')+' in het logboek gezet.':'Kamercontrole opgeslagen.');
  },function(){btn.disabled=false;btn.textContent='Opslaan';rcMsg(FOUT)});
}

/* ---- een controle bekijken ---- */
function scoreChip(v){return '<span class="rc-chip s'+v+'">'+v+'</span>'}
function showCheck(id){
  var c=checks().filter(function(x){return x.id===id})[0];if(!c)return;
  var h='<div class="spread"><h2><span>Kamer</span> '+nm(c.room)+'</h2>'+scorePill(c.avg)+'</div>'
    +'<p class="rc-meta"><span>'+esc(dayLabel(c.day)+' '+tijd(c.t))+'</span><span><span>Door</span> '+nm(c.by)+'</span>'+(c.hk?'<span><span>Schoongemaakt door</span> '+nm(c.hk)+'</span>':'')+'</p>';
  R.GROEPEN.forEach(function(g){
    var its=g.items.filter(function(p){return typeof c.s[p.k]==='number'});if(!its.length)return;
    h+='<div><h3 class="rc-sub">'+esc(g.name)+'</h3><ul class="rc-view">'+its.map(function(p){return '<li class="'+(c.s[p.k]<=2?'low':'')+'"><span>'+esc(ptxt(c,p.k))+'</span>'+scoreChip(c.s[p.k])+extraView(c,p.k)+'</li>'}).join('')+'</ul></div>';
  });
  var yk=Object.keys(c.yn);
  if(yk.length)h+='<div><h3 class="rc-sub">Techniek</h3><ul class="rc-view">'+R.JANEE.filter(function(p){return typeof c.yn[p.k]==='boolean'}).map(function(p){var v=c.yn[p.k];return '<li class="'+(v?'':'low')+'"><span>'+esc(ptxt(c,p.k))+'</span><span class="pill '+(v?'good':'bad')+'">'+(v?'Ja':'Nee')+'</span>'+extraView(c,p.k)+'</li>'}).join('')+'</ul></div>';
  if(c.note||(c.fp.overig||[]).length)h+='<div class="note"><b>Opmerking:</b> <span translate="no">'+esc(c.note)+'</span>'+extraView(c,'overig')+'</div>';
  var ms=meldingen(c);
  if(ms.length)h+='<div><h3 class="rc-sub">In het logboek</h3><ul class="rc-view">'+ms.map(function(m){
    var naar=m.soort==='td'?'Technische dienst':'Housekeeping',e=m.e;
    var st=!e?'<span class="pill">Niet gevonden</span>':e.open?'<span class="pill bad">Open</span>':'<span class="pill good">Opgelost'+(e.done&&e.done.by?' door <span translate="no">'+esc(e.done.by)+'</span>':'')+'</span>';
    return '<li><span><span>Melding voor</span> '+esc(naar)+'</span>'+st+'</li>'}).join('')+'</ul></div>';
  h+='<div class="rowflex"><button type="button" class="btn primary" data-go="close">Sluiten</button>'+(MGMT?'<button type="button" class="btn ghost" data-del="'+esc(c.id)+'">Verwijderen</button>':'')+'</div>';
  openModal(h);loadFotos(c);
}
/* toelichting en foto's bij een punt */
function extraView(c,k){
  var t=c.x[k],ps=c.fp[k]||[];if(!t&&!ps.length)return '';
  return '<div class="rc-xv">'+(t?'<p translate="no">'+esc(t)+'</p>':'')+(ps.length?'<div class="rc-pics">'+ps.map(function(p){var f=S.fotos[p];
    return f&&f!=='busy'&&f!=='err'?'<button type="button" class="rc-thumb" data-bigpath="'+esc(p)+'" aria-label="Foto groot bekijken"><img src="'+f+'" alt=""></button>'
      :'<span class="rc-thumb lb-wait" data-fp="'+esc(p)+'">'+(f==='err'?'Foto niet gevonden':'Laden…')+'</span>'}).join('')+'</div>':'')+'</div>';
}
function loadFotos(c){
  Object.keys(c.fp).forEach(function(k){(c.fp[k]||[]).forEach(function(p){
    if(S.fotos[p]&&S.fotos[p]!=='err'&&S.fotos[p]!=='busy'){return}
    if(S.fotos[p]==='busy')return;
    S.fotos[p]='busy';
    S.db.foto(p).then(function(d){S.fotos[p]=d&&d.img?d.img:'err';fill(p)},function(){S.fotos[p]='err';fill(p)});
  })});
  function fill(p){
    var f=S.fotos[p];
    [].forEach.call(document.querySelectorAll('#modal [data-fp]'),function(el){
      if(el.getAttribute('data-fp')!==p)return;
      if(f==='err'){el.textContent='Foto niet gevonden';return}
      var b=document.createElement('button');b.type='button';b.className='rc-thumb';b.setAttribute('data-bigpath',p);b.setAttribute('aria-label','Foto groot bekijken');
      var im=document.createElement('img');im.src=f;im.alt='';b.appendChild(im);el.parentNode.replaceChild(b,el);
    });
  }
}
function askDelCheck(id){
  var c=checks().filter(function(x){return x.id===id})[0];if(!c)return;
  openModal('<h2>Controle verwijderen</h2><p><span>Kamer</span> '+nm(c.room)+' · '+esc(dayLabel(c.day)+' '+tijd(c.t))+'</p>'
    +'<div class="field"><label for="rc-dr">Reden <small>optioneel</small></label><textarea class="input" id="rc-dr" rows="2" maxlength="300"></textarea></div>'+naamVeld('rc-dn')
    +'<p class="gate-msg" id="rc-dm" role="alert" style="min-height:0"></p><div class="rowflex"><button type="button" class="btn danger" data-delgo="'+esc(c.id)+'">Verwijderen</button><button type="button" class="btn" data-go="close">Annuleren</button></div>');
}
function delCheck(id,btn){
  var c=checks().filter(function(x){return x.id===id})[0],naam=$('#rc-dn').value.trim();if(!c)return;
  if(!naam){$('#rc-dm').textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  var p={};p[c.id]={gone:new Date().toISOString(),goneBy:naam,goneNote:$('#rc-dr').value.trim()};
  S.db.doc('kamer/'+c.doc).update({c:p}).then(function(){closeModal();toast('Controle verwijderd.')},function(){btn.disabled=false;$('#rc-dm').textContent=FOUT});
}

/* ---- overzicht per maand ---- */
function renderOverview(){
  var m=S.month||today().slice(0,7),a=m.split('-'),q=S.q.toLowerCase(),td=today(),doel=R.doel(S.cfg);
  var all=checks().filter(function(c){return c.day.slice(0,7)===m});
  var cs=all.filter(function(c){return !q||[c.room,c.hk,c.by].join(' ').toLowerCase().indexOf(q)>=0});
  var h='<section class="stack"><div><h2>Overzicht</h2><span class="muted">Kamercontroles per maand</span></div>'
    +'<div class="rc-month"><button type="button" class="iconbtn" data-m="-1" aria-label="Vorige maand">‹</button><b>'+MAAND[+a[1]-1]+' '+a[0]+'</b><button type="button" class="iconbtn" data-m="1" aria-label="Volgende maand"'+(m>=td.slice(0,7)?' disabled':'')+'>›</button></div>';
  if(!S.ready)return h+'<div class="card"><p class="muted">Laden…</p></div></section>';
  /* dagen met het doel gehaald, tot en met vandaag */
  var perDay={};all.forEach(function(c){perDay[c.day]=(perDay[c.day]||0)+1});
  var last=m===td.slice(0,7)?+td.slice(8):m<td.slice(0,7)?new Date(+a[0],+a[1],0).getDate():0,hit=0;
  for(var d=1;d<=last;d++)if((perDay[m+'-'+p2(d)]||0)>=doel)hit++;
  /* vandaag telt pas mee als het doel gehaald is: de dag is nog niet om */
  if(m===td.slice(0,7)&&(perDay[td]||0)<doel)last--;
  var sum=0,nn=0;cs.forEach(function(c){if(c.avg!=null){sum+=c.avg;nn++}});
  h+='<div class="stats"><div class="stat"><span class="v">'+cs.length+'</span><span class="l">Controles</span></div>'
    +'<div class="stat"><span class="v">'+dec(nn?sum/nn:null)+'</span><span class="l">Gemiddelde score</span></div>'
    +'<div class="stat"><span class="v">'+hit+'/'+last+'</span><span class="l">Dagen met '+doel+' kamers</span></div></div>';
  h+='<input class="input" id="rc-q" type="search" placeholder="Zoek op kamer of naam" aria-label="Zoeken" value="'+esc(S.q)+'">';
  if(!cs.length)return h+'<div class="card"><p class="muted">Geen controles in deze maand'+(q?' die bij je zoekopdracht passen':'')+'.</p></div></section>';
  /* welke punten scoren het laagst */
  var rows=PUNTEN.map(function(p){var s=0,k=0;cs.forEach(function(c){if(typeof c.s[p.k]==='number'){s+=c.s[p.k];k++}});return {t:p.text,v:k?s/k:null}}).filter(function(r){return r.v!=null}).sort(function(x,y){return x.v-y.v});
  h+='<div class="card stack"><h3>Score per punt <small class="muted">laagste eerst</small></h3><ul class="rc-bars">'+rows.map(function(r){var g=R.grade(r.v);return '<li><span>'+esc(r.t)+'</span><span class="rc-bar '+g[0]+'"><i style="width:'+Math.round(r.v/5*100)+'%"></i></span><b>'+dec(r.v)+'</b></li>'}).join('')+'</ul>';
  var yn=R.JANEE.map(function(p){var no=0,k=0;cs.forEach(function(c){if(typeof c.yn[p.k]==='boolean'){k++;if(!c.yn[p.k])no++}});return {t:p.text,no:no,k:k}}).filter(function(r){return r.k});
  if(yn.length)h+='<ul class="rc-view">'+yn.map(function(r){return '<li class="'+(r.no?'low':'')+'"><span>'+esc(r.t)+'</span><span class="pill '+(r.no?'bad':'good')+'">'+(r.no?r.no+'× nee':'Altijd ja')+'</span></li>'}).join('')+'</ul>';
  h+='</div>';
  /* per schoonmaker */
  var hk={};cs.forEach(function(c){if(!c.hk||c.avg==null)return;var k=c.hk.trim().toLowerCase();hk[k]=hk[k]||{name:c.hk.trim(),s:0,k:0};hk[k].s+=c.avg;hk[k].k++});
  var hks=Object.keys(hk).map(function(k){return hk[k]}).sort(function(x,y){return x.s/x.k-y.s/y.k});
  if(hks.length)h+='<div class="card stack"><h3>Per schoonmaker</h3><ul class="rc-view">'+hks.map(function(x){return '<li><span>'+nm(x.name)+' <small class="muted">'+n(x.k,'controle','controles')+'</small></span>'+scorePill(x.s/x.k)+'</li>'}).join('')+'</ul></div>';
  /* alle controles, per dag */
  var cur='';h+='<div class="stack"><h3>Alle controles</h3>';
  cs.forEach(function(c){if(c.day!==cur){if(cur)h+='</ul>';cur=c.day;h+='<h4 class="rc-day">'+esc(dayLabel(c.day))+'</h4><ul class="rc-list">'}h+=rowHtml(c,false)});
  return h+'</ul></div></section>';
}

/* ================= kamerborg ================= */
function borgen(){return R.borgen(S.docs,KEY)}
function borgRow(b){
  var td=today(),st=b.back?'':b.to&&b.to<td?'<span class="pill bad">Vertrek was '+esc(dayLabel(b.to))+'</span>':b.to===td?'<span class="pill warn">Vertrekt vandaag</span>':'';
  var kept=b.back&&b.back.amount<b.amount;
  return '<li class="kb-row'+(b.back?' back':b.to&&b.to<td?' late':b.to===td?' today':'')+'" data-id="'+esc(b.id)+'">'
    +'<div class="kb-top"><b><span>Kamer</span> '+nm(b.room)+'</b><span class="kb-name" translate="no">'+esc(b.name)+'</span><b class="kb-amt">'+esc(eur(b.amount))+'</b></div>'
    +'<div class="rc-meta"><span><span>Aankomst</span> '+esc(dayLabel(b.from))+'</span><span><span>Vertrek</span> '+esc(dayLabel(b.to))+'</span><span><span>Ontvangen door</span> '+nm(b.by)+'</span></div>'
    +(b.note?'<p class="kb-note" translate="no">'+esc(b.note)+'</p>':'')
    +(b.back?'<p class="kb-back"><b>'+(kept?'Terugbetaald: '+esc(eur(b.back.amount))+', ingehouden: '+esc(eur(b.amount-b.back.amount)):'Terugbetaald')+'</b> <span>'+esc(dayLabel(b.back.at.slice(0,10))+' '+tijd(b.back.at))+'</span> <span><span>door</span> '+nm(b.back.by)+'</span>'+'</p>'+(b.back.note?'<p class="kb-note"><b>Opmerking:</b> <span translate="no">'+esc(b.back.note)+'</span></p>':''):'')
    +(st?'<div class="kb-st">'+st+'</div>':'')
    +'<div class="lb-btns">'+(b.back?(MGMT?'<button type="button" class="btn ghost" data-kb="undo">Terugbetaling ongedaan maken</button>':'')
      :'<button type="button" class="btn primary" data-kb="back">Terugbetaald</button><button type="button" class="btn" data-kb="edit">Wijzigen</button>')
    +(MGMT?'<button type="button" class="btn ghost" data-kb="del">Verwijderen</button>':'')+'</div></li>';
}
function renderBorg(){
  var td=today(),all=borgen(),open=all.filter(function(b){return !b.back}).sort(function(a,b){return (a.to||'9')<(b.to||'9')?-1:(a.to||'9')>(b.to||'9')?1:0});
  var sum=0;open.forEach(function(b){sum+=b.amount});
  var late=open.filter(function(b){return b.to&&b.to<td}).length,dep=open.filter(function(b){return b.to===td}).length;
  var h='<section class="stack"><div class="spread"><div><h2>Kamerborg</h2><span class="muted">Contante borg van hotelgasten</span></div><button type="button" class="btn primary" data-kb="new">Borg ontvangen</button></div>';
  if(!S.ready)return h+'<div class="card"><p class="muted">Kamerborg laden…</p></div></section>';
  h+='<div class="stats"><div class="stat"><span class="v">'+open.length+'</span><span class="l">In de kas</span></div><div class="stat"><span class="v">'+esc(eur(sum))+'</span><span class="l">Totaal in de kas</span></div><div class="stat"><span class="v">'+dep+'</span><span class="l">Vertrekt vandaag</span></div></div>';
  if(late)h+='<div class="note bad" role="status"><b>'+(late===1?'1 gast is al vertrokken':late+' gasten zijn al vertrokken')+', maar de borg staat nog in de kas.</b> Betaal terug, of pas de vertrekdatum aan als het verblijf is verlengd.</div>';
  h+='<div class="stack"><h3>Nog terug te betalen</h3>'+(open.length?'<ul class="kb-list">'+open.map(borgRow).join('')+'</ul>':'<div class="card"><p class="muted">Er staat geen kamerborg in de kas.</p></div>')+'</div>';
  var q=S.q.toLowerCase(),done=all.filter(function(b){return b.back}).sort(function(a,b){return a.back.at<b.back.at?1:-1});
  var since=new Date(Date.now()-30*864e5).toISOString();
  var shown=q?done.filter(function(b){return [b.room,b.name,b.by,b.back.by].join(' ').toLowerCase().indexOf(q)>=0}):done.filter(function(b){return b.back.at>=since});
  h+='<div class="stack"><div class="spread"><h3>Terugbetaald</h3><span class="muted" style="font-size:13px">'+(q?'zoekresultaat':'laatste 30 dagen')+'</span></div>'
    +'<input class="input" id="kb-q" type="search" placeholder="Zoek op kamer of naam" aria-label="Zoeken in terugbetaalde borgen" value="'+esc(S.q)+'">'
    +(shown.length?'<ul class="kb-list">'+shown.map(borgRow).join('')+'</ul>':'<p class="muted">'+(q?'Niets gevonden.':'De laatste 30 dagen is er geen borg terugbetaald.')+'</p>')+'</div>';
  return h+'</section>';
}
function findB(id){return borgen().filter(function(b){return b.id===id})[0]}
function borgForm(b){
  var td=today();
  openModal('<h2>'+(b?'Kamerborg wijzigen':'Kamerborg ontvangen')+'</h2>'
    +'<div class="grid2"><div class="field"><label for="kb-room">Kamer</label><input class="input" id="kb-room" inputmode="numeric" autocomplete="off" maxlength="10" value="'+esc(b?b.room:'')+'"></div>'
    +'<div class="field"><label for="kb-amt">Bedrag (€)</label><input class="input" id="kb-amt" inputmode="decimal" autocomplete="off" maxlength="8" value="'+esc(b?String(b.amount).replace('.',','):'')+'"></div></div>'
    +'<div class="field"><label for="kb-name">Naam gast</label><input class="input" id="kb-name" autocomplete="off" maxlength="80" value="'+esc(b?b.name:'')+'"></div>'
    +'<div class="grid2"><div class="field"><label for="kb-from">Aankomst</label><input class="input" type="date" id="kb-from" value="'+esc(b?b.from:td)+'"></div>'
    +'<div class="field"><label for="kb-to">Vertrek</label><input class="input" type="date" id="kb-to" value="'+esc(b?b.to:'')+'"></div></div>'
    +'<div class="field"><label for="kb-note">Opmerking <small>optioneel</small></label><input class="input" id="kb-note" autocomplete="off" maxlength="200" value="'+esc(b?b.note:'')+'"></div>'
    +naamVeld('kb-naam')+(b?'':'<p class="muted" style="font-size:13px;margin-top:-6px">Je naam wordt bewaard als degene die de borg heeft ontvangen.</p>')
    +'<p class="gate-msg" id="kb-msg" role="alert" style="min-height:0"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-kbsave="'+(b?esc(b.id):'')+'">Opslaan</button><button type="button" class="btn" data-go="close">Annuleren</button></div>');
  var r=$('#kb-room');if(r&&!b)r.focus();
}
function saveBorg(id,btn){
  var b=id?findB(id):null,m=$('#kb-msg');
  var f={room:$('#kb-room').value.trim(),name:$('#kb-name').value.trim(),from:$('#kb-from').value,to:$('#kb-to').value,amount:parseEur($('#kb-amt').value),note:$('#kb-note').value.trim()},naam=$('#kb-naam').value.trim();
  if(!f.room){m.textContent='Vul het kamernummer in.';return}
  if(!f.name){m.textContent='Vul de naam van de gast in.';return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.from)||!/^\d{4}-\d{2}-\d{2}$/.test(f.to)){m.textContent='Vul de datum van aankomst en vertrek in.';return}
  if(f.to<f.from){m.textContent='Vertrek ligt voor aankomst. Controleer de datums.';return}
  if(!(f.amount>0)||f.amount>10000){m.textContent='Vul het bedrag in, bijvoorbeeld 50 of 50,00.';return}
  if(!naam){m.textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  var now=new Date().toISOString(),d={},path;
  if(b){f.edit={at:now,by:naam};d[b.id]=f;path='kamer/'+b.doc}
  else{f.t=now;f.by=naam;d[newId('b')]=f;path='kamer/'+KEY+'_kb-'+f.from.slice(0,4)}
  put(path,{page:KEY,d:d}).then(function(){closeModal();toast(b?'Kamerborg gewijzigd.':'Kamerborg opgeslagen.')},function(){btn.disabled=false;m.textContent=FOUT});
}
function backForm(b){
  openModal('<h2>Borg terugbetalen</h2><p><b><span>Kamer</span> '+nm(b.room)+'</b> · '+nm(b.name)+' · <b>'+esc(eur(b.amount))+'</b></p>'
    +'<div class="field"><label for="kb-ba">Terugbetaald bedrag (€)</label><input class="input" id="kb-ba" inputmode="decimal" autocomplete="off" maxlength="8" value="'+esc(String(b.amount).replace('.',','))+'"></div>'
    +'<div class="field"><label for="kb-bn">Opmerking <small>verplicht als er iets is ingehouden</small></label><input class="input" id="kb-bn" autocomplete="off" maxlength="200" placeholder="bijvoorbeeld: minibar of schade"></div>'
    +naamVeld('kb-bw')+'<p class="gate-msg" id="kb-bm" role="alert" style="min-height:0"></p>'
    +'<div class="rowflex"><button type="button" class="btn primary" data-kbback="'+esc(b.id)+'">Terugbetaald</button><button type="button" class="btn" data-go="close">Annuleren</button></div>');
}
function saveBack(id,btn){
  var b=findB(id),m=$('#kb-bm');if(!b)return;
  var amt=parseEur($('#kb-ba').value),note=$('#kb-bn').value.trim(),naam=$('#kb-bw').value.trim();
  if(!(amt>=0)||amt>b.amount){m.textContent='Het bedrag kan niet hoger zijn dan de borg ('+eur(b.amount)+').';return}
  if(amt<b.amount&&!note){m.textContent='Schrijf erbij waarom er iets is ingehouden.';$('#kb-bn').focus();return}
  if(!naam){m.textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  var d={};d[b.id]={back:{at:new Date().toISOString(),by:naam,amount:amt,note:note}};
  S.db.doc('kamer/'+b.doc).update({d:d}).then(function(){closeModal();toast('Terugbetaling opgeslagen.')},function(){btn.disabled=false;m.textContent=FOUT});
}
function delBorgForm(b,undo){
  openModal('<h2>'+(undo?'Terugbetaling ongedaan maken':'Kamerborg verwijderen')+'</h2><p><b><span>Kamer</span> '+nm(b.room)+'</b> · '+nm(b.name)+' · '+esc(eur(b.amount))+'</p>'
    +'<div class="field"><label for="kb-dr">Reden <small>optioneel</small></label><input class="input" id="kb-dr" autocomplete="off" maxlength="200"></div>'+naamVeld('kb-dn')
    +'<p class="gate-msg" id="kb-dm" role="alert" style="min-height:0"></p>'
    +'<div class="rowflex"><button type="button" class="btn danger" data-kbdel="'+esc(b.id)+'" data-undo="'+(undo?1:0)+'">'+(undo?'Ongedaan maken':'Verwijderen')+'</button><button type="button" class="btn" data-go="close">Annuleren</button></div>');
}
function delBorg(id,undo,btn){
  var b=findB(id),naam=$('#kb-dn').value.trim(),why=$('#kb-dr').value.trim();if(!b)return;
  if(!naam){$('#kb-dm').textContent='Vul je naam in.';return}
  ls('naam',naam);btn.disabled=true;
  var now=new Date().toISOString(),d={};
  d[b.id]=undo?{back:null,undo:{at:now,by:naam,note:why,was:b.back}}:{gone:now,goneBy:naam,goneNote:why};
  S.db.doc('kamer/'+b.doc).update({d:d}).then(function(){closeModal();toast(undo?'Borg staat weer in de kas.':'Kamerborg verwijderd.')},function(){btn.disabled=false;$('#kb-dm').textContent=FOUT});
}

/* ================= algemeen ================= */
function setTabs(){
  [].forEach.call(document.querySelectorAll('.tabs a'),function(a){if(a.getAttribute('href')==='#'+S.view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
}
function render(){
  /* tijdens de scorekaart staat de logboekknop niet over de knop Opslaan */
  document.body.classList.toggle('rc-forming',!!S.form);
  if(S.form){if(!$('.rc-form'))renderForm();return}
  /* niet verversen terwijl iemand in het zoekveld typt: de cursor zou verspringen */
  var foc=document.activeElement,qid=foc&&(foc.id==='rc-q'||foc.id==='kb-q')?foc.id:null,pos=qid?foc.selectionStart:0;
  view.innerHTML=BORG?renderBorg():S.view==='overzicht'?renderOverview():renderToday();
  if(qid){var el=$('#'+qid);if(el){el.focus();try{el.setSelectionRange(pos,pos)}catch(e){}}}
  setTabs();
}
function norm(f){f.p=f.p||{};f.x=f.x||{};return f}
function startForm(){
  var d=draftGet();S.form=norm(d&&d.s?d:{room:'',hk:'',note:'',s:{},yn:{}});
  view.innerHTML='';render();window.scrollTo(0,0);
}
document.addEventListener('click',function(ev){
  var el=ev.target.closest('button');
  if(!el||!ev.target.closest('#view,#modal'))return;
  var go=el.getAttribute('data-go');
  if(go==='form'){startForm();return}
  if(go==='back'){formKeep();S.form=null;render();window.scrollTo(0,0);return}
  if(go==='close'){closeModal();return}
  if(el.hasAttribute('data-k')){
    var k=el.getAttribute('data-k'),v=+el.getAttribute('data-v');S.form.s[k]=v;
    [].forEach.call(el.parentNode.children,function(b){b.setAttribute('aria-pressed',String(b===el))});
    el.closest('.rc-item').classList.add('set');syncExtra(k);formKeep();picsSync();rcMsg('');return;
  }
  if(el.hasAttribute('data-yn')){
    S.form.yn[el.getAttribute('data-yn')]=el.getAttribute('data-v')==='1';
    [].forEach.call(el.parentNode.children,function(b){b.setAttribute('aria-pressed',String(b===el))});
    el.closest('.rc-item').classList.add('set');syncExtra(el.getAttribute('data-yn'));formKeep();picsSync();rcMsg('');return;
  }
  if(el.id==='rc-save'){saveCheck(el);return}
  if(el.hasAttribute('data-picdel')){var a=el.getAttribute('data-picdel').split(':');(S.form.p[a[0]]||[]).splice(+a[1],1);if(!S.form.p[a[0]].length)delete S.form.p[a[0]];formKeep();picsSync();return}
  if(el.hasAttribute('data-bigsrc')){var b2=el.getAttribute('data-bigsrc').split(':'),ph=(S.form.p[b2[0]]||[])[+b2[1]];if(ph)bigFoto(ph.img);return}
  if(el.hasAttribute('data-bigpath')){var fs=S.fotos[el.getAttribute('data-bigpath')];if(fs&&fs!=='busy'&&fs!=='err')bigFoto(fs);return}
  if(el.hasAttribute('data-open')){showCheck(el.getAttribute('data-open'));return}
  if(el.hasAttribute('data-del')){askDelCheck(el.getAttribute('data-del'));return}
  if(el.hasAttribute('data-delgo')){delCheck(el.getAttribute('data-delgo'),el);return}
  if(el.hasAttribute('data-m')){S.month=addMonths(S.month||today().slice(0,7),+el.getAttribute('data-m'));render();return}
  var kb=el.getAttribute('data-kb');
  if(kb==='new'){borgForm(null);return}
  if(kb){var row=el.closest('.kb-row'),b=row&&findB(row.getAttribute('data-id'));if(!b)return;
    if(kb==='edit')borgForm(b);else if(kb==='back')backForm(b);else if(kb==='del')delBorgForm(b,false);else if(kb==='undo')delBorgForm(b,true);return}
  if(el.hasAttribute('data-kbsave')){saveBorg(el.getAttribute('data-kbsave'),el);return}
  if(el.hasAttribute('data-kbback')){saveBack(el.getAttribute('data-kbback'),el);return}
  if(el.hasAttribute('data-kbdel')){delBorg(el.getAttribute('data-kbdel'),el.getAttribute('data-undo')==='1',el)}
});
view.addEventListener('input',function(ev){
  if(ev.target.id==='rc-q'||ev.target.id==='kb-q'){S.q=ev.target.value.trim();render();return}
  if(ev.target.closest('.rc-form'))formKeep();
});
view.addEventListener('change',function(ev){if(ev.target.hasAttribute('data-pic')&&S.form)addPic(ev.target)});
$('#modal').addEventListener('click',function(ev){if(ev.target.id==='modal')closeModal()});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&modalOpen()){ev.stopPropagation();closeModal()}});
window.addEventListener('hashchange',function(){var v=location.hash.slice(1);if(!BORG&&(v==='vandaag'||v==='overzicht')){S.form=null;S.view=v;S.q='';render()}});
if(!BORG){var hv=location.hash.slice(1);if(hv==='overzicht')S.view=hv;if(draftGet())S.form=norm(draftGet())}
render();

if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('kamer').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id===KEY||d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.cfg=o[KEY]||null;S.ready=true;
    if(!modalOpen()&&!S.form)render();
  });
  /* de meldingen bij de controles: staan ze nog open? */
  if(P.log)db.collection('logboek').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.logs=o;if(S.ready&&!modalOpen()&&!S.form)render();
  });
  setInterval(function(){if(!document.hidden&&!modalOpen()&&!S.form)render()},300000);
});
})();
