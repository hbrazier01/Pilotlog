/**
 * Logbook import planning: turn parsed rows into validated, sanitized entry candidates, flag duplicates, and build the
 * final entries for a confirmed import. Pure functions (no I/O, no clock unless passed in) so the same code backs the
 * preview, the commit, and the tests.
 *
 * Invariants:
 *  - The server re-parses the submitted text on commit; the client never supplies entry objects.
 *  - Every entry goes through sanitizeEntry (same validation as a hand-typed flight).
 *  - Imported entries are UNSIGNED: source 'csv-import', unsigned: true, and no instructor / signature / endorsement
 *    field is ever read from the file (InstructorName, InstructorComments, FlightReview, IPC, Checkride ... are ignored).
 */
import crypto from 'node:crypto';
import { sanitizeEntry } from '../cockpit/entries.mjs';
import { parseLogbookText, LIMITS } from './parse.mjs';

export const IMPORT_SOURCE = 'csv-import';
export const MAX_LOGBOOK_ENTRIES = 5000;

const DEVICE_EQUIPMENT = new Set(['ffs', 'ftd', 'atd', 'aatd', 'batd', 'pcatd', 'simulator', 'sim', 'device']);
const DEVICE_CLASS = new Set(['ffs', 'ftd', 'atd']);

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

/** "2.5" → 2.5, "1:30" → 1.5 (converted), "" → null, junk → NaN. */
export function parseHours(raw) {
  const s = String(raw ?? '').trim();
  if (s === '') return { value: null };
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return { value: Number(s) };
  const hm = s.match(/^(\d+):([0-5]\d)$/);
  if (hm) return { value: Number(hm[1]) + Number(hm[2]) / 60, converted: true };
  return { value: NaN };
}

const validYmd = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const ymd = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** @returns {{ date?: string, warning?: string, error?: string }} */
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { error: 'Date is missing.' };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validYmd(y, mo, d) ? { date: ymd(y, mo, d) } : { error: `Date "${s}" is not a real calendar date.` };
  }
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[T ].*)?$/);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
    let mo = a, d = b, warning;
    if (a > 12 && b <= 12) { mo = b; d = a; warning = `Date "${s}" read as day/month/year.`; }
    else if (a <= 12 && b <= 12 && a !== b) warning = `Date "${s}" is ambiguous; read as month/day/year.`;
    return validYmd(y, mo, d) ? { date: ymd(y, mo, d), ...(warning ? { warning } : {}) } : { error: `Date "${s}" is not a real calendar date.` };
  }
  return { error: `Date "${s}" is not recognised. Use YYYY-MM-DD.` };
}

const isDeviceAircraft = (ac) => !!ac && (DEVICE_EQUIPMENT.has(ac.equipmentType) || DEVICE_CLASS.has(ac.class) || ac.category === 'simulator');

/**
 * Map one parsed row to an entry candidate.
 * @returns {{ entry?: object, warnings: string[], error?: string, sourceTotal?: number, device?: boolean }}
 */
