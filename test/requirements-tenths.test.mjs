/**
 * Regression tests for the evaluate61109a tenths fix: every logged value is rounded to whole ticks
 * per entry (hours: tenths), summed as integers, and met / deficit / percent are decided on those
 * integers, so they agree with the displayed figures. Before the fix, met was decided on a
 * floating-point running sum, so a logbook adding up to exactly the minimum could show
 * "3.0 of 3.0, deficit 0" with met: false (1 + 0.2 + 1.4 + 0.4 = 2.9999999999999996).
 * Prototype computation, not an FAA determination.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate61109a, evaluate61109aJs } from '../pilotlog-cli/src/lib/checkride/requirements.mjs';
import { requirementsSummary } from '../public/js/rules/requirements.js';

const ASOF = '2026-10-13T12:00:00Z';
const D = '2026-09-01';

// Which entry fields make an hour count toward each hours requirement.
const HOURS_REQS = {
  totalTime: (h) => ({ totalTime: h }),
  dualReceived: (h) => ({ totalTime: h, dual: h }),
  soloTime: (h) => ({ totalTime: h, solo: h }),
  dualXC: (h) => ({ totalTime: h, dual: h, xc: h }),
  nightTraining: (h) => ({ totalTime: h, dual: h, night: h }),
  instrument: (h) => ({ totalTime: h, simulatedInstrument: h }),
  checkridePrep: (h) => ({ totalTime: h, dual: h, checkridePrep: true }),
  soloXC: (h) => ({ totalTime: h, solo: h, xc: h }),
};

// Tenths that add up to exactly the minimum but whose floating-point sum falls just short.
const EXACT = {
  totalTime: { min: 40, parts: [0.1, 0.2, 31.9, 7.8] },
  dualReceived: { min: 20, parts: [0.1, 0.1, 16.4, 3.4] },
  soloTime: { min: 10, parts: [0.1, 0.1, 8.1, 1.7] },
  dualXC: { min: 3, parts: [1, 0.2, 1.4, 0.4] },
  nightTraining: { min: 3, parts: [0.1, 0.2, 2.3, 0.4] },
  instrument: { min: 3, parts: [1, 0.2, 1.4, 0.4] },
  checkridePrep: { min: 3, parts: [1, 0.2, 1.4, 0.4] },
  soloXC: { min: 5, parts: [0.1, 0.2, 4.1, 0.6] },
};

test('regression: the reported case 1 + 0.2 + 1.4 + 0.4 -> checkride prep 3.0 of 3.0, met true, deficit 0', () => {
  assert.equal(1 + 0.2 + 1.4 + 0.4, 2.9999999999999996);
  const log = [1, 0.2, 1.4, 0.4].map((h) => ({ date: D, totalTime: h, dual: h, checkridePrep: true }));
  const q = evaluate61109a(log, { asOf: ASOF }).requirements.checkridePrep;
  assert.equal(q.actual, 3); assert.equal(q.required, 3); assert.equal(q.met, true); assert.equal(q.deficit, 0); assert.equal(q.pct, 100);
});

for (const [key, { min, parts }] of Object.entries(EXACT)) {
  test('regression: ' + key + ' at exactly ' + min + ' h (' + parts.join(' + ') + ' = ' + parts.reduce((a, b) => a + b, 0) + ' in floating point) is met', () => {
    assert.ok(parts.reduce((a, b) => a + b, 0) < min, 'floating-point sum is short');
    const log = parts.map((h) => ({ date: D, ...HOURS_REQS[key](h) }));
    const r = evaluate61109a(log, { asOf: ASOF });
    const q = r.requirements[key];
    assert.equal(q.actual, min); assert.equal(q.met, true, key); assert.equal(q.deficit, 0); assert.equal(q.pct, 100);
    // one tenth short is still not met, with a 0.1 h deficit
    const short = parts.slice(0, -1).concat([Math.round(parts.at(-1) * 10 - 1) / 10]).map((h) => ({ date: D, ...HOURS_REQS[key](h) }));
    const qs = evaluate61109a(short, { asOf: ASOF }).requirements[key];
    assert.equal(qs.actual, Math.round(min * 10 - 1) / 10); assert.equal(qs.met, false); assert.equal(qs.deficit, 0.1);
  });
}

test('regression: count requirements at exactly the minimum are met (whole counts)', () => {
  const log = [
    { date: D, totalTime: 1, dual: 1, night: 1, nightTakeoffs: 4, nightFullStops: 3 },
    { date: D, totalTime: 1, dual: 1, night: 1, nightTakeoffs: 6, nightFullStops: 7 },
    { date: D, totalTime: 1, solo: 1, towerFullStops: 1 },
    { date: D, totalTime: 1, solo: 1, towerFullStops: 2 },
  ];
  const q = evaluate61109a(log, { asOf: ASOF }).requirements;
  for (const k of ['nightTakeoffs', 'nightFullStops', 'soloTowerOps']) { assert.equal(q[k].actual, k === 'soloTowerOps' ? 3 : 10); assert.equal(q[k].met, true, k); assert.equal(q[k].deficit, 0); }
});

test('consistency: met <=> displayed actual >= required, and deficit = required - actual in tenths (3,000 random logbooks, off-grid values included)', () => {
  let seed = 4242; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const v = () => { const k = rnd(); const x = k < 0.5 ? Math.round(rnd() * 60) / 10 : k < 0.8 ? Math.round(rnd() * 600) / 100 : rnd() * 6; return x; };
  for (let i = 0; i < 3000; i++) {
    const log = Array.from({ length: Math.floor(rnd() * 25) }, () => ({ date: D, totalTime: v(), dual: v(), solo: v(), xc: v(), night: v(), simulatedInstrument: v(), actualInstrument: v(), soloXC: v(), nightTakeoffs: Math.floor(rnd() * 4), nightFullStops: Math.floor(rnd() * 4), towerFullStops: Math.floor(rnd() * 3), checkridePrep: rnd() < 0.3 }));
    const r = evaluate61109aJs(log, { asOf: ASOF });
    for (const q of Object.values(r.requirements)) {
      if (q.unit === 'event') continue;
      const sc = q.unit === 'hours' ? 10 : 1;
      const a = Math.round(q.actual * sc), req = Math.round(q.required * sc);
      assert.equal(q.met, a >= req, q.key + ' met vs displayed');
      assert.equal(Math.round(q.deficit * sc), Math.max(0, req - a), q.key + ' deficit vs displayed');
      if (q.met) assert.equal(q.pct, 100, q.key + ' pct when met');
      else if (req > 0) assert.ok(Math.abs(q.pct - 100 * a / req) <= 0.5 + 1e-9, q.key + ' pct nearest');
    }
    assert.equal(r.metCount, Object.values(r.requirements).filter((q) => q.met).length);
    assert.equal(r.allMet, r.metCount === r.totalCount);
  }
});

test('response shape unchanged: same keys and key order as before', () => {
  const r = evaluate61109a([{ date: D, totalTime: 1.2, dual: 1.2 }], { asOf: ASOF });
  assert.deepEqual(Object.keys(r), ['regulation', 'source', 'asOf', 'testDate', 'requirements', 'metCount', 'totalCount', 'allMet']);
  assert.deepEqual(Object.keys(r.requirements), ['totalTime', 'dualReceived', 'soloTime', 'dualXC', 'nightTraining', 'nightXC', 'nightTakeoffs', 'nightFullStops', 'instrument', 'checkridePrep', 'soloXC', 'longSoloXC', 'soloTowerOps']);
  assert.deepEqual(Object.keys(r.requirements.totalTime), ['key', 'label', 'regulation', 'required', 'actual', 'unit', 'met', 'deficit', 'pct']);
});

test('MoonBit requirements kernel agrees exactly with the fixed JS oracle, off-grid values included', () => {
  let seed = 808; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  const v = () => (rnd() < 0.5 ? Math.round(rnd() * 600) / 100 : Math.round(rnd() * 6000) / 1000);
  for (let i = 0; i < 2000; i++) {
    const log = Array.from({ length: Math.floor(rnd() * 20) }, () => ({ date: D, totalTime: v(), dual: v(), solo: v(), xc: v(), night: v(), simulatedInstrument: v(), actualInstrument: v(), soloXC: v(), nightTakeoffs: v(), nightFullStops: v(), towerFullStops: v(), xcDistanceNm: v() * 30, fullStopPoints: Math.floor(rnd() * 4), longestLegNm: v() * 10, checkridePrep: rnd() < 0.3 }));
    const js = evaluate61109aJs(log, { asOf: ASOF }); const mb = requirementsSummary(log, { asOf: ASOF });
    assert.equal(mb.status, 'ok');
    for (const [k, q] of Object.entries(js.requirements)) for (const f of ['actual', 'met', 'deficit', 'pct']) assert.equal(mb.requirements[k][f], q[f], '#' + i + ' ' + k + '.' + f);
    assert.equal(mb.metCount, js.metCount); assert.equal(mb.allMet, js.allMet);
  }
});
