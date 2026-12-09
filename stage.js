/* Stage Front Office – FLOATS (kadehoreca.nl, pagina stage/). Weekplan als spel, met controle door de begeleider.

   Hoe het werkt
   - Elke week heeft missies (taken), een weekchallenge (het afvinkpunt uit het stageplan) en een weekcheck.
   - De stagiair vinkt een missie af ("ik heb het gedaan"); pas als de begeleider aftekent, telt de XP echt.
   - Aan het eind van de week levert de stagiair de week in (alles afgevinkt, uren, notitieboek, reflectie, zelfbeeld).
     De begeleider geeft sterren op de focuspunten (in een gespreksweek alle 8 criteria), een top en een tip, en tekent af.
     Weekcijfer = gemiddeld aantal sterren × 2 (dus 1–10). XP → levels; challenge gehaald → badge van die week.

   Wie ben je: dat zegt de database (voorraad_stage_ik), op grond van je persoonlijke code bij het inloggen.
   - management (Admin en FLOATS › Hotel › Management): alle dossiers, dossiers aanmaken en een begeleider toewijzen
   - begeleider: een medewerker (op welke afdeling ook) die management aan een stagiair heeft gekoppeld; houdt zijn eigen code
   - stagiair: een medewerker op de afdeling Stage; ziet alleen het eigen dossier

   Opslag (supabase/stage-dossiers.sql): per dossier twee documenten.
   'stage/<id>' = wat de stagiair invult, 'stage/<id>_bg' = wat de begeleider invult en aftekent (id = medewerker-id
   van de stagiair). eigenaar() zegt per veld van wie het is. Bij het samenvoegen komt elk veld alleen uit het document
   van de eigenaar, en de database laat de stagiair alleen het eigen document schrijven: aftekenen kan alleen de begeleider.
   'stage/inhoud' = de inhoud van het programma als management die heeft aangepast (anders stage-data.js). */
