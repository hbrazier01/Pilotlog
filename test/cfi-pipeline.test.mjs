/**
 * CFI-side student pipeline (/cfi/me): pipeline building (session requests + fictional SAMPLE students), accept/decline
 * transitions, projected monthly hours estimate, unshared record fields never reaching a pipeline item, profile-edit
 * validation, and the route (flag, strict CSP, tab order). No network or database needed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  STATUSES, buildPipeline, sampleStudents, fromRequestCard, setStatus, statusOf, countByStatus, estimateFor, projectedHours,
  goalIdOf, ESTIMATE_ASSUMPTION, WEEKS_PER_MONTH,
} from '../public/js/cfi/pipeline.js';
import { sanitizeProfileEdit } from '../public/js/cfi/profile.js';
import { buildRequestCard, pickShared } from '../public/js/cfi/share.js';
import { getCfi, listCfis } from '../pilotlog-cli/src/lib/cfi/directory.mjs';
import { CFI_CSP, CFI_HEADERS } from '../pilotlog-cli/src/lib/cfi/cfiPage.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ON = { PILOTLOG_ENABLE_CFI_PREVIEW: 'true' };
const A = () => getCfi('demo-a'); // KAPA (+KCFO), C172/PA-28, CFI/CFII, windows tue-eve thu-eve sat-am sat-pm sun-am

test('sample students: fictional names, each record holds only the fields that student shared', () => {
  const s = sampleStudents();
  assert.ok(s.length >= 4);
  for (const x of s) {
    assert.match(x.name, /^Demo Student \d+$/);
    assert.equal(x.sample, true);
    assert.deepEqual(Object.keys(x.record.fields).sort(), [...x.record.shared].sort());
  }
  const blob = JSON.stringify(s);
  assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(blob), 'no tail numbers');
  // The module source itself has no unshared values for the sample students (they were never written into it)
  const src = fs.readFileSync(new URL('../public/js/cfi/pipeline.js', import.meta.url), 'utf8');
  for (const v of ['0.4,', '31.7', '5.9', '3.8']) assert.ok(!src.includes('value: ' + v), 'unshared sample value in source: ' + v);
});

test('buildPipeline: session requests for this instructor first, then SAMPLE students only in demo mode; other instructors\' requests excluded', () => {
  const mine = buildRequestCard({ cfi: A(), card: pickShared({ sample: true, asOf: '2026-12-07', fields: { total: { label: 'Total time', value: 19.5, unit: 'h' } } }, ['total']),
    query: { goal: 'instrument', airport: 'KAPA', aircraft: 'PA-28', windows: ['wed-eve', 'sat-pm', 'sun-pm'] }, overlap: ['sat-pm'], goalText: 'Instrument rating', now: new Date('2026-12-08T03:00:00Z') });
  const other = buildRequestCard({ cfi: getCfi('demo-c'), card: { shared: [], fields: {} }, query: {}, now: new Date('2026-12-08T03:01:00Z') });
  const demo = buildPipeline(A(), { requests: [mine, other, null, 'junk'], includeSamples: true });
  assert.equal(demo[0].id, mine.id); assert.equal(demo[0].source, 'request');
  assert.equal(demo.length, 1 + sampleStudents().length);
  assert.ok(demo.every((i) => i.status === 'pending'));
  assert.deepEqual(demo[0].studentWindows, ['wed-eve', 'sat-pm', 'sun-pm']);
  assert.equal(demo[0].goalId, 'instrument'); assert.equal(demo[0].goal, 'Instrument rating');
  const live = buildPipeline(A(), { requests: [mine, other], includeSamples: false });
  assert.deepEqual(live.map((i) => i.id), [mine.id]);
  assert.deepEqual(buildPipeline(A(), {}), []);
});

test('fromRequestCard: older cards without query fall back to stored overlap windows and the goal label', () => {
  const old = { id: 'req-old', cfiId: 'demo-a', from: 'Sample student (SAMPLE data)', goal: 'Private pilot training', airport: 'KAPA', aircraft: 'C172',
    windows: ['sat-am'], record: { sample: true, asOf: '2026-12-01', shared: ['solo'], fields: { solo: { label: 'Solo', value: 3.2, unit: 'h' }, night: { label: 'Night', value: 9.9, unit: 'h' } } } };
  const item = fromRequestCard(old);
  assert.deepEqual(item.studentWindows, ['sat-am']); assert.equal(item.goalId, 'ppl');
  assert.deepEqual(Object.keys(item.record.fields), ['solo'], 'a field not listed in shared is dropped even if present in storage');
  assert.equal(fromRequestCard({}), null); assert.equal(fromRequestCard(null), null);
  assert.equal(goalIdOf('Instrument rating'), 'instrument'); assert.equal(goalIdOf('nope'), '');
});

test('accept / decline transitions are local, validated and reversible', () => {
  const ids = ['a', 'b'];
  let st = {};
  assert.equal(statusOf('a', st), 'pending');
  st = setStatus(st, 'a', 'accepted', ids); assert.equal(statusOf('a', st), 'accepted');
  st = setStatus(st, 'b', 'declined', ids); assert.equal(statusOf('b', st), 'declined');
  st = setStatus(st, 'a', 'declined', ids); assert.equal(statusOf('a', st), 'declined', 'accepted → declined');
  st = setStatus(st, 'a', 'pending', ids); assert.equal(statusOf('a', st), 'pending', 'back to pending');
  const before = JSON.stringify(st);
  assert.equal(JSON.stringify(setStatus(st, 'a', 'hired', ids)), before, 'unknown status ignored');
  assert.equal(JSON.stringify(setStatus(st, 'zzz', 'accepted', ids)), before, 'unknown id ignored');
  assert.equal(JSON.stringify(setStatus(st, 5, 'accepted')), before);
  const items = buildPipeline(A(), { includeSamples: true, statuses: { 'sample-student-1': 'accepted', 'sample-student-2': 'declined', 'sample-student-3': 'bogus' } });
  assert.deepEqual(countByStatus(items), { pending: 3, accepted: 1, declined: 1, all: 5 });
  assert.equal(items.find((i) => i.id === 'sample-student-3').status, 'pending');
  assert.deepEqual([...STATUSES], ['pending', 'accepted', 'declined']);
});

test('projected hours: lessons/week = shared windows (cap 3) × hours/lesson × 4.3; flight review = one lesson a year', () => {
  const cfi = A();
  const s = (windows, goalId) => ({ studentWindows: windows, goalId });
  let e = estimateFor(s(['tue-eve', 'sat-am', 'mon-am'], 'ppl'), cfi);
  assert.equal(e.lessonsPerWeek, 2); assert.equal(e.lessonHours, 2); assert.equal(e.monthly, Math.round(2 * 2 * WEEKS_PER_MONTH * 10) / 10);
  assert.match(e.text, /^2 lessons\/week × 2 h × 4\.3 weeks = 17\.2 h\/month$/);
  e = estimateFor(s(['tue-eve', 'thu-eve', 'sat-am', 'sat-pm', 'sun-am'], 'instrument'), cfi);
  assert.equal(e.lessonsPerWeek, 3, 'capped at 3'); assert.match(e.text, /capped from 5 shared windows/);
  e = estimateFor(s(['mon-am'], 'ppl'), cfi); assert.equal(e.monthly, 0);
  e = estimateFor(s(['sat-am', 'sun-am'], 'flight-review'), cfi);
  assert.equal(e.monthly, 0.1); assert.match(e.text, /one 1\.5 h lesson a year ÷ 12/);
  e = estimateFor(s(['mon-am'], 'flight-review'), cfi); assert.equal(e.monthly, 0);

  const items = buildPipeline(cfi, { includeSamples: true, statuses: { 'sample-student-1': 'accepted', 'sample-student-5': 'declined' } });
  const acc = projectedHours(items, 'accepted');
  assert.deepEqual(acc.rows.map((r) => r.id), ['sample-student-1']); assert.equal(acc.total, 25.8);
  const both = projectedHours(items, 'pending+accepted');
  assert.ok(!both.rows.some((r) => r.status === 'declined'), 'declined never counted');
  assert.equal(both.total, Math.round(both.rows.reduce((t, r) => t + r.hours, 0) * 10) / 10);
  assert.equal(both.label, 'ESTIMATE'); assert.equal(both.assumption, ESTIMATE_ASSUMPTION);
  assert.match(ESTIMATE_ASSUMPTION, /^Estimate, not a booking\./);
});

test('pipeline items never carry unshared record fields (sample students and session requests)', () => {
  const full = { sample: false, asOf: '2026-12-07', fields: {
    total: { label: 'Total time', value: 41.1, unit: 'h' }, night: { label: 'Night', value: 7.7, unit: 'h' },
    lastFlight: { label: 'Last flight date', value: '2026-11-29' }, provenance: { label: 'How entries were recorded', text: 'SECRETV' } } };
  const req = buildRequestCard({ cfi: A(), card: pickShared(full, ['total']), query: { goal: 'ppl', windows: ['sat-am'] } });
  // hand-edited storage: inject an unshared field into the stored card
  req.record.fields.night = { label: 'Night', value: 7.7, unit: 'h' };
  const items = buildPipeline(A(), { requests: [req], includeSamples: true });
  const json = JSON.stringify(items);
  for (const leak of ['7.7', '2026-11-29', 'SECRETV', '"night":{"label":"Night"', 'provenance']) assert.ok(!json.includes(leak), 'leak: ' + leak);
  const r = items.find((i) => i.id === req.id);
  assert.deepEqual(r.record.shared, ['total']);
});

test('profile edit: validates rate/airport, whitelists vocab, keeps CFI rating, never mutates the base profile', () => {
  const base = A();
  const snap = JSON.stringify(base);
  let { profile, errors } = sanitizeProfileEdit({ rate: '75', homeAirport: 'kbjc', airports: 'KAPA, kbjc, ??', blurb: 'Hi\u0000 there',
    ratings: ['MEI', 'bogus'], aircraft: ['C172', 'B747'], focus: ['instrument'], windows: ['sun-am', 'mon-eve', 'bad'] }, base);
  assert.deepEqual(errors, []);
  assert.equal(profile.rate, 75); assert.equal(profile.homeAirport, 'KBJC'); assert.deepEqual(profile.airports, ['KAPA']);
  assert.equal(profile.blurb, 'Hi there');
  assert.deepEqual(profile.ratings, ['CFI', 'MEI']);
  assert.deepEqual(profile.aircraft, ['C172']); assert.deepEqual(profile.focus, ['instrument']);
  assert.deepEqual(profile.windows, ['mon-eve', 'sun-am']);
  ({ profile, errors } = sanitizeProfileEdit({ rate: 'lots', homeAirport: '1' }, base));
  assert.equal(errors.length, 2); assert.equal(profile.rate, base.rate); assert.equal(profile.homeAirport, base.homeAirport);
  assert.equal(JSON.stringify(base), snap);
});

async function serve(env) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pipe-'));
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, env });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise((r) => srv.close(r)) };
}

test('GET /cfi/me: 404 when flag off; flag on = instructor landing with Pipeline tab first, strict CSP, ?as= picks instructor', async () => {
  let s = await serve({});
  try { const r = await fetch(s.base + '/cfi/me?demo=1'); assert.equal(r.status, 404); } finally { await s.close(); }
  s = await serve(ON);
  try {
    let r = await fetch(s.base + '/cfi/me?demo=1');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(CFI_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.ok(!/unsafe-|wasm|\*|https?:/.test(CFI_CSP));
    let html = await r.text();
    assert.match(html, /data-page="me"/);
    const tabs = [...html.matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tabs, ['pipeline', 'profile'], 'pipeline tab comes first');
    assert.match(html, /data-panel="profile" hidden/);
    for (const st of ['pending', 'accepted', 'declined', 'all']) assert.ok(html.includes('data-status="' + st + '"'), st);
    assert.match(html, /Projected monthly hours/); assert.match(html, /ESTIMATE/);
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    assert.ok(scripts.every((a) => /\bsrc="\/js\//.test(a) || /type="application\/json"/.test(a)));
    assert.ok(!/<style\b/i.test(html) && !/\sstyle=/i.test(html) && !/\son[a-z]+=/i.test(html));
    assert.ok(!/FAA[- ](compliant|approved|certified)|complies with|meets FAA/i.test(html));
    assert.match(html, /Not an FAA verification/);
    const island = JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]);
    assert.equal(island.instructor.id, 'demo-a'); assert.equal(island.demo, true); assert.equal(island.instructors.length, listCfis().length);
    r = await fetch(s.base + '/cfi/me?demo=1&as=demo-c'); html = await r.text();
    assert.equal(JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]).instructor.id, 'demo-c');
    r = await fetch(s.base + '/cfi/me?as=..%2F'); html = await r.text();
    assert.equal(JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]).instructor.id, 'demo-a');
    // /cfi/:id still resolves instructor ids
    r = await fetch(s.base + '/cfi/demo-b?demo=1'); assert.equal(r.status, 200); html = await r.text();
    assert.match(html, /href="\/cfi\/me\?demo=1">Open student pipeline/);
    for (const f of ['me.js', 'pipeline.js', 'profile.js']) {
      r = await fetch(s.base + '/js/cfi/' + f); assert.equal(r.status, 200);
      const js = await r.text();
      assert.ok(!/innerHTML|eval\(|new Function/.test(js), f);
      assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(js), f + ' sends nothing');
    }
  } finally { await s.close(); }
});
