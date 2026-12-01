/**
 * Ramp Rush — pure, deterministic FBO line-service model (no DOM, no clock, no Math.random).
 *
 * One shift = a fixed number of simulated seconds. Aircraft arrive in waves, wait on the taxiway entry, get
 * marshalled to a spot, chocked & coned, fueled with the RIGHT grade, given any requested GPU / tow, and released
 * before their departure slot closes. Every action returns { ok, code, msg } and never throws, so the UI, the
 * demo autoplay and the tests all drive the exact same rules.
 *
 * Safety model (line-service discipline):
 *   - Fueling with the wrong grade (Jet-A into a piston, 100LL into a turbine) is stopped before the nozzle goes
 *     in: MISFUEL PREVENTED → safety strike.
 *   - Marshalling into a spot whose neighbour leaves too little wingtip clearance → WINGTIP CLEARANCE → strike.
 *   - Releasing with the GPU still plugged in is a major incident (cable drive-off) and ends the shift at once.
 *   - Three strikes also end the shift.
 * A fuel ticket can carry the wrong grade; fueling to the aircraft's placard instead of the ticket is a "catch".
 */

export const SHIFT_SECONDS = Object.freeze({ standard: 180, short: 120 });
export const MAX_STRIKES = 3;
export const QUEUE_LIMIT = 4;
export const CLEARANCE_BUFFER_FT = 10;

export const GRADES = Object.freeze({ AVGAS: '100LL', JETA: 'JET-A' });

/** Aircraft classes. span = wingspan (ft); fuel = grade; services = extra requests; slot = departure timer (s). */
export const AIRCRAFT_TYPES = Object.freeze({
  single: Object.freeze({ key: 'single', label: 'Piston Single', short: 'SGL', span: 36, len: 27, fuel: '100LL', gpu: false, tow: false, slot: 50, quickSlot: 40, fuelSecs: 6, points: 100, engine: 'piston' }),
  twin: Object.freeze({ key: 'twin', label: 'Piston Twin', short: 'TWN', span: 38, len: 30, fuel: '100LL', gpu: false, tow: false, slot: 54, quickSlot: 44, fuelSecs: 8, points: 140, engine: 'piston' }),
  turboprop: Object.freeze({ key: 'turboprop', label: 'Turboprop', short: 'TBP', span: 54, len: 44, fuel: 'JET-A', gpu: false, tow: false, slot: 58, quickSlot: 46, fuelSecs: 9, points: 180, engine: 'turbine' }),
  lightjet: Object.freeze({ key: 'lightjet', label: 'Light Jet', short: 'LJT', span: 50, len: 48, fuel: 'JET-A', gpu: true, tow: false, slot: 62, quickSlot: 48, fuelSecs: 10, points: 240, engine: 'turbine' }),
  midjet: Object.freeze({ key: 'midjet', label: 'Midsize Jet', short: 'MJT', span: 63, len: 60, fuel: 'JET-A', gpu: true, tow: true, slot: 74, quickSlot: 58, fuelSecs: 12, points: 320, engine: 'turbine' }),
});
export const TYPE_KEYS = Object.freeze(Object.keys(AIRCRAFT_TYPES));

/** Ramp layout. GA spots are tight (max 45 ft span); jet spots are 72 ft apart on centre with a shared row. */
export const SPOTS = Object.freeze([
  ...[1, 2, 3, 4].map((n) => Object.freeze({ id: 'GA' + n, kind: 'ga', maxSpan: 45, row: 'ga', index: n - 1, pitchFt: 50 })),
  ...[1, 2, 3, 4].map((n) => Object.freeze({ id: 'J' + n, kind: 'jet', maxSpan: 70, row: 'jet', index: n - 1, pitchFt: 72 })),
]);
export const SPOT_IDS = Object.freeze(SPOTS.map((s) => s.id));
export const spotById = (id) => SPOTS.find((s) => s.id === id) || null;
export function neighbours(spotId) {
  const s = spotById(spotId); if (!s) return [];
  return SPOTS.filter((o) => o.row === s.row && Math.abs(o.index - s.index) === 1);
}

/** Durations (simulated seconds). */
export const TIMES = Object.freeze({ taxiIn: 3, chocks: 1.5, gpuConnect: 2, gpuDisconnect: 1, tow: 4, taxiOut: 3 });

