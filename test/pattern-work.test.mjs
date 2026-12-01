/**
 * Pattern Work trainer: flight/wind physics, leg progression, scoring math, ACS weak-spot mapping,
 * radio prompt validation, route + strict CSP, public-repo hygiene. No network: live wind is only
 * exercised through the pure shaping function and an invalid-ICAO request that never fetches.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as Sim from '../public/js/pattern/sim.js';
import { buildPrompt, gradeAnswer, validatePrompt, seededShuffle } from '../public/js/pattern/radio.js';
import { scoreLap, overallScore, mix, weakSpots, gradeFor, WEIGHTS } from '../public/js/pattern/scoring.js';
import { PATTERN_ACS_TASKS, PATTERN_ACS_SKILLS, taskOf } from '../public/js/pattern/acs.js';
import { createAutopilot, autopilotInput } from '../public/js/pattern/autopilot.js';
import { renderPatternPage, PATTERN_CSP, PATTERN_HEADERS, patternScope, jsonIsland } from '../pilotlog-cli/src/lib/pattern/patternPage.mjs';
import { patternWindFromWeather, offlineWind, OFFLINE_PRESET } from '../pilotlog-cli/src/lib/pattern/wind.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} ±${tol}`);

/** Fly a whole lap with the demo autopilot; radio answered correctly unless `answer` says otherwise. */
function flyLap(cfg = {}, { answer = () => true, inputHook = null } = {}) {
  const st = Sim.createLap(cfg); const ap = createAutopilot();
  for (let i = 0; i < 60000 && !st.done; i++) {
    if (st.radio.pending) { const ok = answer(st.radio.pending); Sim.answerRadio(st, { choice: ok ? 0 : 1, correct: ok }); }
    const inp = autopilotInput(st, ap);
    Sim.step(st, inputHook ? inputHook(st, inp) : inp, 1 / 30);
  }
  return st;
}

// ---------------------------------------------------------------- physics
test('wind: vector points downwind, components split head/cross correctly', () => {
  const w = Sim.windVector(360, 10); near(w.x, 0, 1e-9, 'north wind x'); near(w.y, -10, 1e-9, 'north wind blows south');
  const e = Sim.windVector(90, 20); near(e.x, -20, 1e-9, 'east wind blows west');
  let c = Sim.windComponents(350, 10, 350); near(c.head, 10, 1e-9, 'straight headwind'); near(c.cross, 0, 1e-9, 'no crosswind');
  c = Sim.windComponents(80, 10, 350); near(c.head, 0, 1e-9, 'pure crosswind'); near(c.cross, 10, 1e-9, 'from the right is +');
  c = Sim.windComponents(170, 8, 350); near(c.head, -8, 1e-9, 'tailwind is negative');
  assert.equal(Sim.activeRunwayFor(170, { dir: 320, speed: 10 }), 350);
  assert.equal(Sim.activeRunwayFor(350, { dir: 200, speed: 10 }), 170);
  assert.equal(Sim.activeRunwayFor(170, { dir: 0, speed: 0 }), 170, 'calm keeps the given end');
  assert.equal(Sim.runwayNumber(350), '35'); assert.equal(Sim.runwayNumber(360), '36'); assert.equal(Sim.runwayNumber(4), '36'); assert.equal(Sim.runwayNumber(90), '09');
  const n = Sim.normalizeWind({ dir: 'x', speed: 12, gust: 9 }); assert.equal(n.dir, null); assert.equal(n.gust, 0, 'gust below steady is dropped'); assert.equal(n.variable, true);
  // gusts are deterministic and bounded
  const g = [0, 3.3, 17, 90].map((t) => Sim.windAt({ dir: 300, speed: 15, gust: 22 }, t).kt);
  assert.deepEqual(g, [0, 3.3, 17, 90].map((t) => Sim.windAt({ dir: 300, speed: 15, gust: 22 }, t).kt));
  for (const kt of g) assert.ok(kt >= 15 && kt <= 22);
});

test('runway frame round-trips and puts the right side at +v', () => {
  for (const h of [0, 90, 170, 350]) {
    const p = Sim.fromRunway(1234, -567, h); const r = Sim.toRunway(p.x, p.y, h);
    near(r.u, 1234, 1e-6, 'u'); near(r.v, -567, 1e-6, 'v');
  }
  const r = Sim.toRunway(100, 0, 0); near(r.v, 100, 1e-9, 'east of a north runway is its right side');
});

