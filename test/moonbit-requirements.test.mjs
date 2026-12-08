/**
 * MoonBit rules kernel, slice 3: 61.109(a)-style solo / cross-country requirements (prototype
 * computation, not an FAA determination). Runs the committed MoonBit -> JS artifact
 * (public/js/rules/requirements-kernel.mbt.js) through its adapter and differential-tests it against
 * PilotLog's own evaluate61109a (pilotlog-cli/src/lib/checkride/requirements.mjs, the reference oracle)
 * on thousands of seeded random logbooks, including logbooks tuned to land exactly on, one tenth
 * below and one tenth above each requirement. Also checks the parts decided in JS (which flights
 * count, the checkride-prep window, chunk combining), the off-by-default flag / shadow compare and
 * that the receipt hashes match. No MoonBit toolchain needed: CI runs only the compiled JS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from '../public/js/rules/requirements-kernel.mbt.js';
import { requirementsSummary, entryRow, prepWindowStart as adapterWindow, PPL_ASEL_MINIMUMS as ADAPTER_MINIMUMS, CHUNK, KERNEL_VERSION, PROTOTYPE_LABEL } from '../public/js/rules/requirements.js';
import { evaluate61109a, evaluate61109aJs, prepWindowStart, PPL_ASEL_MINIMUMS } from '../pilotlog-cli/src/lib/checkride/requirements.mjs';
import { mbKernelEnabled, shadowCompareRequirements, exactPercentTie, floatShortfall, MB_KERNEL_FLAG } from '../pilotlog-cli/src/lib/rules/mbRequirements.mjs';
import { REQS_RECEIPT_SOURCES, REQS_RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-requirements-receipt.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const tenth = (v) => v / 10;
const DAY = 86400000;
const ASOF = '2026-10-13T12:00:00Z';
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

function randomEntry(r, asOfMs) {
  const t = r() < 0.04 ? 0 : int(r, 1, 40);
  const kind = r();
  let dual = 0, solo = 0;
  if (kind < 0.5) dual = t; else if (kind < 0.62) { dual = int(r, 0, t); solo = int(r, 0, t - dual); } else if (kind < 0.85) solo = t;
  const e = { totalTime: tenth(t), dual: tenth(dual), solo: tenth(solo) };
  if (r() < 0.45) e.xc = tenth(int(r, 0, Math.max(t, 1)));
  if (r() < 0.25) e.night = tenth(int(r, 0, Math.max(t, 1)));
  if (r() < 0.2) e.simulatedInstrument = tenth(int(r, 0, 15));
  if (r() < 0.1) e.actualInstrument = tenth(int(r, 0, 12));
  if (r() < 0.06) e.soloXC = tenth(int(r, 0, 20));
  if (r() < 0.5) e.xcDistanceNm = tenth(int(r, 0, 2600));
  if (r() < 0.4) e.fullStopPoints = int(r, 0, 4);
  if (r() < 0.4) e.longestLegNm = tenth(int(r, 0, 900));
  if (r() < 0.3) e.towerFullStops = int(r, 0, 5);
  if (r() < 0.3) e.nightTakeoffs = int(r, 0, 6);
  if (r() < 0.3) e.nightLandings = int(r, 0, 6);
  if (r() < 0.3) e.nightFullStops = int(r, 0, 6);
  if (r() < 0.03) e.nightTakeoffs = null;
  if (r() < 0.15) e.checkridePrep = true;
  // shapes the oracle accepts: aliases, strings, missing dates
  if (r() < 0.05) { e.dualReceived = e.dual; delete e.dual; }
  if (r() < 0.05 && e.xc !== undefined) { e.crossCountry = e.xc; delete e.xc; }
  if (r() < 0.04) { e.total = e.totalTime; delete e.totalTime; }
  if (r() < 0.05) e.totalTime = String(e.totalTime);
  const dr = r();
  if (dr < 0.05) { /* no date */ } else if (dr < 0.07) e.date = 'not a date';
  else e.date = isoDay(asOfMs + int(r, -200, 6) * DAY);
  return e;
}
const SIZES = [0, 1, 2, 63, 64, 65, 127, 128, 129, 192, 193];
function randomLog(r, asOfMs) {
  const n = r() < 0.25 ? SIZES[int(r, 0, SIZES.length - 1)] : int(r, 0, 220);
  return Array.from({ length: n }, () => randomEntry(r, asOfMs));
}
function randomOpts(r) {
  const asOfMs = Date.parse(ASOF) + int(r, -60, 60) * DAY + int(r, 0, 86399) * 1000;
  const o = { asOf: new Date(asOfMs).toISOString() };
  if (r() < 0.5) o.testDate = isoDay(asOfMs + int(r, -40, 120) * DAY);
  if (r() < 0.12) o.minimums = { totalTime: int(r, 10, 50), dualXC: int(r, 1, 6), longXCNm: int(r, 100, 200), longXCLegNm: int(r, 20, 60), nightXCNm: int(r, 50, 150), checkridePrepMonths: int(r, 1, 3), longXCPoints: int(r, 2, 4) };
  return { opts: o, asOfMs };
}

