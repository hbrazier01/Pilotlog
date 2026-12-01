/**
 * countdown.mjs — Checkride Countdown (spike). Pure; no I/O.
 *
 * Wraps evaluate61109a() (14 CFR §61.109(a), PPL ASEL) with:
 *   - simulator handling per §61.109(k)(1)
 *   - stricter reading of (a)(3): instrument time counts only as *flight training* (dual)
 *   - "needs details" vs "not met" when a detail field was never logged
 *   - manual CFI confirmations for things the logbook fields cannot express
 *   - club stage checks (3 before the checkride, ticked by hand) as manual milestones
 *   - deadlines (written-test expiry, target finish) and a weekly pace target
 *
 * Reg text verified against eCFR, 14 CFR 61.109 (current; Amdt. 61-157, 89 FR 92485, Nov. 21, 2024):
 *   https://www.ecfr.gov/current/title-14/section-61.109
 * (k)(1): "a maximum of 2.5 hours of training in a full flight simulator or flight training device
 *   representing the category, class, and type, if applicable, of aircraft appropriate to the rating
 *   sought, may be credited toward the flight training time required by this section, if received
 *   from an authorized instructor." (k)(2): 5 hours in a Part 142 course.
 */
import { evaluate61109a, PPL_ASEL_MINIMUMS } from './requirements.mjs';

const DAY = 86400000;
const n = (v) => Number(v) || 0;
const r1 = (v) => Math.round(v * 10) / 10;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

export const SIM_ID_RE = /^(SIM|FTD|FFS|AATD|BATD|REDBIRD|FRASCA)\b/i;

export const COUNTDOWN_DEFAULTS = Object.freeze({
  targetFinish: '2027-02-28',
  // Exact expiry day unknown; only "March 2027" is known. End of month is used until set.
  writtenExpires: '2027-03-31',
  writtenExpiresExact: false,
  simCreditCap: 2.5,           // §61.109(k)(1); 5.0 only under a Part 142 course (k)(2)
  paceWindowDays: 28,          // recent pace measured over the last 4 weeks
  lessonHours: 1.5,            // typical block for "lessons per week" phrasing
  club: '',                    // optional club label; stage checks are generic (many clubs require 3 before the checkride)
  stageChecks: [
    { key: 'stage1', label: 'Stage 1 check', done: false, date: null },
    { key: 'stage2', label: 'Stage 2 check', done: false, date: null },
    { key: 'stage3', label: 'Stage 3 check', done: false, date: null },
  ],
  manual: {},                  // { pattern: true, singleEngine: true, simDevice: true }
});

/** Manual check-offs: requirements the entries.mjs fields cannot prove. */
export const MANUAL_ITEMS = Object.freeze([
  { key: 'singleEngine', label: 'All logged flights were in a single-engine airplane', regulation: '14 CFR §61.109(a)(1)–(5)',
    why: 'Logbook entries carry only an aircraft ID, not category/class.' },
  { key: 'pattern', label: 'Each night & towered full-stop landing involved a flight in the traffic pattern', regulation: '14 CFR §61.109(a)(2)(ii), (a)(5)(iii)',
    why: 'Landing counts are logged; whether each was a pattern circuit is not.' },
  { key: 'simDevice', label: 'Sim time was in a qualifying FFS/FTD (or AATD per its LOA) with an authorized instructor', regulation: '14 CFR §61.109(k)(1)',
    why: 'Entries do not record device qualification level.' },
]);

/** Simulator entries: explicit `device` field if present, else aircraftId convention (SIM/FTD/AATD/…). */
export function isSimEntry(e = {}) {
  if (e.device) return String(e.device).toLowerCase() !== 'aircraft';
  return SIM_ID_RE.test(String(e.aircraftId || ''));
}

export function splitEntries(entries = []) {
  const aircraft = [], sim = [];
  for (const e of entries) (isSimEntry(e) ? sim : aircraft).push(e);
  return { aircraft, sim };
}

