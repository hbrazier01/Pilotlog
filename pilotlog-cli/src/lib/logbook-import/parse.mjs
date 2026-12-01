/**
 * Logbook CSV parsing: ForeFlight's multi-section export and plain header-first CSVs.
 *
 * ForeFlight exports one file shaped like its import template:
 *
 *     ForeFlight Logbook Import,<notice text>        <- metadata preamble (ignored)
 *     (blank rows)
 *     Aircraft Table                                  <- section marker
 *     Text,Text,Text,YYYY,...                         <- column-type row (ignored)
 *     AircraftID,EquipmentType,TypeCode,...           <- header row
 *     N123AB,aircraft,C172,...                        <- one row per aircraft
 *     (blank rows)
 *     Flights Table
 *     Date,Text,Text,Text,Text,hhmm,...Decimal...     <- column-type row (ignored)
 *     Date,AircraftID,From,To,Route,TimeOut,...       <- header row
 *     2026-01-05,N123AB,KAPA,KAPA,,...                <- one row per flight
 *
 * Anything else with a recognisable Date + time header is treated as a plain CSV (header row first, columns matched by
 * name). This module only turns text into raw rows keyed by canonical field; mapping/validation is in plan.mjs.
 */
import { parseCsv, isBlankRecord } from './csv.mjs';

export const LIMITS = Object.freeze({ maxBytes: 1_000_000, maxRows: 2000 });

/** Cell values ForeFlight uses in the column-type row under each table marker. */
const TYPE_WORDS = new Set(['text', 'date', 'yyyy', 'hhmm', 'decimal', 'number', 'boolean', 'packed detail', 'datetime', 'integer', 'time', 'int']);

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Canonical logbook fields and the (normalised) header names that map to them.
 * ForeFlight names come first in each list; the rest cover common spreadsheet / other-app headers.
 */
export const FIELD_ALIASES = Object.freeze({
  date: ['date', 'flightdate', 'dateofflight'],
  aircraftId: ['aircraftid', 'aircraft', 'tailnumber', 'tail', 'registration', 'nnumber', 'ident', 'aircraftident', 'regn'],
  from: ['from', 'departure', 'dep', 'origin', 'departurepoint', 'fromairport'],
  to: ['to', 'arrival', 'arr', 'destination', 'dest', 'arrivalpoint', 'toairport'],
  route: ['route', 'routeofflight'],
  totalTime: ['totaltime', 'total', 'totalflighttime', 'totalduration', 'duration', 'hours', 'totalhours', 'flighttime'],
  pic: ['pic', 'pilotincommand', 'pictime'],
  dual: ['dualreceived', 'dual', 'dualrecvd', 'instructionreceived', 'dualinstructionreceived'],
  dualGiven: ['dualgiven', 'instructiongiven'],
  solo: ['solo', 'solotime'],
  night: ['night', 'nighttime'],
  xc: ['crosscountry', 'xc', 'xcountry', 'crosscountrytime', 'xctime'],
  actualInstrument: ['actualinstrument', 'actualinst', 'actual', 'imc', 'instrumentactual'],
  simulatedInstrument: ['simulatedinstrument', 'simulatedinst', 'siminstrument', 'simulatedinstr', 'hood', 'instrumentsimulated', 'siminst'],
  simulatedFlight: ['simulatedflight', 'simulator', 'sim', 'simtime', 'simulatortime'],
  dayLandings: ['daylandingsfullstop', 'daylandings', 'dayldg', 'dayldgs', 'daylandingfullstop', 'landingsday'],
  nightLandings: ['nightlandingsfullstop', 'nightlandings', 'nightldg', 'nightldgs', 'nightlandingfullstop', 'landingsnight'],
  allLandings: ['alllandings', 'landings', 'totallandings'],
  nightTakeoffs: ['nighttakeoffs', 'nighttakeoff'],
  remarks: ['pilotcomments', 'remarks', 'comments', 'notes', 'comment', 'remark', 'pilotremarks'],
});

/** Columns we recognise but deliberately do not import (shown in the preview as "not imported"). */
const KNOWN_IGNORED = new Set([
  'timeout', 'timeoff', 'timeon', 'timein', 'onduty', 'offduty', 'sic', 'picus', 'multipilot', 'ifr', 'examiner', 'nvg', 'nvgops',
  'distance', 'daytakeoffs', 'hobbsstart', 'hobbsend', 'tachstart', 'tachend', 'holds', 'groundtraining', 'groundtraininggiven',
  'instructorname', 'instructorcomments', 'flightreview', 'checkride', 'ipc', 'nvgproficiency', 'faa6158',
]);
const IGNORED_PATTERNS = [/^approach\d+$/, /^person\d+$/, /^custom/];