const TIES = { n: 0, float: 0 };
function compare(entries, opts, label) {
  const js = evaluate61109aJs(entries, opts);
  const mb = requirementsSummary(entries, opts);
  assert.equal(mb.status, 'ok', label); assert.equal(mb.offGrid, 0, label);
  assert.equal(mb.asOf, js.asOf, label); assert.equal(mb.testDate, js.testDate, label);
  let floatCases = 0;
  for (const [key, r] of Object.entries(js.requirements)) {
    const m = mb.requirements[key];
    assert.ok(m, `${label} ${key} present`);
    if (floatShortfall(r, m)) { floatCases++; TIES.float++; } else assert.equal(m.met, r.met, `${label} ${key}.met: kernel=${m.met} js=${r.met}`);
    for (const f of ['actual', 'deficit', 'unit']) assert.equal(m[f], r[f], `${label} ${key}.${f}: kernel=${m[f]} js=${r[f]}`);
    if (m.pct !== r.pct) { // the one documented difference: exact-half percents, where JS float rounding can land one lower
      const sc = r.unit === 'hours' ? 10 : 1;
      assert.ok(m.pct - r.pct === 1 && exactPercentTie(Math.round(r.required * sc), Math.round(m.actual * sc)), `${label} ${key}.pct: kernel=${m.pct} js=${r.pct}`);
      TIES.n++;
    }
    assert.equal(m.required, r.required, `${label} ${key}.required`);
  }
  assert.deepEqual(Object.keys(mb.requirements), Object.keys(js.requirements));
  assert.equal(mb.metCount, js.metCount + floatCases, label); assert.equal(mb.totalCount, js.totalCount, label); assert.equal(mb.allMet, mb.metCount === mb.totalCount, label);
  if (!floatCases) assert.equal(mb.allMet, js.allMet, label);
  // the flights behind the two event requirements: same flight (same date) as the oracle's note names
  const nxc = js.requirements.nightXC.note || ''; const lsx = js.requirements.longSoloXC.note || '';
  if (mb.nightXCEntry !== null) assert.ok(nxc.startsWith(entries[mb.nightXCEntry].date + ':'), `${label} night XC flight: ${nxc}`); else assert.ok(!/^\d{4}-/.test(nxc), label);
  if (mb.longSoloXCEntry !== null) assert.ok(lsx.startsWith(entries[mb.longSoloXCEntry].date + ':'), `${label} long solo XC flight: ${lsx}`); else assert.ok(!/^\d{4}-/.test(lsx), label);
  return { js, mb };
}

// ---------------------------------------------------------------- differential vs. evaluate61109a
test('differential: kernel == evaluate61109a on 6,000 seeded random logbooks (every requirement: actual, met, deficit, percent)', () => {
  const r = rng(61109);
  const seen = { met: 0, unmet: 0, nxc: 0, lsx: 0 }; let entries = 0;
  for (let i = 0; i < 6000; i++) {
    const { opts, asOfMs } = randomOpts(r);
    const log = randomLog(r, asOfMs);
    const { js } = compare(log, opts, `#${i}`);
    entries += log.length;
    for (const q of Object.values(js.requirements)) q.met ? seen.met++ : seen.unmet++;
    if (js.requirements.nightXC.met) seen.nxc++;
    if (js.requirements.longSoloXC.met) seen.lsx++;
  }
  assert.ok(entries > 400000, `entries ${entries}`);
  assert.ok(TIES.n > 0, 'the exact-half percent case was exercised');
  assert.ok(seen.met > 5000 && seen.unmet > 20000 && seen.nxc > 300 && seen.lsx > 300, JSON.stringify(seen));
});