test('trim: level flight holds speed and altitude; trim helpers agree with the model', () => {
  const st = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  st.alt = 1000; st.ias = 90; st.flaps = 0;
  st.throttle = Sim.trimThrottle(90, 0, 0); st.pitch = 0;
  Sim.run(st, 30, () => ({ autoLevel: false }));
  near(st.ias, 90, 0.5, 'airspeed'); near(st.alt, 1000, 2, 'altitude');
  near(Sim.trimThrottle(90, 0, 0), 0.75, 1e-9, '75% power holds 90 KT level');
  near(Sim.trimPitch(Sim.DEFAULT_CONFIG.vy, 1, 0), 7, 0.3, 'Vy at full power ≈ 7° climb');
  const climb = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  climb.pitch = Sim.trimPitch(76, 1, 0);
  Sim.run(climb, 20, () => ({ autoLevel: false }));
  near(climb.vs, 76 * Sim.FPM_PER_KT * Math.sin(climb.pitch * Sim.DEG), 1, 'vs = V·sin(path)');
  assert.ok(climb.vs > 700 && climb.vs < 1100, `trainer-like climb ${climb.vs}`);
});

test('wind drift: un-crabbed heading drifts; ground track ≠ heading; crab angle reported', () => {
  const st = Sim.createLap({ startMode: 'upwind', runwayHeading: 360, wind: { dir: 270, speed: 15 } });
  st.alt = 1000; st.ias = 90; st.throttle = 0.75; st.pitch = 0;
  Sim.run(st, 20, () => ({ autoLevel: false }));
  assert.ok(st.v > 400, `drifted right (downwind of a west wind): v=${st.v}`);
  near(Sim.wrap180(st.track - st.hdg), Math.atan2(15, 90) / Sim.DEG, 0.6, 'drift angle ≈ atan(cross/TAS)');
  near(st.crab, -Math.atan2(15, 90) / Sim.DEG, 0.6, 'crab = nose − track');
  near(st.gs, Math.hypot(90, 15), 0.6, 'ground speed is the vector sum');
  // a correct wind-correction angle holds the centerline
  const ok = Sim.createLap({ startMode: 'upwind', runwayHeading: 360, wind: { dir: 270, speed: 15 } });
  ok.alt = 1000; ok.ias = 90; ok.throttle = 0.75; ok.pitch = 0; ok.hdg = Sim.wrap360(-Math.asin(15 / 90) / Sim.DEG);
  Sim.run(ok, 20, () => ({ autoLevel: false }));
  near(ok.v, 0, 20, 'crabbed track stays on centerline'); near(Sim.wrap180(ok.track), 0, 0.3, 'track = runway');
});

test('turns follow ROT = 1091·tanφ / V; auto-level rolls wings level; rudder yaws the nose only', () => {
  const st = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  st.alt = 1000; st.ias = 90; st.throttle = 0.8; st.pitch = 0; st.bank = 20; const h0 = st.hdg;
  Sim.run(st, 5, () => ({ autoLevel: false }));
  const rot = Math.abs(Sim.wrap180(st.hdg - h0)) / 5;
  near(rot, 1091 * Math.tan(20 * Sim.DEG) / 90, 0.25, 'rate of turn');
  Sim.run(st, 3, () => ({}));
  assert.equal(st.bank, 0, 'auto-level returns to wings level when the stick is released');
  const trackBefore = st.track;
  Sim.run(st, 1, () => ({ yaw: 1 }));
  near(st.slip, 15, 0.01, 'full rudder = 15° nose offset'); near(Sim.wrap180(st.nose - st.hdg), 15, 0.01, 'nose');
  near(Sim.wrap180(st.track - trackBefore), 0, 0.01, 'track unchanged by the slip');
});