(function () {
  'use strict';
  var BASIS = window.STAGE_DATA, G = BASIS;
  if (!window.DV_SESSION) return;   /* niet ingelogd: backend.js toont het inlogscherm */

  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem('stage.' + k); if (v === null) sessionStorage.removeItem('stage.' + k); else sessionStorage.setItem('stage.' + k, v); } catch (e) { return null; } }

  var S = { ik: null, rol: null, dossiers: {}, actief: ss('actief'), view: 'spel', week: null, laden: true };

  /* ---------- van wie is welk veld ---------- */
  var BG_TOP = { naam: 1, start: 1, school: 1, bg1: 1, bg2: 1, pauzes: 1, leerdoelen: 1, bgId: 1, sId: 1, bgNaam: 1, bg2Id: 1, demo: 1 };
  function eigenaar(p) {
    var k = p[0];
    if (k === 'id') return 'x';
    if (BG_TOP[k]) return 'b';
    if (p.length < 3 && (k === 'w' || k === 't' || k === 'a' || k === 'wp' || k === 'g')) return null;   /* dieper kijken */
    if (k === 'w') return p[2] === 'bg' || p[2] === 'afv' ? 'b' : 's';
    if (k === 't' || k === 'a') return p[2] === 'b' ? 'b' : 's';
    if (k === 'wp') return p[2] === 'bewijs' ? 's' : 'b';
    if (k === 'g') return /^r\d+$/.test(p[2]) ? 's' : 'b';
    return 's';   /* quiz, flashcards, dienst-checks, gezien … */
  }
  function deel(o, wie, pad) {
    var r = {};
    Object.keys(o || {}).forEach(function (k) {
      var p = pad.concat(k), e = eigenaar(p), v = o[k];
      if (e === null) { if (v && typeof v === 'object' && !Array.isArray(v)) { var sub = deel(v, wie, p); if (Object.keys(sub).length) r[k] = sub; } }
      else if (e === wie && v !== undefined && v !== null) r[k] = v;
    });
    return r;
  }
  function samen(a, b) {
    Object.keys(b).forEach(function (k) {
      var v = b[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) { if (!a[k] || typeof a[k] !== 'object' || Array.isArray(a[k])) a[k] = {}; samen(a[k], v); }
      else a[k] = v;
    });
    return a;
  }
  function kopie(o) { return JSON.parse(JSON.stringify(o || {})); }

  /* ---------- opslag: de database van de site ---------- */
  var rpc = null, docs = {}, stempel = {}, sinds = null, wacht = {}, bezig = {}, timer = null, rondes = 0, uitgesteld = false;
  function bouw() {
    var nieuw = {};
    Object.keys(docs).forEach(function (p) {
      var m = /^stage\/([0-9a-f-]{36})_bg$/.exec(p); if (!m) return;
      var id = m[1], d = samen(deel(kopie(docs['stage/' + id]), 's', []), deel(kopie(docs[p]), 'b', []));
      d.id = id; d.t = d.t || {}; d.a = d.a || {}; d.w = d.w || {}; d.g = d.g || {};
      nieuw[id] = d;
    });
    S.dossiers = nieuw;
    var inh = docs['stage/inhoud'];
    G = inh && inh.data ? Object.assign({}, BASIS, inh.data) : BASIS;
    if (inh && inh.data) {
      G.WEKEN = G.WEKEN.map(function (w) { return Object.assign({}, w, { taken: w.taken.filter(function (t) { return !t.uit; }) }); });
      G.FLASH = G.FLASH.filter(function (f) { return !f.uit; });
    }
  }
  function rolBepalen() {
    var ik = S.ik || {};
    if (ik.beheer) S.rol = 'beheer';
    else if (ik.id && S.dossiers[ik.id]) S.rol = 'stagiair';
    else if (ik.id && Object.keys(S.dossiers).some(function (id) { return S.dossiers[id].bgId === ik.id || S.dossiers[id].bg2Id === ik.id; })) S.rol = 'begeleider';
    else S.rol = null;
  }
  function mijnDossiers() {
    return Object.keys(S.dossiers).map(function (id) { return S.dossiers[id]; })
      .filter(function (d) { return S.rol === 'beheer' || (S.ik && (d.bgId === S.ik.id || d.bg2Id === S.ik.id)); })
      .sort(function (a, b) { return String(a.naam || '').localeCompare(String(b.naam || '')); });
  }
  /* tweede begeleider: kijkt mee, tekent niet af en schrijft niets */
  function meekijker(d) { return !!(d && S.rol === 'begeleider' && S.ik && d.bgId !== S.ik.id && d.bg2Id === S.ik.id); }
  function mijnNaam() { return (S.ik && S.ik.naam) || (S.rol === 'beheer' ? 'Management' : 'Begeleider'); }

  /* wijzigingen: meteen in het geheugen, na een korte pauze naar de database (zo niet bij elke toets een verzoek) */
  function schrijfDossier(d) {
    if (meekijker(d)) return;
    var delen = S.rol === 'stagiair' ? ['s'] : S.rol === 'beheer' && d.demo ? ['b', 's'] : ['b'];
    delen.forEach(function (wie) {
      var p = 'stage/' + d.id + (wie === 'b' ? '_bg' : ''), nieuw = deel(d, wie, []);
      if (wie === 'b') nieuw.sId = d.id;
      if (JSON.stringify(nieuw) === JSON.stringify(docs[p])) return;
      docs[p] = nieuw; wacht[p] = nieuw;
    });
    plan();
  }
  function plan() { clearTimeout(timer); timer = setTimeout(flush, 700); opslaanTeken(); }
  function flush() {
    clearTimeout(timer);
    Object.keys(wacht).forEach(function (p) {
      if (bezig[p]) return;
      var data = wacht[p]; delete wacht[p]; bezig[p] = 1;
      rpc.call('stage_schrijven', { p_path: p, p_data: data }).then(function (r) {
        delete bezig[p]; if (r && r.updated_at) stempel[p] = r.updated_at;
        if (wacht[p]) plan(); opslaanTeken();
      }, function (e) {
        delete bezig[p];
        if (e && e.code === 'invalid_argument') { toast('Dit kun je niet opslaan. De pagina wordt bijgewerkt.'); delete wacht[p]; laden(true).then(function () { bouw(); rolBepalen(); keep(); }); opslaanTeken(); return; }
        if (!wacht[p]) wacht[p] = data;
        toast('Opslaan lukt even niet. We proberen het zo opnieuw.'); setTimeout(plan, 4000); opslaanTeken();
      });
    });
  }
  function bezigMet() { return Object.keys(wacht).length + Object.keys(bezig).length; }
  function opslaanTeken() {
    var el = document.getElementById('stage-opslaan');
    if (!el) { el = document.createElement('div'); el.id = 'stage-opslaan'; el.className = 'saving'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = 'Opslaan…'; el.hidden = !bezigMet();
  }
  window.addEventListener('beforeunload', function (e) { if (bezigMet()) { flush(); e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('pagehide', function () { if (bezigMet()) flush(); });

  function laden(alles) {
    return rpc.call('stage_lezen', { p_since: alles ? null : sinds }).then(function (rows) {
      var veranderd = false, gezien = {};
      (rows || []).forEach(function (r) {
        gezien[r.path] = 1;
        if (!sinds || Date.parse(r.updated_at) > Date.parse(sinds)) sinds = r.updated_at;
        if (wacht[r.path] || bezig[r.path] || stempel[r.path] === r.updated_at) return;
        docs[r.path] = r.data; stempel[r.path] = r.updated_at; veranderd = true;
      });
      if (alles) Object.keys(docs).forEach(function (p) { if (!gezien[p] && !wacht[p] && !bezig[p]) { delete docs[p]; delete stempel[p]; veranderd = true; } });
      return veranderd;
    });
  }
  /* elke 10 seconden kijken of er iets is veranderd (de begeleider tekent af, de stagiair levert in) */
  function poll() {
    if (document.hidden || !rpc) return;
    laden(++rondes % 6 === 0).then(function (v) {
      if (!v) return;
      bouw(); rolBepalen();
      if (bezigInVeld()) { uitgesteld = true; return; }
      keep();
    }, function () {});
  }
  function bezigInVeld() {
    var a = document.activeElement;
    return (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && view.contains(a)) || !$('#modal').hidden;
  }
  document.addEventListener('focusout', function () { setTimeout(function () { if (uitgesteld && !bezigInVeld()) { uitgesteld = false; keep(); } }, 200); });

  /* ---------- hulpjes ---------- */
  var view = document.getElementById('view');
  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function toDate(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2], 12); }
  function addDays(s, n) { var d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }
  var MND = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  function kort(s) { if (!s) return ''; var d = toDate(s.slice(0, 10)); return d.getDate() + ' ' + MND[d.getMonth()]; }
  function today() { return ymd(new Date()); }
  function now() { return new Date().toISOString(); }
  function dec(x) { return x == null ? '–' : (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }
  function uid() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  var toastT;
  function toast(m) { var t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 3200); }
  function modal(html) { var m = $('#modal'); m.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" tabindex="-1">' + html + '</div>'; m.hidden = false; $('.sheet', m).focus(); }
  function closeModal() { var m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
  function confetti() {
    var c = document.createElement('div'); c.className = 'confetti';
    var kl = ['#F6C453', '#0E5A6E', '#62B9CE', '#E9A92B', '#2A6540', '#EC7C74'];
    for (var i = 0; i < 70; i++) { var e = document.createElement('i'); e.style.left = Math.random() * 100 + '%'; e.style.background = kl[i % kl.length]; e.style.animationDelay = Math.random() * .8 + 's'; e.style.animationDuration = 1.8 + Math.random() * 1.4 + 's'; c.appendChild(e); }
    document.body.appendChild(c); setTimeout(function () { c.remove(); }, 4000);
  }

  function D() {
    if (S.rol === 'stagiair') return S.dossiers[S.ik.id] || null;
    if (isBg()) { var m = mijnDossiers(); return m.filter(function (x) { return x.id === S.actief; })[0] || m[0] || null; }
    return null;
  }
  function save() { var d = D(); if (d) schrijfDossier(d); }
  function isBg() { return S.rol === 'begeleider' || S.rol === 'beheer'; }
  function weekData(n) { return G.WEKEN[n]; }
  function W(d, n) { d.w = d.w || {}; return d.w[n] || (d.w[n] = {}); }
  function stamp() { return { n: mijnNaam(), at: now() }; }

  /* ---------- rekenen: weken, cijfers, XP, badges ---------- */
  /* Planning: elke stageweek is 7 dagen vanaf de startdatum. Een pauzeweek (school, vakantie, ziekte) schuift
     alle weken daarna een week op. De "actieve week" is de eerste week die nog niet is afgetekend: de stagiair
     gaat pas door als de week klaar is, ook als de kalender verder is. */
  function overlapPauze(d, van) {
    var tot = addDays(van, 6);
    return (d.pauzes || []).some(function (p) { var pe = addDays(p.van, 6); return van <= pe && p.van <= tot; });
  }
  function weekStart(d, n) {
    if (!d.start) return null;
    var dt = d.start;
    for (var k = 1; k <= n; k++) {
      var g = 0; while (overlapPauze(d, dt) && g++ < 60) dt = addDays(dt, 7);
      if (k === n) return dt;
      dt = addDays(dt, 7);
    }
    return dt;
  }
  function weekEnd(d, n) { var s = weekStart(d, n); return s ? addDays(s, 6) : null; }
  function planningWeek(d) {
    if (!d.start) return actieveWeek(d);
    var t = today(); if (t < d.start) return 0;
    for (var n = 1; n <= 20; n++) if (t <= weekEnd(d, n)) return n;
    return 20;
  }
  function inPauze(d) { var t = today(); return (d.pauzes || []).filter(function (p) { return t >= p.van && t <= addDays(p.van, 6); })[0] || null; }
  function actieveWeek(d) { for (var n = 1; n <= 20; n++) if (!afgetekend(d, n)) return n; return 20; }
  function huidigeWeek(d) { return d.start && today() < d.start ? 0 : actieveWeek(d); }
  function achterstand(d) { return d.start ? Math.max(0, planningWeek(d) - actieveWeek(d)) : 0; }
  function gesprekWeek(n) { return G.GESPREKKEN.some(function (g) { return g.wk === n; }); }
  /* welke criteria de begeleider deze week beoordeelt: 3 focuscriteria, of alle 8 in een gespreksweek */
  function weekCriteria(n) {
    var f = !gesprekWeek(n) && G.FOCUS[n];
    return f ? G.CRITERIA.filter(function (k) { return f.indexOf(k.k) >= 0; }) : G.CRITERIA;
  }
  function cijfer(w) {
    var c = w && w.bg && w.bg.crit; if (!c) return null;
    var v = G.CRITERIA.map(function (k) { return c[k.k]; }).filter(Boolean);
    if (!v.length) return null;
    return v.reduce(function (a, b) { return a + b; }, 0) / v.length * 2;
  }
  function afgetekend(d, n) { return !!(d.w && d.w[n] && d.w[n].bg && d.w[n].bg.at); }
  function taakIds(n) { return weekData(n).taken.map(function (t) { return t.id; }); }
  function week0Klaar(d) { return taakIds(0).every(function (id) { return d.t && d.t[id] && d.t[id].b; }); }

  function status(d, n) {
    if (n === 0) return week0Klaar(d) ? 'done' : 'now';
    if (afgetekend(d, n)) return 'done';
    var w = d.w && d.w[n];
    if (w && w.klaar) return 'wait';
    var cur = huidigeWeek(d);
    if (d.start && n >= cur && weekEnd(d, n) < today()) return 'late';
    if (n === cur) return 'now';
    if (n > cur) return 'locked';
    return 'open';
  }

  function telling(d, n) {
    var ids = taakIds(n), lijst = G.LIJST.filter(function (a) { return a.wk === n; });
    var tot = ids.length + lijst.length, s = 0, b = 0;
    ids.forEach(function (id) { var x = d.t && d.t[id]; if (x && x.b) b++; if (x && (x.s || x.b)) s++; });
    lijst.forEach(function (a) { var x = d.a && d.a[a.id]; if (x && x.b) b++; if (x && (x.s || x.b)) s++; });
    return { tot: tot, gedaan: s, af: b };
  }

  function score(d) {
    var X = G.XP, xp = 0, wacht = 0, badges = [], uren = 0, urenWacht = 0;
    for (var n = 1; n <= 20; n++) {
      weekData(n).taken.forEach(function (t) { var x = d.t && d.t[t.id]; if (!x) return; if (x.b) xp += X.taak; else if (x.s) wacht += X.taak; });
      var w = d.w && d.w[n];
      if (w) {
        if (w.afv) { xp += X.challenge; badges.push('w' + n); }
        if (w.bg && w.bg.at) { xp += X.week + Math.round((cijfer(w) || 0) * X.cijfer); }
        else if (w.klaar) wacht += X.week;
        var u = parseFloat(w.uren) || 0;
        if (w.bg && w.bg.urenOk) uren += u; else urenWacht += u;
      }
      if (d.g && d.g[n] && d.g[n].held) xp += X.gesprek;
    }
    G.LIJST.forEach(function (a) { var x = d.a && d.a[a.id]; if (!x) return; if (x.b) xp += X.lijst; else if (x.s) wacht += X.lijst; });
    /* weekquiz: één keer XP voor 100% */
    var quiz100 = 0; Object.keys(d.q || {}).forEach(function (k) { if (d.q[k].best === 5) { xp += X.quiz; quiz100++; } });
    /* dienst-checks: tellen als de begeleider daarna een week heeft afgetekend (dan heeft die ze gezien) */
    var laatsteAf = ''; for (n = 1; n <= 20; n++) if (afgetekend(d, n) && d.w[n].bg.at > laatsteAf) laatsteAf = d.w[n].bg.at;
    var dch = diensten(d), ups = 0;
    dch.forEach(function (x) { if (!x.klaar) return; if (laatsteAf && x.datum <= laatsteAf.slice(0, 10)) xp += X.dienst; else wacht += X.dienst; ups += upsTotaal(x); });
    /* werkprocessen beheerst */
    var wpOk = 0; Object.keys(G.WP).forEach(function (c) { if (d.wp && d.wp[c] && d.wp[c].niveau === 2) { xp += X.wp; wpOk++; } });

    /* extra badges */
    var cijfers = [], best = 0;
    for (n = 1; n <= 20; n++) if (afgetekend(d, n)) { var c = cijfer(d.w[n]); cijfers.push({ n: n, c: c }); best = Math.max(best, c || 0); }
    if (best >= 8.5) badges.push('top');
    var rij = 0, maxRij = 0;
    for (n = 1; n <= 20; n++) { if (afgetekend(d, n) && (cijfer(d.w[n]) || 0) >= 7) { rij++; maxRij = Math.max(maxRij, rij); } else if (afgetekend(d, n) || status(d, n) === 'late') rij = 0; }
    if (maxRij >= 3) badges.push('vuur');
    if (groei(d).some(function (g) { return g.delta >= 2; })) badges.push('groei');
    [200, 400, 600, 800].forEach(function (u) { if (uren >= u) badges.push('u' + u); });
    if (G.LIJST.every(function (a) { return d.a && d.a[a.id] && d.a[a.id].b; })) badges.push('lijst');
    var refl = 0; for (n = 1; n <= 20; n++) { var r = d.w && d.w[n] && d.w[n].refl; if (r && r.goed && r.lastig && r.oefen) refl++; }
    if (refl >= 5) badges.push('refl');
    if (quiz100 >= 5) badges.push('quiz');
    if (G.FLASH.every(function (f) { return d.fc && d.fc[f.id] === 'ken'; })) badges.push('kaart');
    if (dch.filter(function (x) { return x.klaar; }).length >= 25) badges.push('dienst25');
    if (ups >= 50) badges.push('ups50');
    if (zelfkenner(d) >= 3) badges.push('zelf');
    if (wpOk === Object.keys(G.WP).length) badges.push('wp');

    var li = 0; G.LEVELS.forEach(function (l, i) { if (xp >= l.xp) li = i; });
    var lv = G.LEVELS[li], nx = G.LEVELS[li + 1];
    return {
      xp: xp, wacht: wacht, badges: badges, uren: uren, urenWacht: urenWacht, cijfers: cijfers, rij: rij, quiz100: quiz100, ups: ups, wpOk: wpOk,
      level: li + 1, levelNaam: lv.t, van: lv.xp, tot: nx ? nx.xp : lv.xp, volgende: nx ? nx.t : null
    };
  }

  var EXTRA = [
    { k: 'top', i: '🌟', t: 'Topweek', o: 'Een week met een 8,5 of hoger' },
    { k: 'vuur', i: '🔥', t: 'Op dreef', o: '3 weken op rij een 7 of hoger' },
    { k: 'groei', i: '🌱', t: 'Groeibrein', o: 'Op een criterium 2 sterren gestegen' },
    { k: 'refl', i: '📝', t: 'Reflectie-pro', o: '5 weken je reflectie volledig ingevuld' },
    { k: 'u200', i: '⏱️', t: '200 uur', o: '200 goedgekeurde uren: een kwart van je stage' },
    { k: 'u400', i: '⌛', t: '400 uur', o: '400 goedgekeurde uren: halverwege!' },
    { k: 'u600', i: '🕰️', t: '600 uur', o: '600 goedgekeurde uren: nog een kwart te gaan' },
    { k: 'u800', i: '🏁', t: '800 uur', o: 'Alle 800 uur goedgekeurd: stage-uren compleet!' },
    { k: 'lijst', i: '✅', t: 'Alles afgetekend', o: 'De hele aftekenlijst (39) is afgetekend' },
    { k: 'quiz', i: '🧠', t: 'Quizmaster', o: '5 weekquizzen met 100%' },
    { k: 'kaart', i: '🃏', t: 'Kaartenkoning', o: 'Alle flashcards op “ken ik”' },
    { k: 'dienst25', i: '🛎️', t: '25 diensten', o: '25 dienst-checks ingevuld' },
    { k: 'ups50', i: '💰', t: 'Verkoopkanon', o: '50 upsells en cross-sells genoteerd' },
    { k: 'zelf', i: '🪞', t: 'Zelfkenner', o: '3 weken je zelfbeeld binnen een halve ster van je begeleider' },
    { k: 'wp', i: '🎓', t: 'Alle werkprocessen', o: 'Alle 16 werkprocessen beheerst' }
  ];

  /* ---------- dienst-checks, zelfbeeld ---------- */
  function diensten(d) { return Object.keys(d.dienst || {}).sort().map(function (k) { var x = d.dienst[k]; x.datum = k; return x; }); }
  function upsTotaal(x) { var t = 0; G.UPSELL.forEach(function (u) { t += (x.ups && x.ups[u.k]) || 0; }); return t; }
  function gem(obj, keys) { var v = keys.map(function (k) { return obj && obj[k]; }).filter(Boolean); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; }
  /* per week: gemiddelde zelfscore en begeleiderscore op dezelfde criteria */
  function zelfVsBg(d, n) {
    var w = d.w && d.w[n]; if (!w || !w.zelf || !w.bg || !w.bg.crit) return null;
    var keys = G.CRITERIA.map(function (k) { return k.k; }).filter(function (k) { return w.zelf[k] && w.bg.crit[k]; });
    if (!keys.length) return null;
    return { zelf: gem(w.zelf, keys), bg: gem(w.bg.crit, keys) };
  }
  function zelfkenner(d) { var c = 0; for (var n = 1; n <= 20; n++) { if (!afgetekend(d, n)) continue; var z = zelfVsBg(d, n); if (z && Math.abs(z.zelf - z.bg) <= 0.5) c++; } return c; }
  function alleBadges() {
    var a = [];
    for (var n = 1; n <= 20; n++) a.push({ k: 'w' + n, i: weekData(n).badge.i, t: weekData(n).badge.t, o: 'Week ' + n + ': ' + weekData(n).challenge });
    return a.concat(EXTRA);
  }

  /* per criterium: eerste en laatste score in afgetekende weken */
  function groei(d) {
    return G.CRITERIA.map(function (k) {
      var r = [];
      for (var n = 1; n <= 20; n++) if (afgetekend(d, n)) { var v = d.w[n].bg.crit && d.w[n].bg.crit[k.k]; if (v) r.push(v); }
      return { k: k, eerste: r[0] || null, laatst: r.length ? r[r.length - 1] : null, n: r.length, delta: r.length > 1 ? r[r.length - 1] - r[0] : 0 };
    });
  }

  /* nieuwe badge of level sinds de stagiair het laatst keek: feestje */
  function vier(d) {
    if (isBg() || !$('#modal').hidden) return;
    var sc = score(d), seen = d.seen || { level: 1, badges: [] };
    var nieuw = sc.badges.filter(function (b) { return seen.badges.indexOf(b) < 0; });
    var lvUp = sc.level > seen.level;
    d.seen = { level: sc.level, badges: sc.badges.slice() }; save();
    if (!nieuw.length && !lvUp) return;
    var all = alleBadges(), html = '<div class="celebrate stack">';
    if (lvUp) html += '<div class="big">🎉</div><h2>Level ' + sc.level + ': ' + esc(sc.levelNaam) + '!</h2><p class="muted">Je bent een level omhoog gegaan. Ga zo door!</p>';
    nieuw.forEach(function (k) { var b = all.filter(function (x) { return x.k === k; })[0]; if (b) html += '<div class="big">' + b.i + '</div><h2>Badge: ' + esc(b.t) + '</h2><p class="muted">' + esc(b.o) + '</p>'; });
    html += '<button class="btn primary" data-act="sluit">Top!</button></div>';
    modal(html); confetti();
  }

  /* ---------- weergave ---------- */
  function render() {
    var d = D();
    if (S.laden) return;
    renderTop(d);
    if (!S.rol) { view.innerHTML = geenRolHtml(); return; }
    if (S.rol === 'beheer' && S.view === 'inhoud') { view.innerHTML = inhoudHtml(); return; }
    if (isBg() && (S.view === 'overzicht' || !d)) { view.innerHTML = overzichtHtml(); return; }
    if (!d) { view.innerHTML = ''; return; }
    var h = isBg() ? '<div class="spread noprint"><button class="btn sm ghost" data-act="nav" data-v="overzicht">‹ ' + (S.rol === 'beheer' ? 'Alle stagiairs' : 'Mijn overzicht') + '</button><span class="chip acc">Dossier ' + esc(d.naam) + '</span></div>' : '';
    if (S.view === 'spel') h += spelHtml(d);
    else if (S.view === 'kaart') h += kaartHtml(d);
    else if (S.view === 'week') h += weekHtml(d, S.week == null ? huidigeWeek(d) : S.week);
    else if (S.view === 'lijst') h += lijstHtml(d);
    else if (S.view === 'gesprek') h += gesprekHtml(d);
    else if (S.view === 'dossier') h += dossierHtml(d);
    else if (S.view === 'dienst') h += dienstHtml(d);
    else if (S.view === 'leren') h += lerenHtml(d);
    else if (S.view === 'wp') h += wpHtml(d);
    else if (S.view === 'rapport') h += rapportHtml(d);
    if (meekijker(d)) h = '<div class="alert info noprint"><span>👀 Je kijkt mee als tweede begeleider. Aftekenen en beoordelen doet ' + esc(d.bgNaam || 'de begeleider') + '.</span></div>' + h;
    view.innerHTML = h;
    if (meekijker(d)) alleenBekijken(view);
    vier(d);
  }

  var BEKIJK = { nav: 1, week: 1, open: 1, export: 1, print: 1, sluit: 1, alle8: 1, 'fc-draai': 1 };
  function alleenBekijken(root) {
    root.querySelectorAll('input, textarea, select').forEach(function (x) { if (!x.getAttribute('data-act-datum')) x.disabled = true; });
    root.querySelectorAll('button[data-act]').forEach(function (b) { if (!BEKIJK[b.getAttribute('data-act')]) b.disabled = true; });
  }
  function renderTop(d) {
    var wh = $('#where');
    if (wh) wh.textContent = S.rol === 'stagiair' ? (d ? d.naam : 'Stagiair') : S.rol === 'beheer' ? 'Stage · Management' : S.rol === 'begeleider' ? 'Stage · Begeleider' : 'Stage';
    var tabs = $('#tabs');
    if (!S.rol) { tabs.innerHTML = ''; return; }
    var t;
    if (isBg()) {
      var todo = 0; mijnDossiers().forEach(function (x) { if (!meekijker(x)) todo += bgTeDoen(x).length; });
      t = [['overzicht', S.rol === 'beheer' ? 'Alle stagiairs' : 'Mijn overzicht', todo]];
      if (S.rol === 'beheer' && (S.view === 'overzicht' || S.view === 'inhoud' || !d)) t.push(['inhoud', 'Inhoud programma']);
      if (d && S.view !== 'overzicht' && S.view !== 'inhoud') t = t.concat([['spel', 'Voortgang'], ['week', 'Deze week'], ['dienst', 'Diensten'], ['kaart', 'Alle weken'], ['lijst', 'Aftekenlijst'], ['wp', 'Werkprocessen'], ['gesprek', 'Gesprekken'], ['dossier', 'Dossier']]);
    } else {
      if (!d) { tabs.innerHTML = ''; return; }
      t = [['spel', 'Mijn spel'], ['week', 'Deze week'], ['dienst', 'Dienst'], ['leren', 'Leren'], ['kaart', 'Alle weken'], ['lijst', 'Aftekenlijst'], ['wp', 'Werkprocessen'], ['gesprek', 'Gesprekken'], ['dossier', 'Dossier']];
    }
    tabs.innerHTML = t.map(function (x) { return '<button data-act="nav" data-v="' + x[0] + '"' + (S.view === x[0] ? ' aria-current="page"' : '') + '>' + x[1] + (x[2] ? '<span class="dot">' + x[2] + '</span>' : '') + '</button>'; }).join('');
  }

  /* ---------- begeleider: mijn overzicht ---------- */
  function afgerond(d) { return afgetekend(d, 20); }
  function dossierKaart(d) {
    var sc = score(d), cur = huidigeWeek(d), todo = meekijker(d) ? 0 : bgTeDoen(d).length, af = 0, late = achterstand(d), pz = inPauze(d);
    for (var n = 1; n <= 20; n++) if (afgetekend(d, n)) af++;
    var c = sc.cijfers, l = c.length ? c[c.length - 1] : null, vg = c.length > 1 ? c[c.length - 2] : null;
    var trend = l && vg ? (l.c > vg.c ? ' <span class="up">▲</span>' : l.c < vg.c ? ' <span class="down">▼</span>' : '') : '';
    var chip = (meekijker(d) ? '<span class="chip">Je kijkt mee</span> ' : '') + (afgerond(d) ? '<span class="chip good">Afgerond</span>' : pz ? '<span class="chip">Pauzeweek</span>' : late ? '<span class="chip bad">' + late + (late === 1 ? ' week' : ' weken') + ' achter</span>' : todo ? '<span class="chip warn">' + todo + ' te doen</span>' : '<span class="chip good">Bij</span>');
    return '<button class="card dk" data-act="open" data-v="' + d.id + '">'
      + '<div class="spread"><span><b class="dk-naam">' + esc(d.naam) + '</b>' + (S.rol === 'beheer' ? '<span class="muted small"> · begeleider ' + esc(d.bgNaam || '–') + '</span>' : '') + '<span class="muted small"> · ' + (cur ? 'week ' + cur + ' van 20' : 'start ' + kort(d.start)) + '</span></span>' + chip + '</div>'
      + '<div class="pbar good" title="' + af + ' van 20 weken afgetekend"><i style="width:' + af / 20 * 100 + '%"></i></div>'
      + '<div class="dk-stats small"><span><b class="num">' + af + '/20</b> weken</span><span><b class="num">' + (l ? dec(l.c) : '–') + '</b>' + trend + ' cijfer</span><span><b class="num">' + sc.uren + '</b>/800 uur</span><span>Lvl <b>' + sc.level + '</b></span></div>'
      + '</button>';
  }
  function overzichtHtml() {
    var lijst = mijnDossiers(), act = [], klaar = [], beheer = S.rol === 'beheer';
    lijst.forEach(function (x) { (afgerond(x) ? klaar : act).push(x); });
    act.sort(function (a, b) { return bgTeDoen(b).length - bgTeDoen(a).length; });
    var todo = act.reduce(function (s, x) { return s + (meekijker(x) ? 0 : bgTeDoen(x).length); }, 0);
    if (!lijst.length) return beheerLeegHtml();
    var h = '<section class="spread"><div><h1>' + (beheer ? 'Alle stagiairs' : 'Mijn overzicht') + '</h1><p class="muted small">' + act.length + (act.length === 1 ? ' stagiair' : ' stagiairs') + ' bezig · ' + (todo ? todo + ' dingen te doen' : 'alles bij') + '</p></div>' + (beheer ? '<button class="btn primary" data-act="nieuw">+ Nieuwe stagiair</button>' : '') + '</section>';
    h += act.length ? '<div class="stack">' + act.map(dossierKaart).join('') + '</div>' : '<section class="card"><p class="muted">Geen lopende stages.</p></section>';
    if (klaar.length) h += '<details class="card"><summary><b>Afgerond (' + klaar.length + ')</b></summary><div class="stack" style="margin-top:12px">' + klaar.map(dossierKaart).join('') + '</div></details>';
    if (beheer) h += '<details class="card noprint"><summary><b>Voorbeeld</b></summary><div class="stack" style="margin-top:12px"><p class="small muted">Een voorbeelddossier (Sanne, 5 weken bezig) om alles te bekijken. Verwijder het daarna bij Dossier › Beheer.</p><div class="row"><button class="btn" data-act="demo">Voorbeeld aanmaken</button></div></div></details>';
    return h;
  }

  /* wat moet de begeleider nog doen */
  function bgTeDoen(d) {
    var r = [], cur = huidigeWeek(d);
    for (var n = 1; n <= 20; n++) {
      var w = d.w && d.w[n], st = status(d, n);
      if (st === 'wait') r.push({ cls: 'bad', n: n, t: 'Week ' + n + ' is ingeleverd en wacht op jouw beoordeling.' });
      var open = 0;
      weekData(n).taken.forEach(function (t) { var x = d.t && d.t[t.id]; if (x && x.s && !x.b) open++; });
      G.LIJST.forEach(function (a) { if (a.wk !== n) return; var x = d.a && d.a[a.id]; if (x && x.s && !x.b) open++; });
      if (open) r.push({ cls: '', n: n, t: 'Week ' + n + ': ' + open + ' ' + (open === 1 ? 'missie wacht' : 'missies wachten') + ' op aftekenen.' });
    }
    if (!week0Klaar(d)) r.unshift({ cls: '', n: 0, t: 'Voorbereiding vóór dag 1 is nog niet compleet.' });
    var ach = achterstand(d);
    if (ach && !inPauze(d)) r.push({ cls: '', n: cur, t: d.naam + ' loopt ' + ach + (ach === 1 ? ' week' : ' weken') + ' achter op de planning (bezig met week ' + cur + '). Bespreek het, of zet een pauzeweek bij Dossier.' });
    var urenNu = 0; for (var u = 1; u <= 20; u++) { var wu = d.w && d.w[u]; if (wu && wu.bg && wu.bg.urenOk) urenNu += parseFloat(wu.uren) || 0; }
    if (urenNu >= 360 && !afgetekend(d, 10) && !(d.g && d.g[10] && d.g[10].held)) r.push({ cls: 'info', n: 10, t: 'Al ' + urenNu + ' uur: plan de tussentijdse beoordeling (op de helft van de 800 uur).' });
    var pw = planningWeek(d);
    G.GESPREKKEN.forEach(function (g) { if ((g.wk === cur || g.wk === pw || g.wk === pw + 1) && !(d.g && d.g[g.wk] && d.g[g.wk].held)) r.push({ cls: 'info', n: g.wk, t: 'Plan het gesprek “' + g.t + '” (week ' + g.wk + ', ' + g.min + ' min).' }); });
    return r;
  }

  function spelHtml(d) {
    var sc = score(d), cur = huidigeWeek(d), span = Math.max(1, sc.tot - sc.van);
    var pct = sc.volgende ? Math.min(100, (sc.xp - sc.van) / span * 100) : 100;
    var pctW = sc.volgende ? Math.min(100, (sc.xp + sc.wacht - sc.van) / span * 100) : 100;
    var laatste = sc.cijfers.length ? sc.cijfers[sc.cijfers.length - 1] : null;
    var h = '<section class="card hero stack">'
      + '<div class="lvl"><div class="lvl-badge"><div><small>level</small>' + sc.level + '</div></div><div style="flex:1;min-width:0">'
      + '<p class="muted small">' + esc(d.naam) + ' · Front Office stage</p><h1>' + esc(sc.levelNaam) + '</h1>'
      + '<p class="muted small">' + (sc.volgende ? 'Nog ' + (sc.tot - sc.xp) + ' XP tot <b>' + esc(sc.volgende) + '</b>' : 'Hoogste level bereikt!') + '</p></div></div>'
      + '<div class="xpbar" role="img" aria-label="' + sc.xp + ' XP"><b style="width:' + pctW + '%"></b><i style="width:' + pct + '%"></i></div>'
      + '<div class="spread small"><span><b class="num">' + sc.xp + ' XP</b> verdiend</span>' + (sc.wacht ? '<span class="muted">+' + sc.wacht + ' XP wacht op aftekenen</span>' : '') + '</div>'
      + '<div class="hstats">'
      + '<div class="hstat"><b class="num">' + (laatste ? dec(laatste.c) : '–') + '</b><span>laatste weekcijfer</span></div>'
      + '<div class="hstat"><b class="num">' + sc.uren + '</b><span>van 800 uur goedgekeurd</span></div>'
      + '<div class="hstat"><b class="num">' + sc.badges.length + '/' + alleBadges().length + '</b><span>badges</span></div>'
      + '<div class="hstat"><b class="num">' + (sc.rij ? '🔥 ' + sc.rij : '–') + '</b><span>weken op dreef</span></div>'
      + '</div></section>';

    if (isBg()) {
      var todo = bgTeDoen(d);
      h += '<section class="card stack"><div class="spread"><h2>' + (meekijker(d) ? 'Te doen voor de begeleider' : 'Te doen voor jou') + '</h2><span class="chip ' + (todo.length ? 'warn' : 'good') + '">' + (todo.length ? todo.length + ' open' : 'Alles bij') + '</span></div>'
        + (todo.length ? todo.map(function (x) { return '<div class="alert ' + x.cls + '"><span>' + esc(x.t) + '</span><button class="btn sm" data-act="week" data-v="' + x.n + '">Open</button></div>'; }).join('') : '<p class="muted">Niets open. Alles is gecontroleerd.</p>')
        + '</section>';
    }

    if (!isBg() && cur >= 1) {
      var vd = (d.dienst && d.dienst[today()]) || {}, qd = (d.q && d.q[cur]) || {}, fk = G.FLASH.filter(function (f) { return d.fc && d.fc[f.id] === 'ken'; }).length;
      h += '<section class="today"><button class="tq" data-act="nav" data-v="dienst"><span>🛎️</span><b>Dienst-check</b><small>' + (vd.klaar ? '✓ gedaan vandaag' : upsTotaal(vd) ? upsTotaal(vd) + ' upsells geteld' : 'na je dienst') + '</small></button>'
        + '<button class="tq" data-act="quiz" data-v="' + cur + '"><span>🧠</span><b>Weekquiz</b><small>' + (qd.best != null ? 'beste ' + qd.best + '/5' : 'nog niet gedaan') + '</small></button>'
        + '<button class="tq" data-act="nav" data-v="leren"><span>🃏</span><b>Flashcards</b><small>' + fk + '/' + G.FLASH.length + ' ken ik</small></button></section>';
      var ach2 = achterstand(d), pz2 = inPauze(d);
      if (pz2) h += '<div class="alert info"><span>🌴 Pauzeweek (' + esc(pz2.reden || 'pauze') + '). Je planning schuift een week op.</span></div>';
      else if (ach2) h += '<div class="alert"><span>Je bent met week ' + cur + ' bezig; volgens de planning is het week ' + planningWeek(d) + '. Geen stress: werk je missies af en lever je week in, dan haal je het in.</span></div>';
    }

    /* missie van deze week */
    if (cur >= 1) {
      var wk = weekData(cur), tl = telling(d, cur), w = (d.w && d.w[cur]) || {};
      var stap = afgetekend(d, cur) ? 'Afgetekend' : w.klaar ? 'Ingeleverd, wacht op beoordeling' : tl.gedaan === tl.tot ? 'Klaar? Lever je week in!' : 'Bezig';
      h += '<section class="card quest stack"><div class="spread"><span class="sect">Missie van deze week · week ' + cur + '</span><span class="chip acc">' + esc(stap) + '</span></div>'
        + '<div class="row"><span style="font-size:34px">' + wk.badge.i + '</span><div style="flex:1;min-width:0"><h2>' + esc(wk.titel) + '</h2><p class="muted small">' + esc(wk.doel) + '</p></div></div>'
        + '<div class="pbar"><i style="width:' + (tl.tot ? tl.af / tl.tot * 100 : 0) + '%"></i></div>'
        + '<div class="spread small"><span>' + tl.af + ' van ' + tl.tot + ' afgetekend · ' + tl.gedaan + ' gedaan</span><span class="muted">Challenge: ' + esc(wk.badge.t) + '</span></div>'
        + '<button class="btn primary" data-act="week" data-v="' + cur + '">Naar mijn missies</button></section>';
    } else {
      h += '<section class="card stack"><h2>Je stage begint ' + (d.start ? 'op ' + kort(d.start) : 'binnenkort') + '</h2><p class="muted">De begeleider zet alles klaar in week 0. Op je eerste dag start week 1.</p></section>';
    }

    /* feedback van de laatste afgetekende week */
    if (laatste) {
      var lw = d.w[laatste.n];
      h += '<section class="card stack"><div class="spread"><h2>Feedback week ' + laatste.n + '</h2><span class="chip">van ' + esc(lw.bg.n || 'begeleider') + '</span></div>'
        + (lw.bg.top ? '<div class="alert good"><span>👍 <b>Top:</b> ' + esc(lw.bg.top) + '</span></div>' : '')
        + (lw.bg.tip ? '<div class="alert info"><span>🎯 <b>Tip voor volgende week:</b> ' + esc(lw.bg.tip) + '</span></div>' : '')
        + '</section>';
    }

    /* groei */
    h += '<section class="card stack"><div class="spread"><h2>Zo groei je</h2><span class="muted small">weekcijfer = sterren × 2</span></div>' + grafiek(sc.cijfers) + '</section>';
    var gr = groei(d);
    h += '<section class="card stack"><h2>Jouw vaardigheden</h2><p class="muted small">Het streepje is je eerste score, de balk je laatste. Groen = vooruitgang.</p><div>'
      + gr.map(function (g) {
        var dl = g.n > 1 ? (g.delta > 0 ? '<span class="up">▲ +' + g.delta + '</span>' : g.delta < 0 ? '<span class="down">▼ ' + g.delta + '</span>' : '<span class="muted small">=</span>') : '<span class="muted small">' + (g.laatst ? '★' + g.laatst : '–') + '</span>';
        return '<div class="skill" title="' + esc(g.k.o) + '"><span class="small"><b>' + esc(g.k.t) + '</b></span><div class="sbar"><i style="width:' + ((g.laatst || 0) / 5 * 100) + '%"></i>' + (g.eerste && g.n > 1 ? '<b style="left:calc(' + (g.eerste / 5 * 100) + '% - 2px)"></b>' : '') + '</div>' + dl + '</div>';
      }).join('') + '</div></section>';

    /* badges */
    h += '<section class="card stack"><div class="spread"><h2>Badges</h2><span class="chip gold">' + sc.badges.length + ' verdiend</span></div><div class="badges">'
      + alleBadges().map(function (b) { var on = sc.badges.indexOf(b.k) >= 0; return '<div class="bdg ' + (on ? 'on' : 'off') + '" title="' + esc(b.o) + '"><div class="ic">' + b.i + '</div><div class="t">' + esc(b.t) + '</div></div>'; }).join('')
      + '</div></section>';

    h += spelregels();
    return h;
  }

  function spelregels() {
    var X = G.XP;
    return '<details class="card"><summary><b>Spelregels: zo verdien je punten</b></summary><div class="stack" style="margin-top:12px">'
      + '<table><tr><th>Wat</th><th>XP</th></tr>'
      + '<tr><td>Missie gedaan én afgetekend door je begeleider</td><td>+' + X.taak + '</td></tr>'
      + '<tr><td>Onderwerp van de aftekenlijst afgetekend</td><td>+' + X.lijst + '</td></tr>'
      + '<tr><td>Weekchallenge gehaald (+ badge)</td><td>+' + X.challenge + '</td></tr>'
      + '<tr><td>Week ingeleverd en afgetekend</td><td>+' + X.week + '</td></tr>'
      + '<tr><td>Bonus: weekcijfer × ' + X.cijfer + ' (een 8 = +80)</td><td>tot +100</td></tr>'
      + '<tr><td>Gesprek met je praktijkopleider gehouden</td><td>+' + X.gesprek + '</td></tr>'
      + '<tr><td>Weekquiz 5/5 (één keer per week)</td><td>+' + X.quiz + '</td></tr>'
      + '<tr><td>Dienst-check ingevuld (telt zodra je begeleider een week aftekent)</td><td>+' + X.dienst + '</td></tr>'
      + '<tr><td>Werkproces op “beheerst”</td><td>+' + X.wp + '</td></tr></table>'
      + '<p class="small muted">Alles wat jij afvinkt, telt pas als je begeleider het controleert en aftekent. Tot die tijd staat het als “wacht op aftekenen” in je balk. Je weekcijfer komt van de sterren (1–5) die je begeleider elke week geeft op de 8 criteria: gemiddeld aantal sterren × 2.</p>'
      + '<p class="small muted">Levels: ' + G.LEVELS.map(function (l, i) { return (i + 1) + ' ' + l.t; }).join(' · ') + '</p>'
      + '</div></details>';
  }

  function grafiek(c, kaal) {
    if (!c.length) return '<p class="muted">Na je eerste afgetekende week verschijnt hier je lijn.</p>';
    var W0 = 640, H0 = 190, L = 30, R = 10, T = 12, B = 26;
    function x(n) { return L + (n - 1) / 19 * (W0 - L - R); }
    function y(v) { return T + (10 - v) / 9 * (H0 - T - B); }
    var g = '<svg viewBox="0 0 ' + W0 + ' ' + H0 + '" width="100%" role="img" aria-label="Weekcijfers">';
    [2, 4, 6, 8, 10].forEach(function (v) { g += '<line x1="' + L + '" x2="' + (W0 - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" font-size="11" text-anchor="end" fill="var(--muted)">' + v + '</text>'; });
    g += '<line x1="' + L + '" x2="' + (W0 - R) + '" y1="' + y(5.5) + '" y2="' + y(5.5) + '" stroke="var(--warn)" stroke-dasharray="4 4"/>';
    [1, 5, 10, 15, 20].forEach(function (n) { g += '<text x="' + x(n) + '" y="' + (H0 - 8) + '" font-size="11" text-anchor="middle" fill="var(--muted)">wk ' + n + '</text>'; });
    g += '<polyline fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" points="' + c.map(function (p) { return x(p.n) + ',' + y(p.c); }).join(' ') + '"/>';
    c.forEach(function (p) { g += '<circle cx="' + x(p.n) + '" cy="' + y(p.c) + '" r="5" fill="var(--surface)" stroke="var(--accent)" stroke-width="3"><title>Week ' + p.n + ': ' + dec(p.c) + '</title></circle>'; });
    var l = c[c.length - 1]; g += '<text x="' + x(l.n) + '" y="' + (y(l.c) - 10) + '" font-size="13" font-weight="700" text-anchor="middle" fill="var(--ink)">' + dec(l.c) + '</text>';
    g += '</svg>';
    var f = c[0];
    var msg = c.length > 1 ? (l.c > f.c ? '<p class="up">▲ ' + dec(l.c - f.c) + ' punt hoger dan week ' + f.n + '. Je wordt echt beter!</p>' : l.c < f.c ? '<p class="small muted">Iets lager dan in week ' + f.n + '. Bekijk de tip van je begeleider.</p>' : '<p class="small muted">Stabiel. Kies een vaardigheid om deze week op te focussen.</p>') : '';
    return g + (kaal ? '' : msg) + '<p class="small muted">Stippellijn = 5,5 (voldoende).</p>';
  }

  function kaartHtml(d) {
    var h = '<section class="card stack"><h2>Alle weken</h2><p class="muted small">Tik op een week. Elke week heeft een eigen badge die je verdient met de weekchallenge.</p>'
      + '<div class="legend"><span><i style="background:var(--good-bg)"></i>Afgetekend</span><span><i style="background:var(--warn-bg)"></i>Ingeleverd</span><span><i style="background:var(--' + (isBg() ? 'bad' : 'warn') + '-bg)"></i>' + (isBg() ? 'Achter op planning' : 'Inhalen') + '</span><span><i style="border:2px solid var(--accent)"></i>Nu</span></div></section>';
    G.FASES.forEach(function (f) {
      if (f.n === 0 && !isBg()) return;
      h += '<section class="card stack"><span class="sect">' + (f.n ? 'Fase ' + f.n + ' · ' : '') + esc(f.titel) + '</span><div class="map">';
      f.weken.forEach(function (n) {
        var st = status(d, n), wk = weekData(n), c = n && afgetekend(d, n) ? cijfer(d.w[n]) : null;
        var gotBadge = n && d.w && d.w[n] && d.w[n].afv;
        var gesp = G.GESPREKKEN.some(function (g) { return g.wk === n; });
        h += '<button class="wtile ' + st + (st === 'late' && !isBg() ? ' zacht' : '') + (n === huidigeWeek(d) && st !== 'done' ? ' now' : '') + (n && !gotBadge ? ' locked' : '') + '" data-act="week" data-v="' + n + '" title="' + esc(wk.titel) + '">'
          + (gesp ? '<span class="flag" title="Gesprek">💬</span>' : '')
          + '<span class="wn">' + (n ? 'week ' + n : 'start') + '</span><span class="ic">' + (n ? wk.badge.i : '🧳') + '</span>'
          + '<span class="gr">' + (c != null ? dec(c) : st === 'wait' ? '⏳' : st === 'late' ? '!' : '') + '</span></button>';
      });
      h += '</div></section>';
    });
    return h;
  }

  /* ---------- week ---------- */
  function tickHtml(kind, id, x, magS, magB, alleenBg) {
    var s = x && (x.s || x.b), b = x && x.b;
    var out = '<div class="checks">';
    if (!alleenBg) out += '<button class="tick' + (s ? ' on' : '') + '" data-act="tick" data-k="' + kind + '" data-id="' + id + '" data-w="s" aria-pressed="' + !!s + '" aria-label="Gedaan"' + (magS ? '' : ' disabled') + '>✓<small>gedaan</small></button>';
    out += '<button class="tick bg' + (b ? ' on' : '') + '" data-act="tick" data-k="' + kind + '" data-id="' + id + '" data-w="b" aria-pressed="' + !!b + '" aria-label="Afgetekend"' + (magB ? '' : ' disabled') + '>✓<small>afgetekend</small></button>';
    return out + '</div>';
  }

  function weekHtml(d, n) {
    n = Math.max(0, Math.min(20, n)); S.week = n;
    var wk = weekData(n), w = W(d, n), st = status(d, n), lock = afgetekend(d, n);
    var stLabel = { done: ['good', 'Afgetekend'], wait: ['warn', 'Ingeleverd'], late: isBg() ? ['bad', 'Achter op planning'] : ['warn', 'Inhalen'], now: ['acc', 'Deze week'], locked: ['', 'Nog niet begonnen'], open: ['', 'Open'] }[st];
    var h = '<section class="card stack"><div class="spread noprint"><button class="btn sm ghost" data-act="week" data-v="' + (n - 1) + '"' + (n <= (isBg() ? 0 : 1) ? ' disabled' : '') + '>‹ Vorige</button>'
      + '<button class="btn sm ghost" data-act="print">Afdrukken</button>'
      + '<button class="btn sm ghost" data-act="week" data-v="' + (n + 1) + '"' + (n >= 20 ? ' disabled' : '') + '>Volgende ›</button></div>'
      + '<div class="spread"><span class="sect">' + (n ? 'Fase ' + wk.fase + ' · ' + esc(G.FASES[wk.fase].titel) + ' · week ' + n : 'Week 0 · alleen voor de begeleider') + '</span><span class="chip ' + stLabel[0] + '">' + stLabel[1] + '</span></div>'
      + '<div class="row"><span style="font-size:38px">' + (n ? wk.badge.i : '🧳') + '</span><div style="flex:1;min-width:0"><h1>' + esc(wk.titel) + '</h1>'
      + (n && d.start ? '<p class="muted small">' + kort(weekStart(d, n)) + ' – ' + kort(weekEnd(d, n)) + '</p>' : '') + '</div></div>'
      + '<p><b>Doel:</b> ' + esc(wk.doel) + '</p>' + (wk.tempo ? '<p class="muted small"><b>Tempo:</b> ' + esc(wk.tempo) + '</p>' : '')
      + (wk.wp ? '<div class="row">' + wk.wp.map(function (c) { return '<span class="chip acc" title="' + esc(G.WP[c]) + '">' + c + '</span>'; }).join('') + '</div><p class="small muted">' + wk.wp.map(function (c) { return esc(G.WP[c]); }).join(' · ') + '</p>' : '')
      + (n ? '<p class="small muted">Elke week: uren van vorige week in Examenwerk/Eduarte · notitieboek bijhouden · aftekenlijst bijwerken</p>' : '')
      + '</section>';

    /* missies */
    var tl = n ? telling(d, n) : null;
    h += '<section class="card"><div class="spread" style="margin-bottom:12px"><h2>' + (n ? 'Missies' : 'Checklist voorbereiding') + '</h2>' + (tl ? '<span class="chip ' + (tl.af === tl.tot ? 'good' : '') + '">' + tl.af + '/' + tl.tot + ' afgetekend</span>' : '') + '</div>'
      + (n ? '<p class="small muted" style="margin-bottom:12px">Links vink jij af wat je gedaan hebt. Rechts tekent je begeleider af: dan krijg je de XP.</p>' : '')
      + '<div>';
    wk.taken.forEach(function (t) {
      var x = d.t && d.t[t.id];
      var alleenBg = wk.alleenBg || t.bg;
      var magS = !isBg() && !lock && !w.klaar && !(x && x.b);
      var magB = isBg() && !lock;
      h += '<div class="mis"><div class="body">' + (t.d ? '<div class="day">' + esc(t.d) + '</div>' : '')
        + '<div class="t">' + esc(t.t) + (n && !alleenBg ? '<span class="xp">+' + G.XP.taak + ' XP</span>' : '') + (t.bg ? ' <span class="chip">begeleider</span>' : '') + '</div>'
        + (t.x ? '<div class="x">' + esc(t.x) + '</div>' : '')
        + (G.BEWIJS[t.id] ? '<div class="klaar">🎯 Klaar als: ' + esc(G.BEWIJS[t.id]) + '</div>' : '')
        + (x && x.b ? '<div class="stamp">✓ Afgetekend door ' + esc(x.b.n) + ' · ' + kort(x.b.at) + '</div>' : x && x.s ? '<div class="stamp" style="color:var(--warn)">Gedaan · wacht op aftekenen</div>' : '')
        + '</div>' + tickHtml('t', t.id, x, magS, magB, alleenBg) + '</div>';
    });
    h += '</div></section>';

    if (!n) return h;

    /* aftekenlijst van deze week */
    var lijst = G.LIJST.filter(function (a) { return a.wk === n; });
    if (lijst.length) {
      h += '<section class="card"><div class="spread" style="margin-bottom:12px"><h2>Aftekenlijst</h2><span class="chip">uitgelegd én kan ik zelf</span></div><div>';
      lijst.forEach(function (a) { h += lijstRij(d, a, lock); });
      h += '</div></section>';
    }

    /* challenge */
    h += '<section class="card stack" style="border:2px dashed var(--gold)"><div class="spread"><span class="sect">Weekchallenge · +' + G.XP.challenge + ' XP + badge</span>' + (w.afv ? '<span class="chip good">Gehaald</span>' : '<span class="chip gold">' + wk.badge.i + ' ' + esc(wk.badge.t) + '</span>') + '</div>'
      + '<p style="font-size:16px"><b>' + esc(wk.challenge) + '</b></p>'
      + (w.afv ? '<p class="small" style="color:var(--good)">✓ Bevestigd door ' + esc(w.afv.n) + ' · ' + kort(w.afv.at) + '</p>' : '<p class="small muted">Alleen de begeleider kan de challenge bevestigen.</p>')
      + (isBg() && !lock ? '<div class="row"><button class="btn ' + (w.afv ? '' : 'good') + '" data-act="afv" data-v="' + n + '">' + (w.afv ? 'Challenge terugzetten' : 'Challenge gehaald ✓') + '</button></div>' : '')
      + '</section>';

    h += quizKaart(d, n);

    /* gesprek */
    var gs = G.GESPREKKEN.filter(function (g) { return g.wk === n; })[0];
    if (gs) h += gesprekKaart(d, gs);

    /* weekcheck stagiair */
    var magIn = !isBg() && !w.klaar && !lock;
    h += '<section class="card stack"><div class="spread"><h2>Weekcheck van ' + esc(d.naam) + '</h2>' + (w.klaar ? '<span class="chip warn">Ingeleverd ' + kort(w.klaar) + '</span>' : '') + '</div>'
      + '<div class="grid2"><div class="field"><label for="f-uren">Gewerkte uren deze week</label><input class="input num" id="f-uren" type="number" min="0" max="80" step="0.5" inputmode="decimal" data-f="w.' + n + '.uren" value="' + esc(w.uren || '') + '"' + (magIn ? '' : ' disabled') + '></div>'
      + '<div class="stack" style="gap:6px;justify-content:flex-end">'
      + chk('w.' + n + '.examenwerk', w.examenwerk, 'Uren van vorige week staan in Examenwerk/Eduarte', magIn)
      + chk('w.' + n + '.notitie', w.notitie, 'Notitieboek bijgewerkt', magIn) + '</div></div>'
      + area('w.' + n + '.refl.goed', (w.refl || {}).goed, 'Wat ging er goed deze week?', magIn)
      + area('w.' + n + '.refl.lastig', (w.refl || {}).lastig, 'Wat vond je lastig?', magIn)
      + area('w.' + n + '.refl.oefen', (w.refl || {}).oefen, 'Wat wil je volgende week oefenen?', magIn)
      + zelfHtml(d, n, magIn) + dienstSamenvatting(d, n)
      + (!isBg() && !lock ? (w.klaar ? '<button class="btn" data-act="inleveren" data-v="' + n + '">Terughalen om aan te passen</button>' : '<div id="inlever-blok" class="stack" data-w="' + n + '">' + inleverKnop(d, n) + '</div>') : '')
      + (isBg() && !w.klaar && !lock ? '<p class="small muted">De stagiair heeft deze week nog niet ingeleverd. Je kunt wel al beoordelen.</p>' : '')
      + '</section>';

    /* beoordeling */
    h += beoordelingHtml(d, n);
    return h;
  }

  /* de stagiair beoordeelt zichzelf op dezelfde criteria als de begeleider */
  function zelfHtml(d, n, mag) {
    var w = W(d, n), z = w.zelf || {};
    var h = '<div class="stack" style="gap:0"><span class="sect">Hoe vind je zelf dat het ging?</span><p class="small muted">Geef jezelf eerlijk sterren. Daarna zie je wat je begeleider vond.</p>';
    weekCriteria(n).forEach(function (k) {
      var v = z[k.k] || 0;
      h += '<div class="crit"><div style="flex:1;min-width:160px"><b>' + esc(k.t) + '</b><div class="small muted">' + esc(k.o) + '</div></div><div class="stars">';
      for (var s = 1; s <= 5; s++) h += '<button class="' + (s <= v ? 'on' : '') + '" data-act="zelf" data-w="' + n + '" data-k="' + k.k + '" data-v="' + s + '" title="' + G.STERREN[s] + '"' + (mag ? '' : ' disabled') + '>★</button>';
      h += '</div></div>';
    });
    return h + '</div>';
  }
  function dienstSamenvatting(d, n) {
    if (!d.start) return '';
    var van = weekStart(d, n), tot = weekEnd(d, n), l = diensten(d).filter(function (x) { return x.klaar && x.datum >= van && x.datum <= tot; });
    if (!l.length) return '<p class="small muted">Nog geen dienst-checks in deze week.</p>';
    var u = 0; l.forEach(function (x) { u += upsTotaal(x); });
    return '<p class="small">🛎️ ' + l.length + ' dienst-checks deze week · ' + u + ' upsells · ' + l.map(function (x) { return x.mood ? G.MOOD[x.mood - 1] : ''; }).join(' ') + '</p>';
  }
  /* inleveren kan pas als de stagiair alles van deze week heeft gedaan en afgevinkt */
  function inleverKnop(d, n) {
    var open = inleverOpen(d, n);
    if (!open.length) return '<div class="alert good"><span>✅ Alles gedaan en afgevinkt. Je kunt je week inleveren.</span></div><button class="btn primary" data-act="inleveren" data-v="' + n + '">Week inleveren bij begeleider</button>';
    return '<div class="inlever"><b>Nog te doen voordat je kunt inleveren:</b><ul>' + open.map(function (o) { return '<li>' + esc(o.t) + (o.x ? '<br><small class="muted">' + esc(o.x) + '</small>' : '') + '</li>'; }).join('') + '</ul></div>'
      + '<button class="btn primary" disabled>Week inleveren bij begeleider</button>';
  }
  function inleverOpen(d, n) {
    var w = W(d, n), r = [], refl = w.refl || {};
    var mis = weekData(n).taken.filter(function (t) { if (t.bg) return false; var x = d.t && d.t[t.id]; return !(x && (x.s || x.b)); });
    if (mis.length) r.push({ t: mis.length + (mis.length === 1 ? ' missie' : ' missies') + ' nog niet afgevinkt', x: mis.map(function (t) { return t.t; }).join(', ') });
    var lst = G.LIJST.filter(function (a) { if (a.wk !== n) return false; var x = d.a && d.a[a.id]; return !(x && (x.s || x.b)); });
    if (lst.length) r.push({ t: lst.length + (lst.length === 1 ? ' onderwerp' : ' onderwerpen') + ' van de aftekenlijst nog niet afgevinkt', x: lst.map(function (a) { return a.t; }).join(', ') });
    if (!(parseFloat(w.uren) > 0)) r.push({ t: 'Gewerkte uren invullen' });
    if (!w.examenwerk) r.push({ t: 'Uren in Examenwerk/Eduarte zetten en afvinken' });
    if (!w.notitie) r.push({ t: 'Notitieboek bijwerken en afvinken' });
    if (!refl.goed || !refl.lastig || !refl.oefen) r.push({ t: 'Reflectie invullen (alle drie de vragen)' });
    if (weekCriteria(n).some(function (k) { return !(w.zelf && w.zelf[k.k]); })) r.push({ t: 'Jezelf sterren geven bij “Hoe vind je zelf dat het ging?”' });
    return r;
  }
  function chk(path, val, label, mag) { return '<label class="small" style="display:flex;align-items:center;gap:8px;min-height:34px"><input type="checkbox" data-f="' + path + '"' + (val ? ' checked' : '') + (mag ? '' : ' disabled') + ' style="width:22px;height:22px;flex:none"><span>' + esc(label) + '</span></label>'; }
  function area(path, val, label, mag) { var id = 'f-' + path.replace(/\./g, '-'); return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><textarea class="input" id="' + id + '" data-f="' + path + '"' + (mag ? '' : ' disabled') + '>' + esc(val || '') + '</textarea></div>'; }

  function beoordelingHtml(d, n) {
    var w = W(d, n), bg = w.bg || {}, lock = !!bg.at, c = cijfer(w);
    var vorige = null; for (var i = n - 1; i >= 1; i--) if (afgetekend(d, i)) { vorige = d.w[i].bg.crit; break; }
    var crits = weekCriteria(n), focus = crits.length < G.CRITERIA.length;
    if (S.alle8 === n || (bg.crit && G.CRITERIA.some(function (k) { return bg.crit[k.k] && crits.indexOf(k) < 0; }))) crits = G.CRITERIA;
    var zelf = w.zelf || {};
    if (!isBg() && !lock) return '<section class="card stack"><h2>Beoordeling</h2><p class="muted">Je begeleider geeft na het inleveren sterren op ' + (focus ? 'de 3 focuspunten van deze week' : 'alle 8 criteria') + ', een top en een tip. Daarna zie je hier je weekcijfer en hoe jouw zelfbeeld zich verhoudt tot dat van je begeleider.</p></section>';
    var mag = isBg() && !lock, cls = c == null ? '' : c >= 7 ? 'g-good' : c >= 5.5 ? 'g-warn' : 'g-bad';
    var h = '<section class="card stack"><div class="spread"><h2>Beoordeling begeleider</h2>' + (lock ? '<span class="chip good">Afgetekend door ' + esc(bg.n) + ' · ' + kort(bg.at) + '</span>' : '') + '</div>'
      + '<div class="row" style="gap:16px"><div class="grade ' + cls + ' num">' + dec(c) + '</div><div class="small muted">weekcijfer<br>(gemiddeld aantal sterren × 2)</div></div>'
      + (focus && crits !== G.CRITERIA ? '<p class="small muted">Snelle week: 3 focuspunten. ' + (mag ? '<button class="btn ghost sm" data-act="alle8" data-v="' + n + '">Alle 8 criteria beoordelen</button>' : '') + '</p>' : '');
    var zv = zelfVsBg(d, n);
    if (zv && (lock || isBg())) { var dif = zv.zelf - zv.bg; h += '<div class="alert ' + (Math.abs(dif) <= 0.5 ? 'good' : 'info') + '"><span>🪞 Zelfbeeld ★' + dec(zv.zelf) + ' · begeleider ★' + dec(zv.bg) + ' – ' + (Math.abs(dif) <= 0.5 ? 'jullie zien het hetzelfde. Sterk!' : dif > 0 ? 'je bent wat positiever over jezelf dan je begeleider. Vraag waarom.' : 'je bent strenger voor jezelf dan nodig. Je doet het beter dan je denkt!') + '</span></div>'; }
    h += '<div>';
    crits.forEach(function (k) {
      var v = (bg.crit || {})[k.k] || 0, pv = vorige && vorige[k.k], zs = zelf[k.k];
      h += '<div class="crit"><div style="flex:1;min-width:180px"><b>' + esc(k.t) + '</b><div class="small muted">' + esc(k.o) + '</div>'
        + '<div class="small">' + (zs ? 'zelf ★' + zs : '') + (zs && pv ? ' · ' : '') + (pv ? 'vorige keer ★' + pv + (v ? (v > pv ? ' <span class="up">▲</span>' : v < pv ? ' <span class="down">▼</span>' : '') : '') : '') + '</div></div>'
        + '<div class="stars" role="radiogroup" aria-label="' + esc(k.t) + '">';
      for (var s = 1; s <= 5; s++) h += '<button class="' + (s <= v ? 'on' : '') + '" data-act="ster" data-w="' + n + '" data-k="' + k.k + '" data-v="' + s + '" role="radio" aria-checked="' + (s === v) + '" title="' + G.STERREN[s] + '"' + (mag ? '' : ' disabled') + '>★</button>';
      h += '</div></div>';
    });
    h += '</div>'
      + area('w.' + n + '.bg.top', bg.top, '👍 Top: wat ging er goed?', mag)
      + area('w.' + n + '.bg.tip', bg.tip, '🎯 Tip: waar focus je volgende week op?', mag)
      + chk('w.' + n + '.bg.urenOk', bg.urenOk, 'Uren deze week gecontroleerd en goedgekeurd (' + (w.uren || 0) + ' uur)', mag);
    if (isBg()) h += lock ? '<button class="btn" data-act="heropen" data-v="' + n + '">Heropenen</button>' : '<button class="btn good" data-act="aftekenen" data-v="' + n + '">Week ' + n + ' aftekenen</button>';
    return h + '</section>';
  }

  function lijstRij(d, a, lock) {
    var x = d.a && d.a[a.id];
    return '<div class="mis"><div class="body"><div class="t">' + esc(a.t) + '<span class="xp">+' + G.XP.lijst + ' XP</span></div>'
      + (x && x.b ? '<div class="stamp">✓ Uitgelegd door ' + esc(x.b.n) + ' · ' + kort(x.b.at) + '</div>' : x && x.s ? '<div class="stamp" style="color:var(--warn)">Kan ik zelf · wacht op paraaf</div>' : '')
      + '</div>' + tickHtml('a', a.id, x, !isBg() && !lock && !(d.w && d.w[a.wk] && d.w[a.wk].klaar) && !(x && x.b), isBg() && !lock, false) + '</div>';
  }

  function lijstHtml(d) {
    var af = G.LIJST.filter(function (a) { return d.a && d.a[a.id] && d.a[a.id].b; }).length;
    var h = '<section class="card stack"><div class="spread"><h2>Aftekenlijst</h2><span class="chip ' + (af === G.LIJST.length ? 'good' : '') + '">' + af + ' / ' + G.LIJST.length + '</span></div>'
      + '<div class="pbar good"><i style="width:' + af / G.LIJST.length * 100 + '%"></i></div>'
      + '<p class="small muted">Een onderwerp wordt afgetekend zodra het is uitgelegd en je het zelf kunt. Na afloop bewaren in het stagedossier.</p></section>';
    var wk = null;
    G.LIJST.forEach(function (a) {
      if (a.wkLabel !== wk) { if (wk !== null) h += '</div></section>'; wk = a.wkLabel; h += '<section class="card"><span class="sect">Week ' + esc(wk) + '</span><div style="margin-top:10px">'; }
      h += lijstRij(d, a, false);
    });
    return h + '</div></section>';
  }

  function gesprekKaart(d, g) {
    d.g = d.g || {}; var x = d.g[g.wk] || {}, mag = isBg();
    var refl = g.wk >= 2;
    var h = '<section class="card stack"><div class="spread"><h2>💬 ' + esc(g.t) + '</h2><span class="chip ' + (x.held ? 'good' : '') + '">' + (x.held ? 'Gehouden' + (x.datum ? ' · ' + kort(x.datum) : '') : 'Week ' + g.wk + ' · ' + g.min + ' min') + '</span></div>'
      + '<p class="small muted">' + esc(g.o) + '</p>';
    if (refl) {
      h += '<div class="stack"><span class="sect">Reflectievragen · vul je vooraf in</span>';
      G.REFLECTIE.forEach(function (q, i) { h += area('g.' + g.wk + '.r' + i, x['r' + i], q, !isBg() && !x.held); });
      h += '</div>';
    }
    h += '<div class="grid2"><div class="field"><label for="gd' + g.wk + '">Datum gesprek</label><input class="input" type="date" id="gd' + g.wk + '" data-f="g.' + g.wk + '.datum" value="' + esc(x.datum || (d.start ? weekEnd(d, g.wk) : '')) + '"' + (mag ? '' : ' disabled') + '></div></div>'
      + area('g.' + g.wk + '.notities', x.notities, 'Afspraken en notities', mag)
      + (mag ? '<button class="btn ' + (x.held ? '' : 'good') + '" data-act="gehouden" data-v="' + g.wk + '">' + (x.held ? 'Toch niet gehouden' : 'Gesprek gehouden ✓ (+' + G.XP.gesprek + ' XP)') + '</button>' : '')
      + '</section>';
    return h;
  }

  function gesprekHtml(d) {
    var h = '<section class="card stack"><h2>Gesprekken</h2><p class="muted small">Acht vaste gesprekken met de praktijkopleider (' + esc(d.bg1 || d.bgNaam || 'de begeleider') + (d.bg2 ? ' en/of ' + esc(d.bg2) : '') + '), naast de stagebezoeken van school.</p><table><tr><th>Week</th><th>Gesprek</th><th>Duur</th><th>Status</th></tr>'
      + G.GESPREKKEN.map(function (g) { var x = d.g && d.g[g.wk]; return '<tr><td>' + g.wk + '</td><td><button class="btn ghost sm" data-act="week" data-v="' + g.wk + '">' + esc(g.t) + '</button></td><td>' + g.min + ' min</td><td>' + (x && x.held ? '<span class="chip good">✓ ' + kort(x.datum || '') + '</span>' : '<span class="chip">open</span>') + '</td></tr>'; }).join('')
      + '</table></section>';
    h += '<section class="card stack"><h2>Leerdoelen</h2>' + area('leerdoelen', d.leerdoelen, 'Leerdoelen van school en hotel (vastgelegd in het eindgesprek van week 4)', isBg()) + '</section>';
    return h;
  }

  /* ---------- weekquiz ---------- */
  function quizVragen(n) {
    var eigen = G.QUIZ[n], pool = [];
    if (eigen) pool = eigen.slice();
    else Object.keys(G.QUIZ).forEach(function (k) { if (+k < n || n < 2) pool = pool.concat(G.QUIZ[k]); });
    pool = schud(pool).slice(0, 5);
    return pool.map(function (q) {
      var opts = q[1].map(function (t, i) { return { t: t, goed: i === q[2] }; });
      return { v: q[0], opts: schud(opts), uitleg: q[3] };
    });
  }
  function schud(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function quizKaart(d, n) {
    var q = (d.q && d.q[n]) || {}, eigen = !!G.QUIZ[n];
    return '<section class="card stack quizcard"><div class="spread"><span class="sect">' + (eigen ? 'Weekquiz' : 'Herhalingsquiz') + ' · 5 vragen · +' + G.XP.quiz + ' XP bij 5/5</span>'
      + (q.best != null ? '<span class="chip ' + (q.best === 5 ? 'good' : 'warn') + '">Beste score ' + q.best + '/5</span>' : '<span class="chip">Nog niet gedaan</span>') + '</div>'
      + '<p>' + (eigen ? 'Test of je de stof van deze week kent. Je mag hem zo vaak doen als je wilt.' : 'Deze week geen nieuwe stof: 5 willekeurige vragen uit de vorige weken.') + '</p>'
      + (isBg() ? '<p class="small muted">' + (q.pogingen ? q.pogingen + (q.pogingen === 1 ? ' poging' : ' pogingen') : 'Nog niet gemaakt') + '</p>' : '<button class="btn primary" data-act="quiz" data-v="' + n + '">' + (q.best != null ? 'Opnieuw doen' : 'Start quiz') + '</button>')
      + '</section>';
  }
  function quizToon() {
    var Q = S.quiz, v = Q.qs[Q.i];
    if (Q.i >= Q.qs.length) {
      var d = D(), q = (d.q = d.q || {})[Q.n] || (d.q[Q.n] = {}), eerste100 = Q.goed === 5 && q.best !== 5;
      q.best = Math.max(q.best || 0, Q.goed); q.pogingen = (q.pogingen || 0) + 1; q.at = now(); save();
      modal('<div class="celebrate stack"><div class="big">' + (Q.goed === 5 ? '🏆' : Q.goed >= 3 ? '👏' : '💪') + '</div><h2>' + Q.goed + ' van de 5 goed</h2>'
        + '<p class="muted">' + (Q.goed === 5 ? (eerste100 ? 'Perfect! +' + G.XP.quiz + ' XP.' : 'Weer perfect!') : Q.goed >= 3 ? 'Goed bezig. Probeer het nog een keer voor 5/5.' : 'Lees het spiekbriefje en probeer het opnieuw.') + '</p>'
        + '<div class="row" style="justify-content:center"><button class="btn primary" data-act="quiz" data-v="' + Q.n + '">Opnieuw</button><button class="btn" data-act="quiz-dicht">Klaar</button></div></div>');
      if (Q.goed === 5) confetti();
      return;
    }
    var h = '<div class="spread"><span class="sect">Vraag ' + (Q.i + 1) + ' van ' + Q.qs.length + '</span><span class="chip">' + Q.goed + ' goed</span></div>'
      + '<div class="pbar"><i style="width:' + Q.i / Q.qs.length * 100 + '%"></i></div><h2>' + esc(v.v) + '</h2><div class="stack">';
    v.opts.forEach(function (o, i) {
      var cls = Q.keuze == null ? '' : o.goed ? ' goed' : Q.keuze === i ? ' fout' : ' uit';
      h += '<button class="antw' + cls + '" data-act="quiz-antw" data-v="' + i + '"' + (Q.keuze != null ? ' disabled' : '') + '>' + esc(o.t) + '</button>';
    });
    h += '</div>';
    if (Q.keuze != null) h += '<div class="alert ' + (v.opts[Q.keuze].goed ? 'good' : 'info') + '"><span>' + (v.opts[Q.keuze].goed ? '✅ Goed! ' : '💡 ') + esc(v.uitleg) + '</span></div><button class="btn primary" data-act="quiz-volgende">' + (Q.i + 1 < Q.qs.length ? 'Volgende vraag' : 'Uitslag') + '</button>';
    else h += '<button class="btn ghost" data-act="quiz-dicht">Stoppen</button>';
    modal(h);
  }

  /* ---------- leren: spiekbriefje en flashcards ---------- */
  function lerenHtml(d) {
    var cur = Math.max(1, huidigeWeek(d)), fc = d.fc || {}, ken = G.FLASH.filter(function (f) { return fc[f.id] === 'ken'; }).length;
    var stapel = G.FLASH.filter(function (f) { return fc[f.id] !== 'ken'; });
    if (!stapel.length) stapel = G.FLASH;
    S.fc = S.fc || { i: 0, om: false };
    var kaart = stapel[S.fc.i % stapel.length];
    var h = quizKaart(d, cur);
    h += '<section class="card stack"><div class="spread"><h2>🃏 Flashcards</h2><span class="chip ' + (ken === G.FLASH.length ? 'good' : 'acc') + '">' + ken + '/' + G.FLASH.length + ' ken ik</span></div>'
      + '<div class="pbar good"><i style="width:' + ken / G.FLASH.length * 100 + '%"></i></div>'
      + '<button class="flash' + (S.fc.om ? ' om' : '') + '" data-act="fc-draai"><span class="sect">' + esc(kaart.g) + '</span><b>' + esc(S.fc.om ? kaart.a : kaart.v) + '</b><span class="small muted">' + (S.fc.om ? '' : 'Weet je het? Zeg het hardop en tik om te draaien') + '</span></button>'
      + (isBg() ? '' : S.fc.om ? '<div class="row" style="justify-content:center"><button class="btn" data-act="fc" data-v="oefen" data-id="' + kaart.id + '">🔁 Nog oefenen</button><button class="btn good" data-act="fc" data-v="ken" data-id="' + kaart.id + '">✅ Ken ik</button></div>' : '')
      + '</section>';
    h += '<section class="card stack"><h2>📚 Spiekbriefje</h2><p class="small muted">Alles wat je aan de receptie moet weten, op één plek.</p>';
    var g = null;
    G.FLASH.forEach(function (f) {
      if (f.g !== g) { g = f.g; h += '<span class="sect" style="margin-top:6px">' + esc(g) + '</span>'; }
      h += '<details class="spiek"><summary>' + esc(f.v) + (fc[f.id] === 'ken' ? ' <span class="chip good">ken ik</span>' : '') + '</summary><p>' + esc(f.a) + '</p></details>';
    });
    return h + '</section>';
  }

  /* ---------- dienst-check en upsell-teller ---------- */
  function dienstHtml(d) {
    var lijst = diensten(d), rec = 0; lijst.forEach(function (x) { rec = Math.max(rec, upsTotaal(x)); });
    var h = '';
    if (!isBg()) {
      var dt = S.dienstDatum || today(), x = (d.dienst && d.dienst[dt]) || {}, tot = upsTotaal(x), klaar = !!x.klaar;
      h += '<section class="card stack"><div class="spread"><h2>🛎️ Dienst-check</h2><input class="input" type="date" data-act-datum="1" value="' + dt + '" max="' + today() + '" style="width:auto;min-height:38px"></div>'
        + '<p class="small muted">Tel tijdens je dienst wat je verkoopt. Na je dienst: hoe ging het, en wat heb je geleerd? Kost 30 seconden.</p>'
        + '<div class="spread"><span class="sect">Upsell-teller</span><span class="chip gold">' + tot + ' vandaag · record ' + rec + '</span></div>'
        + (tot && tot >= rec && rec > 0 ? '<div class="alert good"><span>🏅 Nieuw record! ' + tot + ' upsells in één dienst.</span></div>' : rec && tot < rec ? '<p class="small muted">Nog ' + (rec - tot + 1) + ' voor een nieuw record.</p>' : '')
        + '<div class="ups">' + G.UPSELL.map(function (u) { var v = (x.ups && x.ups[u.k]) || 0; return '<div class="upsk"><button class="upsplus" data-act="ups" data-k="' + u.k + '" data-v="1"' + (klaar ? ' disabled' : '') + '><span>' + u.i + '</span><b class="num">' + v + '</b><small>' + esc(u.t) + '</small></button><button class="upsmin" data-act="ups" data-k="' + u.k + '" data-v="-1" aria-label="Eén minder ' + esc(u.t) + '"' + (klaar || !v ? ' disabled' : '') + '>−</button></div>'; }).join('') + '</div>'
        + '<span class="sect">Hoe ging je dienst?</span><div class="mood">' + G.MOOD.map(function (m, i) { return '<button data-act="mood" data-v="' + (i + 1) + '" class="' + (x.mood === i + 1 ? 'on' : '') + '"' + (klaar ? ' disabled' : '') + '>' + m + '</button>'; }).join('') + '</div>'
        + area('dienst.' + dt + '.geleerd', x.geleerd, 'Wat heb je vandaag geleerd?', !klaar)
        + (klaar ? '<div class="row"><span class="chip good">✓ Dienst afgesloten</span><button class="btn sm ghost" data-act="dienst-klaar">Aanpassen</button></div>' : '<button class="btn primary" data-act="dienst-klaar">Dienst afsluiten ✓ (+' + G.XP.dienst + ' XP)</button>')
        + '</section>';
    }
    var laatste = lijst.filter(function (x) { return x.klaar; }).slice(-12);
    h += '<section class="card stack"><div class="spread"><h2>' + (isBg() ? 'Diensten van ' + esc(d.naam) : 'Mijn diensten') + '</h2><span class="chip">' + lijst.filter(function (x) { return x.klaar; }).length + ' dienst-checks</span></div>';
    if (!laatste.length) return h + '<p class="muted">Nog geen diensten afgesloten.</p></section>';
    var max = Math.max(1, rec);
    h += '<div class="bars" aria-label="Upsells per dienst">' + laatste.map(function (x) { var t = upsTotaal(x); return '<div title="' + kort(x.datum) + ': ' + t + ' upsells"><i style="height:' + (t / max * 100) + '%"></i><b class="num">' + t + '</b><small>' + kort(x.datum).split(' ')[0] + '</small></div>'; }).join('') + '</div>'
      + '<p class="small muted">Upsells per dienst (laatste ' + laatste.length + ')</p><table><tr><th>Datum</th><th></th><th>Upsells</th><th>Geleerd</th></tr>'
      + laatste.slice().reverse().map(function (x) { return '<tr><td>' + kort(x.datum) + '</td><td>' + (x.mood ? G.MOOD[x.mood - 1] : '') + '</td><td class="num">' + upsTotaal(x) + '</td><td class="small">' + esc(x.geleerd || '') + '</td></tr>'; }).join('')
      + '</table></section>';
    return h;
  }

  /* ---------- werkprocessen-map ---------- */
  var KERN = { 'B1-K1': 'Treedt op als aanspreekpunt voor klanten/gasten', 'B1-K2': 'Voert administratieve en financiële processen uit', 'P4-K1': 'Realiseert commercieel aanbod', 'P4-K3': 'Voert beheerstaken uit' };
  var NIVEAU = [['', 'Nog niet'], ['warn', 'In ontwikkeling'], ['good', 'Beheerst']];
  function wpWeken(c) { var r = []; G.WEKEN.forEach(function (w) { if (w.wp && w.wp.indexOf(c) >= 0) r.push(w.n); }); return r; }
  function wpHtml(d) {
    var sc = score(d), tot = Object.keys(G.WP).length;
    var h = '<section class="card stack"><div class="spread"><h2>🗂️ Werkprocessen</h2><span class="chip ' + (sc.wpOk === tot ? 'good' : 'acc') + '">' + sc.wpOk + '/' + tot + ' beheerst</span></div>'
      + '<div class="pbar good"><i style="width:' + sc.wpOk / tot * 100 + '%"></i></div>'
      + '<p class="small muted">Hierop beoordeelt school je stage. Verzamel per werkproces bewijs: wat heb je gedaan, wanneer, en hoe ging het? De begeleider zet het niveau. Beheerst = +' + G.XP.wp + ' XP.</p></section>';
    var kern = null;
    Object.keys(G.WP).forEach(function (c) {
      var k = c.slice(0, 5);
      if (k !== kern) { if (kern) h += '</section>'; kern = k; h += '<section class="card stack"><span class="sect">' + k + ' · ' + esc(KERN[k]) + '</span>'; }
      var x = (d.wp && d.wp[c]) || {}, niv = x.niveau || 0, bew = x.bewijs || [], weken = wpWeken(c);
      var auto = weken.filter(function (n) { return afgetekend(d, n); });
      h += '<details class="wp"' + (S.wpOpen === c ? ' open' : '') + ' data-wp="' + c + '"><summary><span class="wp-c">' + c.slice(6) + '</span><span class="wp-t">' + esc(G.WP[c]) + '</span><span class="chip ' + NIVEAU[niv][0] + '">' + NIVEAU[niv][1] + '</span><span class="small muted">' + bew.length + ' bewijs</span></summary><div class="stack" style="padding:10px 0 4px">'
        + '<p class="small muted">Focusweken: ' + (weken.length ? weken.map(function (n) { return '<button class="btn ghost sm" data-act="week" data-v="' + n + '">wk ' + n + '</button>'; }).join(' ') : '–') + '</p>'
        + (auto.length ? '<div class="alert good"><span>Automatisch bewijs: ' + auto.map(function (n) { return 'week ' + n + ' afgetekend (cijfer ' + dec(cijfer(d.w[n])) + ')'; }).join(', ') + '</span></div>' : '')
        + bew.map(function (b, i) { return '<div class="bewijs"><span>' + esc(b.t) + '<br><small class="muted">' + kort(b.at) + '</small></span>' + (!isBg() && niv < 2 ? '<button class="btn sm ghost" data-act="wp-weg" data-k="' + c + '" data-v="' + i + '" aria-label="Verwijderen">×</button>' : '') + '</div>'; }).join('')
        + (!isBg() && niv < 2 ? '<div class="field"><label for="wpb-' + c + '">Bewijs toevoegen</label><textarea class="input" id="wpb-' + c + '" placeholder="Bijv. 12 nov: walk-in zelf ingecheckt, inclusief borg en tips over Rotterdam"></textarea></div><button class="btn sm" data-act="wp-bewijs" data-k="' + c + '">+ Toevoegen</button>' : '')
        + (isBg() ? '<div class="row">' + NIVEAU.map(function (nv, i) { return '<button class="btn sm' + (niv === i ? ' primary' : '') + '" data-act="wp-niveau" data-k="' + c + '" data-v="' + i + '">' + nv[1] + '</button>'; }).join('') + '</div>' + (x.n ? '<p class="small muted">Niveau gezet door ' + esc(x.n) + ' · ' + kort(x.at) + '</p>' : '') : '')
        + '</div></details>';
    });
    return h + '</section>';
  }

  /* ---------- eindrapport (afdrukken of opslaan als pdf) ---------- */
  function rapportHtml(d) {
    var sc = score(d), gr = groei(d), af = 0, som = 0;
    sc.cijfers.forEach(function (c) { som += c.c; }); for (var n = 1; n <= 20; n++) if (afgetekend(d, n)) af++;
    var zv = [], zz = 0, zb = 0; for (n = 1; n <= 20; n++) { var z = afgetekend(d, n) && zelfVsBg(d, n); if (z) { zv.push(z); zz += z.zelf; zb += z.bg; } }
    var lijstAf = G.LIJST.filter(function (a) { return d.a && d.a[a.id] && d.a[a.id].b; }).length;
    var h = '<div class="row noprint"><button class="btn primary" data-act="print">Afdrukken of opslaan als pdf</button><button class="btn ghost" data-act="nav" data-v="dossier">‹ Terug naar dossier</button></div>'
      + '<section class="card stack rapport"><div class="spread"><div><span class="sect">Stagerapport Front Office · FLOATS Hotel Rotterdam</span><h1>' + esc(d.naam) + '</h1><p class="muted">' + esc(d.school || '') + (d.start ? ' · start ' + kort(d.start) + ' ' + d.start.slice(0, 4) : '') + ' · praktijkopleider ' + esc(d.bg1 || '') + '</p></div><div class="small muted">Gemaakt op ' + kort(today()) + ' ' + today().slice(0, 4) + '</div></div>'
      + '<table><tr><th>Uren goedgekeurd</th><th>Weken afgetekend</th><th>Gemiddeld cijfer</th><th>Werkprocessen beheerst</th><th>Aftekenlijst</th></tr><tr><td class="num">' + sc.uren + ' / 800</td><td class="num">' + af + ' / 20</td><td class="num">' + (sc.cijfers.length ? dec(som / sc.cijfers.length) : '–') + '</td><td class="num">' + sc.wpOk + ' / 16</td><td class="num">' + lijstAf + ' / 39</td></tr></table>'
      + '<h3>Weekcijfers</h3>' + grafiek(sc.cijfers, true)
      + '<h3>Ontwikkeling per criterium</h3><table><tr><th>Criterium</th><th>Eerste</th><th>Laatste</th><th>Groei</th></tr>' + gr.map(function (g) { return '<tr><td>' + esc(g.k.t) + '</td><td>' + (g.eerste ? '★' + g.eerste : '–') + '</td><td>' + (g.laatst ? '★' + g.laatst : '–') + '</td><td>' + (g.n > 1 ? (g.delta > 0 ? '+' : '') + g.delta : '–') + '</td></tr>'; }).join('') + '</table>'
      + (zv.length ? '<p class="small">Zelfbeeld: gemiddeld ★' + dec(zz / zv.length) + ' (stagiair) tegenover ★' + dec(zb / zv.length) + ' (begeleider), over ' + zv.length + ' weken.</p>' : '')
      + '<h3>Werkprocessen</h3><table><tr><th>Werkproces</th><th>Niveau</th><th>Bewijs</th></tr>' + Object.keys(G.WP).map(function (c) { var x = (d.wp && d.wp[c]) || {}; return '<tr><td>' + c + ' ' + esc(G.WP[c]) + '</td><td>' + NIVEAU[x.niveau || 0][1] + '</td><td class="small">' + (x.bewijs || []).map(function (b) { return esc(b.t); }).join('<br>') + '</td></tr>'; }).join('') + '</table>'
      + '<h3>Gesprekken</h3><table><tr><th>Week</th><th>Gesprek</th><th>Datum</th><th>Afspraken</th></tr>' + G.GESPREKKEN.map(function (g) { var x = (d.g && d.g[g.wk]) || {}; return '<tr><td>' + g.wk + '</td><td>' + esc(g.t) + '</td><td>' + (x.held ? kort(x.datum || '') : 'open') + '</td><td class="small">' + esc(x.notities || '') + '</td></tr>'; }).join('') + '</table>'
      + (d.leerdoelen ? '<h3>Leerdoelen</h3><p>' + esc(d.leerdoelen) + '</p>' : '')
      + '<h3>Overig</h3><p class="small">' + sc.badges.length + ' badges · level ' + sc.level + ' (' + esc(sc.levelNaam) + ') · ' + sc.quiz100 + ' weekquizzen 5/5 · ' + diensten(d).filter(function (x) { return x.klaar; }).length + ' dienst-checks · ' + sc.ups + ' upsells genoteerd</p>'
      + '<div class="grid2" style="margin-top:24px"><p>Stagiair: ______________________</p><p>Praktijkopleider: ______________________</p></div>'
      + '</section>';
    return h;
  }

  /* ---------- geen dossier ---------- */
  function geenRolHtml() {
    var stagiair = window.DV_SESSION.plek === 'floats-stage';
    if (!S.ik || !S.ik.id) return '<section class="card stack"><h1>Log in met je eigen code</h1><p class="muted">De stage werkt met je persoonlijke code, zodat je alleen je eigen dossier ziet. Log uit en log opnieuw in met je eigen code.</p></section>';
    return stagiair
      ? '<section class="card stack"><div style="font-size:44px">🛎️</div><h1>Welkom, ' + esc(S.ik.naam || '') + '!</h1><p class="muted">Je stagedossier staat nog niet klaar. Je praktijkopleider zet het voor je klaar; daarna zie je hier je missies, je voortgang en je badges.</p></section>'
      : '<section class="card stack"><h1>Stagebegeleiding</h1><p class="muted">Je begeleidt op dit moment geen stagiair. Management koppelt een begeleider aan een stagiair; daarna zie je hier het dossier en wat je moet aftekenen.</p></section>';
  }
  function beheerLeegHtml() {
    return '<section class="card stack"><h1>Stage Front Office</h1><p class="muted">20 weken, 800 uur: van meelopen naar volledig zelfstandig. Maak een dossier aan voor een stagiair en kies wie haar begeleidt, of bekijk eerst een voorbeeld.</p>'
      + '<div class="row"><button class="btn primary" data-act="nieuw">+ Nieuwe stagiair</button><button class="btn" data-act="demo">Voorbeeld bekijken</button></div></section>';
  }
  var mensen = null;
  function laadMensen() { return mensen ? Promise.resolve(mensen) : rpc.call('stage_mensen').then(function (m) { mensen = m || []; return mensen; }); }
  function isStagiair(m) { return (m.plekken || []).indexOf('floats-stage') >= 0; }
  function begeleiderOpties(gekozen) {
    return (mensen || []).filter(function (m) { return !isStagiair(m); }).map(function (m) { return '<option value="' + esc(m.id) + '"' + (m.id === gekozen ? ' selected' : '') + '>' + esc(m.naam) + '</option>'; }).join('');
  }

  /* ---------- dossier ---------- */
  function nieuwDossierHtml() {
    var vrij = (mensen || []).filter(function (m) { return isStagiair(m) && !S.dossiers[m.id]; });
    if (!vrij.length) return '<h2>Nieuwe stagiair</h2><p class="muted">Er is geen stagiair zonder dossier. Maak de stagiair eerst aan als medewerker met de afdeling <b>FLOATS › Hotel › Stage</b> en een eigen code' + (window.DV_SESSION.admin ? ' (<a href="../admin/">Medewerkers en codes</a>)' : ' (dat doet Admin)') + '. Met die code logt de stagiair in.</p>';
    return '<h2>Nieuwe stagiair</h2><p class="small muted">De stagiair logt in met haar eigen code (afdeling Stage). De begeleider houdt zijn eigen code en ziet dit dossier daarna bij Stagebegeleiding.</p>'
      + '<div class="field"><label for="n-s">Stagiair</label><select class="input" id="n-s">' + vrij.map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.naam) + '</option>'; }).join('') + '</select></div>'
      + '<div class="field"><label for="n-b">Begeleider</label><select class="input" id="n-b"><option value="">Kies een medewerker</option>' + begeleiderOpties(null) + '</select></div>'
      + '<div class="field"><label for="n-start">Startdatum (dag 1)</label><input class="input" id="n-start" type="date"></div>'
      + '<div class="field"><label for="n-school">School en opleiding</label><input class="input" id="n-school" maxlength="80"></div>'
      + '<div class="field"><label for="n-bg2">Tweede begeleider (kijkt mee, mag leeg)</label><select class="input" id="n-bg2"><option value="">Geen</option>' + begeleiderOpties(null) + '</select></div>'
      + '<div class="row"><button class="btn primary" data-act="maak">Dossier aanmaken</button><button class="btn" data-act="sluit" data-close>Annuleren</button></div>';
  }

  function dossierHtml(d) {
    var sc = score(d);
    if (S.rol === 'beheer' && !mensen) laadMensen().then(function () { if (S.view === 'dossier') keep(); }, function () {});
    var h = '<section class="card stack"><h2>Dossier ' + esc(d.naam) + '</h2>'
      + '<div class="grid2"><div class="field"><label for="d-naam">Naam</label><input class="input" id="d-naam" data-f="naam" value="' + esc(d.naam) + '"' + (isBg() ? '' : ' disabled') + '></div>'
      + '<div class="field"><label for="d-start">Startdatum</label><input class="input" id="d-start" type="date" data-f="start" data-r="1" value="' + esc(d.start || '') + '"' + (isBg() ? '' : ' disabled') + '></div>'
      + '<div class="field"><label for="d-school">School en opleiding</label><input class="input" id="d-school" data-f="school" value="' + esc(d.school || '') + '"' + (isBg() ? '' : ' disabled') + '></div>'
      + '<div class="field"><label for="d-bg1">Praktijkopleider</label><input class="input" id="d-bg1" data-f="bg1" value="' + esc(d.bg1 || '') + '"' + (isBg() ? '' : ' disabled') + '></div>'
      + '<div class="field"><label for="d-bg">Begeleider (logt in met eigen code)</label>' + (S.rol === 'beheer' && !d.demo ? '<select class="input" id="d-bg" data-act-bg="1"><option value="">Kies een medewerker</option>' + begeleiderOpties(d.bgId) + (d.bgId && !(mensen || []).some(function (m) { return m.id === d.bgId; }) ? '<option value="' + esc(d.bgId) + '" selected>' + esc(d.bgNaam || 'onbekend') + '</option>' : '') + '</select>' : '<input class="input" id="d-bg" value="' + esc(d.bgNaam || '') + '" disabled>') + '</div>'
      + '<div class="field"><label for="d-bg2">Tweede begeleider (kijkt mee)</label>' + (S.rol === 'beheer' && !d.demo ? '<select class="input" id="d-bg2" data-act-bg2="1"><option value="">Geen</option>' + begeleiderOpties(d.bg2Id) + (d.bg2Id && !(mensen || []).some(function (m) { return m.id === d.bg2Id; }) ? '<option value="' + esc(d.bg2Id) + '" selected>' + esc(d.bg2 || 'onbekend') + '</option>' : '') + '</select>' : '<input class="input" id="d-bg2" value="' + esc(d.bg2Id ? d.bg2 || '' : '–') + '" disabled>') + '</div>'
      + '</div>'
      + '<table><tr><th>Uren goedgekeurd</th><th>Nog te keuren</th><th>Doel</th></tr><tr><td class="num">' + sc.uren + '</td><td class="num">' + sc.urenWacht + '</td><td class="num">' + G.UREN_TOTAAL + '</td></tr></table>'
      + '<div class="pbar good"><i style="width:' + Math.min(100, sc.uren / G.UREN_TOTAAL * 100) + '%"></i></div>'
      + '<p class="small muted">De tussentijdse beoordeling hoort op de helft van de uren (400). De app waarschuwt de begeleider als het zover is.</p>'
      + '<button class="btn noprint" data-act="nav" data-v="rapport">📄 Eindrapport voor school</button>'
      + '</section>';
    var pz = (d.pauzes || []).slice().sort(function (a, b) { return a.van < b.van ? -1 : 1; });
    h += '<section class="card stack"><h2>Pauzeweken</h2><p class="small muted">School, vakantie of ziek? Een pauzeweek schuift de planning een week op, zodat niemand onterecht achter komt te staan.</p>'
      + (pz.length ? '<table><tr><th>Week vanaf</th><th>Reden</th><th></th></tr>' + pz.map(function (p) { return '<tr><td>' + kort(p.van) + ' ' + p.van.slice(0, 4) + '</td><td>' + esc(p.reden) + '</td><td>' + (isBg() ? '<button class="btn sm ghost" data-act="pauze-weg" data-v="' + p.van + '">Verwijderen</button>' : '') + '</td></tr>'; }).join('') + '</table>' : '<p class="muted small">Geen pauzeweken.</p>')
      + (isBg() ? '<div class="row"><input class="input" type="date" id="pz-van" value="' + today() + '" style="width:auto"><select class="input" id="pz-reden" style="width:auto"><option>School</option><option>Vakantie</option><option>Ziek</option><option>Anders</option></select><button class="btn" data-act="pauze">+ Pauzeweek</button></div>' : '')
      + '</section>';
    h += '<section class="card stack"><h2>Uren per week</h2><table><tr><th>Week</th><th>Uren</th><th>Examenwerk</th><th>Goedgekeurd</th><th>Cijfer</th></tr>';
    for (var n = 1; n <= 20; n++) { var w = (d.w && d.w[n]) || {}; if (!w.uren && !afgetekend(d, n)) continue; h += '<tr><td>' + n + '</td><td class="num">' + (w.uren || '–') + '</td><td>' + (w.examenwerk ? '✓' : '–') + '</td><td>' + (w.bg && w.bg.urenOk ? '✓ ' + esc(w.bg.n || '') : '<span class="chip warn">open</span>') + '</td><td class="num">' + dec(cijfer(w)) + '</td></tr>'; }
    h += '</table></section>';
    if (!isBg()) return h;
    h += '<section class="card stack noprint"><h2>Beheer</h2><div class="row"><button class="btn" data-act="export">Exporteren</button>' + (S.rol === 'beheer' ? '<button class="btn ghost" data-act="wis" style="color:var(--bad)">Dossier verwijderen</button>' : '') + '</div></section>';
    return h;
  }

  /* ---------- acties ---------- */
  function setPath(obj, path, val) {
    var p = path.split('.'), o = obj;
    for (var i = 0; i < p.length - 1; i++) { o = o[p[i]] || (o[p[i]] = {}); }
    o[p[p.length - 1]] = val;
  }

  function maakDossier(o) {
    var id = o.id, b = { sId: id, bgId: o.bgId || null, bgNaam: o.bgNaam || '', naam: o.naam, start: o.start || '', school: o.school || '', bg1: o.bgNaam || '', bg2: o.bg2 || '', bg2Id: o.bg2Id || null, pauzes: [], leerdoelen: '' };
    if (o.demo) b.demo = true;
    docs['stage/' + id + '_bg'] = b; wacht['stage/' + id + '_bg'] = b; plan();
    bouw(); S.actief = id; ss('actief', id);
    var d = S.dossiers[id]; d.seen = { level: 1, badges: [] };
    return d;
  }

  function nieuweId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  function demo() {
    var start = addDays(today(), -7 * 5 - 2);
    var d = maakDossier({ id: nieuweId(), demo: true, bgId: S.ik.id, bgNaam: mijnNaam(), naam: 'Voorbeeld: Sanne', start: start, school: 'Hotelschool – Front Office (voorbeeld)' });
    var at = function (n) { return toDate(weekEnd(d, n)).toISOString(); };
    var bgS = function (n) { return { n: 'Djeny', at: at(n) }; };
    G.WEKEN[0].taken.forEach(function (t) { d.t[t.id] = { b: bgS(1) }; });
    var sterren = [null, [3, 4, 3, 2, 2, 3, 4, 4], [3, 4, 3, 3, 3, 4, 4, 4], [4, 4, 4, 3, 3, 4, 4, 4], [4, 5, 4, 4, 3, 4, 5, 4], [4, 5, 4, 4, 4, 4, 5, 5]];
    for (var n = 1; n <= 6; n++) {
      G.WEKEN[n].taken.forEach(function (t, i) { d.t[t.id] = n < 6 || i < 3 ? { s: at(n), b: n < 6 ? bgS(n) : null } : {}; });
      G.LIJST.forEach(function (a) { if (a.wk === n) d.a[a.id] = n < 6 ? { s: at(n), b: bgS(n) } : { s: at(n) }; });
      if (n < 6) {
        var c = {}; G.CRITERIA.forEach(function (k, i) { c[k.k] = sterren[n][i]; });
        d.w[n] = { uren: 38 + (n % 2) * 2, examenwerk: true, notitie: true, klaar: at(n), refl: { goed: 'Gasten welkom heten gaat steeds beter.', lastig: n < 3 ? 'Mews is nog veel tegelijk.' : 'Drukte bij check-out.', oefen: 'Upselling bij elke check-in.' }, afv: bgS(n), bg: { crit: c, urenOk: true, top: ['Je bent heel vriendelijk naar gasten.', 'Je pakt Mews snel op!', 'Goede upsell van het ontbijt.', 'Je werkt al echt zelfstandig.', 'Mooie check-ins in het Engels.'][n - 1], tip: ['Stel meer vragen als iets onduidelijk is.', 'Controleer de betaalstatus vóór de gast er staat.', 'Noem ook de parking bij aankomst.', 'Houd de lobby tussendoor op orde.', 'Probeer bij elke check-in een upsell.'][n - 1], n: 'Djeny', at: at(n) } };
      }
    }
    d.w[6] = { uren: 32 };
    for (n = 1; n <= 5; n++) { var z = {}; G.CRITERIA.forEach(function (k, i) { z[k.k] = Math.max(1, Math.min(5, sterren[n][i] + (n < 3 ? -1 : i % 3 === 0 ? 1 : 0))); }); d.w[n].zelf = z; }
    d.q = { 1: { best: 5, pogingen: 2 }, 2: { best: 4, pogingen: 1 }, 3: { best: 5, pogingen: 1 }, 5: { best: 3, pogingen: 1 } };
    d.dienst = {};
    var geleerd = ['Kamerstatussen in Mews', 'Borg uitleggen in het Engels', 'Rustig blijven bij een volle lobby', 'Ontbijt verkocht bij de check-in', 'Taxi geregeld via RTC', 'Walk-in afgehandeld', 'No-show verwerkt met Saskia', 'Klacht over geluid opgelost'];
    for (var k = 0; k < 14; k++) {
      var dag = addDays(today(), -36 + k * 2 + (k > 10 ? 3 : 0)); if (dag > today()) break;
      var gr = Math.floor(k / 3);
      d.dienst[dag] = { ups: { upgrade: k % 4 === 3 ? 1 : 0, ontbijt: 1 + Math.floor(gr / 2), tijd: gr > 1 ? 1 : 0, diner: k % 2, parking: gr > 2 ? 1 : 0, cross: gr > 1 ? k % 3 : 0 }, mood: Math.min(5, 3 + (k % 3 === 0 ? 1 : 0) + (k > 9 ? 1 : 0)), geleerd: geleerd[k % geleerd.length], klaar: toDate(dag).toISOString() };
    }
    d.wp = {
      'B1-K1.W1': { niveau: 1, n: 'Djeny', at: at(5), bewijs: [{ t: '3 check-ins zonder ingrijpen in week 5, ook in het Engels', at: at(5) }, { t: 'Walk-in zelf ingecheckt inclusief borg', at: at(5) }] },
      'B1-K1.W5': { niveau: 2, n: 'Djeny', at: at(4), bewijs: [{ t: 'Meeloopdagen op alle afdelingen; info doorgegeven aan housekeeping en TD', at: at(2) }] },
      'B1-K2.W2': { niveau: 1, n: 'Djeny', at: at(3), bewijs: [{ t: 'Kasopmaak mee gedaan, borg verwerkt', at: at(2) }] }
    };
    d.fc = {}; G.FLASH.slice(0, 8).forEach(function (f) { d.fc[f.id] = 'ken'; });
    [1, 2, 4].forEach(function (g) { d.g[g] = { held: true, datum: weekEnd(d, g), notities: 'Goed gesprek, afspraken gemaakt.' }; });
    d.seen = { level: 1, badges: [] };
    save();
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    var act = el.getAttribute('data-act'), v = el.getAttribute('data-v'), d = D();
    if (act === 'sluit') { closeModal(); return; }
    if (act === 'quiz-dicht') { S.quiz = null; closeModal(); keep(); return; }
    if (act === 'nav') { if (S.view === 'inhoud' && v !== 'inhoud' && S.ih && S.ih.gewijzigd && !confirm('De inhoud is nog niet opgeslagen. Toch weggaan?')) return; if (v === 'inhoud') S.ih = S.ih && S.ih.gewijzigd ? S.ih : null; S.view = v; if (v === 'week') S.week = null; render(); window.scrollTo(0, 0); return; }
    if (act === 'week') { S.view = 'week'; S.week = +v; render(); window.scrollTo(0, 0); return; }
    if (!S.rol) return;
    if (act.indexOf('ih-') === 0) { if (S.rol === 'beheer') ihActie(act, v); return; }
    var BEHEER = { demo: 1, maak: 1, nieuw: 1, wis: 1 };
    if (BEHEER[act] && S.rol !== 'beheer') return;
    if ((act === 'open' || act === 'export') && !isBg()) return;
    if (act === 'demo') { demo(); S.view = 'spel'; render(); toast('Voorbeeld aangemaakt.'); return; }
    if (act === 'print') { window.print(); return; }
    if (act === 'maak') {
      var sid = $('#n-s').value, bid = $('#n-b').value, sm = (mensen || []).filter(function (m) { return m.id === sid; })[0], bm = (mensen || []).filter(function (m) { return m.id === bid; })[0];
      if (!sm) { toast('Kies de stagiair.'); return; }
      if (!bm) { toast('Kies wie de stagiair begeleidt.'); return; }
      var b2 = (mensen || []).filter(function (m) { return m.id === $('#n-bg2').value && m.id !== bid; })[0];
      maakDossier({ id: sid, naam: sm.naam, bgId: bid, bgNaam: bm.naam, bg2Id: b2 ? b2.id : null, bg2: b2 ? b2.naam : '', start: $('#n-start').value, school: $('#n-school').value.trim() });
      closeModal(); S.view = 'dossier'; render(); toast('Dossier aangemaakt. ' + sm.naam + ' logt in met haar eigen code; ' + bm.naam + ' ziet het dossier bij Stagebegeleiding.'); return;
    }
    if (act === 'nieuw') { modal('<p class="muted">Medewerkers laden…</p>'); laadMensen().then(function () { modal(nieuwDossierHtml()); }, function () { closeModal(); toast('Medewerkers laden lukt niet.'); }); return; }
    if (act === 'open') { S.actief = v; ss('actief', v); S.view = 'spel'; S.week = null; render(); window.scrollTo(0, 0); return; }
    if (act === 'export') {
      var blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'stage-' + d.naam.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + today() + '.json'; a.click(); return;
    }
    if (act === 'wis') {
      if (!confirm('Dossier van ' + d.naam + ' verwijderen? Exporteer het eerst als je het wilt bewaren.')) return;
      var wid = d.id;
      rpc.call('stage_verwijderen', { p_id: wid }).then(function () {
        delete docs['stage/' + wid]; delete docs['stage/' + wid + '_bg']; delete wacht['stage/' + wid]; delete wacht['stage/' + wid + '_bg'];
        bouw(); rolBepalen(); S.view = 'overzicht'; render(); toast('Dossier verwijderd.');
      }, function () { toast('Verwijderen lukt niet. Probeer het opnieuw.'); });
      return;
    }
    if (!d) return;
    if (meekijker(d) && !BEKIJK[act]) { toast('Je kijkt mee. Aftekenen doet ' + (d.bgNaam || 'de begeleider') + '.'); return; }

    var ALLEEN_S = { zelf: 1, quiz: 1, 'quiz-antw': 1, 'quiz-volgende': 1, fc: 1, ups: 1, mood: 1, 'dienst-klaar': 1, 'wp-bewijs': 1, 'wp-weg': 1 };
    var ALLEEN_B = { 'wp-niveau': 1, pauze: 1, 'pauze-weg': 1, alle8: 1 };
    if ((ALLEEN_S[act] && isBg()) || (ALLEEN_B[act] && !isBg())) return;
    if (el.getAttribute('data-k') && act.indexOf('wp-') === 0) S.wpOpen = el.getAttribute('data-k');

    if (act === 'zelf') { var wz = W(d, +el.getAttribute('data-w')); if (wz.klaar || afgetekend(d, +el.getAttribute('data-w'))) return; wz.zelf = wz.zelf || {}; wz.zelf[el.getAttribute('data-k')] = +v; save(); keep(); return; }
    if (act === 'alle8') { S.alle8 = +v; keep(); return; }
    /* quiz */
    if (act === 'quiz') { S.quiz = { n: +v, qs: quizVragen(+v), i: 0, goed: 0, keuze: null }; quizToon(); return; }
    if (act === 'quiz-antw') { if (!S.quiz || S.quiz.keuze != null) return; S.quiz.keuze = +v; if (S.quiz.qs[S.quiz.i].opts[+v].goed) S.quiz.goed++; quizToon(); return; }
    if (act === 'quiz-volgende') { S.quiz.i++; S.quiz.keuze = null; quizToon(); if (S.quiz.i >= S.quiz.qs.length) keep2(); return; }
    /* flashcards */
    if (act === 'fc-draai') { S.fc.om = !S.fc.om; keep(); return; }
    if (act === 'fc') {
      d.fc = d.fc || {}; d.fc[el.getAttribute('data-id')] = v; save(); S.fc.om = false;
      if (v === 'oefen') S.fc.i++;
      if (G.FLASH.every(function (f) { return d.fc[f.id] === 'ken'; })) toast('Alle kaarten gekend! 🃏');
      keep(); return;
    }
    /* dienst-check */
    if (act === 'ups' || act === 'mood' || act === 'dienst-klaar') {
      var dt = S.dienstDatum || today(); d.dienst = d.dienst || {}; var dx = d.dienst[dt] || (d.dienst[dt] = {});
      if (act === 'ups') { if (dx.klaar) return; dx.ups = dx.ups || {}; dx.ups[el.getAttribute('data-k')] = Math.max(0, (dx.ups[el.getAttribute('data-k')] || 0) + (+v)); }
      if (act === 'mood') { if (dx.klaar) return; dx.mood = +v; }
      if (act === 'dienst-klaar') {
        if (dx.klaar) dx.klaar = null;
        else { if (!dx.mood) { toast('Kies eerst hoe je dienst ging.'); return; } if (!dx.geleerd) { toast('Schrijf kort op wat je hebt geleerd.'); return; } dx.klaar = now(); toast('Dienst afgesloten! Je begeleider ziet hem bij je week.'); }
      }
      save(); keep(); return;
    }
    /* werkprocessen */
    if (act === 'wp-bewijs') { var c = el.getAttribute('data-k'), tf = document.getElementById('wpb-' + c), tv = (tf.value || '').trim(); if (!tv) { toast('Schrijf eerst je bewijs op.'); return; } d.wp = d.wp || {}; var wx = d.wp[c] || (d.wp[c] = {}); (wx.bewijs = wx.bewijs || []).push({ t: tv, at: now() }); save(); keep(); toast('Bewijs toegevoegd.'); return; }
    if (act === 'wp-weg') { var c2 = el.getAttribute('data-k'); if (!confirm('Dit bewijs verwijderen?')) return; d.wp[c2].bewijs.splice(+v, 1); save(); keep(); return; }
    if (act === 'wp-niveau') { var c3 = el.getAttribute('data-k'); d.wp = d.wp || {}; var w3 = d.wp[c3] || (d.wp[c3] = {}); w3.niveau = +v; w3.n = mijnNaam(); w3.at = now(); save(); keep(); if (+v === 2) toast('Beheerst · +' + G.XP.wp + ' XP voor ' + d.naam); return; }
    /* pauzeweken */
    if (act === 'pauze') { var van = $('#pz-van').value; if (!van) { toast('Kies de datum.'); return; } d.pauzes = d.pauzes || []; if (d.pauzes.some(function (p) { return p.van === van; })) return; d.pauzes.push({ van: van, reden: $('#pz-reden').value }); save(); keep(); toast('Pauzeweek toegevoegd; de planning schuift op.'); return; }
    if (act === 'pauze-weg') { d.pauzes = (d.pauzes || []).filter(function (p) { return p.van !== v; }); save(); keep(); return; }

    if (act === 'tick') {
      var kind = el.getAttribute('data-k'), id = el.getAttribute('data-id'), wie = el.getAttribute('data-w');
      var box = kind === 't' ? (d.t = d.t || {}) : (d.a = d.a || {}), x = box[id] || (box[id] = {});
      if (wie === 's') { if (isBg()) return;
        var wkVan = kind === 'a' ? G.LIJST.filter(function (a) { return a.id === id; })[0].wk : G.WEKEN.filter(function (w0) { return w0.taken.some(function (t) { return t.id === id; }); })[0].n;
        if (d.w && d.w[wkVan] && d.w[wkVan].klaar) { toast('Deze week is ingeleverd. Haal hem terug om iets te wijzigen.'); return; } x.s = x.s ? null : now(); if (x.s) toast('Gedaan! Je begeleider tekent af voor de XP.'); }
      else { if (!isBg()) return; if (x.b) x.b = null; else { x.b = stamp(); if (!x.s) x.s = now(); toast('Afgetekend · +' + (kind === 't' ? G.XP.taak : G.XP.lijst) + ' XP voor ' + d.naam); } }
      save(); var y = window.scrollY; render(); window.scrollTo(0, y); return;
    }
    if (act === 'afv') { var w = W(d, +v); w.afv = w.afv ? null : stamp(); save(); if (w.afv) { toast('Challenge gehaald! Badge vrijgespeeld.'); confetti(); } keep(); return; }
    if (act === 'ster') { if (!isBg()) return; var ww = W(d, +el.getAttribute('data-w')); ww.bg = ww.bg || {}; ww.bg.crit = ww.bg.crit || {}; ww.bg.crit[el.getAttribute('data-k')] = +v; save(); keep(); return; }
    if (act === 'inleveren') {
      var wi = W(d, +v);
      if (wi.klaar) { wi.klaar = null; save(); keep(); return; }
      var nog = inleverOpen(d, +v);
      if (nog.length) { toast('Nog niet alles af: ' + nog[0].t + '.'); keep(); return; }
      wi.klaar = now(); save(); toast('Ingeleverd! Je begeleider beoordeelt je week.'); keep(); return;
    }
    if (act === 'aftekenen') {
      var wa = W(d, +v), crit = (wa.bg && wa.bg.crit) || {};
      var nodig = weekCriteria(+v);
      if (nodig.some(function (k) { return !crit[k.k]; })) { toast(nodig.length === 8 ? 'Geef op alle 8 criteria sterren.' : 'Geef sterren op de 3 focuspunten.'); return; }
      if (!wa.bg.tip) { toast('Schrijf een tip voor volgende week.'); return; }
      var tlA = telling(d, +v), openA = tlA.tot - tlA.af;
      if (openA && !confirm(openA + (openA === 1 ? ' missie is' : ' missies zijn') + ' nog niet afgetekend. Week toch aftekenen?')) return;
      if (!wa.afv && !confirm('De weekchallenge is nog niet bevestigd. Week toch aftekenen?')) return;
      wa.bg.n = mijnNaam(); wa.bg.at = now(); if (!wa.klaar) wa.klaar = now(); save(); toast('Week ' + v + ' afgetekend · cijfer ' + dec(cijfer(wa))); confetti(); keep(); return;
    }
    if (act === 'heropen') { var wh = W(d, +v); wh.bg.at = null; save(); keep(); return; }
    if (act === 'gehouden') { d.g = d.g || {}; var g = d.g[v] || (d.g[v] = {}); g.held = !g.held; if (g.held && !g.datum) g.datum = today(); g.n = mijnNaam(); save(); keep(); return; }
  });
  function keep() { var y = window.scrollY; render(); window.scrollTo(0, y); }
  /* na de quiz: alleen de pagina achter de uitslag bijwerken, de uitslag blijft staan */
  function keep2() { var m = $('#modal').innerHTML, y = window.scrollY; render(); var md = $('#modal'); if (!S.quiz) return; md.innerHTML = m; md.hidden = false; window.scrollTo(0, y); }

  /* invulvelden: opslaan zonder alles opnieuw te tekenen (dan blijft de cursor staan) */
  function veld(e) {
    var el = e.target, path = el.getAttribute && el.getAttribute('data-f'), d = D(); if (!path || !d || !S.rol || el.disabled || meekijker(d)) return;
    var val = el.type === 'checkbox' ? el.checked : el.value;
    setPath(d, path, val); save();
    var ib = document.getElementById('inlever-blok'); if (ib && !isBg()) ib.innerHTML = inleverKnop(d, +ib.getAttribute('data-w'));
    if (e.type === 'change' && (el.type === 'checkbox' || el.getAttribute('data-r'))) keep();
  }
  document.addEventListener('input', veld);
  document.addEventListener('change', function (e) {
    if (e.target.getAttribute && e.target.getAttribute('data-act-datum')) { S.dienstDatum = e.target.value > today() ? today() : e.target.value; keep(); return; }
    if (e.target.getAttribute && e.target.getAttribute('data-act-bg') && S.rol === 'beheer') {
      var dd = D(), nb = (mensen || []).filter(function (m) { return m.id === e.target.value; })[0];
      if (!dd || !nb) { toast('Kies een begeleider.'); return; }
      dd.bgId = nb.id; dd.bgNaam = nb.naam; if (!dd.bg1 || dd.bg1 === dd.bgNaam) dd.bg1 = nb.naam; save(); toast(nb.naam + ' is nu de begeleider van ' + dd.naam + '.'); keep(); return;
    }
    if (e.target.getAttribute && e.target.getAttribute('data-act-bg2') && S.rol === 'beheer') {
      var d2 = D(), n2 = (mensen || []).filter(function (m) { return m.id === e.target.value; })[0];
      if (!d2) return;
      if (n2 && n2.id === d2.bgId) { toast(n2.naam + ' is al de begeleider.'); keep(); return; }
      d2.bg2Id = n2 ? n2.id : null; d2.bg2 = n2 ? n2.naam : ''; save();
      toast(n2 ? n2.naam + ' kijkt nu mee bij ' + d2.naam + '.' : 'Geen tweede begeleider meer.'); keep(); return;
    }
    veld(e);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
  });
  $('#modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });

  /* ---------- inhoud van het programma (alleen management) ----------
     Bewerkt een kopie (S.ih.c) van weken, missies, "klaar als", quiz en flashcards; Opslaan zet die in 'stage/inhoud'.
     Een missie of flashcard wordt nooit echt verwijderd maar gaat "uit" (uit:true): de id blijft, zodat wat al is
     afgevinkt in de dossiers blijft kloppen. Nieuwe missies en kaarten krijgen een nieuwe, vaste id. */
  var IH_DELEN = { WEKEN: 1, BEWIJS: 1, QUIZ: 1, FLASH: 1 };
  function inhoudVol() { var inh = docs['stage/inhoud']; return Object.assign({}, BASIS, (inh && inh.data) || {}); }
  function ihStart() { var v = inhoudVol(); S.ih = { deel: (S.ih && S.ih.deel) || 'weken', wk: (S.ih && S.ih.wk) || 1, c: kopie({ WEKEN: v.WEKEN, BEWIJS: v.BEWIJS, QUIZ: v.QUIZ, FLASH: v.FLASH }), gewijzigd: false }; }
  function ihVeld(pad, val, label, groot, ph) {
    var id = 'ih-' + pad.replace(/[^a-zA-Z0-9]/g, '-');
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label>' + (groot
      ? '<textarea class="input" id="' + id + '" data-ih="' + esc(pad) + '" rows="2"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(val || '') + '</textarea>'
      : '<input class="input" id="' + id + '" data-ih="' + esc(pad) + '" value="' + esc(val || '') + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>') + '</div>';
  }
  function ihWeekKiezer(alleenQuiz) {
    var o = '';
    for (var n = alleenQuiz ? 1 : 0; n <= 20; n++) o += '<option value="' + n + '"' + (n === S.ih.wk ? ' selected' : '') + '>Week ' + n + ' · ' + esc(S.ih.c.WEKEN[n].titel) + (alleenQuiz ? (S.ih.c.QUIZ[n] && S.ih.c.QUIZ[n].length ? ' (' + S.ih.c.QUIZ[n].length + ' vragen)' : ' (herhalingsquiz)') : '') + '</option>';
    return '<div class="field"><label for="ih-wk">Week</label><select class="input" id="ih-wk" data-ih-wk="1">' + o + '</select></div>';
  }
  function inhoudHtml() {
    if (!S.ih) ihStart();
    var c = S.ih.c, n = S.ih.wk, inh = docs['stage/inhoud'];
    var h = '<section class="card stack"><div class="spread"><h1>Inhoud programma</h1>' + (inh && inh.at ? '<span class="chip">laatst opgeslagen ' + kort(inh.at) + (inh.n ? ' door ' + esc(inh.n) : '') + '</span>' : '<span class="chip">standaard uit het stageplan</span>') + '</div>'
      + '<p class="small muted">Wat je hier opslaat, zien alle stagiairs en begeleiders meteen. Een missie of flashcard verwijder je niet, je zet hem <b>uit</b>: wat al is afgevinkt blijft dan in de dossiers kloppen.</p>'
      + '<div class="row">' + [['weken', 'Weken en missies'], ['quiz', 'Quizvragen'], ['flash', 'Flashcards']].map(function (x) { return '<button class="btn sm ih-tab" data-act="ih-deel" data-v="' + x[0] + '"' + (S.ih.deel === x[0] ? ' aria-current="true"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>'
      + '<div class="row"><button class="btn primary" data-act="ih-opslaan"' + (S.ih.gewijzigd ? '' : ' disabled') + '>Opslaan</button>' + (S.ih.gewijzigd ? '<button class="btn" data-act="ih-weg">Wijzigingen weggooien</button><span class="chip warn">Nog niet opgeslagen</span>' : '') + '</div></section>';
    if (S.ih.deel === 'weken') {
      var w = c.WEKEN[n];
      h += '<section class="card stack">' + ihWeekKiezer(false)
        + '<div class="grid2">' + ihVeld('WEKEN.' + n + '.titel', w.titel, 'Titel van de week') + ihVeld('WEKEN.' + n + '.badge.t', w.badge && w.badge.t, 'Naam van de badge') + '</div>'
        + ihVeld('WEKEN.' + n + '.doel', w.doel, 'Doel: wat kan de stagiair aan het eind van de week', true)
        + (n ? ihVeld('WEKEN.' + n + '.challenge', w.challenge, 'Weekchallenge (bevestigt de begeleider)', true) : '') + '</section>';
      w.taken.forEach(function (t, i) {
        var p = 'WEKEN.' + n + '.taken.' + i;
        h += '<section class="card stack' + (t.uit ? ' ih-uit' : '') + '"><div class="spread"><span class="sect">Missie ' + (i + 1) + (t.uit ? ' · uit' : '') + '</span><div class="row">'
          + (i > 0 ? '<button class="btn sm ghost" data-act="ih-omhoog" data-v="' + i + '" aria-label="Missie omhoog">↑</button>' : '')
          + '<button class="btn sm" data-act="ih-uit" data-v="' + i + '">' + (t.uit ? 'Weer aanzetten' : 'Uitzetten') + '</button></div></div>'
          + '<div class="grid2">' + ihVeld(p + '.t', t.t, 'Missie') + ihVeld(p + '.d', t.d, 'Dag (mag leeg)', false, 'bijv. Dag 2') + '</div>'
          + ihVeld(p + '.x', t.x, 'Uitleg', true)
          + ihVeld('BEWIJS.' + t.id, c.BEWIJS[t.id], '🎯 Klaar als (wanneer is de missie af)', true)
          + (n ? '<label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-ih="' + p + '.bg"' + (t.bg ? ' checked' : '') + '> Alleen de begeleider tekent af (geen XP)</label>' : '')
          + '</section>';
      });
      h += '<button class="btn" data-act="ih-missie">+ Missie toevoegen aan week ' + n + '</button>';
    } else if (S.ih.deel === 'quiz') {
      if (!S.ih.wk) S.ih.wk = 1;
      n = S.ih.wk;
      var q = c.QUIZ[n] || [];
      h += '<section class="card stack">' + ihWeekKiezer(true) + (q.length ? '' : '<p class="small muted">Deze week heeft geen eigen quiz; de stagiair krijgt een herhalingsquiz met vragen van eerdere weken. Voeg vragen toe om een eigen quiz te maken.</p>') + '</section>';
      q.forEach(function (v, i) {
        var p = 'QUIZ.' + n + '.' + i;
        h += '<section class="card stack"><div class="spread"><span class="sect">Vraag ' + (i + 1) + '</span><button class="btn sm ghost" data-act="ih-vraag-weg" data-v="' + i + '" style="color:var(--bad)">Verwijderen</button></div>'
          + ihVeld(p + '.0', v[0], 'Vraag', true)
          + '<div class="stack" style="gap:8px"><span class="small"><b>Antwoorden</b> · kies het goede antwoord</span>'
          + [0, 1, 2, 3].map(function (k) {
            return '<div class="row" style="flex-wrap:nowrap"><input type="radio" name="goed-' + i + '" data-ih-goed="' + i + '" value="' + k + '"' + (v[2] === k ? ' checked' : '') + ' aria-label="Antwoord ' + (k + 1) + ' is goed"' + (k >= v[1].length && k > 2 ? ' disabled' : '') + '>'
              + '<input class="input" data-ih="' + p + '.1.' + k + '" value="' + esc(v[1][k] || '') + '" placeholder="' + (k === 3 ? 'Antwoord 4 (mag leeg)' : 'Antwoord ' + (k + 1)) + '" aria-label="Antwoord ' + (k + 1) + '"></div>';
          }).join('') + '</div>'
          + ihVeld(p + '.3', v[3], 'Uitleg na het antwoord', true) + '</section>';
      });
      h += '<button class="btn" data-act="ih-vraag">+ Vraag toevoegen aan week ' + n + '</button>';
    } else {
      c.FLASH.forEach(function (f, i) {
        var p = 'FLASH.' + i;
        h += '<section class="card stack' + (f.uit ? ' ih-uit' : '') + '"><div class="spread"><span class="sect">Kaart ' + (i + 1) + (f.uit ? ' · uit' : '') + '</span><button class="btn sm" data-act="ih-kaart-uit" data-v="' + i + '">' + (f.uit ? 'Weer aanzetten' : 'Uitzetten') + '</button></div>'
          + '<div class="grid2">' + ihVeld(p + '.g', f.g, 'Onderwerp') + ihVeld(p + '.v', f.v, 'Voorkant (vraag)') + '</div>'
          + ihVeld(p + '.a', f.a, 'Achterkant (antwoord)', true) + '</section>';
      });
      h += '<button class="btn" data-act="ih-kaart">+ Flashcard toevoegen</button>';
    }
    return h;
  }
  /* quizvragen netjes maken: lege antwoorden eruit, het goede antwoord blijft goed */
  function ihQuizNetjes(c) {
    Object.keys(c.QUIZ).forEach(function (k) {
      c.QUIZ[k] = c.QUIZ[k].map(function (v) {
        var goed = v[1][v[2]], opts = v[1].map(function (o) { return String(o || '').trim(); }).filter(Boolean);
        var gi = opts.indexOf(String(goed || '').trim());
        return [String(v[0] || '').trim(), opts, gi < 0 ? 0 : gi, String(v[3] || '').trim()];
      });
      if (!c.QUIZ[k].length) delete c.QUIZ[k];
    });
  }
  function ihActie(act, v) {
    var c = S.ih.c, n = S.ih.wk;
    if (act === 'ih-deel') { S.ih.deel = v; if (v === 'quiz' && !S.ih.wk) S.ih.wk = 1; keep(); return; }
    if (act === 'ih-weg') { if (!confirm('Alle wijzigingen sinds het laatste opslaan weggooien?')) return; S.ih = null; keep(); return; }
    if (act === 'ih-opslaan') {
      var fout = null;
      Object.keys(c.QUIZ).forEach(function (k) { c.QUIZ[k].forEach(function (q, i) { if (!fout && (!String(q[0] || '').trim() || q[1].filter(function (o) { return String(o || '').trim(); }).length < 2 || !String(q[1][q[2]] || '').trim())) fout = 'Week ' + k + ', vraag ' + (i + 1) + ': vul de vraag, minstens 2 antwoorden en het goede antwoord in.'; }); });
      c.WEKEN.forEach(function (w) { w.taken.forEach(function (t, i) { if (!fout && !t.uit && !String(t.t || '').trim()) fout = 'Week ' + w.n + ', missie ' + (i + 1) + ': geef de missie een naam (of zet hem uit).'; }); });
      c.FLASH.forEach(function (f, i) { if (!fout && !f.uit && (!String(f.v || '').trim() || !String(f.a || '').trim())) fout = 'Flashcard ' + (i + 1) + ': vul voor- en achterkant in (of zet hem uit).'; });
      if (fout) { toast(fout); return; }
      ihQuizNetjes(c);
      var data = { data: kopie(c), n: mijnNaam(), at: now() };
      docs['stage/inhoud'] = data; wacht['stage/inhoud'] = data; plan(); flush();
      bouw(); S.ih.gewijzigd = false; keep(); toast('Inhoud opgeslagen. Iedereen ziet de nieuwe versie.'); return;
    }
    S.ih.gewijzigd = true;
    if (act === 'ih-missie') { c.WEKEN[n].taken.push({ id: 'w' + n + 'n' + Date.now().toString(36), t: '', x: '' }); keep(); return; }
    if (act === 'ih-uit') { var t = c.WEKEN[n].taken[+v]; t.uit = !t.uit; if (!t.uit) delete t.uit; keep(); return; }
    if (act === 'ih-omhoog') { var tk = c.WEKEN[n].taken, i = +v; tk.splice(i - 1, 0, tk.splice(i, 1)[0]); keep(); return; }
    if (act === 'ih-vraag') { (c.QUIZ[n] = c.QUIZ[n] || []).push(['', ['', '', ''], 0, '']); keep(); return; }
    if (act === 'ih-vraag-weg') { if (!confirm('Deze vraag verwijderen?')) return; c.QUIZ[n].splice(+v, 1); keep(); return; }
    if (act === 'ih-kaart') { c.FLASH.push({ id: 'f' + Date.now().toString(36), g: '', v: '', a: '' }); keep(); return; }
    if (act === 'ih-kaart-uit') { var f = c.FLASH[+v]; f.uit = !f.uit; if (!f.uit) delete f.uit; keep(); return; }
  }
  /* invoer in het bewerkscherm: alleen de kopie bijwerken; Opslaan zet hem in de database */
  document.addEventListener('input', function (e) {
    var p = e.target.getAttribute && e.target.getAttribute('data-ih'); if (!p || !S.ih || S.rol !== 'beheer') return;
    setPath(S.ih.c, p, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
    if (!S.ih.gewijzigd) { S.ih.gewijzigd = true; var b = $('[data-act=ih-opslaan]'); if (b) b.disabled = false; }
  });
  document.addEventListener('change', function (e) {
    var el = e.target; if (!S.ih || S.rol !== 'beheer' || !el.getAttribute) return;
    if (el.getAttribute('data-ih') && el.type === 'checkbox') { S.ih.gewijzigd = true; keep(); return; }
    if (el.getAttribute('data-ih-wk')) { S.ih.wk = +el.value; keep(); return; }
    if (el.getAttribute('data-ih-goed') != null && el.getAttribute('data-ih-goed') !== '') { S.ih.c.QUIZ[S.ih.wk][+el.getAttribute('data-ih-goed')][2] = +el.value; S.ih.gewijzigd = true; keep(); }
  });

  /* ---------- starten ---------- */
  window.claude.use('rpc').then(function (r) {
    rpc = r; if (!rpc) throw new Error('geen verbinding');
    return rpc.call('stage_ik');
  }).then(function (ik) {
    S.ik = ik || {};
    return laden(true);
  }).then(function () {
    bouw(); rolBepalen(); S.laden = false;
    if (isBg()) S.view = 'overzicht';
    render();
    setInterval(poll, 10000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  }).then(null, function () {
    view.innerHTML = '<div class="empty"><h3>Laden lukt niet</h3><p>Controleer je internetverbinding en vernieuw de pagina.</p></div>';
  });
})();
