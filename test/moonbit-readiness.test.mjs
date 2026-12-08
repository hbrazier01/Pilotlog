/**
 * MoonBit rules kernel, slice 5: checkride readiness (prototype computation, not an FAA determination).
 * Runs the committed MoonBit -> JS artifact (public/js/rules/readiness-kernel.mbt.js) through its adapter, which
 * composes the currency, totals, 61.109(a) and ACS kernels, and differential-tests it against PilotLog's own JS:
 * pilotlog-cli/src/lib/readiness.mjs (phase guard, every domain's status and priority, the three student training
 * domains field by field, the summary sentence), evaluate61109a and buildAcsChecklist (the gates' inputs). The
 * gate summary itself has no production JS, so it is checked against an independent naive reference here.
 * Also: the phase table vs PILOT_PHASES, the flag / shadow hook, CSP-safety of the artifact, the WhyML audit
 * script, and that the receipt hashes match. No MoonBit toolchain needed: CI runs only the compiled JS.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as K from '../public/js/rules/readiness-kernel.mbt.js';
import {
  readinessFigures, studentDomainObject, summaryText, externalFrom, readinessEntry, tenthsText,
  DOMAIN_KEYS, KERNEL_DOMAINS, PASS_THROUGH_DOMAINS, PHASES, PHASE_KEYS, PHASE_TABLE, STATUS_NAMES, PRIORITY_NAMES,
  KERNEL_VERSION, PROTOTYPE_LABEL,
} from '../public/js/rules/readiness.js';
import * as R from '../pilotlog-cli/src/lib/readiness.mjs';
import { evaluate61109a } from '../pilotlog-cli/src/lib/checkride/requirements.mjs';
import { buildAcsChecklist } from '../pilotlog-cli/src/lib/checkride/acs.mjs';
import { ACS_TASK_IDS } from '../public/js/rules/acs-table.js';
import { shadowCompareReadiness, mbKernelEnabled, MB_KERNEL_FLAG } from '../pilotlog-cli/src/lib/rules/mbReadiness.mjs';
import { READINESS_RECEIPT_SOURCES, READINESS_RECEIPT_ARTIFACTS, fileEntry } from '../scripts/moonbit-readiness-receipt.mjs';
import { auditMlw } from '../scripts/moonbit-mlw-audit.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; }
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const quiet = (fn) => { const l = console.log; console.log = () => {}; try { return fn(); } finally { console.log = l; } };

/** Every domain object the panel computes (the same calls as computeReadiness's allDomains). */
function allDomainsOf(profile, entries, aircraft, asOf) {
  return {
    passengerCurrency: R.computePassengerCurrencyDomain(entries, asOf),
    nightCurrency: R.computeNightCurrencyDomain(entries, asOf),
    ifrCurrency: R.computeIfrCurrencyDomain(entries, asOf),
    ifrProgress: R.computeIfrProgressDomain(entries, asOf),
    ifrProficiency: R.computeIfrProficiencyDomain(entries, asOf),
    pilotReadiness: R.computePilotReadinessDomain(profile, asOf),
    aircraftReadiness: R.computeAircraftReadinessDomain(aircraft, [], asOf),
    trainingProgress: R.computeTrainingProgressDomain(entries, asOf),
    requiredHours: R.computeRequiredHoursDomain(entries, asOf),
    soloReadiness: R.computeSoloReadinessDomain(entries, asOf),
    instructorRequiredItems: R.computeInstructorRequiredItemsDomain(profile, asOf),
  };
}

