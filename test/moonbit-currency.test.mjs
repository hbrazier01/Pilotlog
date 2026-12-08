/**
 * MoonBit rules kernel, slice 1: 90-day takeoff/landing recency (prototype computation, not an
 * FAA determination). Runs the committed MoonBit -> JS artifact (public/js/rules/currency-kernel.mbt.js)
 * through its adapter and differential-tests it against PilotLog's production JS currency code
 * (pilotlog-cli/src/lib/readiness.mjs, the reference oracle) and an independent naive reference on
 * thousands of seeded random logbooks. Also checks the off-by-default flag / shadow compare and that
 * the receipt hashes match the committed files. No MoonBit toolchain needed: CI runs only the compiled JS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from '../public/js/rules/currency-kernel.mbt.js';
import { currencySummary, dayNumber, dayToIso, bucketize, evaluateBuckets, QUALIFYING, KERNEL_VERSION, PROTOTYPE_LABEL } from '../public/js/rules/currency.js';
import { computePassengerCurrencyDomain, computeNightCurrencyDomain, computeReadiness } from '../pilotlog-cli/src/lib/readiness.mjs';
import { mbKernelEnabled, shadowCompareCurrency, MB_KERNEL_FLAG } from '../pilotlog-cli/src/lib/rules/mbKernel.mjs';
import { RULES_RECEIPT_SOURCES, RULES_RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-rules-receipt.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const iso = (n) => dayToIso(n);
const ORACLE = { day: computePassengerCurrencyDomain, night: computeNightCurrencyDomain };
// readiness.mjs formats dates with the host time zone; reproduce it exactly for comparison.
const fmt = (n) => new Date(new Date(n * 86400000).toISOString()).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

// Independent naive reference, written without the kernel: list every landing day in the window.
function naive(entries, today, field) {
  const days = [];
  for (const e of entries) {
    const d = dayNumber(e.date); const n = Number(e[field] || 0);
    if (d !== null && today - d >= 0 && today - d <= 90) for (let i = 0; i < n; i++) days.push(d);
  }
  days.sort((a, b) => b - a);
  if (days.length < 3) return { count: days.length, expiryDay: null };
  return { count: days.length, expiryDay: days[2] + 90, third: days[2] };
}

function randomLogbook(r, today, mode) {
  const n = mode === 'dense' ? int(r, 20, 150) : int(r, 0, 60);
  const entries = [];
  for (let i = 0; i < n; i++) {
    let age;
    if (mode === 'boundary') age = r() < 0.5 ? int(r, 86, 95) : int(r, 72, 80); // window edge + 14-day warning edge
    else if (mode === 'sparse') age = int(r, 0, 400);
    else age = int(r, 0, 200);
    const pick = r();
    const dayLandings = pick < 0.35 ? 0 : pick < 0.8 ? int(r, 1, 3) : int(r, 4, mode === 'dense' ? 40 : 12);
    const nightLandings = r() < 0.7 ? 0 : int(r, 1, 6);
    entries.push({ date: iso(today - age), dayLandings, nightLandings, totalTime: 1.2 });
  }
  return entries;
}

function checkAgainstOracle(entries, today, label) {
  const asOf = new Date(today * 86400000).toISOString(); // UTC midnight: same calendar day the kernel uses
  const mb = currencySummary(entries, iso(today), { night: 'nightLandings' });
  for (const [kind, field] of [['day', 'dayLandings'], ['night', 'nightLandings']]) {
    const js = ORACLE[kind](entries, asOf);
    const k = mb[kind];
    const ref = naive(entries, today, field);
    assert.equal(k.status, js.status, `${label} ${kind}: status kernel=${k.status} js=${js.status}`);
    assert.equal(k.count, ref.count, `${label} ${kind}: count`);
    assert.equal(k.current, ref.count >= 3, `${label} ${kind}: current iff >= 3`);
    assert.equal(k.needed, Math.max(0, 3 - ref.count), `${label} ${kind}: needed`);
    if (ref.count >= 3) {
      assert.equal(k.expiresOn, iso(ref.expiryDay), `${label} ${kind}: expiry`);
      assert.equal(k.daysLeft, ref.expiryDay - today, `${label} ${kind}: daysLeft`);
      assert.equal(k.thirdMostRecentOn, iso(ref.third));
    } else {
      assert.equal(k.expiresOn, null); assert.equal(k.daysLeft, null);
    }
    if (js.status === 'needs_attention') { // oracle text carries days left and the expiry date
      const m = /expires in (\d+) days? \(([^)]+)\)/.exec(js.problem);
      assert.ok(m, js.problem);
      assert.equal(Number(m[1]), k.daysLeft, `${label} ${kind}: oracle daysLeft`);
      assert.equal(m[2], fmt(dayNumber(k.expiresOn)), `${label} ${kind}: oracle expiry date`);
    }
    if (js.status === 'not_current') {
      const m = /^Fly (\d+) /.exec(js.nextAction);
      assert.ok(m, js.nextAction);
      assert.equal(Number(m[1]), k.needed, `${label} ${kind}: oracle needed`);
    }
  }
}

export const DIFFERENTIAL = { standard: 4000, boundary: 2000, dense: 1000, sparse: 1000 };

// ---------------------------------------------------------------- differential vs. the JS oracle
test('differential: kernel == readiness.mjs oracle == naive reference on 8,000 seeded random logbooks', () => {
  const r = rng(61057);
  let n = 0; const seen = { current: 0, needs_attention: 0, not_current: 0 };
  for (const [mode, count] of Object.entries(DIFFERENTIAL)) {
    for (let i = 0; i < count; i++) {
      const today = dayNumber('2019-01-01') + int(r, 0, 3650); // ten years, leap days included
      const entries = randomLogbook(r, today, mode);
      checkAgainstOracle(entries, today, `${mode}#${i}`);
      const s = currencySummary(entries, iso(today), { night: 'nightLandings' });
      seen[s.day.status]++; seen[s.night.status]++; n++;
    }
  }
  assert.equal(n, 8000);
  for (const [k, v] of Object.entries(seen)) assert.ok(v > 200, `${k} exercised (${v})`);
});

test('differential: exhaustive single-landing ages and 3-landing threshold around every window edge', () => {
  const today = dayNumber('2026-12-07');
  // (future-dated entries are a documented divergence and are tested in the adapter test)
  for (let age = 0; age <= 95; age++) {
    for (let n = 0; n <= 4; n++) {
      checkAgainstOracle([{ date: iso(today - age), dayLandings: n, nightLandings: n }], today, `age${age} n${n}`);
      checkAgainstOracle([{ date: iso(today - 1), dayLandings: 2, nightLandings: 1 }, { date: iso(today - age), dayLandings: n, nightLandings: 2 * n }], today, `pair age${age} n${n}`);
    }
  }
});

test('timestamp asOf: same answer as the oracle except on the window-start day (documented)', () => {
  const r = rng(4242);
  for (let i = 0; i < 1500; i++) {
    const today = dayNumber('2024-01-01') + int(r, 0, 1000);
    const entries = randomLogbook(r, today, 'standard').filter((e) => dayNumber(e.date) !== today - 90);
    const asOf = new Date(today * 86400000 + int(r, 1, 86399999)).toISOString();
    const mb = currencySummary(entries, asOf, { night: 'nightLandings' });
    assert.equal(mb.asOf, iso(today));
    assert.equal(mb.day.status, computePassengerCurrencyDomain(entries, asOf).status, `#${i} day`);
    assert.equal(mb.night.status, computeNightCurrencyDomain(entries, asOf).status, `#${i} night`);
  }
  // On the window-start day the oracle's rolling 90 x 24 h cutoff excludes a landing logged exactly
  // 90 calendar days ago once asOf is past midnight UTC; the kernel's calendar-day window keeps it.
  const today = dayNumber('2026-12-07');
  const e = [{ date: iso(today - 90), dayLandings: 3 }];
  assert.equal(currencySummary(e, '2026-12-07T15:00:00Z').day.status, 'needs_attention');
  assert.equal(computePassengerCurrencyDomain(e, '2026-12-07T15:00:00Z').status, 'not_current');
});

// ---------------------------------------------------------------- properties
test('monotonicity: adding a qualifying landing never makes the result less current (5,000 cases)', () => {
  const r = rng(7);
  const rank = { not_current: 0, needs_attention: 1, current: 2 };
  for (let i = 0; i < 5000; i++) {
    const today = dayNumber('2025-06-01') + int(r, 0, 500);
    const entries = randomLogbook(r, today, i % 2 ? 'boundary' : 'standard');
    const before = currencySummary(entries, iso(today));
    const extra = { date: iso(today - int(r, -5, 100)), dayLandings: int(r, 1, 3), nightFullStops: int(r, 0, 2) };
    const after = currencySummary([...entries, extra], iso(today));
    for (const k of ['day', 'night']) {
      assert.ok(rank[after[k].status] >= rank[before[k].status], `#${i} ${k} status`);
      assert.ok(after[k].count >= before[k].count);
      if (before[k].current) assert.ok(after[k].daysLeft >= before[k].daysLeft, `#${i} ${k} daysLeft`);
    }
  }
});

test('kernel artifact: raw exports, invalid input, version', () => {
  const b = new Array(91).fill(0); b[0] = 3;
  assert.deepEqual(K.currency_eval(b, 20000), [2, 3, 0, 90, 20090, 0]);
  assert.equal(K.currency_eval(b.slice(0, 90), 20000)[0], -1);
  assert.equal(K.currency_eval(b, -1)[0], -1);
  b[4] = 10001; assert.equal(K.currency_eval(b, 20000)[0], -1);
  b[4] = -1; assert.equal(K.currency_eval(b, 20000)[0], -1);
  assert.equal(KERNEL_VERSION, 'pilotlog-rules-currency/0.1.0');
  assert.equal(evaluateBuckets(new Array(5).fill(0), 20000).status, 'invalid');
});

// ---------------------------------------------------------------- adapter (tested, not proven)
test('adapter: date conversion, leap years, window selection, bad data', () => {
  assert.equal(dayNumber('1970-01-01'), 0);
  assert.equal(dayNumber('2024-02-29') - dayNumber('2024-02-28'), 1);
  assert.equal(dayNumber('2023-02-29'), null);
  assert.equal(dayNumber('2026-13-01'), null);
  assert.equal(dayNumber('nope'), null);
  assert.equal(dayNumber('2026-12-07T23:59:59Z'), dayNumber('2026-12-07'));
  assert.equal(dayNumber(new Date(Date.UTC(2026, 11, 7, 6))), dayNumber('2026-12-07'));
  assert.equal(dayToIso(dayNumber('2028-02-29')), '2028-02-29');
  const today = dayNumber('2026-12-07');
  const b = bucketize([
    { date: '2026-12-08', dayLandings: 9 },             // future: ignored
    { date: '2026-12-07', dayLandings: 1 },             // age 0
    { date: '2026-09-08', dayLandings: 2 },             // age 90: in
    { date: '2026-09-07', dayLandings: 5 },             // age 91: out
    { date: '2026-12-01T18:00:00Z', dayLandings: 1 },   // timestamp: its calendar day
    { date: 'bad', dayLandings: 4 }, null, 'x',
    { date: '2026-12-06', dayLandings: -2 }, { date: '2026-12-06', dayLandings: 'NaN' }, { date: '2026-12-06', dayLandings: 2.9 },
    { date: '2026-12-05', dayLandings: 1e9 },           // clamped to 10,000 per day
  ], today, QUALIFYING.day);
  assert.equal(b.length, 91);
  assert.deepEqual([b[0], b[1], b[2], b[6], b[90]], [1, 2, 10000, 1, 2]);
  assert.equal(b.reduce((s, x) => s + x, 0), 10006);
  assert.throws(() => currencySummary([], 'not a date'), RangeError);
});

test('night: full stops preferred (nightFullStops ?? nightLandings); nightLandings mode matches the oracle field', () => {
  const t = '2026-12-07';
  const e = [{ date: '2026-12-01', nightLandings: 3, nightFullStops: 1 }, { date: '2026-11-20', nightLandings: 2 }];
  assert.equal(currencySummary(e, t).night.count, 3);             // 1 full stop + 2 (no full-stop field)
  assert.equal(currencySummary(e, t, { night: 'nightLandings' }).night.count, 5);
  assert.equal(currencySummary([{ date: '2026-12-01', nightLandings: 3, nightFullStops: 0 }], t).night.status, 'not_current');
  const s = currencySummary([], t);
  assert.equal(s.label, PROTOTYPE_LABEL); assert.equal(s.windowDays, 90); assert.equal(s.windowStart, '2026-09-08');
  assert.deepEqual(s.day, { status: 'not_current', current: false, count: 0, needed: 3, daysLeft: null, expiresOn: null, thirdMostRecentOn: null });
});

// ---------------------------------------------------------------- flag + shadow compare
test('PILOTLOG_ENABLE_MB_KERNEL is off by default; production readiness output is unchanged', async () => {
  assert.equal(MB_KERNEL_FLAG, 'PILOTLOG_ENABLE_MB_KERNEL');
  assert.equal(mbKernelEnabled({}), false);
  assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: '1' }), false);
  assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: 'true' }), true);
  const entries = [{ date: '2026-11-30', dayLandings: 3, nightLandings: 1, totalTime: 50 }];
  const prev = process.env.PILOTLOG_ENABLE_MB_KERNEL;
  const quiet = console.log; console.log = () => {};
  try {
    delete process.env.PILOTLOG_ENABLE_MB_KERNEL;
    const off = computeReadiness({ pilotPhase: 'ppl_complete' }, entries, null, null, '2026-12-07T00:00:00.000Z');
    process.env.PILOTLOG_ENABLE_MB_KERNEL = 'true';
    const on = computeReadiness({ pilotPhase: 'ppl_complete' }, entries, null, null, '2026-12-07T00:00:00.000Z');
    assert.deepEqual(on, off, 'flag never changes the readiness response');
  } finally {
    console.log = quiet;
    if (prev === undefined) delete process.env.PILOTLOG_ENABLE_MB_KERNEL; else process.env.PILOTLOG_ENABLE_MB_KERNEL = prev;
  }
});

test('shadow compare: silent when kernel and JS agree, logs mismatches only outside production', async () => {
  const r = rng(99); const logs = [];
  for (let i = 0; i < 300; i++) {
    const today = dayNumber('2026-01-01') + int(r, 0, 300);
    const m = await shadowCompareCurrency(randomLogbook(r, today, 'boundary'), new Date(today * 86400000 + 3600e3).toISOString(), { passenger: computePassengerCurrencyDomain, night: computeNightCurrencyDomain }, { env: { NODE_ENV: 'test' }, log: (...a) => logs.push(a) });
    assert.deepEqual(m, []);
  }
  assert.equal(logs.length, 0);
  const wrong = { passenger: () => ({ status: 'current' }), night: () => ({ status: 'current' }) };
  const e = [{ date: '2026-12-01', dayLandings: 1 }, { date: '2027-01-01', dayLandings: 5 }];
  let m = await shadowCompareCurrency(e, '2026-12-07', wrong, { env: { NODE_ENV: 'development' }, log: (...a) => logs.push(a) });
  assert.equal(m.length, 2); assert.equal(logs.length, 1); assert.match(String(logs[0][0]), /mb-kernel/);
  assert.match(m[0].note, /future-dated/);
  m = await shadowCompareCurrency(e, '2026-12-07', wrong, { env: { NODE_ENV: 'production' }, log: (...a) => logs.push(a) });
  assert.equal(m.length, 2); assert.equal(logs.length, 1, 'never logs in production');
});

// ---------------------------------------------------------------- hygiene + receipt
test('no FAA-compliance claims; strict-CSP-safe artifact', () => {
  for (const f of ['public/js/rules/currency.js', 'pilotlog-cli/src/lib/rules/mbKernel.mjs', 'docs/moonbit-rules-kernel.md', 'docs/moonbit-rules-receipt.md']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /not an FAA determination/i, `${f}: prototype label`);
    assert.ok(!/FAA[- ](compliant|approved|certified)/i.test(src.replace(/not (an? )?FAA[- ](compliant|approved|certified)/gi, '')), `${f}: no compliance claim`);
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(src), `${f}: no N-number`);
  }
  const art = fs.readFileSync('public/js/rules/currency-kernel.mbt.js', 'utf8');
  assert.ok(!/\beval\s*\(|new Function|WebAssembly/.test(art), 'plain JS, nothing evaluated at runtime');
});

test('production hooks stay flag-gated shadow calls (hot production files are not content-hashed in the receipt)', () => {
  const src = fs.readFileSync('pilotlog-cli/src/lib/readiness.mjs', 'utf8');
  assert.match(src, /if \(mbKernelEnabled\(\)\) \{\s*shadowCompareCurrency\(entries, asOf, \{ passenger: computePassengerCurrencyDomain, night: computeNightCurrencyDomain \}\)\.catch\(\(\) => \{\}\);/);
});

test('rules receipt is hash-bound to the committed sources and artifact', () => {
  const rec = JSON.parse(fs.readFileSync('docs/moonbit-rules-receipt.json', 'utf8'));
  assert.equal(rec.schema, 'pilotlog-moonbit-receipt/1');
  assert.deepEqual(rec.sources.map((s) => s.path), RULES_RECEIPT_SOURCES);
  for (const s of rec.sources) assert.deepEqual(s, fileEntry(s.path), `${s.path} changed: rerun scripts/build-moonbit-rules.sh`);
  assert.deepEqual(rec.artifacts.map((a) => a.path), RULES_RECEIPT_ARTIFACTS);
  for (const a of rec.artifacts) { const f = fileEntry(a.path); assert.equal(a.sha256, f.sha256, a.path); assert.equal(a.bytes, f.bytes); }
  assert.equal(rec.verdict.math_int_prelude.result, 'success');
  assert.ok(rec.proven.length >= 10 && rec.proven.every((p) => p.math_int === 'proved'), 'every listed property proved under the math-int prelude');
  assert.ok(rec.tested.length > 0 && rec.not_covered.length > 0);
  const md = fs.readFileSync('docs/moonbit-rules-receipt.md', 'utf8');
  for (const a of rec.artifacts) assert.ok(md.includes(a.sha256), 'md lists the artifact hash');
});
