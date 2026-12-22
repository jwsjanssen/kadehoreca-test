/* Startpagina = het overzicht. Een afdeling ziet haar eigen overzicht met wat er vandaag nog openstaat
   (checklijsten, parkeren, temperaturen); management ziet alle afdelingen en kan er één openen (?p=<plek>).
   Wie er is ingelogd staat in window.DV_SESSION (backend.js); de plekken komen uit plekken.js.
   De rekenregels hieronder volgen die van checklijst.js, parkeren.js en temperatuur.js: pas je daar iets aan
   aan wat "af", "te laat" of "actie nodig" is, pas het dan ook hier aan. */
(function(){
'use strict';
var SES=window.DV_SESSION||null,PLEKKEN=window.DV_PLEKKEN||[];
var view=document.getElementById('view'),where=document.getElementById('where');
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
if(!SES){view.innerHTML='';if(where)where.hidden=true;return}   /* niet ingelogd: het inlogscherm staat ervoor */
if(where)where.textContent=SES.label;
if(SES.loc)document.body.setAttribute('data-loc',SES.loc);

var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
var COLS=['check','checklog','park','parklog','temp','templog','logboek','kamer','gevonden','kassa'],D={},got={},ready=false;
/* management ziet ook wanneer er voor het laatst voorraad is geteld */
if(SES.mgmt)COLS.push('counts');
COLS.forEach(function(c){D[c]={}});
/* welke afdeling staat open: een afdeling altijd zichzelf, management kiest er één of ziet ze allemaal */
var VIEWKEY=SES.mgmt?((/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||''):SES.plek;
if(!PLEKKEN.some(function(p){return p.key===VIEWKEY&&SES.sees(p.key)}))VIEWKEY='';

function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function today(){return ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function addDays(s,n){var d=toDate(s);d.setDate(d.getDate()+n);return ymd(d)}
function wday(s){var d=toDate(s).getDay();return d===0?7:d}
function isoWeek(s){var d=toDate(s);d.setDate(d.getDate()+4-wday(s));var y=d.getFullYear(),w=Math.ceil(((d-new Date(y,0,1,12))/864e5+1)/7);return y+'-W'+p2(w)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function mins(t){var a=/^(\d{1,2}):(\d{2})/.exec(t||'');return a?+a[1]*60+ +a[2]:null}
function nowMin(){var d=new Date();return d.getHours()*60+d.getMinutes()}
function isDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'')}
function ord(x){return typeof x==='number'?x:999}

/* ---------- checklijsten (zie checklijst.js) ---------- */
function cLists(K){
  var o=((D.check[K]||{}).lists)||{};
  return Object.keys(o).map(function(id){var l=o[id]||{};return {id:id,name:l.name||'Lijst',freq:/^(week|maand)$/.test(l.freq)?l.freq:'dag',start:l.start||null,end:l.end||null,ord:ord(l.ord),since:l.since||null,gone:l.gone||null,tasks:l.tasks||{}}})
    .sort(function(a,b){return a.ord-b.ord||a.name.localeCompare(b.name,'nl')});
}
function cTasks(l){
  return Object.keys(l.tasks).map(function(id){var t=l.tasks[id]||{};return {id:id,type:/^(getal|tekst|kop)$/.test(t.type)?t.type:'check',days:Array.isArray(t.days)&&t.days.length?t.days:null,req:!!t.req,since:t.since||null,gone:t.gone||null}});
}
function cEntry(K,l,key){
  var id=l.freq==='week'?K+'_'+key.slice(0,4)+'-w':l.freq==='maand'?K+'_'+key.slice(0,4)+'-m':K+'_'+key.slice(0,7);
  var grp=l.freq==='week'?'weeks':l.freq==='maand'?'months':'days',k=l.freq==='dag'?key.slice(8):key.slice(5);
  var d=D.checklog[id],g=d&&d[grp]&&d[grp][k];return (g&&g[l.id]&&g[l.id].t)||{};
}
function cFilled(t,e){if(!e)return false;if(t.type==='check')return e.v===true;if(t.type==='getal')return typeof e.v==='number';return typeof e.v==='string'&&e.v.trim()!==''}
function cProgress(K,l,key){
  var e=cEntry(K,l,key),ts=cTasks(l).filter(function(t){
    if(cFilled(t,e[t.id]))return true;
    if(l.freq!=='dag')return !t.gone;
    if(t.since&&t.since>key)return false;
    if(t.gone&&key>=t.gone)return false;
    return !t.days||t.days.indexOf(wday(key))>=0;
  }).filter(function(t){return t.type==='check'||((t.type==='getal'||t.type==='tekst')&&t.req)});
  var done=ts.filter(function(t){return cFilled(t,e[t.id])}).length;
  return {done:done,total:ts.length,complete:ts.length>0&&done===ts.length,any:Object.keys(e).length>0};
}
function overMidnight(l){var a=mins(l.start),b=mins(l.end);return l.freq==='dag'&&a!==null&&b!==null&&b<a}
/* de lijsten van nu, elk met een stand: klaar, laat, bezig, open of straks (de dienst is nog niet begonnen) */
function checkState(K){
  var td=today(),n=nowMin();
  return cLists(K).map(function(l){
    var day=overMidnight(l)&&n<mins(l.end)+120&&n<mins(l.start)?addDays(td,-1):td;
    var key=l.freq==='week'?isoWeek(day):l.freq==='maand'?day.slice(0,7):day,p=cProgress(K,l,key);
    var exp=(!l.since||l.since<=day)&&(!l.gone||day<l.gone);
    if(!exp&&!p.any)return null;
    var st='open',a=mins(l.start),b=mins(l.end);
    if(p.complete)st='klaar';
    else if(l.freq!=='dag')st=p.done?'bezig':'open';
    else if(b!==null&&(overMidnight(l)?(key<td&&n>b):n>b))st='laat';
    else if(p.done)st='bezig';
    else if(a!==null&&key===td&&n<a)st='straks';
    return {l:l,p:p,st:st,time:l.freq==='week'?'deze week':l.freq==='maand'?'deze maand':(l.start&&l.end?l.start+'–'+l.end:l.end?'vóór '+l.end:l.start?'vanaf '+l.start:'')};
  }).filter(Boolean);
}

/* ---------- doorlopende taken (zie doorlopend.js; rekenregels in plekken.js) ---------- */
function remState(K){
  var T=window.DV_DOORLOPEND,cfg=D.check[K];
  if(!T||!T.all(cfg).length)return null;
  var slot=T.slot(new Date()),r=T.record(D.checklog,K,slot),day=T.day(D.checklog,K,slot.day),done=Object.keys(day).sort(),last=done[done.length-1];
  return {slot:slot,done:!!r,n:done.length,last:last?last.slice(0,2)+':'+last.slice(2)+(day[last].by?' door '+day[last].by:''):''};
}

/* ---------- parkeren (zie parkeren.js) ---------- */
function parkState(K){
  var td=today(),cfg=D.park[K]||{},spots=cfg.spots||{},o={bad:0,act:0,out:0,mews:0,sold:0,total:0,key:null,keyMiss:null};
  var sold={};
  Object.keys(spots).forEach(function(id){if(!(spots[id]||{}).gone)o.total++});
  Object.keys(D.parklog).forEach(function(id){
    if(id.indexOf(K+'_')!==0)return;
    var bs=(D.parklog[id]||{}).b||{};
    Object.keys(bs).forEach(function(bid){
      var b=bs[bid];if(!b||b.gone||b.noshow||b.kind==='blok'||!isDate(b.from)||!isDate(b.to)||!b.spot)return;
      if(b.from<=td&&td<b.to)sold[b.spot]=1;
      if(!b.mews){if(b.from<=td)o.bad++;else o.mews++}
      var dep=(b.dep==='cash'||b.dep==='cc')&&!b.depBack;
      if(b.from<=td&&td<b.to){
        if(!b.keyOut){if(b.from===td)o.act++;else o.bad++}
        else if(!b.room||!b.plate||!b.dep)o.bad++;
      }else if(b.to<=td){
        if(!b.keyOut)o.bad++;
        else if(!b.keyBack||dep){if(b.to===td)o.out++;else o.bad++}
      }
    });
  });
  o.sold=Object.keys(sold).length;
  /* sleutelcontrole per dienst (tijdvakken in plekken.js): de laatste uitkomst, en of de controle van nu gedaan is */
  var TIJD=window.DV_SLEUTELTIJD;
  if(TIJD){
    var all=TIJD.all(D.parklog,K),keys=Object.keys(all).sort(),lastKey=keys[keys.length-1],cur=TIJD.slot(new Date());
    if(lastKey&&all[lastKey].ok===false){o.keyMiss={day:lastKey.slice(0,10),label:lastKey.slice(11)+':00',r:all[lastKey]};o.bad++}
    if(!all[cur.key]){if(cur.open)o.key='nu';else if(keys.length&&keys[0]<cur.key)o.key='gemist'}
    o.keyLabel=cur.label;
  }
  return o;
}

/* ---------- temperaturen (zie temperatuur.js) ---------- */
function tempState(K){
  var td=today(),dev=(D.temp[K]||{}).devices||null,o={set:!!dev,total:0,done:0,bad:0};
  if(!dev)return o;
  var l=D.templog[K+'_'+td.slice(0,7)],dd=l&&l.days&&l.days[td.slice(8)],m=(dd&&dd.m)||{};
  Object.keys(dev).forEach(function(id){
    var d=dev[id]||{},x=m[id],has=!!x&&typeof x.t==='number';
    if(!((!d.since||d.since<=td)&&(!d.gone||td<d.gone))&&!has)return;
    o.total++;if(has){o.done++;if(x.t>(typeof x.mx==='number'?x.mx:(typeof d.max==='number'?d.max:7)))o.bad++}
  });
  return o;
}

/* ---------- samenvatting per afdeling ---------- */
function summary(p){
  var s={p:p,open:0,bad:0,check:checkState(p.key)};
  s.check.forEach(function(c){if(c.l.freq!=='dag')return;if(c.st==='laat'){s.open++;s.bad++}else if(c.st==='bezig'||c.st==='open')s.open++});
  s.rem=remState(p.key);if(s.rem&&!s.rem.done)s.open++;
  if(p.park){
    var k=s.park=parkState(p.key);
    s.open+=k.bad+k.act+k.out+(k.key?1:0);s.bad+=k.bad+(k.key==='gemist'?1:0);
  }
  if(p.kamers&&window.DV_KAMERS){
    var r=s.kamers=window.DV_KAMERS.state(D.kamer,p.key,new Date());
    if(r.today<r.doel)s.open++;
    s.open+=r.dep+r.late;s.bad+=r.late;
  }
  if(p.gevonden){
    /* gevonden voorwerpen (gevonden.js): in bewaring, en hoeveel daarvan langer dan de bewaartermijn (3 maanden) */
    var g={bew:0,over:0},gr=new Date();gr.setMonth(gr.getMonth()-3);gr=ymd(gr);
    Object.keys(D.gevonden).forEach(function(id){if(id.indexOf(p.key+'_')!==0)return;var v=(D.gevonden[id]||{}).v||{};
      Object.keys(v).forEach(function(k){var x=v[k];if(!x||x.gone||!x.wat||(x.st&&x.st!=='bewaard'))return;g.bew++;if(String(x.d||x.t||'').slice(0,10)<=gr)g.over++})});
    s.gevonden=g;if(g.over)s.open++;
  }
  if(p.kassa&&window.DV_KASSA){
    /* kassa tellen (kassa.js): gisteren niet geteld (pas als er eerder al is geteld), vanaf 21:00 de telling van vandaag,
       enveloppen die na 6 uur nog niet als in de kluis bevestigd zijn, en kassaverschillen die management nog niet heeft gezien */
    var q=s.kassa=window.DV_KASSA.state(D.kassa,p.key,new Date());
    q.mis=!q.gis&&!!q.first&&q.first<q.gisDag;q.avond=!q.nu&&new Date().getHours()>=21;
    if(q.mis){s.open++;s.bad++}if(q.avond)s.open++;s.open+=q.kluis.length;
  }
  if(p.diensten&&window.DV_DIENST){
    var o=window.DV_DIENST.nu(p,new Date());
    if(o){s.ho=o;s.hoDone=window.DV_DIENST.gedaan(D.logboek,p.logVan||p.key,o);if(!s.hoDone){s.open++;if(o.late)s.bad++}}
  }
  if(p.temp){
    var t=s.temp=tempState(p.key);
    if(t.set&&t.done<t.total)s.open++;
    s.open+=t.bad;s.bad+=t.bad;
  }
  return s;
}
function pill(cls,txt){return '<span class="pill'+(cls?' '+cls:'')+'">'+esc(txt)+'</span>'}
function n(x,een,meer){return x+' '+(x===1?een:meer)}
function tile(href,title,sub){return '<a class="tile" href="'+href+'"><span><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></span><span class="menu-go" aria-hidden="true">›</span></a>'}
function eurFmt(x){return '€ '+(Math.round((x||0)*100)/100).toFixed(2).replace('.',',').replace(/,00$/,'')}
function tijd(iso){var d=new Date(iso);return isNaN(d)?'':p2(d.getHours())+':'+p2(d.getMinutes())}
function dagTijd(iso){var d=new Date(iso);if(isNaN(d))return '';var t=ymd(d);return (t===today()?'vandaag':t===addDays(today(),-1)?'gisteren':dayLabel(t))+' '+tijd(iso)}
function kort(t,max){t=String(t||'').replace(/\s+/g,' ').trim();return t.length>max?t.slice(0,max-1).replace(/\s+\S*$/,'')+'…':t}

/* ---------- overzicht van één afdeling (Jan Willem, 9 december 2026) ----------
   1. Nu te doen: alleen wat nog openstaat, het belangrijkste eerst, met een knop erbij; de lijsten van deze dienst met hun voortgang.
   2. Overdracht en logboek: de laatste overdrachten en de open punten zelf (niet alleen een aantal).
   3. Een paar kleine cijfers (parkeren, kamers, borg, temperaturen).
   4. Eén regel met wat al klaar is en één met wat straks of later deze week/maand komt. */
var HO={open:false,text:'',msg:'',busy:false,naam:null};
function nuRow(cls,href,title,sub,go){
  return '<a class="rp-row" href="'+href+'"><span class="ov-dot '+cls+'" aria-hidden="true"></span><span class="rp-t"><b>'+esc(title)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</span>'+(go?'<span class="rp-go">'+esc(go)+'</span>':'')+'<span class="menu-go" aria-hidden="true">›</span></a>';
}
function progRow(href,c){
  var pr=c.p.total?Math.round(c.p.done/c.p.total*100):0;
  return '<a class="rp-row" href="'+href+'"><span class="ov-dot" aria-hidden="true"></span><span class="rp-t"><b>'+esc(c.l.name)+'</b>'+(c.l.end?'<small>tot '+esc(c.l.end)+'</small>':'')+'</span>'
    +'<span class="ov-bar" role="img" aria-label="'+pr+'% gedaan"><i style="width:'+pr+'%"></i></span><span class="rp-n">'+c.p.done+'/'+c.p.total+'</span><span class="menu-go" aria-hidden="true">›</span></a>';
}
function hoRow(s){
  var o=s.ho,naam=!SES.naam;
  var h='<div class="rp-ho'+(o.late?' late':'')+'" id="rp-ho"><div class="rp-row rp-norow"><span class="ov-dot '+(o.late?'bad':'warn')+'" aria-hidden="true"></span><span class="rp-t"><b>Overdracht '+esc(o.begin)+(o.late?' · te laat':'')+'</b>'
    +'<small>Iets door te geven van de '+esc(o.van.toLowerCase())+' aan de '+esc(o.naam.toLowerCase())+'?</small></span>'
    +(HO.open?'':'<span class="rp-btns"><button type="button" class="btn small" data-ho="none">Niets bijzonders</button><button type="button" class="btn small primary" data-ho="note">Notitie</button></span>')+'</div>';
  if(HO.open)h+='<form class="rp-hoform" id="rp-hoform" novalidate><label class="vh" for="rp-hotext">Wat wil je doorgeven?</label>'
    +'<textarea class="input" id="rp-hotext" rows="3" maxlength="1500" placeholder="Wat moet de '+esc(o.naam.toLowerCase())+' weten?">'+esc(HO.text)+'</textarea>'
    +(naam?'<label class="rp-naam"><span>Je naam</span><input class="input" id="rp-honaam" autocomplete="name" maxlength="60" value="'+esc(HO.naam!=null?HO.naam:lsNaam())+'"></label>':'')
    +'<p class="gate-msg" role="alert" style="min-height:0">'+esc(HO.msg)+'</p>'
    +'<div class="rp-btns"><button type="submit" class="btn primary"'+(HO.busy?' disabled':'')+'>Opslaan in het logboek</button><button type="button" class="btn" data-ho="none">Niets bijzonders</button><button type="button" class="btn" data-ho="cancel">Annuleren</button></div></form>';
  return h+'</div>';
}
function lsNaam(){try{return (localStorage.getItem('dv.naam')||'').trim()}catch(e){return ''}}
function nuCard(s){
  var p=s.p,bad=[],warn=[],prog=[],cl='checklijst/?p='+p.key;
  s.check.forEach(function(c){
    if(c.st==='laat')bad.push(nuRow('bad',cl,c.l.name,'Te laat'+(c.l.end?', was tot '+c.l.end:'')+' · '+c.p.done+' van '+c.p.total,'Afmaken'));
    else if(c.l.freq==='dag'&&(c.st==='bezig'||c.st==='open'))prog.push(progRow(cl,c));
  });
  if(s.rem&&!s.rem.done)warn.push(nuRow('warn',cl,'Doorlopende taken','Blok '+s.rem.slot.label+' nalopen','Nalopen'));
  if(s.park){var k=s.park,pk='parkeren/?p='+p.key+'#controle';
    if(k.bad)bad.push(nuRow('bad',pk,'Parkeren',n(k.bad,'punt is','punten zijn')+' te laat of klopt niet','Openen'));
    if(k.keyMiss)bad.push(nuRow('bad',pk,'Sleutel mist','Sleutelcontrole '+dayLabel(k.keyMiss.day)+' '+k.keyMiss.label,'Openen'));
    if(k.key==='gemist')bad.push(nuRow('bad',pk,'Sleutelcontrole garage','Niet gedaan ('+k.keyLabel+')','Nu doen'));
    if(k.key==='nu')warn.push(nuRow('warn',pk,'Sleutelcontrole garage',k.keyLabel,'Nu doen'));
    if(k.act)warn.push(nuRow('warn',pk,'Parkeren',n(k.act,'aankomst','aankomsten')+' nog activeren','Openen'));
    if(k.out)warn.push(nuRow('warn',pk,'Parkeren',n(k.out,'vertrek','vertrekken')+' nog afmelden','Openen'))}
  if(s.kamers){var r=s.kamers;
    if(r.late)bad.push(nuRow('bad','kamerborg/?p='+p.key,'Kamerborg',n(r.late,'borg','borgen')+' nog in de kas, gast al vertrokken','Openen'));
    if(r.dep)warn.push(nuRow('warn','kamerborg/?p='+p.key,'Kamerborg',r.dep+' vandaag terugbetalen','Openen'));
    if(r.today<r.doel)warn.push(nuRow('warn','kamercontrole/?p='+p.key,'Kamercontrole','Nog '+(r.doel-r.today)+' van '+r.doel+' kamers','Controleren'))}
  if(s.kassa){var q=s.kassa,kl='kassa/?p='+p.key;
    if(q.mis)bad.push(nuRow('bad',kl,'Kassa tellen','De kassa van '+dayLabel(q.gisDag)+' is niet geteld','Tellen'));
    if(q.kluis.length)warn.push(nuRow('warn',kl,'Kluis',n(q.kluis.length,'envelop','enveloppen')+' nog niet als in de kluis bevestigd','Bevestigen'));
    if(q.avond)warn.push(nuRow('warn',kl,'Kassa tellen','Bij sluiting de kassa tellen','Tellen'))}
  if(s.gevonden&&s.gevonden.over)warn.push(nuRow('warn','gevonden/?p='+p.key+'#termijn','Gevonden voorwerpen',n(s.gevonden.over,'voorwerp','voorwerpen')+' langer dan 3 maanden in bewaring','Opruimen'));
  if(s.temp&&s.temp.set){var t=s.temp;
    if(t.bad)bad.push(nuRow('bad',p.key+'/','Temperaturen',n(t.bad,'koeling','koelingen')+' te warm','Openen'));
    if(t.done<t.total)warn.push(nuRow('warn',p.key+'/','Temperaturen','Nog '+(t.total-t.done)+' van '+t.total+' te meten','Meten'))}
  var ho=s.ho&&!s.hoDone?hoRow(s):'',rows=bad.join('')+ho+warn.join('')+prog.join('');
  return '<div class="card rp-card"><div class="rp-hd"><h3>Nu te doen</h3>'+(s.open?'<span class="muted">'+s.open+' open</span>':'')+'</div>'
    +(rows||'<p class="ov-allok"><span class="ov-dot good" aria-hidden="true"></span><span>Alles bij. Er staat nu niets open.</span></p>')+'</div>';
}
function logRows(p){
  var LK=p.logVan||p.key,es=window.DV_LOGBOEK.entries(D.logboek,LK),g=window.DV_LOGBOEK.state(D.logboek,LK,new Date()),lb='logboek/?p='+p.key;
  var dag=new Date(Date.now()-864e5).toISOString(),hos=es.filter(function(x){return x.ho&&x.t>=dag}).slice(0,2);
  /* een afdeling die in het logboek van een andere plek schrijft, ziet hier alleen de open punten voor haar eigen afdeling */
  var open=es.filter(function(x){return x.open&&(!p.logVan||x.depts.indexOf(p.area)>=0||x.to.indexOf(p.area)>=0)}).sort(function(a,b){return (b.urgent?1:0)-(a.urgent?1:0)||(a.t<b.t?1:-1)}),top=open.slice(0,3);
  var h='<div class="card rp-card"><div class="rp-hd"><h3>'+(p.diensten?'Overdracht en logboek':'Logboek')+'</h3><button type="button" class="btn small" id="rp-lbnew">+ Notitie</button></div>';
  hos.forEach(function(x){
    h+='<a class="rp-row rp-log" href="'+lb+'"><span class="ov-dot good" aria-hidden="true"></span><span class="rp-t"><b>Overdracht '+esc(x.ho.slice(11,13)+':'+x.ho.slice(13,15))+'</b><span class="rp-txt" translate="no">'+esc(kort(x.text,220))+'</span><small><span translate="no">'+esc(x.by||'onbekend')+'</span> · '+esc(dagTijd(x.t))+'</small></span><span class="menu-go" aria-hidden="true">›</span></a>';
  });
  top.forEach(function(x){
    var who=[x.room?'Kamer '+x.room:'',x.guest].filter(Boolean).join(' · ');
    h+='<a class="rp-row rp-log" href="'+lb+'"><span class="ov-dot '+(x.urgent?'bad':'warn')+'" aria-hidden="true"></span><span class="rp-t"><span class="rp-txt">'+(who?'<b translate="no">'+esc(who)+'</b> ':'')+'<span translate="no">'+esc(kort(x.text,140))+'</span>'+(x.urgent?' <span class="pill bad">Dringend</span>':'')+'</span>'
      +'<small>'+esc(x.depts.join(', '))+(x.depts.length?' · ':'')+esc(dagTijd(x.t))+(x.by?' · <span translate="no">'+esc(x.by)+'</span>':'')+'</small></span><span class="menu-go" aria-hidden="true">›</span></a>';
  });
  var meer=open.length-top.length;
  h+='<a class="rp-row rp-foot" href="'+lb+'"><span class="rp-t">'+(open.length?(meer>0?'<span>Nog '+meer+' open</span>':'<span>'+n(open.length,'punt','punten')+' open</span>'):'<span>'+(p.logVan?'Niets open voor '+p.area.toLowerCase():'Niets open')+'</span>')+' · <span>'+n(g.fresh,'notitie','notities')+' sinds gisteren 07:00</span></span><span class="rp-go">Hele logboek</span><span class="menu-go" aria-hidden="true">›</span></a>';
  return h+'</div>';
}
function metrics(s){
  var p=s.p,M=[];
  if(s.park)M.push(['parkeren/?p='+p.key,s.park.sold+'/'+s.park.total,'parkeerplekken bezet']);
  if(s.kamers){var r=s.kamers;M.push(['kamercontrole/?p='+p.key,r.today+'/'+r.doel,'kamers gecontroleerd'+(r.low?' · '+r.low+' met aandacht':'')]);
    M.push(['kamerborg/?p='+p.key,eurFmt(r.sum),'borg in de kas'+(r.borg?' · '+n(r.borg,'borg','borgen'):'')])}
  if(s.gevonden)M.push(['gevonden/?p='+p.key,String(s.gevonden.bew),s.gevonden.bew===1?'gevonden voorwerp in bewaring':'gevonden voorwerpen in bewaring']);
  if(s.temp&&s.temp.set)M.push([p.key+'/',s.temp.done+'/'+s.temp.total,'koelingen gemeten'+(s.temp.bad?' · '+s.temp.bad+' te warm':'')]);
  return M.length?'<div class="rp-metrics">'+M.map(function(m){return '<a class="rp-m" href="'+m[0]+'"><b>'+esc(m[1])+'</b><span>'+esc(m[2])+'</span></a>'}).join('')+'</div>':'';
}
function laterLines(s){
  var p=s.p,cl='checklijst/?p='+p.key,klaar=[],later=[];
  s.check.forEach(function(c){
    var per=c.l.freq==='week'?'deze week':c.l.freq==='maand'?'deze maand':'';
    if(c.st==='klaar')klaar.push(c.l.name+(per?' ('+per+')':''));
    else if(c.st==='straks')later.push(c.l.name+(c.l.start?' om '+c.l.start:''));
    else if(per)later.push(c.l.name+' '+c.p.done+'/'+c.p.total+' ('+per+')');
  });
  if(s.rem&&s.rem.done)klaar.push('doorlopende taken '+s.rem.slot.label);
  if(s.kassa){if(s.kassa.nu)klaar.push(s.kassa.nu.dicht?'kassa (dicht)':'kassa geteld');else if(!s.kassa.avond)later.push('kassa tellen bij sluiting')}
  var h='';
  if(klaar.length)h+='<a class="rp-line" href="'+cl+'"><span class="rp-ico good" aria-hidden="true">✓</span><span><span>Klaar:</span> '+klaar.map(function(x){return '<span>'+esc(x)+'</span>'}).join(', ')+'</span></a>';
  if(later.length)h+='<a class="rp-line" href="'+cl+'"><span class="rp-ico" aria-hidden="true">◷</span><span><span>Straks en later:</span> '+later.map(function(x){return '<span>'+esc(x)+'</span>'}).join(', ')+'</span></a>';
  return h;
}
function renderPlek(p){
  var s=ready?summary(p):null,td=today();
  var h='<section class="stack rp">'+(SES.mgmt?'<a class="gate-back" href="./">‹ Alle afdelingen</a>':'')
    +'<div><h2>'+esc(p.loc+' · '+p.area)+'</h2><span class="muted">'+(s&&s.ho?'<span>'+esc(s.ho.naam)+'</span> · ':'')+esc(dayLabel(td))+'</span></div>';
  if(!s)h+='<div class="card"><p class="muted">Overzicht laden…</p></div>';
  else{
    h+='<div class="rp-grid"><div class="rp-col">'+nuCard(s)+'</div><div class="rp-col">'+((p.log||p.logVan)&&window.DV_LOGBOEK?logRows(p):'')+metrics(s)+'</div></div>';
    if(p.checks!==false)h+=laterLines(s);
  }
  var L=[];
  if(p.stage)L.push(['stage/','Mijn stage']);
  if(p.haccp)L.push(['haccp/?p='+p.key,'HACCP']);
  if(p.derving)L.push(['derving/?p='+p.key,'Derving']);
  if(p.kassa)L.push(['kassa/?p='+p.key,'Kassa tellen']);
  if(p.turf)L.push(['turf/?p='+p.key,'Turven']);
  L.push(['rooster/','Rooster']);
  if(L.length)h+='<nav class="rp-links" aria-label="Ook op deze afdeling">'+L.map(function(x){return '<a class="btn small" href="'+x[0]+'">'+esc(x[1])+'</a>'}).join('')+'</nav>';
  return h+'</section>';
}

/* overdracht opslaan: een notitie (of niets bijzonders) in het logboek bij het begin van de dienst */
function saveHo(none){
  var p=PLEKKEN.filter(function(x){return x.key===VIEWKEY})[0],s=p&&summary(p),o=s&&s.ho;
  if(!o||!DB||HO.busy)return;
  var nf=document.getElementById('rp-honaam'),nm=(SES.naam||(nf?nf.value:lsNaam())||'').trim(),tf=document.getElementById('rp-hotext');
  if(tf)HO.text=tf.value;
  var text=none?'':HO.text.trim();
  if(!nm){HO.open=true;HO.msg='Vul je naam in.';render();var f=document.getElementById('rp-honaam');if(f)f.focus();return}
  if(!none&&!text){HO.msg='Schrijf wat je wilt doorgeven, of kies Niets bijzonders.';render();return}
  if(!SES.naam)try{localStorage.setItem('dv.naam',nm)}catch(e){}
  var LK=p.logVan||p.key,path='logboek/'+LK+'_'+o.doc,iso=new Date().toISOString(),patch={page:LK,ho:{}};
  patch.ho[o.key]={t:iso,by:nm,dienst:o.van};
  if(!none){var id='l'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);patch.ho[o.key].e=id;patch.e={};
    patch.e[id]={t:iso,text:text,by:nm,dept:p.area,depts:[p.area],to:[],urgent:false,ho:o.key}}
  HO.busy=true;HO.msg='';render();
  DB.doc(path).get().then(function(d){return d.exists?DB.doc(path).update(patch):DB.doc(path).set(patch)}).then(function(){
    HO={open:false,text:'',msg:'',busy:false,naam:null};render();toast(none?'Overdracht genoteerd: niets bijzonders.':'Overdracht opgeslagen in het logboek.');
  },function(){HO.busy=false;HO.open=true;HO.msg='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';render()});
}
var toastT;
function toast(msg){var t=document.getElementById('toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
/* ---------- overzicht management (Jan Willem, 9 december 2026) ----------
   Bovenaan alleen wat nu aandacht nodig heeft (te laat, dringend, actie nodig); daaronder per locatie één regel
   per afdeling met de voortgang van vandaag. Afdelingen die bij zijn staan samen op één regel; het logboek en de
   voorraad staan één keer per locatie. Knoppen zonder status (HACCP, derving, voorraad tellen) staan in het menu. */
function locKey(p){return p.loc.toLowerCase()}
function attention(){
  var A=[],now=new Date(),seenLog={};
  PLEKKEN.forEach(function(p){
    if(!SES.sees(p.key))return;
    var s=summary(p),who=p.loc+' · '+p.area;
    s.check.forEach(function(c){if(c.st==='laat')A.push(['bad',who,'Checklijst '+c.l.name+' te laat','checklijst/?p='+p.key])});
    if(s.temp&&s.temp.bad)A.push(['bad',who,n(s.temp.bad,'koeling','koelingen')+' te warm',p.key+'/']);
    if(s.park){var k=s.park,now2=k.act+k.out+(k.key==='nu'?1:0);
      if(k.bad)A.push(['bad',who,'Parkeren: '+n(k.bad,'punt','punten')+' met actie nodig','parkeren/?p='+p.key+'#controle']);
      if(k.key==='gemist')A.push(['bad',who,'Sleutelcontrole garage niet gedaan','parkeren/?p='+p.key+'#controle']);
      if(now2)A.push(['warn',who,'Parkeren: '+n(now2,'punt','punten')+' voor vandaag','parkeren/?p='+p.key+'#controle'])}
    if(s.kamers){var r=s.kamers;
      if(r.late)A.push(['bad',who,'Kamerborg: '+r.late+' te laat terugbetaald','kamerborg/?p='+p.key]);
      if(r.dep)A.push(['warn',who,'Kamerborg: '+r.dep+' vandaag terugbetalen','kamerborg/?p='+p.key]);
      if(r.low)A.push(['warn',who,'Kamercontrole: '+n(r.low,'kamer','kamers')+' met aandachtspunten','kamercontrole/?p='+p.key])}
    if(s.kassa){var q=s.kassa,kl='kassa/?p='+p.key;
      if(q.mis)A.push(['bad',who,'Kassa '+dayLabel(q.gisDag)+' niet geteld',kl]);
      q.short.forEach(function(x){A.push(['bad',who,'Kassaverschil '+dayLabel(x.dag)+': '+eurFmt(-window.DV_KASSA.calc(x).extra)+' contant te weinig',kl])});
      if(q.kluis.length)A.push(['warn',who,n(q.kluis.length,'envelop','enveloppen')+' niet als in de kluis bevestigd',kl]);
      /* wisselgeld: van een soort munt of biljet minder in de kassa dan de vaste indeling (laatste telling) */
      if(q.wissel)A.push(['warn',who,'Te weinig wisselgeld: '+q.wissel.tekort.map(function(t){return t[0]>=1?'€ '+t[0]:Math.round(t[0]*100)+' ct'}).join(', '),kl])}
    if(s.ho&&!s.hoDone&&s.ho.late)A.push(['bad',who,'Overdracht '+s.ho.begin+' niet gedaan','?p='+p.key]);
    var lk=p.logVan||(p.log?p.key:'');
    if(lk&&!seenLog[lk]&&window.DV_LOGBOEK){seenLog[lk]=1;var g=window.DV_LOGBOEK.state(D.logboek,lk,now);
      if(g.urgent)A.push(['bad',p.loc,'Logboek: '+g.urgent+' dringend','logboek/?p='+p.key])}
  });
  return A.filter(function(x){return x[0]==='bad'}).concat(A.filter(function(x){return x[0]==='warn'}));
}
/* voortgang van vandaag: afgevinkte taken van de daglijsten plus de gemeten koelingen */
function progress(s){
  var d=0,t=0;
  s.check.forEach(function(c){if(c.l.freq==='dag'){d+=c.p.done;t+=c.p.total}});
  if(s.temp&&s.temp.set){d+=s.temp.done;t+=s.temp.total}
  return t?Math.round(d/t*100):null;
}
function rowStatus(s){
  if(s.bad)return pill('bad','Actie nodig');
  var parts=[],todo=s.check.filter(function(c){return c.l.freq==='dag'&&(c.st==='bezig'||c.st==='open')}).length+(s.rem&&!s.rem.done?1:0);
  if(todo)parts.push(n(todo,'lijst','lijsten')+' open');
  if(s.temp&&s.temp.set&&s.temp.done<s.temp.total)parts.push(s.temp.done+'/'+s.temp.total+' °C');
  if(s.kamers&&s.kamers.today<s.kamers.doel)parts.push('kamers '+s.kamers.today+'/'+s.kamers.doel);
  if(s.park){var k=s.park.act+s.park.out+(s.park.key?1:0);if(k)parts.push('parkeren '+k)}
  return '<span class="ov-st">'+parts.map(function(x){return '<span>'+esc(x)+'</span>'}).join(' · ')+'</span>';
}
function weekLabel(w){return 'wk '+(+String(w).slice(6))}
function renderAll(){
  var h='<section class="stack"><div><h2>'+(SES.admin?'Management':esc(SES.label))+'</h2><span class="muted">'+esc(dayLabel(today()))+'</span></div>';
  if(!ready)return h+'<div class="card"><p class="muted">Overzicht laden…</p></div></section>';
  var A=attention();
  h+='<div class="card ov-att"><h3>Nu aandacht nodig</h3>'
    +(A.length?A.map(function(x){return '<a class="ov-arow" href="'+x[3]+'"><span class="ov-dot '+x[0]+'" aria-hidden="true"></span><b>'+esc(x[1])+'</b><span class="ov-what">'+esc(x[2])+'</span><span class="menu-go" aria-hidden="true">›</span></a>'}).join('')
      :'<p class="ov-allok"><span class="ov-dot good" aria-hidden="true"></span><span>Alles bij. Er is nu niets te laat of dringend.</span></p>')+'</div>';
  var LOCS=[];PLEKKEN.forEach(function(p){if(SES.sees(p.key)&&LOCS.indexOf(p.loc)<0)LOCS.push(p.loc)});
  h+='<div class="ov-locs">';
  LOCS.forEach(function(L){
    var ps=PLEKKEN.filter(function(p){return p.loc===L&&SES.sees(p.key)}),rows='',bij=[];
    ps.forEach(function(p){
      var s=summary(p);
      if(!s.open){bij.push(p.area);return}
      var pr=progress(s);
      rows+='<a class="ov-row" href="?p='+p.key+'"><b>'+esc(p.area)+'</b>'
        +(pr===null?'<span class="ov-bar ov-nobar"></span>':'<span class="ov-bar" role="img" aria-label="'+pr+'% gedaan"><i style="width:'+pr+'%"></i></span>')
        +rowStatus(s)+'<span class="menu-go" aria-hidden="true">›</span></a>';
    });
    if(bij.length)rows+='<p class="ov-bij"><span class="ov-dot good" aria-hidden="true"></span><span><span>Bij:</span> '+bij.map(esc).join(', ')+'</span></p>';
    /* logboek: één per locatie */
    var lp=ps.filter(function(p){return p.log})[0]||ps.filter(function(p){return p.logVan})[0],extra='';
    if(lp&&window.DV_LOGBOEK){var g=window.DV_LOGBOEK.state(D.logboek,lp.logVan||lp.key,new Date());
      extra+='<a class="ov-row ov-small" href="logboek/?p='+lp.key+'"><b>Logboek</b><span class="ov-st">'+(g.open?'<span>'+g.open+' open</span>'+(g.urgent?' · <span>'+g.urgent+' dringend</span>':''):'<span>Niets open</span>')+(g.fresh?' · <span>'+n(g.fresh,'nieuwe notitie','nieuwe notities')+'</span>':'')+'</span><span class="menu-go" aria-hidden="true">›</span></a>'}
    /* voorraad: wanneer er voor het laatst geteld is (alleen management) */
    var vp=ps.filter(function(p){return p.voorraad});
    if(SES.mgmt&&vp.length&&window.DV_KADE){
      var K=window.DV_KADE,lk=L.toLowerCase();
      var txt=vp.map(function(p){var dept=p.key.slice(p.key.indexOf('-')+1),dc=K.doneCounts(D.counts,lk,dept),last=dc[dc.length-1];
        return '<span>'+esc(p.area)+' '+(last?'geteld '+weekLabel(last.week):'nog niet geteld')+'</span>'}).join(' · ');
      extra+='<a class="ov-row ov-small" href="'+(SES.inkoop?'overzicht/?loc='+lk:'voorraad/?p='+vp[0].key)+'"><b>Voorraad</b><span class="ov-st">'+txt+'</span><span class="menu-go" aria-hidden="true">›</span></a>';
    }
    /* kassa (kassa.js): de laatste telling met afdracht en fooi, en wat er in de kluis hoort te liggen (alleen management) */
    var kp=ps.filter(function(p){return p.kassa})[0];
    if(SES.mgmt&&kp&&window.DV_KASSA){
      var KS=window.DV_KASSA,lt=null,it=KS.items(D.kassa,kp.key);
      for(var i=0;i<it.length;i++){if(!it[i].dicht){lt=it[i];break}}
      var kc=lt&&KS.calc(lt);
      extra+='<a class="ov-row ov-small" href="kassa/?p='+kp.key+'"><b>Kassa</b><span class="ov-st">'
        +(lt?'<span>'+esc(dayLabel(lt.dag))+'</span> · <span>afdracht '+esc(eurFmt(kc.env))+'</span> · <span>'+(kc.fooi<-0.5?'verschil '+esc(eurFmt(kc.fooi)):'fooi '+esc(eurFmt(kc.fooi)))+'</span> · <span>kluis '+esc(eurFmt(KS.saldo(D.kassa,kp.key)))+'</span>':'<span>Nog niet geteld</span>')
        +'</span><span class="menu-go" aria-hidden="true">›</span></a>';
    }
    h+='<div class="card ov-loc"><h3>'+esc(L)+' <span class="muted">· vandaag</span></h3>'+rows+(extra?'<div class="ov-extra">'+extra+'</div>':'')+'</div>';
  });
  return h+'</div></section>';
}
var DB=null,pend=false;
function render(){
  /* niet opnieuw opbouwen terwijl iemand de overdracht typt; dat gebeurt zodra het veld de focus verliest */
  var ae=document.activeElement;
  if(ae&&ae.closest&&ae.closest('#rp-hoform')&&view.contains(ae)){pend=true;return}
  pend=false;
  var p=PLEKKEN.filter(function(x){return x.key===VIEWKEY})[0];
  view.innerHTML=(p?renderPlek(p):SES.mgmt?renderAll():'<section class="stack"><div><h2>'+esc(SES.label)+'</h2></div><div class="tiles">'+tile('rooster/','Rooster','Je diensten, het rooster van je afdeling en je geklokte uren')+'</div></section>')
    +'<p class="muted startfoot">Ingelogd als <b>'+(SES.naam?'<span translate="no">'+esc(SES.naam)+'</span> · ':'')+esc(SES.label)+'</b>. <button type="button" class="linkbtn" id="uitloggen">Uitloggen of andere afdeling</button></p>';
}
view.addEventListener('click',function(ev){
  if(ev.target.closest('#uitloggen')){SES.logout();return}
  var b=ev.target.closest('[data-ho]');
  if(b){var w=b.getAttribute('data-ho'),tf=document.getElementById('rp-hotext');if(tf)HO.text=tf.value;
    if(w==='none'){if(document.activeElement)document.activeElement.blur();saveHo(true)}
    else if(w==='note'){HO.open=true;HO.msg='';render();var t=document.getElementById('rp-hotext');if(t)t.focus()}
    else{HO={open:false,text:'',msg:'',busy:false,naam:null};if(document.activeElement)document.activeElement.blur();render()}
    return}
  if(ev.target.closest('#rp-lbnew')){var f=document.getElementById('lb-fab');if(f)f.click()}
});
view.addEventListener('submit',function(ev){if(ev.target.id==='rp-hoform'){ev.preventDefault();var tf=document.getElementById('rp-hotext');if(tf)HO.text=tf.value;if(document.activeElement)document.activeElement.blur();saveHo(false)}});
view.addEventListener('input',function(ev){if(ev.target.id==='rp-hotext')HO.text=ev.target.value;if(ev.target.id==='rp-honaam')HO.naam=ev.target.value});
view.addEventListener('focusout',function(){setTimeout(function(){if(pend)render()},0)});
render();
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  DB=db;
  /* het laden controleert ook of de sessie nog geldig is: zo niet, dan komt het inlogscherm */
  COLS.forEach(function(c){
    db.collection(c).limit(1000).onSnapshot(function(qs){
      var o={};qs.docs.forEach(function(d){o[d.id]=d.data()});D[c]=o;got[c]=1;
      ready=COLS.every(function(x){return got[x]});render();
    });
  });
  setInterval(function(){if(!document.hidden)render()},60000);
});
})();
