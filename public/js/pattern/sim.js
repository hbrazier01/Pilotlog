/**
 * Pattern Work — flight + wind model, runway geometry, and traffic-pattern leg tracking.
 *
 * Pure ES module (no DOM, no network, no Math.random): the browser game (game.js) and the Node tests load the
 * same code, and a lap is fully deterministic for a given config + input sequence.
 *
 * Model: a simple point-mass trainer. Pitch sets the flight-path angle, power and drag set airspeed
 * (dV/dt = A·throttle − B·(V/90)²·drag − g·sin(pitch)), bank sets turn rate (ROT = 1091·tan φ / V),
 * and the ground track is the air vector plus the wind vector, so a crosswind produces drift unless the
 * pilot crabs. Tuned to feel like a fixed-gear four-seat trainer: ~90 KT level at 75% power, Vy 76 KT,
 * ~700–900 FPM climb at full power, Vso 45 KT. This is a practice game, not a certified simulator.
 *
 * Coordinates: x = east ft, y = north ft, origin = approach threshold of the active runway.
 * Runway frame: u = ft along the runway (positive in the landing/takeoff direction), v = ft to the right of
 * the extended centerline. Left traffic flies the downwind at negative v.
 */
export const KT_TO_FPS = 1.68781;
export const NM_FT = 6076.12;
export const FPM_PER_KT = 101.269; // vertical speed (fpm) per knot of airspeed per radian of path angle
export const DEG = Math.PI / 180;

/** Power/drag model constants (kt/s). Exported so the demo autopilot can compute trim feed-forward. */
export const MODEL = Object.freeze({
  A: 5.0,             // thrust at full power
  B: 3.75,            // drag at 90 KT clean
  G: 19.06,           // g in kt/s (32.17 ft/s² ÷ 1.68781)
  FLAP_DRAG: [0, 0.12, 0.3, 0.5],
  STALL_KT: [50, 48, 46, 45],
  FLAP_LABEL: ['UP', '10°', '25°', '40°'],
  ROLL_RATE: 25,      // °/s at full input
  AUTO_LEVEL_RATE: 12,
  PITCH_RATE: 4,      // °/s at full input
  THROTTLE_RATE: 0.5, // per second at full input
  MAX_BANK: 35,
  MAX_SLIP: 15,       // ° of nose offset available from the rudder (side slip / de-crab)
  SLIP_RATE: 30,
  PITCH_MIN: -10, PITCH_MAX: 15,
});

export const DEFAULT_CONFIG = Object.freeze({
  runwayHeading: 350,     // active runway magnetic heading (game treats it as true)
  runwayLengthFt: 6000,
  runwayWidthFt: 100,
  tpaAgl: 1000,           // traffic pattern altitude AGL
  side: 'left',           // 'left' | 'right' traffic
  aimPointFt: 1000,       // touchdown aiming point past the threshold
  mode: 'ctaf',           // 'ctaf' | 'towered'
  wind: { dir: 320, speed: 10, gust: 0 },
  vr: 55, vy: 76, vPattern: 90, vApp: 66, vfe: 102,
  startMode: 'runway',    // 'runway' (takeoff roll) | 'upwind' (airborne, 400 ft AGL)
  maxLapSec: 1200,
  sampleEverySec: 1,
});

export const LEGS = Object.freeze(['TAKEOFF', 'UPWIND', 'CROSSWIND', 'DOWNWIND', 'BASE', 'FINAL', 'ROLLOUT']);
export const LEG_LABELS = Object.freeze({
  TAKEOFF: 'Takeoff', UPWIND: 'Upwind', CROSSWIND: 'Crosswind', DOWNWIND: 'Downwind', BASE: 'Base', FINAL: 'Final', ROLLOUT: 'Touchdown',
});

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const wrap360 = (a) => ((a % 360) + 360) % 360;
export const wrap180 = (a) => { const w = wrap360(a); return w > 180 ? w - 360 : w; };
export const sideSign = (side) => (side === 'right' ? 1 : -1);

/** Runway number ("35") for a heading; 360/0 → "36". */
export function runwayNumber(hdg) {
  const n = Math.round(wrap360(hdg) / 10) || 36;
  return String(n).padStart(2, '0');
}