// Fictional logbooks only. step = 1 gives tenths (0.1 h grid), step = 5 gives half hours (exact in binary).
function randomCase(r, { step = 1 } = {}) {
  const today = Date.UTC(2026, 0, 1) / DAY + int(r, 0, 700);
  const asOf = new Date(today * DAY).toISOString(); // UTC midnight: the calendar day the currency kernel uses
  const mode = r();
  const n = mode < 0.05 ? 0 : int(r, 1, mode < 0.5 ? 12 : 45);
  const scale = mode < 0.3 ? 1 : mode < 0.6 ? 2 : 4; // hours per entry: spread totals across the 15 h / 40 h lines
  const entries = [];
  for (let i = 0; i < n; i++) {
    const tot = step * int(r, 1, Math.floor(15 * scale / step));
    const dual = r() < 0.6 ? step * int(r, 0, Math.floor(tot / step)) : 0;
    const solo = dual < tot && r() < 0.5 ? step * int(r, 0, Math.floor((tot - dual) / step)) : 0;
    const xc = r() < 0.3 ? step * int(r, 0, Math.floor(tot / step)) : 0;
    const e = {
      date: iso((today - int(r, 0, r() < 0.5 ? 100 : 400)) * DAY),
      totalTime: tot / 10, dualReceived: dual / 10, solo: solo / 10, crossCountry: xc / 10,
      dayLandings: int(r, 0, 6), nightLandings: r() < 0.3 ? int(r, 0, 3) : 0,
      approaches: r() < 0.2 ? int(r, 0, 4) : 0, holds: r() < 0.1 ? 1 : 0, intercepts: r() < 0.1 ? 1 : 0,
      simulatedInstrument: r() < 0.2 ? step * int(r, 0, 10) / 10 : 0,
    };
    if (r() < 0.05) delete e.dayLandings;
    if (r() < 0.05) e.solo = String(e.solo);
    entries.push(e);
  }
  const phase = r() < 0.85 ? pick(r, PHASE_KEYS) : pick(r, [undefined, 'student_ppl', 'astronaut']);
  const med = pick(r, ['none', 'medical', 'expired', 'basic']);
  const profile = {
    pilotPhase: phase,
    medical: med === 'none' ? { kind: 'None' } : med === 'basic' ? { kind: 'BasicMed', basicMed: { cmecDate: '2026-01-01', onlineCourseDate: r() < 0.5 ? '2026-01-02' : null } }
      : { kind: 'Medical', expires: iso((today + (med === 'expired' ? -10 : int(r, 1, 400))) * DAY) },
    proficiency: r() < 0.7 ? { flightReviewDate: iso((today - int(r, 0, 800)) * DAY) } : {},
    certificates: { studentPilot: r() < 0.6 },
  };
  const aircraft = r() < 0.2 ? [] : [{ annualDue: iso((today + int(r, -20, 300)) * DAY), transponderDue: r() < 0.5 ? iso((today + int(r, -5, 300)) * DAY) : null }];
  return { asOf, entries, profile, aircraft };
}

/** Same comparison as the shadow compare, synchronously, returning the mismatching parts. */
function compare({ asOf, entries, profile, aircraft }) {
  const js = quiet(() => R.computeReadiness(profile, entries, aircraft, [], asOf));
  const all = allDomainsOf(profile, entries, aircraft, asOf);
  const fig = readinessFigures({ entries, asOf, phase: profile.pilotPhase || 'student_ppl', external: externalFrom(all) });
  const out = [];
  assert.equal(fig.status, 'ok', fig.reason);
  if (fig.phase !== js.phase) out.push('phase');
  if (JSON.stringify(fig.domainKeys) !== JSON.stringify(Object.keys(js.domains))) out.push('domains');
  for (const k of KERNEL_DOMAINS) if (fig.domains[k].status !== all[k].status || fig.domains[k].priority !== (all[k].priority ?? null)) out.push('status:' + k);
  for (const k of ['trainingProgress', 'requiredHours', 'soloReadiness']) if (JSON.stringify(studentDomainObject(k, fig)) !== JSON.stringify(all[k])) out.push('object:' + k);
  if (summaryText(fig, all) !== js.summary) out.push('summary');
  return { out, fig, js, all };
}

/** Where the panel's float sums (soloReadiness, the phase guard) and the exact tenths sums disagree. */
function floatSumDiffers(entries) {
  const f = entries.reduce((s, e) => s + Number(e.totalTime || 0), 0);
  const t = entries.reduce((s, e) => s + Math.round((Number(e.totalTime) || 0) * 10), 0);
  return (f < 15) !== (t < 150) || (f < 40) !== (t < 400) || (t < 150 && (15 - f).toFixed(1) !== tenthsText(150 - t));
}