function addTuned(r, log, opts, js, key, delta) {
  const q = js.requirements[key]; const date = isoDay(Date.parse(opts.asOf) - DAY);
  const need = q.unit === 'hours' ? Math.round((q.required - q.actual) * 10 + delta) : Math.round(q.required - q.actual + delta);
  if (need < 0 || (q.unit === 'hours' && need > 240) || (q.unit === 'count' && need > 400)) return null;
  const h = tenth(need);
  const e = { date, totalTime: Math.max(h, 0.1) };
  if (key === 'totalTime') e.totalTime = h;
  else if (key === 'dualReceived') Object.assign(e, { dual: h, totalTime: h });
  else if (key === 'soloTime') Object.assign(e, { solo: h, totalTime: h });
  else if (key === 'dualXC') Object.assign(e, { dual: h, xc: h, totalTime: h });
  else if (key === 'nightTraining') Object.assign(e, { dual: h, night: h, totalTime: h });
  else if (key === 'instrument') Object.assign(e, { simulatedInstrument: h, totalTime: h });
  else if (key === 'soloXC') Object.assign(e, { solo: h, xc: h, totalTime: h });
  else if (key === 'checkridePrep') Object.assign(e, { dual: h, totalTime: h, checkridePrep: true, date: opts.testDate && opts.testDate <= date ? opts.testDate : date });
  else if (key === 'nightTakeoffs') Object.assign(e, { dual: 0.5, night: 0.5, totalTime: 0.5, nightTakeoffs: need });
  else if (key === 'nightFullStops') Object.assign(e, { dual: 0.5, night: 0.5, totalTime: 0.5, nightFullStops: need });
  else if (key === 'soloTowerOps') Object.assign(e, { solo: 0.5, totalTime: 0.5, towerFullStops: need });
  else return null;
  return [...log, e];
}

test('differential: logbooks tuned to land on, one below and one above each requirement (8,000 cases)', () => {
  const r = rng(24680);
  const keys = ['totalTime', 'dualReceived', 'soloTime', 'dualXC', 'nightTraining', 'instrument', 'soloXC', 'checkridePrep', 'nightTakeoffs', 'nightFullStops', 'soloTowerOps'];
  let tuned = 0; const outcome = { met: 0, unmet: 0 };
  for (let i = 0; i < 8000; i++) {
    const { opts, asOfMs } = randomOpts(r);
    const base = randomLog(r, asOfMs).slice(0, int(r, 0, 30));
    const js0 = evaluate61109aJs(base, opts);
    const key = keys[int(r, 0, keys.length - 1)];
    const delta = [-1, 0, 1][int(r, 0, 2)];
    const log = addTuned(r, base, opts, js0, key, delta);
    if (!log) continue;
    const { js, mb } = compare(log, opts, `tuned #${i} ${key} ${delta}`);
    tuned++; mb.requirements[key].met ? outcome.met++ : outcome.unmet++;
    if (js.requirements[key].actual === js.requirements[key].required) assert.ok(js.requirements[key].met || floatShortfall(js.requirements[key], mb.requirements[key]));
  }
  assert.ok(TIES.float > 0, 'the float-sum case in the JS oracle was exercised');
  assert.ok(tuned > 2500 && outcome.met > 800 && outcome.unmet > 800, `tuned ${tuned} ${JSON.stringify(outcome)}`);
});

