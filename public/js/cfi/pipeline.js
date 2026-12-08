// CFI-side student pipeline (preview). Pure ES module shared by the /cfi/me page, the browser and the tests.
//
// Pipeline = the requests a student created in this browser tab (session storage) + fictional SAMPLE students (demo mode).
// Status (pending / accepted / declined) is local to the tab. Nothing is sent anywhere.
// Projected hours are an ESTIMATE from each student's shared availability windows and goal (see estimateFor()).

import { GOALS, goalLabel, windowLabel, isWindowKey, scoreCfi, typeLabel } from './match.js';
import { SHARE_FIELDS, PROOF_STUB_LABEL, pickShared } from './share.js';

export const STATUSES = Object.freeze(['pending', 'accepted', 'declined']);
export const STATUS_LABEL = Object.freeze({ pending: 'Pending', accepted: 'Accepted', declined: 'Declined' });

// ── estimate assumptions ──
export const WEEKS_PER_MONTH = 4.3; // 52 / 12 ≈ 4.33, rounded to 4.3
export const MAX_LESSONS_PER_WEEK = 3;
/** Hours per lesson (flight + brief/debrief logged as instruction time), by goal. */
export const LESSON_HOURS = Object.freeze({ ppl: 2, instrument: 2, 'checkride-prep': 2, multi: 2, 'flight-review': 1.5 });
export const FLIGHT_REVIEW_PER_MONTH = 1 / 12; // a flight review is roughly once every 24 calendar months; counted as one 1.5 h lesson a year
export const ESTIMATE_ASSUMPTION = 'Estimate, not a booking. Lessons per week = the number of availability windows the student shares with you, '
  + 'capped at ' + MAX_LESSONS_PER_WEEK + '. Each lesson counts as ' + LESSON_HOURS.ppl + ' h (private pilot, instrument, checkride prep, multi-engine) '
  + 'or ' + LESSON_HOURS['flight-review'] + ' h for a flight review. Monthly hours = lessons per week × hours per lesson × '
  + WEEKS_PER_MONTH + ' weeks per month. A flight-review student counts as one lesson a year (÷ 12 per month).';

const GOAL_IDS = new Set(GOALS.map((g) => g.id));
const GOAL_BY_LABEL = new Map(GOALS.map((g) => [g.label.toLowerCase(), g.id]));
const r1 = (v) => Math.round(v * 10) / 10;

/** Goal id from an id or a label (request cards store the label). '' when unknown. */
export function goalIdOf(v) {
  const s = String(v || '').trim();
  if (GOAL_IDS.has(s)) return s;
  return GOAL_BY_LABEL.get(s.toLowerCase()) || '';
}
export const statusOf = (id, statuses = {}) => (STATUSES.includes(statuses && statuses[id]) ? statuses[id] : 'pending');

/** Local status change. Unknown ids/statuses are ignored; returns a new map. */
export function setStatus(statuses = {}, id, status, knownIds = null) {
  const next = { ...(statuses && typeof statuses === 'object' ? statuses : {}) };
  if (!STATUSES.includes(status) || typeof id !== 'string' || !id) return next;
  if (knownIds && !knownIds.includes(id)) return next;
  next[id] = status;
  return next;
}

