/* Taal van de site: Nederlands (standaard) of Engels. De medewerker kiest rechtsboven NL of EN; de keuze
   wordt op dit apparaat onthouden (localStorage dv.lang).
   Werking: de pagina's blijven in het Nederlands geschreven. Staat de taal op Engels, dan vertaalt dit bestand
   de teksten op het scherm met het woordenboek in i18n-en.js, ook alles wat later verschijnt (pop-ups, meldingen).
   Wat er niet in het woordenboek staat (productnamen, namen van gasten, ingevulde teksten) blijft zoals het is.
   Een stuk pagina dat nooit vertaald mag worden krijgt translate="no".
   Woordenboek (window.DV_EN): {exact:{'<nl>':'<en>'}, patterns:[['<regex>','<flags>','<en met $1 of $T1>']]}
     Opzoeken per tekststukje (de tekst tussen twee tags, spaties samengevoegd):
     1. exact;  2. met elk getal vervangen door {n} (in het Engels: {n} op volgorde, of {1},{2} voor het 1e/2e getal);
     3. patterns ($1 = deel letterlijk, $T1 = deel zelf ook vertaald);  4. delen rond ' · ' los;
     daarna altijd: dagen en maanden (ma 30 nov -> Mon 30 Nov, november -> November).
   Dit bestand staat in de <head> van elke pagina, vóór de andere scripts. */
