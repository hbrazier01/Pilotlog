/**
 * Logbook CSV import (ForeFlight + plain CSV): parser, mapping, duplicate detection, idempotency, the unsigned-only
 * invariant, and public-repo hygiene. Pure unit tests: no network, no database. Synthetic data only
 * (test/fixtures/foreflight-synthetic.mjs).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parseCsv, sniffDelimiter } from '../pilotlog-cli/src/lib/logbook-import/csv.mjs';
import { parseLogbookText, mapHeader, LIMITS } from '../pilotlog-cli/src/lib/logbook-import/parse.mjs';
import { planImport, chooseRows, buildImportedEntries, mapFlight, parseDate, parseHours, sameFlight, IMPORT_SOURCE } from '../pilotlog-cli/src/lib/logbook-import/plan.mjs';
import { commitImport, previewPayload, readText } from '../pilotlog-cli/src/lib/logbook-import/service.mjs';
import { isUndoableImportEntry, listImportBatches, undoImportBatch, BATCH_ID_RE } from '../pilotlog-cli/src/lib/logbook-import/undo.mjs';
import { sanitizeEntry } from '../pilotlog-cli/src/lib/cockpit/entries.mjs';
import { isSimEntry } from '../pilotlog-cli/src/lib/handoff/summary.mjs';
import { foreflightExport, GOOD_FLIGHTS, BAD_ROWS, PLAIN_CSV, FLIGHT_COLUMNS, csvLine, flightRow } from './fixtures/foreflight-synthetic.mjs';

const TODAY = new Date('2026-06-01T12:00:00Z');
const byStatus = (plan, s) => plan.rows.filter((r) => r.status === s);

// ── CSV reader ───────────────────────────────────────────────────────────────
test('csv: quotes, doubled quotes, embedded commas and newlines, CRLF/CR/LF, BOM, trailing newline', () => {
  const { records } = parseCsv('\ufeffa,"b,1","say ""hi""","line1\nline2"\r\nx,y,z\rlast,,\n');
  assert.deepEqual(records.map((r) => r.cells), [['a', 'b,1', 'say "hi"', 'line1\nline2'], ['x', 'y', 'z'], ['last', '', '']]);
  assert.deepEqual(records.map((r) => r.line), [1, 3, 4], 'line numbers are physical lines (the quoted newline counts)');
  assert.deepEqual(parseCsv('').records, []);
  assert.deepEqual(parseCsv('\n\n').records.map((r) => r.cells), [[''], ['']]);
});

test('csv: unterminated quote is reported on the record, never throws', () => {
  const { records } = parseCsv('a,b\nc,"never closed\nd,e\n');
  assert.equal(records.length, 2);
  assert.equal(records[1].unterminated, true);
  assert.equal(records[1].line, 2);
});

test('csv: delimiter sniffing (comma default, tab, semicolon) ignores quoted text', () => {
  assert.equal(sniffDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(sniffDelimiter('a\tb\tc\n1\t2\t3'), '\t');
  assert.equal(sniffDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(sniffDelimiter('"a,b,c,d"\tx\ty'), '\t');
  assert.equal(sniffDelimiter('single'), ',');
});

// ── Cell parsing ─────────────────────────────────────────────────────────────
test('parseHours / parseDate: decimals, H:MM, junk; ISO, slash, ambiguous and invalid dates', () => {
  assert.deepEqual(parseHours(' 1.25 '), { value: 1.25 });
  assert.deepEqual(parseHours(''), { value: null });
  assert.equal(parseHours('1:30').value, 1.5); assert.equal(parseHours('1:30').converted, true);
  assert.ok(Number.isNaN(parseHours('abc').value)); assert.ok(Number.isNaN(parseHours('1:75').value));
  assert.deepEqual(parseDate('2026-01-05'), { date: '2026-01-05' });
  assert.deepEqual(parseDate('2026/1/5'), { date: '2026-01-05' });
  assert.equal(parseDate('2026-01-05T14:00:00Z').date, '2026-01-05');
  const amb = parseDate('04/08/2026'); assert.equal(amb.date, '2026-04-08'); assert.match(amb.warning, /ambiguous.*month\/day\/year/);
  const dmy = parseDate('25/04/2026'); assert.equal(dmy.date, '2026-04-25'); assert.match(dmy.warning, /day\/month\/year/);
  assert.deepEqual(parseDate('4/4/2026'), { date: '2026-04-04' });
  for (const bad of ['', '2026-13-01', '2026-02-30', 'yesterday', '1/2/26']) assert.ok(parseDate(bad).error, bad);
});

// ── ForeFlight multi-section export ──────────────────────────────────────────
test('foreflight: metadata preamble + Aircraft Table + Flights Table + type rows are understood', () => {
  const p = parseLogbookText(foreflightExport());
  assert.equal(p.format, 'foreflight');
  assert.equal(p.errors.length, 0);
  assert.equal(p.metadata.length, 1);
  assert.match(p.metadata[0], /^ForeFlight Logbook Import/);
  assert.deepEqual(p.aircraft.map((a) => a.aircraftId), ['N123AB', 'N456CD', 'FFS-C172']);
  assert.equal(p.aircraft[2].equipmentType, 'ffs');
  // column-type row ("Date,Text,Text...") must not be read as a header or a flight
  assert.equal(p.columns[0].name, 'Date'); assert.equal(p.columns[1].name, 'AircraftID');
  assert.equal(p.rows.length + p.skipped.length, GOOD_FLIGHTS.length + Object.keys(BAD_ROWS).length);
  for (const f of ['date', 'aircraftId', 'from', 'to', 'route', 'totalTime', 'pic', 'dual', 'solo', 'night', 'xc', 'actualInstrument',
    'simulatedInstrument', 'simulatedFlight', 'dayLandings', 'nightLandings', 'allLandings', 'remarks']) {
    assert.notEqual(p.mapped[f], undefined, `column for ${f} mapped`);
  }
  assert.ok(p.emptyRows >= 1, 'empty rows inside the table are counted, not errors');
});

test('foreflight: plan maps every standard column, rounds hundredths, keeps quoted commas/quotes, builds route note', () => {
  const plan = planImport(foreflightExport(), [], { today: TODAY });
  assert.equal(plan.ok, true); assert.equal(plan.format, 'foreflight');
  const e = (i) => plan.rows[i].entry;
  assert.equal(e(0).remarks, 'Pattern work, left traffic');
  assert.deepEqual([e(0).date, e(0).aircraftId, e(0).from, e(0).to, e(0).totalTime, e(0).dual, e(0).dayLandings], ['2026-01-05', 'N123AB', 'KAPA', 'KAPA', 1.2, 1.2, 4]);
  assert.equal(e(1).remarks, 'Read back "hold short", then taxi [Route: KAPA KBJC KCFO]');
  assert.equal(e(1).xc, 1.5);
  assert.deepEqual([e(2).solo, e(2).pic, e(2).dual], [1, 1, 0], 'solo flight is not counted as dual');
  assert.equal(e(3).totalTime, 1.3, '1.34 rounds to the tenth');
  assert.deepEqual([e(3).night, e(3).nightLandings, e(3).nightTakeoffs], [1.3, 3, 3]);
  assert.deepEqual([e(5).actualInstrument, e(5).simulatedInstrument], [0.5, 0.3]);
  assert.ok(plan.notes.some((n) => /rounded per flight/.test(n)));
  assert.ok(plan.summary.sourceTotalHours > plan.summary.hours.total - 5 && plan.summary.sourceTotalHours !== plan.summary.hours.total);
  assert.ok(plan.columns.notImported.includes('TimeOut') && plan.columns.notImported.includes('Holds') && plan.columns.notImported.includes('InstructorName'));
});

test('foreflight: simulator rows (Aircraft Table equipment ffs) become device sessions using SimulatedFlight time', () => {
  const plan = planImport(foreflightExport(), [], { today: TODAY });
  const sim = plan.rows.find((r) => r.entry?.aircraftId === 'FFS-C172');
  assert.ok(sim); assert.equal(sim.device, true); assert.equal(sim.entry.totalTime, 1);
  const [built] = buildImportedEntries([sim], { batchId: 'b1', format: 'foreflight', now: TODAY });
  assert.equal(built.device, true); assert.equal(isSimEntry(built), true, 'club-switch packet keeps device time out of aircraft totals');
  // an ordinary flight is not a device
  const [real] = buildImportedEntries([plan.rows[0]], { batchId: 'b1', format: 'foreflight', now: TODAY });
  assert.equal(real.device, undefined);
});

test('foreflight: malformed rows are shown as skipped with a reason, never silently dropped; good rows survive', () => {
  const extra = ['this line is not a flight', csvLine(flightRow({ Date: '2026-03-29', AircraftID: 'N123AB', TotalTime: '1.0', PilotComments: 'unquoted, comma' }).slice(0, 61).concat(['spill-1', 'spill-2']))];
  const plan = planImport(foreflightExport({ extraLines: extra }), [], { today: TODAY });
  assert.equal(plan.ok, true);
  const skipped = byStatus(plan, 'skipped');
  const why = skipped.map((r) => r.reason).join(' | ');
  assert.match(why, /ground or other non-flight/);
  assert.match(why, /not a real calendar date/);
  assert.match(why, /TotalTime "abc" is not a number/);
  assert.match(why, /more than 24 hours/);
  assert.match(why, /filled columns but the header has/);
  assert.match(why, /Date is missing|not recognised/);
  assert.equal(skipped.length, 6);
  assert.equal(plan.summary.skipped, 6);
  assert.equal(plan.summary.importable, 8, '7 good flights + 1 row that only warns');
  assert.equal(plan.summary.rowsInFile, GOOD_FLIGHTS.length + 5 + 2);
  const warn = byStatus(plan, 'warning');
  assert.equal(warn.length, 1);
  assert.match(warn[0].warnings.join(' '), /Night 2 exceeds total time 1/);
  assert.ok(warn[0].selected, 'warning rows are selected by default');
  assert.ok(skipped.every((r) => r.entry === null && !r.selected));
  // line numbers point at the file (header rows count as lines)
  assert.ok(plan.rows.every((r, i, a) => i === 0 || a[i - 1].line <= r.line));
});

test('foreflight: unterminated quote, empty file, and unknown format give a clear error, not an exception', () => {
  const broken = foreflightExport({ bad: [] }) + '2026-04-01,N123AB,KAPA,KAPA,"never closed,\n2026-04-02,N123AB\n';
  const plan = planImport(broken, [], { today: TODAY });
  assert.equal(plan.ok, true);
  assert.ok(byStatus(plan, 'skipped').some((r) => /never closed/.test(r.reason)));
  assert.equal(planImport('', []).ok, false);
  assert.equal(planImport('   \n\n', []).ok, false);
  const unk = planImport('Name,Notes\nfoo,bar\n', []);
  assert.equal(unk.ok, false); assert.match(unk.error, /Date column/);
  const noTime = planImport('Date,AircraftID\n2026-01-01,N123AB\n', []);
  assert.equal(noTime.ok, false); assert.match(noTime.error, /total-time column/);
  const noFlights = planImport(foreflightExport({ flights: [], bad: [] }), []);
  assert.equal(noFlights.ok, true); assert.equal(noFlights.summary.rowsInFile, 0); assert.equal(noFlights.summary.importable, 0);
});

test('foreflight: CRLF + BOM + a Flights Table with no type row + no Aircraft Table all work', () => {
  const crlf = planImport(foreflightExport({ eol: '\r\n', bom: true }), [], { today: TODAY });
  const lf = planImport(foreflightExport(), [], { today: TODAY });
  assert.equal(crlf.ok, true);
  assert.deepEqual(crlf.summary, lf.summary);
  const minimal = ['ForeFlight Logbook Import,notice', '', 'Flights Table', 'Date,AircraftID,From,To,TotalTime,PilotComments', '2026-05-01,N123AB,KAPA,KAPA,1.1,ok'].join('\n');
  const p = planImport(minimal, [], { today: TODAY });
  assert.equal(p.ok, true); assert.equal(p.format, 'foreflight'); assert.equal(p.rows.length, 1);
  assert.deepEqual(p.rows[0].warnings, [], 'no Aircraft Table means no "not listed" warnings');
});

test('foreflight: tab-separated export (ForeFlight accepts CSV or TSV)', () => {
  const tsv = foreflightExport().split('\n').map((l) => {
    // re-delimit with tabs using the CSV reader so quoted commas survive
    return parseCsv(l).records.map((r) => r.cells.join('\t')).join('');
  }).join('\n');
  const p = planImport(tsv, [], { today: TODAY });
  assert.equal(p.ok, true); assert.equal(p.format, 'foreflight'); assert.equal(p.delimiter, '\t');
  assert.equal(p.rows[0].entry.remarks, 'Pattern work, left traffic');
});

test('foreflight: AllLandings without full-stop columns does not guess landings; unknown aircraft warns', () => {
  const rows = [{ Date: '2026-05-01', AircraftID: 'N999ZZ', From: 'KAPA', To: 'KAPA', TotalTime: '1.0', AllLandings: '3' }];
  const p = planImport(foreflightExport({ flights: rows, bad: [] }), [], { today: TODAY });
  const w = p.rows[0].warnings.join(' | ');
  assert.match(w, /AllLandings is 3 but no full-stop landings/);
  assert.match(w, /N999ZZ is not listed in the Aircraft Table/);
  assert.equal(p.rows[0].entry.dayLandings, undefined);
  assert.equal(p.rows[0].status, 'warning');
});

test('limits: more than 2,000 rows or over 1 MB is refused with a message', () => {
  const many = ['Date,TotalTime', ...Array.from({ length: LIMITS.maxRows + 1 }, (_, i) => `2026-01-01,${(i % 9) / 10 + 0.1}`)].join('\n');
  const a = planImport(many, []); assert.equal(a.ok, false); assert.match(a.error, /2,000 per import/);
  const ok = planImport(['Date,TotalTime', ...Array.from({ length: LIMITS.maxRows }, () => '2026-01-01,0.5')].join('\n'), []);
  assert.equal(ok.ok, true); assert.equal(ok.summary.rowsInFile, LIMITS.maxRows);
  const big = planImport('Date,TotalTime\n' + 'x'.repeat(LIMITS.maxBytes + 10), []);
  assert.equal(big.ok, false); assert.match(big.error, /1 MB/);
  assert.match(readText({ text: 'y'.repeat(LIMITS.maxBytes + 1) }).error, /1 MB/);
  assert.match(readText({}).error, /Choose a file/); assert.match(readText(null).error, /Choose a file/); assert.match(readText({ text: 42 }).error, /Choose a file/);
});

// ── Plain CSV fallback ───────────────────────────────────────────────────────
test('plain csv: header-first file, loose header names, H:MM, ambiguous date, unknown columns listed', () => {
  const plan = planImport(PLAIN_CSV, [], { today: TODAY });
  assert.equal(plan.ok, true); assert.equal(plan.format, 'generic');
  assert.equal(plan.summary.importable, 3);
  const [a, b, c] = plan.rows.map((r) => r.entry);
  assert.deepEqual([a.aircraftId, a.from, a.to, a.totalTime, a.dual, a.dayLandings, a.remarks], ['N123AB', 'KAPA', 'KAPA', 1.3, 1.3, 5, 'Steep turns, stalls']);
  assert.equal(b.date, '2026-04-08'); assert.equal(b.totalTime, 1.5);
  assert.match(plan.rows[1].warnings.join(' '), /ambiguous/); assert.match(plan.rows[1].warnings.join(' '), /H:MM/);
  assert.deepEqual([c.solo, c.dual], [0.9, 0]);
  assert.deepEqual(plan.columns.unrecognized, ['Favourite Colour']);
  assert.ok(plan.columns.mapped.some((m) => m.field === 'xc' && m.name === 'Cross Country'));
});

test('plain csv: no dual column → dual is 0 (never defaulted to total) and the preview says so; extra title rows are skipped', () => {
  const csv = 'My Logbook Export\n\nDate,Tail,Hours,Comments\n2026-04-01,N123AB,1.5,pattern\n';
  const plan = planImport(csv, [], { today: TODAY });
  assert.equal(plan.ok, true);
  assert.equal(plan.rows[0].entry.dual, 0);
  assert.ok(plan.notes.some((n) => /No dual-received column/.test(n)));
  assert.ok(plan.notes.some((n) => /header line/.test(n)));
});

test('mapHeader: first matching column wins, unknown columns have no field', () => {
  const { columns, mapped } = mapHeader(['Date', 'Total', 'TotalTime', 'Mystery', '']);
  assert.equal(mapped.totalTime, 1);
  assert.equal(columns[2].field, null);
  assert.equal(columns[3].field, null);
});

// ── Duplicates + idempotency ─────────────────────────────────────────────────
test('duplicates: same date + aircraft + total time (+ airports when both known) are flagged and unselected', () => {
  const existing = [
    { id: 'e1', date: '2026-01-05', aircraftId: 'n123ab', totalTime: 1.2, from: 'KAPA', to: 'KAPA' },
    { id: 'e2', date: '2026-01-12', aircraftId: 'N123AB', totalTime: 1.5 }, // typed by hand with no airports
    { id: 'e3', date: '2026-01-19', aircraftId: 'N456CD', totalTime: 2.5 }, // different total → not a duplicate
  ];
  const plan = planImport(foreflightExport(), existing, { today: TODAY });
  assert.equal(plan.rows[0].status, 'duplicate'); assert.equal(plan.rows[0].duplicateOf.kind, 'logbook');
  assert.equal(plan.rows[1].status, 'duplicate');
  assert.notEqual(plan.rows[2].status, 'duplicate');
  assert.ok(plan.rows[0].selected === false && plan.rows[1].selected === false);
  assert.equal(plan.summary.duplicates, 2);
  assert.equal(plan.summary.importable, 6);
  assert.ok(!sameFlight({ date: '2026-01-05', aircraftId: 'N123AB', totalTime: 1.2, from: 'KAPA', to: 'KCFO' }, existing[0]), 'different destination');
  assert.ok(!sameFlight({ date: '2026-01-05', aircraftId: 'N456CD', totalTime: 1.2 }, existing[0]), 'different aircraft');
});

test('duplicates inside one file: the second identical flight is flagged against the first', () => {
  const row = { Date: '2026-05-05', AircraftID: 'N123AB', From: 'KAPA', To: 'KAPA', TotalTime: '1.0' };
  const plan = planImport(foreflightExport({ flights: [row, row, { ...row, To: 'KCFO' }], bad: [] }), [], { today: TODAY });
  assert.deepEqual(plan.rows.map((r) => r.status), ['ok', 'duplicate', 'ok']);
  assert.equal(plan.rows[1].duplicateOf.kind, 'file');
  assert.equal(plan.rows[1].duplicateOf.line, plan.rows[0].line);
});

test('idempotency: importing the same file twice adds nothing the second time', () => {
  const text = foreflightExport();
  let logbook = [];
  const first = commitImport({ text, confirm: true, selected: planImport(text, logbook, { today: TODAY }).rows.filter((r) => r.selected).map((r) => r.id) }, logbook, { now: TODAY });
  assert.equal(first.status, 201);
  logbook = first.entries;
  assert.equal(first.body.imported, 8);
  const again = planImport(text, logbook, { today: TODAY });
  assert.equal(again.summary.importable, 0);
  assert.equal(again.summary.duplicates, 8);
  assert.ok(again.rows.filter((r) => r.entry).every((r) => r.status === 'duplicate' && !r.selected));
  // selecting duplicates without an explicit override imports nothing
  const second = commitImport({ text, confirm: true, selected: again.rows.map((r) => r.id) }, logbook, { now: TODAY });
  assert.equal(second.status, 400); assert.match(second.body.error, /No flights selected/);
  // explicit override is honoured (and only for the ids given)
  const forced = commitImport({ text, confirm: true, selected: [0, 1], duplicateOverride: [1] }, logbook, { now: TODAY });
  assert.equal(forced.status, 201); assert.equal(forced.body.imported, 1); assert.equal(forced.entries.length, logbook.length + 1);
});

// ── Commit rules ─────────────────────────────────────────────────────────────
test('commit: needs confirm:true, a selection, text; honours the unticked rows; enforces the logbook cap', () => {
  const text = foreflightExport();
  assert.equal(commitImport({ text, selected: [0] }, []).status, 400);
  assert.equal(commitImport({ text, confirm: 'true', selected: [0] }, []).status, 400);
  assert.equal(commitImport({ confirm: true, selected: [0] }, []).status, 400);
  assert.equal(commitImport({ text, confirm: true, selected: [] }, []).status, 400);
  assert.equal(commitImport({ text, confirm: true, selected: 'all' }, []).status, 400);
  const one = commitImport({ text, confirm: true, selected: [2] }, [{ id: 'old' }], { now: TODAY });
  assert.equal(one.status, 201); assert.equal(one.body.imported, 1); assert.equal(one.entries.length, 2);
  assert.equal(one.entries[1].aircraftId, 'N456CD');
  // ids of skipped / unknown rows are ignored and counted
  const skippedId = planImport(text, [], { today: TODAY }).rows.find((r) => r.status === 'skipped').id;
  const mixed = commitImport({ text, confirm: true, selected: [0, skippedId, 9999] }, [], { now: TODAY });
  assert.equal(mixed.body.imported, 1); assert.equal(mixed.body.ignored, 1);
  const full = Array.from({ length: 4999 }, (_, i) => ({ id: 'x' + i }));
  assert.equal(commitImport({ text, confirm: true, selected: [0, 1] }, full).status, 400);
  assert.equal(commitImport({ text: 'not a logbook', confirm: true, selected: [0] }, []).status, 400);
});

// ── Unsigned-only invariant ──────────────────────────────────────────────────
const SIGNATURE_KEYS = ['signed', 'signature', 'cfi', 'cfiSignature', 'cfiNumber', 'instructor', 'instructorName', 'endorsement', 'endorsements',
  'verified', 'attested', 'attestation', 'faa', 'certNumber', 'signedBy', 'signedAt'];

test('unsigned invariant: imported entries carry unsigned:true + csv-import source and no signature/endorsement/instructor fields', () => {
  const text = foreflightExport();
  const plan = planImport(text, [], { today: TODAY });
  const r = commitImport({ text, confirm: true, selected: plan.rows.filter((x) => x.selected).map((x) => x.id) }, [], { now: TODAY });
  assert.equal(r.status, 201);
  assert.equal(r.body.unsigned, true);
  for (const e of r.entries) {
    assert.equal(e.unsigned, true); assert.equal(e.source, IMPORT_SOURCE); assert.equal(e.importFormat, 'foreflight');
    assert.match(e.importBatch, /^[0-9a-f]{12}$/); assert.match(e.id, /^[0-9a-f]{16}$/);
    for (const k of SIGNATURE_KEYS) assert.equal(e[k], undefined, `entry must not carry ${k}`);
    assert.ok(!/endorse|instructor/i.test(JSON.stringify(e)), 'no instructor/endorsement text copied from InstructorName / InstructorComments');
  }
  assert.equal(new Set(r.entries.map((e) => e.importBatch)).size, 1);
});

test('unsigned invariant: forged signature/source fields in a CSV or request cannot change what is stored', () => {
  // A plain CSV with signature-ish columns: they are unknown columns, reported, never mapped.
  const csv = 'Date,Aircraft,Hours,Signed,CFI Signature,Endorsement,Instructor,Verified,Source\n2026-05-01,N123AB,1.0,yes,Test CFI,solo,Test CFI,true,debrief\n';
  const plan = planImport(csv, [], { today: TODAY });
  assert.deepEqual(plan.columns.unrecognized.sort(), ['CFI Signature', 'Endorsement', 'Instructor', 'Signed', 'Source', 'Verified'].sort());
  const r = commitImport({ text: csv, confirm: true, selected: [0], source: 'debrief', unsigned: false, signed: true, cfiSignature: 'x', entries: [{ date: '2020-01-01', totalTime: 9 }] }, [], { now: TODAY });
  assert.equal(r.status, 201);
  const e = r.entries[0];
  assert.equal(e.source, 'csv-import'); assert.equal(e.unsigned, true);
  assert.equal(r.entries.length, 1); assert.equal(e.totalTime, 1);
  for (const k of SIGNATURE_KEYS) assert.equal(e[k], undefined);
  // the builder re-sanitizes whatever it is handed: a tampered plan row cannot smuggle fields in
  const tampered = { entry: { date: '2026-05-01', totalTime: 1, signed: true, cfiSignature: 'x', source: 'debrief', confirmed: true, unsigned: false }, device: false };
  const [built] = buildImportedEntries([tampered], { batchId: 'bb', format: 'csv', now: TODAY });
  assert.equal(built.signed, undefined); assert.equal(built.cfiSignature, undefined); assert.equal(built.source, 'csv-import'); assert.equal(built.unsigned, true);
  assert.equal(built.dual, 0, 'dual never defaults to total time');
  // a client cannot create an import-tagged entry through the single-entry sanitizer
  assert.throws(() => sanitizeEntry({ date: '2026-05-01', totalTime: 1, source: 'csv-import' }), /unknown entry source/);
});

test('mapFlight: edge cases (future date, negative optional, H:MM, 500-char comments, whole-number landings)', () => {
  const m = mapFlight({ date: '2026-12-31', totalTime: '1', night: '-1', pic: '0:30', dayLandings: '2.5', remarks: 'x'.repeat(600) }, { today: TODAY });
  assert.ok(!m.error);
  const w = m.warnings.join(' | ');
  assert.match(w, /in the future/); assert.match(w, /Night is negative/); assert.match(w, /converted from H:MM/); assert.match(w, /not a whole number/); assert.match(w, /500 characters/);
  assert.equal(m.entry.remarks.length, 500); assert.equal(m.entry.pic, 0.5); assert.equal(m.entry.dayLandings, 3);
  assert.match(mapFlight({ date: '1900-01-01', totalTime: '1' }).error, /before 1950/);
  assert.match(mapFlight({ date: '2026-01-01', totalTime: '-2' }).error, /negative/);
  assert.match(mapFlight({ date: '2026-01-01' }).error, /No flight time/);
});

// ── Preview payload shape ────────────────────────────────────────────────────
test('previewPayload: signed out cannot import and sends no duplicate check; rows carry display fields only', () => {
  const plan = planImport(foreflightExport(), [], { today: TODAY });
  const out = previewPayload(plan, { signedIn: false, demo: true });
  assert.equal(out.canImport, false); assert.equal(out.unsigned, true); assert.equal(out.duplicateCheck.against, null);
  const signed = previewPayload(plan, { signedIn: true, demo: false, existingCount: 3 });
  assert.equal(signed.canImport, true); assert.equal(signed.duplicateCheck.entries, 3);
  assert.deepEqual(Object.keys(signed.rows[0].entry).sort(), ['aircraftId', 'date', 'dual', 'dayLandings', 'from', 'night', 'nightLandings', 'pic', 'remarks', 'solo', 'to', 'totalTime', 'xc'].sort());
  assert.equal(previewPayload({ ok: false, error: 'nope' }, { signedIn: false, demo: true }).ok, false);
  assert.ok(chooseRows(plan, { selected: [0] }).rows.length === 1);
});

// ── Public-repo hygiene ──────────────────────────────────────────────────────
const HYGIENE_FILES = [
  'pilotlog-cli/src/lib/logbook-import/csv.mjs', 'pilotlog-cli/src/lib/logbook-import/parse.mjs', 'pilotlog-cli/src/lib/logbook-import/plan.mjs',
  'pilotlog-cli/src/lib/logbook-import/service.mjs', 'pilotlog-cli/src/lib/logbook-import/undo.mjs', 'pilotlog-cli/src/lib/logbook-import/importPage.mjs',
  'public/js/logbook-import/import.js', 'test/fixtures/foreflight-synthetic.mjs', 'test/logbook-import.test.mjs', 'test/logbook-import-http.test.mjs',
];
test('hygiene: no personal names, club/employer names, or real-looking tail numbers in import code, fixtures or tests', () => {
  // built from fragments so this file does not contain the strings it forbids
  const forbidden = [['asp', 'en'], ['centen', 'nial'], ['jet', 'center'], ['holl', 'and'], ['braz', 'ier'], ['vin', 'ce']].map((p) => new RegExp(p.join(''), 'i'));
  // N-numbers: only the documented synthetic ones (and obvious placeholders) may appear
  const allowedTails = new Set(['N123AB', 'N456CD', 'N999ZZ', 'N0000A']);
  for (const f of HYGIENE_FILES) {
    const src = fs.readFileSync(path.resolve(f), 'utf8');
    for (const re of forbidden) assert.ok(!re.test(src), `${f} mentions ${re}`);
    for (const m of src.matchAll(/\bN\d{1,5}[A-Z]{0,2}\b/g)) assert.ok(allowedTails.has(m[0]) || /^N\d$/.test(m[0]), `${f}: unexpected tail number ${m[0]}`);
  }
});


// ── Undo import ──────────────────────────────────────────────────────────────
const hid = (n) => n.toString(16).padStart(16, '0');
const BATCH_A = 'aaaaaaaaaaaa';
const BATCH_B = 'bbbbbbbbbbbb';

function imported(id, batch, extra = {}) {
  return {
    id: hid(id), date: extra.date || '2026-05-01', aircraftId: extra.aircraftId || 'N123AB',
    from: 'KAPA', to: extra.to || 'KBJC', totalTime: extra.totalTime ?? 1.2, dual: 1.2, solo: 0,
    source: IMPORT_SOURCE, importFormat: extra.importFormat || 'foreflight', importBatch: batch,
    unsigned: true, createdAt: extra.createdAt || '2026-12-01T18:00:00.000Z', remarks: extra.remarks || 'imported',
  };
}

test('BATCH_ID_RE accepts only 12 lowercase hex characters', () => {
  assert.equal(BATCH_ID_RE.test('aaaaaaaaaaaa'), true);
  assert.equal(BATCH_ID_RE.test('ABCDEF123456'), false);
  assert.equal(BATCH_ID_RE.test('aaaaaaaaaaa'), false);
  assert.equal(BATCH_ID_RE.test('aaaaaaaaaaaag'), false);
  assert.equal(BATCH_ID_RE.test(''), false);
});

test('isUndoableImportEntry: only unsigned csv-import rows with a matching batch id', () => {
  const ok = imported(1, BATCH_A);
  assert.equal(isUndoableImportEntry(ok, BATCH_A), true);
  assert.equal(isUndoableImportEntry(ok, BATCH_B), false);
  assert.equal(isUndoableImportEntry({ ...ok, source: 'ramp-offline' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, source: 'debrief' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, unsigned: false }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, unsigned: 'true' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, signed: true }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, cfiSigned: true }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, cfiSignature: 'x' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, signature: 'x' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, endorsement: 'solo' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ ...ok, instructor: 'Someone' }, BATCH_A), false);
  assert.equal(isUndoableImportEntry({ date: '2026-05-01', totalTime: 1 }, BATCH_A), false);
  assert.equal(isUndoableImportEntry(null, BATCH_A), false);
});

test('listImportBatches: groups undoable rows, newest first, omits signed/other sources, caps the list', () => {
  const entries = [
    imported(1, BATCH_A, { totalTime: 1, createdAt: '2026-11-01T00:00:00.000Z', date: '2026-04-01' }),
    imported(2, BATCH_A, { totalTime: 1.5, createdAt: '2026-11-01T00:01:00.000Z', date: '2026-05-10' }),
    imported(3, BATCH_B, { totalTime: 2, createdAt: '2026-12-01T00:00:00.000Z', date: '2026-06-01', importFormat: 'csv' }),
    { ...imported(4, BATCH_A), signed: true, unsigned: false, cfiSignature: 'x' }, // not listed
    { id: hid(5), date: '2026-05-02', aircraftId: 'N456CD', totalTime: 1, source: 'ramp-offline', unsigned: true, createdAt: '2026-12-01T12:00:00.000Z' },
    { id: hid(6), date: '2026-05-03', aircraftId: 'N123AB', totalTime: 1.1, createdAt: '2026-12-01T13:00:00.000Z' }, // manual
  ];
  const list = listImportBatches(entries);
  assert.equal(list.length, 2);
  assert.equal(list[0].batchId, BATCH_B);
  assert.deepEqual(list[0], { batchId: BATCH_B, count: 1, hours: 2, importedAt: '2026-12-01T00:00:00.000Z', format: 'csv', dateFrom: '2026-06-01', dateTo: '2026-06-01' });
  assert.equal(list[1].batchId, BATCH_A);
  assert.equal(list[1].count, 2);
  assert.equal(list[1].hours, 2.5);
  assert.equal(list[1].format, 'foreflight');
  assert.equal(list[1].dateFrom, '2026-04-01');
  assert.equal(list[1].dateTo, '2026-05-10');
  assert.equal(list[1].importedAt, '2026-11-01T00:00:00.000Z');
  assert.equal(listImportBatches(entries, { limit: 1 }).map((b) => b.batchId).join(), BATCH_B);
  assert.deepEqual(listImportBatches([]), []);
  assert.deepEqual(listImportBatches(null), []);
});

test('undoImportBatch: removes only that unsigned csv-import batch; preserves everything else; is idempotent', () => {
  const manual = { id: hid(10), date: '2026-05-03', aircraftId: 'N123AB', from: 'KAPA', to: 'KAPA', totalTime: 0.8, createdAt: '2026-10-01T00:00:00.000Z' };
  const ramp = { id: hid(11), date: '2026-05-04', aircraftId: 'N456CD', totalTime: 1, source: 'ramp-offline', unsigned: true, createdAt: '2026-11-01T00:00:00.000Z' };
  const other = imported(12, BATCH_B, { aircraftId: 'N999ZZ', remarks: 'other batch' });
  const signed = { ...imported(13, BATCH_A, { remarks: 'later signed' }), unsigned: false, signed: true, cfiSignature: 'x' };
  const target = [imported(1, BATCH_A), imported(2, BATCH_A, { date: '2026-05-02', totalTime: 0.9 })];
  const entries = [manual, ...target, ramp, other, signed];

  const bad = undoImportBatch(entries, 'not-a-batch');
  assert.equal(bad.ok, false); assert.equal(bad.status, 400); assert.equal(entries.length, 6, 'invalid id must not mutate the input');

  const first = undoImportBatch(entries, BATCH_A);
  assert.equal(first.ok, true); assert.equal(first.status, 200);
  assert.equal(first.removed, 2); assert.equal(first.kept, 1);
  assert.equal(first.entries.length, 4);
  assert.deepEqual(first.entries.map((e) => e.id), [manual.id, ramp.id, other.id, signed.id]);
  assert.equal(first.entries.includes(target[0]), false);
  assert.deepEqual(first.batches.map((b) => b.batchId), [BATCH_B]);
  assert.equal(entries.length, 6, 'input array is not mutated');

  const again = undoImportBatch(first.entries, BATCH_A);
  assert.equal(again.ok, true); assert.equal(again.removed, 0); assert.equal(again.kept, 1);
  assert.equal(again.entries.length, 4);
  assert.deepEqual(again.entries.map((e) => e.id), first.entries.map((e) => e.id));

  const empty = undoImportBatch([], BATCH_A);
  assert.equal(empty.ok, true); assert.equal(empty.removed, 0); assert.deepEqual(empty.entries, []);
});

test('undoImportBatch after a real commitImport: only that batch is removed', () => {
  const text = foreflightExport();
  const plan = planImport(text, [], { today: TODAY });
  const ids = plan.rows.filter((x) => x.selected).map((x) => x.id);
  const first = commitImport({ text, confirm: true, selected: ids }, [], { now: TODAY });
  const manual = { id: hid(99), date: '2026-01-01', aircraftId: 'N0000A', totalTime: 1.0, remarks: 'hand logged' };
  const second = commitImport({ text, confirm: true, selected: [ids[0]], duplicateOverride: [ids[0]] }, [...first.entries, manual], { now: new Date('2026-12-02T00:00:00Z') });
  assert.equal(second.status, 201);
  assert.notEqual(second.body.batchId, first.body.batchId);
  const undone = undoImportBatch(second.entries, first.body.batchId);
  assert.equal(undone.removed, first.body.imported);
  assert.ok(undone.entries.some((e) => e.id === manual.id));
  assert.equal(undone.entries.filter((e) => e.source === IMPORT_SOURCE).length, 1);
  assert.equal(undone.entries.filter((e) => e.importBatch === second.body.batchId).length, 1);
  assert.equal(undoImportBatch(undone.entries, first.body.batchId).removed, 0);
});