test('takeoff: rotation only above Vr; stall below Vs is detected and noses over', () => {
  const st = Sim.createLap({ wind: { speed: 0 } });
  Sim.run(st, 2, () => ({ pitch: 1 }));
  assert.equal(st.airborne, false, 'cannot lift off at low speed');
  Sim.run(st, 25, (s) => ({ pitch: s.ias > 55 ? 1 : -1 }));
  assert.ok(st.everAirborne && st.events.some((e) => e.type === 'liftoff'), 'lifts off after Vr');
  assert.ok(st.events.find((e) => e.type === 'liftoff').ias >= 55);
  const s2 = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  s2.alt = 2000; s2.throttle = 0; s2.pitch = 14;
  Sim.run(s2, 20, () => ({ autoLevel: false }));
  assert.ok(s2.events.some((e) => e.type === 'stallWarning'), 'stall warning');
  assert.ok(s2.events.some((e) => e.type === 'stall'), 'stall');
  assert.ok(Sim.stallSpeed(0, 45) > Sim.stallSpeed(0, 0) * 1.15, 'stall speed rises in a bank');
});

test('flaps: extension above Vfe is refused and flagged', () => {
  const st = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  st.ias = 110; st.alt = 1000;
  Sim.step(st, { flaps: 2 });
  assert.equal(st.flaps, 0); assert.ok(st.events.some((e) => e.type === 'flapOverspeed'));
  st.ias = 80; Sim.step(st, { flaps: 2 }); assert.equal(st.flaps, 2);
});

// ---------------------------------------------------------------- legs
const WINDS = [
  { cfg: {}, name: 'default preset' },
  { cfg: { wind: { dir: 0, speed: 0 } }, name: 'calm' },
  { cfg: { wind: { dir: 260, speed: 12 } }, name: 'crosswind' },
  { cfg: { wind: { dir: 300, speed: 15, gust: 22 }, side: 'right' }, name: 'gusty right traffic' },
  { cfg: { runwayHeading: 170, wind: { dir: 200, speed: 10 }, tpaAgl: 800 }, name: 'rwy 17, 800 ft TPA' },
  { cfg: { runwayHeading: 90, wind: { dir: 60, speed: 8 }, mode: 'towered', tpaAgl: 1200 }, name: 'rwy 09 towered 1200' },
];
test('leg progression: a full lap visits Takeoff→Upwind→Crosswind→Downwind→Base→Final→Touchdown in order', () => {
  for (const { cfg, name } of WINDS) {
    const st = flyLap(cfg);
    assert.equal(st.result, 'landed', name);
    assert.deepEqual(st.legLog.map((l) => l.leg), ['TAKEOFF', 'UPWIND', 'CROSSWIND', 'DOWNWIND', 'BASE', 'FINAL', 'ROLLOUT'], name);
    const xw = st.legLog.find((l) => l.leg === 'CROSSWIND');
    assert.ok(xw.alt >= st.cfg.tpaAgl - 300, `${name}: crosswind turn at ${xw.alt}`);
    assert.ok(xw.u > st.cfg.runwayLengthFt, `${name}: crosswind turn past the departure end`);
    assert.deepEqual(st.radio.asked.map((a) => a.id), ['midfield', 'base'], `${name}: both radio calls prompted`);
    assert.ok(st.events.some((e) => e.type === 'abeam'), `${name}: abeam event`);
    assert.ok(st.td.onRunway, name);
  }
});

test('leg detection is geometric: early crosswind turn, go-around, leaving the pattern', () => {
  const early = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  early.alt = 500; early.ias = 76; early.pitch = 3;
  Sim.run(early, 6, () => ({ roll: -1, autoLevel: false }));
  assert.equal(early.leg, 'CROSSWIND');
  const ev = early.events.find((e) => e.type === 'crosswindTurn');
  assert.equal(ev.belowMin, true); assert.equal(ev.beyondEnd, false);
  const ga = Sim.createLap({});
  const ap = createAutopilot();
  for (let i = 0; i < 40000 && ga.leg !== 'FINAL'; i++) { if (ga.radio.pending) Sim.answerRadio(ga, { correct: true }); Sim.step(ga, autopilotInput(ga, ap)); }
  Sim.step(ga, { goAround: true });
  assert.equal(ga.result, 'goAround'); assert.equal(ga.throttle, 1);
  const lost = Sim.createLap({ startMode: 'upwind', wind: { speed: 0 } });
  lost.alt = 1000; lost.ias = 90; lost.throttle = 0.75; lost.pitch = 0;
  Sim.run(lost, 400, () => ({ autoLevel: false }));
  assert.equal(lost.result, 'leftPattern');
});