(function(){
'use strict';
var G=typeof window!=='undefined'?window:globalThis;

/* ---------- vertalen van één tekst ---------- */
var DAY={ma:'Mon',di:'Tue',wo:'Wed',do:'Thu',vr:'Fri',za:'Sat',zo:'Sun'};
var DAYF={maandag:'Monday',dinsdag:'Tuesday',woensdag:'Wednesday',donderdag:'Thursday',vrijdag:'Friday',zaterdag:'Saturday',zondag:'Sunday'};
var MON={jan:'Jan',feb:'Feb',mrt:'Mar',apr:'Apr',mei:'May',jun:'Jun',jul:'Jul',aug:'Aug',sep:'Sep',okt:'Oct',nov:'Nov',dec:'Dec'};
var MONF={januari:'January',februari:'February',maart:'March',april:'April',mei:'May',juni:'June',juli:'July',augustus:'August',september:'September',oktober:'October',november:'November',december:'December'};
var MA='jan|feb|mrt|apr|mei|jun|jul|aug|sep|okt|nov|dec',MF=Object.keys(MONF).join('|'),DF=Object.keys(DAYF).join('|');
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function dates(s){
  return s
    .replace(new RegExp('\\b(ma|di|wo|do|vr|za|zo)( \\d{1,2} )('+MA+')\\b','g'),function(m,d,n,mo){return DAY[d]+n+MON[mo]})
    .replace(new RegExp('\\b(\\d{1,2} )('+MA+')\\b','g'),function(m,n,mo){return n+MON[mo]})
    .replace(new RegExp('\\b('+MF+')\\b','g'),function(m){return MONF[m]})
    .replace(new RegExp('\\b('+MF.split('|').map(cap).join('|')+')( \\d{4})\\b','g'),function(m,mo,y){return MONF[mo.toLowerCase()]+y})
    .replace(new RegExp('\\b('+DF+')\\b','gi'),function(m){var e=DAYF[m.toLowerCase()];return e});
}
function norm(s){return String(s==null?'':s).replace(/\s+/g,' ').trim()}
function has(o,k){return Object.prototype.hasOwnProperty.call(o,k)}
function make(D){
  D=D||{};
  var ex=D.exact||{},cache=new Map(),pats=[];
  (D.patterns||[]).forEach(function(p){try{pats.push([new RegExp(p[0],(p[1]||'').replace('g','')),p[2]])}catch(e){if(G.console)console.warn('i18n: fout patroon',p[0])}});
  function fill(tpl,nums){var i=0;return tpl.replace(/\{(n|\d)\}/g,function(m,k){var v=k==='n'?nums[i++]:nums[+k-1];return v==null?'':v})}
  function core(s){
    if(has(ex,s))return ex[s];
    var nums=s.match(/\d+/g);
    if(nums){var t=s.replace(/\d+/g,'{n}');if(has(ex,t))return fill(ex[t],nums)}
    for(var i=0;i<pats.length;i++){
      var re=pats[i][0],rep=pats[i][1],m=re.exec(s);
      if(!m)continue;
      return s.slice(0,m.index)+rep.replace(/\$(T?)(\d)/g,function(x,T,k){var v=m[+k];if(v==null)return '';if(!T)return v;var r=tr(v);return r==null?v:r})+s.slice(m.index+m[0].length);
    }
    if(s.indexOf(' · ')>0){
      var ch=false,parts=s.split(' · ').map(function(p){var r=tr(p);if(r!=null){ch=true;return r}return p});
      if(ch)return parts.join(' · ');
    }
    return null;
  }
  function tr(s){
    s=norm(s);if(!s||!/[A-Za-zÀ-ÿ]/.test(s))return null;
    if(cache.has(s))return cache.get(s);
    var r=core(s),base=r==null?s:r,d=dates(base);
    if(d!==base)r=d;
    if(r===s)r=null;
    cache.set(s,r);return r;
  }
  return tr;
}
G.DV_I18N_MAKE=make;
if(typeof document==='undefined')return;   /* zo kan het woordenboek ook buiten de browser getest worden */

/* ---------- taalkeuze ---------- */
var LANG='nl';
try{LANG=localStorage.getItem('dv.lang')==='en'?'en':'nl'}catch(e){}
var SRC=(document.currentScript&&document.currentScript.src)||'';
document.documentElement.lang=LANG;
G.DV_LANG=LANG;
/* het woordenboek alleen laden als het nodig is, en meteen (vóór de rest van de pagina) */
if(LANG==='en'&&!G.DV_EN)document.write('<script src="'+SRC.replace(/i18n\.js(\?.*)?$/,'i18n-en.js')+'"><\/script>');

var css=document.createElement('style');
css.textContent='.lang-sw{display:inline-flex;gap:2px;padding:2px;border-radius:7px;background:var(--surface-2,#EAE5DD);flex:none}'
  +'.lang-sw button{border:0;background:transparent;color:var(--muted,#675C53);font:inherit;font-size:12.5px;font-weight:700;padding:5px 8px;border-radius:5px;min-height:32px;min-width:36px;cursor:pointer}'
  +'.lang-sw button[aria-pressed="true"]{background:var(--surface,#fff);color:var(--ink,#1F1A16);box-shadow:0 0 0 1px var(--control,#8A7C70)}'
  +'.lang-sw button:focus-visible{outline:3px solid var(--ink,#1F1A16);outline-offset:1px}'
  +'.top-right{display:flex;align-items:center;gap:8px;margin-left:auto;min-width:0;max-width:100%}'
  +'.gate-card{position:relative}.gate-card>.lang-sw{position:absolute;top:12px;right:12px}';
document.head.appendChild(css);

function switcher(){
  var s=document.createElement('span');s.className='lang-sw';s.setAttribute('role','group');s.setAttribute('aria-label','Taal / Language');s.setAttribute('translate','no');
  s.innerHTML='<button type="button" data-sitelang="nl" aria-pressed="'+(LANG==='nl')+'" title="Nederlands">NL</button><button type="button" data-sitelang="en" aria-pressed="'+(LANG==='en')+'" title="English">EN</button>';
  return s;
}
document.addEventListener('click',function(ev){
  var b=ev.target.closest&&ev.target.closest('[data-sitelang]');if(!b)return;
  var l=b.getAttribute('data-sitelang');if(l===LANG)return;
  try{localStorage.setItem('dv.lang',l)}catch(e){}
  location.reload();
});
/* rechtsboven in de kop; op het inlogscherm rechtsboven in het venster */
function placeTop(){
  var top=document.querySelector('.top .top-in');
  if(!top||top.querySelector('.lang-sw'))return;
  var last=top.lastElementChild,brand=top.querySelector('.brand');
  var box=document.createElement('div');box.className='top-right';
  if(last&&last!==brand){top.insertBefore(box,last);box.appendChild(last)}else top.appendChild(box);
  box.appendChild(switcher());
}
function placeGate(root){
  [].forEach.call((root.querySelectorAll?root:document).querySelectorAll('.gate-card'),function(c){if(!c.querySelector(':scope>.lang-sw'))c.insertBefore(switcher(),c.firstChild)});
  if(root.classList&&root.classList.contains('gate-card')&&!root.querySelector(':scope>.lang-sw'))root.insertBefore(switcher(),root.firstChild);
}

/* ---------- de pagina vertalen ---------- */
if(LANG!=='en'){
  var obsNl=new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1){placeGate(n);if(n.matches&&(n.matches('.top')||n.querySelector('.top .top-in')))placeTop()}})})});
  obsNl.observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',function(){placeTop();placeGate(document)});
  return;
}
var tr=null;
function T(){if(!tr&&G.DV_EN)tr=make(G.DV_EN);return tr}
G.DV_T=function(s){var f=T(),r=f&&f(s);return r==null?s:r};
var SKIP={SCRIPT:1,STYLE:1,TEXTAREA:1,NOSCRIPT:1,svg:0};
var ATTRS=['placeholder','title','aria-label','alt','label'];
function blocked(el){
  for(;el&&el.nodeType===1;el=el.parentElement){
    if(SKIP[el.tagName])return true;
    if(el.getAttribute('translate')==='no'||el.isContentEditable)return true;
  }
  return false;
}
function doText(n){
  var f=T();if(!f)return;
  var v=n.data;if(!v||!/[A-Za-zÀ-ÿ]/.test(v))return;
  if(blocked(n.parentElement))return;
  var r=f(v);if(r==null)return;
  /* een <option> zonder value gebruikt zijn tekst als waarde: die moet Nederlands blijven, anders werkt de keuze niet meer */
  var p=n.parentElement;if(p&&p.tagName==='OPTION'&&!p.hasAttribute('value'))p.setAttribute('value',p.text);
  var m=/^(\s*)[\s\S]*?(\s*)$/.exec(v);
  var out=m[1]+r+m[2];if(out!==v)n.data=out;
}
function doAttr(el,a){
  var f=T();if(!f)return;
  var v=el.getAttribute(a);if(!v||blocked(el))return;
  var r=f(v);if(r!=null&&r!==v)el.setAttribute(a,r);
}
function doTree(root){
  if(root.nodeType===3){doText(root);return}
  if(root.nodeType!==1&&root.nodeType!==9)return;
  if(root.nodeType===1){if(blocked(root))return;ATTRS.forEach(function(a){if(root.hasAttribute(a))doAttr(root,a)})}
  var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null),n;
  while((n=w.nextNode()))doText(n);
  if(root.querySelectorAll)[].forEach.call(root.querySelectorAll('[placeholder],[title],[aria-label],[alt],optgroup[label]'),function(el){ATTRS.forEach(function(a){if(el.hasAttribute(a))doAttr(el,a)})});
}
var obs=new MutationObserver(function(ms){
  ms.forEach(function(m){
    if(m.type==='characterData')doText(m.target);
    else if(m.type==='attributes')doAttr(m.target,m.attributeName);
    else m.addedNodes.forEach(function(n){
      if(n.nodeType===1){placeGate(n);if(n.matches&&(n.matches('.top')||n.querySelector('.top .top-in')))placeTop()}
      doTree(n);
    });
  });
});
obs.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRS});
document.addEventListener('DOMContentLoaded',function(){placeTop();placeGate(document);doTree(document.documentElement)});
/* meldingen en vragen van de browser zelf */
['alert','confirm','prompt'].forEach(function(k){
  var o=G[k];if(typeof o!=='function')return;
  G[k]=function(msg){var a=[].slice.call(arguments);if(typeof msg==='string'){var f=T(),r=f&&f(msg);if(r!=null)a[0]=r}return o.apply(G,a)};
});
})();
