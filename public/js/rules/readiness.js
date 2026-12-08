/**
 * MoonBit rules kernel, slice 5: checkride readiness (prototype computation, not an FAA determination).
 *
 * Composes the four earlier kernels with a fifth, proven composition kernel (readiness-kernel.mbt.js):
 *   currency  (slice 1)  -> passenger / night currency status
 *   totals    (slice 2)  -> total, dual, solo, cross-country tenths and day landings
 *   61.109(a) (slice 3)  -> requirements met out of requirements counted
 *   ACS       (slice 4)  -> ACS tasks proficient out of tasks
 * into the readiness panel's figures (pilotlog-cli/src/lib/readiness.mjs: phase guard, the three student
 * training domains, every domain's status and priority, the summary's pick) plus a checkride gate summary.
 * Domains the kernels do not cover (IFR, pilot / aircraft readiness, instructor items) are passed in as
 * status + priority and passed through unchanged. Everything is integer arithmetic; nothing here says
 * that anyone may fly, solo or take a checkride.
 *
 * Strict CSP friendly: compiled JS only (no Wasm, no eval), same-origin ES modules.
 */
import { kernel_version, ready_eval } from './readiness-kernel.mbt.js';
import { totalsSummary } from './totals.js';
import { currencySummary } from './currency.js';
import { requirementsSummary } from './requirements.js';
import { acsSummary } from './acs.js';

export const KERNEL_VERSION = kernel_version();
export const PROTOTYPE_LABEL = 'Prototype computation, not an FAA determination.';

/** The eleven readiness domains in the kernel's fixed order (codes 0 .. 10). */
export const DOMAIN_KEYS = Object.freeze([
  'passengerCurrency', 'nightCurrency', 'ifrCurrency', 'ifrProgress', 'ifrProficiency',
  'pilotReadiness', 'aircraftReadiness', 'trainingProgress', 'requiredHours', 'soloReadiness', 'instructorRequiredItems',
]);
/** Domains whose status the kernels compute; the others are passed through. */
export const KERNEL_DOMAINS = Object.freeze(['passengerCurrency', 'nightCurrency', 'trainingProgress', 'requiredHours', 'soloReadiness']);
export const PASS_THROUGH_DOMAINS = Object.freeze(DOMAIN_KEYS.filter((k) => !KERNEL_DOMAINS.includes(k)));

/**
 * The panel's phases and the domains each shows, in display order: data, checked against the production
 * PILOT_PHASES (pilotlog-cli/src/lib/readiness.mjs) by test/moonbit-readiness.test.mjs.
 */
export const PHASES = Object.freeze([
  ['student_ppl', ['trainingProgress', 'requiredHours', 'soloReadiness', 'instructorRequiredItems']],
  ['ppl_complete', ['passengerCurrency', 'nightCurrency', 'pilotReadiness', 'aircraftReadiness']],
  ['instrument_training', ['pilotReadiness', 'ifrProgress', 'aircraftReadiness']],
  ['instrument_rated', ['ifrCurrency', 'ifrProficiency', 'passengerCurrency', 'pilotReadiness', 'aircraftReadiness']],
  ['commercial', ['passengerCurrency', 'nightCurrency', 'ifrCurrency', 'pilotReadiness', 'aircraftReadiness']],
  ['cfi', ['passengerCurrency', 'nightCurrency', 'ifrCurrency', 'pilotReadiness', 'aircraftReadiness']],
].map(([k, d]) => Object.freeze([k, Object.freeze(d)])));
export const PHASE_KEYS = Object.freeze(PHASES.map(([k]) => k));

/** 36 integers: per phase [number of domains, domain codes ..., 0 padding]. */
export const PHASE_TABLE = Object.freeze(PHASES.flatMap(([, ds]) => {
  const row = [ds.length, ...ds.map((d) => DOMAIN_KEYS.indexOf(d))];
  while (row.length < 6) row.push(0);
  return row;
}));

export const STATUS_NAMES = Object.freeze(['not_current', 'needs_attention', 'current']);
export const PRIORITY_NAMES = Object.freeze(['critical', 'important', 'optional', null]);
const STATUS_CODE = { not_current: 0, needs_attention: 1, current: 2 };
const PRIORITY_CODE = { critical: 0, important: 1, optional: 2 };
const LIMIT = 100000000;

/** Read the panel's own field names into the totals kernel's columns (api profile). */
export function readinessEntry(e) {
  const x = e && typeof e === 'object' ? e : {};
  return { totalTime: x.totalTime, dual: x.dualReceived, solo: x.solo, xc: x.crossCountry, dayLandings: x.dayLandings };
}