/** Item-level evaluation with sim credit and detail-awareness. */
export function computeMinimums(entries = [], { asOf, testDate, simCreditCap = COUNTDOWN_DEFAULTS.simCreditCap } = {}) {
  const asOfDate = new Date(asOf || Date.now());
  const flown = entries.filter((e) => !e.date || new Date(e.date) <= asOfDate);
  const { aircraft, sim } = splitEntries(flown);
  const base = evaluate61109a(aircraft, { asOf: asOfDate, testDate });
  const q = base.requirements;
  const m = PPL_ASEL_MINIMUMS;

  // §61.109(k)(1): only instructor-given device time, capped.
  const simDual = sim.reduce((s, e) => s + (n(e.dual) || 0), 0);
  const simLogged = sim.reduce((s, e) => s + (n(e.totalTime) || n(e.dual)), 0);
  const simCredit = r1(Math.min(simCreditCap, simDual));

  // (a)(3) says "flight training … in a single-engine airplane": count hood/actual only on dual aircraft flights.
  let instrument = 0;
  for (const e of aircraft) {
    const d = n(e.dual ?? e.dualReceived);
    if (d > 0) instrument += Math.min(n(e.simulatedInstrument) + n(e.actualInstrument), d);
  }

  const hours = (key, label, reg, required, actual, extra = {}) => {
    const a = r1(actual);
    const met = a >= required;
    return { key, label, regulation: reg, kind: 'hours', unit: 'hrs', required, actual: a, met,
      deficit: met ? 0 : r1(required - a), pct: Math.min(100, Math.round((a / required) * 100)),
      status: met ? 'met' : 'open', source: 'logbook', ...extra };
  };
  const count = (key, label, reg, required, actual, hasData, extra = {}) => {
    const met = actual >= required;
    return { key, label, regulation: reg, kind: 'count', unit: '', required, actual, met,
      deficit: met ? 0 : required - actual, pct: Math.min(100, Math.round((actual / required) * 100)),
      status: met ? 'met' : hasData ? 'open' : 'needs-details', source: 'logbook', ...extra };
  };
  const event = (key, label, reg, src, hasData, note) => ({
    key, label, regulation: reg, kind: 'event', unit: '', required: 1, actual: src.met ? 1 : 0, met: src.met,
    deficit: src.met ? 0 : 1, pct: src.met ? 100 : 0,
    status: src.met ? 'met' : hasData ? 'open' : 'needs-details', source: 'logbook', note: src.met ? src.note : note });

  const soloEntries = aircraft.filter((e) => n(e.solo) > 0);
  const soloXcEntries = soloEntries.filter((e) => n(e.xc) > 0);
  const nightDualEntries = aircraft.filter((e) => n(e.night) > 0 && n(e.dual) > 0);
  const has = (list, f) => list.some((e) => e[f] !== undefined && e[f] !== null && e[f] !== '');

  const items = [
    hours('totalTime', 'Total time', '14 CFR §61.109(a)', m.totalTime, q.totalTime.actual + simCredit,
      { simCredit, note: simCredit ? `Includes ${simCredit} hr sim credit (§61.109(k)(1))` : undefined }),
    hours('dualReceived', 'Dual received', '14 CFR §61.109(a)', m.dualReceived, q.dualReceived.actual + simCredit,
      { simCredit, note: simCredit ? `Includes ${simCredit} hr sim credit (§61.109(k)(1))` : undefined }),
    hours('soloTime', 'Solo', '14 CFR §61.109(a)(5)', m.soloTime, q.soloTime.actual),
    hours('dualXC', 'Dual cross-country', '14 CFR §61.109(a)(1)', m.dualXC, q.dualXC.actual),
    hours('nightTraining', 'Night training', '14 CFR §61.109(a)(2)', m.nightTraining, q.nightTraining.actual),
    event('nightXC', 'Night XC over 100 NM', '14 CFR §61.109(a)(2)(i)', q.nightXC,
      !nightDualEntries.some((e) => n(e.xc) > 0) || has(nightDualEntries.filter((e) => n(e.xc) > 0), 'xcDistanceNm'), 'Fly a dual night XC and log its total distance (NM)'),
    count('nightTakeoffs', 'Night takeoffs', '14 CFR §61.109(a)(2)(ii)', m.nightTakeoffs, q.nightTakeoffs.actual,
      nightDualEntries.length === 0 || has(nightDualEntries, 'nightTakeoffs') || has(nightDualEntries, 'nightLandings')),
    count('nightFullStops', 'Night full-stop landings', '14 CFR §61.109(a)(2)(ii)', m.nightFullStops, q.nightFullStops.actual,
      nightDualEntries.length === 0 || has(nightDualEntries, 'nightFullStops') || has(nightDualEntries, 'nightLandings')),
    hours('instrument', 'Instrument training', '14 CFR §61.109(a)(3)', m.instrument, instrument,
      { note: 'Hood/actual on dual aircraft flights only; sim time not counted here' }),
    hours('checkridePrep', 'Checkride prep', '14 CFR §61.109(a)(4)', m.checkridePrep, q.checkridePrep.actual,
      { note: `Window opens ${iso(prepWindowOpen(testDate || asOfDate))} for a ${monthName(testDate || asOfDate)} checkride; moves with the test month` }),
    hours('soloXC', 'Solo cross-country', '14 CFR §61.109(a)(5)(i)', m.soloXC, q.soloXC.actual),
    event('longSoloXC', 'Long solo XC (150 NM, 3 stops, leg >50 NM)', '14 CFR §61.109(a)(5)(ii)', q.longSoloXC,
      soloXcEntries.length === 0 || has(soloXcEntries, 'xcDistanceNm'), 'Log distance, full-stop points and longest leg on the flight'),
    count('soloTowerOps', 'Solo towered full stops', '14 CFR §61.109(a)(5)(iii)', m.soloTowerOps, q.soloTowerOps.actual,
      soloEntries.length === 0 || has(soloEntries, 'towerFullStops')),
  ];
  // "needs-details" only applies when there are candidate flights but the detail field was never logged.
  for (const it of items) if (it.status === 'needs-details' && it.met) it.status = 'met';

  return {
    items,
    byKey: Object.fromEntries(items.map((i) => [i.key, i])),
    metCount: items.filter((i) => i.met).length,
    totalCount: items.length,
    sim: { logged: r1(simLogged), dual: r1(simDual), credited: simCredit, cap: simCreditCap,
      uncredited: r1(Math.max(0, simLogged - simCredit)), entries: sim.length },
    aircraftHours: r1(aircraft.reduce((s, e) => s + n(e.totalTime), 0)),
    loggedHours: r1(flown.reduce((s, e) => s + n(e.totalTime), 0)),
  };
}