// ---------------------------------------------------------------- data, label, artifact
test('label, version, and a CSP-safe artifact (compiled JS only: no Wasm, no eval)', () => {
  assert.equal(PROTOTYPE_LABEL, 'Prototype computation, not an FAA determination.');
  assert.equal(KERNEL_VERSION, 'pilotlog-rules-readiness/0.1.0');
  assert.equal(K.kernel_version(), KERNEL_VERSION);
  for (const f of ['public/js/rules/readiness-kernel.mbt.js', 'public/js/rules/readiness.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /WebAssembly|\beval\(|new Function|\.wasm\b/, f);
  }
  assert.match(fs.readFileSync('public/js/rules/readiness.js', 'utf8'), /not an FAA determination/);
});

test('phase table: same phases, same domains in the same display order as the production PILOT_PHASES', () => {
  assert.deepEqual(PHASE_KEYS, Object.keys(R.PILOT_PHASES));
  for (const [k, ds] of PHASES) assert.deepEqual([...ds], R.PILOT_PHASES[k].domains, k);
  assert.equal(PHASE_TABLE.length, 36);
  PHASES.forEach(([, ds], i) => { assert.equal(PHASE_TABLE[6 * i], ds.length); ds.forEach((d, j) => assert.equal(DOMAIN_KEYS[PHASE_TABLE[6 * i + 1 + j]], d)); });
  // DOMAIN_KEYS is computeReadiness's allDomains, in source order
  const src = fs.readFileSync('pilotlog-cli/src/lib/readiness.mjs', 'utf8');
  const block = src.slice(src.indexOf('const allDomains = {'), src.indexOf('};', src.indexOf('const allDomains = {')));
  assert.deepEqual([...block.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]), [...DOMAIN_KEYS]);
  assert.deepEqual([...KERNEL_DOMAINS, ...PASS_THROUGH_DOMAINS].sort(), [...DOMAIN_KEYS].sort());
  assert.deepEqual([...STATUS_NAMES], ['not_current', 'needs_attention', 'current']);
  assert.deepEqual([...PRIORITY_NAMES], ['critical', 'important', 'optional', null]);
});

// ---------------------------------------------------------------- differential vs readiness.mjs
test('differential: exact-binary logbooks (half-hour grid): kernel composition == readiness.mjs on 3,000 cases, 0 mismatches', () => {
  const r = rng(20261207);
  for (let i = 0; i < 3000; i++) {
    const c = randomCase(r, { step: 5 });
    const { out } = compare(c);
    assert.deepEqual(out, [], `case #${i}`);
  }
});

test('differential: tenths logbooks: kernel == readiness.mjs on 6,000 cases except where the panel\'s float sums disagree with the exact tenths (counted)', () => {
  const r = rng(4242);
  let floatCases = 0, cases = 0;
  const kinds = {};
  for (let i = 0; i < 6000; i++) {
    const c = randomCase(r, { step: 1 });
    const { out } = compare(c);
    cases++;
    if (!out.length) continue;
    assert.ok(floatSumDiffers(c.entries), `case #${i}: unexplained mismatch ${out.join(',')}`);
    for (const k of out) assert.ok(['phase', 'domains', 'status:soloReadiness', 'object:soloReadiness', 'summary'].includes(k) || k.startsWith('status:') || k.startsWith('object:'), k);
    floatCases++;
    for (const k of out) kinds[k] = (kinds[k] || 0) + 1;
  }
  assert.equal(cases, 6000);
  assert.ok(floatCases < cases / 10, `float-sum cases ${floatCases}`);
  console.log(`[readiness differential] ${floatCases} / ${cases} tenths cases differ, every one where a float sum misses the exact tenths: ${JSON.stringify(kinds)}`);
});

test('found in the existing JS (not fixed here): soloReadiness and the phase guard sum hours as floats', () => {
  const asOf = '2026-12-01T00:00:00.000Z';
  const e = (h) => ({ date: '2026-11-15', totalTime: h, dualReceived: 0, solo: 0, crossCountry: 0, dayLandings: 5 });
  // 0.1 + 13.2 + 1.7 = 15.0 h in tenths; as floats 14.999999999999998
  const solo = [e(0.1), e(13.2), e(1.7)];
  const js = R.computeSoloReadinessDomain(solo, asOf);
  assert.equal(js.status, 'needs_attention');
  assert.match(js.problem, /0\.0h more flight time/);
  const fig = readinessFigures({ entries: solo, asOf, phase: 'student_ppl' });
  assert.equal(fig.figures.totalTenths, 150);
  assert.equal(fig.domains.soloReadiness.status, 'current');
  // 2.3 + 29.9 + 7.8 = 40.0 h; as floats just under 40, so a commercial-phase profile is shown as a student
  const forty = [e(2.3), e(29.9), e(7.8)];
  const res = quiet(() => R.computeReadiness({ pilotPhase: 'commercial' }, forty, [], [], asOf));
  assert.equal(res.phase, 'student_ppl');
  assert.equal(readinessFigures({ entries: forty, asOf, phase: 'commercial' }).phase, 'commercial');
});

