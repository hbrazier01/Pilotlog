/**
 * The ACS progress field of the student record summary (buildRecordSummary(...).fields.acs), built from
 * the 86-figure vector of the ACS progress kernel (layout documented on checked_acs in
 * moonbit/rules/acs/acs.mbt). Pure ES module shared by the server, the browser and the tests. Both
 * the JS reference (pilotlog-cli/src/lib/cfi/acsProgress.mjs) and the MoonBit adapter (./acs.js) feed it,
 * so the two can only differ in the figures.
 *
 * Disclosure: the field has two parts the student can share, 'overall' (counts, percent, areas complete)
 * and 'areas' (per Area of Operation: proficient, tasks, complete, percent). A part that is not shared is
 * zeroed in the vector BEFORE this module sees it (by the proven mask), so nothing from it can reach
 * the field. The field never carries task ids, task titles, individual task marks or timestamps.
 * Prototype computation, not an FAA determination.
 */
import { ACS_AREAS, ACS_STANDARD } from './acs-table.js';

export const ACS_VECTOR = 86;
export const ACS_PARTS = Object.freeze(['overall', 'areas']);
const OFF = Object.freeze({ prof: 6, intro: 22, size: 38, complete: 54, pct: 70 });
export const ACS_OFFSETS = OFF;

/** Valid, de-duplicated parts in canonical order; a missing selection means all parts. */
export function normalizeParts(parts) {
  if (parts === undefined || parts === null) return [...ACS_PARTS];
  const want = new Set((Array.isArray(parts) ? parts : []).map(String));
  return ACS_PARTS.filter((p) => want.has(p));
}

/** The 0 / 1 selection vector (one flag per figure) for the shared parts. */
export function selectionFor(parts) {
  const on = new Set(normalizeParts(parts));
  const sel = new Array(ACS_VECTOR).fill(0);
  if (on.has('overall')) for (let i = 0; i < 6; i++) sel[i] = 1;
  if (on.has('areas')) for (let i = 6; i < ACS_VECTOR; i++) sel[i] = 1;
  return sel;
}

/** Zero everything that is not shared (plain-JS reference of the proven kernel mask). */
export function maskJs(vec, parts) {
  const sel = selectionFor(parts);
  return vec.map((v, i) => (sel[i] === 1 ? v : 0));
}

/** The field the record shows, from a (masked) figure vector. */
export function fieldFromVector(vec, parts) {
  const shared = normalizeParts(parts);
  const field = { label: 'ACS progress', basis: ACS_STANDARD + ' \u00b7 marks as recorded', shared };
  const bits = [];
  const areaCount = ACS_AREAS.length;
  if (shared.includes('overall')) {
    field.counts = { notStarted: vec[0], introduced: vec[1], proficient: vec[2], tasks: vec[3] };
    field.proficientPct = vec[4];
    field.areasComplete = vec[5];
    field.areasTotal = areaCount;
    bits.push(vec[1] + vec[2] === 0
      ? 'No ACS tasks marked yet (' + vec[3] + ' tasks)'
      : vec[2] + ' of ' + vec[3] + ' tasks proficient (' + vec[4] + '%) \u00b7 ' + vec[1] + ' introduced \u00b7 ' + vec[5] + ' of ' + areaCount + ' areas complete');
  }
  if (shared.includes('areas')) {
    field.areas = ACS_AREAS.map((a, i) => ({ area: a.area, title: a.title, proficient: vec[OFF.prof + i], introduced: vec[OFF.intro + i], tasks: vec[OFF.size + i], complete: vec[OFF.complete + i] === 1, pct: vec[OFF.pct + i] }));
    if (!shared.includes('overall')) bits.push(field.areas.filter((a) => a.complete).length + ' of ' + areaCount + ' areas complete');
  }
  field.text = bits.length ? bits.join(' \u00b7 ') : 'No ACS figures selected';
  return field;
}