function codeOf(d) {
  const st = d && Object.prototype.hasOwnProperty.call(STATUS_CODE, d.status) ? STATUS_CODE[d.status] : null;
  if (st === null) return null;
  const p = d.priority === null || d.priority === undefined || d.priority === '' ? 3
    : Object.prototype.hasOwnProperty.call(PRIORITY_CODE, d.priority) ? PRIORITY_CODE[d.priority] : null;
  return p === null ? null : [st, p];
}

/** One-decimal text of an integer number of tenths (as readiness.mjs tenthsText). */
export const tenthsText = (t) => (t / 10).toFixed(1);

/**
 * The composed figures.
 *   entries  - logbook rows as the readiness panel reads them (totalTime, dualReceived, solo, crossCountry,
 *              dayLandings, nightLandings, date) and as the 61.109(a) kernel reads them
 *   asOf     - ISO date / timestamp (currency uses its UTC calendar day)
 *   phase    - the profile's pilotPhase (anything not in PHASE_KEYS is an unknown phase, as the panel treats it)
 *   external - { [domainKey]: { status, priority } } for the pass-through domains (missing = current, no priority)
 *   acsMarks - stored ACS marks for the ACS gate (missing = none proficient)
 *   testDate - optional checkride date for the 61.109(a) prep window
 * Returns { label, kernel, status: 'ok' | 'invalid', reason?, phase, phaseKnown, domainKeys, domains, figures,
 *   summary: { count, pick }, gates, ready, inputs, vector }.
 */
export function readinessFigures({ entries, asOf, phase, external = {}, acsMarks, testDate } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const base = { label: PROTOTYPE_LABEL, kernel: KERNEL_VERSION };
  const invalid = (reason) => ({ ...base, status: 'invalid', reason });
  const tot = totalsSummary(list.map(readinessEntry), { profile: 'api' });
  if (tot.status !== 'ok') return invalid('totals kernel refused the entries (negative or oversize values)');
  const cur = currencySummary(list, asOf, { night: 'nightLandings' });
  if (cur.day.status === 'invalid' || cur.night.status === 'invalid') return invalid('currency kernel refused the entries');
  const req = requirementsSummary(list, { asOf, testDate });
  if (req.status !== 'ok') return invalid('requirements kernel refused the entries');
  const acs = acsSummary(acsMarks || {});
  if (acs.status !== 'ok') return invalid('ACS kernel refused the marks');
  const known = PHASE_KEYS.indexOf(phase || 'student_ppl');
  const inputs = new Array(34).fill(0);
  inputs[0] = known >= 0 ? known : 6;
  inputs[1] = tot.tenths.total; inputs[2] = tot.tenths.dual; inputs[3] = tot.tenths.solo; inputs[4] = tot.tenths.xc; inputs[5] = tot.counts.dayLandings;
  for (let k = 1; k <= 5; k++) if (!(inputs[k] >= 0 && inputs[k] <= LIMIT)) return invalid('a total is above the kernel range');
  inputs[6] = STATUS_CODE[cur.day.status]; inputs[7] = STATUS_CODE[cur.night.status];
  for (let d = 0; d < 11; d++) { inputs[8 + d] = 2; inputs[19 + d] = 3; }
  for (const key of PASS_THROUGH_DOMAINS) {
    const d = DOMAIN_KEYS.indexOf(key);
    if (external[key] === undefined) continue;
    const c = codeOf(external[key]);
    if (!c) return invalid(`unknown status or priority for ${key}`);
    inputs[8 + d] = c[0]; inputs[19 + d] = c[1];
  }
  inputs[30] = req.metCount; inputs[31] = req.totalCount; inputs[32] = acs.counts.proficient; inputs[33] = acs.counts.tasks;
  const out = ready_eval(inputs, PHASE_TABLE);
  if (out[0] !== 1) return invalid('readiness kernel refused the inputs');
  const v = Array.from(out).slice(1);
  const eff = v[0] === 6 ? phase : PHASE_KEYS[v[0]];
  const domainKeys = PHASES[v[1]][1].slice();
  const domains = {};
  DOMAIN_KEYS.forEach((k, d) => { domains[k] = { status: STATUS_NAMES[v[3 + d]], priority: PRIORITY_NAMES[v[14 + d]] }; });
  const firstNeed = ['dual', 'solo', 'xc'][v[30]] || null;
  return {
    ...base, status: 'ok',
    phase: eff, phaseKnown: v[0] !== 6, domainKeys, domains,
    figures: {
      totalTenths: inputs[1], dualTenths: inputs[2], soloTenths: inputs[3], xcTenths: inputs[4], dayLandings: inputs[5],
      training: { pct: v[25], remainingTenths: v[26] },
      required: { dualDeficitTenths: v[27], soloDeficitTenths: v[28], xcDeficitTenths: v[29], firstNeed },
      solo: { hoursDeficitTenths: v[31], landingsDeficit: v[32] },
    },
    summary: { count: v[33], pick: v[35] >= 0 ? DOMAIN_KEYS[v[35]] : null, slot: v[34] },
    gates: { minimums: v[36] === 1, acs: v[37] === 1, training: v[38] === 1, met: v[39], of: 3 },
    ready: v[40] === 1,
    sources: { requirementsMet: req.metCount, requirementsCounted: req.totalCount, acsProficient: acs.counts.proficient, acsTasks: acs.counts.tasks, currency: { day: cur.day.status, night: cur.night.status } },
    inputs, vector: v,
  };
}

