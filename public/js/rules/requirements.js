/**
 * PilotLog rules kernel, slice 3: 61.109(a)-style solo / cross-country requirements.
 * Prototype computation, not an FAA determination. This is arithmetic over what the pilot logged,
 * checked against PilotLog's own copy of the numbers; it does not say that anyone has met a
 * regulatory requirement, and it does not replace an instructor's records or endorsements.
 *
 * Thin JS adapter over the MoonBit kernel compiled to JS (./requirements-kernel.mbt.js, generated
 * from moonbit/rules by scripts/build-moonbit-requirements.sh and committed). The adapter decides
 * which flights count and prepares integers; the kernel does the arithmetic:
 *   1. which entries count: entries dated after the as-of date are left out, and checkride-prep
 *      dual time counts only inside the "2 calendar months before the test month" window
 *      (JS, tested, not proven),
 *   2. units: hours become tenths, distances tenths of a nautical mile, counts stay (JS, tested),
 *   3. any number of entries are split into chunks of 64 and the chunk sums are added (JS, tested),
 *   4. per chunk the proven kernel computes the qualifying amounts (dual XC, solo XC, night dual,
 *      night takeoffs / full stops, towered full stops, instrument), the sums, and the bounded
 *      first-qualifying-flight searches (night XC, long solo XC); per requirement it computes
 *      met / deficit / percent (all machine-proven).
 * The adapter reads entries exactly the way evaluate61109a does (same fields, same fallbacks).
 * Pure ES module, no Node or DOM dependencies.
 */
import { reqs_eval, req_eval, kernel_version } from './requirements-kernel.mbt.js';

export const KERNEL_VERSION = kernel_version();
export const CHUNK = 64;
export const PROTOTYPE_LABEL = 'Prototype computation, not an FAA determination.';

/** Copy of PPL_ASEL_MINIMUMS in pilotlog-cli/src/lib/checkride/requirements.mjs (a test keeps them equal). */
export const PPL_ASEL_MINIMUMS = {
  totalTime: 40, dualReceived: 20, soloTime: 10, dualXC: 3, nightTraining: 3, nightXCNm: 100, nightTakeoffs: 10,
  nightFullStops: 10, instrument: 3, checkridePrep: 3, checkridePrepMonths: 2, soloXC: 5, longXCNm: 150,
  longXCPoints: 3, longXCLegNm: 50, soloTowerOps: 3,
};

const n = (v) => Number(v) || 0;
const COLUMNS = ['total', 'dual', 'solo', 'xc', 'soloXCField', 'night', 'actualInstrument', 'simulatedInstrument', 'nightTakeoffs', 'nightFullStops', 'towerFullStops', 'prep', 'distance', 'points', 'leg'];
const HOURS = new Set(['total', 'dual', 'solo', 'xc', 'soloXCField', 'night', 'actualInstrument', 'simulatedInstrument', 'prep']);
const TENTH_NM = new Set(['distance', 'leg']);

/** First day of the month that opens the prep window (same arithmetic as prepWindowStart in requirements.mjs). */
export function prepWindowStart(testDate, months = 2) {
  const d = new Date(testDate);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1));
}

/** Integers for one entry, in COLUMNS order, plus whether any value was off the kernel's grid. */
export function entryRow(e, { windowStart, test } = {}) {
  const dual = n(e.dual ?? e.dualReceived);
  let prep = 0;
  if (dual > 0 && e.checkridePrep && e.date && windowStart && test) {
    const fd = new Date(e.date);
    if (fd >= windowStart && fd <= test) prep = dual;
  }
  const raw = {
    total: n(e.totalTime ?? e.total), dual, solo: n(e.solo), xc: n(e.xc ?? e.crossCountry), soloXCField: n(e.soloXC), night: n(e.night),
    actualInstrument: n(e.actualInstrument), simulatedInstrument: n(e.simulatedInstrument),
    nightTakeoffs: n(e.nightTakeoffs ?? e.nightLandings), nightFullStops: n(e.nightFullStops ?? e.nightLandings), towerFullStops: n(e.towerFullStops),
    prep, distance: n(e.xcDistanceNm), points: n(e.fullStopPoints), leg: n(e.longestLegNm),
  };
  let offGrid = false;
  const row = COLUMNS.map((c) => {
    const scaled = HOURS.has(c) || TENTH_NM.has(c) ? raw[c] * 10 : raw[c];
    const v = Math.round(scaled);
    if (Math.abs(scaled - v) > 1e-9) offGrid = true;
    return v;
  });
  return { row, offGrid };
}