test('sim is deterministic and freezes while a radio prompt is pending', () => {
  const a = flyLap({ wind: { dir: 300, speed: 15, gust: 22 } }), b = flyLap({ wind: { dir: 300, speed: 15, gust: 22 } });
  assert.deepEqual(a.td, b.td); assert.deepEqual(a.legLog, b.legLog);
  const st = Sim.createLap({}); st.radio.pending = { id: 'midfield', t: 0 };
  const t = st.t; Sim.run(st, 5); assert.equal(st.t, t, 'no time passes during a prompt');
  assert.equal(Sim.answerRadio(st, { choice: 1, correct: false }), true); assert.equal(st.radio.pending, null);
  assert.equal(Sim.answerRadio(st, {}), false, 'nothing pending');
});

// ---------------------------------------------------------------- scoring
test('scoring math: weights sum to 100, nulls renormalize, overall is the weighted mean', () => {
  assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100);
  assert.equal(overallScore({ altitude: 100, track: 100, airspeed: 100, radio: 100, touchdown: 100 }), 100);
  assert.equal(overallScore({ altitude: 50, track: 50, airspeed: 50, radio: 50, touchdown: 50 }), 50);
  assert.equal(overallScore({ altitude: 100, track: 0, airspeed: 100, radio: 100, touchdown: 100 }), 75);
  assert.equal(overallScore({ altitude: 80, track: 80, airspeed: 80, radio: null, touchdown: 80 }), 80, 'radio N/A drops out');
  assert.equal(overallScore({ altitude: null, track: null, airspeed: null, radio: null, touchdown: null }), 0);
  assert.equal(mix([[100, 1], [null, 5], [0, 1]]), 50);
  assert.equal(gradeFor(95), 'CHECKRIDE READY'); assert.equal(gradeFor(80), 'SOLID'); assert.equal(gradeFor(60), 'KEEP PRACTICING'); assert.equal(gradeFor(10), 'NEEDS WORK');
});

test('a textbook lap scores ≥ 90 with every category graded', () => {
  for (const { cfg, name } of WINDS.slice(0, 3)) {
    const sc = scoreLap(flyLap(cfg));
    assert.ok(sc.overall >= 90, `${name}: ${sc.overall} ${JSON.stringify(sc.breakdown)}`);
    for (const [k, v] of Object.entries(sc.breakdown)) assert.ok(Number.isFinite(v), `${name}: ${k} graded`);
    assert.equal(sc.breakdown.radio, 100);
  }
});

test('scoring penalizes: wrong radio calls, busted altitude, long landing, off-runway', () => {
  const wrong = scoreLap(flyLap({}, { answer: () => false }));
  assert.equal(wrong.breakdown.radio, 0);
  assert.ok(wrong.weakSpots.some((w) => w.code === 'PA.III.A.S2'));
  const tw = scoreLap(flyLap({ mode: 'towered' }, { answer: (p) => p.id !== 'base' }));
  assert.equal(tw.breakdown.radio, 50); assert.ok(tw.weakSpots.some((w) => w.code === 'PA.III.A.S3'), 'towered readback miss → S3');
  // climb 300 ft above TPA on downwind
  const high = flyLap({}, { inputHook: (st, inp) => (st.leg === 'DOWNWIND' && !st.flags.abeam && st.alt < st.cfg.tpaAgl + 300 ? { ...inp, pitch: 1, throttle: 1 } : inp) });
  const hs = scoreLap(high);
  assert.ok(hs.breakdown.altitude < 75, `altitude ${hs.breakdown.altitude}`);
  assert.ok(hs.weakSpots.some((w) => w.code === 'PA.III.B.S5'));
  // synthetic touchdowns: score boundaries
  const base = flyLap({});
  const withTd = (td) => scoreLap({ ...base, td: { ...base.td, ...td } }).breakdown.touchdown;
  assert.equal(withTd({ u: 1000, vs: -200, v: 0, align: 0, drift: 0, ias: 60 }), 100, 'on the aim point');
  assert.equal(withTd({ u: 1400, vs: -200, v: 0, align: 0, drift: 0, ias: 60 }), 100, '+400 ft still in tolerance (PA.IV.B.S10)');
  assert.ok(withTd({ u: 2600, vs: -200, v: 0, align: 0, drift: 0, ias: 60 }) < 100, 'long');
  assert.ok(withTd({ u: 1100, vs: -700, v: 0, align: 0, drift: 0, ias: 60 }) <= 75, 'hard landing');
  assert.ok(withTd({ u: 1100, vs: -200, v: 0, align: 12, drift: 0, ias: 60 }) <= 90, 'crabbed touchdown');
  assert.equal(withTd({ onRunway: false }), 0, 'off-runway');
  const off = scoreLap({ ...base, td: { ...base.td, onRunway: false } });
  assert.ok(off.weakSpots.some((w) => w.code === 'PA.IV.B.S10'));
});