/** Traffic waves, as fractions of the shift. weights = relative mix per type; quick = chance of a quick-turn. */
export const WAVES = Object.freeze([
  Object.freeze({ key: 'quiet', label: 'Quiet Morning', from: 0, to: 0.25, gap: [13, 17], quick: 0.1, badTicket: 0.0, weights: { single: 5, twin: 3, turboprop: 2, lightjet: 1, midjet: 0 } }),
  Object.freeze({ key: 'rush', label: 'Quick-Turn Rush', from: 0.25, to: 0.6, gap: [7, 9], quick: 0.45, badTicket: 0.12, weights: { single: 3, twin: 2, turboprop: 3, lightjet: 3, midjet: 2 } }),
  Object.freeze({ key: 'peak', label: 'Peak Push', from: 0.6, to: 1, gap: [5, 7], quick: 0.35, badTicket: 0.15, weights: { single: 2, twin: 2, turboprop: 3, lightjet: 3, midjet: 3 } }),
]);
export function waveAt(t, duration) {
  const f = duration > 0 ? Math.max(0, Math.min(0.9999, t / duration)) : 0;
  return WAVES.find((w) => f >= w.from && f < w.to) || WAVES[WAVES.length - 1];
}

/** Fictional, generic registrations only. */
export const CALLSIGNS = Object.freeze(['N412A', 'N880J', 'N27Q', 'N615RX', 'N903LT', 'N48K', 'N731PF', 'N150GA', 'N2214', 'N77FX', 'N560TB',
  'N318M', 'N94WD', 'N606LN', 'N12RR', 'N845CJ', 'N390V', 'N71BX', 'N528H', 'N466Z', 'N233JT', 'N802DR', 'N19YK', 'N655S']);

export const RANKS = Object.freeze([
  Object.freeze({ key: 'rookie', label: 'Ramp Rookie', min: -Infinity }),
  Object.freeze({ key: 'tech', label: 'Line Tech', min: 2000 }),
  Object.freeze({ key: 'lead', label: 'Lead Line', min: 4500 }),
  Object.freeze({ key: 'boss', label: 'Ramp Boss', min: 8000 }),
]);
export function rankFor(score, { strikes = 0, majorIncident = false } = {}) {
  let r = RANKS.filter((x) => score >= x.min).pop();
  // A shift that ended on a major incident, or on three strikes, cannot rank above Line Tech.
  if ((majorIncident || strikes >= MAX_STRIKES) && RANKS.indexOf(r) > 1) r = RANKS[1];
  return r;
}

export const POINTS = Object.freeze({ timeBonusPerSec: 2, quickTurnMult: 1.5, comboStep: 0.1, comboMax: 10, lateFraction: 0.25,
  misfuel: -150, clearance: -120, wrongSpot: -25, missedSlot: -60, catchBonus: 75, gpuIncident: -300 });

export function comboMultiplier(combo) { return 1 + POINTS.comboStep * Math.min(Math.max(0, combo), POINTS.comboMax); }

/** Mulberry32 PRNG over a 32-bit state stored in the game state (deterministic, serializable). */
export function nextRandom(state) {
  let a = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  a = Math.imul(a ^ (a >>> 15), a | 1);
  a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}
const between = (state, [lo, hi]) => lo + (hi - lo) * nextRandom(state);
function pickWeighted(state, weights) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = nextRandom(state) * total;
  for (const [k, w] of entries) { if ((r -= w) < 0) return k; }
  return entries[entries.length - 1][0];
}

export function createShift({ seed = 1, length = 'standard', duration = null } = {}) {
  const d = duration ?? SHIFT_SECONDS[length] ?? SHIFT_SECONDS.standard;
  return {
    seed: seed >>> 0, rng: (seed >>> 0) || 1, t: 0, duration: d, nextId: 1, nextSpawnAt: 2, callIdx: 0,
    aircraft: [],
    equipment: { '100LL': { busyWith: null, until: 0 }, 'JET-A': { busyWith: null, until: 0 }, gpu: { with: null }, tug: { busyWith: null, until: 0 } },
    score: 0, combo: 0, bestCombo: 0, strikes: 0, done: false, endReason: null, majorIncident: null,
    stats: { arrived: 0, onTime: 0, late: 0, missedSlots: 0, diverted: 0, misfuelStops: 0, clearanceStops: 0, wrongSpot: 0, catches: 0, served: 0, cleanTurns: 0 },
    events: [],
  };
}

