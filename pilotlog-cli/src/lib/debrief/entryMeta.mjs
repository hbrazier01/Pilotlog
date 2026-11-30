/**
 * Server-side rules for logbook entries created by the Post-Flight Debrief (source 'debrief').
 *
 *  - The student must have reviewed the draft: the request carries confirmed === true (set only by the
 *    review screen's confirm control). Without it the entry is rejected and nothing is written.
 *  - Debrief metadata is re-validated here against the same ACS reference the browser uses; unknown task
 *    codes, invented standards and grade-like wording are dropped.
 *  - A debrief entry is a student's own record. It is UNSIGNED: no instructor, signature or endorsement
 *    field is accepted or stored (sanitizeEntry only copies allow-listed fields).
 */
import { isDebriefTask, isDebriefSkill } from '../../../../public/js/debrief/acs-ref.js';
import { isObservational } from '../../../../public/js/debrief/extractor.js';

/** Allowed values for entry.source. Entries without a source are manual entries (unchanged behaviour). */
export const ENTRY_SOURCES = Object.freeze(['debrief']);
export const CONFIRM_REQUIRED = 'review and confirm the debrief before saving';

const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function sanitizeDebriefMeta(input) {
  const d = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const tasks = [...new Set((Array.isArray(d.acsTasks) ? d.acsTasks : []).map(String).filter(isDebriefTask))].slice(0, 30);
  const observations = (Array.isArray(d.observations) ? d.observations : []).slice(0, 20)
    .filter((o) => o && isDebriefTask(o.code) && isObservational(str(o.text, 160)))
    .map((o) => {
      const standard = isDebriefSkill(o.standard) && String(o.standard).startsWith(o.code + '.') ? o.standard : null;
      return { code: o.code, text: str(o.text, 160), standard };
    });
  for (const o of observations) if (!tasks.includes(o.code)) tasks.push(o.code);
  const strengths = [...new Set((Array.isArray(d.strengths) ? d.strengths : []).map(String).filter((c) => tasks.includes(c)))];
  const extractor = /^[a-z0-9._-]{1,40}$/i.test(String(d.extractor || '')) ? String(d.extractor) : 'unknown';
  return { extractor, acsTasks: tasks, observations, strengths, reviewedByStudent: true, unsigned: true };
}

/** Applied by sanitizeEntry for new (non-partial) entries. Throws on an unknown source or a missing confirmation. */
export function applyEntrySource(input, out) {
  if (input.source === undefined || input.source === null || input.source === '') return out;
  const source = String(input.source);
  if (!ENTRY_SOURCES.includes(source)) throw new Error('unknown entry source');
  if (source === 'debrief') {
    if (input.confirmed !== true) throw new Error(CONFIRM_REQUIRED);
    out.source = 'debrief';
    out.debrief = sanitizeDebriefMeta(input.debrief);
  }
  return out;
}
