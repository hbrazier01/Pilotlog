/**
 * Undo a CSV import batch: list the student's recent unsigned import batches, and remove only the entries that
 * still belong to a given batch AND are still unsigned csv-import rows. Pure functions (no I/O).
 *
 * Safety invariants (all must hold before an entry is removed):
 *  - It belongs to this student (the caller supplies that student's entries only).
 *  - source === 'csv-import'
 *  - unsigned === true
 *  - importBatch matches the requested batch id
 *  - It carries no signature / endorsement / instructor field (even if source + unsigned look right)
 *
 * Manual entries, Ramp Mode entries, other import batches, and any signed row are left untouched.
 * Re-undoing an already-undone (or never-seen) batch is a no-op: removed === 0, no error.
 */
import { IMPORT_SOURCE } from './plan.mjs';

export const BATCH_ID_RE = /^[0-9a-f]{12}$/;
export const MAX_LISTED_BATCHES = 25;

const SIGNED_KEYS = ['signed', 'cfiSigned'];
const SIGNED_TEXT_KEYS = ['cfiSignature', 'signature', 'endorsement', 'instructor'];

/** True only when this entry is safe to delete as part of undoing `batchId`. */
export function isUndoableImportEntry(e, batchId) {
  if (!e || typeof e !== 'object') return false;
  if (e.source !== IMPORT_SOURCE) return false;
  if (e.unsigned !== true) return false;
  if (e.importBatch !== batchId) return false;
  if (!BATCH_ID_RE.test(batchId)) return false;
  for (const k of SIGNED_KEYS) if (e[k] === true) return false;
  for (const k of SIGNED_TEXT_KEYS) if (e[k]) return false;
  return true;
}

function r1(v) { return Math.round(v * 10) / 10; }

/**
 * Recent undoable import batches, newest first, derived from the student's current entries (no extra table).
 * Batches whose remaining rows are all signed (or otherwise not undoable) are omitted.
 */
export function listImportBatches(entries, { limit = MAX_LISTED_BATCHES } = {}) {
  const map = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    const id = typeof e?.importBatch === 'string' ? e.importBatch : '';
    if (!isUndoableImportEntry(e, id)) continue;
    let b = map.get(id);
    if (!b) {
      b = {
        batchId: id, count: 0, hours: 0, importedAt: e.createdAt || '',
        format: e.importFormat === 'foreflight' ? 'foreflight' : 'csv',
        dateFrom: e.date || '', dateTo: e.date || '',
      };
      map.set(id, b);
    }
    b.count += 1;
    b.hours += Number(e.totalTime) || 0;
    if (e.createdAt && (!b.importedAt || e.createdAt < b.importedAt)) b.importedAt = e.createdAt;
    if (e.date && (!b.dateFrom || e.date < b.dateFrom)) b.dateFrom = e.date;
    if (e.date && (!b.dateTo || e.date > b.dateTo)) b.dateTo = e.date;
    if (e.importFormat === 'foreflight') b.format = 'foreflight';
  }
  return [...map.values()]
    .map((b) => ({ ...b, hours: r1(b.hours) }))
    .sort((a, c) => (c.importedAt || '').localeCompare(a.importedAt || '') || c.batchId.localeCompare(a.batchId))
    .slice(0, Math.max(0, Number(limit) || 0));
}

/**
 * Remove undoable rows for `batchId`. Invalid ids return a 400 payload; a valid id with nothing left to remove
 * is success with removed: 0 (idempotent). `kept` is the number of same-batch rows left because they were not undoable.
 */
export function undoImportBatch(entries, batchId) {
  if (!BATCH_ID_RE.test(typeof batchId === 'string' ? batchId : '')) {
    return { ok: false, status: 400, error: 'That import could not be found.' };
  }
  const list = Array.isArray(entries) ? entries : [];
  const next = [];
  let removed = 0;
  let kept = 0;
  for (const e of list) {
    if (isUndoableImportEntry(e, batchId)) { removed += 1; continue; }
    if (e && e.source === IMPORT_SOURCE && e.importBatch === batchId) kept += 1;
    next.push(e);
  }
  return { ok: true, status: 200, batchId, removed, kept, entries: next, batches: listImportBatches(next) };
}