function log(state, kind, msg, extra = {}) {
  const ev = { t: Math.round(state.t * 10) / 10, kind, msg, ...extra };
  state.events.push(ev); if (state.events.length > 60) state.events.shift();
  return ev;
}

/** Spawn one aircraft now (also used by tests with a forced type). */
export function spawnAircraft(state, { type = null, quick = null, badTicket = null } = {}) {
  const wave = waveAt(state.t, state.duration);
  const key = type && AIRCRAFT_TYPES[type] ? type : pickWeighted(state, wave.weights);
  const T = AIRCRAFT_TYPES[key];
  const isQuick = quick ?? (nextRandom(state) < wave.quick && T.engine === 'turbine');
  const wrongTicket = badTicket ?? (nextRandom(state) < wave.badTicket);
  const callsign = CALLSIGNS[state.callIdx++ % CALLSIGNS.length];
  const slot = isQuick ? T.quickSlot : T.slot;
  const ac = {
    id: state.nextId++, callsign, type: key, label: T.label, span: T.span, len: T.len, fuel: T.fuel,
    ticket: wrongTicket ? (T.fuel === GRADES.AVGAS ? GRADES.JETA : GRADES.AVGAS) : T.fuel,
    needsGpu: T.gpu, needsTow: T.tow, quick: !!isQuick,
    arrivedAt: state.t, slotAt: state.t + slot, slotSecs: slot,
    phase: 'queued', spot: null, busyUntil: 0, chocked: false, fueled: false, fueling: false,
    gpu: 'none', gpuDone: false, towed: false, late: false, clean: true, gone: false, outcome: null,
  };
  state.aircraft.push(ac); state.stats.arrived++;
  log(state, 'arrive', `${callsign} ${T.label} inbound${isQuick ? ' · QUICK TURN' : ''}`, { id: ac.id });
  return ac;
}

export const activeAircraft = (state) => state.aircraft.filter((a) => !a.gone);
export const queuedAircraft = (state) => state.aircraft.filter((a) => !a.gone && a.phase === 'queued');
export const aircraftById = (state, id) => state.aircraft.find((a) => a.id === id) || null;
export const occupant = (state, spotId) => state.aircraft.find((a) => !a.gone && a.spot === spotId) || null;

/** Wingtip clearance between two aircraft on adjacent spots of a given pitch. */
export function clearanceOk(spanA, spanB, pitchFt) { return spanA / 2 + spanB / 2 + CLEARANCE_BUFFER_FT <= pitchFt; }

/** Can aircraft `ac` be parked at spot `spotId` right now? → { ok, code, msg }. */
export function spotCheck(state, ac, spotId) {
  const s = spotById(spotId);
  if (!s) return { ok: false, code: 'NO_SPOT', msg: 'Unknown spot' };
  const occ = occupant(state, spotId);
  if (occ && occ !== ac) return { ok: false, code: 'OCCUPIED', msg: `${s.id} is occupied by ${occ.callsign}` };
  if (ac.span > s.maxSpan) return { ok: false, code: 'WONT_FIT', msg: `${ac.label} (${ac.span} ft span) won't fit ${s.id} (max ${s.maxSpan} ft)` };
  for (const n of neighbours(spotId)) {
    const o = occupant(state, n.id);
    if (o && o !== ac && !clearanceOk(ac.span, o.span, s.pitchFt)) {
      return { ok: false, code: 'CLEARANCE', msg: `Wingtip clearance: ${ac.span} ft next to ${o.callsign} (${o.span} ft) in ${n.id} leaves < ${CLEARANCE_BUFFER_FT} ft` };
    }
  }
  return { ok: true, code: 'OK', msg: `${s.id} clear` };
}
export function compatibleSpots(state, ac) { return SPOTS.filter((s) => spotCheck(state, ac, s.id).ok).map((s) => s.id); }

function strike(state, ac, code, msg, penalty) {
  state.strikes++; state.combo = 0; state.score += penalty; if (ac) ac.clean = false;
  const ev = log(state, 'strike', msg, { code, id: ac?.id });
  if (state.strikes >= MAX_STRIKES) endShift(state, 'strikes');
  return { ok: false, code, msg, strike: true, event: ev };
}
const res = (ok, code, msg, extra = {}) => ({ ok, code, msg, ...extra });
function guard(state, ac) {
  if (state.done) return res(false, 'SHIFT_OVER', 'Shift is over');
  if (!ac || ac.gone) return res(false, 'NO_AIRCRAFT', 'No such aircraft on the ramp');
  if (ac.busyUntil > state.t + 1e-9) return res(false, 'BUSY', `${ac.callsign} is busy`);
  return null;
}