const ALIAS_TO_FIELD = (() => {
  const m = new Map();
  for (const [field, list] of Object.entries(FIELD_ALIASES)) for (const a of list) if (!m.has(a)) m.set(a, field);
  return m;
})();

const FIELD_LABEL = { dualGiven: 'DualGiven' };

/** @returns {{ columns: {index:number,name:string,field:string|null}[], mapped: Record<string, number> }} */
export function mapHeader(headerCells) {
  const columns = [], mapped = {};
  headerCells.forEach((raw, index) => {
    const name = String(raw ?? '').trim();
    const key = norm(name);
    let field = key ? ALIAS_TO_FIELD.get(key) || null : null;
    if (field && mapped[field] !== undefined) field = null; // first matching column wins
    if (field) mapped[field] = index;
    columns.push({ index, name, field });
  });
  return { columns, mapped };
}

const isTypeRow = (cells) => {
  const filled = cells.map((c) => String(c ?? '').trim().toLowerCase()).filter(Boolean);
  return filled.length > 0 && filled.every((c) => TYPE_WORDS.has(c));
};
const markerOf = (rec) => {
  const first = String(rec.cells[0] ?? '').trim().toLowerCase();
  if (first !== 'aircraft table' && first !== 'flights table') return null;
  return rec.cells.slice(1).every((c) => String(c).trim() === '') ? first : null;
};

function sectionRows(records, start, end) {
  // Returns { header, headerLine, rows } for records[start..end) (start is the first record after the marker).
  let i = start;
  while (i < end && isBlankRecord(records[i])) i++;
  if (i < end && isTypeRow(records[i].cells)) i++;
  while (i < end && isBlankRecord(records[i])) i++;
  if (i >= end) return { header: null, headerLine: 0, rows: [], blank: 0 };
  const header = records[i];
  const rows = [];
  let blank = 0;
  for (let j = i + 1; j < end; j++) {
    if (isBlankRecord(records[j])) { blank++; continue; }
    rows.push(records[j]);
  }
  return { header: header.cells, headerLine: header.line, rows, blank };
}

/**
 * Parse logbook text into { format, columns, rows, aircraft, ... }. Never throws; problems are returned in `errors`
 * (file-level) and `skipped` (rows that could not be read as flights).
 *
 * rows[i] = { line, raw: Record<field,string>, cellCount }
 */