function prepWindowOpen(test) {
  const d = new Date(test);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 2, 1));
}
function monthName(d) {
  return new Date(d).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Remaining hours by bucket. Dual-specific items (XC, night, instrument, prep) are part of the
 * 20 dual hours, so dual remaining = max(general dual gap, sum of specific gaps). The sum is
 * conservative: one night XC flight counts toward both night and XC.
 */
export function remainingHours(byKey) {
  const d = (k) => byKey[k]?.deficit || 0;
  const specificDual = r1(d('dualXC') + d('nightTraining') + d('instrument') + d('checkridePrep'));
  const dual = r1(Math.max(d('dualReceived'), specificDual));
  const solo = r1(Math.max(d('soloTime'), d('soloXC')));
  const total = r1(Math.max(d('totalTime'), dual + solo));
  return { dual, solo, total, specificDual };
}

/** Weekly target and plain-language status. */
export function computePacing({ remaining, entries = [], asOf, targetFinish, paceWindowDays = 28, lessonHours = 1.5 }) {
  const now = new Date(asOf || Date.now());
  const target = new Date(targetFinish);
  const daysLeft = Math.max(0, Math.ceil((target - now) / DAY));
  const weeksLeft = r1(daysLeft / 7);
  const windowStart = new Date(now.getTime() - paceWindowDays * DAY);
  const recentHours = r1(entries
    .filter((e) => !isSimEntry(e) && e.date && new Date(e.date) > windowStart && new Date(e.date) <= now)
    .reduce((s, e) => s + n(e.totalTime), 0));
  const recentPerWeek = r1(recentHours / (paceWindowDays / 7));
  const lastFlight = entries.filter((e) => !isSimEntry(e) && e.date && new Date(e.date) <= now)
    .map((e) => e.date).sort().pop() || null;
  const daysSinceLast = lastFlight ? Math.floor((now - new Date(lastFlight)) / DAY) : null;

  if (remaining.total <= 0) {
    return { daysLeft, weeksLeft, recentHours, recentPerWeek, lastFlight, daysSinceLast,
      perWeek: 0, dualPerWeek: 0, soloPerWeek: 0, lessonsPerWeek: 0, shortBy: 0, status: 'done',
      headline: 'MINIMUMS MET', message: 'All FAA hour minimums are logged. Remaining work is stage checks and checkride readiness.' };
  }
  if (weeksLeft <= 0) {
    return { daysLeft, weeksLeft, recentHours, recentPerWeek, lastFlight, daysSinceLast,
      perWeek: remaining.total, dualPerWeek: remaining.dual, soloPerWeek: remaining.solo, lessonsPerWeek: null, shortBy: remaining.total,
      status: 'overdue', headline: 'TARGET PASSED', message: `Target date has passed with ${remaining.total} hrs of minimums still open. Set a new target.` };
  }
  const ceil1 = (v) => Math.ceil(v * 10 - 1e-9) / 10;
  const perWeek = ceil1(remaining.total / weeksLeft);
  const dualPerWeek = ceil1(remaining.dual / weeksLeft);
  const soloPerWeek = ceil1(remaining.solo / weeksLeft);
  const lessonsPerWeek = r1(perWeek / lessonHours);
  const shortBy = r1(Math.max(0, perWeek - recentPerWeek));
  const onPace = recentPerWeek >= perWeek;
  const hoursBehind = r1(Math.max(0, remaining.total - recentPerWeek * weeksLeft));
  return {
    daysLeft, weeksLeft, recentHours, recentPerWeek, lastFlight, daysSinceLast,
    perWeek, dualPerWeek, soloPerWeek, lessonsPerWeek, shortBy, hoursBehind,
    status: onPace ? 'on-pace' : 'behind',
    headline: onPace ? 'ON PACE' : `BEHIND BY ${shortBy} HR/WK`,
    message: onPace
      ? `You're averaging ${recentPerWeek} hr/wk over the last ${paceWindowDays / 7} weeks; ${perWeek} hr/wk finishes the minimums by the target.`
      : `You need about ${perWeek} hr/wk (≈${lessonsPerWeek} lessons of ${lessonHours} hr) to finish by the target. You've averaged ${recentPerWeek} hr/wk over the last ${paceWindowDays / 7} weeks, so you're ${shortBy} hr/wk short. At that pace you'd still be ${hoursBehind} hrs short on the target date.`,
  };
}

export function computeDeadlines({ asOf, targetFinish, writtenExpires, writtenExpiresExact }) {
  const now = new Date(asOf || Date.now());
  const days = (d) => Math.ceil((new Date(d) - now) / DAY);
  const bufferDays = Math.floor((new Date(writtenExpires) - new Date(targetFinish)) / DAY);
  return {
    targetFinish: { date: iso(targetFinish), days: days(targetFinish) },
    writtenExpires: { date: iso(writtenExpires), days: days(writtenExpires), exact: !!writtenExpiresExact,
      label: writtenExpiresExact ? iso(writtenExpires) : `${monthName(writtenExpires)} (exact day not set — using ${iso(writtenExpires)})` },
    bufferDays,
    warning: bufferDays < 0 ? 'Target finish is after the written test expires.' : bufferDays < 14 ? 'Less than 2 weeks of buffer before the written test expires.' : null,
  };
}

export function computeCountdown(entries = [], config = {}, { asOf } = {}) {
  const c = { ...COUNTDOWN_DEFAULTS, ...config, manual: { ...COUNTDOWN_DEFAULTS.manual, ...(config.manual || {}) } };
  const stageChecks = (config.stageChecks || COUNTDOWN_DEFAULTS.stageChecks).map((s) => ({ ...s }));
  const asOfDate = new Date(asOf || Date.now());
  const minimums = computeMinimums(entries, { asOf: asOfDate, testDate: c.targetFinish, simCreditCap: c.simCreditCap });
  const remaining = remainingHours(minimums.byKey);
  const pacing = computePacing({ remaining, entries, asOf: asOfDate, targetFinish: c.targetFinish,
    paceWindowDays: c.paceWindowDays, lessonHours: c.lessonHours });
  const deadlines = computeDeadlines({ asOf: asOfDate, targetFinish: c.targetFinish, writtenExpires: c.writtenExpires, writtenExpiresExact: c.writtenExpiresExact });
  const manual = MANUAL_ITEMS.map((m) => ({ ...m, done: !!c.manual[m.key] }));
  return {
    asOf: iso(asOfDate), club: c.club, minimums, remaining, pacing, deadlines, manual,
    stageChecks: { items: stageChecks, done: stageChecks.filter((s) => s.done).length, total: stageChecks.length },
    source: 'https://www.ecfr.gov/current/title-14/section-61.109',
  };
}

/**
 * Synthetic standalone fixture (~34 hrs incl. 2.0 sim) for unit tests and screenshot scripts. No real data.
 * NOT used by any route: the signed-out SAMPLE view uses demoCountdownInput() (demoCountdown.mjs), i.e. the shared demoData() logbook.
 */
export function countdownDemo() {
  const E = (date, h, o = {}) => ({ id: 'cd-' + date, date, from: 'KAPA', to: o.to || 'KAPA', aircraftId: o.ac || 'N123AF', totalTime: h,
    dual: o.solo ? 0 : h, solo: o.solo ? h : 0, ...o.f });
  const entries = [
    E('2026-05-02', 1.0, { ac: 'SIM-AATD', f: { simulatedInstrument: 0.5 } }),
    E('2026-05-09', 1.0, { ac: 'SIM-AATD', f: { simulatedInstrument: 0.6 } }),
    E('2026-05-16', 1.3), E('2026-05-30', 1.2), E('2026-06-06', 1.5, { f: { simulatedInstrument: 0.4 } }),
    E('2026-06-13', 1.3), E('2026-06-27', 1.6), E('2026-07-04', 1.2, { f: { simulatedInstrument: 0.5 } }),
    E('2026-07-11', 1.4), E('2026-07-25', 1.3), E('2026-08-01', 1.5, { f: { simulatedInstrument: 0.6 } }),
    E('2026-08-08', 2.0),
    E('2026-08-15', 1.0, { solo: true, f: { towerFullStops: 3, dayLandings: 3 } }),
    E('2026-08-22', 1.2, { solo: true, f: { towerFullStops: 4, dayLandings: 4 } }),
    E('2026-08-29', 1.4), E('2026-09-05', 1.1, { solo: true, f: { towerFullStops: 3 } }),
    E('2026-09-12', 2.4, { to: 'KCOS', f: { xc: 2.4, xcDistanceNm: 104, fullStopPoints: 2, longestLegNm: 52 } }),
    E('2026-09-19', 1.5), E('2026-09-26', 1.2, { solo: true, f: { towerFullStops: 2 } }),
    E('2026-10-03', 1.6, { f: { simulatedInstrument: 0.5 } }), E('2026-10-17', 1.4), E('2026-10-24', 1.5),
    E('2026-10-31', 1.3),
    E('2026-11-13', 2.1),
  ];
  return {
    entries,
    config: { ...COUNTDOWN_DEFAULTS, manual: { singleEngine: true } },
  };
}

// ── Per-student persistence shape (stored by accounts v2 in student_countdown.doc) ──
// { version: 1, targetFinish?, writtenExpires?, writtenExpiresExact?, stageChecks: { stage1: { done, date } }, manual: { key: bool } }
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const STAGE_KEYS = Object.freeze(COUNTDOWN_DEFAULTS.stageChecks.map((s) => s.key));
export const MANUAL_KEYS = Object.freeze(MANUAL_ITEMS.map((m) => m.key));

export const EMPTY_COUNTDOWN_DOC = () => ({ version: 1, stageChecks: {}, manual: {} });

function validDate(v, field) {
  const s = String(v ?? '');
  if (!DATE_RE.test(s)) throw new Error(`${field} must be YYYY-MM-DD`);
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error(`${field} is not a real date`);
  const y = d.getUTCFullYear();
  if (y < 2020 || y > 2040) throw new Error(`${field} out of range`);
  return s;
}
const bool = (v, field) => {
  if (v === true || v === false) return v;
  throw new Error(`${field} must be true or false`);
};

/** Normalise a stored doc (drops unknown keys / bad values so a hand-edited row can't break the page). */
export function normalizeCountdownDoc(doc) {
  const out = EMPTY_COUNTDOWN_DOC();
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return out;
  try { if (doc.targetFinish) out.targetFinish = validDate(doc.targetFinish, 'targetFinish'); } catch { /* drop */ }
  try { if (doc.writtenExpires) out.writtenExpires = validDate(doc.writtenExpires, 'writtenExpires'); } catch { /* drop */ }
  if (doc.writtenExpiresExact === true) out.writtenExpiresExact = true;
  for (const k of STAGE_KEYS) {
    const s = doc.stageChecks?.[k];
    if (s && s.done === true) {
      out.stageChecks[k] = { done: true, date: null };
      try { if (s.date) out.stageChecks[k].date = validDate(s.date, 'date'); } catch { /* drop */ }
    }
  }
  for (const k of MANUAL_KEYS) if (doc.manual?.[k] === true) out.manual[k] = true;
  return out;
}

/**
 * Apply a client patch to the current doc. Throws on anything invalid (route answers 400).
 * Accepted: { targetFinish, writtenExpires, writtenExpiresExact, stageChecks: { key: { done, date } }, manual: { key: bool } }
 * targetFinish / writtenExpires may be null to reset to the default.
 */
export function applyCountdownPatch(current, patch = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('body must be an object');
  const allowed = new Set(['targetFinish', 'writtenExpires', 'writtenExpiresExact', 'stageChecks', 'manual']);
  for (const k of Object.keys(patch)) if (!allowed.has(k)) throw new Error(`unknown field ${k}`);
  const next = normalizeCountdownDoc(current);
  for (const f of ['targetFinish', 'writtenExpires']) {
    if (patch[f] === undefined) continue;
    if (patch[f] === null || patch[f] === '') delete next[f];
    else next[f] = validDate(patch[f], f);
  }
  if (patch.writtenExpiresExact !== undefined) {
    if (bool(patch.writtenExpiresExact, 'writtenExpiresExact')) next.writtenExpiresExact = true; else delete next.writtenExpiresExact;
  }
  if (patch.stageChecks !== undefined) {
    if (!patch.stageChecks || typeof patch.stageChecks !== 'object' || Array.isArray(patch.stageChecks)) throw new Error('stageChecks must be an object');
    for (const [k, v] of Object.entries(patch.stageChecks)) {
      if (!STAGE_KEYS.includes(k)) throw new Error(`unknown stage check ${k}`);
      if (!v || typeof v !== 'object') throw new Error(`stageChecks.${k} must be an object`);
      if (bool(v.done, `stageChecks.${k}.done`)) next.stageChecks[k] = { done: true, date: v.date ? validDate(v.date, `stageChecks.${k}.date`) : null };
      else delete next.stageChecks[k];
    }
  }
  if (patch.manual !== undefined) {
    if (!patch.manual || typeof patch.manual !== 'object' || Array.isArray(patch.manual)) throw new Error('manual must be an object');
    for (const [k, v] of Object.entries(patch.manual)) {
      if (!MANUAL_KEYS.includes(k)) throw new Error(`unknown check-off ${k}`);
      if (bool(v, `manual.${k}`)) next.manual[k] = true; else delete next.manual[k];
    }
  }
  return next;
}

/** Stored doc → computeCountdown() config. */
export function configFromDoc(doc) {
  const d = normalizeCountdownDoc(doc);
  return {
    ...(d.targetFinish ? { targetFinish: d.targetFinish } : {}),
    ...(d.writtenExpires ? { writtenExpires: d.writtenExpires, writtenExpiresExact: !!d.writtenExpiresExact } : {}),
    stageChecks: COUNTDOWN_DEFAULTS.stageChecks.map((s) => ({ ...s, ...(d.stageChecks[s.key] || {}) })),
    manual: { ...d.manual },
  };
}