// ---------------------------------------------------------------- the composed figures
test('composition: currency, totals, 61.109(a) and ACS figures come from the earlier kernels, and the gates agree with the production checkride JS', () => {
  const r = rng(99);
  for (let i = 0; i < 400; i++) {
    const c = randomCase(r, { step: 5 });
    const marks = {};
    const prof = r();
    for (const id of ACS_TASK_IDS) if (r() < prof) marks[id] = { status: r() < 0.8 ? 'proficient' : 'introduced' };
    const fig = readinessFigures({ entries: c.entries, asOf: c.asOf, phase: c.profile.pilotPhase, acsMarks: marks });
    const ev = evaluate61109a(c.entries, { asOf: c.asOf });
    const acs = buildAcsChecklist(marks);
    const all = allDomainsOf(c.profile, c.entries, c.aircraft, c.asOf);
    assert.equal(fig.sources.requirementsMet, ev.metCount, `#${i} met`);
    assert.equal(fig.sources.requirementsCounted, Object.keys(ev.requirements).length);
    assert.equal(fig.gates.minimums, ev.metCount === Object.keys(ev.requirements).length, `#${i} minimums gate`);
    assert.equal(fig.sources.acsProficient, acs.counts.proficient);
    assert.equal(fig.gates.acs, acs.counts.proficient === acs.total);
    // independent naive reference for the gate summary (no production JS composes these)
    const training = ['trainingProgress', 'requiredHours', 'soloReadiness'].every((k) => all[k].status === 'current');
    assert.equal(fig.gates.training, training, `#${i} training gate`);
    const met = [fig.gates.minimums, fig.gates.acs, fig.gates.training].filter(Boolean).length;
    assert.equal(fig.gates.met, met);
    assert.equal(fig.ready, met === 3);
  }
  // every ACS task proficient and all minimums: ready
  const full = {}; for (const id of ACS_TASK_IDS) full[id] = { status: 'proficient' };
  const big = [];
  for (let i = 0; i < 30; i++) big.push({ date: '2026-11-0' + (1 + (i % 9)), totalTime: 2, dualReceived: 1, solo: 1, crossCountry: 1, night: 0.5, dayLandings: 3 });
  const f = readinessFigures({ entries: big, asOf: '2026-12-01', phase: 'student_ppl', acsMarks: full });
  assert.equal(f.gates.acs, true); assert.equal(f.gates.training, true);
  assert.equal(f.gates.minimums, false, 'no night XC / long solo XC / tower ops logged');
  assert.equal(f.ready, false);
});

test('pick and count: kernel == the panel\'s buildReadinessSummary on 40,000 random status / priority mixes in every phase', () => {
  const r = rng(7);
  const SP = [['current', null], ['needs_attention', 'important'], ['not_current', 'critical'], ['needs_attention', 'optional'], ['not_current', 'important'], ['needs_attention', null], ['current', 'critical']];
  for (let i = 0; i < 40000; i++) {
    const inputs = new Array(34).fill(0);
    inputs[0] = int(r, 0, 6);
    inputs[1] = pick(r, [0, 149, 150, 399, 400, 2000]); inputs[2] = pick(r, [0, 199, 200]); inputs[3] = pick(r, [0, 99, 100]); inputs[4] = pick(r, [0, 29, 30]); inputs[5] = pick(r, [0, 9, 10]);
    inputs[6] = int(r, 0, 2); inputs[7] = int(r, 0, 2);
    const objs = {};
    for (let d = 0; d < 11; d++) {
      const [st, pr] = pick(r, SP);
      inputs[8 + d] = { not_current: 0, needs_attention: 1, current: 2 }[st];
      inputs[19 + d] = pr === null ? 3 : { critical: 0, important: 1, optional: 2 }[pr];
    }
    const out = Array.from(K.ready_eval(inputs, PHASE_TABLE));
    assert.equal(out[0], 1);
    const v = out.slice(1);
    // panel-shaped domain objects carrying the kernel's own statuses / priorities, with distinct nextAction texts
    DOMAIN_KEYS.forEach((k, d) => { objs[k] = { status: STATUS_NAMES[v[3 + d]], priority: PRIORITY_NAMES[v[14 + d]], nextAction: 'do ' + k }; });
    const shown = {}; for (const k of PHASES[v[1]][1]) shown[k] = objs[k];
    const js = R.buildReadinessSummary(shown);
    const fig = { summary: { count: v[33], pick: v[35] >= 0 ? DOMAIN_KEYS[v[35]] : null } };
    assert.equal(summaryText(fig, objs), js, `#${i}`);
    // counts: running candidate counts end at the count; pick slot and domain agree
    assert.equal(v[41], 0); assert.equal(v[41 + v[2]], v[33]);
    if (v[34] >= 0) assert.equal(PHASE_TABLE[6 * v[1] + 1 + v[34]], v[35]); else assert.equal(v[35], -1);
    // the pass-through domains pass through; the currency priorities follow their status
    for (const k of PASS_THROUGH_DOMAINS) { const d = DOMAIN_KEYS.indexOf(k); assert.equal(v[3 + d], inputs[8 + d]); assert.equal(v[14 + d], inputs[19 + d]); }
    for (const d of [0, 1]) assert.equal(v[14 + d], [0, 1, 3][inputs[6 + d]]);
  }
});