// ---------------------------------------------------------------- ACS
test('ACS text is verbatim FAA-S-ACS-6C (matches the extracted fixture)', () => {
  const rows = fs.readFileSync('test/fixtures/acs6c-pattern-excerpt.tsv', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const tasks = Object.fromEntries(rows.filter((r) => r[0] === 'task').map((r) => [r[1], r[2]]));
  const skills = Object.fromEntries(rows.filter((r) => r[0] === 'skill').map((r) => [r[1], r[2]]));
  assert.deepEqual({ ...PATTERN_ACS_TASKS }, tasks); assert.deepEqual({ ...PATTERN_ACS_SKILLS }, skills);
  for (const code of Object.keys(PATTERN_ACS_SKILLS)) assert.ok(PATTERN_ACS_TASKS[taskOf(code)], `task for ${code}`);
  assert.match(PATTERN_ACS_SKILLS['PA.III.B.S5'], /±100 feet/); assert.match(PATTERN_ACS_SKILLS['PA.IV.B.S10'], /within 400 feet beyond/);
});

test('weak-spot mapping: findings → ACS skill codes with verbatim standards; fallbacks per category', () => {
  const ws = weakSpots({ altitude: 60, track: 100, airspeed: 90, radio: 100, touchdown: 100 }, []);
  assert.deepEqual(ws.map((w) => w.code), ['PA.III.B.S5']); assert.equal(ws[0].task, 'PA.III.B'); assert.equal(ws[0].taskTitle, 'Traffic Patterns');
  assert.equal(ws[0].standard, PATTERN_ACS_SKILLS['PA.III.B.S5']);
  const all = weakSpots({ altitude: 10, track: 10, airspeed: 10, radio: 0, touchdown: 10 }, []);
  assert.deepEqual(all.map((w) => w.code), ['PA.III.A.S2', 'PA.III.B.S3', 'PA.III.B.S5', 'PA.IV.B.S7', 'PA.IV.B.S10']);
  const merged = weakSpots({ altitude: 100, track: 60, airspeed: 100, radio: null, touchdown: 100 }, [
    { cat: 'track', code: 'PA.IV.B.S8', msg: 'a' }, { cat: 'touchdown', code: 'PA.IV.B.S8', msg: 'b' }, { cat: 'x', code: 'NOT.A.CODE', msg: 'ignored' }]);
  assert.deepEqual(merged.map((w) => w.code), ['PA.IV.B.S8'], 'one entry per code; unknown codes dropped; finding covers the weak category');
  assert.deepEqual(merged[0].reasons, ['a', 'b']);
  assert.deepEqual(weakSpots({ altitude: 100, track: 100, airspeed: 100, radio: 100, touchdown: 100 }, []), []);
  // go-around maps to the go-around task
  const ga = Sim.createLap({}); const ap = createAutopilot();
  for (let i = 0; i < 40000 && ga.leg !== 'FINAL'; i++) { if (ga.radio.pending) Sim.answerRadio(ga, { correct: true }); Sim.step(ga, autopilotInput(ga, ap)); }
  Sim.step(ga, { goAround: true });
  const gs = scoreLap(ga);
  assert.ok(gs.weakSpots.some((w) => w.code === 'PA.IV.N.S3')); assert.ok(gs.breakdown.touchdown > 0);
});

// ---------------------------------------------------------------- radio
test('radio prompts: every mode/leg/side/runway is valid, concise, one correct answer', () => {
  for (const mode of ['ctaf', 'towered']) for (const id of ['midfield', 'base']) for (const side of ['left', 'right']) for (const runway of ['35', '17', '09', '28', '01']) for (const seed of [1, 2, 3, 99]) {
    const p = buildPrompt({ id, mode, side, runway, seed });
    assert.deepEqual(validatePrompt(p, { runway, side }), [], `${mode}/${id}/${side}/${runway}/${seed}`);
    assert.ok(p.options.every((o) => !o.correct || !/please advise/i.test(o.text)));
    if (mode === 'ctaf') { const t = p.options[p.answerIndex].text; assert.ok(t.startsWith('Practice Field traffic') && t.endsWith('Practice Field.'), 'airport name first and last (AIM 4-1-9)'); }
    else if (id === 'base') assert.match(p.options[p.answerIndex].text, new RegExp(`^Cleared to land runway ${runway}`), 'readback includes the runway');
  }
  const p = buildPrompt({ id: 'midfield', mode: 'ctaf', side: 'left', runway: '35', seed: 5 });
  assert.equal(gradeAnswer(p, p.answerIndex).correct, true);
  assert.equal(gradeAnswer(p, (p.answerIndex + 1) % 3).correct, false);
  assert.equal(gradeAnswer(p, null).timedOut, true);
  assert.deepEqual(seededShuffle([1, 2, 3, 4], 7), seededShuffle([1, 2, 3, 4], 7), 'deterministic order');
  assert.throws(() => buildPrompt({ id: 'nope' }));
  const bad = { id: 'midfield', answerIndex: 0, options: [{ text: 'x traffic please advise runway 35 left', correct: true, why: 'w' }, { text: 'y', correct: true, why: 'w' }] };
  assert.ok(validatePrompt(bad, { runway: '35', side: 'left' }).length >= 2, 'validator catches bad prompts');
  assert.match(buildPrompt({ id: 'base', mode: 'ctaf', side: 'left', runway: '35', field: 'Mesa Field' }).situation, /Mesa Field/);
});

// ---------------------------------------------------------------- server: page, CSP, wind
test('live wind shaping: METAR → wind; VRB, gusts, failures → labeled offline preset', () => {
  const live = patternWindFromWeather({ ok: true, station: { name: 'SAMPLE FIELD', runways: [{ id: '17/35', headings: [170, 350] }] }, metar: { icao: 'KXXX', raw: 'METAR KXXX 011753Z 32012G20KT', wdir: 320, wspd: 12, wgst: 20, obsTime: 'z' } }, 'KXXX');
  assert.deepEqual(live.wind, { dir: 320, speed: 12, gust: 20 }); assert.equal(live.source, 'live'); assert.equal(live.ok, true);
  assert.deepEqual(live.runways, [{ id: '17/35', headings: [170, 350] }]);
  const vrb = patternWindFromWeather({ ok: true, metar: { wdir: 'VRB', wspd: 3 } }, 'KXXX');
  assert.equal(vrb.wind.dir, null); assert.equal(vrb.variable, true);
  const stale = patternWindFromWeather({ ok: true, stale: true, metar: { wdir: 10, wspd: 5 } }); assert.equal(stale.source, 'stale');
  for (const w of [null, { ok: false, error: 'HTTP 503' }, { ok: true, metar: null }]) {
    const o = patternWindFromWeather(w, 'KXXX');
    assert.equal(o.ok, false); assert.equal(o.source, 'offline'); assert.deepEqual(o.wind, { ...OFFLINE_PRESET });
  }
  assert.equal(offlineWind().source, 'offline');
});

test('page markup: strict-CSP friendly (no inline script/style/handlers), data island escaped, scope opaque', () => {
  const html = renderPatternPage(esc, { demo: true, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: false } }, settings: { homeAirport: 'KXXX' } });
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  for (const [, attrs, body] of scripts) assert.ok(/\bsrc=/.test(attrs) || /type="application\/json"/.test(attrs), `inline executable script: ${attrs}`), void body;
  assert.ok(!/<style\b/i.test(html), 'no <style>'); assert.ok(!/\sstyle=/i.test(html), 'no style= attributes');
  assert.ok(!/\son[a-z]+=/i.test(html), 'no inline event handlers');
  assert.match(html, /<link rel="stylesheet" href="\/js\/pattern\/pattern.css">/); assert.match(html, /<script type="module" src="\/js\/pattern\/game.js">/);
  assert.match(html, /id="pwCanvas"/); assert.match(html, /data-hold="roll:-1"/); assert.match(html, /value="KXXX"/);
  assert.equal(jsonIsland({ a: '</script><b>&' }), '{"a":"\\u003c/script\\u003e\\u003cb\\u003e\\u0026"}');
  assert.equal(patternScope({ demo: true }), 'sample');
  const sc = patternScope({ user: { account: { signedIn: true, studentId: 'st_123' } } });
  assert.match(sc, /^s[0-9a-f]{20}$/); assert.ok(!sc.includes('st_123'));
  assert.ok(!/<script/.test(renderPatternPage(esc, { settings: { homeAirport: '"><script>' } }).split('patternData')[0].split('<script type="application/json"')[0].replace(/<script type="module" src="\/js\/accounts.js"><\/script>/, '')), 'bad home airport never echoed');
});