// ── sample students (fictional) ──
const SAMPLE_STUDENTS = [
  {
    id: 'sample-student-1', name: 'Demo Student 1', goal: 'ppl', airport: 'KAPA', aircraft: 'C172',
    windows: ['tue-eve', 'sat-am', 'sun-am'], asOf: '2026-12-01', shared: ['total', 'dual', 'solo', 'currency90', 'milestones'],
    note: 'Weeknight evenings and weekends. Hoping to solo in the spring (sample).',
    fields: {
      total: { label: 'Total time', value: 8.2, unit: 'h' }, dual: { label: 'Dual received', value: 8.2, unit: 'h' }, solo: { label: 'Solo', value: 0, unit: 'h' },
      currency90: { label: 'Takeoffs & landings, last 90 days', day: 21, night: 0, flights: 7, text: '21 day / 0 night landings in 7 flights' },
      milestones: { label: 'Next milestones', items: [{ key: 'soloTime', text: 'Solo flight time: 10.0 h to go' }, { key: 'totalTime', text: 'Total flight time: 31.8 h to go' }] },
    },
  },
  {
    id: 'sample-student-2', name: 'Demo Student 2', goal: 'instrument', airport: 'KAPA', aircraft: 'PA-28',
    windows: ['thu-eve', 'sat-pm'], asOf: '2026-12-01', shared: ['total', 'xc', 'currency90'],
    note: 'Private pilot since last year, starting instrument (sample).',
    fields: {
      total: { label: 'Total time', value: 86.3, unit: 'h' }, xc: { label: 'Cross-country', value: 24.1, unit: 'h' },
      currency90: { label: 'Takeoffs & landings, last 90 days', day: 6, night: 2, flights: 5, text: '6 day / 2 night landings in 5 flights' },
    },
  },
  {
    id: 'sample-student-3', name: 'Demo Student 3', goal: 'checkride-prep', airport: 'KCFO', aircraft: 'C172',
    windows: ['sat-am', 'sat-pm', 'sun-am'], asOf: '2026-12-01', shared: ['total', 'solo', 'milestones'],
    note: 'Checkride in about six weeks; want mock checkrides (sample).',
    fields: {
      total: { label: 'Total time', value: 47.5, unit: 'h' }, solo: { label: 'Solo', value: 12.6, unit: 'h' },
      milestones: { label: 'Next milestones', items: [{ key: 'longSoloXC', text: 'Solo XC ≥150 NM, full stops at 3 points, one leg >50 NM: not logged yet' }] },
    },
  },
  {
    id: 'sample-student-4', name: 'Demo Student 4', goal: 'flight-review', airport: 'KBJC', aircraft: 'DA40',
    windows: ['mon-am', 'wed-am'], asOf: '2026-12-01', shared: ['total', 'lastFlight'],
    note: 'Rusty after a two-year break (sample).',
    fields: {
      total: { label: 'Total time', value: 212.0, unit: 'h' }, lastFlight: { label: 'Last flight date', value: '2024-09-14' },
    },
  },
  {
    id: 'sample-student-5', name: 'Demo Student 5', goal: 'multi', airport: 'KBJC', aircraft: 'PA-44',
    windows: ['fri-eve', 'sun-pm'], asOf: '2026-12-01', shared: ['total', 'dual'],
    note: 'Adding multi-engine (sample).',
    fields: {
      total: { label: 'Total time', value: 154.8, unit: 'h' }, dual: { label: 'Dual received', value: 60.2, unit: 'h' },
    },
  },
];

/**
 * Fictional sample students. Each record holds ONLY the fields that student chose to share (listed in shared), so the
 * unshared values are not even in the module the browser downloads; pickShared() filters again as a second guard.
 */
export function sampleStudents() {
  return SAMPLE_STUDENTS.map((s) => ({
    id: s.id, name: s.name, sample: true, source: 'sample', goalId: s.goal, airport: s.airport, aircraft: s.aircraft,
    studentWindows: [...s.windows], note: s.note,
    record: pickShared({ sample: true, asOf: s.asOf, fields: s.fields }, s.shared),
  }));
}

/** A request card from this tab's session storage → pipeline item. Returns null for junk. */
export function fromRequestCard(req) {
  if (!req || typeof req !== 'object' || typeof req.id !== 'string' || !req.id) return null;
  const q = req.query && typeof req.query === 'object' ? req.query : {};
  // Newer cards carry the student's own windows; older cards only the overlap with the instructor (already shared).
  const studentWindows = Array.isArray(q.windows) ? q.windows.filter(isWindowKey)
    : (Array.isArray(req.windows) ? req.windows.filter(isWindowKey) : []);
  const record = req.record && typeof req.record === 'object' ? req.record : { shared: [], fields: {} };
  // Defensive: only fields the card lists as shared are kept, even if storage was hand-edited.
  const shared = Array.isArray(record.shared) ? record.shared.filter((f) => SHARE_FIELDS.some((x) => x.id === f)) : [];
  const fields = {};
  for (const f of shared) if (record.fields && record.fields[f] !== undefined) fields[f] = JSON.parse(JSON.stringify(record.fields[f]));
  return {
    id: req.id, name: String(req.from || 'PilotLog student'), sample: !!record.sample, source: 'request', cfiId: String(req.cfiId || ''),
    goalId: goalIdOf(q.goal || req.goal), airport: String(q.airport ?? req.airport ?? ''), aircraft: String(q.aircraft ?? req.aircraft ?? ''),
    studentWindows, createdAt: String(req.createdAt || ''), note: String(req.note || '').slice(0, 280),
    record: { sample: !!record.sample, asOf: String(record.asOf || ''), shared: Object.keys(fields), fields },
  };
}

