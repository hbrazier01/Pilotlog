/**
 * MoonBit rules kernel, slice 4: ACS progress for the student record (prototype computation, not an FAA
 * determination). Runs the committed MoonBit -> JS artifact (public/js/rules/acs-kernel.mbt.js) through its adapter
 * and differential-tests it against PilotLog's own JS: buildAcsChecklist (the checkride module's production code)
 * and the JS reference in pilotlog-cli/src/lib/cfi/acsProgress.mjs. Also checks the ACS task table against the
 * published FAA-S-ACS-6C task list (test/fixtures/acs6c-task-list.tsv), the disclosure mask through the student
 * record's pickShared(), the additive `acs` field on buildRecordSummary, the flag / shadow compare, the demo pages
 * and that the receipt hashes match. No MoonBit toolchain needed: CI runs only the compiled JS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as K from '../public/js/rules/acs-kernel.mbt.js';
import { acsSummary, acsField, acsVector, marksVector, maskVector, KERNEL_VERSION, PROTOTYPE_LABEL, ACS_STATUS_CODES } from '../public/js/rules/acs.js';
import { ACS_AREAS, ACS_AREAS_WITHOUT_ASEL_TASKS, ACS_TASK_IDS, ACS_STARTS, ACS_STANDARD, acsTaskId } from '../public/js/rules/acs-table.js';
import { ACS_VECTOR, ACS_PARTS, normalizeParts, selectionFor, maskJs, fieldFromVector } from '../public/js/rules/acs-field.js';
import { acsVectorJs, acsFieldJs, marksFromChecklist, SAMPLE_ACS_MARKS } from '../pilotlog-cli/src/lib/cfi/acsProgress.mjs';
import { mbKernelEnabled, shadowCompareAcs, MB_KERNEL_FLAG } from '../pilotlog-cli/src/lib/rules/mbAcs.mjs';
import { buildAcsChecklist, isValidAcsTask, PPL_ASEL_ACS, ACS_STATUSES } from '../pilotlog-cli/src/lib/checkride/acs.mjs';
import { computeCheckride } from '../pilotlog-cli/src/lib/checkride/index.mjs';
import { buildRecordSummary } from '../pilotlog-cli/src/lib/cfi/record.mjs';
import { summaryFor, sampleContext } from '../pilotlog-cli/src/lib/cfi/routes.mjs';
import { SHARE_FIELDS, DEFAULT_SHARE, pickShared } from '../public/js/cfi/share.js';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { CFI_HEADERS } from '../pilotlog-cli/src/lib/cfi/cfiPage.mjs';
import { ACS_RECEIPT_SOURCES, ACS_RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-acs-receipt.mjs';
import { parseToc } from '../scripts/acs-task-list-excerpt.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const STATUS_NAMES = ['not_started', 'introduced', 'proficient'];
const N = ACS_TASK_IDS.length;
const PARTS_SETS = [[], ['overall'], ['areas'], ['overall', 'areas'], undefined];

function randomMarks(r, { junk = true } = {}) {
  const m = {}; const bias = r(); const mode = r(); const j = junk && mode >= 0.1;
  for (const id of ACS_TASK_IDS) {
    const x = r();
    if (mode < 0.05 || (mode >= 0.1 && x < 0.25 + 0.4 * bias)) continue; // empty record, or not stored
    const st = mode < 0.1 || r() < 0.5 ? 'proficient' : 'introduced';
    m[id] = { status: st, updatedAt: '2026-11-' + String(int(r, 10, 28)) };
    if (j && r() < 0.04) m[id] = { status: 'bogus' };
    if (j && r() < 0.03) m[id] = { status: 'not_started' };
    if (j && r() < 0.02) m[id] = null;
    if (j && r() < 0.02) m[id] = 'proficient';
  }
  if (j && r() < 0.3) { m['PA.X.A'] = { status: 'proficient' }; m['not-a-task'] = { status: 'proficient' }; m['PA.IV.G'] = { status: 'proficient' }; }
  return m;
}
const same = (a, b, label) => assert.deepEqual(a, b, label);

// ---------------------------------------------------------------- the task table vs the published list
test('task table: equals the published FAA-S-ACS-6C task list (ASEL tasks, verbatim titles) from the pinned fixture', () => {
  const fx = fs.readFileSync('test/fixtures/acs6c-task-list.tsv', 'utf8');
  assert.match(fx, /sha256 46ed6625723b0b7f37b3274cdb5170519f88baf28aec1f925286ef24909ea824/, 'same PDF as the other ACS fixtures');
  const published = []; // [{ area, title, tasks: [[letter, title, classes]] }]
  for (const line of fx.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [kind, code, title, classes] = line.split('\t');
    if (kind === 'area') published.push({ area: code, title, tasks: [] });
    else published[published.length - 1].tasks.push([code.split('.')[2], title, classes === '-' ? null : classes.split(',')]);
  }
  assert.equal(published.length, 12, 'twelve Areas of Operation in the published ACS');
  assert.equal(published.reduce((s, a) => s + a.tasks.length, 0), 61, 'sixty-one tasks in all (all aircraft classes)');
  const asel = published.map((a) => ({ area: a.area, title: a.title, tasks: a.tasks.filter((t) => !t[2] || t[2].includes('ASEL')).map((t) => [t[0], t[1]]) })).filter((a) => a.tasks.length);
  assert.deepEqual(ACS_AREAS.map((a) => ({ area: a.area, title: a.title, tasks: a.tasks.map((t) => [...t]) })), asel);
  assert.equal(ACS_AREAS.length, 11); assert.equal(N, 45); assert.equal(ACS_STARTS.length, 12);
  assert.deepEqual(ACS_AREAS_WITHOUT_ASEL_TASKS, published.filter((a) => !a.tasks.some((t) => !t[2] || t[2].includes('ASEL'))).map((a) => a.area));
  // the table-of-contents parser itself reproduces the fixture's rows from a snippet of the published layout
  const snippet = 'Table of Contents\nArea of Operation II. Preflight Procedures\n   Task D. Taxiing (ASEL, AMEL)..........13\n   Task E. Taxiing and Sailing (ASES, AMES). ....14\nArea of Operation X. Multiengine Operations\n   Task C. One Engine Inoperative (Simulated) During Straight-\n            and-Level Flight and Turns (AMEL, AMES).......60\nAppendix 1: x';
  assert.deepEqual(parseToc(snippet).map((a) => [a.area, a.title, a.tasks.map((t) => [t.letter, t.title, t.classes])]),
    [['II', 'Preflight Procedures', [['D', 'Taxiing', ['ASEL', 'AMEL']], ['E', 'Taxiing and Sailing', ['ASES', 'AMES']]]], ['X', 'Multiengine Operations', [['C', 'One Engine Inoperative (Simulated) During Straight-and-Level Flight and Turns', ['AMEL', 'AMES']]]]]);
  assert.equal(ACS_STANDARD.includes('FAA-S-ACS-6C'), true);
});

test('task table: same task ids, order and titles as the checkride module that stores the marks (one documented area-title difference)', () => {
  const prod = PPL_ASEL_ACS.filter((a) => a.tasks.length);
  assert.deepEqual(ACS_AREAS.map((a) => a.area), prod.map((a) => a.area));
  assert.deepEqual(ACS_TASK_IDS, prod.flatMap((a) => a.tasks.map(([l]) => acsTaskId(a.area, l))));
  assert.deepEqual(ACS_AREAS.flatMap((a) => a.tasks.map((t) => t[1])), prod.flatMap((a) => a.tasks.map((t) => t[1])), 'task titles');
  const diff = ACS_AREAS.map((a, i) => (a.title === prod[i].title ? null : [a.area, prod[i].title, a.title])).filter(Boolean);
  assert.deepEqual(diff, [['V', 'Performance and Ground Reference Maneuvers', 'Performance Maneuvers and Ground Reference Maneuvers']],
    'checkride/acs.mjs shortens one area title; the kernel table keeps the published wording (that module is not changed here)');
  for (const id of ACS_TASK_IDS) assert.ok(isValidAcsTask(id), id);
  assert.equal(PPL_ASEL_ACS.find((a) => a.area === 'X').tasks.length, 0, 'area X has no ASEL task there either');
  ACS_AREAS.forEach((a, i) => assert.equal(ACS_STARTS[i + 1] - ACS_STARTS[i], a.tasks.length));
  assert.ok(Object.isFrozen(ACS_AREAS) && Object.isFrozen(ACS_AREAS[0].tasks));
});

// ---------------------------------------------------------------- differential vs buildAcsChecklist / the JS reference
test('differential: kernel figures == JS reference == buildAcsChecklist on 6,000 seeded random mark sets (junk ids, bogus statuses, null entries included)', () => {
  const r = rng(61109);
  let withComplete = 0, empty = 0, full = 0;
  for (let i = 0; i < 6000; i++) {
    const marks = randomMarks(r);
    const mb = acsVector(marks); assert.equal(mb.status, 'ok');
    const js = acsVectorJs(marks);
    same(mb.vector, js, `#${i}`);
    const cl = buildAcsChecklist(marks);
    assert.equal(mb.vector[0], cl.counts.not_started); assert.equal(mb.vector[1], cl.counts.introduced); assert.equal(mb.vector[2], cl.counts.proficient);
    assert.equal(mb.vector[3], cl.total); assert.equal(mb.vector[4], cl.proficientPct, `#${i} proficientPct`);
    if (mb.vector[5] > 0) withComplete++; if (mb.vector[2] === 0 && mb.vector[1] === 0) empty++; if (mb.vector[2] === N) full++;
  }
  assert.ok(withComplete > 700 && empty > 100 && full > 100, JSON.stringify({ withComplete, empty, full }));
});

test('differential: every task at every status, every subset of areas complete (2,048), all-proficient / all-introduced / empty', () => {
  for (const id of ACS_TASK_IDS) for (const st of STATUS_NAMES) { const m = { [id]: { status: st } }; same(acsVector(m).vector, acsVectorJs(m), id + st); }
  for (let mask = 0; mask < 1 << ACS_AREAS.length; mask++) {
    const m = {}; ACS_AREAS.forEach((a, i) => { if (mask & (1 << i)) a.tasks.forEach(([l]) => { m[acsTaskId(a.area, l)] = { status: 'proficient' }; }); });
    const v = acsVector(m).vector; same(v, acsVectorJs(m), 'mask ' + mask);
    ACS_AREAS.forEach((a, i) => assert.equal(v[54 + i], (mask >> i) & 1, 'area complete exactly when all its tasks are'));
    assert.equal(v[5], [...Array(ACS_AREAS.length).keys()].filter((i) => (mask >> i) & 1).length);
  }
  const all = Object.fromEntries(ACS_TASK_IDS.map((id) => [id, { status: 'proficient' }]));
  assert.equal(acsVector(all).vector[4], 100); assert.equal(acsVector(all).vector[5], 11);
  assert.equal(acsVector({}).vector[4], 0); assert.equal(acsVector(undefined).vector[3], 45); assert.equal(acsVector(null).vector[0], 45);
  for (const bad of ['x', 7, [], [1, 2]]) assert.equal(acsVector(bad).vector[0], 45, 'non-object marks are an empty record');
});

test('percent: kernel == Math.round(c / t * 100) for every count in every area and overall (exhaustive), halves up, monotone in c', () => {
  const sizes = [...new Set([...ACS_AREAS.map((a) => a.tasks.length), N])];
  for (let ai = -1; ai < ACS_AREAS.length; ai++) {
    const ids = ai < 0 ? ACS_TASK_IDS : ACS_AREAS[ai].tasks.map(([l]) => acsTaskId(ACS_AREAS[ai].area, l));
    let prev = -1;
    for (let c = 0; c <= ids.length; c++) {
      const m = Object.fromEntries(ids.slice(0, c).map((id) => [id, { status: 'proficient' }]));
      const v = acsVector(m).vector; const pct = ai < 0 ? v[4] : v[70 + ai];
      assert.equal(pct, Math.round((c / ids.length) * 100), `area ${ai} c=${c}`);
      assert.ok(pct >= prev); prev = pct;
    }
  }
  assert.ok(sizes.includes(8) && sizes.includes(45));
  assert.equal(acsVector({ 'PA.I.A': { status: 'proficient' } }).vector[70], 13, '1 of 8 = 12.5 rounds up');
});

// ---------------------------------------------------------------- properties of the figures
test('figures are consistent: counts add up, areas partition the tasks, complete exactly when all tasks proficient (4,000 cases)', () => {
  const r = rng(24680);
  for (let i = 0; i < 4000; i++) {
    const marks = randomMarks(r); const v = acsVector(marks).vector; const mv = marksVector(marks);
    assert.equal(v[0] + v[1] + v[2], v[3]); assert.equal(v[3], N);
    let sp = 0, si = 0, sz = 0, comp = 0;
    ACS_AREAS.forEach((a, k) => {
      const tasks = mv.slice(ACS_STARTS[k], ACS_STARTS[k + 1]);
      assert.equal(v[6 + k], tasks.filter((x) => x === 2).length); assert.equal(v[22 + k], tasks.filter((x) => x === 1).length);
      assert.equal(v[38 + k], tasks.length); assert.equal(v[54 + k], tasks.every((x) => x === 2) ? 1 : 0);
      assert.ok(v[6 + k] + v[22 + k] <= v[38 + k]);
      sp += v[6 + k]; si += v[22 + k]; sz += v[38 + k]; comp += v[54 + k];
    });
    assert.equal(sp, v[2]); assert.equal(si, v[1]); assert.equal(sz, v[3]); assert.equal(comp, v[5]);
    for (let k = ACS_AREAS.length; k < 16; k++) for (const o of [6, 22, 38, 54, 70]) assert.equal(v[o + k], 0, 'unused area slots are zero');
  }
});

test('marking never lowers a figure: proficient, started and complete-area figures only rise (introduced-only may fall on promotion) (4,000 cases)', () => {
  const r = rng(31337);
  for (let i = 0; i < 4000; i++) {
    const a = randomMarks(r, { junk: false }); const b = structuredClone(a);
    for (const id of ACS_TASK_IDS) if (r() < 0.2) { const cur = ACS_STATUS_CODES[(b[id] && b[id].status) || 'not_started']; const up = Math.min(2, cur + int(r, 0, 2)); if (up > 0) b[id] = { status: STATUS_NAMES[up] }; }
    const va = acsVector(a).vector, vb = acsVector(b).vector;
    assert.ok(vb[2] >= va[2], 'proficient'); assert.ok(vb[0] <= va[0], 'not started'); assert.ok(vb[1] + vb[2] >= va[1] + va[2], 'started');
    assert.ok(vb[4] >= va[4], 'overall percent'); assert.ok(vb[5] >= va[5], 'areas complete');
    ACS_AREAS.forEach((_, k) => { assert.ok(vb[6 + k] >= va[6 + k]); assert.ok(vb[54 + k] >= va[54 + k], 'complete stays complete'); assert.ok(vb[70 + k] >= va[70 + k], 'area percent'); assert.ok(vb[22 + k] + vb[6 + k] >= va[22 + k] + va[6 + k]); });
  }
});

// ---------------------------------------------------------------- disclosure: only what is ticked
test('mask: unticked figures are 0 and ticked figures pass through; nothing unticked can influence the result (3,000 random vectors)', () => {
  const r = rng(555);
  for (let i = 0; i < 3000; i++) {
    const v1 = Array.from({ length: ACS_VECTOR }, () => int(r, 0, 1000000));
    const sel = Array.from({ length: ACS_VECTOR }, () => (r() < 0.5 ? 1 : 0));
    const v2 = v1.map((x, j) => (sel[j] === 1 ? x : int(r, 0, 1000000)));
    const m1 = Array.from(K.acs_mask(v1, sel)), m2 = Array.from(K.acs_mask(v2, sel));
    assert.equal(m1[0], 1);
    same(m1.slice(1), m2.slice(1), 'two vectors that agree on the ticked positions give the same result');
    same(m1.slice(1), v1.map((x, j) => (sel[j] === 1 ? x : 0)));
  }
});

test('parts: the field carries only the shared parts (never task ids, task marks or timestamps); unshared figures never reach it', () => {
  const r = rng(9);
  for (let i = 0; i < 600; i++) {
    const marks = randomMarks(r); const parts = PARTS_SETS[int(r, 0, PARTS_SETS.length - 1)];
    const f = acsField(marks, parts); same(f, acsFieldJs(marks, parts), 'kernel field == JS reference field');
    const want = normalizeParts(parts);
    assert.deepEqual(f.shared, want);
    assert.equal('counts' in f, want.includes('overall')); assert.equal('proficientPct' in f, want.includes('overall')); assert.equal('areasComplete' in f, want.includes('overall'));
    assert.equal('areas' in f, want.includes('areas'));
    const json = JSON.stringify(f);
    const noAreaTitles = ACS_AREAS.reduce((s, a) => s.split(a.title).join(''), json); // an area title may contain a task title
    assert.ok(!/PA\.[IVX]+\.[A-Z]/.test(json), 'no task ids'); assert.ok(!/updatedAt|"status"|not_started/.test(json), 'no marks or timestamps');
    for (const [, t] of ACS_AREAS.flatMap((a) => a.tasks)) assert.ok(!noAreaTitles.includes(t), 'no task title: ' + t);
    if (!want.includes('overall')) assert.ok(!/proficient of|tasks proficient/.test(f.text));
  }
  // overall-only: two logbooks with the same overall counts but different areas give identical shared fields
  const a = { 'PA.I.A': { status: 'proficient' }, 'PA.II.A': { status: 'introduced' } };
  const b = { 'PA.V.A': { status: 'proficient' }, 'PA.VI.A': { status: 'introduced' } };
  same(acsField(a, ['overall']), acsField(b, ['overall'])); assert.notDeepEqual(acsField(a, ['areas']), acsField(b, ['areas']));
  assert.equal(acsField(a, []).text, 'No ACS figures selected');
  same(normalizeParts(['areas', 'bogus', 'areas', '__proto__']), ['areas']); same(normalizeParts('overall'), []); same(normalizeParts(undefined), [...ACS_PARTS]);
  same(maskVector(acsVector(a).vector, ['overall']), maskJs(acsVector(a).vector, ['overall']));
  assert.equal(selectionFor(['overall']).reduce((x, y) => x + y, 0), 6); assert.equal(selectionFor(undefined).reduce((x, y) => x + y, 0), ACS_VECTOR);
});

// ---------------------------------------------------------------- the student record (#45): additive acs field, pickShared
const E = [{ id: 'e1', date: '2026-10-01', aircraftId: 'SAMPLE-1', totalTime: 1.5, dual: 1.5, dayLandings: 3 }, { id: 'e2', date: '2026-11-20', aircraftId: 'SAMPLE-1', totalTime: 1.2, dual: 1.2, night: 0.4, nightLandings: 2 }];
const ASOF = '2026-12-07T12:00:00Z';

test('record summary: acs is an additive field; every other field is identical with or without marks and with the flag on or off', () => {
  const prev = process.env.PILOTLOG_ENABLE_MB_KERNEL;
  try {
    delete process.env.PILOTLOG_ENABLE_MB_KERNEL;
    const plain = buildRecordSummary({ entries: E, asOf: ASOF, timeZone: 'America/Denver' });
    const marked = buildRecordSummary({ entries: E, asOf: ASOF, timeZone: 'America/Denver', acsMarks: SAMPLE_ACS_MARKS });
    process.env.PILOTLOG_ENABLE_MB_KERNEL = 'true';
    const flagged = buildRecordSummary({ entries: E, asOf: ASOF, timeZone: 'America/Denver', acsMarks: SAMPLE_ACS_MARKS });
    const { acs: a1, ...rest1 } = plain.fields, { acs: a2, ...rest2 } = marked.fields;
    same(rest1, rest2); same(plain.fields.acs.counts, { notStarted: 45, introduced: 0, proficient: 0, tasks: 45 });
    assert.match(plain.fields.acs.text, /No ACS tasks marked yet/);
    same(flagged, marked, 'the flag never changes the summary');
    same(Object.keys(plain.fields), ['total', 'dual', 'solo', 'xc', 'night', 'currency90', 'milestones', 'lastFlight', 'provenance', 'acs']);
    assert.deepEqual({ ...plain, fields: rest1 }.fields.milestones, plain.fields.milestones);
    for (const f of SHARE_FIELDS) assert.ok(plain.fields[f.id], 'summary has every shareable field: ' + f.id);
  } finally { if (prev === undefined) delete process.env.PILOTLOG_ENABLE_MB_KERNEL; else process.env.PILOTLOG_ENABLE_MB_KERNEL = prev; }
  assert.ok(SHARE_FIELDS.some((f) => f.id === 'acs' && f.def === false), 'acs is tickable and off by default'); assert.ok(!DEFAULT_SHARE.includes('acs'));
});

test('pickShared: ACS only when ticked; the shared card holds aggregates, never task ids, marks or titles; the other fields stay exact', () => {
  const s = buildRecordSummary({ entries: E, asOf: ASOF, acsMarks: SAMPLE_ACS_MARKS });
  assert.deepEqual(Object.keys(pickShared(s, ['acs']).fields), ['acs']);
  const without = pickShared(s, DEFAULT_SHARE); assert.ok(!('acs' in without.fields)); assert.ok(!JSON.stringify(without).includes('ACS progress'));
  for (const f of SHARE_FIELDS) assert.deepEqual(Object.keys(pickShared(s, [f.id]).fields), [f.id]);
  const card = JSON.stringify(pickShared(s, ['acs']));
  assert.ok(!/PA\.[IVX]+\.[A-Z]/.test(card)); assert.ok(!/updatedAt|bogus|not_started/.test(card)); assert.ok(!card.includes('Steep Turns'));
  assert.match(card, /9 of 45 tasks proficient/);
  const c = pickShared(s, ['acs']); c.fields.acs.areas.length = 0; assert.equal(s.fields.acs.areas.length, 11, 'the card is a deep copy');
});

test('summaryFor: real marks come from the checkride store; the demo context carries fictional SAMPLE marks', () => {
  const cr = computeCheckride(E, { acs: { 'PA.V.A': { status: 'proficient', updatedAt: '2026-11-02' }, 'PA.I.A': { status: 'introduced' }, 'PA.I.B': { status: 'bogus' } } });
  same(marksFromChecklist(cr.acs), { 'PA.V.A': { status: 'proficient' }, 'PA.I.A': { status: 'introduced' } });
  const real = summaryFor({ entries: E, cr, demo: false }, new Date(ASOF));
  assert.equal(real.sample, false); same(real.fields.acs.counts, { notStarted: 43, introduced: 1, proficient: 1, tasks: 45 });
  const demo = summaryFor(sampleContext(), new Date(ASOF));
  assert.equal(demo.sample, true); same(demo.fields.acs, acsFieldJs(SAMPLE_ACS_MARKS)); assert.match(demo.fields.acs.text, /9 of 45 tasks proficient \(20%\)/);
  assert.equal(summaryFor({ entries: E, demo: false }, new Date(ASOF)).fields.acs.counts.proficient, 0, 'no store, no marks');
  assert.deepEqual(marksFromChecklist(null), {});
});

// ---------------------------------------------------------------- the demo pages
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
test('demo pages: /cfi*?demo=1 still 200 + noindex with the same CSP and show a SAMPLE ACS option (additive, unticked); without demo still 404', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-acs-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify([{ id: 'real1', date: '2026-10-01', aircraftId: 'REALLOG', totalTime: 33.3, dual: 33.3 }]));
  const app = express(); app.use(express.json());
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    for (const p of ['/cfi?demo=1', '/cfi/demo-c?demo=1', '/cfi/me?demo=1']) {
      const res = await fetch(base + p); assert.equal(res.status, 200, p);
      for (const [k, v] of Object.entries(CFI_HEADERS)) assert.equal(res.headers.get(k), v, k);
      assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
      const html = await res.text(); assert.ok(!html.includes('REALLOG'));
      assert.ok(!/wasm-unsafe-eval/.test(res.headers.get('content-security-policy') || ''));
      if (p !== '/cfi/me?demo=1') {
        const d = JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]);
        assert.equal(d.summary.sample, true); assert.match(d.summary.fields.acs.text, /9 of 45 tasks proficient/);
        assert.ok(!/PA\.[IVX]+\./.test(JSON.stringify(d.summary.fields.acs)));
      }
      if (p === '/cfi?demo=1') {
        assert.match(html, /<input type="checkbox" data-share="acs"><span>ACS progress/, 'unticked checkbox, additive');
        assert.ok(!/data-share="acs" checked/.test(html));
        assert.ok(!/9 of 45 tasks proficient/.test(html.replace(/<script type="application\/json" id="cfiData">[\s\S]*?<\/script>/, '')), 'the default card does not show ACS');
      }
    }
    for (const p of ['/cfi', '/cfi/demo-c', '/cfi/me', '/api/cfi/record?demo=1&fields=acs']) { const res = await fetch(base + p); assert.equal(res.status, 404, p); await res.arrayBuffer(); }
  } finally { await new Promise((r) => srv.close(r)); }
});

// ---------------------------------------------------------------- adapter, flag and shadow compare
test('adapter and kernel exports: invalid input is refused, hostile keys are ignored', () => {
  assert.equal(KERNEL_VERSION, 'pilotlog-rules-acs/0.1.0'); assert.equal(acsSummary({}).label, PROTOTYPE_LABEL); assert.equal(acsSummary({}).status, 'ok');
  const ok = [...ACS_STARTS, ...new Array(17 - ACS_STARTS.length).fill(0)];
  const z = new Array(64).fill(0);
  assert.equal(K.acs_eval(z.slice(1), ok, 11)[0], -1); assert.equal(K.acs_eval(z, ok.slice(1), 11)[0], -1); assert.equal(K.acs_eval(z, ok, 0)[0], -1); assert.equal(K.acs_eval(z, ok, 17)[0], -1);
  assert.equal(K.acs_eval(z.map((_, i) => (i === 3 ? 3 : 0)), ok, 11)[0], -1); assert.equal(K.acs_eval(z.map((_, i) => (i === 3 ? -1 : 0)), ok, 11)[0], -1);
  assert.equal(K.acs_eval(z, ok.map((x, i) => (i === 0 ? 1 : x)), 11)[0], -1, 'must start at 0');
  const dup = [...ok]; dup[3] = dup[2]; assert.equal(K.acs_eval(z, dup, 11)[0], -1, 'no empty area');
  assert.equal(K.acs_eval(z, ok.map((x, i) => (i === 11 ? 65 : x)), 11)[0], -1);
  assert.equal(K.acs_eval(z, ok, 11)[0], 1);
  assert.equal(K.acs_mask(new Array(85).fill(0), new Array(86).fill(0))[0], -1); assert.equal(K.acs_mask(new Array(86).fill(0), new Array(86).fill(2))[0], -1); assert.equal(K.acs_mask(new Array(86).fill(1000001), new Array(86).fill(1))[0], -1);
  // a tiny table through the raw kernel: one area of two tasks
  const small = Array.from(K.acs_eval([2, 1, ...new Array(62).fill(0)], [0, 2, ...new Array(15).fill(0)], 1));
  assert.deepEqual(small.slice(1, 7), [0, 1, 1, 2, 50, 0]); assert.deepEqual([small[1 + 6], small[1 + 22], small[1 + 38], small[1 + 54], small[1 + 70]], [1, 1, 2, 0, 50]);
  const hostile = JSON.parse('{"__proto__":{"status":"proficient"},"constructor":{"status":"proficient"},"PA.I.A":{"status":"proficient","__proto__":{"status":"introduced"}}}');
  assert.equal(acsVector(hostile).vector[2], 1);
  assert.equal(marksVector({ 'PA.I.A': { status: 'toString' } })[0], 0, 'inherited names are not statuses');
  assert.deepEqual(ACS_STATUSES, ['not_started', 'introduced', 'proficient']);
  const s = acsSummary(SAMPLE_ACS_MARKS, { parts: ['areas'] });
  assert.equal(s.areas.length, 11); assert.equal(s.areas[1].complete, true); assert.equal(s.areas[1].notStarted, 0); assert.ok('areas' in s.field && !('counts' in s.field));
});

test('PILOTLOG_ENABLE_MB_KERNEL: off unless exactly "true"; shadow compare is silent when kernel and JS agree, logs mismatches only outside production', async () => {
  assert.equal(MB_KERNEL_FLAG, 'PILOTLOG_ENABLE_MB_KERNEL'); assert.equal(mbKernelEnabled({}), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: '1' }), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: 'true' }), true);
  const r = rng(77); const logs = [];
  for (let i = 0; i < 300; i++) {
    const marks = randomMarks(r); const parts = PARTS_SETS[int(r, 0, PARTS_SETS.length - 1)];
    assert.deepEqual(await shadowCompareAcs(marks, acsFieldJs(marks, parts), parts, { env: { NODE_ENV: 'test' }, log: (...x) => logs.push(x) }), []);
  }
  assert.equal(logs.length, 0);
  const good = acsFieldJs(SAMPLE_ACS_MARKS); const wrong = JSON.parse(JSON.stringify(good)); wrong.proficientPct = 99; wrong.areas[0].complete = true;
  let m = await shadowCompareAcs(SAMPLE_ACS_MARKS, wrong, undefined, { env: { NODE_ENV: 'development' }, log: (...x) => logs.push(x) });
  assert.deepEqual(m.map((x) => x.key).sort(), ['areas', 'proficientPct']); assert.equal(logs.length, 1); assert.match(String(logs[0][0]), /mb-kernel/);
  m = await shadowCompareAcs(SAMPLE_ACS_MARKS, wrong, undefined, { env: { NODE_ENV: 'production' }, log: (...x) => logs.push(x) });
  assert.equal(m.length, 2); assert.equal(logs.length, 1, 'never logs in production');
  assert.equal((await shadowCompareAcs(SAMPLE_ACS_MARKS, null, undefined, { env: { NODE_ENV: 'production' } })).length > 0, true);
});

// ---------------------------------------------------------------- hygiene + receipt
test('no FAA-compliance claims; strict-CSP-safe artifact; hooks are flag-gated and additive', () => {
  for (const f of ['public/js/rules/acs.js', 'public/js/rules/acs-field.js', 'public/js/rules/acs-table.js', 'pilotlog-cli/src/lib/rules/mbAcs.mjs', 'pilotlog-cli/src/lib/cfi/acsProgress.mjs', 'docs/moonbit-rules-kernel.md', 'docs/moonbit-acs-receipt.md']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /not an FAA determination/i, `${f}: prototype label`);
    assert.ok(!/FAA[- ](compliant|approved|certified)/i.test(src.replace(/not (an? )?FAA[- ](compliant|approved|certified)/gi, '')), `${f}: no compliance claim`);
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(src.replace(/\bPA\.[IVX]+/g, '')), `${f}: no N-number`);
  }
  const art = fs.readFileSync('public/js/rules/acs-kernel.mbt.js', 'utf8'); assert.ok(!/\beval\s*\(|new Function|WebAssembly/.test(art));
  const rec = fs.readFileSync('pilotlog-cli/src/lib/cfi/record.mjs', 'utf8');
  assert.match(rec, /const acs = acsFieldJs\(acsMarks\);\s*\/\/[^\n]*\n\s*if \(mbKernelEnabled\(\)\) shadowCompareAcs\(acsMarks, acs\)\.catch\(\(\) => \{\}\);\s*fields\.acs = acs;/);
  const routes = fs.readFileSync('pilotlog-cli/src/lib/cfi/routes.mjs', 'utf8');
  assert.match(routes, /acsMarks: ctx\.acsMarks \|\| marksFromChecklist\(ctx\.cr\?\.acs\)/); assert.match(routes, /acsMarks: SAMPLE_ACS_MARKS/);
});

test('ACS receipt is hash-bound to the slice\'s own sources and artifact, and does not hash production files', () => {
  const rec = JSON.parse(fs.readFileSync('docs/moonbit-acs-receipt.json', 'utf8'));
  assert.equal(rec.schema, 'pilotlog-moonbit-receipt/1');
  assert.deepEqual(rec.sources.map((s) => s.path), ACS_RECEIPT_SOURCES);
  for (const s of rec.sources) assert.deepEqual(s, fileEntry(s.path), `${s.path} changed: rerun scripts/build-moonbit-acs.sh`);
  const HOT = ['pilotlog-cli/src/lib/cfi/record.mjs', 'pilotlog-cli/src/lib/cfi/routes.mjs', 'public/js/cfi/share.js', 'pilotlog-cli/src/lib/cfi/cfiPage.mjs', 'pilotlog-cli/src/lib/checkride/acs.mjs'];
  for (const h of HOT) assert.ok(!ACS_RECEIPT_SOURCES.includes(h), 'production file is checked structurally, not hashed: ' + h);
  assert.deepEqual(rec.artifacts.map((a) => a.path), ACS_RECEIPT_ARTIFACTS);
  for (const a of rec.artifacts) { const f = fileEntry(a.path); assert.equal(a.sha256, f.sha256, a.path); assert.equal(a.bytes, f.bytes); }
  assert.equal(rec.verdict.math_int_prelude.result, 'success');
  assert.ok(rec.proven.length >= 10 && rec.proven.every((p) => p.math_int === 'proved'));
  assert.ok(rec.tested.length > 0 && rec.not_covered.length > 0);
  const md = fs.readFileSync('docs/moonbit-acs-receipt.md', 'utf8'); for (const a of rec.artifacts) assert.ok(md.includes(a.sha256));
});