export function normalizeWind(w = {}) {
  const speed = clamp(Number(w.speed) || 0, 0, 60);
  const gust = clamp(Number(w.gust) || 0, 0, 80);
  const dir = Number.isFinite(Number(w.dir)) && w.dir !== null && w.dir !== '' ? wrap360(Number(w.dir)) : null;
  return { dir, speed, gust: gust > speed ? gust : 0, variable: dir === null && speed > 0 };
}

/** Wind vector (kt) the air mass moves TOWARD, in east/north components. `dir` is where the wind blows FROM. */
export function windVector(dirFrom, kt) {
  if (!kt || dirFrom === null || dirFrom === undefined) return { x: 0, y: 0 };
  return { x: -kt * Math.sin(dirFrom * DEG), y: -kt * Math.cos(dirFrom * DEG) };
}

/** Headwind (+) / tailwind (−) and crosswind (+ = from the right) components for a runway heading. */
export function windComponents(dirFrom, kt, runwayHdg) {
  if (!kt || dirFrom === null || dirFrom === undefined) return { head: 0, cross: 0 };
  const a = (dirFrom - runwayHdg) * DEG;
  return { head: kt * Math.cos(a), cross: kt * Math.sin(a) };
}

/** Of a runway pair (heading h and h+180), the end with the most headwind. Calm/variable keeps `h`. */
export function activeRunwayFor(pairHeading, wind) {
  const w = normalizeWind(wind);
  const a = wrap360(pairHeading); const b = wrap360(pairHeading + 180);
  if (!w.speed || w.dir === null) return a;
  return windComponents(w.dir, w.speed, b).head > windComponents(w.dir, w.speed, a).head + 1e-9 ? b : a;
}

/** Deterministic gust: steady speed plus a smooth, repeatable oscillation up to the gust value. */
export function windAt(wind, t) {
  const w = normalizeWind(wind);
  let kt = w.speed;
  if (w.gust > w.speed) {
    const g = 0.5 + 0.3 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 1.13 + 1.7);
    kt = w.speed + (w.gust - w.speed) * clamp(g, 0, 1);
  }
  return { dir: w.dir, kt };
}

export function runwayAxes(hdg) {
  const s = Math.sin(hdg * DEG), c = Math.cos(hdg * DEG);
  return { d: { x: s, y: c }, r: { x: c, y: -s } };
}
export function toRunway(x, y, hdg) {
  const { d, r } = runwayAxes(hdg);
  return { u: x * d.x + y * d.y, v: x * r.x + y * r.y };
}
export function fromRunway(u, v, hdg) {
  const { d, r } = runwayAxes(hdg);
  return { x: u * d.x + v * r.x, y: u * d.y + v * r.y };
}

export function stallSpeed(flaps, bankDeg = 0) {
  const base = MODEL.STALL_KT[clamp(flaps | 0, 0, 3)];
  return base * Math.sqrt(1 / Math.max(0.3, Math.cos(bankDeg * DEG)));
}

/** Pitch (deg) that holds airspeed `v` steady at `throttle` and `flaps` — used for trim and by the demo autopilot. */
export function trimPitch(v, throttle, flaps) {
  const df = 1 + MODEL.FLAP_DRAG[clamp(flaps | 0, 0, 3)];
  const x = (MODEL.A * throttle - MODEL.B * (v / 90) ** 2 * df) / MODEL.G;
  return Math.asin(clamp(x, -0.95, 0.95)) / DEG;
}
/** Throttle that holds airspeed `v` on a flight path of `pitch` degrees. */
export function trimThrottle(v, pitch, flaps) {
  const df = 1 + MODEL.FLAP_DRAG[clamp(flaps | 0, 0, 3)];
  return (MODEL.B * (v / 90) ** 2 * df + MODEL.G * Math.sin(pitch * DEG)) / MODEL.A;
}

export function resolveConfig(cfg = {}) {
  const c = { ...DEFAULT_CONFIG, ...cfg };
  c.runwayHeading = wrap360(Number(c.runwayHeading) || 0) || 360;
  c.runwayLengthFt = clamp(Number(c.runwayLengthFt) || 6000, 2500, 12000);
  c.tpaAgl = clamp(Number(c.tpaAgl) || 1000, 600, 1500);
  c.side = c.side === 'right' ? 'right' : 'left';
  c.mode = c.mode === 'towered' ? 'towered' : 'ctaf';
  c.wind = normalizeWind(c.wind);
  c.startMode = c.startMode === 'upwind' ? 'upwind' : 'runway';
  return c;
}

