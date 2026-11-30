import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMinimums, computeCountdown, computePacing, remainingHours, computeDeadlines,
  isSimEntry, countdownDemo, COUNTDOWN_DEFAULTS, MANUAL_ITEMS,
} from '../pilotlog-cli/src/lib/checkride/countdown.mjs';
import { renderCountdownPage, gaugeSvg } from '../pilotlog-cli/src/lib/cockpit/countdownPage.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AS_OF = '2026-11-30';
const dual = (date, h, f = {}) => ({ id: 'd' + date + h, date, aircraftId: 'N1', totalTime: h, dual: h, ...f });
const solo = (date, h, f = {}) => ({ id: 's' + date + h, date, aircraftId: 'N1', totalTime: h, solo: h, ...f });
const sim = (date, h, f = {}) => ({ id: 'x' + date + h, date, aircraftId: 'SIM-AATD', totalTime: h, dual: h, ...f });

test('empty logbook: 13 items, all open, full remaining', () => {
  const m = computeMinimums([], { asOf: AS_OF, testDate: '2027-02-28' });
  assert.equal(m.totalCount, 13);
  assert.equal(m.metCount, 0);
  assert.ok(m.items.every((i) => i.status === 'open'), 'no candidate flights → open, not needs-details');
  const r = remainingHours(m.byKey);
  assert.equal(r.solo, 10);
  assert.equal(r.dual, 20);
  assert.equal(r.total, 40); // max(40, 20 + 10) = 40 total
});

test('sim detection: device field wins, else aircraftId convention', () => {
  assert.equal(isSimEntry({ aircraftId: 'FTD-1' }), true);
  assert.equal(isSimEntry({ aircraftId: 'Redbird TD2' }), true);
  assert.equal(isSimEntry({ aircraftId: 'N12345' }), false);
  assert.equal(isSimEntry({ aircraftId: 'N12345', device: 'aatd' }), true);
  assert.equal(isSimEntry({ aircraftId: 'SIM', device: 'aircraft' }), false);
});

test('§61.109(k)(1): sim credit capped at 2.5 hr, only toward total and dual', () => {
  const m = computeMinimums([
    sim('2026-05-01', 2.0, { simulatedInstrument: 1.5 }), sim('2026-05-08', 2.0, { simulatedInstrument: 1.5 }),
    dual('2026-06-01', 10),
  ], { asOf: AS_OF });
  assert.equal(m.sim.logged, 4);
  assert.equal(m.sim.credited, 2.5);
  assert.equal(m.sim.uncredited, 1.5);
  assert.equal(m.byKey.totalTime.actual, 12.5);
  assert.equal(m.byKey.dualReceived.actual, 12.5);
  assert.equal(m.byKey.instrument.actual, 0, 'sim instrument time does not count toward (a)(3)');
});

test('sim without an instructor (no dual) earns no credit; Part 142 cap is configurable', () => {
  const solo = computeMinimums([{ id: 'a', date: '2026-05-01', aircraftId: 'SIM', totalTime: 3 }], { asOf: AS_OF });
  assert.equal(solo.sim.credited, 0);
  const p142 = computeMinimums([sim('2026-05-01', 6)], { asOf: AS_OF, simCreditCap: 5 });
  assert.equal(p142.sim.credited, 5);
});

test('(a)(3) instrument counts only on dual aircraft flights, capped at dual time', () => {
  const m = computeMinimums([
    dual('2026-06-01', 1.0, { simulatedInstrument: 1.4 }),   // capped to 1.0
    solo('2026-06-02', 1.0, { simulatedInstrument: 0.5 }),   // solo hood: not training
    dual('2026-06-03', 1.5, { simulatedInstrument: 0.7, actualInstrument: 0.3 }),
  ], { asOf: AS_OF });
  assert.equal(m.byKey.instrument.actual, 2.0);
  assert.equal(m.byKey.instrument.deficit, 1);
});

test('needs-details when candidate flights exist but detail fields were never logged', () => {
  const m = computeMinimums([
    solo('2026-07-01', 2.0, { xc: 2.0 }),                      // solo XC without distance
    solo('2026-07-05', 1.0),                                    // solo without towerFullStops
    dual('2026-07-10', 1.5, { night: 1.5, xc: 1.5 }),           // night XC without distance
  ], { asOf: AS_OF });
  assert.equal(m.byKey.longSoloXC.status, 'needs-details');
  assert.equal(m.byKey.soloTowerOps.status, 'needs-details');
  assert.equal(m.byKey.nightXC.status, 'needs-details');
  const logged = computeMinimums([
    solo('2026-07-01', 2.0, { xc: 2.0, xcDistanceNm: 90, fullStopPoints: 2, longestLegNm: 45, towerFullStops: 1 }),
  ], { asOf: AS_OF });
  assert.equal(logged.byKey.longSoloXC.status, 'open');
  assert.equal(logged.byKey.soloTowerOps.status, 'open');
});

test('full §61.109(a) set → all 13 met, pacing done', () => {
  const entries = [
    dual('2026-03-01', 17, { simulatedInstrument: 3 }),
    dual('2026-04-01', 3, { xc: 3, night: 3, xcDistanceNm: 120, nightTakeoffs: 10, nightFullStops: 10 }),
    dual('2027-01-10', 3, { checkridePrep: true }),
    solo('2026-05-01', 5, { towerFullStops: 3 }),
    solo('2026-06-01', 5, { xc: 5, xcDistanceNm: 160, fullStopPoints: 3, longestLegNm: 60 }),
    dual('2026-07-01', 7),
  ];
  const cd = computeCountdown(entries, {}, { asOf: '2027-02-01' });
  assert.equal(cd.minimums.metCount, 13, JSON.stringify(cd.minimums.items.filter((i) => !i.met).map((i) => i.key)));
  assert.equal(cd.remaining.total, 0);
  assert.equal(cd.pacing.status, 'done');
});