test('differential: the two event requirements at their exact boundaries (distance, points, leg; strict vs. inclusive)', () => {
  const asOf = ASOF; const d = '2026-09-01';
  const solo = (o) => ({ date: d, totalTime: 3, solo: 3, xc: 3, ...o });
  const night = (o) => ({ date: d, totalTime: 2, dual: 2, night: 2, xc: 2, ...o });
  for (const dist of [99.9, 100, 100.1, 149.9, 150, 150.1])
    for (const pts of [2, 3, 4])
      for (const leg of [49.9, 50, 50.1]) {
        const { js, mb } = compare([solo({ xcDistanceNm: dist, fullStopPoints: pts, longestLegNm: leg })], { asOf }, `lsx ${dist}/${pts}/${leg}`);
        assert.equal(js.requirements.longSoloXC.met, dist >= 150 && pts >= 3 && leg > 50); assert.equal(mb.requirements.longSoloXC.met, js.requirements.longSoloXC.met);
      }
  for (const dist of [99.9, 100, 100.1]) {
    const { js, mb } = compare([night({ xcDistanceNm: dist })], { asOf }, `nxc ${dist}`);
    assert.equal(js.requirements.nightXC.met, dist > 100); assert.equal(mb.requirements.nightXC.met, dist > 100);
  }
  // not solo / not dual / no XC time / no night: never qualifies
  compare([solo({ solo: 0, dual: 3, xcDistanceNm: 200, fullStopPoints: 3, longestLegNm: 90 })], { asOf }, 'lsx needs solo');
  compare([night({ dual: 0 , xcDistanceNm: 200 })], { asOf }, 'nxc needs dual');
  compare([night({ xc: 0, xcDistanceNm: 200 })], { asOf }, 'nxc needs XC time');
  // the first qualifying flight is the earlier one in the list, also across chunk boundaries
  const filler = Array.from({ length: 70 }, () => ({ date: d, totalTime: 1, dual: 1 }));
  const a = [...filler, solo({ xcDistanceNm: 200, fullStopPoints: 3, longestLegNm: 60, date: '2026-09-02' }), solo({ xcDistanceNm: 300, fullStopPoints: 3, longestLegNm: 70, date: '2026-09-03' })];
  const { mb } = compare(a, { asOf }, 'first across chunks'); assert.equal(mb.longSoloXCEntry, 70); assert.equal(Math.floor(70 / CHUNK), 1);
});

test('differential: exhaustive single-entry sweep of the cross-country / night / instrument qualifying rules', () => {
  const asOf = ASOF; let n = 0;
  for (const t of [0, 1, 20, 35]) for (const d of [0, 5, 20]) for (const s of [0, 7, 20]) for (const x of [0, 4, 9, 25]) for (const c of [0, 6]) for (const ni of [0, 8, 30]) for (const [ai, si] of [[0, 0], [10, 25], [40, 0]]) {
    const e = { date: '2026-09-10', totalTime: tenth(t), dual: tenth(d), solo: tenth(s), xc: tenth(x), soloXC: tenth(c), night: tenth(ni), actualInstrument: tenth(ai), simulatedInstrument: tenth(si), nightLandings: 2, towerFullStops: 1 };
    compare([e], { asOf }, `t${t} d${d} s${s} x${x} c${c} n${ni} i${ai}/${si}`); n++;
  }
  assert.ok(n > 1500);
});

// ---------------------------------------------------------------- parts decided in JS (tested, not proven)
test('JS: which flights count (as-of filter), the checkride-prep window, and the constants', () => {
  assert.deepEqual(ADAPTER_MINIMUMS, PPL_ASEL_MINIMUMS, 'adapter copy of the minimums equals the oracle');
  assert.equal(adapterWindow('2026-10-13').toISOString(), prepWindowStart('2026-10-13').toISOString());
  const r = rng(7);
  for (let i = 0; i < 400; i++) { const td = isoDay(Date.parse('2024-01-01') + int(r, 0, 1400) * DAY); const mths = int(r, 0, 4); assert.equal(adapterWindow(td, mths).toISOString(), prepWindowStart(td, mths).toISOString()); }
  const entry = (date, extra = {}) => ({ date, totalTime: 1, dual: 1, checkridePrep: true, ...extra });
  const opts = { asOf: '2026-10-20T00:00:00Z', testDate: '2026-10-13' }; // window opens 2026-08-01
  const log = [entry('2026-07-31'), entry('2026-08-01'), entry('2026-09-15'), entry('2026-10-13'), entry('2026-10-14'), entry('2026-10-21'), entry(undefined), entry('garbage'), { date: '2026-09-01', totalTime: 1, dual: 1 }];
  const { js, mb } = compare(log, opts, 'prep window');
  assert.equal(js.requirements.checkridePrep.actual, 3); // 08-01, 09-15, 10-13 (prep on the test day counts; later ones fall after the test)
  assert.equal(mb.flown, 7); // 10-21 is after as-of; 'garbage' is not <= as-of; a missing date counts as flown
  // as-of: entries dated after it are left out; same date counts
  compare([{ date: '2026-10-13', totalTime: 2, dual: 2 }, { date: '2026-10-14', totalTime: 5, dual: 5 }], { asOf: '2026-10-13T12:00:00Z' }, 'as-of');
  // without testDate the as-of date is the test date
  compare([entry('2026-08-31'), entry('2026-07-31')], { asOf: '2026-10-13' }, 'no testDate');
  assert.throws(() => requirementsSummary([], { asOf: 'nope' }), RangeError); assert.throws(() => evaluate61109aJs([], { asOf: 'nope' }), RangeError);
});