test('monotone: logging more never lowers a status or a gate, never raises a deficit; percent monotone (tested, not proven) exhaustively 0..400', () => {
  const r = rng(31337);
  const full = {}; for (const id of ACS_TASK_IDS) full[id] = { status: 'proficient' };
  for (let i = 0; i < 1500; i++) {
    const c = randomCase(r, { step: 5 });
    const more = [...c.entries, { date: c.asOf.slice(0, 10), totalTime: int(r, 1, 30) / 2, dualReceived: int(r, 0, 4) / 2, solo: int(r, 0, 4) / 2, crossCountry: int(r, 0, 4) / 2, dayLandings: int(r, 0, 5) }];
    more[more.length - 1].totalTime = Math.max(more[more.length - 1].totalTime, more[more.length - 1].dualReceived + more[more.length - 1].solo);
    const marks = r() < 0.5 ? full : {};
    const a = readinessFigures({ entries: c.entries, asOf: c.asOf, phase: 'student_ppl', acsMarks: marks });
    const b = readinessFigures({ entries: more, asOf: c.asOf, phase: 'student_ppl', acsMarks: marks });
    const code = (s) => STATUS_NAMES.indexOf(s);
    for (const k of ['trainingProgress', 'requiredHours', 'soloReadiness']) assert.ok(code(b.domains[k].status) >= code(a.domains[k].status), `#${i} ${k}`);
    assert.ok(b.figures.training.remainingTenths <= a.figures.training.remainingTenths);
    assert.ok(b.figures.training.pct >= a.figures.training.pct);
    for (const k of ['dualDeficitTenths', 'soloDeficitTenths', 'xcDeficitTenths']) assert.ok(b.figures.required[k] <= a.figures.required[k], k);
    assert.ok(b.figures.solo.hoursDeficitTenths <= a.figures.solo.hoursDeficitTenths && b.figures.solo.landingsDeficit <= a.figures.solo.landingsDeficit);
    assert.ok(b.gates.training >= a.gates.training && b.gates.acs >= a.gates.acs);
  }
  let prev = -1;
  for (let t = 0; t <= 400; t++) {
    const inputs = new Array(34).fill(0); inputs[1] = t; for (let d = 8; d <= 18; d++) inputs[d] = 2; for (let d = 19; d <= 29; d++) inputs[d] = 3;
    const v = Array.from(K.ready_eval(inputs, PHASE_TABLE)).slice(1);
    assert.ok(v[25] >= prev, `pct at ${t}`); prev = v[25];
    assert.equal(v[25], t >= 400 ? 100 : Math.min(100, Math.floor((200 * t + 400) / 800)));
  }
});