export function mapFlight(raw, { aircraftById = new Map(), today = new Date() } = {}) {
  const warnings = [];
  const D = parseDate(raw.date);
  if (D.error) return { warnings, error: D.error };
  if (D.warning) warnings.push(D.warning);
  const year = Number(D.date.slice(0, 4));
  if (year < 1950) return { warnings, error: `Date ${D.date} is before 1950.` };
  const limit = new Date(today.getTime() + 36 * 3600 * 1000).toISOString().slice(0, 10);
  if (D.date > limit) warnings.push(`Date ${D.date} is in the future.`);

  const NUMERIC = { totalTime: 'TotalTime', pic: 'PIC', dual: 'DualReceived', solo: 'Solo', night: 'Night', xc: 'CrossCountry',
    actualInstrument: 'ActualInstrument', simulatedInstrument: 'SimulatedInstrument', simulatedFlight: 'SimulatedFlight' };
  const num = {};
  for (const [field, label] of Object.entries(NUMERIC)) {
    const p = parseHours(raw[field]);
    if (p.value === null || p.value === undefined) continue;
    if (!Number.isFinite(p.value)) {
      if (field === 'totalTime') return { warnings, error: `${label} "${raw[field]}" is not a number.` };
      warnings.push(`${label} "${raw[field]}" is not a number and was left out.`); continue;
    }
    if (p.value < 0) {
      if (field === 'totalTime') return { warnings, error: `${label} is negative.` };
      warnings.push(`${label} is negative and was left out.`); continue;
    }
    if (p.converted) warnings.push(`${label} "${raw[field]}" converted from H:MM to ${r2(p.value)} hours.`);
    num[field] = p.value;
  }
  const counts = {};
  for (const [field, label] of [['dayLandings', 'DayLandingsFullStop'], ['nightLandings', 'NightLandingsFullStop'], ['nightTakeoffs', 'NightTakeoffs'], ['allLandings', 'AllLandings']]) {
    const s = String(raw[field] ?? '').trim();
    if (s === '') continue;
    const v = Number(s);
    if (!Number.isFinite(v) || v < 0) { warnings.push(`${label} "${s}" is not a valid count and was left out.`); continue; }
    if (!Number.isInteger(v)) warnings.push(`${label} ${s} is not a whole number; rounded.`);
    counts[field] = Math.round(v);
  }

  const aircraftId = String(raw.aircraftId ?? '').trim().toUpperCase();
  const ac = aircraftById.get(aircraftId);
  if (aircraftById.size && aircraftId && !ac) warnings.push(`Aircraft ${aircraftId} is not listed in the Aircraft Table.`);
  let device = isDeviceAircraft(ac);
  let total = num.totalTime ?? 0;
  if (!(total > 0) && num.simulatedFlight > 0) {
    total = num.simulatedFlight;
    if (!device) { device = true; warnings.push('Only simulator time was recorded; imported as a training-device session.'); }
  } else if (device && !(total > 0)) {
    return { warnings, error: 'Training-device row has no time.' };
  } else if (num.simulatedFlight > 0 && !device) {
    warnings.push('SimulatedFlight time is not imported separately (the row also has flight time).');
  }
  if (!(total > 0)) return { warnings, error: 'No flight time on this row (ground or other non-flight entry).' };
  if (total > 24) return { warnings, error: `Total time ${total} is more than 24 hours.` };

  for (const [field, label] of [['pic', 'PIC'], ['dual', 'DualReceived'], ['solo', 'Solo'], ['night', 'Night'], ['xc', 'CrossCountry'],
    ['actualInstrument', 'ActualInstrument'], ['simulatedInstrument', 'SimulatedInstrument']]) {
    if (num[field] > total + 0.051) warnings.push(`${label} ${r2(num[field])} exceeds total time ${r2(total)}.`);
  }

  const from = String(raw.from ?? '').trim().toUpperCase();
  const to = String(raw.to ?? '').trim().toUpperCase();
  const route = String(raw.route ?? '').replace(/\s+/g, ' ').trim();
  const comments = String(raw.remarks ?? '').replace(/\s+/g, ' ').trim();
  const routeNote = route && route.toUpperCase() !== `${from} ${to}`.trim() ? `Route: ${route}` : '';
  let remarks = [comments, routeNote && (comments ? `[${routeNote}]` : routeNote)].filter(Boolean).join(' ');
  if (remarks.length > 500) { remarks = remarks.slice(0, 500); warnings.push('Comments were longer than 500 characters and were shortened.'); }
  if (from.length > 40 || to.length > 40 || aircraftId.length > 40) warnings.push('A very long airport or aircraft value was shortened to 40 characters.');

  const candidate = {
    date: D.date, totalTime: total, aircraftId, from, to, remarks,
    dual: num.dual ?? 0, solo: num.solo ?? 0,
    ...(num.pic !== undefined ? { pic: num.pic } : {}), ...(num.night !== undefined ? { night: num.night } : {}),
    ...(num.xc !== undefined ? { xc: num.xc } : {}),
    ...(num.actualInstrument !== undefined ? { actualInstrument: num.actualInstrument } : {}),
    ...(num.simulatedInstrument !== undefined ? { simulatedInstrument: num.simulatedInstrument } : {}),
    ...(counts.dayLandings !== undefined ? { dayLandings: counts.dayLandings } : {}),
    ...(counts.nightLandings !== undefined ? { nightLandings: counts.nightLandings } : {}),
    ...(counts.nightTakeoffs !== undefined ? { nightTakeoffs: counts.nightTakeoffs } : {}),
  };
  if (counts.allLandings > 0 && !counts.dayLandings && !counts.nightLandings) {
    warnings.push(`AllLandings is ${counts.allLandings} but no full-stop landings were recorded; landings were not imported.`);
  }
  let entry;
  try { entry = sanitizeEntry(candidate); } catch (err) { return { warnings, error: String(err.message || err) }; }
  // sanitizeEntry only keeps allow-listed fields; dual/solo default to 0 so an imported flight is never counted as dual by default.
  entry.dual = entry.dual ?? 0; entry.solo = entry.solo ?? 0;
  return { entry, warnings, device, sourceTotal: total };
}