/** Marshal a queued aircraft to a spot. */
export function marshal(state, id, spotId) {
  const ac = aircraftById(state, id); const g = guard(state, ac); if (g) return g;
  if (ac.phase !== 'queued') return res(false, 'NOT_QUEUED', `${ac.callsign} is already parked`);
  const chk = spotCheck(state, ac, spotId);
  if (chk.code === 'CLEARANCE') { state.stats.clearanceStops++; return strike(state, ac, 'CLEARANCE', 'WINGTIP CLEARANCE — STOP. ' + chk.msg, POINTS.clearance); }
  if (chk.code === 'WONT_FIT') { state.stats.wrongSpot++; state.score += POINTS.wrongSpot; ac.clean = false; log(state, 'warn', chk.msg, { id }); return res(false, chk.code, chk.msg); }
  if (!chk.ok) return res(false, chk.code, chk.msg);
  ac.phase = 'taxiIn'; ac.spot = spotId; ac.busyUntil = state.t + TIMES.taxiIn;
  log(state, 'marshal', `${ac.callsign} marshalled to ${spotId}`, { id });
  return res(true, 'OK', `Marshalling ${ac.callsign} to ${spotId}`);
}

export function chock(state, id) {
  const ac = aircraftById(state, id); const g = guard(state, ac); if (g) return g;
  if (ac.phase !== 'parked') return res(false, 'NOT_PARKED', `${ac.callsign} isn't parked yet`);
  if (ac.chocked) return res(false, 'DONE', 'Chocks & cones already set');
  ac.chocked = true; ac.busyUntil = state.t + TIMES.chocks;
  log(state, 'chock', `${ac.callsign} chocked & coned`, { id });
  return res(true, 'OK', 'Chocks in, cones out');
}

/** Fuel with a given truck/grade. Wrong grade → MISFUEL PREVENTED strike (the nozzle never goes in). */
export function fuel(state, id, grade) {
  const ac = aircraftById(state, id); const g = guard(state, ac); if (g) return g;
  if (grade !== GRADES.AVGAS && grade !== GRADES.JETA) return res(false, 'NO_TRUCK', 'Unknown truck');
  if (ac.phase !== 'parked') return res(false, 'NOT_PARKED', `${ac.callsign} isn't parked yet`);
  if (!ac.chocked) return res(false, 'NO_CHOCKS', 'Chocks & cones before fueling');
  if (ac.fueled) return res(false, 'DONE', 'Already fueled');
  if (ac.fueling) return res(false, 'FUELING', 'Already fueling');
  if (grade !== ac.fuel) {
    state.stats.misfuelStops++;
    return strike(state, ac, 'MISFUEL', `MISFUEL PREVENTED — SAFETY STOP. ${ac.label} ${ac.callsign} takes ${ac.fuel} only, not ${grade}.`, POINTS.misfuel);
  }
  const truck = state.equipment[grade];
  if (truck.busyWith != null) return res(false, 'TRUCK_BUSY', `${grade} truck is busy`);
  const secs = AIRCRAFT_TYPES[ac.type].fuelSecs;
  truck.busyWith = ac.id; truck.until = state.t + secs; ac.fueling = true;
  if (ac.ticket !== ac.fuel) { state.stats.catches++; state.score += POINTS.catchBonus; log(state, 'catch', `CAUGHT: ticket said ${ac.ticket}, placard says ${ac.fuel}. Fueled to the placard.`, { id }); }
  log(state, 'fuel', `${grade} truck fueling ${ac.callsign}`, { id });
  return res(true, 'OK', `Fueling ${ac.callsign} with ${grade}`, { caught: ac.ticket !== ac.fuel });
}

