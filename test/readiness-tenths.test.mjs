/**
 * Regression tests for the readiness tenths fix (same pattern as the evaluate61109a fix, PR #53):
 * computeTrainingProgressDomain and computeRequiredHoursDomain sum integer tenths (each logged value
 * rounded per entry with Math.round(x * 10)), and every met / not-met decision and displayed number
 * comes from those integers. Before, float sums made a logbook that adds up to exactly the minimum
 * (1 + 0.2 + 1.4 + 0.4 = 2.9999999999999996) look short.
 * Prototype computation, not an FAA determination.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTrainingProgressDomain, computeRequiredHoursDomain, computeSoloReadinessDomain, computeIfrProgressDomain, computeReadiness } from '../pilotlog-cli/src/lib/readiness.mjs';

const ASOF = '2026-10-13T12:00:00Z';
const CURRENT = { status: 'current', problem: null, nextAction: null, flightPlan: null, effort: null, priority: null };
const entriesOf = (field, parts) => parts.map((h, i) => ({ date: '2026-09-0' + (i + 1), [field]: h }));

test('training progress: 0.1 + 0.2 + 31.9 + 7.8 = 39.99999999999999 in floating point is exactly 40 h and current', () => {
  const parts = [0.1, 0.2, 31.9, 7.8];
  assert.equal(parts.reduce((a, b) => a + b, 0), 39.99999999999999);
  assert.deepEqual(computeTrainingProgressDomain(entriesOf('totalTime', parts), ASOF), CURRENT);
});

test('training progress: one tenth below 40 h needs attention and says 39.9 of 40, 0.1 h to go', () => {
  const r = computeTrainingProgressDomain(entriesOf('totalTime', [0.1, 0.2, 31.9, 7.7]), ASOF);
  assert.equal(r.status, 'needs_attention');
  assert.equal(r.problem, '39.9 of 40 required hours logged (100% complete).');
  assert.equal(r.nextAction, 'Log 0.1 more hours to meet the FAA minimum.');
  assert.equal(r.effort, '0.1 hours remaining');
});

test('training progress: the 1 + 0.2 + 1.4 + 0.4 style sum; percent agrees with the displayed hours', () => {
  assert.equal(1 + 0.2 + 1.4 + 0.4, 2.9999999999999996);
  const r = computeTrainingProgressDomain(entriesOf('totalTime', [1, 0.2, 1.4, 0.4]), ASOF);
  assert.equal(r.status, 'needs_attention');
  assert.equal(r.problem, '3.0 of 40 required hours logged (8% complete).'); // 3 / 40 = 7.5 % -> 8
  // 19.9 of 40 = 49.75 % -> 50
  assert.equal(computeTrainingProgressDomain(entriesOf('totalTime', [19.9]), ASOF).problem, '19.9 of 40 required hours logged (50% complete).');
});

const CATS = [
  { field: 'dualReceived', min: 20, label: 'dual instruction', exact: [0.1, 0.1, 16.4, 3.4], short: [0.1, 0.1, 16.4, 3.3] },
  { field: 'solo', min: 10, label: 'solo', exact: [0.1, 0.1, 8.1, 1.7], short: [0.1, 0.1, 8.1, 1.6] },
  { field: 'crossCountry', min: 3, label: 'cross-country', exact: [1, 0.2, 1.4, 0.4], short: [1, 0.2, 1.4, 0.3] },
];
// a logbook that meets the other two categories, so only the category under test decides
const filler = (skip) => CATS.filter((c) => c.field !== skip).map((c) => ({ date: '2026-09-10', [c.field]: c.min }));

for (const c of CATS) {
  test('required hours: ' + c.field + ' at exactly ' + c.min + ' h (' + c.exact.join(' + ') + ' = ' + c.exact.reduce((a, b) => a + b, 0) + ' in floating point) is current', () => {
    assert.ok(c.exact.reduce((a, b) => a + b, 0) < c.min, 'floating-point sum is short');
    assert.deepEqual(computeRequiredHoursDomain([...entriesOf(c.field, c.exact), ...filler(c.field)], ASOF), CURRENT);
  });
  test('required hours: ' + c.field + ' one tenth below ' + c.min + ' h needs attention and says 0.1h ' + c.label, () => {
    const r = computeRequiredHoursDomain([...entriesOf(c.field, c.short), ...filler(c.field)], ASOF);
    assert.equal(r.status, 'needs_attention');
    assert.equal(r.problem, 'Still need: 0.1h ' + c.label + '.');
    assert.equal(r.effort, '0.1h ' + c.label);
  });
}

test('consistency: status and every displayed number follow the per-entry tenths (4,000 random logbooks, off-grid values included)', () => {
  let seed = 99; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const v = () => { const k = rnd(); return k < 0.5 ? Math.round(rnd() * 150) / 10 : k < 0.8 ? Math.round(rnd() * 1500) / 100 : rnd() * 15; };
  const ticks = (log, f) => log.reduce((s, e) => s + Math.round((Number(e[f]) || 0) * 10), 0);
  const text = (t) => (t / 10).toFixed(1);
  for (let i = 0; i < 4000; i++) {
    const log = Array.from({ length: Math.floor(rnd() * 20) }, () => ({ date: '2026-09-01', totalTime: v(), dualReceived: v(), solo: v(), crossCountry: v() }));
    const tp = computeTrainingProgressDomain(log, ASOF);
    const tt = ticks(log, 'totalTime');
    if (tt >= 400) assert.deepEqual(tp, CURRENT, '#' + i);
    else {
      assert.equal(tp.status, 'needs_attention');
      assert.ok(tp.problem.startsWith(text(tt) + ' of 40 required hours logged ('), '#' + i + ' ' + tp.problem);
      assert.equal(tp.nextAction, 'Log ' + text(400 - tt) + ' more hours to meet the FAA minimum.');
      const pct = Number(/\((\d+)% complete\)/.exec(tp.problem)[1]);
      assert.ok(Math.abs(pct - 100 * tt / 400) <= 0.5 + 1e-9, '#' + i + ' pct ' + pct);
    }
    const rh = computeRequiredHoursDomain(log, ASOF);
    const want = [];
    for (const [f, min, label] of [['dualReceived', 200, 'dual instruction'], ['solo', 100, 'solo'], ['crossCountry', 30, 'cross-country']]) {
      const a = ticks(log, f);
      if (a < min) want.push(text(min - a) + 'h ' + label);
    }
    if (want.length === 0) assert.deepEqual(rh, CURRENT, '#' + i);
    else { assert.equal(rh.status, 'needs_attention'); assert.equal(rh.problem, 'Still need: ' + want.join(', ') + '.'); }
  }
});

test('response shape unchanged: domain objects and computeReadiness keep the same keys', () => {
  const keys = ['status', 'problem', 'nextAction', 'flightPlan', 'effort', 'priority'];
  const log = [{ date: '2026-09-01', totalTime: 1.2, dualReceived: 1.2 }];
  assert.deepEqual(Object.keys(computeTrainingProgressDomain(log, ASOF)), [...keys, 'title', 'why', 'outcome', 'ctaType', 'ctaLabel']);
  assert.deepEqual(Object.keys(computeTrainingProgressDomain([{ totalTime: 40 }], ASOF)), keys);
  assert.deepEqual(Object.keys(computeRequiredHoursDomain(log, ASOF)), [...keys, 'title', 'why', 'outcome', 'ctaType', 'ctaLabel']);
  assert.deepEqual(Object.keys(computeRequiredHoursDomain([{ dualReceived: 20, solo: 10, crossCountry: 3 }], ASOF)), keys);
  const r = computeReadiness({ pilotPhase: 'student_ppl' }, log, [], [], ASOF);
  assert.deepEqual(Object.keys(r), ['asOf', 'phase', 'label', 'summary', 'domains']);
  assert.deepEqual(Object.keys(r.domains), ['trainingProgress', 'requiredHours', 'soloReadiness', 'instructorRequiredItems']);
});

// ---------------------------------------------------------------- remaining paths (solo readiness, phase guard, IFR progress)
const quiet = (f) => { const o = console.log; console.log = () => {}; try { return f(); } finally { console.log = o; } };
const LANDINGS_OK = { date: '2026-09-05', dayLandings: 10 };
const APPROACHES_OK = { date: '2026-09-05', approaches: 4 };

test('solo readiness: 0.1 + 13.2 + 1.7 = 14.999999999999998 in floating point is exactly 15 h and current (no "0.0h more")', () => {
  assert.equal(0.1 + 13.2 + 1.7, 14.999999999999998);
  assert.deepEqual(computeSoloReadinessDomain([...entriesOf('totalTime', [0.1, 13.2, 1.7]), LANDINGS_OK], ASOF), CURRENT);
});

test('solo readiness: one tenth below 15 h needs attention and says 0.1h more flight time', () => {
  const r = computeSoloReadinessDomain([...entriesOf('totalTime', [0.1, 13.2, 1.6]), LANDINGS_OK], ASOF);
  assert.equal(r.status, 'needs_attention');
  assert.equal(r.problem, 'Pre-solo requirements not yet met. Need: 0.1h more flight time.');
  assert.equal(r.effort, '0.1h more flight time');
});

test('phase guard: 2.3 + 29.9 + 7.8 = 39.99999999999999 in floating point is exactly 40 h, so commercial / cfi phases are kept', () => {
  assert.equal(2.3 + 29.9 + 7.8, 39.99999999999999);
  for (const phase of ['commercial', 'cfi', 'instrument_rated', 'ppl_complete']) {
    assert.equal(quiet(() => computeReadiness({ pilotPhase: phase }, entriesOf('totalTime', [2.3, 29.9, 7.8]), [], [], ASOF)).phase, phase);
  }
});

test('phase guard: one tenth below 40 h still resets a commercial phase to student_ppl', () => {
  assert.equal(quiet(() => computeReadiness({ pilotPhase: 'commercial' }, entriesOf('totalTime', [2.3, 29.9, 7.7]), [], [], ASOF)).phase, 'student_ppl');
});

test('IFR progress: instrument time (sim + actual) at exactly 15 h is current; one tenth below says 0.1h instrument time', () => {
  const exact = [{ date: '2026-09-01', simulatedInstrument: 0.1 }, { date: '2026-09-02', actualInstrument: 13.2 }, { date: '2026-09-03', simulatedInstrument: 1.7 }, APPROACHES_OK];
  assert.deepEqual(computeIfrProgressDomain(exact, ASOF), CURRENT);
  const short = [{ date: '2026-09-01', simulatedInstrument: 0.1 }, { date: '2026-09-02', actualInstrument: 13.2 }, { date: '2026-09-03', simulatedInstrument: 1.6 }, APPROACHES_OK];
  const r = computeIfrProgressDomain(short, ASOF);
  assert.equal(r.status, 'needs_attention');
  assert.equal(r.problem, 'IFR training in progress. Need: 0.1h instrument time.');
});

test('consistency: solo readiness, IFR progress and the phase guard follow the per-entry tenths (4,000 random logbooks, off-grid included)', () => {
  let seed = 1717; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const v = () => { const k = rnd(); return k < 0.5 ? Math.round(rnd() * 200) / 10 : k < 0.8 ? Math.round(rnd() * 2000) / 100 : rnd() * 20; };
  const ticks = (log, f) => log.reduce((s, e) => s + Math.round((Number(e[f]) || 0) * 10), 0);
  const text = (t) => (t / 10).toFixed(1);
  for (let i = 0; i < 4000; i++) {
    const log = Array.from({ length: Math.floor(rnd() * 12) }, () => ({ date: '2026-09-01', totalTime: v(), simulatedInstrument: v() / 2, actualInstrument: v() / 2 }));
    log.push(LANDINGS_OK, APPROACHES_OK);   // landings and approaches met, so only the hours decide
    const tt = ticks(log, 'totalTime');
    const solo = computeSoloReadinessDomain(log, ASOF);
    if (tt >= 150) assert.deepEqual(solo, CURRENT, '#' + i + ' solo');
    else { assert.equal(solo.status, 'needs_attention'); assert.equal(solo.problem, 'Pre-solo requirements not yet met. Need: ' + text(150 - tt) + 'h more flight time.'); }
    const it = ticks(log, 'simulatedInstrument') + ticks(log, 'actualInstrument');
    const ifr = computeIfrProgressDomain(log, ASOF);
    if (it >= 150) assert.deepEqual(ifr, CURRENT, '#' + i + ' ifr');
    else { assert.equal(ifr.status, 'needs_attention'); assert.equal(ifr.problem, 'IFR training in progress. Need: ' + text(150 - it) + 'h instrument time.'); }
    const phase = quiet(() => computeReadiness({ pilotPhase: 'commercial' }, log, [], [], ASOF)).phase;
    assert.equal(phase, tt < 400 ? 'student_ppl' : 'commercial', '#' + i + ' phase');
  }
});

test('response shape unchanged for solo readiness and IFR progress', () => {
  const keys = ['status', 'problem', 'nextAction', 'flightPlan', 'effort', 'priority'];
  const log = [{ date: '2026-09-01', totalTime: 1.2 }];
  assert.deepEqual(Object.keys(computeSoloReadinessDomain(log, ASOF)), [...keys, 'title', 'why', 'outcome', 'ctaType', 'ctaLabel']);
  assert.deepEqual(Object.keys(computeSoloReadinessDomain([{ totalTime: 15, dayLandings: 10 }], ASOF)), keys);
  assert.deepEqual(Object.keys(computeIfrProgressDomain(log, ASOF)), [...keys, 'title', 'why', 'outcome', 'ctaType', 'ctaLabel']);
  assert.deepEqual(Object.keys(computeIfrProgressDomain([{ simulatedInstrument: 15, approaches: 4, date: '2026-09-01' }], ASOF)), keys);
  const r = quiet(() => computeReadiness({ pilotPhase: 'instrument_training' }, [{ totalTime: 45 }], [], [], ASOF));
  assert.deepEqual(Object.keys(r), ['asOf', 'phase', 'label', 'summary', 'domains']);
  assert.deepEqual(Object.keys(r.domains), ['pilotReadiness', 'ifrProgress', 'aircraftReadiness']);
});