const norm = (s) => String(s ?? '').trim().toUpperCase();

/** Does `a` look like the same flight as `b`? (date + aircraft + total time, with airports compared when both have them.) */
export function sameFlight(a, b) {
  if (!a || !b || a.date !== b.date) return false;
  if (Math.abs((Number(a.totalTime) || 0) - (Number(b.totalTime) || 0)) >= 0.05) return false;
  if (norm(a.aircraftId) !== norm(b.aircraftId)) return false;
  const fa = norm(a.from), fb = norm(b.from), ta = norm(a.to), tb = norm(b.to);
  if (fa && fb && fa !== fb) return false;
  if (ta && tb && ta !== tb) return false;
  return true;
}

/**
 * Build the import plan.
 * @param {string} text            raw file text
 * @param {object[]} existing      the student's current entries (duplicate check); [] when there is no logbook to compare
 * @returns plan { ok, error?, format, summary, rows, columns, notes, ... }
 */
export function planImport(text, existing = [], { today = new Date(), maxBytes = LIMITS.maxBytes } = {}) {
  const raw = String(text ?? '');
  if (Buffer.byteLength(raw) > maxBytes) {
    return { ok: false, error: `That file is larger than ${Math.round(maxBytes / 1_000_000)} MB. Split it into smaller files.` };
  }
  const parsed = parseLogbookText(raw);
  if (parsed.errors.length) return { ok: false, error: parsed.errors[0], errors: parsed.errors, format: parsed.format };

  const aircraftById = new Map(parsed.aircraft.map((a) => [a.aircraftId, a]));
  const rows = [];
  const accepted = []; // entries already accepted from this file (for in-file duplicate checks)

  const combined = [
    ...parsed.skipped.map((s) => ({ line: s.line, skipped: s })),
    ...parsed.rows.map((r) => ({ line: r.line, row: r })),
  ].sort((a, b) => a.line - b.line);

  for (const item of combined) {
    const base = { line: item.line, warnings: [], entry: null, device: false };
    if (item.skipped) { rows.push({ ...base, status: 'skipped', reason: item.skipped.reason, preview: item.skipped.preview }); continue; }
    const m = mapFlight(item.row.raw, { aircraftById, today });
    if (m.error) {
      rows.push({ ...base, status: 'skipped', warnings: m.warnings, reason: m.error,
        preview: [item.row.raw.date, item.row.raw.aircraftId, item.row.raw.from, item.row.raw.to].filter(Boolean).join(' · ') });
      continue;
    }
    const row = { ...base, entry: m.entry, warnings: m.warnings, device: !!m.device, sourceTotal: m.sourceTotal };
    const dupExisting = existing.find((e) => sameFlight(m.entry, e));
    const dupFile = !dupExisting ? accepted.find((a) => sameFlight(m.entry, a.entry)) : null;
    if (dupExisting) { row.status = 'duplicate'; row.duplicateOf = { kind: 'logbook', date: dupExisting.date, aircraftId: dupExisting.aircraftId || '', totalTime: dupExisting.totalTime }; }
    else if (dupFile) { row.status = 'duplicate'; row.duplicateOf = { kind: 'file', line: dupFile.line }; }
    else row.status = m.warnings.length ? 'warning' : 'ok';
    if (row.status !== 'duplicate') accepted.push({ entry: m.entry, line: item.line });
    rows.push(row);
  }
  rows.forEach((r, i) => { r.id = i; r.selected = r.status === 'ok' || r.status === 'warning'; });

  const sel = rows.filter((r) => r.selected);
  const sum = (k) => r1(sel.reduce((s, r) => s + (Number(r.entry[k]) || 0), 0));
  const int = (k) => sel.reduce((s, r) => s + (Number(r.entry[k]) || 0), 0);
  const dates = sel.map((r) => r.entry.date).sort();
  const byAc = new Map();
  for (const r of sel) {
    const id = r.entry.aircraftId || '(none)';
    const g = byAc.get(id) || { aircraftId: id, flights: 0, hours: 0, device: false };
    g.flights++; g.hours += r.entry.totalTime; g.device = g.device || r.device;
    byAc.set(id, g);
  }
  const notes = [];
  if (sel.some((r) => Math.abs(r.sourceTotal - r.entry.totalTime) > 0.0001)) {
    notes.push('PilotLog logbook entries keep time to the nearest tenth of an hour, so ForeFlight hundredths are rounded per flight.');
  }
  if (parsed.mapped.dual === undefined) notes.push('No dual-received column was found, so dual time is set to 0 on every imported flight.');
  if (parsed.metadata.length) notes.push(`${parsed.metadata.length} header line${parsed.metadata.length === 1 ? '' : 's'} before the data ${parsed.metadata.length === 1 ? 'was' : 'were'} ignored.`);

  return {
    ok: true,
    format: parsed.format,
    delimiter: parsed.delimiter,
    unsigned: true,
    summary: {
      rowsInFile: rows.length,
      importable: rows.filter((r) => r.status === 'ok' || r.status === 'warning').length,
      withWarnings: rows.filter((r) => r.status === 'warning').length,
      duplicates: rows.filter((r) => r.status === 'duplicate').length,
      skipped: rows.filter((r) => r.status === 'skipped').length,
      emptyRows: parsed.emptyRows,
      hours: {
        total: sum('totalTime'), dual: sum('dual'), solo: sum('solo'), pic: sum('pic'), night: sum('night'), xc: sum('xc'),
        actualInstrument: sum('actualInstrument'), simulatedInstrument: sum('simulatedInstrument'),
        dayLandings: int('dayLandings'), nightLandings: int('nightLandings'),
      },
      sourceTotalHours: r2(sel.reduce((s, r) => s + (r.sourceTotal || 0), 0)),
      dateRange: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
      aircraft: [...byAc.values()].map((g) => ({ ...g, hours: r1(g.hours) })).sort((a, b) => b.hours - a.hours),
    },
    columns: { mapped: parsed.columns.filter((c) => c.field).map((c) => ({ name: c.name, field: c.field })), notImported: parsed.notImported, unrecognized: parsed.unrecognizedColumns },
    notes,
    rows,
  };
}