/** Toggle the GPU: connect (if requested and free) or disconnect. */
export function gpu(state, id) {
  const ac = aircraftById(state, id); const g = guard(state, ac); if (g) return g;
  if (ac.phase !== 'parked') return res(false, 'NOT_PARKED', `${ac.callsign} isn't parked yet`);
  if (ac.gpu === 'on') { ac.gpu = 'none'; state.equipment.gpu.with = null; ac.busyUntil = state.t + TIMES.gpuDisconnect; log(state, 'gpu', `GPU disconnected from ${ac.callsign}`, { id }); return res(true, 'OK', 'GPU disconnected & stowed'); }
  if (!ac.needsGpu) return res(false, 'NOT_REQUESTED', 'No GPU requested');
  if (ac.gpuDone) return res(false, 'DONE', 'GPU service already done');
  if (!ac.chocked) return res(false, 'NO_CHOCKS', 'Chocks & cones before the GPU');
  if (state.equipment.gpu.with != null) return res(false, 'GPU_BUSY', 'GPU cart is on another aircraft');
  ac.gpu = 'on'; ac.gpuDone = true; state.equipment.gpu.with = ac.id; ac.busyUntil = state.t + TIMES.gpuConnect;
  log(state, 'gpu', `GPU connected to ${ac.callsign}`, { id });
  return res(true, 'OK', 'GPU connected');
}

export function readiness(ac) {
  const missing = [];
  if (ac.phase !== 'parked') missing.push('parked');
  if (!ac.chocked) missing.push('chocks');
  if (!ac.fueled) missing.push('fuel');
  if (ac.needsGpu && !ac.gpuDone) missing.push('gpu');
  return missing;
}

/** Release for departure. Tow/pushback aircraft need the tug. GPU still plugged in → major incident. */
export function release(state, id) {
  const ac = aircraftById(state, id); const g = guard(state, ac); if (g) return g;
  if (ac.phase !== 'parked') return res(false, 'NOT_PARKED', `${ac.callsign} isn't parked yet`);
  const missing = readiness(ac);
  if (missing.length) return res(false, 'NOT_READY', `${ac.callsign} not ready: ${missing.join(', ')}`);
  if (ac.gpu === 'on') {
    state.score += POINTS.gpuIncident; state.combo = 0; ac.clean = false;
    state.majorIncident = 'GPU_DRIVE_OFF';
    log(state, 'major', `MAJOR INCIDENT — ${ac.callsign} released with the GPU still connected (cable drive-off).`, { id });
    endShift(state, 'major');
    return res(false, 'MAJOR', 'MAJOR INCIDENT — released with GPU connected. Shift over.', { strike: true });
  }
  if (ac.needsTow) {
    const tug = state.equipment.tug;
    if (tug.busyWith != null) return res(false, 'TUG_BUSY', 'Tug is busy');
    tug.busyWith = ac.id; tug.until = state.t + TIMES.tow; ac.phase = 'tow'; ac.busyUntil = state.t + TIMES.tow;
    log(state, 'tow', `Tug pushing back ${ac.callsign}`, { id });
    return res(true, 'OK', `Pushback for ${ac.callsign}`);
  }
  startDeparture(state, ac);
  return res(true, 'OK', `${ac.callsign} released`);
}

function startDeparture(state, ac) {
  ac.phase = 'taxiOut'; ac.busyUntil = state.t + TIMES.taxiOut; ac.chocked = false; ac.towed = ac.needsTow;
  const T = AIRCRAFT_TYPES[ac.type];
  if (!ac.late && state.t <= ac.slotAt) {
    const remain = Math.max(0, ac.slotAt - state.t);
    const base = T.points * (ac.quick ? POINTS.quickTurnMult : 1) + remain * POINTS.timeBonusPerSec;
    const pts = Math.round(base * comboMultiplier(state.combo));
    state.score += pts; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.stats.onTime++; if (ac.clean) state.stats.cleanTurns++;
    ac.outcome = 'onTime'; ac.points = pts;
    log(state, 'depart', `${ac.callsign} off the blocks ON TIME +${pts}${state.combo > 1 ? ` · COMBO ×${state.combo}` : ''}`, { id: ac.id, pts });
  } else {
    const pts = Math.round(T.points * POINTS.lateFraction);
    state.score += pts; state.stats.late++; ac.outcome = 'late'; ac.points = pts;
    log(state, 'depart', `${ac.callsign} departed LATE +${pts}`, { id: ac.id, pts });
  }
  state.stats.served++;
}

function endShift(state, reason) {
  if (state.done) return;
  state.done = true; state.endReason = reason;
  log(state, 'end', reason === 'time' ? 'Shift complete' : reason === 'strikes' ? 'Three safety strikes — shift stopped' : 'Major incident — shift stopped');
}

