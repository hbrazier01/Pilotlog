/**
 * PilotLog rules kernel, slice 4: ACS progress for the student record.
 * Prototype computation, not an FAA determination. This counts marks a student or instructor recorded
 * against the published Airman Certification Standards task list; it does not say that a task was
 * flown to standard (that is the instructor's judgment) or that anyone is ready for a practical test.
 *
 * Thin JS adapter over the MoonBit kernel compiled to JS (./acs-kernel.mbt.js, generated from
 * moonbit/rules by scripts/build-moonbit-acs.sh and committed):
 *   1. the task table (./acs-table.js) is data checked against the published list by tests,
 *   2. stored marks ({ 'PA.V.A': { status: 'proficient' } }, the shape the checkride store uses)
 *      become one 0 / 1 / 2 per task in table order; unknown ids are ignored and an unknown status
 *      is "not started", exactly like buildAcsChecklist (JS, tested),
 *   3. the proven kernel computes the counts, whole-percent ratios, per-area counts and "area
 *      complete exactly when all of its tasks are proficient", and applies the disclosure mask
 *      (what the student did not tick is zero, proven),
 *   4. ./acs-field.js turns the figures into the record field.
 * Pure ES module, no Node or DOM dependencies.
 */
import { acs_eval, acs_mask, kernel_version } from './acs-kernel.mbt.js';
import { ACS_AREAS, ACS_STARTS, ACS_TASK_IDS, ACS_STANDARD } from './acs-table.js';
import { ACS_VECTOR, selectionFor, fieldFromVector, normalizeParts } from './acs-field.js';

export const KERNEL_VERSION = kernel_version();
export const PROTOTYPE_LABEL = 'Prototype computation, not an FAA determination.';
export const ACS_STATUS_CODES = Object.freeze({ not_started: 0, introduced: 1, proficient: 2 });
const STARTS17 = [...ACS_STARTS, ...new Array(17 - ACS_STARTS.length).fill(0)];

/** One 0 / 1 / 2 per task in table order, padded with zeros to 64, from stored marks. */
export function marksVector(marks) {
  const m = marks && typeof marks === 'object' ? marks : {};
  const v = new Array(64).fill(0);
  ACS_TASK_IDS.forEach((id, i) => {
    const s = Object.prototype.hasOwnProperty.call(m, id) ? m[id] : null;
    const status = s && typeof s === 'object' ? s.status : undefined;
    v[i] = Object.prototype.hasOwnProperty.call(ACS_STATUS_CODES, status) ? ACS_STATUS_CODES[status] : 0;
  });
  return v;
}

/** The 86 kernel figures for stored marks: { status: 'ok' | 'invalid', vector }. */
export function acsVector(marks) {
  const out = acs_eval(marksVector(marks), STARTS17, ACS_AREAS.length);
  return out[0] === 1 ? { status: 'ok', vector: Array.from(out).slice(1) } : { status: 'invalid', vector: new Array(ACS_VECTOR).fill(0) };
}

/** The figures with only the shared parts left (the proven mask); everything else is 0. */
export function maskVector(vector, parts) {
  const out = acs_mask(vector, selectionFor(parts));
  return out[0] === 1 ? Array.from(out).slice(1) : new Array(ACS_VECTOR).fill(0);
}

/** The record field for stored marks, with only the chosen parts disclosed (default: all). */
export function acsField(marks, parts) {
  const { status, vector } = acsVector(marks);
  return status === 'ok' ? fieldFromVector(maskVector(vector, parts), parts) : null;
}

/**
 * Full summary for stored marks.
 * Returns { label, kernel, standard, status: 'ok' | 'invalid', counts, proficientPct, areasComplete, areasTotal, areas, vector, field }.
 * areas[i] = { area, title, tasks, proficient, introduced, notStarted, complete, pct }.
 */
export function acsSummary(marks, { parts } = {}) {
  const { status, vector } = acsVector(marks);
  const base = { label: PROTOTYPE_LABEL, kernel: KERNEL_VERSION, standard: ACS_STANDARD, status, vector };
  if (status !== 'ok') return { ...base, counts: null, proficientPct: 0, areasComplete: 0, areasTotal: ACS_AREAS.length, areas: [], field: null };
  const v = vector;
  return {
    ...base,
    counts: { notStarted: v[0], introduced: v[1], proficient: v[2], tasks: v[3] },
    proficientPct: v[4],
    areasComplete: v[5],
    areasTotal: ACS_AREAS.length,
    areas: ACS_AREAS.map((a, i) => ({ area: a.area, title: a.title, tasks: v[38 + i], proficient: v[6 + i], introduced: v[22 + i], notStarted: v[38 + i] - v[6 + i] - v[22 + i], complete: v[54 + i] === 1, pct: v[70 + i] })),
    field: fieldFromVector(maskVector(v, parts), normalizeParts(parts)),
  };
}