async function serve(dataDir) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('GET /cockpit/pattern: strict CSP + security headers, assets served, Training link, nav untouched, wind API', async () => {
  const s = await serve(fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pw-')));
  try {
    let r = await fetch(s.base + '/cockpit/pattern');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(PATTERN_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.match(PATTERN_CSP, /script-src 'self'(;|$)/); assert.match(PATTERN_CSP, /style-src 'self'(;|$)/); assert.match(PATTERN_CSP, /connect-src 'self'/);
    assert.ok(!PATTERN_CSP.includes('unsafe-inline') && !PATTERN_CSP.includes('unsafe-eval'));
    assert.match(PATTERN_CSP, /frame-ancestors 'none'/); assert.match(PATTERN_CSP, /object-src 'none'/);
    const html = await r.text(); assert.match(html, /PATTERN WORK/); assert.ok(!/\sstyle=/.test(html));
    r = await fetch(s.base + '/cockpit/pattern?demo=1'); assert.equal(r.status, 200); assert.match(await r.text(), /"demo":true/);
    for (const f of ['game.js', 'sim.js', 'radio.js', 'scoring.js', 'acs.js', 'autopilot.js']) { r = await fetch(`${s.base}/js/pattern/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), /javascript/); }
    r = await fetch(s.base + '/js/pattern/pattern.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/);
    r = await fetch(s.base + '/cockpit/pattern/chrome.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/); assert.match(await r.text(), /nav\.top/);
    r = await fetch(s.base + '/cockpit/training'); assert.match(await r.text(), /href="\/cockpit\/pattern" data-pattern-link/);
    r = await fetch(s.base + '/cockpit/training?demo=1'); assert.match(await r.text(), /href="\/cockpit\/pattern\?demo=1" data-pattern-link/);
    assert.ok(!COCKPIT_NAV.some((n) => /pattern/.test(n.href)), 'top nav unchanged');
    r = await fetch(s.base + '/api/cockpit/pattern/wind?icao=not-an-icao');
    assert.equal(r.status, 400); const j = await r.json(); assert.equal(j.source, 'offline'); assert.deepEqual(j.wind, { ...OFFLINE_PRESET });
    assert.equal(r.headers.get('cache-control'), 'no-store');
  } finally { await s.close(); }
});

test('public-repo clean: no personal names, real tail numbers, or club names in Pattern Work files', () => {
  const files = ['public/js/pattern/sim.js', 'public/js/pattern/radio.js', 'public/js/pattern/scoring.js', 'public/js/pattern/acs.js', 'public/js/pattern/autopilot.js',
    'public/js/pattern/game.js', 'public/js/pattern/pattern.css', 'pilotlog-cli/src/lib/pattern/patternPage.mjs', 'pilotlog-cli/src/lib/pattern/wind.mjs', 'scripts/pattern-shots.mjs', 'docs/pattern/README.md'];
  const banned = new RegExp(['hol' + 'land', 'bra' + 'zier', 'as' + 'pen', 'centen' + 'nial', 'N27' + '2DS', 'N50' + '5JF', 'N64' + '8DS', 'N66' + '0PS', 'gis' + 'elle', 'hai' + 'lee', 'phil' + 'lip'].join('|'), 'i');
  for (const f of files) if (fs.existsSync(f)) assert.ok(!banned.test(fs.readFileSync(f, 'utf8')), f);
  for (const f of files.filter((x) => x.startsWith('public/js/pattern/') && x.endsWith('.js') && !x.endsWith('game.js'))) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/Math\.random|Date\.now|fetch\(|document\.|window\./.test(src), `${f} must stay pure/deterministic`);
  }
});