/** Advance the simulation by dt seconds (sub-stepped for determinism). */
export function step(state, dt) {
  if (state.done) return state;
  let left = Math.max(0, dt);
  while (left > 1e-9 && !state.done) {
    const h = Math.min(0.1, left); left -= h;
    state.t += h;
    // equipment completions
    for (const grade of [GRADES.AVGAS, GRADES.JETA]) {
      const tr = state.equipment[grade];
      if (tr.busyWith != null && state.t >= tr.until - 1e-9) {
        const ac = aircraftById(state, tr.busyWith); tr.busyWith = null;
        if (ac && !ac.gone) { ac.fueling = false; ac.fueled = true; log(state, 'fuel', `${ac.callsign} fueled (${grade})`, { id: ac.id }); }
      }
    }
    const tug = state.equipment.tug;
    for (const ac of state.aircraft) {
      if (ac.gone) continue;
      if (ac.phase === 'taxiIn' && state.t >= ac.busyUntil - 1e-9) { ac.phase = 'parked'; log(state, 'park', `${ac.callsign} on ${ac.spot}`, { id: ac.id }); }
      else if (ac.phase === 'tow' && state.t >= ac.busyUntil - 1e-9) { tug.busyWith = null; startDeparture(state, ac); }
      else if (ac.phase === 'taxiOut' && state.t >= ac.busyUntil - 1e-9) { ac.gone = true; ac.spot = null; }
      if (!ac.gone && !ac.late && ac.phase !== 'taxiOut' && state.t > ac.slotAt) {
        ac.late = true; ac.clean = false; state.stats.missedSlots++; state.combo = 0; state.score += POINTS.missedSlot;
        log(state, 'missed', `${ac.callsign} MISSED SLOT`, { id: ac.id });
      }
    }
    // diverts: a queued aircraft that has missed its slot by 15 s goes elsewhere
    for (const ac of state.aircraft) {
      if (!ac.gone && ac.phase === 'queued' && state.t > ac.slotAt + 15) { ac.gone = true; ac.outcome = 'diverted'; state.stats.diverted++; log(state, 'divert', `${ac.callsign} diverted to another FBO`, { id: ac.id }); }
    }
    // spawns
    if (state.t >= state.nextSpawnAt && state.t < state.duration - 8) {
      if (queuedAircraft(state).length < QUEUE_LIMIT) spawnAircraft(state);
      state.nextSpawnAt = state.t + between(state, waveAt(state.t, state.duration).gap);
    }
    if (state.t >= state.duration - 1e-6) { state.t = state.duration; endShift(state, 'time'); }
  }
  return state;
}

/** Debrief summary for the end-of-shift card (also safe mid-shift). */
export function summary(state) {
  const r = rankFor(state.score, { strikes: state.strikes, majorIncident: !!state.majorIncident });
  const onRamp = activeAircraft(state).filter((a) => a.phase !== 'taxiOut').length;
  return {
    score: state.score, rank: r.label, rankKey: r.key, endReason: state.endReason, seconds: Math.round(state.t),
    onTime: state.stats.onTime, late: state.stats.late, missedSlots: state.stats.missedSlots, diverted: state.stats.diverted,
    served: state.stats.served, cleanTurns: state.stats.cleanTurns, arrived: state.stats.arrived, leftOnRamp: onRamp,
    strikes: state.strikes, misfuelStops: state.stats.misfuelStops, clearanceStops: state.stats.clearanceStops,
    wrongSpot: state.stats.wrongSpot, catches: state.stats.catches, bestCombo: state.bestCombo, majorIncident: state.majorIncident,
    safetyClean: state.strikes === 0 && !state.majorIncident,
  };
}

/** Next sensible step for an aircraft (used by the UI hint line and the demo autoplay). */
export function nextStep(state, ac) {
  if (!ac || ac.gone) return null;
  if (ac.phase === 'queued') return 'marshal';
  if (ac.phase !== 'parked') return 'wait';
  if (!ac.chocked) return 'chock';
  if (!ac.fueled && !ac.fueling) return 'fuel';
  if (ac.needsGpu && !ac.gpuDone) return 'gpu';
  if (ac.fueling) return 'wait';
  if (ac.gpu === 'on') return 'gpuOff';
  return 'release';
}
