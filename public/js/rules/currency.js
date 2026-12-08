/**
 * PilotLog rules kernel: 90-day takeoff/landing recency (14 CFR 61.57(a)/(b)-style logic).
 * Prototype computation, not an FAA determination. It does not decide whether a pilot may
 * legally carry passengers; the pilot and the regulations do.
 *
 * Thin JS adapter over the MoonBit kernel compiled to JS (./currency-kernel.mbt.js, generated
 * from moonbit/rules by scripts/build-moonbit-rules.sh and committed). The adapter only:
 *   1. converts dates to integer UTC day numbers (days since 1970-01-01),
 *   2. sorts logbook entries into 91 per-day buckets (today-90 .. today, inclusive), and
 *   3. formats the kernel's integer results.
 * Counts, the current/not-current decision, days left and the expiry day come from the
 * machine-proven kernel. Steps 1-2 are tested (see test/moonbit-currency.test.mjs), not proven.
 * Pure ES module with no Node or DOM dependencies, so the server and the browser can share it.
 */
import { currency_eval, kernel_version } from './currency-kernel.mbt.js';

export const KERNEL_VERSION = kernel_version();
export const WINDOW_DAYS = 90;
export const WARN_DAYS = 14;
export const PROTOTYPE_LABEL = 'Prototype computation, not an FAA determination.';
const BUCKETS = WINDOW_DAYS + 1;
const MAX_PER_DAY = 10000;
const MS_PER_DAY = 86400000;
const STATUS = ['not_current', 'needs_attention', 'current'];

/**
 * Integer UTC day number for a date. 'YYYY-MM-DD' strings are calendar dates; any other
 * string, number (epoch ms) or Date is reduced to its UTC calendar day. Returns null if invalid.
 */
export function dayNumber(d) {
  if (d === null || d === undefined || d === '') return null;
  if (typeof d === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.trim());
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
      const ms = Date.UTC(y, mo - 1, da);
      const back = new Date(ms);
      if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da) return null;
      return ms / MS_PER_DAY;
    }
  }
  const ms = d instanceof Date ? d.getTime() : new Date(d).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / MS_PER_DAY) : null;
}

/** 'YYYY-MM-DD' for an integer UTC day number. */
export function dayToIso(n) {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Non-negative whole landings from a logbook field; anything else counts as 0. */
function landings(v) {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 91 per-day buckets for the window ending on `today`: buckets[age] = landings counted on day
 * (today - age). Entries dated after today or more than 90 days before it are left out.
 * `count(entry)` picks the qualifying landings from an entry.
 */
export function bucketize(entries, today, count) {
  const buckets = new Array(BUCKETS).fill(0);
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || typeof e !== 'object') continue;
    const d = dayNumber(typeof e.date === 'string' ? e.date.slice(0, 10) : e.date);
    if (d === null) continue;
    const age = today - d;
    if (age < 0 || age > WINDOW_DAYS) continue;
    buckets[age] = Math.min(MAX_PER_DAY, buckets[age] + count(e));
  }
  return buckets;
}

/** Which landings count. Night defaults to night full stops, falling back to nightLandings. */
export const QUALIFYING = {
  day: (e) => landings(e.dayLandings),
  night: (e) => landings(e.nightFullStops ?? e.nightLandings),
  nightLandings: (e) => landings(e.nightLandings),
};

/** Run the kernel on one set of buckets and format the result. */
export function evaluateBuckets(buckets, today) {
  const [status, count, thirdAge, daysLeft, expiryDay, needed] = currency_eval(buckets, today);
  if (status < 0) return { status: 'invalid', current: false, count: 0, needed: 3, daysLeft: null, expiresOn: null, thirdMostRecentOn: null };
  return {
    status: STATUS[status],
    current: status >= 1,
    count,
    needed,
    daysLeft: thirdAge < 0 ? null : daysLeft,
    expiresOn: thirdAge < 0 ? null : dayToIso(expiryDay),
    thirdMostRecentOn: thirdAge < 0 ? null : dayToIso(today - thirdAge),
  };
}

/**
 * 90-day day and night passenger-currency summary from logbook entries
 * ({ date: 'YYYY-MM-DD', dayLandings, nightLandings, nightFullStops? }).
 *
 * today: 'YYYY-MM-DD', ISO timestamp, epoch ms or Date (its UTC calendar day is used).
 * opts.night: 'night' (default: nightFullStops ?? nightLandings) or 'nightLandings'.
 *
 * Returns { label, kernel, asOf, windowDays, windowStart, day, night } where day/night are
 * { status: 'current' | 'needs_attention' | 'not_current', current, count, needed,
 *   daysLeft, expiresOn, thirdMostRecentOn } (dates as 'YYYY-MM-DD', null when not current).
 * This is the API the shared student-record summary should call.
 */
export function currencySummary(entries, today = new Date(), opts = {}) {
  const t = dayNumber(today);
  if (t === null || t < 0 || t > 2000000) throw new RangeError('currencySummary: invalid today');
  const nightCount = QUALIFYING[opts.night === 'nightLandings' ? 'nightLandings' : 'night'];
  return {
    label: PROTOTYPE_LABEL,
    kernel: KERNEL_VERSION,
    asOf: dayToIso(t),
    windowDays: WINDOW_DAYS,
    windowStart: dayToIso(t - WINDOW_DAYS),
    day: evaluateBuckets(bucketize(entries, t, QUALIFYING.day), t),
    night: evaluateBuckets(bucketize(entries, t, nightCount), t),
  };
}