/** Ideal pattern geometry in the runway frame, for the ghost overlay and the scoring targets. */
export function patternGeometry(cfg) {
  const c = resolveConfig(cfg);
  const s = sideSign(c.side);
  const dw = 0.6 * NM_FT;
  return {
    s, downwindOffsetFt: dw, spacingMinFt: 0.5 * NM_FT, spacingMaxFt: 0.7 * NM_FT,
    crosswindU: c.runwayLengthFt + 2500, baseU: -dw, aimU: c.aimPointFt,
    tdzFromFt: c.aimPointFt, tdzToFt: c.aimPointFt + 400,
    crosswindTurnMinAgl: c.tpaAgl - 300,
  };
}

export function createLap(cfg = {}) {
  const c = resolveConfig(cfg);
  const upwind = c.startMode === 'upwind';
  const p = fromRunway(upwind ? 3000 : 150, 0, c.runwayHeading);
  const st = {
    cfg: c, t: 0, x: p.x, y: p.y, alt: upwind ? 400 : 0, hdg: c.runwayHeading, bank: 0,
    pitch: upwind ? 6 : 0, ias: upwind ? c.vy : 0, throttle: 1, flaps: 0,
    onGround: !upwind, airborne: upwind, everAirborne: upwind,
    vs: 0, gs: 0, track: c.runwayHeading, crab: 0, slip: 0, nose: c.runwayHeading, u: upwind ? 3000 : 150, v: 0,
    leg: upwind ? 'UPWIND' : 'TAKEOFF', legLog: [{ leg: upwind ? 'UPWIND' : 'TAKEOFF', t: 0, u: upwind ? 3000 : 150, v: 0, alt: upwind ? 400 : 0 }],
    events: [], samples: [], nextSample: 0,
    radio: { asked: [], pending: null }, td: null, stalled: false, stallWarn: false,
    done: false, result: null, flags: {},
  };
  return st;
}

function event(st, type, extra = {}) {
  st.events.push({ type, t: +st.t.toFixed(2), leg: st.leg, u: Math.round(st.u), v: Math.round(st.v), alt: Math.round(st.alt), ias: +st.ias.toFixed(1), ...extra });
}
function setLeg(st, leg) {
  if (st.leg === leg) return;
  st.leg = leg;
  st.legLog.push({ leg, t: +st.t.toFixed(2), u: Math.round(st.u), v: Math.round(st.v), alt: Math.round(st.alt), ias: +st.ias.toFixed(1), throttle: +st.throttle.toFixed(2) });
}
function finish(st, result) { st.done = true; st.result = result; event(st, 'end', { result }); }

/** Relative ground track to the runway (−180..180]. */
export const relTrack = (st) => wrap180(st.track - st.cfg.runwayHeading);

/** Advance the pattern state machine after a physics step. Exported for the leg-progression tests. */
export function updateLeg(st, prev) {
  const c = st.cfg, s = sideSign(c.side), rt = relTrack(st);
  const L = c.runwayLengthFt;
  switch (st.leg) {
    case 'TAKEOFF':
      if (st.airborne && st.alt > 50) setLeg(st, 'UPWIND');
      break;
    case 'UPWIND':
      if (s * rt > 45) {
        setLeg(st, 'CROSSWIND');
        event(st, 'crosswindTurn', { beyondEnd: st.u > L, belowMin: st.alt < c.tpaAgl - 300 });
      }
      break;
    case 'CROSSWIND':
      if (Math.abs(rt) > 135) setLeg(st, 'DOWNWIND');
      break;
    case 'DOWNWIND':
      if (!st.flags.midfield && prev.u > L / 2 && st.u <= L / 2) { st.flags.midfield = true; askRadio(st, 'midfield'); }
      if (!st.flags.abeam && prev.u > 0 && st.u <= 0) { st.flags.abeam = true; event(st, 'abeam', { throttle: +st.throttle.toFixed(2) }); }
      if (Math.abs(rt) < 135 && -s * rt > 0) { setLeg(st, 'BASE'); askRadio(st, 'base'); }
      break;
    case 'BASE':
      if (Math.abs(rt) < 45 && st.u < L) setLeg(st, 'FINAL');
      break;
    default: break;
  }
  // abeam-the-numbers power reduction: first time power comes back on downwind/base after abeam
  if (st.flags.abeam && !st.flags.powerReduced && st.throttle <= 0.6) { st.flags.powerReduced = true; event(st, 'powerReduced', { uAtReduction: Math.round(st.u) }); }
}

