/**
 * summary.mjs — Club Switch Helper (student transition packet): pure aggregation over a student's own
 * logbook entries. Nothing here reads storage; callers pass the entries already scoped to one student.
 *
 *   summarizeHours(entries)          totals for the packet (aircraft vs. training-device time split out)
 *   aircraftBreakdown(entries, s)    hours / landings / flights grouped by aircraft ID (+ type when known)
 *   minimumsSnapshot(entries, fd)    14 CFR §61.109(a) logged vs. remaining, reusing evaluate61109a()
 *   buildHandoff(...)                everything above + provenance notes, as one JSON-safe object
 *
 * Honesty rules: endorsements are never inferred from entries; training-device time is detected only from
 * the aircraft ID prefix (or an explicit device flag) and is excluded from the aircraft-only §61.109(a)
 * snapshot; PilotLog cockpit entries are student-entered, so every entry is labelled unverified unless the
 * entry itself carries a CFI-signed marker.
 */
import { evaluate61109a, mergeFlightDetails } from '../checkride/index.mjs';
import { demoData } from '../checkride/insights.mjs';

const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
const r1 = (v) => Math.round(v * 10) / 10;

/** Training devices logged with a device prefix in the aircraft column: SIM, FFS, FTD, AATD, BATD, PCATD, ATD, REDBIRD. */
export const SIM_ID_RE = /^\s*(SIM|FFS|FTD|AATD|BATD|PCATD|ATD|REDBIRD)\b/i;
const IMPORTED_SOURCES = new Set(['paper_import', 'import', 'csv', 'csv_import', 'foreflight', 'debrief', 'imported']);

export function isSimEntry(e = {}) {
  if (e.device === true || e.simulator === true || e.isSimulator === true) return true;
  return SIM_ID_RE.test(String(e.aircraftId || '')) || SIM_ID_RE.test(String(e.aircraftType || ''));
}

/** 'cfi_signed' only when the entry itself says so; imports/debriefs are 'imported'; everything else 'student_entered'. */
export function verificationOf(e = {}) {
  if (e.verification_status === 'cfi_signed' || e.verificationStatus === 'cfi_signed' || e.cfiSigned === true) return 'cfi_signed';
  const src = String(e.source || '').toLowerCase();
  if (IMPORTED_SOURCES.has(src) || e.imported === true) return 'imported';
  return 'student_entered';
}

function blank() {
  return { totalTime: 0, dual: 0, solo: 0, pic: 0, night: 0, xc: 0, simulatedInstrument: 0, dayLandings: 0, nightLandings: 0, flights: 0 };
}
function add(t, e) {
  const total = n(e.totalTime ?? e.total);
  t.totalTime += total; t.dual += n(e.dual ?? e.dualReceived); t.solo += n(e.solo); t.pic += n(e.pic) || n(e.solo); // solo time is PIC time (14 CFR §61.51(e)(1)(i)); same rule as the Dashboard timeline
  t.night += n(e.night); t.xc += n(e.xc ?? e.crossCountry); t.simulatedInstrument += n(e.simulatedInstrument);
  t.dayLandings += n(e.dayLandings); t.nightLandings += n(e.nightLandings); t.flights += 1;
}
function round(t) {
  const out = { ...t };
  for (const k of ['totalTime', 'dual', 'solo', 'pic', 'night', 'xc', 'simulatedInstrument']) out[k] = r1(out[k]);
  out.dayLandings = Math.round(out.dayLandings); out.nightLandings = Math.round(out.nightLandings);
  return out;
}
const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : null;

export function summarizeHours(entries = []) {
  const list = Array.isArray(entries) ? entries.filter((e) => e && typeof e === 'object') : [];
  const all = blank(), aircraft = blank(), device = blank();
  const verification = { cfi_signed: 0, imported: 0, student_entered: 0 };
  let lastFlight = null, lastAircraftFlight = null, firstFlight = null;
  for (const e of list) {
    add(all, e);
    const sim = isSimEntry(e);
    add(sim ? device : aircraft, e);
    verification[verificationOf(e)] += 1;
    const d = validDate(e.date);
    if (d) {
      if (!lastFlight || d > lastFlight) lastFlight = d;
      if (!firstFlight || d < firstFlight) firstFlight = d;
      if (!sim && (!lastAircraftFlight || d > lastAircraftFlight)) lastAircraftFlight = d;
    }
  }
  return {
    all: round(all), aircraft: round(aircraft), device: round(device),
    simDetected: device.flights > 0,
    flightCount: all.flights, firstFlight, lastFlight, lastAircraftFlight,
    verification, unverifiedCount: verification.imported + verification.student_entered,
  };
}

/** Group by aircraft ID (case-insensitive). Type comes from the entry, else from the student's own settings when the
 *  settings tail number matches, else unknown. Never guesses a type from the ID. */
