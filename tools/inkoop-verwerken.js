#!/usr/bin/env node
/* Verwerkt de aangeleverde inkoopfacturen automatisch (draait na het aanleveren, zie tools/inkoop-aanleveren.py).

  node tools/inkoop-verwerken.js            testomgeving
  node tools/inkoop-verwerken.js --live     de echte site
  node tools/inkoop-verwerken.js --droog    alleen laten zien wat er zou gebeuren (met --live: van de echte site)

Wat het doet (dezelfde regels als de pagina inkoop/, uit inkoop-kern.js en kade.js):
  1. Een factuur waarop alleen bekende producten staan (of regels die 'geen voorraad' zijn), zonder vreemde prijs,
     wordt goedgekeurd: prijzen bijgewerkt, door 'Automatisch'. Facturen met een nieuw product of een prijs die
     meer dan 3× afwijkt blijven staan voor de beoordelaar.
  2. Diensten, onleesbare bonnen en creditnota's zonder bekend product gaan naar Overig (st 'o').
  3. De geleverde aantallen van alle goedgekeurde facturen worden opnieuw bij de juiste telling gezet (fact):
     bij de eerste afgeronde telling na de factuurdatum, of na de laatste telling bij de eerstvolgende week.
     Zo komt ook een levering goed die eerder in een open week stond (de keuken telt eens per maand).
Facturen zonder locatie worden niet goedgekeurd. De sleutel is dezelfde als bij het aanleveren. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const flags = new Set(process.argv.slice(2).filter(a => a.startsWith('--')));
const LIVE = flags.has('--live'), DROOG = flags.has('--droog');
const PREFIX = LIVE ? 'voorraad' : 'voorraadtest';

globalThis.DV_DEPTS = [{ key: 'bar', tel: 'week' }, { key: 'keuken', tel: 'maand' }];
require(path.join(ROOT, 'kade.js'));
require(path.join(ROOT, 'inkoop-kern.js'));
const K = globalThis.DV_KADE;

const cfg = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
const URL = /url:"([^"]+)"/.exec(cfg)[1], PUB = /key:"([^"]+)"/.exec(cfg)[1];
function sleutel() {
  const p = path.join(os.homedir(), '.kadehoreca', 'inkoop-' + (LIVE ? 'live' : 'test') + '.key');
  if (!fs.existsSync(p)) { console.error('Geen sleutel gevonden (' + p + ').'); process.exit(1); }
  return fs.readFileSync(p, 'utf8').trim();
}
async function rpc(naam, body) {
  const r = await fetch(URL + '/rest/v1/rpc/' + PREFIX + '_' + naam, {
    method: 'POST', body: JSON.stringify(body),
    headers: { apikey: PUB, Authorization: 'Bearer ' + PUB, 'Content-Type': 'application/json' }
  });
  const t = await r.text();
  if (!r.ok) throw new Error('Verwerken mislukt (' + r.status + '): ' + t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}

/* samenvoegen zoals voorraad_deep_merge in de database (null overschrijft) */
function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function merge(a, b) {
  if (!isObj(a) || !isObj(b)) return b;
  const o = Object.assign({}, a);
  Object.keys(b).forEach(k => { o[k] = k in a ? merge(a[k], b[k]) : b[k]; });
  return o;
}
const r4 = n => Math.round(n * 10000) / 10000;
function same(a, b) {
  const ka = Object.keys(a || {}).filter(k => typeof a[k] === 'number'), kb = Object.keys(b || {}).filter(k => typeof b[k] === 'number');
  return ka.length === kb.length && ka.every(k => typeof b[k] === 'number' && Math.abs(a[k] - b[k]) < 0.0001);
}

