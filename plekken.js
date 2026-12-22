/* De plekken (afdeling per locatie) en wat er per plek is. Gebruikt door het menu en de checklijsten.
   Een plek toevoegen: hier een regel erbij. temp:true = er is ook een temperatuurpagina (map <key>/);
   haccp:true = er zijn HACCP-registraties (leveringen, kerntemperaturen, terugkoelen, frituur);
   derving:true = dervingslogboek per week (derving.js);
   park:true = hier worden de parkeerplekken beheerd;
   log:true = deze plek heeft een logboek (logboek.js); logVan:'<plek>' = schrijft mee in het logboek van die plek
     (moet ook in de database staan: voorraad_logvan in supabase/technische-dienst.sql);
   logFilter:'<afdeling>' = ziet in dat logboek alleen de notities voor die afdeling (afdeling of "Gericht aan");
     de database filtert zelf (voorraad_logfilter). Zo'n plek heeft geen voorraad;
   logAfd:[…] = de standaard afdelingen van dit logboek (anders DV_LOGBOEK.afd0; Admin kan ze aanpassen);
   checks:false = (nog) geen checklijsten;
   kamers:true = kamercontrole en kamerborg (kamers.js);
   verkoop:true = verkoop uit de kassa naast de voorraad (verkoop.js); turf:true = turven, bijvoorbeeld bij een event (turf.js);
   voorraad:true = deze plek telt een eigen voorraad (voorraad/?p=<key>);
   stage:true = de stagiairs: het stageprogramma (stage/, stage.js). Begeleiders en management komen er via het menu. */
window.DV_PLEKKEN=[
  {key:'floats-keuken',loc:'FLOATS',area:'Keuken',temp:true,haccp:true,derving:true,voorraad:true,logVan:'floats-receptie'},
  {key:'floats-bar',loc:'FLOATS',area:'Bar',temp:true,verkoop:true,voorraad:true,logVan:'floats-receptie'},
  {key:'floats-receptie',loc:'FLOATS',area:'Receptie',park:true,log:true,kamers:true,gevonden:true,diensten:[['Ochtenddienst','06:30'],['Avonddienst','14:30'],['Nachtdienst','22:30']]},
  {key:'floats-housekeeping',loc:'FLOATS',area:'Housekeeping',logVan:'floats-receptie'},
  {key:'floats-stage',loc:'FLOATS',area:'Stage',logVan:'floats-receptie',stage:true},
  {key:'floats-technisch',loc:'FLOATS',area:'Technische dienst',logVan:'floats-receptie',logFilter:'Technische dienst',checks:false},
  {key:'altstadt-keuken',loc:'ALTSTADT',area:'Keuken',temp:true,haccp:true,derving:true,voorraad:true,logVan:'altstadt-bar'},
  {key:'altstadt-bar',loc:'ALTSTADT',area:'Bar',temp:true,voorraad:true,log:true,kassa:true,turf:true,logAfd:['Keuken','Bar','Technische dienst','Algemeen']}
];
/* Indeling bij het inloggen: locatie › onderdeel › afdeling. Onder elk onderdeel staat ook management:
   die ziet alles van de afdelingen eronder (en bij restaurant en ALTSTADT de inkoop en het overzicht van de locatie).
   ADMIN (de plek 'management') ziet alles en beheert de medewerkers en hun codes. Rechten: supabase/medewerkers.sql. */
window.DV_BEHEER={
  'mgmt-floats-hotel':{loc:'FLOATS',groep:'Hotel',plekken:['floats-receptie','floats-housekeeping','floats-stage','floats-technisch'],inkoop:false},
  'mgmt-floats-restaurant':{loc:'FLOATS',groep:'Restaurant',plekken:['floats-keuken','floats-bar'],inkoop:true},
  'mgmt-altstadt':{loc:'ALTSTADT',groep:'',plekken:['altstadt-keuken','altstadt-bar'],inkoop:true}
};
window.DV_INDELING=[
  {loc:'FLOATS',groepen:[{label:'Hotel',items:['floats-receptie','floats-housekeeping','floats-stage','floats-technisch','mgmt-floats-hotel']},
                         {label:'Restaurant',items:['floats-keuken','floats-bar','mgmt-floats-restaurant']}]},
  {loc:'ALTSTADT',groepen:[{label:'',items:['altstadt-keuken','altstadt-bar','mgmt-altstadt']}]}
];