export function aircraftBreakdown(entries = [], settings = null) {
  const groups = new Map();
  const tail = String(settings?.tailNumber || '').trim().toUpperCase();
  const tailType = String(settings?.aircraftLabel || '').trim();
  for (const e of (Array.isArray(entries) ? entries : [])) {
    if (!e || typeof e !== 'object') continue;
    const raw = String(e.aircraftId || '').trim().slice(0, 40);
    const key = raw ? raw.toUpperCase() : '';
    if (!groups.has(key)) groups.set(key, { aircraftId: raw ? key : '(not recorded)', type: '', device: false, ...blank(), lastFlown: null });
    const g = groups.get(key);
    add(g, e);
    const t = String(e.aircraftType || e.aircraftModel || '').trim().slice(0, 40);
    if (t && !g.type) g.type = t;
    if (isSimEntry(e)) g.device = true;
    const d = validDate(e.date);
    if (d && (!g.lastFlown || d > g.lastFlown)) g.lastFlown = d;
  }
  return [...groups.values()].map((g) => {
    if (!g.type && tail && g.aircraftId === tail && tailType) g.type = tailType;
    const out = round(g);
    return { aircraftId: g.aircraftId, type: g.type || (g.device ? 'Training device' : ''), device: g.device,
      hours: out.totalTime, dual: out.dual, solo: out.solo, night: out.night, landings: out.dayLandings + out.nightLandings,
      dayLandings: out.dayLandings, nightLandings: out.nightLandings, flights: out.flights, lastFlown: g.lastFlown };
  }).sort((a, b) => (a.device - b.device) || (b.hours - a.hours) || a.aircraftId.localeCompare(b.aircraftId));
}

/** Items a logbook row cannot prove on its own (the new CFI must confirm them from the paper/endorsed record). */
export const CANNOT_PROVE = Object.freeze([
  'That dual time was given by an authorized instructor (no CFI signature is stored on PilotLog cockpit entries).',
  'Endorsements (pre-solo, solo, solo XC) — these live in the paper logbook / certificate, not in hours.',
  'Instrument time "solely by reference to instruments" vs. view-limiting device use on a given flight.',
  'Night XC distance, long solo XC points/legs, towered-airport ops and checkride-prep flags unless those per-flight details were entered.',
  'Whether training-device time was in an FAA-approved device and is creditable under §61.109(k).',
]);

/** §61.109(a) snapshot from the existing calculator, run on aircraft-only entries (device time is reported separately). */
export function minimumsSnapshot(entries = [], flightDetails = {}, { asOf, testDate } = {}) {
  const merged = mergeFlightDetails(Array.isArray(entries) ? entries : [], flightDetails || {});
  const aircraftOnly = merged.filter((e) => e && !isSimEntry(e));
  const deviceHours = r1(merged.filter((e) => e && isSimEntry(e)).reduce((s, e) => s + n(e.totalTime ?? e.total), 0));
  const r = evaluate61109a(aircraftOnly, { asOf, testDate: testDate || undefined });
  const items = Object.values(r.requirements).map((q) => ({
    key: q.key, label: q.label, regulation: q.regulation, unit: q.unit, required: q.required, logged: q.actual,
    remaining: q.deficit, met: q.met, ...(q.note ? { note: q.note } : {}),
  }));
  return { regulation: r.regulation, source: r.source, basis: 'aircraft-only entries', deviceHoursExcluded: deviceHours,
    metCount: r.metCount, totalCount: r.totalCount, items, cannotProve: [...CANNOT_PROVE] };
}

/**
 * Sample logbook for the signed-out view: exactly the shared demo logbook (same entries, aircraft IDs, hours and dates as
 * Dashboard / Logbook / Countdown) plus one clearly-labelled training-device session, which the packet shows separately
 * and leaves out of the aircraft totals.
 */
export function sampleHandoffEntries() {
  const { entries } = demoData();
  const out = entries.map((e) => ({ ...e, dayLandings: e.solo ? 3 : 2 }));
  out.push({ id: 'demoSim', date: out[2]?.date || '2026-01-01', from: '', to: '', aircraftId: 'BATD-1', aircraftType: '',
    totalTime: 1.0, dual: 1.0, solo: 0, simulatedInstrument: 1.0, remarks: 'Sample training-device session' });
  return out;
}

/** YYYY-MM-DD in the student's own time zone (Settings), else UTC. */
export function localDate(at, timeZone) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); }
  catch { return at.toISOString().slice(0, 10); }
}

export function buildHandoff({ entries = [], flightDetails = {}, settings = null, demo = false, asOf, testDate } = {}) {
  const hours = summarizeHours(entries);
  const at = new Date(asOf || Date.now());
  return {
    kind: 'pilotlog.handoff', version: 1, sample: !!demo,
    generatedAt: at.toISOString(), generatedDate: localDate(at, settings?.timeZone),
    homeAirport: String(settings?.homeAirport || '').slice(0, 4),
    hours, aircraft: aircraftBreakdown(entries, settings),
    minimums: minimumsSnapshot(entries, flightDetails, { asOf, testDate }),
    provenance: {
      summary: hours.unverifiedCount
        ? `${hours.unverifiedCount} of ${hours.flightCount} entries are student-entered or imported and are not CFI-verified.`
        : (hours.flightCount ? 'All entries carry a CFI-signed marker.' : 'No entries logged yet.'),
      endorsements: 'Endorsements and documents below are student-checked only. Never inferred from logbook hours. CFI to verify against the paper logbook and certificates.',
    },
  };
}
