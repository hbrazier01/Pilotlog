// Find-a-CFI matching (preview). Pure ES module shared by the server page and the browser, so the score a student sees
// is the score the tests check. No storage, no network. Every point in a score comes with a plain-language reason.

export const DAYS = Object.freeze([
  { id: 'mon', label: 'Mon' }, { id: 'tue', label: 'Tue' }, { id: 'wed', label: 'Wed' }, { id: 'thu', label: 'Thu' },
  { id: 'fri', label: 'Fri' }, { id: 'sat', label: 'Sat' }, { id: 'sun', label: 'Sun' },
]);
export const BLOCKS = Object.freeze([
  { id: 'am', label: 'Morning', range: '06–12' },
  { id: 'pm', label: 'Afternoon', range: '12–17' },
  { id: 'eve', label: 'Evening', range: '17–21' },
]);
/** Generic type designators only (no tail numbers). */
export const AIRCRAFT_TYPES = Object.freeze([
  { id: 'C152', label: 'Cessna 152' }, { id: 'C172', label: 'Cessna 172' }, { id: 'PA-28', label: 'Piper PA-28' },
  { id: 'DA40', label: 'Diamond DA40' }, { id: 'SR20', label: 'Cirrus SR20' }, { id: 'PA-44', label: 'Piper PA-44 (twin)' },
  { id: 'BE76', label: 'Beech 76 (twin)' },
]);
/** Goal → instructor rating the goal needs (as listed on the profile; nothing here verifies a rating). */
export const GOALS = Object.freeze([
  { id: 'ppl', label: 'Private pilot training', needs: 'CFI' },
  { id: 'instrument', label: 'Instrument rating', needs: 'CFII' },
  { id: 'checkride-prep', label: 'Checkride prep', needs: 'CFI' },
  { id: 'flight-review', label: 'Flight review', needs: 'CFI' },
  { id: 'multi', label: 'Multi-engine', needs: 'MEI' },
]);
export const RATINGS = Object.freeze(['CFI', 'CFII', 'MEI']);
export const WEIGHTS = Object.freeze({ airport: 35, airportAlso: 25, aircraft: 25, perWindow: 5, schedule: 25, goal: 15, goalRatingOnly: 8 });

const DAY_IDS = new Set(DAYS.map((d) => d.id));
const BLOCK_IDS = new Set(BLOCKS.map((b) => b.id));
const TYPE_IDS = new Set(AIRCRAFT_TYPES.map((t) => t.id));
const GOAL_BY_ID = new Map(GOALS.map((g) => [g.id, g]));

export const windowKey = (day, block) => day + '-' + block;
export function isWindowKey(k) {
  const [d, b, extra] = String(k).split('-');
  return extra === undefined && DAY_IDS.has(d) && BLOCK_IDS.has(b);
}
export function windowLabel(k) {
  const [d, b] = String(k).split('-');
  const day = DAYS.find((x) => x.id === d), block = BLOCKS.find((x) => x.id === b);
  return day && block ? day.label + ' ' + block.label.toLowerCase() : String(k);
}
export const typeLabel = (id) => (AIRCRAFT_TYPES.find((t) => t.id === id) || {}).label || String(id || '');
export const goalLabel = (id) => (GOAL_BY_ID.get(id) || {}).label || '';

/** Clean any user/query input into a query the scorer trusts. Unknown values become "not set", never an error. */
export function normalizeQuery(q = {}) {
  const airport = String(q.airport || '').trim().toUpperCase();
  const windows = Array.isArray(q.windows) ? q.windows : String(q.windows || '').split(',');
  const rate = Number(q.maxRate);
  return {
    airport: /^[A-Z0-9]{3,4}$/.test(airport) ? airport : '',
    aircraft: TYPE_IDS.has(q.aircraft) ? q.aircraft : '',
    goal: GOAL_BY_ID.has(q.goal) ? q.goal : '',
    windows: [...new Set(windows.map((w) => String(w).trim()).filter(isWindowKey))].sort(windowOrder),
    maxRate: Number.isFinite(rate) && rate > 0 && rate < 1000 ? Math.round(rate) : 0,
  };
}
function windowOrder(a, b) {
  const ix = (k) => { const [d, bl] = k.split('-'); return DAYS.findIndex((x) => x.id === d) * 10 + BLOCKS.findIndex((x) => x.id === bl); };
  return ix(a) - ix(b);
}