test('input checks: the glue refuses anything outside the proven preconditions; the adapter refuses negative values', () => {
  const ok = () => { const i = new Array(34).fill(0); for (let d = 6; d <= 18; d++) i[d] = 2; for (let d = 19; d <= 29; d++) i[d] = 3; return i; };
  assert.equal(K.ready_eval(ok(), PHASE_TABLE)[0], 1);
  const bad = [[0, 7], [0, -1], [1, -1], [1, 100000001], [6, 3], [18, -1], [19, 4], [29, -1], [31, 1001], [33, 65]];
  for (const [k, x] of bad) { const i = ok(); i[k] = x; assert.equal(K.ready_eval(i, PHASE_TABLE)[0], -1, `input ${k} = ${x}`); }
  { const i = ok(); i[30] = 2; i[31] = 1; assert.equal(K.ready_eval(i, PHASE_TABLE)[0], -1); }
  { const i = ok(); i[32] = 5; i[33] = 4; assert.equal(K.ready_eval(i, PHASE_TABLE)[0], -1); }
  for (const [k, x] of [[0, 0], [0, 6], [1, 11], [35, -1]]) { const t = [...PHASE_TABLE]; t[k] = x; assert.equal(K.ready_eval(ok(), t)[0], -1, `table ${k}`); }
  assert.equal(K.ready_eval(ok().slice(1), PHASE_TABLE)[0], -1);
  assert.equal(readinessFigures({ entries: [{ date: '2026-11-01', totalTime: -1 }], asOf: '2026-12-01', phase: 'student_ppl' }).status, 'invalid');
  assert.equal(readinessFigures({ entries: [], asOf: '2026-12-01', phase: 'student_ppl', external: { pilotReadiness: { status: 'bogus', priority: null } } }).status, 'invalid');
  assert.deepEqual(readinessEntry({ totalTime: 1, dualReceived: 2, solo: 3, crossCountry: 4, dayLandings: 5, dual: 9, xc: 9, total: 9 }), { totalTime: 1, dual: 2, solo: 3, xc: 4, dayLandings: 5 });
});

// ---------------------------------------------------------------- flag, hook, shadow compare
test('flag + hook: off unless exactly "true"; computeReadiness is identical with the flag on or off; shadow compare agrees and logs only outside production', async () => {
  assert.equal(MB_KERNEL_FLAG, 'PILOTLOG_ENABLE_MB_KERNEL');
  for (const v of [undefined, '', 'TRUE', '1', 'yes', 'true ']) assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: v }), false);
  assert.equal(mbKernelEnabled({ PILOTLOG_ENABLE_MB_KERNEL: 'true' }), true);
  const src = fs.readFileSync('pilotlog-cli/src/lib/readiness.mjs', 'utf8');
  assert.match(src, /import \{ shadowCompareReadiness \} from "\.\/rules\/mbReadiness\.mjs";/);
  assert.match(src, /if \(mbKernelEnabled\(\)\) \{\s*shadowCompareCurrency\([^\n]*\.catch\(\(\) => \{\}\);\s*shadowCompareReadiness\(profile, entries, asOf, \{ phaseKey, allDomains, summarize: buildReadinessSummary, phases: PILOT_PHASES \}\)\.catch\(\(\) => \{\}\);\s*\}/);
  assert.equal((src.match(/shadowCompareReadiness/g) || []).length, 2, 'imported once, called once (inside the flag check)');
  const r = rng(5);
  const saved = process.env.PILOTLOG_ENABLE_MB_KERNEL;
  try {
    for (let i = 0; i < 60; i++) {
      const c = randomCase(r, { step: 5 });
      delete process.env.PILOTLOG_ENABLE_MB_KERNEL;
      const off = quiet(() => R.computeReadiness(c.profile, c.entries, c.aircraft, [], c.asOf));
      process.env.PILOTLOG_ENABLE_MB_KERNEL = 'true';
      const on = quiet(() => R.computeReadiness(c.profile, c.entries, c.aircraft, [], c.asOf));
      assert.deepEqual(on, off);
      const all = allDomainsOf(c.profile, c.entries, c.aircraft, c.asOf);
      const logs = [];
      const mm = await shadowCompareReadiness(c.profile, c.entries, c.asOf, { phaseKey: off.phase, allDomains: all, summarize: R.buildReadinessSummary, phases: R.PILOT_PHASES }, { env: { NODE_ENV: 'test' }, log: (...a) => logs.push(a) });
      assert.deepEqual(mm, [], `#${i}`); assert.equal(logs.length, 0);
    }
  } finally { if (saved === undefined) delete process.env.PILOTLOG_ENABLE_MB_KERNEL; else process.env.PILOTLOG_ENABLE_MB_KERNEL = saved; }
  // a deliberately wrong oracle is reported, and logged only outside production
  const c = { asOf: '2026-12-01T00:00:00.000Z', entries: [{ date: '2026-11-20', totalTime: 1, dualReceived: 1, dayLandings: 2 }], profile: { pilotPhase: 'student_ppl' } };
  const all = allDomainsOf(c.profile, c.entries, [], c.asOf);
  const wrong = { ...all, trainingProgress: { ...all.trainingProgress, problem: 'x' } };
  for (const [envName, expectLogs] of [['production', 0], ['development', 1]]) {
    const logs = [];
    const mm = await shadowCompareReadiness(c.profile, c.entries, c.asOf, { phaseKey: 'student_ppl', allDomains: wrong, summarize: R.buildReadinessSummary, phases: R.PILOT_PHASES }, { env: { NODE_ENV: envName }, log: (...a) => logs.push(a) });
    assert.ok(mm.some((m) => m.key === 'trainingProgress'));
    assert.equal(logs.length, expectLogs, envName);
  }
});