/** Match of a pipeline student to the instructor, from the CFI's point of view (same transparent scoring). */
export function studentMatch(cfi, item) {
  const m = scoreCfi(cfi, { airport: item.airport, aircraft: item.aircraft, goal: item.goalId, windows: item.studentWindows });
  return { ...m, reasons: m.reasons.map((r) => ({ ...r, text: cfiReason(r, item) })) };
}
function cfiReason(r, item) {
  // Re-word the student-facing reasons so they read from the instructor's side.
  if (r.key === 'airport') return r.ok ? (r.points === 35 ? 'Student wants ' + item.airport + ', your home airport' : 'Student wants ' + item.airport + ', where you also teach') : 'Student wants ' + (item.airport || 'no airport') + ', outside your airports';
  if (r.key === 'aircraft') return 'Student wants the ' + typeLabel(item.aircraft) + (r.ok ? ', which you teach in' : ", which you don't list");
  if (r.key === 'goal') return r.ok ? r.text.replace(/^Teaching focus includes/, "Your teaching focus includes").replace(/^Lists /, 'You list ') : "Student's goal needs a rating your profile doesn't list";
  if (r.key === 'schedule') return r.ok ? r.text.replace('shared window', 'shared window').replace(/^(\d+) shared/, '$1 shared') : 'No shared availability windows';
  return r.text;
}

/** Estimate for one student. lessons/week = shared windows (cap 3); hours/lesson by goal; × 4.3 weeks/month. */
export function estimateFor(item, cfi) {
  const overlap = (item.studentWindows || []).filter((w) => (cfi.windows || []).includes(w));
  const goal = item.goalId;
  const lessonHours = LESSON_HOURS[goal] ?? LESSON_HOURS.ppl;
  const lessonsPerWeek = Math.min(overlap.length, MAX_LESSONS_PER_WEEK);
  let monthly, text;
  if (goal === 'flight-review') {
    monthly = overlap.length ? lessonHours * FLIGHT_REVIEW_PER_MONTH : 0;
    text = overlap.length
      ? 'Flight review: one ' + lessonHours + ' h lesson a year ÷ 12 = ' + r1(monthly) + ' h/month (shared windows: ' + overlap.map(windowLabel).join(', ') + ')'
      : 'Flight review, but no shared windows: 0 h/month';
  } else {
    monthly = lessonsPerWeek * lessonHours * WEEKS_PER_MONTH;
    text = lessonsPerWeek + ' lesson' + (lessonsPerWeek === 1 ? '' : 's') + '/week' + (overlap.length > MAX_LESSONS_PER_WEEK ? ' (capped from ' + overlap.length + ' shared windows)' : '')
      + ' × ' + lessonHours + ' h × ' + WEEKS_PER_MONTH + ' weeks = ' + r1(monthly) + ' h/month';
  }
  return { overlap, lessonsPerWeek: goal === 'flight-review' ? (overlap.length ? FLIGHT_REVIEW_PER_MONTH : 0) : lessonsPerWeek, lessonHours, monthly: r1(monthly), text };
}

/**
 * Build the pipeline for one instructor.
 * opts: { requests: session request cards, includeSamples, statuses: {id: status} }
 */
export function buildPipeline(cfi, { requests = [], includeSamples = false, statuses = {} } = {}) {
  const fromSession = (Array.isArray(requests) ? requests : []).map(fromRequestCard).filter((x) => x && (!x.cfiId || x.cfiId === cfi.id));
  const items = [...fromSession, ...(includeSamples ? sampleStudents() : [])].map((item) => {
    const match = studentMatch(cfi, item);
    const estimate = estimateFor(item, cfi);
    return { ...item, status: statusOf(item.id, statuses), match, estimate, goal: goalLabel(item.goalId) };
  });
  const order = { pending: 0, accepted: 1, declined: 2 };
  return items.sort((a, b) => (a.source === b.source ? 0 : a.source === 'request' ? -1 : 1) || (order[a.status] - order[b.status]) || (b.match.pct - a.match.pct));
}

export function countByStatus(items = []) {
  const c = { pending: 0, accepted: 0, declined: 0, all: 0 };
  for (const i of items) { if (c[i.status] !== undefined) c[i.status] += 1; c.all += 1; }
  return c;
}

/** Projected monthly hours across students by status group: 'accepted' or 'pending+accepted'. */
export function projectedHours(items = [], group = 'pending+accepted') {
  const want = group === 'accepted' ? ['accepted'] : ['pending', 'accepted'];
  const rows = items.filter((i) => want.includes(i.status)).map((i) => ({ id: i.id, name: i.name, status: i.status, hours: i.estimate.monthly, text: i.estimate.text }));
  return { group: group === 'accepted' ? 'accepted' : 'pending+accepted', rows, total: r1(rows.reduce((s, r) => s + r.hours, 0)), assumption: ESTIMATE_ASSUMPTION, label: 'ESTIMATE' };
}