(async function main() {
  const key = sleutel();
  const docs = await rpc('inkoop_lezen', { p_sleutel: key });
  const ctx = { cat: {}, cfg: {}, logs: {}, counts: {} };
  Object.keys(docs).forEach(p => {
    const i = p.indexOf('/'), k = p.slice(0, i), id = p.slice(i + 1);
    if (k === 'catalog') ctx.cat[id] = docs[p]; else if (k === 'inkoop') ctx.cfg[id] = docs[p];
    else if (k === 'inkooplog') ctx.logs[id] = docs[p]; else if (k === 'counts') ctx.counts[id] = docs[p];
  });
  const IK = globalThis.DV_INKOOP(ctx);
  const writes = [], now = new Date().toISOString(), rap = { goed: {}, opzij: 0, wacht: {}, tel: 0, nieuw: 0 };
  /* een wijziging onthouden en meteen in ctx verwerken, zodat de volgende factuur ermee rekent */
  function put(p, patch) {
    writes.push({ p, patch });
    const i = p.indexOf('/'), k = p.slice(0, i), id = p.slice(i + 1);
    const box = k === 'catalog' ? ctx.cat : k === 'inkoop' ? ctx.cfg : k === 'inkooplog' ? ctx.logs : ctx.counts;
    box[id] = merge(box[id] || {}, patch);
  }
  function invoices() {
    const a = [];
    Object.keys(ctx.logs).forEach(doc => {
      const loc = doc.split('_')[0], f = (ctx.logs[doc] && ctx.logs[doc].f) || {};
      Object.keys(f).forEach(fid => { const v = f[fid]; if (v && typeof v === 'object' && !v.gone) a.push({ doc, loc: ['floats', 'altstadt'].includes(loc) ? loc : 'onbekend', fid, v }); });
    });
    return a.sort((x, y) => { const dx = x.v.date || x.v.sent || '', dy = y.v.date || y.v.sent || ''; return dx < dy ? -1 : dx > dy ? 1 : x.fid < y.fid ? -1 : 1; });
  }
  const patchInv = (inv, p) => put('inkooplog/' + inv.doc, { f: { [inv.fid]: p } });

  /* 1 en 2: goedkeuren wat volledig bekend is, opzij zetten wat geen inkoop is */
  invoices().forEach(inv0 => {
    if (inv0.v.st === 'v' || inv0.v.st === 'o') return;
    if (inv0.v.kind === 'd' || inv0.v.kind === 'x') {
      patchInv(inv0, { st: 'o', at: now, by: 'Automatisch', auto: inv0.v.kind === 'd' ? 'dienst' : 'onleesbaar' }); rap.opzij++; return;
    }
    if (inv0.loc === 'onbekend') { rap.wacht.onbekend = (rap.wacht.onbekend || 0) + 1; return; }
    const inv = Object.assign({}, inv0, { v: ctx.logs[inv0.doc].f[inv0.fid] });
    if (inv.v.kind === 'c' && IK.isOther(inv)) { patchInv(inv, { st: 'o', at: now, by: 'Automatisch', auto: 'creditnota zonder producten' }); rap.opzij++; return; }
    const t = IK.tally(inv);
    if (!(t.neu === 0 && t.odd === 0 && t.link + t.skip > 0)) { rap.wacht[inv.loc] = (rap.wacht[inv.loc] || 0) + 1; return; }
    const a = IK.buildApprove(inv);
    if (Object.keys(a.P).length) put('catalog/' + a.loc, { loc: a.loc, items: a.P });
    if (Object.keys(a.SK).length) put('inkoop/' + a.loc, { skip: a.SK });
    patchInv(inv, { st: 'v', at: a.now, by: 'Automatisch', L: a.L });
    rap.goed[inv.loc] = (rap.goed[inv.loc] || 0) + 1;
  });

  /* 3: geleverd opnieuw bij de juiste telling zetten */
  const want = {};
  ['floats', 'altstadt'].forEach(loc => {
    const it = (ctx.cat[loc] && ctx.cat[loc].items) || {};
    const real = pid => { let p = pid, n = 0; while (it[p] && it[p].mergedInto && it[it[p].mergedInto] && n++ < 5) p = it[p].mergedInto; return p; };
    K.purchases(ctx.logs, loc).forEach(x => {
      const pid = real(x.pid), p = it[pid]; if (!p || p.count === false || !x.units) return;
      const dept = K.deptOf(p); if (!K.counted(dept)) return; const wk = K.targetWeek(ctx.counts, loc, dept, x.date); if (!wk) return;
      const id = K.countId(loc, dept, wk), f = ((want[id] = want[id] || { loc, dept, week: wk, f: {} }).f[x.fid] = want[id].f[x.fid] || {});
      f[pid] = r4((f[pid] || 0) + (x.credit ? -Math.abs(x.units) : x.units));
    });
  });
  const ids = new Set(Object.keys(want));
  Object.keys(ctx.counts).forEach(id => { const c = ctx.counts[id]; if (c && isObj(c.fact) && /^(floats|altstadt)/.test(id)) ids.add(id); });
  ids.forEach(id => {
    const c = ctx.counts[id], cur = (c && isObj(c.fact)) ? c.fact : {}, w = want[id] ? want[id].f : {}, patch = {};
    Object.keys(w).forEach(fid => {
      if (same(cur[fid], w[fid])) return;
      const m = Object.assign({}, w[fid]); Object.keys(cur[fid] || {}).forEach(pid => { if (!(pid in m)) m[pid] = null; });
      patch[fid] = m;
    });
    Object.keys(cur).forEach(fid => { if (isObj(cur[fid]) && !(fid in w) && Object.keys(cur[fid]).some(k => typeof cur[fid][k] === 'number')) patch[fid] = null; });
    if (!Object.keys(patch).length) return;
    if (c) put('counts/' + id, { fact: patch });
    else {
      const nd = { loc: want[id].loc, week: want[id].week, status: 'open', startedAt: now, qty: {}, inn: {}, fact: patch };
      if (want[id].dept !== 'bar') nd.dept = want[id].dept;
      put('counts/' + id, nd); rap.nieuw++;
    }
    rap.tel++;
  });

  const naam = { floats: 'FLOATS', altstadt: 'ALTSTADT', onbekend: 'zonder locatie' };
  const lijst = o => Object.keys(o).map(l => naam[l] + ' ' + o[l]).join(', ') || 'geen';
  if (DROOG) writes.forEach(w => console.log('zou schrijven:', w.p, JSON.stringify(w.patch).slice(0, 160)));
  else for (const w of writes) await rpc('inkoop_schrijven', { p_sleutel: key, p_path: w.p, p_patch: w.patch });
  console.log((LIVE ? 'ECHT' : 'TEST') + (DROOG ? ' (droog, niets opgeslagen)' : '') + ': automatisch goedgekeurd: ' + lijst(rap.goed) +
    '; naar Overig (dienst, onleesbaar, creditnota zonder product): ' + rap.opzij +
    '; wacht op beoordeling (nieuw product, afwijkende prijs of geen locatie): ' + lijst(rap.wacht) +
    '; geleverd bijgewerkt bij ' + rap.tel + ' tellingen' + (rap.nieuw ? ' (' + rap.nieuw + ' nieuw aangemaakt)' : '') + '.');
})().catch(e => { console.error(e.message || String(e)); process.exit(1); });
