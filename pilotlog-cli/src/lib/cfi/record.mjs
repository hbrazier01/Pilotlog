/**
 * record.mjs — the student's record summary behind "Share my record" (Find-a-CFI preview).
 * Pure: callers pass entries already scoped to one student (or the shared SAMPLE logbook). Reuses the Club Switch
 * Helper totals (summarizeHours: aircraft vs training-device split, provenance) and the §61.109(a) calculator for
 * next milestones. The 90-day count uses the same window as the readiness layers in progression-engine.mjs.
 *
 * The summary is shown only to the student. What leaves the page is pickShared() (public/js/cfi/share.js), which copies
 * only the fields the student ticks.
 */
import { summarizeHours, localDate, isSimEntry } from '../handoff/summary.mjs';
import { computeCheckride, mergeFlightDetails } from '../checkride/index.mjs';
import { acsFieldJs } from './acsProgress.mjs';
import { mbKernelEnabled, shadowCompareAcs } from '../rules/mbAcs.mjs';

const DAY_MS = 86400000;
const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

/** Day / night landings logged on the 90 calendar days up to asOf's date (inclusive), as entered. */
export function landings90(entries = [], asOf = new Date()) {
  const at = new Date(asOf);
  const end = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()); // whole calendar days, UTC
  const start = end - 90 * DAY_MS;
  let day = 0, night = 0, flights = 0;
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.date || ''))) continue;
    const t = new Date(e.date + 'T00:00:00Z').getTime();
    if (t < start || t > end) continue;
    flights += 1; day += n(e.dayLandings); night += n(e.nightLandings);
  }
  return { day: Math.round(day), night: Math.round(night), flights, windowDays: 90 };
}

function milestoneText(r) {
  if (r.unit === 'hours') return r.label + ': ' + r.deficit.toFixed(1) + ' h to go';
  if (r.unit === 'count') return r.label + ': ' + r.deficit + ' to go';
  return r.label + ': not logged yet';
}

/**
 * buildRecordSummary({ entries, flightDetails, store, asOf, sample, timeZone })
 * → { sample, asOf, fields: { total, dual, solo, xc, night, currency90, milestones, lastFlight, provenance, acs } }
 * acsMarks: stored ACS marks ({ 'PA.V.A': { status } }, the checkride store's shape). The `acs` field holds aggregates only
 * (counts, percent, per-area progress): never task ids, task marks or timestamps. MoonBit ACS kernel: shadow compare only.
 */
export function buildRecordSummary({ entries = [], flightDetails = {}, store = null, asOf = new Date(), sample = false, timeZone = '', acsMarks = null } = {}) {
  const merged = mergeFlightDetails(Array.isArray(entries) ? entries : [], flightDetails || {});
  const hours = summarizeHours(merged);
  const a = hours.aircraft;
  // Milestones on aircraft-only entries, like the Club Switch Helper's 61.109(a) snapshot (device time reported separately).
  const cr = computeCheckride(merged.filter((e) => e && !isSimEntry(e)), { ...(store || {}), flights: {} }, { asOf });
  const unmet = Object.values(cr.readiness.requirements).filter((r) => !r.met);
  const l90 = landings90(merged, asOf);
  const deviceNote = hours.simDetected ? ' (aircraft only; ' + hours.device.totalTime.toFixed(1) + ' h training-device time excluded)' : '';
  const h = (label, value) => ({ label, value, unit: 'h' });
  const fields = {
    total: { ...h('Total time', a.totalTime), ...(deviceNote ? { note: deviceNote.trim() } : {}) },
    dual: h('Dual received', a.dual),
    solo: h('Solo', a.solo),
    xc: h('Cross-country', a.xc),
    night: h('Night', a.night),
    currency90: {
      label: 'Takeoffs & landings, last 90 days', day: l90.day, night: l90.night, flights: l90.flights,
      text: l90.day + ' day / ' + l90.night + ' night landings in ' + l90.flights + ' flight' + (l90.flights === 1 ? '' : 's'),
    },
    milestones: {
      label: 'Next milestones', basis: 'Private pilot aeronautical experience (14 CFR 61.109(a)) as logged',
      items: unmet.slice(0, 3).map((r) => ({ key: r.key, remaining: r.deficit, unit: r.unit, text: milestoneText(r) })),
      none: 'All 61.109(a) experience items are logged',
    },
    lastFlight: { label: 'Last flight date', value: hours.lastFlight || '—' },
    provenance: {
      label: 'How entries were recorded', counts: { ...hours.verification },
      text: hours.verification.student_entered + ' student-entered, ' + hours.verification.imported + ' imported, '
        + hours.verification.cfi_signed + ' marked CFI-signed',
    },
  };
  const acs = acsFieldJs(acsMarks);
  // MoonBit ACS kernel shadow compare (PILOTLOG_ENABLE_MB_KERNEL=true; off by default). Never changes the field.
  if (mbKernelEnabled()) shadowCompareAcs(acsMarks, acs).catch(() => {});
  fields.acs = acs;
  return { sample: !!sample, asOf: localDate(new Date(asOf), timeZone), flightCount: hours.flightCount, fields };
}