const CURRENT = Object.freeze({ status: 'current', problem: null, nextAction: null, flightPlan: null, effort: null, priority: null });

/**
 * The panel's domain object for a kernel-covered student domain, built from the kernel's figures with the
 * same wording as readiness.mjs (so a shadow compare can check every field, text included).
 */
export function studentDomainObject(key, fig) {
  const f = fig.figures;
  if (key === 'trainingProgress') {
    if (fig.domains.trainingProgress.status === 'current') return { ...CURRENT };
    const remaining = tenthsText(f.training.remainingTenths);
    return {
      status: 'needs_attention',
      problem: `${tenthsText(f.totalTenths)} of 40 required hours logged (${f.training.pct}% complete).`,
      nextAction: `Log ${remaining} more hours to meet the FAA minimum.`,
      flightPlan: 'Continue regular training flights with your instructor.',
      effort: `${remaining} hours remaining`,
      priority: 'important',
      title: `${remaining}h to go \u2014 keep building hours`,
      why: `FAA requires 40 hours for PPL. You have ${tenthsText(f.totalTenths)}h logged.`,
      outcome: `Complete ${remaining}h \u2192 meet FAA minimum flight time`,
      ctaType: 'log',
      ctaLabel: 'Log Flight \u2192',
    };
  }
  if (key === 'requiredHours') {
    if (fig.domains.requiredHours.status === 'current') return { ...CURRENT };
    const r = f.required; const needs = [];
    if (r.dualDeficitTenths > 0) needs.push(`${tenthsText(r.dualDeficitTenths)}h dual instruction`);
    if (r.soloDeficitTenths > 0) needs.push(`${tenthsText(r.soloDeficitTenths)}h solo`);
    if (r.xcDeficitTenths > 0) needs.push(`${tenthsText(r.xcDeficitTenths)}h cross-country`);
    return {
      status: 'needs_attention',
      problem: `Still need: ${needs.join(', ')}.`,
      nextAction: `Work with your instructor on: ${needs[0]}.`,
      flightPlan: 'Schedule your next training flight to target the highest need.',
      effort: needs[0],
      priority: 'important',
      title: `Work toward: ${needs[0]}`,
      why: `FAA requires specific hour categories for PPL. Missing: ${needs.join(', ')}.`,
      outcome: 'Complete all category requirements \u2192 eligible for checkride',
      ctaType: 'log',
      ctaLabel: 'Log Flight \u2192',
    };
  }
  if (key === 'soloReadiness') {
    if (fig.domains.soloReadiness.status === 'current') return { ...CURRENT };
    const s = f.solo;
    const msg = [s.hoursDeficitTenths > 0 ? `${tenthsText(s.hoursDeficitTenths)}h more flight time` : null, s.landingsDeficit > 0 ? `${s.landingsDeficit} more landings` : null].filter(Boolean).join(', ');
    return {
      status: 'needs_attention',
      problem: `Pre-solo requirements not yet met. Need: ${msg}.`,
      nextAction: `Work with instructor: focus on ${s.landingsDeficit > 0 ? 'pattern work and landings' : 'building flight time'}.`,
      flightPlan: 'Pattern work and local area flights.',
      effort: msg,
      priority: 'important',
      title: `Build toward solo: ${msg}`,
      why: 'Your instructor will sign you off for solo once pre-solo requirements are met.',
      outcome: 'Meet requirements \u2192 instructor solo endorsement',
      ctaType: 'log',
      ctaLabel: 'Log Flight \u2192',
    };
  }
  throw new RangeError(`not a kernel-built domain: ${key}`);
}

/** The panel's summary sentence from the kernel's count and pick, with the pick's own nextAction text. */
export function summaryText(fig, domainObjects) {
  const n = fig.summary.count;
  if (n === 0) return 'You are good to fly.';
  const first = domainObjects[fig.summary.pick] || {};
  if (n === 1) return first.nextAction || '1 item needs attention.';
  return `${n} items need attention. Next: ${first.nextAction || 'see details.'}`;
}

/** Pass-through statuses for readinessFigures from a set of panel domain objects. */
export function externalFrom(domainObjects) {
  const ext = {};
  for (const k of PASS_THROUGH_DOMAINS) if (domainObjects && domainObjects[k]) ext[k] = { status: domainObjects[k].status, priority: domainObjects[k].priority };
  return ext;
}