/* Afdelingen en productcategorieën, gedeeld door de voorraad en de inkoop uit facturen.
   Een product zonder afdeling hoort bij de bar (zo is de drankvoorraad begonnen).
   tel = hoe vaak de afdeling telt: de bar elke week, de keuken eens per maand (Jan Willem, 2 december 2026). */
window.DV_DEPTS=[
  {key:'bar',label:'Bar',tel:'week'},{key:'keuken',label:'Keuken',tel:'maand'},{key:'housekeeping',label:'Housekeeping'},
  {key:'receptie',label:'Receptie'},{key:'algemeen',label:'Algemeen'}
];
window.DV_CATGROUPS=[
  {label:'Dranken',cats:['Tapbier','Flesbier','Alcoholvrij bier & kombucha','Fris & mixers','Water','Sappen & zuivel','Wijn wit','Wijn rosé','Wijn rood','Bubbels & dessertwijn','Gedistilleerd','Likeuren & aperitief','Koffie & thee','Siropen & bar']},
  {label:'Eten',cats:['Groente & fruit','Vlees & gevogelte','Vis & schaaldieren','Zuivel & eieren','Kaas','Brood & banket','Droogwaren & conserven','Oliën, sauzen & kruiden','Diepvries','Snacks & zoetwaren']},
  {label:'Non-food',cats:['Disposables & verpakking','Schoonmaak & hygiëne','Servies, glas & keukengerei','Kantoor & kassa','Gastenkamer & amenities','Onderhoud & techniek','Inventaris & apparatuur','Decoratie & bloemen','Overig']}
];
window.DV_CATS=[].concat.apply([],window.DV_CATGROUPS.map(function(g){return g.cats}));