/** Queue a radio prompt by id; step() freezes the sim until answerRadio() clears it. */
export function askRadio(st, id) {
  if (st.radio.asked.some((a) => a.id === id)) return;
  st.radio.pending = { id, t: +st.t.toFixed(2), leg: st.leg };
}
/** Record the pilot's radio choice. `correct` is decided by radio.js (grading lives with the phraseology). */
export function answerRadio(st, { choice = null, correct = false, latencySec = null } = {}) {
  const p = st.radio.pending;
  if (!p) return false;
  st.radio.asked.push({ ...p, choice, correct: !!correct, latencySec });
  st.radio.pending = null;
  return true;
}

/**
 * Advance the sim by dt seconds (callers use fixed steps ≤ 1/20 s).
 * input: { roll −1..1, pitch −1..1, yaw −1..1 (rudder / de-crab), throttle 0..1 (absolute, optional), throttleDelta −1..1, flaps 0..3 (absolute),
 *          goAround bool, autoLevel bool (default true: wings roll level when roll input is 0) }
 */
export function step(st, input = {}, dt = 1 / 30) {
  if (st.done || st.radio.pending) return st;
  const c = st.cfg;
  const prev = { u: st.u, v: st.v, alt: st.alt };
  st.t += dt;

  // --- controls
  const roll = clamp(Number(input.roll) || 0, -1, 1);
  const pitchIn = clamp(Number(input.pitch) || 0, -1, 1);
  const yaw = clamp(Number(input.yaw) || 0, -1, 1);
  if (st.airborne) {
    // rudder: a side slip yaws the nose up to ±15° off the flight path without changing the ground track
    st.slip += clamp(yaw * MODEL.MAX_SLIP - st.slip, -MODEL.SLIP_RATE * dt, MODEL.SLIP_RATE * dt);
    st.bank += roll * MODEL.ROLL_RATE * dt;
    if (input.autoLevel !== false && roll === 0) st.bank -= Math.sign(st.bank) * Math.min(Math.abs(st.bank), MODEL.AUTO_LEVEL_RATE * dt);
    st.bank = clamp(st.bank, -MODEL.MAX_BANK, MODEL.MAX_BANK);
  } else { st.bank = 0; st.slip = 0; }
  st.pitch = clamp(st.pitch + pitchIn * MODEL.PITCH_RATE * dt, MODEL.PITCH_MIN, MODEL.PITCH_MAX);
  if (Number.isFinite(input.throttle)) st.throttle = clamp(input.throttle, 0, 1);
  else if (input.throttleDelta) st.throttle = clamp(st.throttle + clamp(input.throttleDelta, -1, 1) * MODEL.THROTTLE_RATE * dt, 0, 1);
  if (Number.isFinite(input.flaps)) {
    const f = clamp(Math.round(input.flaps), 0, 3);
    if (f > st.flaps && st.ias > c.vfe) { if (!st.flags.vfeWarned) { st.flags.vfeWarned = true; event(st, 'flapOverspeed'); } }
    else st.flaps = f;
  }
  if (input.goAround && st.airborne && ['DOWNWIND', 'BASE', 'FINAL'].includes(st.leg)) {
    st.throttle = 1; st.flaps = Math.min(st.flaps, 1);
    event(st, 'goAround', { leg: st.leg });
    finish(st, 'goAround');
    return st;
  }

  // --- airspeed
  const df = (1 + MODEL.FLAP_DRAG[st.flaps]) * (1 + 0.15 * (1 / Math.max(0.4, Math.cos(st.bank * DEG)) - 1)) * (1 + 0.4 * Math.abs(st.slip) / MODEL.MAX_SLIP);
  let dV = MODEL.A * st.throttle - MODEL.B * (st.ias / 90) ** 2 * df;
  if (st.onGround) {
    dV -= st.ias > 0.5 ? 0.6 : 0;
    if (st.td && st.throttle < 0.05) dV -= 4; // braking on rollout
  } else dV -= MODEL.G * Math.sin(st.pitch * DEG);
  st.ias = Math.max(0, st.ias + dV * dt);

  // --- stall
  const vst = stallSpeed(st.flaps, st.bank);
  if (st.airborne) {
    const warn = st.ias < vst + 5;
    if (warn && !st.stallWarn) event(st, 'stallWarning');
    st.stallWarn = warn;
    const stalled = st.ias < vst;
    if (stalled && !st.stalled) event(st, 'stall');
    st.stalled = stalled;
    if (stalled) st.pitch = Math.max(MODEL.PITCH_MIN, st.pitch - 6 * dt);
  } else { st.stallWarn = false; st.stalled = false; }

  // --- vertical
  if (st.onGround) {
    st.vs = 0; st.alt = 0;
    if (!st.td && st.ias >= c.vr && st.pitch > 2) { st.onGround = false; st.airborne = true; st.everAirborne = true; event(st, 'liftoff'); }
  }
  if (st.airborne) {
    st.vs = st.ias * FPM_PER_KT * Math.sin(st.pitch * DEG) + (st.stalled ? -800 : 0);
    st.alt += (st.vs / 60) * dt;
  }

  // --- heading
  if (st.airborne && st.ias > 20) st.hdg = wrap360(st.hdg + (1091 * Math.tan(st.bank * DEG) / st.ias) * dt);
  else if (st.onGround && roll) st.hdg = wrap360(st.hdg + roll * 3 * dt);

  // --- position (wind drifts the airplane only once it is airborne)
  const w = windAt(c.wind, st.t);
  const wv = st.airborne ? windVector(w.dir, w.kt) : { x: 0, y: 0 };
  const gx = st.ias * Math.sin(st.hdg * DEG) + wv.x, gy = st.ias * Math.cos(st.hdg * DEG) + wv.y;
  st.x += gx * KT_TO_FPS * dt; st.y += gy * KT_TO_FPS * dt;
  st.gs = Math.hypot(gx, gy);
  st.track = st.gs > 1 ? wrap360(Math.atan2(gx, gy) / DEG) : st.hdg;
  st.nose = wrap360(st.hdg + st.slip);
  st.crab = wrap180(st.nose - st.track);
  const rf = toRunway(st.x, st.y, c.runwayHeading); st.u = rf.u; st.v = rf.v;
  st.windNow = w;

  // --- touchdown / ground events
  if (st.airborne && st.alt <= 0) {
    st.alt = 0; st.airborne = false; st.onGround = true;
    const onRunway = st.u >= 0 && st.u <= c.runwayLengthFt && Math.abs(st.v) <= c.runwayWidthFt / 2;
    st.td = { t: +st.t.toFixed(2), u: Math.round(st.u), v: +st.v.toFixed(1), vs: Math.round(st.vs), ias: +st.ias.toFixed(1),
      crab: +st.crab.toFixed(1), align: +wrap180(st.nose - c.runwayHeading).toFixed(1), drift: +wrap180(st.track - c.runwayHeading).toFixed(1),
      bank: +st.bank.toFixed(1), leg: st.leg, onRunway, flaps: st.flaps };
    st.hdg = st.nose; st.slip = 0;
    st.vs = 0; st.pitch = Math.min(st.pitch, 0);
    event(st, 'touchdown', { onRunway });
    setLeg(st, 'ROLLOUT');
    if (!onRunway) { finish(st, 'offRunway'); return st; }
  }
  if (st.onGround && !st.td) {
    if (Math.abs(st.v) > c.runwayWidthFt / 2) { finish(st, 'offRunway'); return st; }
    if (st.u > c.runwayLengthFt) { finish(st, 'overrun'); return st; }
  }
  if (st.td && st.onGround && (st.ias < 25 || st.t - st.td.t > 20)) { finish(st, 'landed'); return st; }

  updateLeg(st, prev);

  if (Math.hypot(st.u - c.runwayLengthFt / 2, st.v) > 4.5 * NM_FT) { finish(st, 'leftPattern'); return st; }
  if (st.t > c.maxLapSec) { finish(st, 'timeout'); return st; }

  if (st.t >= st.nextSample) {
    st.nextSample += c.sampleEverySec;
    st.samples.push({ t: +st.t.toFixed(1), leg: st.leg, u: Math.round(st.u), v: Math.round(st.v), alt: Math.round(st.alt),
      ias: +st.ias.toFixed(1), vs: Math.round(st.vs), thr: +st.throttle.toFixed(2), flaps: st.flaps, crab: +st.crab.toFixed(1),
      bank: +st.bank.toFixed(1), abeam: !!st.flags.abeam });
  }
  return st;
}

/** Run `seconds` of sim time with a callback providing input each step (used by tests and the demo lap). */
export function run(st, seconds, inputFn = () => ({}), dt = 1 / 30) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n && !st.done && !st.radio.pending; i++) step(st, inputFn(st), dt);
  return st;
}