/**
 * Pick the rows to save. Duplicates are only included when their id is also in `duplicateOverride`.
 * @returns {{ rows: object[], ignored: number }}
 */
export function chooseRows(plan, { selected = [], duplicateOverride = [] } = {}) {
  const want = new Set((Array.isArray(selected) ? selected : []).map(Number).filter(Number.isInteger));
  const force = new Set((Array.isArray(duplicateOverride) ? duplicateOverride : []).map(Number).filter(Number.isInteger));
  const rows = [];
  let ignored = 0;
  for (const r of plan.rows) {
    if (!want.has(r.id)) continue;
    if (!r.entry || r.status === 'skipped') { ignored++; continue; }
    if (r.status === 'duplicate' && !force.has(r.id)) { ignored++; continue; }
    rows.push(r);
  }
  return { rows, ignored };
}

/** Final entries for a confirmed import: unsigned, tagged with source + batch, and never carrying signature fields. */
export function buildImportedEntries(rows, { batchId, format, now = new Date(), newId = () => crypto.randomBytes(8).toString('hex') }) {
  const createdAt = now.toISOString();
  return rows.map((r) => {
    const body = sanitizeEntry(r.entry); // re-validate: never trust the plan object's shape
    return {
      id: newId(), ...body,
      dual: body.dual ?? 0, solo: body.solo ?? 0, from: body.from || '', to: body.to || body.from || '', createdAt,
      ...(r.device ? { device: true } : {}),
      source: IMPORT_SOURCE, importFormat: format === 'foreflight' ? 'foreflight' : 'csv', importBatch: batchId, unsigned: true,
    };
  });
}

export const newBatchId = () => crypto.randomBytes(6).toString('hex');