export function parseLogbookText(input, { maxRows = LIMITS.maxRows } = {}) {
  const out = {
    format: null, delimiter: ',', metadata: [], aircraft: [], columns: [], mapped: {}, rows: [], skipped: [],
    emptyRows: 0, errors: [], notes: [], notImported: [], unrecognizedColumns: [],
  };
  const text = String(input ?? '');
  if (!text.trim()) { out.errors.push('The file is empty.'); return out; }

  const { delimiter, records } = parseCsv(text);
  out.delimiter = delimiter;

  const markers = [];
  records.forEach((r, idx) => { const m = markerOf(r); if (m) markers.push({ idx, kind: m }); });
  const flightsMarker = markers.find((m) => m.kind === 'flights table');

  let header = null, dataRecords = [], headerLine = 0;
  if (flightsMarker) {
    out.format = 'foreflight';
    const firstMarker = markers[0].idx;
    out.metadata = records.slice(0, firstMarker).filter((r) => !isBlankRecord(r))
      .map((r) => r.cells.map((c) => c.trim()).filter(Boolean).join(' ').slice(0, 160));
    const acMarker = markers.find((m) => m.kind === 'aircraft table');
    if (acMarker) {
      const next = markers.find((m) => m.idx > acMarker.idx);
      const sec = sectionRows(records, acMarker.idx + 1, next ? next.idx : records.length);
      if (sec.header) {
        const { mapped } = mapAircraftHeader(sec.header);
        out.aircraft = sec.rows.map((r) => ({
          aircraftId: cellAt(r.cells, mapped.aircraftid).toUpperCase(),
          equipmentType: cellAt(r.cells, mapped.equipmenttype).toLowerCase(),
          typeCode: cellAt(r.cells, mapped.typecode),
          make: cellAt(r.cells, mapped.make),
          model: cellAt(r.cells, mapped.model),
          category: cellAt(r.cells, mapped.category).toLowerCase(),
          class: cellAt(r.cells, mapped.class).toLowerCase(),
        })).filter((a) => a.aircraftId);
      }
    }
    const nextAfterFlights = markers.find((m) => m.idx > flightsMarker.idx);
    const sec = sectionRows(records, flightsMarker.idx + 1, nextAfterFlights ? nextAfterFlights.idx : records.length);
    header = sec.header; headerLine = sec.headerLine; dataRecords = sec.rows; out.emptyRows = sec.blank;
    if (!header) { out.errors.push('Found "Flights Table" but no header row or flights below it.'); return out; }
  } else {
    // Plain CSV: the first non-blank row that looks like a header (has a recognisable Date column) is the header.
    const firstIdx = records.findIndex((r) => !isBlankRecord(r) && mapHeader(r.cells).mapped.date !== undefined);
    if (firstIdx < 0) {
      out.format = 'unknown';
      out.errors.push('Could not find a header row with a Date column. Expected a ForeFlight logbook export or a CSV whose first row has column names such as Date, AircraftID, From, To, TotalTime.');
      return out;
    }
    out.format = 'generic';
    out.metadata = records.slice(0, firstIdx).filter((r) => !isBlankRecord(r)).map((r) => r.cells.map((c) => c.trim()).filter(Boolean).join(' ').slice(0, 160));
    header = records[firstIdx].cells; headerLine = records[firstIdx].line;
    for (let j = firstIdx + 1; j < records.length; j++) {
      if (isBlankRecord(records[j])) { out.emptyRows++; continue; }
      dataRecords.push(records[j]);
    }
  }

  const { columns, mapped } = mapHeader(header);
  out.columns = columns; out.mapped = mapped;
  if (mapped.date === undefined) { out.errors.push('No Date column found in the flights header.'); return out; }
  if (mapped.totalTime === undefined && mapped.simulatedFlight === undefined) {
    out.errors.push('No total-time column found (expected TotalTime, Total, Hours or similar).'); return out;
  }
  if (dataRecords.length > maxRows) {
    out.errors.push(`This file has ${dataRecords.length.toLocaleString('en-US')} rows; the limit is ${maxRows.toLocaleString('en-US')} per import. Split it into smaller files.`);
    return out;
  }

  // header width = last non-empty header cell
  let width = header.length;
  while (width > 0 && !String(header[width - 1] ?? '').trim()) width--;

  const usedExtra = new Set();
  for (const rec of dataRecords) {
    if (rec.unterminated) {
      out.skipped.push({ line: rec.line, reason: 'A quoted field is never closed, so the rest of the file could not be read from this line.', preview: previewOf(rec.cells) });
      continue;
    }
    // trailing empty cells are normal (spreadsheet padding)
    let n = rec.cells.length;
    while (n > 0 && !String(rec.cells[n - 1] ?? '').trim()) n--;
    if (n > width) {
      out.skipped.push({ line: rec.line, reason: `Row has ${n} filled columns but the header has ${width}. A comma inside a value probably needs quotes.`, preview: previewOf(rec.cells) });
      continue;
    }
    const raw = {};
    for (const [field, idx] of Object.entries(mapped)) raw[field] = String(rec.cells[idx] ?? '').trim();
    columns.forEach((c) => {
      if (!c.field && c.name && String(rec.cells[c.index] ?? '').trim()) usedExtra.add(c.name);
    });
    out.rows.push({ line: rec.line, raw, cellCount: n });
  }

  // Report columns that carried data but were not imported, separating "known, intentionally skipped" from unknown.
  for (const c of columns) {
    if (!c.name) continue;
    const key = norm(c.name);
    const mappedTo = c.field;
    if (!mappedTo && usedExtra.has(c.name)) {
      const known = KNOWN_IGNORED.has(key) || IGNORED_PATTERNS.some((re) => re.test(key));
      (known ? out.notImported : out.unrecognizedColumns).push(c.name);
    } else if (mappedTo === 'dualGiven') {
      if (dataRecords.some((r) => String(r.cells?.[c.index] ?? '').trim())) out.notImported.push(FIELD_LABEL.dualGiven);
    }
  }
  out.headerLine = headerLine;
  return out;
}

function mapAircraftHeader(cells) {
  const mapped = {};
  cells.forEach((c, i) => { const k = norm(c); if (k && mapped[k] === undefined) mapped[k] = i; });
  return { mapped };
}
const cellAt = (cells, idx) => (idx === undefined ? '' : String(cells[idx] ?? '').trim());
const previewOf = (cells) => cells.map((c) => String(c).trim()).filter(Boolean).join(', ').slice(0, 100);
