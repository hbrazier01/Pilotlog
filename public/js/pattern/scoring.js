/**
 * Pattern Work — lap scoring (0–100) and ACS weak-spot mapping. Pure functions over a finished sim lap.
 *
 * Categories and weights: Altitude 20, Spacing/Track 25, Airspeed/Approach 20, Radio Calls 15, Touchdown 20.
 * A category with nothing to grade (e.g. no radio prompt reached) is reported as null and the remaining
 * weights are renormalized. Tolerances follow the Private Pilot ACS (FAA-S-ACS-6C) where it gives numbers:
 * pattern altitude ±100 ft and airspeed ±10 KT (PA.III.B.S5), Vy +10/−5 (PA.IV.A.S11), approach speed +10/−5
 * (PA.IV.B.S7), touchdown within 400 ft beyond the aim point (PA.IV.B.S10). Pattern spacing uses the common
 * training target of 0.5–0.7 NM from the runway on downwind.
 */
import { PATTERN_ACS_SKILLS, PATTERN_ACS_TASKS, taskOf } from './acs.js';
import { patternGeometry, sideSign } from './sim.js';

export const WEIGHTS = Object.freeze({ altitude: 20, track: 25, airspeed: 20, radio: 15, touchdown: 20 });
export const CATEGORY_LABELS = Object.freeze({ altitude: 'Altitude', track: 'Spacing / Track', airspeed: 'Airspeed / Approach', radio: 'Radio Calls', touchdown: 'Touchdown' });
export const WEAK_BELOW = 75;

const frac = (arr, pred) => (arr.length ? arr.filter(pred).length / arr.length : null);
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const r0 = (x) => Math.round(x);
const pct = (x) => (x === null ? null : Math.max(0, Math.min(100, Math.round(x))));

/** Weighted mix of [score|null, weight] pairs; nulls drop out. Returns null if nothing gradable. */
export function mix(parts) {
  const ok = parts.filter(([s]) => s !== null && s !== undefined && Number.isFinite(s));
  const w = ok.reduce((a, [, wt]) => a + wt, 0);
  return w ? ok.reduce((a, [s, wt]) => a + s * wt, 0) / w : null;
}

/** Overall score from a breakdown map, renormalizing over non-null categories. */
export function overallScore(breakdown) {
  const v = mix(Object.entries(WEIGHTS).map(([k, w]) => [breakdown[k], w]));
  return v === null ? 0 : Math.round(v);
}