test('JS: chunk combining for any logbook size, and order independence', () => {
  const r = rng(555); const opts = { asOf: ASOF };
  for (const n of [0, 1, 63, 64, 65, 127, 128, 129, 192, 193, 600]) {
    const log = Array.from({ length: n }, () => randomEntry(r, Date.parse(ASOF)));
    const { mb } = compare(log, opts, `n=${n}`);
    assert.equal(mb.chunks, Math.ceil(mb.flown / CHUNK));
    const sh = [...log].sort(() => r() - 0.5);
    const a = requirementsSummary(sh, opts);
    assert.deepEqual(a.requirements, mb.requirements, `n=${n} order-independent`);
  }
});

// ---------------------------------------------------------------- properties
test('monotonicity: adding a flight never lowers any actual, never un-meets a requirement, never grows a deficit (3,000 cases)', () => {
  const r = rng(31337);
  for (let i = 0; i < 3000; i++) {
    const { opts, asOfMs } = randomOpts(r);
    const log = randomLog(r, asOfMs).slice(0, 100);
    const more = [...log, randomEntry(r, asOfMs)];
    const a = requirementsSummary(log, opts), b = requirementsSummary(more, opts);
    for (const [k, q] of Object.entries(a.requirements)) {
      const p = b.requirements[k];
      assert.ok(p.actual >= q.actual, `#${i} ${k} actual`); assert.ok(!q.met || p.met, `#${i} ${k} met`);
      assert.ok(p.deficit <= q.deficit, `#${i} ${k} deficit`); assert.ok(p.pct >= q.pct, `#${i} ${k} pct`);
    }
    assert.ok(b.metCount >= a.metCount);
  }
});

test('float-sum finding: JS says met=false at exactly the minimum when tenths add up inexactly; the kernel sums whole tenths', () => {
  const log = [1, 0.2, 1.4, 0.4].map((h) => ({ date: '2026-09-0' + 1, totalTime: h, dual: h, checkridePrep: true }));
  const js = evaluate61109aJs(log, { asOf: ASOF }).requirements.checkridePrep; const mb = requirementsSummary(log, { asOf: ASOF }).requirements.checkridePrep;
  assert.equal(js.actual, 3); assert.equal(js.met, false); assert.equal(js.deficit, 0); // JS: 2.9999999999999996 >= 3 is false
  assert.equal(mb.actual, 3); assert.equal(mb.met, true); assert.equal(floatShortfall(js, mb), true);
  assert.equal(floatShortfall({ ...js, met: true }, mb), false); assert.equal(floatShortfall({ ...js, actual: 2.9 }, mb), false);
});

test('exact-half percent ties: the kernel rounds half up; the JS float answer may be one lower, nothing else is excused', () => {
  assert.equal(exactPercentTie(200, 199), true); assert.equal(exactPercentTie(200, 198), false); assert.equal(exactPercentTie(10, 10), false); assert.equal(exactPercentTie(0, 0), false);
  const js = evaluate61109aJs([{ date: '2026-09-01', totalTime: 19.9, dual: 19.9 }], { asOf: ASOF }).requirements.dualReceived;
  const mb = requirementsSummary([{ date: '2026-09-01', totalTime: 19.9, dual: 19.9 }], { asOf: ASOF }).requirements.dualReceived;
  assert.equal(mb.pct, 100); assert.ok(js.pct === 99 || js.pct === 100); assert.equal(mb.met, false); assert.equal(mb.deficit, 0.1);
});

test('percent is monotone in the logged amount and rounds halves up (what the proof states for the percent)', () => {
  for (const required of [1, 3, 7, 10, 30, 200, 400]) {
    let prev = 0;
    for (let a = 0; a <= required + 3; a++) {
      const [st, met, deficit, pct] = K.req_eval(required, a);
      assert.equal(st, 1); assert.ok(pct >= prev && pct <= 100); prev = pct;
      assert.equal(met === 1, a >= required); assert.equal(deficit, Math.max(0, required - a));
      assert.equal(pct, a >= required ? 100 : Math.floor((200 * a + required) / (2 * required)));
    }
  }
});

