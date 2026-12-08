/**
 * Find-a-CFI preview: match/filter scoring, mock directory hygiene, record-summary building, selective disclosure
 * (unshared fields never leak), request cards, routes behind the off-by-default flag, strict CSP, and (when
 * PILOTLOG_TEST_DATABASE_URL is set) per-student isolation with accounts v2. No network needed for the pure parts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import pg from 'pg';
import { DAYS, BLOCKS, GOALS, AIRCRAFT_TYPES, WEIGHTS, normalizeQuery, scoreCfi, matchCfis, windowLabel, isWindowKey } from '../public/js/cfi/match.js';
import { SHARE_FIELDS, DEFAULT_SHARE, PROOF_STUB_LABEL, normalizeSelection, pickShared, fieldText, canonicalJson, buildRequestCard } from '../public/js/cfi/share.js';
import { listCfis, getCfi } from '../pilotlog-cli/src/lib/cfi/directory.mjs';
import { buildRecordSummary, landings90 } from '../pilotlog-cli/src/lib/cfi/record.mjs';
import { CFI_CSP, CFI_HEADERS, cfiStylesheet, defaultQuery, cfiStorageScope, renderCfiListPage, renderCfiProfilePage } from '../pilotlog-cli/src/lib/cfi/cfiPage.mjs';
import { cfiPreviewEnabled, summaryFor } from '../pilotlog-cli/src/lib/cfi/routes.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { renderNav, NAV_GROUPS, COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { demoData } from '../pilotlog-cli/src/lib/checkride/insights.mjs';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ON = { PILOTLOG_ENABLE_CFI_PREVIEW: 'true' };
const ASOF = '2026-10-01T12:00:00Z';
// Distinctive values so a leak of any one field is detectable in serialized output.
const E = [
  { id: 'a1', date: '2026-05-01', aircraftId: 'N0000A', totalTime: 1.5, dual: 1.5, dayLandings: 4 },
  { id: 'a2', date: '2026-07-20', aircraftId: 'N0000A', totalTime: 1.3, solo: 1.3, dayLandings: 3 },
  { id: 'a3', date: '2026-08-10', aircraftId: 'N0000A', totalTime: 2.7, dual: 2.7, night: 2.7, nightLandings: 7, nightTakeoffs: 7 },
  { id: 'b1', date: '2026-09-15', aircraftId: 'N0000B', totalTime: 3.9, dual: 3.9, xc: 3.9, dayLandings: 2, source: 'paper_import' },
  { id: 's1', date: '2026-09-20', aircraftId: 'SIM AATD', totalTime: 2.0, dual: 2.0, simulatedInstrument: 2.0 },
];

const cfi = (o) => ({ id: 'x', name: 'Test', ratings: ['CFI'], homeAirport: 'KAPA', airports: [], aircraft: ['C172'], rate: 60, focus: ['ppl'], windows: [], ...o });

// ── matching ──
test('normalizeQuery: unknown values become "not set"; windows validated, de-duplicated and ordered', () => {
  assert.deepEqual(normalizeQuery({ airport: ' kapa ', aircraft: 'C172', goal: 'ppl', windows: ['sun-am', 'mon-eve', 'sun-am', 'xyz', 'mon-am-x'], maxRate: '75' }),
    { airport: 'KAPA', aircraft: 'C172', goal: 'ppl', windows: ['mon-eve', 'sun-am'], maxRate: 75 });
  assert.deepEqual(normalizeQuery({ airport: '<script>', aircraft: 'B747', goal: 'astronaut', windows: 'sat-am,bad', maxRate: -5 }),
    { airport: '', aircraft: '', goal: '', windows: ['sat-am'], maxRate: 0 });
  assert.deepEqual(normalizeQuery(), { airport: '', aircraft: '', goal: '', windows: [], maxRate: 0 });
  assert.equal(isWindowKey('sat-am'), true); assert.equal(isWindowKey('sat-noon'), false);
  assert.equal(windowLabel('wed-eve'), 'Wed evening');
  assert.equal(DAYS.length * BLOCKS.length, 21);
});

test('scoreCfi: transparent points per criterion, only for criteria the student set', () => {
  const none = scoreCfi(cfi({}), {});
  assert.deepEqual({ s: none.score, m: none.max, p: none.pct, e: none.eligible, r: none.reasons.length }, { s: 0, m: 0, p: 0, e: true, r: 0 });

  const home = scoreCfi(cfi({ windows: ['sat-am', 'sun-am'] }), { airport: 'KAPA', aircraft: 'C172', goal: 'ppl', windows: ['sat-am', 'sun-am', 'wed-eve'] });
  assert.equal(home.max, 100);
  assert.equal(home.score, WEIGHTS.airport + WEIGHTS.aircraft + 2 * WEIGHTS.perWindow + WEIGHTS.goal);
  assert.equal(home.pct, 85);
  assert.deepEqual(home.overlap, ['sat-am', 'sun-am']);
  assert.deepEqual(home.reasons.map((r) => r.key), ['airport', 'aircraft', 'schedule', 'goal']);
  assert.ok(home.reasons.every((r) => typeof r.text === 'string' && r.text.length > 5 && r.points <= r.of));
  assert.match(home.reasons[2].text, /2 shared windows: Sat morning, Sun morning/);

  const also = scoreCfi(cfi({ homeAirport: 'KBJC', airports: ['KAPA'] }), { airport: 'KAPA' });
  assert.equal(also.score, WEIGHTS.airportAlso); assert.match(also.reasons[0].text, /Also teaches at KAPA/);
  const away = scoreCfi(cfi({ homeAirport: 'KFNL' }), { airport: 'KAPA' });
  assert.equal(away.score, 0); assert.equal(away.reasons[0].ok, false); assert.equal(away.eligible, true, 'a different airport lowers the score, it does not exclude');

  const many = scoreCfi(cfi({ windows: DAYS.map((d) => d.id + '-am') }), { windows: DAYS.map((d) => d.id + '-am') });
  assert.equal(many.score, WEIGHTS.schedule, 'schedule points are capped');
  assert.equal(scoreCfi(cfi({ windows: ['mon-am'] }), { windows: ['tue-am'] }).reasons[0].text, 'No shared availability windows');
});

test('scoreCfi: goals need the listed rating (blocker); focus beats rating-only; max rate is a blocker', () => {
  const ifr = scoreCfi(cfi({ ratings: ['CFI'] }), { goal: 'instrument' });
  assert.equal(ifr.eligible, false); assert.match(ifr.blockers[0], /needs a CFII; this profile lists CFI/);
  const multi = scoreCfi(cfi({ ratings: ['CFI', 'CFII'] }), { goal: 'multi' });
  assert.equal(multi.eligible, false); assert.match(multi.blockers[0], /MEI/);
  const ratingOnly = scoreCfi(cfi({ ratings: ['CFI', 'CFII'], focus: ['ppl'] }), { goal: 'instrument' });
  assert.equal(ratingOnly.eligible, true); assert.equal(ratingOnly.score, WEIGHTS.goalRatingOnly);
  const focus = scoreCfi(cfi({ ratings: ['CFI', 'CFII'], focus: ['instrument'] }), { goal: 'instrument' });
  assert.equal(focus.score, WEIGHTS.goal);
  const pricey = scoreCfi(cfi({ rate: 95 }), { maxRate: 80 });
  assert.equal(pricey.eligible, false); assert.match(pricey.blockers[0], /\$95\/hr is above your \$80\/hr max/);
  assert.equal(scoreCfi(cfi({ rate: 80 }), { maxRate: 80 }).eligible, true);
  for (const g of GOALS) assert.ok(['CFI', 'CFII', 'MEI'].includes(g.needs));
});

test('matchCfis: eligible first, then best %, then points, then name; junk rows ignored', () => {
  const list = [
    cfi({ id: 'b', name: 'B', homeAirport: 'KBJC' }),
    cfi({ id: 'a', name: 'A' }),
    cfi({ id: 'z', name: 'Z', rate: 200 }),
    cfi({ id: 'c', name: 'C' }),
    null, { name: 'no id' },
  ];
  const r = matchCfis(list, { airport: 'KAPA', maxRate: 100 });
  assert.deepEqual(r.map((x) => x.cfi.id), ['a', 'c', 'b', 'z']);
  assert.equal(r.at(-1).match.eligible, false);
  // The demo directory: an instrument student at KAPA in a PA-28 on weekend afternoons
  const ranked = matchCfis(listCfis(), { airport: 'KAPA', aircraft: 'PA-28', goal: 'instrument', windows: ['sat-pm', 'sun-pm'] });
  assert.deepEqual(ranked.slice(0, 2).map((x) => x.cfi.id), ['demo-a', 'demo-c']);
  assert.equal(ranked[0].match.score, 80); assert.equal(ranked[1].match.score, 75);
  assert.ok(ranked.filter((x) => !x.match.eligible).every((x) => !x.cfi.ratings.includes('CFII')));
});

test('mock directory: fictional names only, no tail numbers / schools / clubs, valid ids and vocab, immutable', () => {
  const all = listCfis();
  assert.ok(all.length >= 5);
  const types = new Set(AIRCRAFT_TYPES.map((t) => t.id)), goals = new Set(GOALS.map((g) => g.id));
  for (const c of all) {
    assert.match(c.name, /^Demo Instructor [A-Z]$/);
    assert.equal(c.sample, true);
    assert.ok(c.ratings.includes('CFI'));
    assert.ok(c.aircraft.every((t) => types.has(t)), c.id);
    assert.ok(c.focus.every((g) => goals.has(g)), c.id);
    assert.ok(c.windows.every(isWindowKey), c.id);
    assert.ok(Object.isFrozen(c) && Object.isFrozen(c.windows));
    assert.equal(getCfi(c.id), c);
  }
  const blob = JSON.stringify(all);
  assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(blob), 'no N-number tail numbers');
  assert.ok(!/\b(school|academy|club|aviation llc|inc\.)\b/i.test(blob), 'no schools / clubs / employers');
  assert.equal(getCfi('../etc'), null); assert.equal(getCfi('demo-zz'), null); assert.equal(getCfi(undefined), null);
});

// ── record summary + selective disclosure ──
test('buildRecordSummary: reuses handoff totals (device time excluded), 90-day landings, next milestones', () => {
  const s = buildRecordSummary({ entries: E, asOf: ASOF, timeZone: 'America/Denver' });
  assert.equal(s.sample, false); assert.equal(s.asOf, '2026-10-01'); assert.equal(s.flightCount, 5);
  assert.equal(s.fields.total.value, 9.4); assert.match(s.fields.total.note, /2\.0 h training-device time excluded/);
  assert.equal(s.fields.dual.value, 8.1); assert.equal(s.fields.solo.value, 1.3);
  assert.equal(s.fields.xc.value, 3.9); assert.equal(s.fields.night.value, 2.7);
  // 90 days before 2026-10-01 = 2026-07-03: a2, a3, b1, s1 count; a1 (May) does not
  assert.deepEqual({ d: s.fields.currency90.day, n: s.fields.currency90.night, f: s.fields.currency90.flights }, { d: 5, n: 7, f: 4 });
  assert.equal(s.fields.milestones.items.length, 3);
  assert.match(s.fields.milestones.items[0].text, /Total flight time: 30\.6 h to go/);
  assert.equal(s.fields.lastFlight.value, '2026-09-20');
  assert.deepEqual(s.fields.provenance.counts, { cfi_signed: 0, imported: 1, student_entered: 4 });
  for (const f of SHARE_FIELDS) assert.ok(s.fields[f.id], 'summary has every shareable field: ' + f.id);
  const empty = buildRecordSummary({ entries: [], asOf: ASOF });
  assert.equal(empty.fields.total.value, 0); assert.equal(empty.fields.lastFlight.value, '—');
  assert.equal(fieldText(empty.fields.total), '0.0 h');
});

test('landings90: inclusive 90-day window, junk dates ignored', () => {
  const l = landings90([
    { date: '2026-07-03', dayLandings: 1 }, { date: '2026-07-02', dayLandings: 50 }, { date: '2026-10-01', nightLandings: 2 },
    { date: '2026-10-02', dayLandings: 99 }, { date: 'soon', dayLandings: 9 }, null,
  ], ASOF);
  assert.deepEqual(l, { day: 1, night: 2, flights: 2, windowDays: 90 });
});

test('pickShared: only ticked fields reach the card; unshared values never appear in its JSON', () => {
  const s = buildRecordSummary({ entries: E, asOf: ASOF });
  const card = pickShared(s, ['total', 'bogus', 'total', '__proto__']);
  assert.deepEqual(card.shared, ['total']);
  assert.deepEqual(Object.keys(card.fields), ['total']);
  const json = JSON.stringify(card);
  for (const leak of ['8.1', '1.3', '3.9', '2.7', '2026-09-20', 'currency90', 'milestones', 'provenance', 'Night', 'imported', 'Dual']) {
    assert.ok(!json.includes(leak), 'unshared value leaked: ' + leak);
  }
  // Each field individually: the card carries exactly that one key
  for (const f of SHARE_FIELDS) assert.deepEqual(Object.keys(pickShared(s, [f.id]).fields), [f.id]);
  assert.deepEqual(pickShared(s, []).fields, {});
  assert.deepEqual(pickShared(s, 'total').fields, {}, 'non-array selection shares nothing');
  // Deep copy: editing the card never touches the summary
  const c2 = pickShared(s, ['milestones']); c2.fields.milestones.items.length = 0;
  assert.equal(s.fields.milestones.items.length, 3);
  assert.deepEqual(normalizeSelection(['night', 'total', 'night']), ['total', 'night']);
  assert.ok(DEFAULT_SHARE.includes('total') && !DEFAULT_SHARE.includes('provenance'));
  assert.equal(pickShared(buildRecordSummary({ entries: E, sample: true }), ['total']).sample, true);
});

test('request card: carries only the share card + request basics; proof is a labeled prototype stub', () => {
  const s = buildRecordSummary({ entries: E, asOf: ASOF });
  const card = pickShared(s, ['solo']);
  const req = buildRequestCard({ cfi: getCfi('demo-a'), card, query: { airport: 'KAPA', aircraft: 'C172' }, overlap: ['sat-am'], goalText: 'Private pilot training',
    note: 'x'.repeat(400), commitment: 'ab'.repeat(32), now: new Date('2026-10-01T00:00:00Z') });
  assert.equal(req.cfiId, 'demo-a'); assert.equal(req.note.length, 280);
  assert.equal(req.proof.status, 'prototype-stub'); assert.equal(req.proof.label, PROOF_STUB_LABEL); assert.match(PROOF_STUB_LABEL, /PROTOTYPE/);
  assert.match(req.delivery, /Nothing was sent/);
  assert.equal(req.from, 'PilotLog student (name not shared)');
  const json = JSON.stringify(req);
  for (const leak of ['8.1', '3.9', '2.7', '2026-09-20']) assert.ok(!json.includes(leak), 'leak ' + leak);
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: null }] }), '{"a":[2,{"c":null,"d":1}],"b":1}');
  assert.equal(canonicalJson(card), canonicalJson(JSON.parse(JSON.stringify(card))));
});

// ── pages ──
test('pages: sample vs own record, escaping, no inline script/style/handlers, prototype + no FAA-compliance claims', () => {
  const d = demoData();
  const demoCtx = { demo: true, entries: d.entries, settings: {}, user: null };
  const list = renderCfiListPage(esc, { ctx: demoCtx, instructors: listCfis(), summary: summaryFor(demoCtx) });
  assert.match(list, /FIND A CFI/); assert.match(list, /SAMPLE/); assert.match(list, /PROTOTYPE PREVIEW/);
  assert.match(list, /Demo Instructor A/); assert.match(list, /<progress class="cf-bar"/);
  for (const html of [list, renderCfiProfilePage(esc, { ctx: demoCtx, cfi: getCfi('demo-c'), summary: summaryFor(demoCtx) })]) {
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    assert.ok(scripts.every((a) => /\bsrc="\/js\//.test(a) || /type="application\/json"/.test(a)), 'only external or JSON-island scripts');
    assert.ok(!/<style\b/i.test(html) && !/\sstyle=/i.test(html), 'no inline styles');
    assert.ok(!/\son[a-z]+=/i.test(html), 'no inline handlers');
    assert.ok(!/https?:\/\/(?!127\.)/.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), 'no external origins');
    assert.ok(!/FAA[- ](compliant|approved|certified)|complies with|meets FAA/i.test(html), 'no FAA-compliance claim');
    assert.match(html, /Not an FAA verification/);
  }
  // Own record (signed-in-like context) is not labelled SAMPLE and shows the student's values
  const own = { demo: false, entries: E, settings: { homeAirport: 'KBJC', aircraftLabel: 'PA-28-181' }, user: { name: 'P', account: { signedIn: true, studentId: 'stu_1' } } };
  const ownHtml = renderCfiListPage(esc, { ctx: own, instructors: listCfis(), summary: summaryFor(own) });
  assert.ok(!/Record card · SAMPLE/.test(ownHtml)); assert.match(ownHtml, /your own PilotLog logbook/);
  assert.deepEqual(defaultQuery(own), { airport: 'KBJC', aircraft: 'PA-28', goal: 'ppl', windows: [], maxRate: 0 });
  assert.equal(defaultQuery(demoCtx).airport, 'KAPA');
  // Storage scope is opaque per student
  const sc = cfiStorageScope(own);
  assert.match(sc, /^s[0-9a-f]{20}$/); assert.ok(!sc.includes('stu_1'));
  assert.equal(cfiStorageScope(demoCtx), 'sample');
  // Escaping: hostile settings never render raw
  const evil = { demo: false, entries: [{ date: '2026-09-01', aircraftId: '<img src=x>', totalTime: 1 }], settings: { timeZone: '"><script>' }, user: null };
  const evilHtml = renderCfiListPage(esc, { ctx: evil, instructors: listCfis(), summary: summaryFor(evil) });
  assert.ok(!evilHtml.includes('<img src=x>') && !evilHtml.includes('"><script>'));
  const css = cfiStylesheet();
  assert.match(css, /\.cf-card\{/); assert.ok(!/@import|url\(http/i.test(css));
});

test('nav: Find a CFI is not in the public cockpit nav', () => {
  const blob = JSON.stringify({ NAV_GROUPS, COCKPIT_NAV });
  assert.ok(!blob.includes('/cfi'));
  assert.ok(!renderNav(esc, { active: 'cfi', demo: true }).includes('href="/cfi'));
});

// ── routes ──
async function serveLegacy(env, entries = E) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cfi-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify(entries));
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, env });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise((r) => srv.close(r)) };
}

test('flag: PILOTLOG_ENABLE_CFI_PREVIEW defaults off; every non-demo /cfi route 404s when off', async () => {
  assert.equal(cfiPreviewEnabled({}), false);
  assert.equal(cfiPreviewEnabled({ PILOTLOG_ENABLE_CFI_PREVIEW: 'yes' }), false);
  assert.equal(cfiPreviewEnabled({ PILOTLOG_ENABLE_CFI_PREVIEW: 'TRUE' }), true);
  assert.equal(cfiPreviewEnabled({ PILOTLOG_ENABLE_CFI_PREVIEW: '1' }), true);
  const s = await serveLegacy({});
  try {
    // Demo-only pages (?demo=1) are covered in cfi-demo-gating.test.mjs; everything else is 404 while the flag is off.
    for (const p of ['/cfi', '/cfi/demo-a', '/cfi/me', '/cfi/chrome.css', '/api/cfi/instructors', '/api/cfi/match?airport=KAPA', '/api/cfi/record?fields=total']) {
      const r = await fetch(s.base + p); assert.equal(r.status, 404, p); await r.arrayBuffer();
    }
  } finally { await s.close(); }
});

test('routes (flag on): strict CSP + headers, SAMPLE with ?demo=1, profile, 404, JSON APIs, assets', async () => {
  const s = await serveLegacy(ON);
  try {
    let r = await fetch(s.base + '/cfi?demo=1');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(CFI_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.match(CFI_CSP, /script-src 'self'(;|$)/); assert.match(CFI_CSP, /style-src 'self'(;|$)/);
    assert.match(CFI_CSP, /frame-ancestors 'none'/); assert.match(CFI_CSP, /form-action 'none'/);
    assert.ok(!/unsafe-|wasm|\*|https?:/.test(CFI_CSP), 'no CSP loosening or external origins');
    let html = await r.text();
    assert.match(html, /Record card · SAMPLE/); assert.match(html, /<script type="module" src="\/js\/cfi\/cfi.js"><\/script>/);
    const island = JSON.parse(html.match(/<script type="application\/json" id="cfiData">([\s\S]*?)<\/script>/)[1]);
    assert.equal(island.demo, true); assert.equal(island.page, 'list'); assert.equal(island.summary.sample, true); assert.equal(island.scope, 'sample');
    assert.equal(island.instructors.length, listCfis().length);

    r = await fetch(s.base + '/cfi'); html = await r.text();
    const own = JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]);
    assert.equal(own.demo, false); assert.equal(own.summary.sample, false); assert.equal(own.summary.fields.total.value, 9.4, 'legacy mode reads the file logbook');

    r = await fetch(s.base + '/cfi/demo-c?demo=1'); assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), CFI_CSP);
    html = await r.text(); assert.match(html, /DEMO INSTRUCTOR C/); assert.match(html, /Instructor side · request inbox/); assert.match(html, /data-page="profile"/);
    r = await fetch(s.base + '/cfi/not-a-cfi?demo=1'); assert.equal(r.status, 404); assert.equal(r.headers.get('content-security-policy'), CFI_CSP); await r.text();

    r = await fetch(s.base + '/api/cfi/match?airport=kapa&aircraft=PA-28&goal=instrument&windows=sat-pm,sun-pm,nope&maxRate=85');
    let j = await r.json();
    assert.deepEqual(j.query, { airport: 'KAPA', aircraft: 'PA-28', goal: 'instrument', windows: ['sat-pm', 'sun-pm'], maxRate: 85 });
    assert.deepEqual(j.matches.slice(0, 2).map((m) => m.id), ['demo-a', 'demo-c']); assert.ok(j.matches.every((m) => typeof m.pct === 'number' && Array.isArray(m.reasons)));
    r = await fetch(s.base + '/api/cfi/instructors'); j = await r.json(); assert.equal(j.sample, true); assert.equal(j.instructors.length, listCfis().length);

    r = await fetch(s.base + '/api/cfi/record?fields=total');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const txt = await r.text(); j = JSON.parse(txt);
    assert.deepEqual(j.card.shared, ['total']); assert.equal(j.card.fields.total.value, 9.4);
    for (const leak of ['8.1', '3.9', '2.7', '2026-09-20', 'milestones']) assert.ok(!txt.includes(leak), 'record API leaked ' + leak);
    r = await fetch(s.base + '/api/cfi/record?demo=1'); j = await r.json(); assert.deepEqual(j.card.fields, {}); assert.equal(j.demo, true);

    r = await fetch(s.base + '/cfi/chrome.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/); await r.text();
    for (const f of ['cfi.js', 'match.js', 'share.js']) {
      r = await fetch(s.base + '/js/cfi/' + f); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/);
      const js = await r.text(); assert.ok(!/innerHTML|eval\(|new Function/.test(js), f + ' renders with DOM APIs only');
      assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(js), f + ' sends nothing over the network');
    }
  } finally { await s.close(); }
});

// ── accounts v2: per-student isolation (needs Postgres) ──
const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };

pgTest('accounts v2: signed in = own logbook only (?demo=1 ignored); signed out = SAMPLE; other students never leak', async () => {
  const schema = 's_' + process.pid + '_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query('CREATE SCHEMA ' + schema);
  const u = new URL(TEST_DB); u.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 8 });
  let srv;
  try {
    await migrate(pool); await migrateAccountsV2(pool);
    const app = express(); app.use(express.json());
    registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 });
    const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cfia-'));
    fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify([{ id: 'legacy1', date: '2026-01-01', aircraftId: 'LEGACY-1', totalTime: 77.7, dual: 77.7 }]));
    registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope, env: ON });
    srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const base = 'http://127.0.0.1:' + srv.address().port;
    const student = async () => { const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]); const s = await createSession(pool, { studentId: id }); return { id, cookie: 'pl_sid=' + s.token }; };
    const call = (method, p, who, body) => fetch(base + p, { method, redirect: 'manual',
      headers: { ...(who ? { cookie: who.cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), origin: base }, body: body ? JSON.stringify(body) : undefined });
    const A = await student(), B = await student();
    assert.equal((await call('POST', '/api/cockpit/entries', A, { date: '2026-10-01', aircraftId: 'N0000A', totalTime: 4.4, dual: 4.4, dayLandings: 3 })).status, 201);
    assert.equal((await call('POST', '/api/cockpit/entries', B, { date: '2026-10-02', aircraftId: 'N0000B', totalTime: 6.6, solo: 6.6, dayLandings: 3 })).status, 201);
    assert.equal((await call('PUT', '/api/cockpit/settings', A, { homeAirport: 'KBJC' })).status, 200);

    const island = async (p, who) => { const h = await (await call('GET', p, who)).text(); return { h, d: JSON.parse(h.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]) }; };
    let { h, d } = await island('/cfi?demo=1', A);
    assert.equal(d.demo, false, '?demo=1 is ignored when signed in'); assert.equal(d.summary.fields.total.value, 4.4);
    assert.equal(d.defaults.airport, 'KBJC'); assert.match(d.scope, /^s[0-9a-f]{20}$/); assert.ok(!h.includes(A.id) && !h.includes(B.id));
    assert.ok(!h.includes('6.6') && !h.includes('77.7'), 'no other student / legacy data');
    ({ d } = await island('/cfi', B)); assert.equal(d.summary.fields.total.value, 6.6); assert.notEqual(d.scope, (await island('/cfi', A)).d.scope);
    ({ h, d } = await island('/cfi', null)); assert.equal(d.demo, true); assert.equal(d.summary.sample, true); assert.ok(!h.includes('4.4 h') && !h.includes('77.7'));
    const r = await call('GET', '/api/cfi/record?fields=solo', A); const j = await r.json();
    assert.deepEqual(Object.keys(j.card.fields), ['solo']); assert.equal(j.card.fields.solo.value, 0); assert.ok(!JSON.stringify(j).includes('4.4'));
  } finally {
    if (srv) await new Promise((r) => srv.close(r));
    await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end();
  }
});