/* Tijdvakken, gedeeld door de pop-ups en de overzichten. */
(function(){
function p2(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())}
function mins(t){var a=/^(\d{1,2}):(\d{2})/.exec(t||'');return a?+a[1]*60+ +a[2]:null}
/* Doorlopende taken (doorlopend.js): blokken van 30 minuten, de hele dag.
   check/<plek>.rem.items en checklog/<plek>_rt-<JJJJ-MM> {r:{<DD>:{<HHMM>:{v,at,by}}}} */
window.DV_DOORLOPEND={
  slot:function(d){var m=d.getMinutes()<30?0:30,hm=p2(d.getHours())+p2(m),day=ymd(d);return {day:day,hm:hm,key:day+'T'+hm,label:p2(d.getHours())+':'+p2(m)}},
  /* de punten die in dit blok gelden; een punt met from/to geldt alleen in dat deel van de dag */
  items:function(cfg,hm){
    var o=(cfg&&cfg.rem&&cfg.rem.items)||{},n=+hm.slice(0,2)*60+ +hm.slice(2);
    return Object.keys(o).map(function(id){var x=o[id]||{};return {id:id,text:x.text||'',info:x.info||'',from:x.from||'',to:x.to||'',ord:typeof x.ord==='number'?x.ord:999,gone:x.gone}})
      .filter(function(x){if(x.gone||!x.text)return false;var a=mins(x.from),b=mins(x.to);if(a===null||b===null)return true;return a<b?(n>=a&&n<b):(n>=a||n<b)})
      .sort(function(a,b){return a.ord-b.ord});
  },
  all:function(cfg){
    var o=(cfg&&cfg.rem&&cfg.rem.items)||{};
    return Object.keys(o).map(function(id){var x=o[id]||{};return {id:id,text:x.text||'',info:x.info||'',from:x.from||'',to:x.to||'',ord:typeof x.ord==='number'?x.ord:999,gone:x.gone}})
      .filter(function(x){return !x.gone&&x.text}).sort(function(a,b){return a.ord-b.ord});
  },
  docId:function(K,slot){return K+'_rt-'+slot.day.slice(0,7)},
  record:function(logs,K,slot){var d=logs[K+'_rt-'+slot.day.slice(0,7)],dd=d&&d.r&&d.r[slot.day.slice(8)];return (dd&&dd[slot.hm])||null},
  day:function(logs,K,day){var d=logs[K+'_rt-'+day.slice(0,7)];return (d&&d.r&&d.r[day.slice(8)])||{}}
};
/* Logboek (logboek.js): logboek/<plek>_<JJJJ-MM> {e:{<id>:{t,room,guest,text,action,dept,depts,solved,to,urgent,by,f,done,reopen,gone,
   foto,fcap:[bijschrift per foto],kc:<id van de kamercontrole>}}}
   Bij het noteren kiest de medewerker of het is opgelost (solved). Een notitie staat open zolang ze niet is opgelost
   (of weer is opengezet). */
/* Diensten en overdracht (Jan Willem, 9 december 2026). Een plek met diensten:[[naam,'UU:MM'],…] (op volgorde van de dag)
   krijgt op de startpagina bij het begin van elke dienst de vraag of de vorige dienst iets over te dragen heeft.
   Het antwoord staat in het maanddocument van het logboek bij het begin van de dienst:
     logboek/<plek>_<JJJJ-MM>.ho = {'<JJJJ-MM-DD>_<UUMM>':{t,by,dienst,e}}   e = id van de notitie (geen e = niets bijzonders)
   Een overdrachtsnotitie is een gewone notitie met ho:'<JJJJ-MM-DD>_<UUMM>'; ze staat niet open (geen actie). Na een uur
   zonder antwoord geldt de overdracht als te laat; beantwoorden kan tot de volgende dienst begint. */
/* Kassa tellen (ALTSTADT bar, december 2026); de pagina is kassa.js. Rekenregels zoals op het papieren formulier:
     F = geteld in de kassalade − wisselgeld + boodschappenbonnen     G = pin (Maestro + Visa + Mastercard + Amex) + F
     fooi = G − omzet volgens de kassabon (A)                            envelop = geteld − wisselgeld (de fooi blijft erin)
   Een negatieve fooi is een kassaverschil (te weinig). De kassadag loopt tot 06:00 's ochtends.
   Gegevens: kassa/<plek>_<JJJJ-MM> = {page, t:{<id>:{dag,t,by,A,B,C,D,E,kas,tel,H,stempel,note,foto,fp,kluis,ok,dicht,gone}},
                                        af:{<id>:{t,dag,bedrag,by,note,gone}}}   (af = afgestort uit de kluis) */
window.DV_KASSA={
  /* blauwe munten: consumptiemunten van het theater, € 5 per stuk van het theater; niet in de omzet, mee in de envelop.
     Afrekeningen met het theater: kassa/<plek>_<JJJJ-MM>.th[<id>] = {t,dag,aantal,by,note,gone} */
  BLAUW:5,
  blauw:function(docs,K){
    var self=this,tot=0,af=0,last=null;
    this.items(docs,K).forEach(function(x){if(!x.dicht)tot+=x.blauw||0});
    Object.keys(docs||{}).forEach(function(id){if(id.indexOf(K+'_')!==0)return;var a=(docs[id]||{}).th||{};
      Object.keys(a).forEach(function(k){var x=a[k];if(x&&!x.gone&&typeof x.aantal==='number'){af+=x.aantal;if(!last||x.t>last.t)last=x}})});
    return {tot:tot,af:af,open:tot-af,bedrag:(tot-af)*self.BLAUW,last:last};
  },
  WISSEL:150,BILJET:[200,100,50,20,10,5],MUNT:[2,1,0.5,0.2,0.1,0.05],
  /* de vaste indeling van het wisselgeld (€ 150), van Jan Willem 16 december 2026: 1×20, 7×10, 2×5 en € 50 aan munten */
  DOEL:{'200':0,'100':0,'50':0,'20':1,'10':7,'5':2,'2':10,'1':10,'0.5':20,'0.2':30,'0.1':30,'0.05':20},
  key:function(v){return String(v).replace('.','_')},
  /* Wat blijft er in de kassa en wat gaat in de envelop? Uit de getelde stuks (n: {waarde: aantal}) kiest dit precies € 150
     zo dicht mogelijk bij de vaste indeling: te weinig van een soort weegt zwaar, te veel licht, en grote biljetten
     blijven liever niet achter. Lukt € 150 precies niet, dan het bedrag dat er het dichtst bij ligt (liever iets meer).
     Geeft {laat:{waarde:aantal}, som, tekort:[[waarde,aantal,doel]]} — tekort = minder in de kassa dan de indeling. */
  plan:function(n){
    var self=this,V=this.BILJET.concat(this.MUNT),U=V.map(function(v){return Math.round(v*20)}),T=Math.round(this.WISSEL*20),tot=0;
    V.forEach(function(v,i){tot+=(n[v]||0)*U[i]});
    var A=Math.min(tot,T+4000),INF=1e9,cost=new Float64Array(A+1).fill(INF),pick=[];cost[0]=0;
    V.forEach(function(v,i){
      var u=U[i],cnt=n[v]||0,t=self.DOEL[String(v)]||0,nc=new Float64Array(A+1).fill(INF),pk=new Int16Array(A+1);
      for(var a=0;a<=A;a++){if(cost[a]>=INF)continue;
        for(var k=0;k<=cnt;k++){var b=a+k*u;if(b>A)break;
          var c=cost[a]+(k<t?4*(t-k):(k-t)*(v>=50?6:1));
          if(c<nc[b]){nc[b]=c;pk[b]=k}}}
      cost=nc;pick.push(pk);
    });
    var best=-1;
    for(var d=0;d<=A&&best<0;d++){if(T+d<=A&&cost[T+d]<INF)best=T+d;else if(T-d>=0&&cost[T-d]<INF)best=T-d}
    var laat={},tekort=[],b=Math.max(best,0);
    for(var i=V.length-1;i>=0;i--){var k=best<0?0:pick[i][b];b-=k*U[i];laat[V[i]]=k}
    V.forEach(function(v){var t=self.DOEL[String(v)]||0;if(laat[v]<t)tekort.push([v,laat[v],t])});
    return {laat:laat,som:best<0?0:best/20,tekort:tekort};
  },
  r2:function(x){return Math.round((+x||0)*100)/100},
  ymd:function(d){function p2(n){return (n<10?'0':'')+n}return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())},
  day:function(now){var d=new Date((now||new Date()).getTime());if(d.getHours()<6)d.setDate(d.getDate()-1);return this.ymd(d)},
  add:function(s,n){var a=s.split('-'),d=new Date(+a[0],+a[1]-1,+a[2]+n,12);return this.ymd(d)},
  items:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){
      if(id.indexOf(K+'_')!==0)return;var t=(docs[id]||{}).t||{};
      Object.keys(t).forEach(function(k){var x=t[k];if(!x||typeof x!=='object'||x.gone||!/^\d{4}-\d{2}-\d{2}$/.test(x.dag||''))return;var o={id:k,doc:id};for(var f in x)o[f]=x[f];out.push(o)});
    });
    return out.sort(function(a,b){return a.dag<b.dag?1:a.dag>b.dag?-1:(a.t<b.t?1:-1)});
  },
  /* per kassadag de laatste telling */
  perDag:function(docs,K){var m={};this.items(docs,K).forEach(function(x){if(!m[x.dag])m[x.dag]=x});return m},
  /* wisselgeld aan het begin van een kassadag: wat de laatste eerdere telling achterliet */
  begin:function(docs,K,dag){var it=this.items(docs,K);for(var i=0;i<it.length;i++){var x=it[i];if(x.dag<dag&&!x.dicht&&x.left!=null)return x.left}return this.WISSEL},
  calc:function(x){
    /* W0 = wisselgeld aan het begin van de dag (wat de vorige telling achterliet), L = wat er nu achterblijft; oudere tellingen: € 150 */
    /* Fooi (Jan Willem, 22 december 2026): totaal betalingen − omzet (de pinfooi, op de kassabon "Buiten omzet")
       + het extra contant dat na het tellen in de kassa zit. O = omzet incl. btw volgens de kassabon; oudere tellingen
       zonder O: alleen het extra contant is bekend. */
    var r=this.r2,W0=x.W0!=null?x.W0:this.WISSEL,L=x.left!=null?x.left:this.WISSEL,pin=r(r(x.B)+r(x.C)+r(x.D)+r(x.E)),F=r(r(x.kas)-W0+r(x.H)),G=r(pin+F),
        kb=r(r(x.A)-pin),extra=r(F-kb),hasO=x.O!=null,kf=hasO?r(r(x.A)-r(x.O)):null;
    return {pin:pin,F:F,G:G,kb:kb,extra:extra,kf:kf,fooi:hasO?r(G-r(x.O)):extra,env:r(r(x.kas)-L),W0:W0,L:L};
  },
  afs:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){if(id.indexOf(K+'_')!==0)return;var a=(docs[id]||{}).af||{};
      Object.keys(a).forEach(function(k){var x=a[k];if(x&&!x.gone&&typeof x.bedrag==='number'){var o={id:k,doc:id};for(var f in x)o[f]=x[f];out.push(o)}})});
    return out.sort(function(a,b){return a.t<b.t?1:-1});
  },
  /* wat er volgens de enveloppen in de kluis hoort te liggen: alle enveloppen min wat er is afgestort */
  saldo:function(docs,K){
    var self=this,m=this.perDag(docs,K),s=0;
    Object.keys(m).forEach(function(d){var x=m[d];if(!x.dicht)s+=self.calc(x).env});
    this.afs(docs,K).forEach(function(a){s-=a.bedrag});
    return this.r2(s);
  },
  state:function(docs,K,now){
    now=now||new Date();
    var self=this,m=this.perDag(docs,K),dag=this.day(now),gis=this.add(dag,-1),van=this.add(dag,-14),short=[],kluis=[];
    Object.keys(m).forEach(function(d){var x=m[d];if(x.dicht||d<van)return;
      if(!x.ok&&self.calc(x).extra<-0.5)short.push(x);
      if(!x.kluis&&(now-new Date(x.t))>6*3600000)kluis.push(x)});
    var ds=Object.keys(m).sort();
    var lastTel=null;for(var j=ds.length-1;j>=0;j--){if(!m[ds[j]].dicht){lastTel=m[ds[j]];break}}
    return {dag:dag,nu:m[dag]||null,gisDag:gis,gis:m[gis]||null,short:short,kluis:kluis,last:ds.length?m[ds[ds.length-1]]:null,first:ds[0]||null,
            wissel:lastTel&&lastTel.tekort&&lastTel.tekort.length?lastTel:null};
  }
};
window.DV_DIENST={
  nu:function(p,now){
    var ds=p&&p.diensten;if(!ds||!ds.length)return null;
    now=now||new Date();
    function p2(n){return (n<10?'0':'')+n}
    for(var back=0;back<2;back++)for(var i=ds.length-1;i>=0;i--){
      var a=String(ds[i][1]).split(':'),d=new Date(now.getFullYear(),now.getMonth(),now.getDate()-back,+a[0],+a[1]);
      if(d>now)continue;
      var day=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
      return {naam:ds[i][0],van:ds[(i+ds.length-1)%ds.length][0],begin:ds[i][1],at:d,day:day,doc:day.slice(0,7),key:day+'_'+ds[i][1].replace(':',''),late:now-d>3600000};
    }
    return null;
  },
  gedaan:function(docs,K,o){var d=docs&&docs[K+'_'+o.doc];return (d&&d.ho&&d.ho[o.key])||null}
};
window.DV_LOGBOEK={
  /* standaard afdelingen bij een notitie; Admin kan ze per logboek aanpassen (logboek/<plek>.afd) */
  afd0:['Receptie','Housekeeping','Kamers','Ontbijt','Restaurant','Technische dienst','Algemeen'],
  entries:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){
      if(id.indexOf(K+'_')!==0)return;
      var e=(docs[id]||{}).e||{};
      Object.keys(e).forEach(function(k){
        var x=e[k];if(!x||x.gone||!x.t)return;
        var done=x.done&&x.done.at&&!(x.reopen&&x.reopen.at>x.done.at)?x.done:null;
        out.push({id:k,doc:id,t:x.t,foto:x.foto>0?Math.min(+x.foto,12):0,fcap:Array.isArray(x.fcap)?x.fcap:[],kc:x.kc||'',room:x.room||'',guest:x.guest||'',text:x.text||'',action:x.action||'',dept:x.dept||'',depts:Array.isArray(x.depts)&&x.depts.length?x.depts.filter(function(d){return typeof d==='string'}):x.dept?[x.dept]:[],by:x.by||'',to:Array.isArray(x.to)?x.to:[],urgent:!!x.urgent,ho:typeof x.ho==='string'?x.ho:'',
          done:done,reopen:x.reopen||null,open:!done&&(typeof x.solved==='boolean'||!!x.action),
          f:Object.keys(x.f||{}).map(function(i){var y=x.f[i]||{};return {id:i,t:y.t||'',by:y.by||'',text:y.text||''}}).filter(function(y){return y.text}).sort(function(a,b){return a.t<b.t?-1:a.t>b.t?1:0})});
      });
    });
    return out.sort(function(a,b){return a.t<b.t?1:a.t>b.t?-1:0});
  },
  /* het overzicht loopt vanaf gisteren 07:00 */
  since:function(now){var d=new Date(now.getTime());d.setDate(d.getDate()-1);d.setHours(7,0,0,0);return d.toISOString()},
  state:function(docs,K,now){
    var es=this.entries(docs,K),s=this.since(now||new Date());
    return {open:es.filter(function(x){return x.open}).length,urgent:es.filter(function(x){return x.open&&x.urgent}).length,fresh:es.filter(function(x){return x.t>=s}).length};
  }
};
/* Kamercontrole en kamerborg (kamers.js), voor een plek met kamers:true:
     kamer/<plek>               instelling {page, doel}   doel = aantal kamers per dag (standaard 5)
     kamer/<plek>_kc-<JJJJ-MM>  controles {c:{<id>:{t,day,room,hk,by,s:{<punt>:1-5},yn:{<punt>:true|false},note,gone,goneBy,goneNote,
                                x:{<punt>:toelichting},fp:{<punt>|overig:[logfoto-pad]},log:{hk|td:{doc,id}}}}}
     kamer/<plek>_kb-<JJJJ>     kamerborg, in het jaar van aankomst
                                {d:{<id>:{t,room,name,from,to,amount,by,note,edit:{at,by},back:{at,by,amount,note},gone,goneBy,goneNote}}}
   De punten van de scorekaart staan hieronder; de tekst van elk punt wordt ook bij de controle bewaard,
   zodat oude controles goed blijven als een punt later anders heet. */