test('checkride prep window follows the target month (Feb 2027 → Dec 1 2026)', () => {
  const m = computeMinimums([
    dual('2026-11-30', 2, { checkridePrep: true }),  // outside
    dual('2026-12-01', 2, { checkridePrep: true }),  // inside
  ], { asOf: '2027-01-15', testDate: '2027-02-28' });
  assert.equal(m.byKey.checkridePrep.actual, 2);
  assert.match(m.byKey.checkridePrep.note, /2026-12-01/);
});

test('remaining dual = max(general dual gap, specific dual gaps)', () => {
  const r = remainingHours({
    dualReceived: { deficit: 1 }, dualXC: { deficit: 0.6 }, nightTraining: { deficit: 3 }, instrument: { deficit: 1 }, checkridePrep: { deficit: 3 },
    soloTime: { deficit: 5.5 }, soloXC: { deficit: 5 }, totalTime: { deficit: 6 },
  });
  assert.equal(r.dual, 7.6);
  assert.equal(r.solo, 5.5);
  assert.equal(r.total, 13.1);
});

test('pacing: behind — target hr/wk, recent average, shortfall', () => {
  const p = computePacing({
    remaining: { total: 13, dual: 8, solo: 5 },
    entries: [dual('2026-11-13', 2.0), dual('2026-10-01', 5), sim('2026-11-20', 1)],
    asOf: '2026-11-30', targetFinish: '2027-02-28',
  });
  assert.equal(p.daysLeft, 90);
  assert.equal(p.weeksLeft, 12.9);
  assert.equal(p.perWeek, 1.1);          // ceil(13 / 12.9, 0.1)
  assert.equal(p.recentHours, 2, 'sim and >28-day-old flights excluded');
  assert.equal(p.recentPerWeek, 0.5);
  assert.equal(p.status, 'behind');
  assert.equal(p.shortBy, 0.6);
  assert.equal(p.headline, 'BEHIND BY 0.6 HR/WK');
  assert.equal(p.lastFlight, '2026-11-13');
  assert.equal(p.daysSinceLast, 17);
  assert.match(p.message, /0\.6 hr\/wk short/);
});

test('pacing: on pace and overdue', () => {
  const on = computePacing({ remaining: { total: 4, dual: 2, solo: 2 }, entries: [dual('2026-11-20', 3), dual('2026-11-27', 3)], asOf: '2026-11-30', targetFinish: '2027-02-28' });
  assert.equal(on.status, 'on-pace');
  assert.equal(on.headline, 'ON PACE');
  const late = computePacing({ remaining: { total: 4, dual: 2, solo: 2 }, entries: [], asOf: '2027-03-05', targetFinish: '2027-02-28' });
  assert.equal(late.status, 'overdue');
});

test('deadlines: configurable written expiry; warns when target is after expiry', () => {
  const ok = computeDeadlines({ asOf: AS_OF, targetFinish: '2027-02-28', writtenExpires: '2027-03-31', writtenExpiresExact: false });
  assert.equal(ok.bufferDays, 31);
  assert.equal(ok.warning, null);
  assert.match(ok.writtenExpires.label, /exact day not set/);
  const bad = computeDeadlines({ asOf: AS_OF, targetFinish: '2027-03-20', writtenExpires: '2027-03-10', writtenExpiresExact: true });
  assert.match(bad.warning, /after the written/);
  assert.equal(bad.writtenExpires.label, '2027-03-10');
});

test('stage checks and manual items are manual; demo ≈34 hrs incl sim, synthetic only', () => {
  const d = countdownDemo();
  const cd = computeCountdown(d.entries, { ...d.config, stageChecks: [{ key: 'a', label: 'Stage 1 check', done: true, date: '2026-12-10' }, ...COUNTDOWN_DEFAULTS.stageChecks.slice(1)] }, { asOf: AS_OF });
  assert.equal(cd.stageChecks.total, 3);
  assert.equal(cd.stageChecks.done, 1);
  assert.equal(cd.manual.length, MANUAL_ITEMS.length);
  assert.ok(Math.abs(cd.minimums.loggedHours - 34) <= 1, `demo hours ${cd.minimums.loggedHours}`);
  assert.equal(cd.minimums.sim.logged, 2);
  assert.equal(cd.deadlines.targetFinish.date, '2027-02-28');
});

test('page renders gauges, annunciators, route, pace status; escapes input', () => {
  const d = countdownDemo();
  const cd = computeCountdown(d.entries, { ...d.config, club: '<b>Club</b>' }, { asOf: AS_OF });
  const html = renderCountdownPage(esc, { cd, demo: true });
  for (const s of ['CHECKRIDE COUNTDOWN', 'T−90', 'HOUR MINIMUMS', 'ANNUNCIATOR PANEL', 'FLIGHT PLAN TO CHECKRIDE', 'CFI CONFIRM', 'BEHIND BY', 'WRITTEN EXPIRES', '§61.109(k)(1)', 'ecfr.gov']) {
    assert.ok(html.includes(s), s);
  }
  assert.equal((html.match(/class="gsvg"/g) || []).length, 8);
  assert.equal((html.match(/class="lamp /g) || []).length, 5);
  assert.ok(!html.includes('<b>Club</b>'));
  assert.match(gaugeSvg({ label: 'X', short: 'X', actual: 50, required: 40, met: true }, esc), /met/);
});