// ---------------------------------------------------------------- tooling and receipt
test('WhyML audit script: flags a dropped right-operand parenthesis, accepts the correctly bracketed forms', () => {
  assert.equal(auditMlw('predicate p (a:int) = (A) /\\ (B) \\/ (C)').length, 1);
  assert.equal(auditMlw('predicate p (a:int) = (A) /\\ (B) -> (C)').length, 1);
  assert.equal(auditMlw('predicate p (a:int) = (A) \\/ (B) -> (C)').length, 1);
  assert.equal(auditMlw('predicate p (a:int) = ((A) /\\ (B)) \\/ (C)').length, 0);
  assert.equal(auditMlw('predicate p (a:int) = (A) \\/ (B) /\\ (C)').length, 0);
  assert.equal(auditMlw('predicate p (a:int) = (A) -> (B) /\\ (C)').length, 0);
  assert.equal(auditMlw('predicate p (a:int) = (A) /\\ (forall i:int. (X) \\/ (Y) -> (Z))').length, 1);
  assert.equal(auditMlw('predicate p (a:int) = (A) /\\ (forall i:int. ((X) \\/ (Y)) -> (Z))').length, 0);
});

test('receipt: hashes match the committed files, proofs and audit recorded, and no production file is hashed', () => {
  const rc = JSON.parse(fs.readFileSync('docs/moonbit-readiness-receipt.json', 'utf8'));
  assert.equal(rc.schema, 'pilotlog-moonbit-receipt/1');
  assert.equal(rc.label, 'Prototype computation, not an FAA determination.');
  assert.deepEqual(rc.sources.map((s) => s.path), READINESS_RECEIPT_SOURCES);
  assert.deepEqual(rc.artifacts.map((s) => s.path), READINESS_RECEIPT_ARTIFACTS);
  for (const s of [...rc.sources, ...rc.artifacts]) assert.deepEqual({ path: s.path, sha256: s.sha256, bytes: s.bytes }, fileEntry(s.path), s.path);
  assert.equal(rc.verdict.math_int_prelude.result, 'success');
  assert.ok(rc.proven.every((p) => p.math_int === 'proved'));
  assert.equal(rc.whyml_audit.findings, 0);
  const production = ['pilotlog-cli/src/lib/readiness.mjs', 'pilotlog-cli/src/readApi.mjs', 'pilotlog-cli/src/lib/rules/mbKernel.mjs', 'pilotlog-cli/src/lib/checkride/requirements.mjs', 'pilotlog-cli/src/lib/checkride/acs.mjs'];
  for (const p of production) assert.ok(!rc.sources.some((s) => s.path === p), p);
  assert.ok(rc.sources.every((s) => s.path.startsWith('moonbit/rules/ready') || s.path.startsWith('moonbit/rules/jsapi_ready') || ['moonbit/rules/moon.mod', 'public/js/rules/readiness.js', 'pilotlog-cli/src/lib/rules/mbReadiness.mjs', 'test/moonbit-readiness.test.mjs', 'scripts/build-moonbit-readiness.sh', 'scripts/moonbit-mlw-audit.mjs'].includes(s.path)), 'only slice-owned files');
});