window.DV_KAMERS={
  GROEPEN:[
    {name:'Kamer',items:[
      {k:'vloer',text:'Vloer gestofzuigd en gedweild, ook onder het bed'},
      {k:'bed',text:'Bed netjes opgemaakt en recht'},
      {k:'nachtkast',text:'Nachtkastjes recht, zonder vingerafdrukken of stof'},
      {k:'stof',text:'Geen stof op oppervlakken (kasten, plinten, bureau)'},
      {k:'ramen',text:'Ramen en spiegels schoon, zonder vlekken'},
      {k:'prullenbak',text:'Prullenbakken leeg en met een zakje'},
      {k:'kopjes',text:'Kopjes en glazen schoon, set bijgevuld'},
      {k:'geur',text:'Geur en frisheid van de kamer'}]},
    {name:'Badkamer',items:[
      {k:'badkamer',text:'Badkamer hygiënisch (wastafel, douche, wc)'},
      {k:'spiegel',text:'Spiegel streep- en vingervrij'},
      {k:'handdoek',text:'4 handdoeken schoon en juist gevouwen, 1 badmat juist gerold'},
      {k:'wcpapier',text:'Toiletpapier bijgevuld en netjes'}]},
    {name:'Totaal',items:[
      {k:'totaal',text:'Totale indruk en hospitality-gevoel'}]}
  ],
  JANEE:[
    {k:'airco',text:'Airco werkt en afstandsbediening is aanwezig'},
    {k:'licht',text:'Verlichting werkt correct'},
    {k:'tv',text:'Tv werkt en afstandsbediening is aanwezig'}
  ],
  LABELS:['','Slecht','Matig','Redelijk','Goed','Perfect'],
  punten:function(){return [].concat.apply([],this.GROEPEN.map(function(g){return g.items}))},
  doel:function(cfg){var n=cfg&&cfg.doel;return typeof n==='number'&&n>0?n:5},
  /* gemiddelde van de scores; "let op" = een punt met 1 of 2, of iets dat niet werkt */
  checks:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){
      if(id.indexOf(K+'_kc-')!==0)return;
      var c=(docs[id]||{}).c||{};
      Object.keys(c).forEach(function(k){
        var x=c[k];if(!x||x.gone||!x.t||!x.day)return;
        var s=x.s||{},yn=x.yn||{},ks=Object.keys(s).filter(function(p){return typeof s[p]==='number'}),sum=0;
        ks.forEach(function(p){sum+=s[p]});
        out.push({id:k,doc:id,t:x.t,day:x.day,room:x.room||'',hk:x.hk||'',by:x.by||'',note:x.note||'',s:s,yn:yn,txt:x.txt||{},x:x.x||{},fp:x.fp||{},log:x.log||null,raw:x,
          avg:ks.length?sum/ks.length:null,low:ks.filter(function(p){return s[p]<=2}),nee:Object.keys(yn).filter(function(p){return yn[p]===false})});
      });
    });
    return out.sort(function(a,b){return a.t<b.t?1:a.t>b.t?-1:0});
  },
  grade:function(avg){return avg==null?['','—']:avg>=4?['good','Goed']:avg>=3?['warn','Matig']:['bad','Onvoldoende']},
  borgen:function(docs,K){
    var out=[];
    Object.keys(docs||{}).forEach(function(id){
      if(id.indexOf(K+'_kb-')!==0)return;
      var d=(docs[id]||{}).d||{};
      Object.keys(d).forEach(function(k){
        var x=d[k];if(!x||x.gone||!x.t)return;
        out.push({id:k,doc:id,t:x.t,room:x.room||'',name:x.name||'',from:x.from||'',to:x.to||'',amount:typeof x.amount==='number'?x.amount:0,by:x.by||'',note:x.note||'',edit:x.edit||null,back:x.back&&x.back.at?x.back:null});
      });
    });
    return out;
  },
  state:function(D,K,now){
    var d=now||new Date(),td=ymd(d),cs=this.checks(D,K).filter(function(c){return c.day===td});
    var open=this.borgen(D,K).filter(function(b){return !b.back}),sum=0;
    open.forEach(function(b){sum+=b.amount});
    return {doel:this.doel(D[K]),today:cs.length,low:cs.filter(function(c){return c.low.length||c.nee.length}).length,
      borg:open.length,sum:sum,dep:open.filter(function(b){return b.to===td}).length,late:open.filter(function(b){return b.to&&b.to<td}).length};
  }
};

