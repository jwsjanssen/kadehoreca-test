/* Kassa tellen (ALTSTADT bar), december 2026. Vervangt het papieren formulier "Turnover ALTSTADT Horeca";
   alleen het geld zelf gaat nog in een envelop in de kluis.
   kassa/?p=<plek>  (data-module="kassa")
   - Het team vult in: omzet (O) en totaal betalingen (A) volgens de kassabon, pin per kaartsoort (B–E), telt de kassalade met de telhulp.
     Fooi = A − O (pinfooi, "Buiten omzet" op de bon) + het extra contant in de kassa (sinds 22 december 2026)
     (per biljet en munt), boodschappen betaald uit de kassa (H), volle stempelkaarten, met foto's van de omzetbon,
     de pin-totaalbon en de boodschappenbonnen. Het papier gaat ook nog mee in de envelop (Jan Willem, 16 december 2026).
   - Blind tellen: de uitkomst (fooi of kassaverschil) staat pas in beeld na het opslaan. Daarna kan het team de telling
     niet meer aanpassen; management kan een telling verwijderen, dan kan er opnieuw worden geteld.
   - Daarna: hoeveel er in de envelop moet (geteld − € 150 wisselgeld; de fooi blijft in de envelop), en bevestigen dat
     de envelop in de kluis ligt.
   - Management: per dag de telling met verschil, foto's en telling per biljet; aftekenen als gecontroleerd; wat er
     volgens de enveloppen in de kluis hoort te liggen; afstortingen noteren.
   Rekenregels en gegevens: DV_KASSA in plekken.js. */