/**
 * Score one instructor against a query. Returns points earned vs. points possible for the criteria the student set
 * (unset criteria don't count either way), the reasons behind each point, and blockers that rule the match out.
 */
export function scoreCfi(cfi, query = {}) {
  const q = normalizeQuery(query);
  const reasons = [], blockers = [];
  let score = 0, max = 0;
  const add = (key, pts, of, text, ok) => { score += pts; max += of; reasons.push({ key, points: pts, of, ok, text }); };
  if (q.airport) {
    if (cfi.homeAirport === q.airport) add('airport', WEIGHTS.airport, WEIGHTS.airport, 'Based at ' + q.airport, true);
    else if ((cfi.airports || []).includes(q.airport)) add('airport', WEIGHTS.airportAlso, WEIGHTS.airport, 'Also teaches at ' + q.airport + ' (based at ' + cfi.homeAirport + ')', true);
    else add('airport', 0, WEIGHTS.airport, 'Based at ' + cfi.homeAirport + ', not ' + q.airport, false);
  }
  if (q.aircraft) {
    if ((cfi.aircraft || []).includes(q.aircraft)) add('aircraft', WEIGHTS.aircraft, WEIGHTS.aircraft, 'Teaches in the ' + typeLabel(q.aircraft), true);
    else add('aircraft', 0, WEIGHTS.aircraft, "Doesn't list the " + typeLabel(q.aircraft), false);
  }
  const overlap = q.windows.filter((w) => (cfi.windows || []).includes(w));
  if (q.windows.length) {
    const pts = Math.min(WEIGHTS.schedule, overlap.length * WEIGHTS.perWindow);
    add('schedule', pts, WEIGHTS.schedule, overlap.length
      ? overlap.length + ' shared window' + (overlap.length === 1 ? '' : 's') + ': ' + overlap.map(windowLabel).join(', ')
      : 'No shared availability windows', overlap.length > 0);
  }
  if (q.goal) {
    const g = GOAL_BY_ID.get(q.goal);
    const holds = (cfi.ratings || []).includes(g.needs);
    if (!holds) {
      blockers.push(g.label + ' needs a ' + g.needs + '; this profile lists ' + ((cfi.ratings || []).join(', ') || 'no ratings'));
      add('goal', 0, WEIGHTS.goal, 'Not a fit for ' + g.label.toLowerCase(), false);
    } else if ((cfi.focus || []).includes(q.goal)) add('goal', WEIGHTS.goal, WEIGHTS.goal, 'Teaching focus includes ' + g.label.toLowerCase(), true);
    else add('goal', WEIGHTS.goalRatingOnly, WEIGHTS.goal, 'Lists ' + g.needs + ', but ' + g.label.toLowerCase() + " isn't a listed focus", true);
  }
  if (q.maxRate && Number(cfi.rate) > q.maxRate) blockers.push('Listed rate $' + cfi.rate + '/hr is above your $' + q.maxRate + '/hr max');
  const pct = max ? Math.round((score / max) * 100) : 0;
  return { id: cfi.id, score, max, pct, eligible: blockers.length === 0, reasons, blockers, overlap };
}

/** All instructors scored and ordered: eligible first, then best percentage, then most points, then name. */
export function matchCfis(cfis = [], query = {}) {
  const list = (Array.isArray(cfis) ? cfis : []).filter((c) => c && c.id);
  return list
    .map((cfi) => ({ cfi, match: scoreCfi(cfi, query) }))
    .sort((a, b) => (b.match.eligible - a.match.eligible) || (b.match.pct - a.match.pct) || (b.match.score - a.match.score)
      || String(a.cfi.name).localeCompare(String(b.cfi.name)));
}