export function scoreLap(st) {
  const c = st.cfg, g = patternGeometry(c), s = sideSign(c.side);
  const S = st.samples;
  const findings = []; // { cat, code, msg }
  const find = (cat, code, msg) => findings.push({ cat, code, msg });
  const ev = (type) => st.events.find((e) => e.type === type);

  // --- Altitude: downwind at TPA ±100 (before abeam), crosswind turn not below TPA−300
  const dwLevel = S.filter((x) => x.leg === 'DOWNWIND' && !x.abeam);
  const dwSettled = dwLevel.slice(Math.min(10, Math.floor(dwLevel.length / 4))); // allow the level-off after the turn
  const inBand = frac(dwSettled, (x) => Math.abs(x.alt - c.tpaAgl) <= 100);
  const dwErr = mean(dwSettled.map((x) => Math.abs(x.alt - c.tpaAgl)));
  const xw = ev('crosswindTurn');
  let turnScore = null;
  if (xw) {
    const deficit = Math.max(0, g.crosswindTurnMinAgl - xw.alt);
    turnScore = deficit <= 50 ? 100 : Math.max(0, 100 - deficit / 2);
    if (deficit > 50) find('altitude', 'PA.III.B.S2', `Turned crosswind at ${xw.alt} ft AGL — climb to within 300 ft of pattern altitude (${g.crosswindTurnMinAgl} ft) first.`);
    if (!xw.beyondEnd) find('track', 'PA.III.B.S2', 'Turned crosswind before the departure end of the runway.');
  }
  let altitude = null;
  if (inBand !== null) {
    altitude = mix([[100 * inBand - Math.max(0, dwErr - 100) / 4, 75], [turnScore, 25]]);
    if (inBand < 0.8) find('altitude', 'PA.III.B.S5', `Downwind altitude held within ±100 ft only ${r0(inBand * 100)}% of the time (average error ${r0(dwErr)} ft).`);
  } else if (turnScore !== null) altitude = turnScore;

  // --- Spacing / track: upwind centerline, downwind 0.5–0.7 NM, final on centerline
  const up = S.filter((x) => x.leg === 'UPWIND' && x.u < c.runwayLengthFt + 1500);
  const upOk = frac(up, (x) => Math.abs(x.v) <= 200);
  const dw = S.filter((x) => x.leg === 'DOWNWIND');
  const dwOk = frac(dw, (x) => s * x.v < 0 ? false : Math.abs(x.v) >= g.spacingMinFt && Math.abs(x.v) <= g.spacingMaxFt);
  const finAll = S.filter((x) => x.leg === 'FINAL' && x.u < -100 && x.alt > 0);
  const fin = finAll.filter((x) => x.u > -2500); // established final (the base-to-final intercept is graded by overshoot)
  const overshoot = finAll.length ? Math.max(...finAll.map((x) => -s * x.v)) : 0;
  const finOk = frac(fin, (x) => Math.abs(x.v) <= 100);
  const track = pct(mix([[upOk === null ? null : upOk * 100, 20], [dwOk === null ? null : dwOk * 100, 45], [finOk === null ? null : finOk * 100 - Math.max(0, overshoot - 150) / 10, 35]]));
  if (upOk !== null && upOk < 0.8) find('track', 'PA.IV.A.S14', 'Drifted off the extended centerline on the climb-out — crab into the wind.');
  if (dwOk !== null && dwOk < 0.7) {
    const avg = mean(dw.map((x) => Math.abs(x.v))) / 6076.12;
    find('track', avg < 0.5 ? 'PA.III.B.S6' : 'PA.III.B.S3', `Downwind spacing averaged ${avg.toFixed(2)} NM (target 0.5–0.7 NM) — ${avg < 0.5 ? 'too tight' : 'too wide'}; correct for wind drift.`);
  }
  if (overshoot > 150) find('track', 'PA.III.B.S3', `Overshot the extended centerline by ${r0(overshoot)} ft turning final — start the turn earlier with a tailwind on base.`);
  if (finOk !== null && finOk < 0.7) find('track', 'PA.IV.B.S8', `Final was on the centerline (±100 ft) only ${r0(finOk * 100)}% of the time — use a crab to correct for the crosswind.`);

  // --- Airspeed / approach: Vy on climb, pattern speed ±10 on downwind, approach speed +10/−5 on final, stabilized by 300 ft
  const climb = S.filter((x) => x.leg === 'UPWIND' && x.alt > 100);
  const climbOk = frac(climb, (x) => x.ias >= c.vy - 5 && x.ias <= c.vy + 10);
  const dwSpd = frac(dwSettled, (x) => Math.abs(x.ias - c.vPattern) <= 10);
  const finSpd = finAll.filter((x) => x.alt > 30);
  const appOk = frac(finSpd, (x) => x.ias >= c.vApp - 5 && x.ias <= c.vApp + 10);
  const at300 = S.filter((x) => x.leg === 'FINAL' && x.alt <= 300 && x.alt > 50);
  const stable = at300.length ? (at300[0].flaps >= 2 && at300[0].ias >= c.vApp - 5 && at300[0].ias <= c.vApp + 10 && Math.abs(at300[0].vs) <= 1000) : null;
  const abeam = ev('abeam'), pr = ev('powerReduced');
  const abeamOk = abeam ? (pr && pr.uAtReduction > -2000 ? 100 : 40) : null;
  const airspeed = pct(mix([[climbOk === null ? null : climbOk * 100, 20], [dwSpd === null ? null : dwSpd * 100, 15],
    [appOk === null ? null : appOk * 100, 40], [stable === null ? null : (stable ? 100 : 30), 15], [abeamOk, 10]]));
  if (climbOk !== null && climbOk < 0.7) find('airspeed', 'PA.IV.A.S11', `Climb speed held at Vy ${c.vy} KT (+10/−5) only ${r0(climbOk * 100)}% of the time.`);
  if (dwSpd !== null && dwSpd < 0.7) find('airspeed', 'PA.III.B.S5', `Downwind airspeed within ±10 KT of ${c.vPattern} KT only ${r0(dwSpd * 100)}% of the time.`);
  if (appOk !== null && appOk < 0.7) find('airspeed', 'PA.IV.B.S7', `Final approach speed within ${c.vApp - 5}–${c.vApp + 10} KT only ${r0(appOk * 100)}% of the time.`);
  if (stable === false) find('airspeed', 'PA.IV.B.S6', 'Not stabilized by 300 ft AGL (landing flaps, approach speed, sink ≤ 1,000 fpm).');
  if (abeamOk === 40) find('airspeed', 'PA.III.B.S2', 'Power was not reduced abeam the numbers — start the descent there.');
  if (ev('stall')) find('airspeed', 'PA.VII.A.S4', 'Stalled in the pattern — watch airspeed in the turns, especially base to final.');
  else if (ev('stallWarning') && st.events.filter((e) => e.type === 'stallWarning' && e.leg !== 'ROLLOUT' && e.alt > 30).length) find('airspeed', 'PA.VII.A.S4', 'Stall warning in the pattern — keep at least 5 KT above stall speed until the flare.');

  // --- Radio
  const asked = st.radio.asked;
  const radio = asked.length ? pct((100 * asked.filter((a) => a.correct).length) / asked.length) : null;
  for (const a of asked.filter((x) => !x.correct)) {
    const code = c.mode === 'towered' && a.id === 'base' ? 'PA.III.A.S3' : 'PA.III.A.S2';
    find('radio', code, a.choice === null ? `No ${a.id === 'base' ? 'base' : 'downwind'} call made in time.` : `Incorrect ${a.id === 'base' ? (c.mode === 'towered' ? 'clearance readback' : 'base call') : 'downwind call'}.`);
  }

  // --- Touchdown
  let touchdown = null; const td = st.td;
  if (st.result === 'goAround') {
    const ga = ev('goAround');
    const unstable = stable === false || (appOk !== null && appOk < 0.5) || (finOk !== null && finOk < 0.5);
    touchdown = unstable ? 75 : 55;
    find('touchdown', 'PA.IV.N.S3', unstable ? `Go-around from an unstable approach (${ga.alt} ft AGL) — good decision; now fly the next one stabilized.` : `Go-around at ${ga.alt} ft AGL — debrief why the approach was discontinued.`);
  } else if (td) {
    if (!td.onRunway) { touchdown = 0; find('touchdown', 'PA.IV.B.S10', 'Touched down off the runway.'); }
    else {
      const past = td.u - g.aimU;
      const zone = past >= 0 && past <= 400 ? 40 : past < 0 ? Math.max(0, 40 + past / 15) : Math.max(0, 40 - (past - 400) / 40);
      const sink = -td.vs <= 300 ? 25 : -td.vs <= 600 ? 15 : 0;
      const cl = Math.abs(td.v) <= 15 ? 15 : Math.abs(td.v) <= 35 ? 8 : 0;
      const misalign = Math.max(Math.abs(td.align ?? td.crab), Math.abs(td.drift ?? 0) * 2);
      const drift = misalign <= 5 ? 10 : misalign <= 10 ? 5 : 0;
      const spd = td.ias <= c.vApp + 2 ? 10 : td.ias <= c.vApp + 8 ? 5 : 0;
      touchdown = pct(zone + sink + cl + drift + spd);
      if (zone < 40) find('touchdown', 'PA.IV.B.S10', `Touched down ${Math.abs(r0(past))} ft ${past < 0 ? 'short of' : 'beyond'} the aim point (target: on it to 400 ft beyond).`);
      if (sink < 25) find('touchdown', 'PA.IV.B.S10', `Firm touchdown at ${-td.vs} fpm — flare to arrest the descent.`);
      if (drift < 10) find('touchdown', 'PA.IV.B.S8', Math.abs(td.align ?? td.crab) > Math.abs(td.drift ?? 0) * 2 ? `Landed with the nose ${Math.abs(td.align ?? td.crab).toFixed(0)}° off the runway heading — use rudder to de-crab in the flare.` : `Touched down drifting ${Math.abs(td.drift).toFixed(0)}° across the runway — lower the upwind wing to stop the drift.`);
      if (cl < 15) find('touchdown', 'PA.IV.B.S10', `Touched down ${Math.abs(td.v).toFixed(0)} ft off the centerline.`);
    }
  } else if (st.result) {
    touchdown = 0;
    find('touchdown', 'PA.III.B.S2', st.result === 'leftPattern' ? 'Left the traffic pattern area.' : st.result === 'timeout' ? 'Lap timed out before landing.' : 'Lap ended before a landing.');
  }

  const breakdown = { altitude: pct(altitude), track, airspeed, radio, touchdown };
  const overall = overallScore(breakdown);
  return { overall, breakdown, findings, weakSpots: weakSpots(breakdown, findings), result: st.result, grade: gradeFor(overall) };
}

