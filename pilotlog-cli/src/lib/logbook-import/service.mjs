/**
 * Request-level logic shared by the accounts-v2 routes (studentRoutes.mjs) and the legacy stateless preview
 * (cockpitRoutes.mjs): body validation, preview payload, and the commit step. No Express, no storage: the caller
 * supplies the student's existing entries and saves the returned list.
 */
import { planImport, chooseRows, buildImportedEntries, newBatchId, MAX_LOGBOOK_ENTRIES } from './plan.mjs';
import { LIMITS } from './parse.mjs';

export const IMPORT_JSON_LIMIT = '1mb';
export const IMPORT_PATHS = Object.freeze({
  preview: '/api/cockpit/entries/import/preview',
  commit: '/api/cockpit/entries/import',
  batches: '/api/cockpit/entries/import/batches',
  undo: '/api/cockpit/entries/import/undo',
});
export const COMMIT_COOLDOWN_MS = 10_000;

/** Body text must be a string within the byte limit. */
export function readText(body) {
  const t = body && typeof body === 'object' ? body.text : undefined;
  if (typeof t !== 'string' || !t.trim()) return { error: 'Choose a file or paste your logbook CSV first.' };
  if (Buffer.byteLength(t) > LIMITS.maxBytes) return { error: 'That file is larger than 1 MB. Split it into smaller files.' };
  return { text: t };
}

/** Strip server-only structure before sending the plan to the browser (entries are display data only). */
export function previewPayload(plan, { signedIn, demo, existingCount = 0 }) {
  if (!plan.ok) return { ok: false, error: plan.error, errors: plan.errors || [plan.error], format: plan.format || null, signedIn, demo };
  return {
    ok: true, signedIn, demo, canImport: !!signedIn, unsigned: true,
    duplicateCheck: signedIn ? { against: 'your saved logbook', entries: existingCount } : { against: null, entries: 0 },
    format: plan.format, summary: plan.summary, columns: plan.columns, notes: plan.notes,
    rows: plan.rows.map((r) => ({
      id: r.id, line: r.line, status: r.status, selected: r.selected, warnings: r.warnings, reason: r.reason || '',
      preview: r.preview || '', duplicateOf: r.duplicateOf || null, device: !!r.device,
      entry: r.entry ? {
        date: r.entry.date, aircraftId: r.entry.aircraftId || '', from: r.entry.from || '', to: r.entry.to || '',
        totalTime: r.entry.totalTime, dual: r.entry.dual ?? 0, solo: r.entry.solo ?? 0, pic: r.entry.pic ?? 0, night: r.entry.night ?? 0,
        xc: r.entry.xc ?? 0, dayLandings: r.entry.dayLandings ?? 0, nightLandings: r.entry.nightLandings ?? 0, remarks: r.entry.remarks || '',
      } : null,
    })),
  };
}

/**
 * Confirmed import. Re-parses the text, re-runs duplicate detection against the CURRENT logbook, and returns
 * { status, body, entries? } where `entries` is the full list to save when status is 201.
 */
export function commitImport(body, existing, { now = new Date() } = {}) {
  if (body?.confirm !== true) return { status: 400, body: { error: 'Confirm the import before saving.' } };
  const t = readText(body);
  if (t.error) return { status: 400, body: { error: t.error } };
  const plan = planImport(t.text, existing, { today: now });
  if (!plan.ok) return { status: 400, body: { error: plan.error } };
  const { rows, ignored } = chooseRows(plan, { selected: body.selected, duplicateOverride: body.duplicateOverride });
  if (!rows.length) return { status: 400, body: { error: 'No flights selected to import.', ignored } };
  if (existing.length + rows.length > MAX_LOGBOOK_ENTRIES) {
    return { status: 400, body: { error: `Your logbook would pass ${MAX_LOGBOOK_ENTRIES.toLocaleString('en-US')} entries. Import fewer flights.` } };
  }
  const batchId = newBatchId();
  const imported = buildImportedEntries(rows, { batchId, format: plan.format, now });
  const hours = Math.round(imported.reduce((s, e) => s + e.totalTime, 0) * 10) / 10;
  return {
    status: 201,
    entries: [...existing, ...imported],
    body: { ok: true, imported: imported.length, ignored, totalHours: hours, batchId, unsigned: true, format: plan.format },
  };
}