/* Sleutelcontrole van de garage (sleutels.js): per dienst, in het uur voor de dienstwissel.
   parklog/<plek>_sl-<JJJJ> {k:{<JJJJ-MM-DDTHH>:{ok,missing,note,at,by}}}, HH = het beginuur van de controle */
function mk(day,h){return {day:day,h:h,key:day+'T'+p2(h),label:p2(h)+':00–'+p2(h+1)+':00'}}
window.DV_SLEUTELTIJD={
  uren:[6,14,22],
  /* de laatste controle die begonnen is; open = het uur zelf loopt nog */
  slot:function(d){
    var h=d.getHours(),s=h>=22?22:h>=14?14:h>=6?6:null,day=ymd(d);
    if(s===null){var y=new Date(d.getTime());y.setDate(y.getDate()-1);day=ymd(y);s=22}
    var o=mk(day,s);o.open=h===s;return o;
  },
  prev:function(slot){
    if(slot.h===22)return mk(slot.day,14);
    if(slot.h===14)return mk(slot.day,6);
    var a=slot.day.split('-'),y=new Date(+a[0],+a[1]-1,+a[2],12);y.setDate(y.getDate()-1);return mk(ymd(y),22);
  },
  /* alle uitkomsten van een plek: {<JJJJ-MM-DDTHH>: uitkomst}. Een uitkomst op de datum alleen is van voor
     de indeling per dienst en telt als de avondcontrole. */
  all:function(logs,K){
    var o={};
    Object.keys(logs||{}).forEach(function(id){
      if(id.indexOf(K+'_sl-')!==0)return;
      var k=(logs[id]||{}).k||{};
      Object.keys(k).forEach(function(x){if(!k[x])return;if(/^\d{4}-\d{2}-\d{2}$/.test(x))o[x+'T22']=o[x+'T22']||k[x];else if(/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(x))o[x]=k[x]});
    });
    return o;
  }
};
})();