export function gradeFor(score) {
  return score >= 90 ? 'CHECKRIDE READY' : score >= 75 ? 'SOLID' : score >= 55 ? 'KEEP PRACTICING' : 'NEEDS WORK';
}

/**
 * Map weak categories (< WEAK_BELOW) and their findings to ACS skill elements, one entry per code, with the
 * verbatim standard. Categories with findings but a passing score are still listed (a single busted item
 * matters on a checkride).
 */
export function weakSpots(breakdown, findings) {
  const byCode = new Map();
  for (const f of findings) {
    if (!PATTERN_ACS_SKILLS[f.code]) continue;
    const e = byCode.get(f.code) || { code: f.code, task: taskOf(f.code), taskTitle: PATTERN_ACS_TASKS[taskOf(f.code)] || '', standard: PATTERN_ACS_SKILLS[f.code], reasons: [], categories: new Set() };
    e.reasons.push(f.msg); e.categories.add(f.cat); byCode.set(f.code, e);
  }
  const fallback = { altitude: 'PA.III.B.S5', track: 'PA.III.B.S3', airspeed: 'PA.IV.B.S7', radio: 'PA.III.A.S2', touchdown: 'PA.IV.B.S10' };
  for (const [cat, sc] of Object.entries(breakdown)) {
    if (sc === null || sc >= WEAK_BELOW) continue;
    if ([...byCode.values()].some((e) => e.categories.has(cat))) continue;
    const code = fallback[cat];
    byCode.set(code, { code, task: taskOf(code), taskTitle: PATTERN_ACS_TASKS[taskOf(code)], standard: PATTERN_ACS_SKILLS[code], reasons: [`${CATEGORY_LABELS[cat]} scored ${sc}.`], categories: new Set([cat]) });
  }
  return [...byCode.values()].map((e) => ({ ...e, categories: [...e.categories] }))
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
}