// ---------------------------------------------------------------- adapter (tested, not proven)
test('adapter: off-grid values get documented slack, refused input is invalid, kernel exports', () => {
  assert.equal(entryRow({ totalTime: 1.25 }).offGrid, true); assert.equal(entryRow({ totalTime: 1.2, xcDistanceNm: 100.1 }).offGrid, false);
  assert.equal(entryRow({ nightLandings: 3 }).row[8], 3); assert.equal(entryRow({ nightLandings: 3, nightTakeoffs: 0 }).row[8], 0); assert.equal(entryRow({ nightLandings: 3, nightTakeoffs: null }).row[8], 3);
  const two = [{ date: '2026-09-01', totalTime: 1.25, dual: 1.25 }, { date: '2026-09-01', totalTime: 1.25, dual: 1.25 }];
  const mb = requirementsSummary(two, { asOf: ASOF }); const js = evaluate61109aJs(two, { asOf: ASOF });
  assert.equal(js.requirements.totalTime.actual, 2.5); assert.equal(mb.requirements.totalTime.actual, 2.6); assert.equal(mb.offGrid, 2);
  for (const bad of [{ totalTime: -1 }, { totalTime: 100001 }, { towerFullStops: -2 }, { xcDistanceNm: -5 }]) {
    const s = requirementsSummary([{ date: '2026-09-01', totalTime: 1, ...bad }], { asOf: ASOF }); assert.equal(s.status, 'invalid'); assert.equal(s.requirements, null); assert.equal(s.allMet, false);
  }
  const flat = new Array(15 * 64).fill(0); flat[0] = 30; flat[64] = 30; flat[3 * 64] = 20; flat[12 * 64] = 1100; flat[5 * 64] = 10;
  const out = K.reqs_eval(flat, [1000, 1500, 3, 500]);
  assert.equal(out[0], 1); assert.equal(out[13], 20); assert.equal(out[20], 0, 'first night XC flight is entry 0'); assert.equal(out[21], -1, 'no solo XC flight');
  assert.equal(K.reqs_eval(flat.slice(1), [1000, 1500, 3, 500])[0], -1); assert.equal(K.reqs_eval(flat, [1000, 1500, 3])[0], -1);
  flat[11 * 64 + 2] = 5; assert.equal(K.reqs_eval(flat, [1000, 1500, 3, 500])[0], -1, 'prep > dual is refused');
  assert.deepEqual(Array.from(K.req_eval(400, 395)), [1, 0, 5, 99]); assert.equal(K.req_eval(-1, 1)[0], -1); assert.equal(K.req_eval(1, 10000001)[0], -1);
  assert.equal(KERNEL_VERSION, 'pilotlog-rules-requirements/0.1.0'); assert.equal(requirementsSummary([], { asOf: ASOF }).label, PROTOTYPE_LABEL);
});

// ---------------------------------------------------------------- flag + shadow compare
test('PILOTLOG_ENABLE_MB_KERNEL is off by default; evaluate61109a output is unchanged by it', () => {
  assert.equal(MB_KERNEL_FLAG, 'PILOTLOG_ENABLE_MB_KERNEL');
  assert.equal(mbKernelEnabled({}), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: '1' }), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: 'true' }), true);
  const r = rng(5); const log = randomLog(r, Date.parse(ASOF)).slice(0, 100); const opts = { asOf: ASOF, testDate: '2026-10-20' };
  const prev = process.env.PILOTLOG_ENABLE_MB_KERNEL;
  try {
    delete process.env.PILOTLOG_ENABLE_MB_KERNEL; const off = evaluate61109a(log, opts);
    process.env.PILOTLOG_ENABLE_MB_KERNEL = 'true'; const on = evaluate61109a(log, opts);
    assert.deepEqual(on, off, 'flag never changes the evaluate61109a response'); assert.deepEqual(on, evaluate61109aJs(log, opts));
  } finally { if (prev === undefined) delete process.env.PILOTLOG_ENABLE_MB_KERNEL; else process.env.PILOTLOG_ENABLE_MB_KERNEL = prev; }
});

