/**
 * PilotLog rules kernel, slice 2: logbook totals in tenths of an hour.
 * Prototype computation, not an FAA determination. A total here is arithmetic over what the
 * pilot logged; it says nothing about whether any requirement is met or any flight was legal.
 *
 * Thin JS adapter over the MoonBit kernel compiled to JS (./totals-kernel.mbt.js, generated from
 * moonbit/rules by scripts/build-moonbit-totals.sh and committed). The adapter:
 *   1. converts each logged number to an integer (hours -> tenths of an hour, counts as-is),
 *   2. splits ANY number of entries into fixed chunks of 64 (the last one padded with zero entries),
 *   3. runs the machine-proven kernel on each chunk and adds the chunk results (plain Number
 *      addition: exact, every total stays far below 2^53).
 * Chunk sums, the per-entry rule check and the "entry rules carry into the totals" guarantee come
 * from the proven kernel. Steps 1-3 (rounding, chunking, combining) are tested, not proven.
 * Pure ES module with no Node or DOM dependencies.
 */
import { totals_eval, kernel_version } from './totals-kernel.mbt.js';

export const KERNEL_VERSION = kernel_version();
export const CHUNK = 64;
export const PROTOTYPE_LABEL = 'Prototype computation, not an FAA determination.';
export const MAX_VALUE = 1000000; // per entry and column: 100,000 h (the cockpit form's own cap) or 1,000,000 counts

/** Kernel column order: 8 hour columns (tenths), then 5 count columns. */
export const HOUR_COLUMNS = ['total', 'dual', 'solo', 'pic', 'night', 'xc', 'actualInstrument', 'simulatedInstrument'];
export const COUNT_COLUMNS = ['dayLandings', 'nightLandings', 'approaches', 'holds', 'intercepts'];
export const COLUMNS = [...HOUR_COLUMNS, ...COUNT_COLUMNS];

const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/**
 * How each profile reads an entry, mirroring the production JS it is compared with:
 *   'api'     = computeTotals in pilotlog-cli/src/readApi.mjs (total = totalTime || total, PIC = pic)
 *   'cockpit' = entryTotals in pilotlog-cli/src/lib/cockpit/entries.mjs (PIC falls back to solo)
 */
export const PROFILES = {
  api: (e) => ({
    total: num(e.totalTime || e.total || 0), dual: num(e.dual), solo: num(e.solo), pic: num(e.pic), night: num(e.night), xc: num(e.xc),
    actualInstrument: num(e.actualInstrument), simulatedInstrument: num(e.simulatedInstrument),
    dayLandings: num(e.dayLandings), nightLandings: num(e.nightLandings), approaches: num(e.approaches), holds: num(e.holds), intercepts: num(e.intercepts),
  }),
  cockpit: (e) => ({
    total: num(e.totalTime), dual: num(e.dual), solo: num(e.solo), pic: num(e.pic) || num(e.solo), night: num(e.night), xc: num(e.xc),
    actualInstrument: 0, simulatedInstrument: 0, dayLandings: 0, nightLandings: 0, approaches: 0, holds: 0, intercepts: 0,
  }),
};

/** One entry as 13 integers (tenths / counts) plus bookkeeping about how it was rounded. */
export function entryRow(e, profile = 'api') {
  const read = PROFILES[profile];
  if (!read) throw new RangeError(`totals: unknown profile ${profile}`);
  const raw = read(e && typeof e === 'object' ? e : {});
  const row = []; let offGrid = false;
  for (const c of COLUMNS) {
    const hours = HOUR_COLUMNS.includes(c);
    const scaled = hours ? raw[c] * 10 : raw[c];
    const v = Math.round(scaled);
    if (Math.abs(scaled - v) > 1e-9) offGrid = true;
    row.push(v);
  }
  return { row, offGrid };
}

/**
 * Totals over any number of logbook entries.
 *
 * Returns { label, kernel, profile, status: 'ok' | 'invalid', entries, chunks, tenths, hours,
 *   counts, rulesOk, firstInvalid, invalidChunks, offGrid }:
 *   tenths / hours   - the eight hour columns as tenths and as hours (tenths / 10)
 *   counts           - day/night landings, approaches, holds, intercepts
 *   rulesOk          - every entry satisfies the entry rules (dual + solo <= total, PIC / night /
 *                      XC <= total, actual + simulated instrument <= total, total <= 24 h, none negative).
 *                      When true, the same rules provably hold for the totals.
 *   firstInvalid     - index (in the input) of the first entry that breaks a rule, or null
 *   invalidChunks    - how many chunks contain a rule-breaking entry
 *   offGrid          - entries with a value not on the tenth-of-an-hour grid (rounded per entry)
 * status 'invalid' (nothing computed) when any value is negative or above MAX_VALUE.
 * The sums are always the exact sums of the rounded values, whether or not rules are broken.
 */
export function totalsSummary(entries, opts = {}) {
  const profile = opts.profile || 'api';
  const list = Array.isArray(entries) ? entries : [];
  const rows = []; let offGrid = 0;
  for (const e of list) { const r = entryRow(e, profile); rows.push(r.row); if (r.offGrid) offGrid++; }
  const base = { label: PROTOTYPE_LABEL, kernel: KERNEL_VERSION, profile, entries: list.length };
  const chunks = Math.ceil(rows.length / CHUNK);
  const sums = new Array(COLUMNS.length).fill(0);
  let firstInvalid = null, invalidChunks = 0;
  for (let c = 0; c < chunks; c++) {
    const flat = new Array(COLUMNS.length * CHUNK).fill(0);
    const n = Math.min(CHUNK, rows.length - c * CHUNK);
    for (let i = 0; i < n; i++) for (let k = 0; k < COLUMNS.length; k++) flat[k * CHUNK + i] = rows[c * CHUNK + i][k];
    const out = totals_eval(flat);
    if (out[0] !== 1) return { ...base, status: 'invalid', chunks, offGrid, rulesOk: false, firstInvalid: null, invalidChunks: 0, tenths: null, hours: null, counts: null };
    for (let k = 0; k < COLUMNS.length; k++) sums[k] += out[1 + k];
    const bad = out[14];
    // padded zero entries are valid, so a reported index is always a real entry
    if (bad >= 0) { invalidChunks++; if (firstInvalid === null) firstInvalid = c * CHUNK + bad; }
  }
  const tenths = {}, hours = {}, counts = {};
  HOUR_COLUMNS.forEach((c, k) => { tenths[c] = sums[k]; hours[c] = sums[k] / 10; });
  COUNT_COLUMNS.forEach((c, k) => { counts[c] = sums[HOUR_COLUMNS.length + k]; });
  return { ...base, status: 'ok', chunks, offGrid, rulesOk: invalidChunks === 0, firstInvalid, invalidChunks, tenths, hours, counts };
}
