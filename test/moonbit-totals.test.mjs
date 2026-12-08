/**
 * MoonBit rules kernel, slice 2: logbook totals in tenths of an hour (prototype computation, not an
 * FAA determination). Runs the committed MoonBit -> JS artifact (public/js/rules/totals-kernel.mbt.js)
 * through its adapter and differential-tests it against PilotLog's production JS totals: computeTotals
 * in pilotlog-cli/src/readApi.mjs (its real source text is extracted and evaluated here, so the oracle is
 * the code production runs) and entryTotals in pilotlog-cli/src/lib/cockpit/entries.mjs, plus an
 * independent naive reference, on thousands of seeded random logbooks. Also checks chunk combining,
 * the entry rules, the off-by-default flag / shadow compare and that the receipt hashes match.
 * No MoonBit toolchain needed: CI runs only the compiled JS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from '../public/js/rules/totals-kernel.mbt.js';
import { totalsSummary, entryRow, CHUNK, COLUMNS, HOUR_COLUMNS, COUNT_COLUMNS, KERNEL_VERSION, PROTOTYPE_LABEL } from '../public/js/rules/totals.js';
import { entryTotals } from '../pilotlog-cli/src/lib/cockpit/entries.mjs';
import { mbKernelEnabled, shadowCompareTotals, MB_KERNEL_FLAG } from '../pilotlog-cli/src/lib/rules/mbTotals.mjs';
import { TOTALS_RECEIPT_SOURCES, TOTALS_RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-totals-receipt.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const tenth = (n) => n / 10;

// ---- the production oracle: the real computeTotals text from readApi.mjs
const apiSrc = fs.readFileSync(new URL('../pilotlog-cli/src/readApi.mjs', import.meta.url), 'utf8');
const a = apiSrc.indexOf('function computeTotalsJs(entries) {');
const b = apiSrc.indexOf('\nfunction withinDays', a);
assert.ok(a > 0 && b > a, 'found computeTotalsJs in readApi.mjs');
const computeTotals = new Function(`${apiSrc.slice(a, b)}\nreturn computeTotalsJs;`)();

// ---- random logbooks on the tenth-of-an-hour grid
function randomEntry(r, { violate = false } = {}) {
  const t = r() < 0.05 ? 0 : int(r, 1, 60);
  const kind = r();
  const dual = kind < 0.5 ? t : kind < 0.65 ? int(r, 0, t) : 0;
  const solo = kind >= 0.65 && kind < 0.85 ? t : kind >= 0.5 && kind < 0.65 ? t - dual : 0;
  const e = {
    date: '2026-01-01',
    totalTime: tenth(t), dual: tenth(dual), solo: tenth(solo),
    pic: tenth(r() < 0.5 ? solo : int(r, 0, t)),
    night: tenth(r() < 0.3 ? int(r, 0, t) : 0),
    xc: tenth(r() < 0.4 ? int(r, 0, t) : 0),
    actualInstrument: tenth(r() < 0.1 ? int(r, 0, Math.floor(t / 2)) : 0),
    simulatedInstrument: tenth(r() < 0.15 ? int(r, 0, Math.floor(t / 2)) : 0),
    dayLandings: int(r, 0, 6), nightLandings: r() < 0.3 ? int(r, 0, 4) : 0,
    approaches: r() < 0.1 ? int(r, 0, 6) : 0, holds: r() < 0.05 ? int(r, 0, 2) : 0, intercepts: r() < 0.05 ? int(r, 0, 2) : 0,
  };
  if (violate) {
    const f = ['dual', 'solo', 'pic', 'night', 'xc', 'actualInstrument', 'totalTime'][int(r, 0, 6)];
    e[f] = f === 'totalTime' ? 24.5 : tenth(t * 10 + int(r, 1, 30));
  }
  // realistic shape variety the oracle accepts: strings, 'total' alias, missing fields
  if (r() < 0.05) e.totalTime = String(e.totalTime);
  if (r() < 0.05) { e.total = e.totalTime; delete e.totalTime; }
  if (r() < 0.1) delete e.pic;
  return e;
}
const SIZES = [0, 1, 2, 63, 64, 65, 127, 128, 129, 191, 192, 193, 256];
function randomLogbook(r, opts) {
  const n = r() < 0.25 ? SIZES[int(r, 0, SIZES.length - 1)] : int(r, 0, 300);
  return Array.from({ length: n }, () => randomEntry(r, opts));
}

// independent naive reference (integers, no chunks, no kernel)
function naive(entries, profile) {
  const cols = {}; for (const c of COLUMNS) cols[c] = 0;
  for (const e of entries) {
    const t = Math.round(10 * Number(profile === 'api' ? (e.totalTime || e.total || 0) : (e.totalTime || 0)));
    cols.total += t;
    for (const c of ['dual', 'solo', 'night', 'xc']) cols[c] += Math.round(10 * Number(e[c] || 0));
    cols.pic += Math.round(10 * Number(profile === 'cockpit' ? (Number(e.pic) || Number(e.solo) || 0) : (e.pic || 0)));
    if (profile === 'api') {
      for (const c of ['actualInstrument', 'simulatedInstrument']) cols[c] += Math.round(10 * Number(e[c] || 0));
      for (const c of COUNT_COLUMNS) cols[c] += Number(e[c] || 0);
    }
  }
  return cols;
}
const entryOk = (e) => {
  const v = (x) => Math.round(10 * Number(x || 0));
  const t = v(e.totalTime || e.total), d = v(e.dual), s = v(e.solo), p = v(e.pic), n = v(e.night), x = v(e.xc), ai = v(e.actualInstrument), si = v(e.simulatedInstrument);
  return t >= 0 && t <= 240 && d >= 0 && s >= 0 && p >= 0 && n >= 0 && x >= 0 && ai >= 0 && si >= 0 && d + s <= t && p <= t && n <= t && x <= t && ai + si <= t;
};

// ---------------------------------------------------------------- differential vs. production JS
test('differential: kernel == computeTotals (readApi.mjs) == naive reference on 6,000 seeded random logbooks', () => {
  const r = rng(61109);
  let entries = 0, chunks = 0;
  for (let i = 0; i < 6000; i++) {
    const log = randomLogbook(r, { violate: r() < 0.2 });
    const js = computeTotals(log);
    const mb = totalsSummary(log, { profile: 'api' });
    const ref = naive(log, 'api');
    assert.equal(mb.status, 'ok'); assert.equal(mb.entries, log.length);
    for (const c of HOUR_COLUMNS) { // computeTotals has no solo column; solo is checked against the naive reference only
      if (c !== 'solo') { assert.equal(mb.tenths[c], Math.round(js[c] * 10), `#${i} ${c} vs oracle`); assert.equal(mb.hours[c], Math.round(js[c] * 10) / 10); }
      assert.equal(mb.tenths[c], ref[c], `#${i} ${c} vs naive`);
    }
    for (const c of COUNT_COLUMNS) { assert.equal(mb.counts[c], js[c], `#${i} ${c}`); assert.equal(mb.counts[c], ref[c]); }
    entries += log.length; chunks += mb.chunks;
  }
  assert.ok(entries > 400000 && chunks > 6000, `exercised ${entries} entries in ${chunks} chunks`);
});

test('differential: kernel == entryTotals (cockpit/entries.mjs) incl. the PIC-falls-back-to-solo rule, 4,000 logbooks', () => {
  const r = rng(24680);
  for (let i = 0; i < 4000; i++) {
    const log = randomLogbook(r, { violate: r() < 0.2 });
    const js = entryTotals(log);
    const mb = totalsSummary(log, { profile: 'cockpit' });
    for (const c of ['total', 'dual', 'solo', 'pic', 'night', 'xc']) {
      if (c === 'solo') { assert.equal(Math.round(js.solo * 10), naive(log, 'cockpit').solo); }
      assert.equal(mb.hours[c], js[c], `#${i} ${c}`);
    }
    assert.equal(mb.entries, js.count);
  }
});

test('differential: exhaustive single-entry sweep over total x dual x solo (0..4 h in tenths)', () => {
  for (let t = 0; t <= 40; t += 3) for (let d = 0; d <= 40; d += 4) for (let s = 0; s <= 40; s += 5) {
    const e = { totalTime: t / 10, dual: d / 10, solo: s / 10, pic: s / 10, night: Math.min(t, 7) / 10, xc: Math.min(t, 11) / 10 };
    const mb = totalsSummary([e]); const js = computeTotals([e]);
    assert.equal(mb.tenths.total, t); assert.equal(mb.tenths.dual, d); assert.equal(mb.tenths.solo, s);
    for (const c of HOUR_COLUMNS) if (c !== 'solo') assert.equal(mb.tenths[c], Math.round(js[c] * 10));
    assert.equal(mb.rulesOk, d + s <= t, `rules t=${t} d=${d} s=${s}`);
  }
});

// ---------------------------------------------------------------- combining chunks (tested in JS)
test('chunking: sizes around every 64-entry boundary; chunked == one flat integer sum; order does not matter', () => {
  const r = rng(555);
  for (const n of [0, 1, 63, 64, 65, 127, 128, 129, 1000]) {
    const log = Array.from({ length: n }, () => randomEntry(r));
    const mb = totalsSummary(log);
    assert.equal(mb.chunks, Math.ceil(n / CHUNK));
    const flat = naive(log, 'api');
    for (const c of HOUR_COLUMNS) assert.equal(mb.tenths[c], flat[c], `n=${n} ${c}`);
    const shuffled = [...log].sort(() => r() - 0.5);
    assert.deepEqual(totalsSummary(shuffled).tenths, mb.tenths, `n=${n} order-independent`);
    assert.deepEqual(totalsSummary(shuffled).counts, mb.counts);
  }
  assert.equal(totalsSummary([]).status, 'ok'); assert.equal(totalsSummary([]).tenths.total, 0); assert.equal(totalsSummary(null).entries, 0);
  assert.equal(totalsSummary([{ totalTime: 1.5 }]).chunks, 1);
});

// ---------------------------------------------------------------- entry rules
test('entry rules: firstInvalid / invalidChunks match a naive per-entry check; valid totals satisfy the rules', () => {
  const r = rng(909);
  let sawBad = 0, sawGood = 0;
  for (let i = 0; i < 3000; i++) {
    const n = r() < 0.3 ? SIZES[int(r, 1, SIZES.length - 1)] : int(r, 1, 200);
    const log = Array.from({ length: n }, () => randomEntry(r, { violate: r() < 0.01 }));
    const mb = totalsSummary(log);
    const bad = log.map((e, k) => (entryOk(e) ? -1 : k)).filter((k) => k >= 0);
    assert.equal(mb.firstInvalid, bad.length ? bad[0] : null, `#${i} firstInvalid`);
    assert.equal(mb.rulesOk, bad.length === 0);
    assert.equal(mb.invalidChunks, new Set(bad.map((k) => Math.floor(k / CHUNK))).size);
    const T = mb.tenths;
    if (mb.rulesOk) { // the proven guarantee, observed through the adapter
      sawGood++;
      assert.ok(T.dual + T.solo <= T.total && T.pic <= T.total && T.night <= T.total && T.xc <= T.total && T.actualInstrument + T.simulatedInstrument <= T.total, `#${i} invariants`);
    } else sawBad++;
  }
  assert.ok(sawBad > 500 && sawGood > 500, `both cases exercised (${sawBad}/${sawGood})`);
  // the individual rules
  const ok = { totalTime: 1, dual: 0.5, solo: 0.5, pic: 1, night: 1, xc: 1, actualInstrument: 0.5, simulatedInstrument: 0.5 };
  assert.equal(totalsSummary([ok]).rulesOk, true);
  for (const [f, v] of [['dual', 0.6], ['solo', 0.6], ['pic', 1.1], ['night', 1.1], ['xc', 1.1], ['actualInstrument', 0.6], ['simulatedInstrument', 0.6], ['totalTime', 24.1]]) {
    const s = totalsSummary([{ ...ok, [f]: v }]);
    assert.equal(s.rulesOk, false, f); assert.equal(s.firstInvalid, 0, f);
  }
  assert.equal(totalsSummary([ok, ok, { ...ok, night: 2 }, ok]).firstInvalid, 2);
  assert.equal(totalsSummary([{ totalTime: 24 }]).rulesOk, true);
});

// ---------------------------------------------------------------- monotonicity
test('monotonicity: adding a flight or hours never lowers any total (3,000 cases)', () => {
  const r = rng(31337);
  for (let i = 0; i < 3000; i++) {
    const log = randomLogbook(r).slice(0, 150);
    const before = totalsSummary(log);
    const more = [...log, randomEntry(r)];
    const after = totalsSummary(more);
    for (const c of COLUMNS) { const g = (s) => (HOUR_COLUMNS.includes(c) ? s.tenths[c] : s.counts[c]); assert.ok(g(after) >= g(before), `#${i} ${c}`); }
    if (log.length) { const k = int(r, 0, log.length - 1); const grown = log.map((e, j) => (j === k ? { ...e, totalTime: Number(e.totalTime || e.total || 0) + 0.3, total: undefined } : e)); assert.ok(totalsSummary(grown).tenths.total >= before.tenths.total); }
  }
});

// ---------------------------------------------------------------- adapter (tested, not proven)
test('adapter: rounding, off-grid values, strings and bad data, documented divergences', () => {
  assert.deepEqual(entryRow({ totalTime: '1.5', dual: '1.5', pic: 1.5 }, 'api').row.slice(0, 4), [15, 15, 0, 15]);
  assert.equal(entryRow({ totalTime: 1.25 }).offGrid, true); assert.equal(entryRow({ totalTime: 1.2 }).offGrid, false);
  assert.equal(entryRow({ total: 2, totalTime: 0 }, 'api').row[0], 20);          // totalTime || total, like computeTotals
  assert.equal(entryRow({ total: 2, totalTime: 0 }, 'cockpit').row[0], 0);       // cockpit reads totalTime only
  assert.equal(entryRow({ solo: 1 }, 'cockpit').row[3], 10);                     // PIC falls back to solo (entryTotals)
  assert.equal(entryRow({ solo: 1 }, 'api').row[3], 0);                          // computeTotals: pic only
  assert.throws(() => entryRow({}, 'nope'), RangeError);
  // off-grid entries: oracles round only the final sum, the kernel rounds each entry (<= 0.05 h per entry)
  const two = [{ totalTime: 1.25, dual: 1.25 }, { totalTime: 1.25, dual: 1.25 }];
  assert.equal(entryTotals(two).total, 2.5); assert.equal(totalsSummary(two, { profile: 'cockpit' }).hours.total, 2.6);
  const r = rng(8); const log = Array.from({ length: 400 }, () => ({ totalTime: int(r, 1, 300) / 100, dual: int(r, 1, 300) / 100 }));
  const off = totalsSummary(log, { profile: 'cockpit' });
  assert.ok(off.offGrid > 100);
  assert.ok(Math.abs(off.tenths.total - Math.round(entryTotals(log).total * 10)) <= off.offGrid / 2 + 0.5);
  // garbage: non-numeric counts as 0 in the adapter (the oracle's total would become NaN)
  assert.equal(totalsSummary([{ totalTime: 'abc' }, { totalTime: 1 }]).tenths.total, 10);
  assert.ok(Number.isNaN(computeTotals([{ totalTime: 'abc' }, { totalTime: 1 }]).total));
  // refused: negative or too large (nothing computed), while the oracle would just add them
  for (const bad of [{ totalTime: -1 }, { totalTime: 100001 }, { dayLandings: -2 }, { dayLandings: 1000001 }]) {
    const s = totalsSummary([{ totalTime: 1 }, bad]); assert.equal(s.status, 'invalid'); assert.equal(s.tenths, null); assert.equal(s.rulesOk, false);
  }
  assert.equal(totalsSummary([{ totalTime: 100000 }]).status, 'ok');
  assert.equal(computeTotals([{ totalTime: -1 }]).total, -1);
});

test('kernel artifact: raw export, invalid input, version, label', () => {
  const flat = new Array(13 * 64).fill(0); flat[0] = 15; flat[64] = 15; flat[8 * 64] = 4;
  const out = K.totals_eval(flat);
  assert.deepEqual(Array.from(out), [1, 15, 15, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0, -1]);
  assert.equal(K.totals_eval(flat.slice(1))[0], -1);
  flat[3] = -1; assert.equal(K.totals_eval(flat)[0], -1);
  flat[3] = 1000001; assert.equal(K.totals_eval(flat)[0], -1);
  assert.equal(KERNEL_VERSION, 'pilotlog-rules-totals/0.1.0');
  assert.equal(totalsSummary([]).label, PROTOTYPE_LABEL);
});

// ---------------------------------------------------------------- flag + shadow compare
test('PILOTLOG_ENABLE_MB_KERNEL is off by default; entryTotals output is unchanged by it', () => {
  assert.equal(MB_KERNEL_FLAG, 'PILOTLOG_ENABLE_MB_KERNEL');
  assert.equal(mbKernelEnabled({}), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: '1' }), false); assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: 'true' }), true);
  const log = randomLogbook(rng(5)).slice(0, 80);
  const prev = process.env.PILOTLOG_ENABLE_MB_KERNEL;
  try {
    delete process.env.PILOTLOG_ENABLE_MB_KERNEL; const off = entryTotals(log);
    process.env.PILOTLOG_ENABLE_MB_KERNEL = 'true'; const on = entryTotals(log);
    assert.deepEqual(on, off, 'flag never changes the totals response');
  } finally { if (prev === undefined) delete process.env.PILOTLOG_ENABLE_MB_KERNEL; else process.env.PILOTLOG_ENABLE_MB_KERNEL = prev; }
});

test('shadow compare: silent when kernel and JS agree, logs mismatches only outside production', async () => {
  const r = rng(77); const logs = [];
  for (let i = 0; i < 300; i++) {
    const log = randomLogbook(r);
    assert.deepEqual(await shadowCompareTotals(log, computeTotals(log), 'api', { env: { NODE_ENV: 'test' }, log: (...x) => logs.push(x) }), []);
    assert.deepEqual(await shadowCompareTotals(log, entryTotals(log), 'cockpit', { env: { NODE_ENV: 'test' }, log: (...x) => logs.push(x) }), []);
  }
  // off-grid entries get exactly the documented slack
  const off = Array.from({ length: 50 }, () => ({ totalTime: 1.25, dual: 1.25 }));
  assert.deepEqual(await shadowCompareTotals(off, entryTotals(off), 'cockpit', { log: (...x) => logs.push(x) }), []);
  assert.equal(logs.length, 0);
  const wrong = { ...computeTotals([{ totalTime: 2, dual: 2 }]), total: 9 };
  let m = await shadowCompareTotals([{ totalTime: 2, dual: 2 }], wrong, 'api', { env: { NODE_ENV: 'development' }, log: (...x) => logs.push(x) });
  assert.equal(m.length, 1); assert.equal(m[0].field, 'total'); assert.equal(logs.length, 1); assert.match(String(logs[0][0]), /mb-kernel/);
  m = await shadowCompareTotals([{ totalTime: 2, dual: 2 }], wrong, 'api', { env: { NODE_ENV: 'production' }, log: (...x) => logs.push(x) });
  assert.equal(m.length, 1); assert.equal(logs.length, 1, 'never logs in production');
  assert.deepEqual(await shadowCompareTotals([{ totalTime: -1 }], { total: 5 }, 'api'), [], 'refused input is skipped, not reported');
});

// ---------------------------------------------------------------- hygiene + receipt
test('no FAA-compliance claims; strict-CSP-safe artifact; production path untouched when flag is off', () => {
  for (const f of ['public/js/rules/totals.js', 'pilotlog-cli/src/lib/rules/mbTotals.mjs', 'docs/moonbit-rules-kernel.md', 'docs/moonbit-totals-receipt.md']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /not an FAA determination/i, `${f}: prototype label`);
    assert.ok(!/FAA[- ](compliant|approved|certified)/i.test(src.replace(/not (an? )?FAA[- ](compliant|approved|certified)/gi, '')), `${f}: no compliance claim`);
    assert.ok(!/\bN\d{1,5}[A-Z]{0,2}\b/.test(src), `${f}: no N-number`);
  }
  const art = fs.readFileSync('public/js/rules/totals-kernel.mbt.js', 'utf8');
  assert.ok(!/\beval\s*\(|new Function|WebAssembly/.test(art), 'plain JS, nothing evaluated at runtime');
  const entries = fs.readFileSync('pilotlog-cli/src/lib/cockpit/entries.mjs', 'utf8');
  assert.match(entries, /if \(mbKernelEnabled\(\)\) shadowCompareTotals\(entries, result, 'cockpit'\)/);
  const api = fs.readFileSync('pilotlog-cli/src/readApi.mjs', 'utf8');
  assert.match(api, /if \(mbKernelEnabled\(\)\) shadowCompareTotals\(entries, totals, "api"\)/);
  assert.match(api, /function computeTotals\(entries\) \{\s*const totals = computeTotalsJs\(entries\);/);
});

test('totals receipt is hash-bound to the committed sources and artifact', () => {
  const rec = JSON.parse(fs.readFileSync('docs/moonbit-totals-receipt.json', 'utf8'));
  assert.equal(rec.schema, 'pilotlog-moonbit-receipt/1');
  assert.deepEqual(rec.sources.map((s) => s.path), TOTALS_RECEIPT_SOURCES);
  for (const s of rec.sources) assert.deepEqual(s, fileEntry(s.path), `${s.path} changed: rerun scripts/build-moonbit-totals.sh`);
  assert.deepEqual(rec.artifacts.map((a) => a.path), TOTALS_RECEIPT_ARTIFACTS);
  for (const a of rec.artifacts) { const f = fileEntry(a.path); assert.equal(a.sha256, f.sha256, a.path); assert.equal(a.bytes, f.bytes); }
  assert.equal(rec.verdict.math_int_prelude.result, 'success');
  assert.ok(rec.proven.length >= 8 && rec.proven.every((p) => p.math_int === 'proved'), 'every listed property proved under the math-int prelude');
  assert.ok(rec.tested.length > 0 && rec.not_covered.length > 0);
  const md = fs.readFileSync('docs/moonbit-totals-receipt.md', 'utf8');
  for (const a of rec.artifacts) assert.ok(md.includes(a.sha256), 'md lists the artifact hash');
});
