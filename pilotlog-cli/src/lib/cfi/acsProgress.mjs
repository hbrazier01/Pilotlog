/**
 * acsProgress.mjs: the ACS progress field of the student record summary, computed by plain JS. This is the
 * reference the MoonBit ACS kernel (public/js/rules/acs.js) is differential-tested against, and the code that
 * produces the response: the kernel only runs as a shadow compare behind PILOTLOG_ENABLE_MB_KERNEL.
 *
 * Counts and the overall percent come from the checkride module's own buildAcsChecklist (the production
 * code the kernel's table and arithmetic are compared with); the per-area figures are computed here.
 * Prototype computation, not an FAA determination.
 */
import { buildAcsChecklist } from '../checkride/acs.mjs';
import { ACS_VECTOR, fieldFromVector, maskJs, normalizeParts } from '../../../../public/js/rules/acs-field.js';

/** The 86 figures (layout on checked_acs in moonbit/rules/acs/acs.mbt) for stored marks, in plain JS. */
export function acsVectorJs(marks) {
  const cl = buildAcsChecklist(marks && typeof marks === 'object' ? marks : {});
  const areas = cl.areas.filter((a) => a.tasks.length);
  const v = new Array(ACS_VECTOR).fill(0);
  v[0] = cl.counts.not_started; v[1] = cl.counts.introduced; v[2] = cl.counts.proficient; v[3] = cl.total; v[4] = cl.proficientPct;
  let complete = 0;
  areas.forEach((a, i) => {
    const prof = a.tasks.filter((t) => t.status === 'proficient').length;
    const intro = a.tasks.filter((t) => t.status === 'introduced').length;
    const size = a.tasks.length;
    const done = prof === size ? 1 : 0;
    complete += done;
    v[6 + i] = prof; v[22 + i] = intro; v[38 + i] = size; v[54 + i] = done; v[70 + i] = Math.round((prof / size) * 100);
  });
  v[5] = complete;
  return v;
}

/** The record's `acs` field for stored marks (default: every part disclosed). */
export function acsFieldJs(marks, parts) {
  return fieldFromVector(maskJs(acsVectorJs(marks), parts), normalizeParts(parts));
}

/** Stored marks ({ id: { status } }) from a buildAcsChecklist result, e.g. computeCheckride(...).acs. */
export function marksFromChecklist(checklist) {
  const marks = {};
  for (const a of (checklist && Array.isArray(checklist.areas)) ? checklist.areas : []) {
    for (const t of Array.isArray(a.tasks) ? a.tasks : []) if (t && t.id && t.status && t.status !== 'not_started') marks[t.id] = { status: t.status };
  }
  return marks;
}

/** Fictional SAMPLE marks for the demo pages (a student about 20 hours in). Not any real student. */
export const SAMPLE_ACS_MARKS = Object.freeze({
  'PA.I.A': { status: 'proficient' }, 'PA.I.B': { status: 'introduced' }, 'PA.I.C': { status: 'introduced' },
  'PA.II.A': { status: 'proficient' }, 'PA.II.B': { status: 'proficient' }, 'PA.II.C': { status: 'proficient' },
  'PA.II.D': { status: 'proficient' }, 'PA.II.F': { status: 'proficient' },
  'PA.III.A': { status: 'introduced' }, 'PA.III.B': { status: 'proficient' },
  'PA.IV.A': { status: 'proficient' }, 'PA.IV.B': { status: 'introduced' }, 'PA.IV.C': { status: 'introduced' },
  'PA.V.A': { status: 'proficient' }, 'PA.V.B': { status: 'introduced' },
  'PA.VII.A': { status: 'introduced' }, 'PA.VII.B': { status: 'introduced' },
  'PA.XII.A': { status: 'introduced' },
});