test('shadow compare: silent when kernel and JS agree, logs mismatches only outside production', async () => {
  const r = rng(77); const logs = [];
  for (let i = 0; i < 300; i++) {
    const { opts, asOfMs } = randomOpts(r); const log = randomLog(r, asOfMs);
    assert.deepEqual(await shadowCompareRequirements(log, opts, evaluate61109aJs(log, opts), { env: { NODE_ENV: 'test' }, log: (...x) => logs.push(x) }), []);
  }
  const off = Array.from({ length: 40 }, () => ({ date: '2026-09-01', totalTime: 1.25, dual: 1.25 }));
  assert.deepEqual(await shadowCompareRequirements(off, { asOf: ASOF }, evaluate61109aJs(off, { asOf: ASOF }), { log: (...x) => logs.push(x) }), [], 'off-grid slack');
  assert.equal(logs.length, 0);
  const log = [{ date: '2026-09-01', totalTime: 2, dual: 2 }]; const good = evaluate61109aJs(log, { asOf: ASOF });
  const wrong = JSON.parse(JSON.stringify(good)); wrong.requirements.totalTime.met = true; wrong.requirements.totalTime.pct = 50;
  let m = await shadowCompareRequirements(log, { asOf: ASOF }, wrong, { env: { NODE_ENV: 'development' }, log: (...x) => logs.push(x) });
  assert.deepEqual(m.map((x) => x.field).sort(), ['met', 'pct']); assert.equal(logs.length, 1); assert.match(String(logs[0][0]), /mb-kernel/);
  m = await shadowCompareRequirements(log, { asOf: ASOF }, wrong, { env: { NODE_ENV: 'production' }, log: (...x) => logs.push(x) });
  assert.equal(m.length, 2); assert.equal(logs.length, 1, 'never logs in production');
  assert.deepEqual(await shadowCompareRequirements([{ totalTime: -1 }], { asOf: ASOF }, good), [], 'refused input is skipped, not reported');
});

// ---------------------------------------------------------------- hygiene + receipt
test('no FAA-compliance claims; strict-CSP-safe artifact; production hook is a flag-gated shadow call', () => {
  for (const f of ['public/js/rules/requirements.js', 'pilotlog-cli/src/lib/rules/mbRequirements.mjs', 'docs/moonbit-rules-kernel.md', 'docs/moonbit-requirements-receipt.md']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /not an FAA determination/i, `${f}: prototype label`);
    assert.ok(!/FAA[- ](compliant|approved|certified)/i.test(src.replace(/not (an? )?FAA[- ](compliant|approved|certified)/gi, '')), `${f}: no compliance claim`);
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(src), `${f}: no N-number`);
  }
  const art = fs.readFileSync('public/js/rules/requirements-kernel.mbt.js', 'utf8');
  assert.ok(!/\beval\s*\(|new Function|WebAssembly/.test(art), 'plain JS, nothing evaluated at runtime');
  const req = fs.readFileSync('pilotlog-cli/src/lib/checkride/requirements.mjs', 'utf8');
  assert.match(req, /export function evaluate61109a\(entries, opts = \{\}\) \{\s*const result = evaluate61109aJs\(entries, opts\);/);
  assert.match(req, /if \(mbKernelEnabled\(\)\) shadowCompareRequirements\(entries, opts, result\)\.catch\(\(\) => \{\}\);\s*return result;/);
});

test('requirements receipt is hash-bound to the committed sources and artifact', () => {
  const rec = JSON.parse(fs.readFileSync('docs/moonbit-requirements-receipt.json', 'utf8'));
  assert.equal(rec.schema, 'pilotlog-moonbit-receipt/1');
  assert.deepEqual(rec.sources.map((s) => s.path), REQS_RECEIPT_SOURCES);
  for (const s of rec.sources) assert.deepEqual(s, fileEntry(s.path), `${s.path} changed: rerun scripts/build-moonbit-requirements.sh`);
  assert.deepEqual(rec.artifacts.map((a) => a.path), REQS_RECEIPT_ARTIFACTS);
  for (const a of rec.artifacts) { const f = fileEntry(a.path); assert.equal(a.sha256, f.sha256, a.path); assert.equal(a.bytes, f.bytes); }
  assert.equal(rec.verdict.math_int_prelude.result, 'success');
  assert.ok(rec.proven.length >= 15 && rec.proven.every((p) => p.math_int === 'proved'), 'every listed property proved under the math-int prelude');
  assert.ok(rec.tested.length > 0 && rec.not_covered.length > 0);
  const md = fs.readFileSync('docs/moonbit-requirements-receipt.md', 'utf8');
  for (const a of rec.artifacts) assert.ok(md.includes(a.sha256), 'md lists the artifact hash');
});