(function(){
'use strict';
var PLEKKEN=window.DV_PLEKKEN||[],SES=window.DV_SESSION||null,K=window.DV_KASSA;
var view=document.getElementById('view'),where=document.getElementById('where');
if(!SES||!K){if(!SES)view.innerHTML='';return}
var met=PLEKKEN.filter(function(p){return p.kassa});
var pageKey=(/[?&]p=([a-z0-9-]+)/.exec(location.search)||[])[1]||'';
var KEY=SES.mgmt?(pageKey||(met.length===1?met[0].key:'')):SES.plek;
var P=met.filter(function(p){return p.key===KEY})[0];
if(where)where.textContent=P?P.loc+' · '+P.area:SES.label;
if(!P){view.innerHTML='<div class="empty"><h3>Niet beschikbaar</h3><p>Deze afdeling telt hier geen kassa.</p></div>';return}
document.body.setAttribute('data-loc',P.loc.toLowerCase());
var MGMT=!!SES.mgmt,W=K.WISSEL;

var DAGEN=['zo','ma','di','wo','do','vr','za'],MND=['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'],
    MAAND=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
var PIN=[['B','Maestro / V Pay'],['C','Visa'],['D','Mastercard'],['E','Amex']];
var SLOT={omzet:['Foto van de omzetbon','de kassabon met de omzet van vandaag (Z-rapport)',2],pin:['Foto pin-totaalbon pinapparaat 1','de totaalbon van het pinapparaat',1],pin2:['Foto pin-totaalbon pinapparaat 2','alleen als het tweede pinapparaat is gebruikt',1],bon:['Foto van de boodschappenbonnen','alleen als er iets uit de kassa is betaald',4]};
var FOTOPX=1000,FOTOQ=0.6;
var S={db:null,docs:{},fotos:{},show:{},pics:{omzet:[],pin:[],bon:[]},tel:{},stempel:0,ready:false,form:!MGMT,sure:false,just:null,
       month:null,open:{},afForm:false,sure2:null,pend:false};
var toastT;

function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function $(s,r){return (r||document).querySelector(s)}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('dv.'+k);localStorage.setItem('dv.'+k,v)}catch(e){return null}}
function today(){return K.ymd(new Date())}
function toDate(s){var a=s.split('-');return new Date(+a[0],+a[1]-1,+a[2]||1,12)}
function dayLabel(s){var d=toDate(s);return DAGEN[d.getDay()]+' '+d.getDate()+' '+MND[d.getMonth()]}
function tijd(iso){var d=new Date(iso);return isNaN(d)?'':(d.getHours()<10?'0':'')+d.getHours()+':'+(d.getMinutes()<10?'0':'')+d.getMinutes()}
function eur(x){x=K.r2(x);var s=Math.abs(x).toFixed(2).replace('.',','),i=s.split(',');i[0]=i[0].replace(/\B(?=(\d{3})+(?!\d))/g,'.');return (x<0?'− ':'')+'€ '+i.join(',')}
function coin(v){return v>=1?'€ '+v:(v*100)+' ct'}
/* bedragen zoals mensen ze typen: 1.234,56 of 1234.56 of 1234,5 */
function parseEur(s){
  s=String(s==null?'':s).replace(/[€\s]/g,'');if(s==='')return 0;
  if(s.indexOf(',')>=0)s=s.replace(/\./g,'').replace(',','.');
  return /^\d+(\.\d{1,2})?$/.test(s)?+s:NaN;
}
function naam(){return (SES.naam||ls('naam')||'').trim()}
function newId(){return 'k'+Date.now().toString(36)+Math.random().toString(36).slice(2,5)}
function toast(msg){var t=$('#toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(function(){t.hidden=true},4200)}
function put(path,patch){return S.db.doc(path).get().then(function(s){return s.exists?S.db.doc(path).update(patch):S.db.doc(path).set(patch)})}
function patchT(x,o){var t={};t[x.id]=o;return put('kassa/'+x.doc,{page:KEY,t:t})}
var FOUT='Opslaan lukt niet. Controleer je internetverbinding en probeer het opnieuw.';

/* ---------- telhulp: per biljet en munt ---------- */
function kas(){var s=0;K.BILJET.concat(K.MUNT).forEach(function(v){s+=(S.tel[v]||0)*v});return K.r2(s)}
function telRow(v){
  var n=S.tel[v]||0;
  return '<div class="ks-tr"><span class="ks-coin">'+coin(v)+'</span>'
    +'<button type="button" class="ks-pm" data-tel="'+v+'" data-d="-1" aria-label="Eén '+coin(v)+' minder">−</button>'
    +'<input class="input ks-n" type="text" inputmode="numeric" data-teln="'+v+'" value="'+(n||'')+'" placeholder="0" aria-label="Aantal '+coin(v)+'">'
    +'<button type="button" class="ks-pm" data-tel="'+v+'" data-d="1" aria-label="Eén '+coin(v)+' meer">+</button>'
    +'<span class="ks-sub" data-telsub="'+v+'">'+(n?eur(n*v):'')+'</span></div>';
}
function telSync(){
  K.BILJET.concat(K.MUNT).forEach(function(v){var el=view.querySelector('[data-telsub="'+v+'"]');if(el)el.textContent=S.tel[v]?eur(S.tel[v]*v):''});
  var t=$('#ks-kas');if(t)t.textContent=eur(kas());
}

/* ---------- foto's van de bonnen (verkleind in de browser, zoals in het logboek) ---------- */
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
function slotHtml(k){
  var a=S.pics[k],sl=SLOT[k];
  return a.map(function(p,i){return '<span class="lb-pic"><img src="'+p.img+'" alt="'+esc(sl[0])+' '+(i+1)+'"><button type="button" class="lb-picx" data-picdel="'+k+'" data-i="'+i+'" aria-label="Foto '+(i+1)+' weghalen">×</button></span>'}).join('')
    +(a.length<sl[2]?'<label class="btn lb-addpic"><span aria-hidden="true">📷</span> <span>'+(a.length?'Nog een foto':esc(sl[0]))+'</span><input type="file" accept="image/*" capture="environment" class="vh ks-file" data-slot="'+k+'"></label>':'');
}
function slotSync(k){var b=view.querySelector('[data-slotbox="'+k+'"]');if(b)b.innerHTML=slotHtml(k)}
function addPics(input){
  var k=input.getAttribute('data-slot'),sl=SLOT[k];
  var fs=[].slice.call(input.files||[]).filter(function(f){return /^image\//.test(f.type)||/\.(jpe?g|png|heic|webp)$/i.test(f.name)}).slice(0,sl[2]-S.pics[k].length);
  input.value='';if(!fs.length)return;
  msg('Foto verkleinen…');
  fs.reduce(function(p,f){return p.then(function(){return shrink(f).then(function(x){S.pics[k].push(x)})})},Promise.resolve())
    .then(function(){msg('');slotSync(k)},function(){msg('Deze foto kan niet worden gelezen. Probeer een andere.');slotSync(k)});
}

/* ---------- formulier ---------- */
function money(id,label,sub,letter){
  return '<div class="ks-r"><label for="'+id+'">'+label+(sub?'<small>'+sub+'</small>':'')+'</label>'
    +'<span class="ks-eur"><span aria-hidden="true">€</span><input class="input" id="'+id+'" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00"></span>'+(letter?'<span class="ks-letter" aria-hidden="true">'+letter+'</span>':'')+'</div>';
}
function formHtml(){
  S.tel={};S.stempel=0;S.blauw=0;S.pics={omzet:[],pin:[],pin2:[],bon:[]};S.sure=false;
  var d=K.day(new Date());
  return '<form class="ks-form" id="ks-form" novalidate>'
    +'<div class="ks-dagrow"><div class="field"><label for="ks-dag">Kassadag</label><input class="input" type="date" id="ks-dag" value="'+d+'" max="'+today()+'"></div>'
    +'<p class="muted ks-hint">Na middernacht tot 06:00 hoort de telling nog bij de dag ervoor.</p></div>'
    +'<fieldset class="ks-sec"><legend>1. Kassabon</legend>'+money('ks-O','Omzet','bovenaan de kassabon, de regel Omzet (niet Omzet (ex))','O')
    +money('ks-A','Totaal betalingen','onderaan de kassabon bij Betalingen, de regel Totaal','A')
    +'<div class="lb-pics" data-slotbox="omzet">'+slotHtml('omzet')+'</div></fieldset>'
    +'<fieldset class="ks-sec"><legend>2. Pin</legend>'+PIN.map(function(x){return money('ks-'+x[0],x[1],'',x[0])}).join('')
    +'<p class="muted ks-hint">Van de kassabon, bij Betalingen: het bedrag per kaartsoort.</p>'
    +'<div class="lb-pics" data-slotbox="pin">'+slotHtml('pin')+'</div><div class="lb-pics" data-slotbox="pin2">'+slotHtml('pin2')+'</div>'
    +'<p class="muted ks-hint">Tweede pinapparaat gebruikt? Maak ook van die totaalbon een foto.</p></fieldset>'
    +'<fieldset class="ks-sec"><legend>3. Contant tellen</legend>'
    +'<p class="muted ks-hint">Tel alles wat in de kassalade ligt, ook het wisselgeld. Vul per biljet en munt in hoeveel stuks je hebt, of tik op + en −. € '+W+' wisselgeld blijft straks in de kassa; na het opslaan zie je precies welke biljetten en munten.</p>'
    +'<div class="ks-tel"><div><h4>Biljetten</h4>'+K.BILJET.map(telRow).join('')+'</div><div><h4>Munten</h4>'+K.MUNT.map(telRow).join('')+'</div></div>'
    +'<div class="ks-total"><span>Geteld in de kassalade</span><b id="ks-kas">'+eur(0)+'</b></div></fieldset>'
    +'<fieldset class="ks-sec"><legend>4. Boodschappen uit de kassa</legend>'+money('ks-H','Betaald met geld uit de kassa','totaal van de bonnetjes, € 0 als er niets is betaald','H')
    +'<div class="lb-pics" data-slotbox="bon">'+slotHtml('bon')+'</div></fieldset>'
    +'<fieldset class="ks-sec"><legend>5. Blauwe munten en stempelkaarten</legend>'
    +'<p class="muted ks-hint">Blauwe munten van het theater: tel ze en doe ze in de envelop. Ze tellen niet mee in de omzet.</p>'
    +'<div class="ks-tr ks-stempel"><span class="ks-coin">Blauwe munten</span>'
    +'<button type="button" class="ks-pm" data-blauw="-1" aria-label="Eén blauwe munt minder">−</button><input class="input ks-n" type="text" inputmode="numeric" id="ks-blauw" value="" placeholder="0" aria-label="Aantal blauwe munten">'
    +'<button type="button" class="ks-pm" data-blauw="1" aria-label="Eén blauwe munt meer">+</button></div>'
    +'<div class="ks-tr ks-stempel"><span class="ks-coin">Volle stempelkaarten</span>'
    +'<button type="button" class="ks-pm" data-stempel="-1" aria-label="Eén minder">−</button><input class="input ks-n" type="text" inputmode="numeric" id="ks-stempel" value="" placeholder="0" aria-label="Aantal volle stempelkaarten">'
    +'<button type="button" class="ks-pm" data-stempel="1" aria-label="Eén meer">+</button></div></fieldset>'
    +'<div class="field"><label for="ks-note">Opmerking <small>optioneel</small></label><textarea class="input" id="ks-note" rows="2" maxlength="600" placeholder="Bijvoorbeeld: retour gedaan, kassa liep vast, pinautomaat even uit"></textarea></div>'
    +(SES.naam?'':'<div class="field"><label for="ks-naam">Je naam</label><input class="input" id="ks-naam" autocomplete="name" maxlength="60" value="'+esc(naam())+'"></div>')
    +'<p class="note ks-blind">Na het opslaan zie je de uitkomst en hoeveel er in de envelop moet. Daarna kun je de telling niet meer aanpassen, dus controleer alles goed.</p>'
    +'<p class="gate-msg" id="ks-msg" role="alert" style="min-height:0"></p>'
    +'<div class="lb-btns"><button class="btn primary" type="submit" id="ks-save">Telling opslaan</button>'
    +'<button type="button" class="btn ghost" id="ks-dicht">Kassa was die dag dicht</button></div></form>';
}
function msg(t){var m=$('#ks-msg');if(m)m.textContent=t}
function val(id){var el=$('#'+id);return el?parseEur(el.value):0}
function saveNew(dicht){
  var dag=$('#ks-dag').value,nf=$('#ks-naam'),by=SES.naam||(nf?nf.value.trim():''),pd=K.perDag(S.docs,KEY);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(dag)||dag>today()){msg('Kies de kassadag.');$('#ks-dag').focus();return}
  if(pd[dag]){msg('Voor '+dayLabel(dag)+' is de kassa al geteld. Moet het opnieuw? Vraag de manager om die telling te verwijderen.');return}
  if(!by){msg('Vul je naam in.');nf.focus();return}
  var rec={dag:dag,t:new Date().toISOString(),by:by};
  if(dicht){
    if(S.sure!=='dicht'){S.sure='dicht';$('#ks-dicht').textContent='Zeker dat de kassa die dag dicht was? Tik nog eens';return}
    rec.dicht=true;
  }else{
    var A=val('ks-A'),bad=null;
    ['ks-O','ks-A','ks-B','ks-C','ks-D','ks-E','ks-H'].forEach(function(id){if(!bad&&isNaN(val(id)))bad=id});
    if(bad){msg('Dit bedrag klopt niet. Gebruik alleen cijfers en een komma, bijvoorbeeld 1234,50.');$('#'+bad).focus();return}
    if(!$('#ks-O').value.trim()){msg('Vul de omzet volgens de kassabon in.');$('#ks-O').focus();return}
    if(!$('#ks-A').value.trim()){msg('Vul het totaal van de betalingen volgens de kassabon in.');$('#ks-A').focus();return}
    if(!S.pics.omzet.length){msg('Maak een foto van de omzetbon.');return}
    if(!S.pics.pin.length){msg('Maak een foto van de pin-totaalbon.');return}
    if(!kas()){msg('Tel de kassalade: vul per biljet en munt in hoeveel stuks er liggen.');return}
    var H=val('ks-H');if(H>0&&!S.pics.bon.length){msg('Maak een foto van de boodschappenbonnen.');return}
    if(!S.sure){S.sure=true;$('#ks-save').textContent='Alles gecontroleerd? Tik nog eens om op te slaan';return}
    rec.O=K.r2(val('ks-O'));rec.A=K.r2(A);PIN.forEach(function(x){rec[x[0]]=K.r2(val('ks-'+x[0]))});rec.H=K.r2(H);rec.kas=kas();
    rec.tel={};K.BILJET.concat(K.MUNT).forEach(function(v){if(S.tel[v])rec.tel[String(v).replace('.','_')]=S.tel[v]});
    rec.stempel=S.stempel||0;rec.blauw=S.blauw||0;rec.note=$('#ks-note').value.trim();
    /* wisselgeld: wat er aan het begin van de dag in zat, en welke stuks er nu achterblijven (DV_KASSA.plan) */
    var pl=K.plan(S.tel);rec.W0=K.begin(S.docs,KEY,dag);rec.left=K.r2(pl.som);rec.laat={};
    K.BILJET.concat(K.MUNT).forEach(function(v){if(pl.laat[v])rec.laat[K.key(v)]=pl.laat[v]});
    rec.tekort=pl.tekort.map(function(x){return [x[0],x[1],x[2]]});
  }
  if(!SES.naam)ls('naam',by);
  var id=newId(),n=0,fp={},jobs=[];
  if(!dicht)['omzet','pin','pin2','bon'].forEach(function(k){fp[k]=[];S.pics[k].forEach(function(p){n++;fp[k].push(n);var path='logfoto/'+KEY+'_'+id+'-'+n;S.fotos[path]=p.img;jobs.push([path,p])})});
  if(n){rec.foto=n;rec.fp=fp}
  var t={};t[id]=rec;
  var btn=$('#ks-save');btn.disabled=true;btn.textContent=n?'Foto\'s opslaan…':'Opslaan…';msg('');
  Promise.all(jobs.map(function(j){return S.db.doc(j[0]).set({page:KEY,img:j[1].img,w:j[1].w,h:j[1].h})}))
  .then(function(){return put('kassa/'+KEY+'_'+dag.slice(0,7),{page:KEY,t:t})}).then(function(){
    S.just=dicht?null:id;S.form=false;$('#ks-formbox').innerHTML=formHtml();syncForm();renderAll(true);
    toast(dicht?'Genoteerd: kassa '+dayLabel(dag)+' dicht.':'Telling opgeslagen.');window.scrollTo(0,0);
  },function(){btn.disabled=false;btn.textContent='Telling opslaan';S.sure=false;msg(FOUT)});
}

/* ---------- wisselgeld: wat blijft in de kassa, wat gaat in de envelop ---------- */
function telOf(x,f){var o={};K.BILJET.concat(K.MUNT).forEach(function(v){o[v]=(x[f]||{})[K.key(v)]||0});return o}
function tekortTxt(x){return (x.tekort||[]).map(function(t){return coin(t[0])+' ('+t[1]+'/'+t[2]+')'}).join(', ')}
function splitHtml(x){
  if(!x.laat)return '';
  var n=telOf(x,'tel'),l=telOf(x,'laat'),rows='',sl=0,se=0;
  K.BILJET.concat(K.MUNT).forEach(function(v){
    var d=K.DOEL[String(v)]||0;if(!n[v]&&!d)return;
    var e=n[v]-l[v];sl+=l[v]*v;se+=e*v;
    rows+='<tr'+(l[v]<d?' class="ks-kort"':'')+'><td>'+coin(v)+'</td><td>'+n[v]+'</td><td>'+(l[v]||'–')+(l[v]<d?' <small>(moet '+d+')</small>':'')+'</td><td>'+(e||'–')+'</td></tr>';
  });
  return '<table class="ks-split"><thead><tr><th>Biljet of munt</th><th>Geteld</th><th>In de kassa laten</th><th>In de envelop</th></tr></thead><tbody>'+rows
    +'</tbody><tfoot><tr><td>Totaal</td><td>'+eur(x.kas)+'</td><td>'+eur(sl)+'</td><td>'+eur(se)+'</td></tr></tfoot></table>';
}

/* ---------- uitkomst van een telling ---------- */
function fooiHtml(c){
  if(c.extra<-0.5)return '<span class="pill bad">Contant tekort '+eur(-c.extra)+'</span>';
  return '<span class="pill good">Fooi '+eur(c.fooi)+'</span>';
}
function resultHtml(x,full){
  if(x.dicht)return '<div class="card ks-res"><h3>'+esc(dayLabel(x.dag))+': kassa dicht</h3><p class="muted">Genoteerd door <span translate="no">'+esc(x.by)+'</span>.</p></div>';
  var c=K.calc(x),h='<div class="card ks-res"><div class="ks-rhd"><h3>Telling '+esc(dayLabel(x.dag))+'</h3>'+fooiHtml(c)+'</div>';
  if(full){
    h+='<div class="ks-env"><span>Stop in de envelop</span><b>'+eur(c.env)+'</b></div>'
      +splitHtml(x)
      +'<ul class="ks-steps"><li>'+esc('Laat '+eur(c.L)+' wisselgeld in de kassa, zoals in de tabel.')+'</li>'
      +'<li>'+esc('Doe in de envelop: het geld, de omzetbon, de pinbonnen'+(x.H?', de boodschappenbonnen':'')+'.')+'</li>'
      +(x.blauw||x.stempel?'<li>'+esc('Ook in de envelop: '+[x.blauw?x.blauw+' blauwe munt'+(x.blauw===1?'':'en'):'',x.stempel?x.stempel+' volle stempelkaart'+(x.stempel===1?'':'en'):''].filter(Boolean).join(' en ')+'.')+'</li>':'')
      +'<li>'+esc('Schrijf op de envelop: '+dayLabel(x.dag)+', je naam en '+eur(c.env)+'.')+'</li></ul>';
    if(Math.abs(c.L-W)>0.001)h+='<p class="note warn">'+esc('Met deze biljetten en munten komt het wisselgeld niet precies op € '+W+'. Er blijft '+eur(c.L)+' in de kassa.')+'</p>';
    if(x.tekort&&x.tekort.length)h+='<p class="note warn">'+esc('Te weinig wisselgeld: '+tekortTxt(x)+'. De manager ziet dit in het overzicht.')+'</p>';
    if(c.extra<-0.5)h+='<p class="note bad">'+esc('Er is '+eur(-c.extra)+' minder contant ontvangen dan volgens de kassabon. Meld het bij de manager; die ziet het ook in het overzicht.')+'</p>';
  }else h+='<p class="ks-small">In de envelop: <b>'+eur(c.env)+'</b> · geteld door <span translate="no">'+esc(x.by)+'</span> om '+esc(tijd(x.t))+'</p>';
  h+=x.kluis?'<p class="ks-ok"><span aria-hidden="true">✓</span> Envelop ligt in de kluis ('+esc(tijd(x.kluis.at))+', <span translate="no">'+esc(x.kluis.by)+'</span>)</p>'
    :'<button type="button" class="btn primary ks-kluisbtn" data-kluis="'+esc(x.id)+'">Envelop ligt in de kluis</button>';
  return h+'</div>';
}

/* ---------- management: maand, kluis en afstorten ---------- */
function telTxt(x){
  var t=x.tel||{};return Object.keys(t).map(function(k){return {v:+k.replace('_','.'),n:t[k]}}).sort(function(a,b){return b.v-a.v})
    .map(function(o){return o.n+' × '+coin(o.v)}).join(', ');
}
function fotoBtns(x){
  if(!x.foto||!x.fp)return '<span class="muted">Geen foto\'s</span>';
  if(!S.show[x.id])return '<button type="button" class="btn ghost lb-fotobtn" data-foto="'+esc(x.id)+'"><span aria-hidden="true">📷</span> '+x.foto+' foto'+(x.foto===1?'':'\'s')+' bekijken</button>';
  var h='<div class="lb-fotos">';
  ['omzet','pin','pin2','bon'].forEach(function(k){(x.fp[k]||[]).forEach(function(i){var p='logfoto/'+KEY+'_'+x.id+'-'+i,f=S.fotos[p];
    h+='<figure class="lb-fig">'+(f&&f!=='busy'&&f!=='err'?'<button type="button" class="lb-thumb" data-big="'+esc(p)+'"><img src="'+f+'" alt="'+esc(SLOT[k][0])+'"></button>':'<span class="lb-thumb lb-wait">'+(f==='err'?'Foto niet gevonden':'Laden…')+'</span>')
      +'<figcaption>'+esc(k==='omzet'?'Omzetbon':k==='pin'?'Pinbon 1':k==='pin2'?'Pinbon 2':'Boodschappen')+'</figcaption></figure>'})});
  return h+'</div>';
}
function loadFotos(x){
  ['omzet','pin','pin2','bon'].forEach(function(k){(x.fp&&x.fp[k]||[]).forEach(function(i){var p='logfoto/'+KEY+'_'+x.id+'-'+i;
    if(S.fotos[p]&&S.fotos[p]!=='err')return;S.fotos[p]='busy';
    S.db.foto(p).then(function(d){S.fotos[p]=d&&d.img?d.img:'err';renderAll(true)},function(){S.fotos[p]='err';renderAll(true)})})});
}
function bigFoto(p){
  var f=S.fotos[p];if(!f||f==='busy'||f==='err')return;
  var o=document.createElement('div');o.className='lb-big';o.setAttribute('role','dialog');o.setAttribute('aria-label','Foto');
  o.innerHTML='<img alt="Foto van de bon"><button type="button" class="lb-x" aria-label="Foto sluiten">×</button>';
  o.querySelector('img').src=f;
  function close(){o.remove();document.removeEventListener('keydown',key,true)}
  function key(ev){if(ev.key==='Escape'){ev.stopPropagation();close()}}
  o.addEventListener('click',close);document.addEventListener('keydown',key,true);
  document.body.appendChild(o);o.querySelector('button').focus();
}
/* Zo is het berekend: dezelfde rekenregels als DV_KASSA.calc, maar uitgeschreven zoals een mens het narekent */
function calcRows(x){
  var c=K.calc(x),R=[];
  if(c.kf!=null){
    R.push(['Totaal betalingen volgens de kassabon',eur(x.A),'']);
    R.push(['Omzet volgens de kassabon','− '+eur(x.O),'']);
    R.push(['Fooi via de kassa (op de bon: Buiten omzet)',eur(c.kf),'sum']);
  }
  R.push(['Contant volgens de kassabon: betalingen '+eur(x.A)+' − pin '+eur(c.pin),eur(c.kb),'']);
  R.push(['Contant ontvangen: geteld '+eur(x.kas)+' − wisselgeld '+eur(c.W0)+(x.H?' + boodschappen '+eur(x.H):''),eur(c.F),'']);
  R.push([c.extra<-0.5?'Contant tekort (ontvangen − kassabon)':'Extra contant (ontvangen − kassabon)',eur(c.extra),c.extra<-0.5?'sum bad':'sum']);
  if(c.kf!=null)R.push([c.fooi<-0.5?'Kassaverschil totaal':'Fooi totaal (via de kassa + extra contant)',eur(c.fooi),c.fooi<-0.5?'sum bad':'sum good']);
  else R.push(['Fooi (alleen extra contant: de omzet is bij deze telling niet ingevuld)',eur(c.fooi),c.fooi<-0.5?'sum bad':'sum good']);
  return R;
}
function rowsHtml(R){return '<table class="ks-tab ks-calc"><tbody>'+R.map(function(q){return '<tr class="'+q[2]+'"><td>'+esc(q[0])+'</td><td>'+esc(q[1])+'</td></tr>'}).join('')+'</tbody></table>'}
function afdrachtRows(x){
  var c=K.calc(x),R=[['Geteld in de kassalade',eur(x.kas),''],['Wisselgeld dat in de kassa blijft','− '+eur(c.L),''],['Afdracht in de envelop',eur(c.env),'sum']];
  if(x.H)R.push(['Boodschappenbonnen in de envelop',eur(x.H),'']);
  if(x.blauw)R.push(['Blauwe munten in de envelop',x.blauw+' × € '+K.BLAUW+' = '+eur(x.blauw*K.BLAUW),'']);
  if(x.stempel)R.push(['Volle stempelkaarten in de envelop',String(x.stempel),'']);
  return R;
}
function corrHtml(x){
  var cs=x.corr?Object.keys(x.corr).sort().map(function(k){return x.corr[k]}):[];
  return cs.map(function(q){var o=q.old||{},ch=Object.keys(o).map(function(f){return (f==='A'?'totaal betalingen':f==='O'?'omzet':f==='H'?'boodschappen':(PIN.filter(function(p){return p[0]===f})[0]||[0,f])[1])+' '+(o[f]==null?'leeg':eur(o[f]))+' → '+eur(q.nw?q.nw[f]:x[f])}).join(', ');
    return '<p class="ks-small"><span class="pill">Gecorrigeerd</span> '+esc(ch)+' · <span translate="no">'+esc(q.by)+'</span>'+(q.note?': <span translate="no">'+esc(q.note)+'</span>':'')+'</p>'}).join('');
}
function corrForm(x){
  var F=[['O','Omzet volgens de kassabon'],['A','Totaal betalingen volgens de kassabon']].concat(PIN).concat([['H','Boodschappen uit de kassa']]);
  return '<form class="ks-afform" id="ks-corrform" data-id="'+esc(x.id)+'" novalidate>'+F.map(function(f){return '<div class="ks-r"><label for="ks-c'+f[0]+'">'+esc(f[1])+'</label><span class="ks-eur"><span aria-hidden="true">€</span><input class="input" id="ks-c'+f[0]+'" inputmode="decimal" value="'+(x[f[0]]==null&&f[0]==='O'?'':(K.r2(x[f[0]])).toFixed(2).replace('.',','))+'"></span></div>'}).join('')
    +'<div class="field"><label for="ks-cn">Waarom</label><input class="input" id="ks-cn" maxlength="200" placeholder="Bijvoorbeeld: omzet bovenaan ingevuld in plaats van totaal betalingen"></div>'
    +'<p class="gate-msg" id="ks-cmsg" role="alert" style="min-height:0"></p><div class="lb-btns"><button type="submit" class="btn primary">Correctie opslaan</button><button type="button" class="btn ghost" data-corr="'+esc(x.id)+'">Annuleren</button></div></form>';
}
function saveCorr(f){
  var x=find(f.getAttribute('data-id')),m=$('#ks-cmsg');if(!x)return;
  var nw={},old={},bad=false;
  ['O','A','B','C','D','E','H'].forEach(function(k){var el=$('#ks-c'+k),v=parseEur(el.value);if(k==='O'&&x.O==null&&!el.value.trim())return;if(isNaN(v)){bad=true;return}v=K.r2(v);if(v!==K.r2(x[k])||(k==='O'&&x.O==null)){old[k]=x[k]==null?null:K.r2(x[k]);nw[k]=v}});
  if(bad){m.textContent='Dit bedrag klopt niet. Gebruik alleen cijfers en een komma, bijvoorbeeld 1234,50.';return}
  if(!Object.keys(nw).length){m.textContent='Er is niets veranderd.';return}
  var note=$('#ks-cn').value.trim();if(!note){m.textContent='Schrijf erbij waarom je corrigeert.';$('#ks-cn').focus();return}
  var patch={},c={};for(var k in nw)patch[k]=nw[k];
  c['c'+Date.now().toString(36)]={at:new Date().toISOString(),by:naam()||SES.label,note:note,old:old,nw:nw};patch.corr=c;patch.ok=null;
  patchT(x,patch).then(function(){S.corr=null;renderAll(true);toast('Correctie opgeslagen.')},function(){m.textContent=FOUT});
}
function detailHtml(x){
  var h='<div class="ks-det"><div class="ks-calcs"><div><h4>Zo is de fooi berekend</h4>'+rowsHtml(calcRows(x))+'</div>'
    +'<div><h4>Afdracht</h4>'+rowsHtml(afdrachtRows(x))+'</div></div>'
    +corrHtml(x)
    +(x.laat?'<h4>Per biljet en munt</h4>'+splitHtml(x):telTxt(x)?'<p class="ks-small"><b>Geteld:</b> '+esc(telTxt(x))+'</p>':'')
    +(x.tekort&&x.tekort.length?'<p class="ks-small"><span class="pill warn">Te weinig wisselgeld</span> '+esc(tekortTxt(x))+'</p>':'')
    +(x.note?'<p class="ks-small"><b>Opmerking:</b> <span translate="no">'+esc(x.note)+'</span></p>':'')
    +'<p class="ks-small">Geteld door <span translate="no">'+esc(x.by)+'</span> op '+esc(dayLabel(x.t.slice(0,10))+' '+tijd(x.t))
    +(x.kluis?' · in de kluis om '+esc(tijd(x.kluis.at)):' · <b>nog niet als in de kluis bevestigd</b>')+'</p>'
    +fotoBtns(x)
    +(x.ok?'<p class="ks-ok"><span aria-hidden="true">✓</span> Gecontroleerd door <span translate="no">'+esc(x.ok.by)+'</span>'+(x.ok.note?': <span translate="no">'+esc(x.ok.note)+'</span>':'')+'</p>':'')
    +(S.corr===x.id?corrForm(x):'<div class="lb-btns">'+(x.ok?'':'<button type="button" class="btn" data-okt="'+esc(x.id)+'">Gecontroleerd</button>')
    +'<button type="button" class="btn ghost" data-corr="'+esc(x.id)+'">Bedragen corrigeren</button>'
    +'<button type="button" class="btn ghost danger" data-del="'+esc(x.id)+'">'+(S.sure2==='del'+x.id?'Zeker? Dan kan er opnieuw worden geteld. Tik nog eens':'Telling verwijderen')+'</button></div>')+'</div>';
  return h;
}
function monthHtml(){
  var m=S.month||K.day(new Date()).slice(0,7),pd=K.perDag(S.docs,KEY),bd=K.day(new Date()),a=m.split('-');
  var first=Object.keys(pd).sort()[0]||bd,last=new Date(+a[0],+a[1],0,12).getDate(),rows='',tot={A:0,pin:0,kas:0,fooi:0,H:0,stempel:0,blauw:0,n:0};
  for(var d=last;d>=1;d--){
    var dag=m+'-'+(d<10?'0':'')+d;if(dag>bd)continue;
    var x=pd[dag];
    if(!x&&dag<first)continue;
    if(!x){rows+='<div class="ks-day miss"><span class="ks-d">'+esc(dayLabel(dag))+'</span><span class="ks-v">'+(dag<bd?'<span class="pill bad">Niet geteld</span>':'<span class="pill">Nog niet geteld</span>')+'</span>'
      +(dag<bd?'<button type="button" class="btn ghost ks-sm" data-dicht="'+dag+'">'+(S.sure2==='dicht'+dag?'Zeker? Tik nog eens':'Was dicht')+'</button>':'')+'</div>';continue}
    if(x.dicht){rows+='<div class="ks-day"><span class="ks-d">'+esc(dayLabel(dag))+'</span><span class="ks-v muted">Dicht</span><button type="button" class="btn ghost ks-sm" data-del="'+esc(x.id)+'">'+(S.sure2==='del'+x.id?'Zeker?':'Toch open')+'</button></div>';continue}
    var c=K.calc(x);tot.n++;tot.A+=x.A||0;tot.afd=(tot.afd||0)+c.env;tot.pin+=c.pin;tot.kas+=c.env;tot.fooi+=c.fooi;tot.H+=x.H||0;tot.stempel+=x.stempel||0;tot.blauw+=x.blauw||0;
    rows+='<div class="ks-dayw'+(S.open[x.id]?' open':'')+'"><button type="button" class="ks-day" data-open="'+esc(x.id)+'" aria-expanded="'+!!S.open[x.id]+'"><span class="ks-d">'+esc(dayLabel(dag))+'</span>'
      +'<span class="ks-v"><span>Kassabon '+eur(x.A)+'</span><span>Afdracht '+eur(c.env)+'</span>'+fooiHtml(c)+(x.kluis?'':'<span class="pill warn">Kluis?</span>')+(x.ok?'<span class="pill">✓</span>':'')+'</span>'
      +'<span class="menu-go" aria-hidden="true">›</span></button>'+(S.open[x.id]?detailHtml(x):'')+'</div>';
  }
  var mm=+a[1]-1;
  return '<div class="card ks-month"><div class="ks-rhd"><button type="button" class="btn ghost ks-sm" data-m="-1" aria-label="Vorige maand">‹</button><h3>'+MAAND[mm]+' '+a[0]+'</h3>'
    +'<button type="button" class="btn ghost ks-sm" data-m="1" aria-label="Volgende maand"'+(m>=bd.slice(0,7)?' hidden':'')+'>›</button></div>'
    +'<div class="ks-tots"><span><b>'+eur(tot.A)+'</b> betalingen kassabon</span><span><b>'+eur(tot.pin)+'</b> pin</span><span><b>'+eur(tot.kas)+'</b> afdracht</span><span><b>'+eur(tot.fooi)+'</b> fooi</span><span><b>'+eur(tot.H)+'</b> boodschappen</span><span><b>'+tot.stempel+'</b> stempelkaarten</span><span><b>'+tot.blauw+'</b> blauwe munten</span></div>'
    +(rows||'<p class="muted">Nog niets in deze maand.</p>')+'</div>';
}
function kluisHtml(){
  var s=K.saldo(S.docs,KEY),af=K.afs(S.docs,KEY),last=af[0],open=K.items(S.docs,KEY).filter(function(x){return !x.dicht&&!x.kluis}).length;
  var h='<div class="card ks-kluis"><div class="ks-rhd"><h3>Kluis</h3><button type="button" class="btn small" id="ks-afnew">'+(S.afForm?'Sluiten':'Bankstorting noteren')+'</button></div>'
    +'<div class="ks-env"><span>Hoort volgens de enveloppen in de kluis te liggen</span><b>'+eur(s)+'</b></div>'
    +(last?'<p class="ks-small">Laatste bankstorting: '+eur(last.bedrag)+' op '+esc(dayLabel(last.dag))+' door <span translate="no">'+esc(last.by)+'</span>'+(last.note?' · <span translate="no">'+esc(last.note)+'</span>':'')+'</p>':'<p class="ks-small">Nog geen bankstorting genoteerd: het bedrag telt alle enveloppen sinds de start.</p>')
    +(open?'<p class="ks-small"><span class="pill warn">'+open+'</span> envelop'+(open===1?'':'pen')+' nog niet als in de kluis bevestigd.</p>':'')
    +(function(){var w=K.state(S.docs,KEY).wissel;return w?'<p class="note warn">'+esc('Te weinig wisselgeld in de kassa (telling '+dayLabel(w.dag)+'): '+tekortTxt(w)+'. Vul het aan met wisselgeld uit de kluis of de bank.')+'</p>':''})();
  if(S.afForm)h+='<form class="ks-afform" id="ks-afform" novalidate><div class="ks-r"><label for="ks-afb">Naar de bank of uit de kluis gehaald</label><span class="ks-eur"><span aria-hidden="true">€</span><input class="input" id="ks-afb" type="text" inputmode="decimal" value="'+(s>0?s.toFixed(2).replace('.',','):'')+'"></span></div>'
    +'<div class="ks-r"><label for="ks-afd">Datum</label><input class="input" type="date" id="ks-afd" value="'+today()+'" max="'+today()+'"></div>'
    +'<div class="field"><label for="ks-afn">Opmerking <small>optioneel</small></label><input class="input" id="ks-afn" maxlength="200" placeholder="Bijvoorbeeld: gestort bij de bank, bonnummer …"></div>'
    +'<p class="gate-msg" id="ks-afmsg" role="alert" style="min-height:0"></p><button type="submit" class="btn primary">Opslaan</button></form>';
  return h+'</div>';
}
/* blauwe munten van het theater: wat er nog moet worden afgerekend, en de afrekeningen */
function theaterHtml(){
  var b=K.blauw(S.docs,KEY),l=b.last;
  var h='<div class="card ks-kluis"><div class="ks-rhd"><h3>Blauwe munten (theater)</h3><button type="button" class="btn small" id="ks-thnew">'+(S.thForm?'Sluiten':'Afrekening noteren')+'</button></div>'
    +'<div class="ks-env"><span>'+esc(b.open+' munt'+(b.open===1?'':'en')+' nog af te rekenen met het theater')+'</span><b>'+eur(b.bedrag)+'</b></div>'
    +'<p class="ks-small">'+esc(l?'Laatste afrekening: '+l.aantal+' munten op '+dayLabel(l.dag)+(l.note?' · '+l.note:''):'Nog geen afrekening genoteerd: dit zijn alle munten sinds de start.')+'</p>';
  if(S.thForm)h+='<form class="ks-afform" id="ks-thform" novalidate><div class="ks-r"><label for="ks-tha">Afgerekende munten</label><input class="input ks-n" style="width:110px" id="ks-tha" inputmode="numeric" value="'+(b.open>0?b.open:'')+'"></div>'
    +'<div class="ks-r"><label for="ks-thd">Datum</label><input class="input" type="date" id="ks-thd" value="'+today()+'" max="'+today()+'"></div>'
    +'<div class="field"><label for="ks-thn">Opmerking <small>optioneel</small></label><input class="input" id="ks-thn" maxlength="200" placeholder="Bijvoorbeeld: factuurnummer"></div>'
    +'<p class="gate-msg" id="ks-thmsg" role="alert" style="min-height:0"></p><button type="submit" class="btn primary">Opslaan</button></form>';
  return h+'</div>';
}
function saveTh(){
  var a=parseInt(($('#ks-tha').value||'').replace(/\D/g,''),10),d=$('#ks-thd').value,m=$('#ks-thmsg');
  if(!a){m.textContent='Vul het aantal munten in.';return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)){m.textContent='Kies de datum.';return}
  var th={};th['t'+Date.now().toString(36)]={t:new Date().toISOString(),dag:d,aantal:a,by:naam()||SES.label,note:$('#ks-thn').value.trim()};
  put('kassa/'+KEY+'_'+d.slice(0,7),{page:KEY,th:th}).then(function(){S.thForm=false;renderAll(true);toast('Afrekening genoteerd.')},function(){m.textContent=FOUT});
}
function saveAf(){
  var b=parseEur($('#ks-afb').value),d=$('#ks-afd').value,m=$('#ks-afmsg');
  if(isNaN(b)||b<=0){m.textContent='Vul het bedrag in.';return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)){m.textContent='Kies de datum.';return}
  var id='a'+Date.now().toString(36),af={};af[id]={t:new Date().toISOString(),dag:d,bedrag:K.r2(b),by:naam()||SES.label,note:$('#ks-afn').value.trim()};
  put('kassa/'+KEY+'_'+d.slice(0,7),{page:KEY,af:af}).then(function(){S.afForm=false;renderAll(true);toast('Bankstorting genoteerd.')},function(){m.textContent=FOUT});
}

/* ---------- pagina ---------- */
function syncForm(){var box=$('#ks-formbox'),b=$('#ks-new');box.hidden=!S.form;if(b){b.textContent=S.form?'Sluiten':'Kassa tellen';b.setAttribute('aria-expanded',String(S.form))}}
function renderAll(force){
  var top=$('#ks-top'),side=$('#ks-side');if(!top)return;
  var ae=document.activeElement;
  if(!force&&ae&&side.contains(ae)&&/INPUT|TEXTAREA/.test(ae.tagName)){S.pend=true;return}
  S.pend=false;
  if(!S.ready){top.innerHTML='<p class="muted">Laden…</p>';return}
  var pd=K.perDag(S.docs,KEY),bd=K.day(new Date()),items=K.items(S.docs,KEY),j=S.just&&items.filter(function(x){return x.id===S.just})[0];
  var h='';
  if(j)h+=resultHtml(j,true);
  else if(!MGMT&&pd[bd])h+=resultHtml(pd[bd],false);
  /* het team: het formulier staat open zolang de kassadag van nu nog niet is geteld */
  if(!MGMT&&!S.manual)S.form=!pd[bd]&&!j;
  /* gisteren niet geteld: alleen als er daarvoor al eens is geteld (anders klopt het bij de start niet) */
  var gis=K.add(bd,-1),ds=Object.keys(pd).sort();
  if(!MGMT&&!pd[gis]&&ds.length&&ds[0]<gis&&S.form)h+='<p class="note warn">De kassa van '+esc(dayLabel(gis))+' is nog niet geteld. Kies die dag hieronder bij Kassadag.</p>';
  top.innerHTML=h;syncForm();
  if(MGMT){side.innerHTML=kluisHtml()+theaterHtml()+monthHtml();return}
  /* het team: de laatste zeven dagen, met wat er in de envelop zit en of hij in de kluis ligt */
  var rs='';
  for(var i=0;i<7;i++){var dag=K.add(bd,-i),x=pd[dag];
    if(!x&&i&&(!ds.length||dag<ds[0]))break;   /* niet terug tot voor de eerste telling */
    if(!x){rs+='<div class="ks-day miss"><span class="ks-d">'+esc(dayLabel(dag))+'</span><span class="ks-v">'+(i?'<span class="pill bad">Niet geteld</span>':'<span class="pill">Nog niet geteld</span>')+'</span></div>';continue}
    if(x.dicht){rs+='<div class="ks-day"><span class="ks-d">'+esc(dayLabel(dag))+'</span><span class="ks-v muted">Dicht</span></div>';continue}
    var c=K.calc(x);
    rs+='<div class="ks-day"><span class="ks-d">'+esc(dayLabel(dag))+'</span><span class="ks-v"><span>Envelop '+eur(c.env)+'</span>'+fooiHtml(c)
      +(x.kluis?'<span class="pill good">In de kluis</span>':'<button type="button" class="btn small" data-kluis="'+esc(x.id)+'">In de kluis</button>')+'</span></div>';
  }
  side.innerHTML='<div class="card ks-month"><h3>Laatste 7 dagen</h3>'+rs+'</div>';
}
function build(){
  view.innerHTML='<section class="stack ks"><div class="lb-head"><div><h2>Kassa tellen</h2><span class="muted">Omzet, pin en contant van de dag. Het geld gaat in een envelop in de kluis.</span></div>'
    +'<button type="button" class="btn'+(MGMT?'':' ghost')+'" id="ks-new" aria-controls="ks-formbox">Kassa tellen</button></div>'
    +'<div id="ks-top"></div><div class="card" id="ks-formbox" hidden>'+formHtml()+'</div><div id="ks-side"></div></section>';
  syncForm();renderAll(true);
}
function find(id){return K.items(S.docs,KEY).filter(function(x){return x.id===id})[0]}
view.addEventListener('click',function(ev){
  var el=ev.target.closest('button');if(!el)return;
  if(el.id==='ks-new'){S.form=!S.form;S.manual=true;S.just=null;syncForm();renderAll(true);if(S.form)$('#ks-A').focus();return}
  if(el.id==='ks-dicht'){saveNew(true);return}
  if(el.id==='ks-afnew'){S.afForm=!S.afForm;renderAll(true);return}
  if(el.id==='ks-thnew'){S.thForm=!S.thForm;renderAll(true);return}
  if(el.hasAttribute('data-tel')){var v=+el.getAttribute('data-tel'),n=Math.max(0,(S.tel[v]||0)+ +el.getAttribute('data-d'));S.tel[v]=n;
    var inp=view.querySelector('[data-teln="'+v+'"]');if(inp)inp.value=n||'';telSync();S.sure=false;resetSave();return}
  if(el.hasAttribute('data-blauw')){S.blauw=Math.max(0,(S.blauw||0)+ +el.getAttribute('data-blauw'));$('#ks-blauw').value=S.blauw||'';return}
  if(el.hasAttribute('data-stempel')){S.stempel=Math.max(0,(S.stempel||0)+ +el.getAttribute('data-stempel'));$('#ks-stempel').value=S.stempel||'';return}
  if(el.hasAttribute('data-picdel')){S.pics[el.getAttribute('data-picdel')].splice(+el.getAttribute('data-i'),1);slotSync(el.getAttribute('data-picdel'));return}
  if(el.hasAttribute('data-big')){bigFoto(el.getAttribute('data-big'));return}
  if(el.hasAttribute('data-m')){var a=(S.month||K.day(new Date()).slice(0,7)).split('-'),d=new Date(+a[0],+a[1]-1+ +el.getAttribute('data-m'),1,12);S.month=K.ymd(d).slice(0,7);renderAll(true);return}
  if(el.hasAttribute('data-open')){var id=el.getAttribute('data-open');S.open[id]=!S.open[id];renderAll(true);return}
  if(el.hasAttribute('data-dicht')){var dg=el.getAttribute('data-dicht');
    if(S.sure2!=='dicht'+dg){S.sure2='dicht'+dg;renderAll(true);return}
    S.sure2=null;var t={},id2=newId();t[id2]={dag:dg,t:new Date().toISOString(),by:naam()||SES.label,dicht:true};
    put('kassa/'+KEY+'_'+dg.slice(0,7),{page:KEY,t:t}).then(function(){renderAll(true)},function(){toast(FOUT)});return}
  var x;
  if(el.hasAttribute('data-kluis')&&(x=find(el.getAttribute('data-kluis')))){
    var by=naam();if(!by){toast('Vul eerst je naam in bij de telling.');return}
    patchT(x,{kluis:{at:new Date().toISOString(),by:by}}).then(function(){toast('Genoteerd: envelop ligt in de kluis.');renderAll(true)},function(){toast(FOUT)});return}
  if(el.hasAttribute('data-foto')&&(x=find(el.getAttribute('data-foto')))){S.show[x.id]=true;loadFotos(x);renderAll(true);return}
  if(el.hasAttribute('data-corr')){var ci=el.getAttribute('data-corr');S.corr=S.corr===ci?null:ci;renderAll(true);return}
  if(el.hasAttribute('data-okt')&&(x=find(el.getAttribute('data-okt')))){
    patchT(x,{ok:{at:new Date().toISOString(),by:naam()||SES.label}}).then(function(){renderAll(true)},function(){toast(FOUT)});return}
  if(el.hasAttribute('data-del')&&(x=find(el.getAttribute('data-del')))){
    if(S.sure2!=='del'+x.id){S.sure2='del'+x.id;renderAll(true);return}
    S.sure2=null;patchT(x,{gone:new Date().toISOString(),goneBy:naam()||SES.label}).then(function(){toast('Verwijderd.');renderAll(true)},function(){toast(FOUT)});
  }
});
function resetSave(){if(S.sure===false){var b=$('#ks-save');if(b&&!b.disabled)b.textContent='Telling opslaan'}}
view.addEventListener('submit',function(ev){ev.preventDefault();if(ev.target.id==='ks-form')saveNew(false);else if(ev.target.id==='ks-afform')saveAf();else if(ev.target.id==='ks-thform')saveTh();else if(ev.target.id==='ks-corrform')saveCorr(ev.target)});
view.addEventListener('input',function(ev){
  var t=ev.target;
  if(t.hasAttribute('data-teln')){var v=+t.getAttribute('data-teln'),n=parseInt(t.value.replace(/\D/g,''),10)||0;if(String(n||'')!==t.value)t.value=n||'';S.tel[v]=n;telSync()}
  if(t.id==='ks-blauw'){S.blauw=parseInt(t.value.replace(/\D/g,''),10)||0;t.value=S.blauw||''}
  if(t.id==='ks-stempel'){S.stempel=parseInt(t.value.replace(/\D/g,''),10)||0;t.value=S.stempel||''}
  if(t.closest('#ks-form')){S.sure=false;resetSave();var d=$('#ks-dicht');if(d)d.textContent='Kassa was die dag dicht'}
});
view.addEventListener('change',function(ev){if(ev.target.classList.contains('ks-file'))addPics(ev.target)});
view.addEventListener('focusout',function(){setTimeout(function(){if(S.pend)renderAll(false)},0)});

build();
if(window.claude&&window.claude.use)window.claude.use('db').then(function(db){
  if(!db)return;
  S.db=db;
  db.collection('kassa').limit(1000).onSnapshot(function(qs){
    var o={};qs.docs.forEach(function(d){if(d.id.indexOf(KEY+'_')===0)o[d.id]=d.data()});
    S.docs=o;S.ready=true;renderAll(false);
  });
  setInterval(function(){if(!document.hidden)renderAll(false)},60000);
});
})();