const KEYS = [
  ['totalTime', 'hours', 0], ['dualReceived', 'hours', 1], ['soloTime', 'hours', 2], ['dualXC', 'hours', 12], ['nightTraining', 'hours', 14],
  ['nightXC', 'flag'], ['nightTakeoffs', 'count', 16], ['nightFullStops', 'count', 17], ['instrument', 'hours', 15], ['checkridePrep', 'hours', 11],
  ['soloXC', 'hours', 13], ['longSoloXC', 'flag'], ['soloTowerOps', 'count', 18],
];

/**
 * The 61.109(a)-style summary for any number of logbook entries; same inputs and the same result
 * shape (numbers only) as evaluate61109a(entries, { asOf, testDate, minimums }).
 *
 * Returns { label, kernel, status: 'ok' | 'invalid', asOf, testDate, requirements, metCount, totalCount,
 *   allMet, chunks, flown, offGrid, nightXCEntry, longSoloXCEntry }:
 *   requirements[key] = { required, actual, unit: 'hours' | 'count' | 'event', met, deficit, pct }
 *   nightXCEntry / longSoloXCEntry: index in the input array of the first qualifying flight, or null
 *   status 'invalid' (nothing computed) for negative or oversize values.
 * Entries with values off the tenth grid (or off the whole-count grid) are rounded per entry.
 */
export function requirementsSummary(entries, { asOf, testDate, minimums } = {}) {
  const m = { ...PPL_ASEL_MINIMUMS, ...minimums };
  const asOfDate = new Date(asOf || Date.now());
  const test = testDate ? new Date(testDate) : asOfDate;
  const windowStart = prepWindowStart(test, m.checkridePrepMonths);
  const list = Array.isArray(entries) ? entries : [];
  const flown = []; // indexes into list
  list.forEach((e, i) => { if (e && typeof e === 'object' && (!e.date || new Date(e.date) <= asOfDate)) flown.push(i); });
  const base = { label: PROTOTYPE_LABEL, kernel: KERNEL_VERSION, asOf: asOfDate.toISOString(), testDate: test.toISOString().slice(0, 10), flown: flown.length };
  const invalid = (chunks, offGrid) => ({ ...base, status: 'invalid', requirements: null, metCount: 0, totalCount: KEYS.length, allMet: false, chunks, offGrid, nightXCEntry: null, longSoloXCEntry: null });
  const rows = []; let offGrid = 0;
  for (const i of flown) { const r = entryRow(list[i], { windowStart, test }); rows.push(r.row); if (r.offGrid) offGrid++; }
  const tenths = (v) => Math.round(Number(v) * 10);
  const params = [tenths(m.nightXCNm), tenths(m.longXCNm), Math.round(Number(m.longXCPoints)), tenths(m.longXCLegNm)];
  const chunks = Math.ceil(rows.length / CHUNK);
  const sums = new Array(19).fill(0);
  let nxc = null, lsx = null;
  for (let c = 0; c < chunks; c++) {
    const flat = new Array(COLUMNS.length * CHUNK).fill(0);
    const cnt = Math.min(CHUNK, rows.length - c * CHUNK);
    for (let i = 0; i < cnt; i++) for (let k = 0; k < COLUMNS.length; k++) flat[k * CHUNK + i] = rows[c * CHUNK + i][k];
    const out = reqs_eval(flat, params);
    if (out[0] !== 1) return invalid(chunks, offGrid);
    for (let k = 0; k < 19; k++) sums[k] += out[1 + k];
    if (nxc === null && out[20] >= 0) nxc = flown[c * CHUNK + out[20]];
    if (lsx === null && out[21] >= 0) lsx = flown[c * CHUNK + out[21]];
  }
  const requirements = {};
  for (const [key, kind, idx] of KEYS) {
    if (kind === 'flag') {
      const met = (key === 'nightXC' ? nxc : lsx) !== null;
      requirements[key] = { required: 1, actual: met ? 1 : 0, unit: 'event', met, deficit: met ? 0 : 1, pct: met ? 100 : 0 };
      continue;
    }
    const hours = kind === 'hours';
    const required = hours ? tenths(m[key]) : Math.round(Number(m[key]));
    const [st, met, deficit, pct] = req_eval(required, sums[idx]);
    if (st !== 1) return invalid(chunks, offGrid);
    requirements[key] = { required: hours ? required / 10 : required, actual: hours ? sums[idx] / 10 : sums[idx], unit: hours ? 'hours' : 'count', met: met === 1, deficit: hours ? deficit / 10 : deficit, pct };
  }
  const list2 = Object.values(requirements);
  return { ...base, status: 'ok', requirements, metCount: list2.filter((x) => x.met).length, totalCount: list2.length, allMet: list2.every((x) => x.met), chunks, offGrid, nightXCEntry: nxc, longSoloXCEntry: lsx };
}
