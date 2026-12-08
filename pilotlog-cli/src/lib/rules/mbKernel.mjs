/**
 * MoonBit rules kernel: feature flag + shadow compare (prototype, off by default).
 *
 * PILOTLOG_ENABLE_MB_KERNEL=true turns on a *shadow* run of the MoonBit 90-day currency kernel
 * (public/js/rules/currency.js) next to the production JS readiness code. It never changes a
 * response: the JS result is always what users see. Mismatches are logged only outside
 * production (NODE_ENV !== 'production'). With the flag unset (the default) nothing here
 * runs and the kernel module is never loaded.
 *
 * Prototype computation, not an FAA determination.
 */

export const MB_KERNEL_FLAG = 'PILOTLOG_ENABLE_MB_KERNEL';

export function mbKernelEnabled(env = process.env) {
  return env[MB_KERNEL_FLAG] === 'true';
}

let kernelPromise = null;
export function loadCurrencyKernel() {
  kernelPromise ||= import('../../../../public/js/rules/currency.js');
  return kernelPromise;
}

/**
 * Compare kernel vs. the JS oracle for day and night passenger currency.
 * oracle: { passenger(entries, asOfIso), night(entries, asOfIso) } -> { status, ... }
 *   (readiness.mjs passes computePassengerCurrencyDomain / computeNightCurrencyDomain).
 * The oracle is re-run at UTC midnight of the kernel's calendar day so the comparison is on the
 * same day-granular window; night uses nightLandings to match the oracle's field.
 * Resolves to an array of mismatches ([] when they agree).
 */
export async function shadowCompareCurrency(entries, asOf, oracle, { env = process.env, log = console.warn } = {}) {
  const k = await loadCurrencyKernel();
  const today = k.dayNumber(asOf);
  if (today === null) return [];
  const asOfMidnight = new Date(today * 86400000).toISOString();
  const mb = k.currencySummary(entries, asOf, { night: 'nightLandings' });
  const js = { day: oracle.passenger(entries, asOfMidnight), night: oracle.night(entries, asOfMidnight) };
  const hasFuture = (Array.isArray(entries) ? entries : []).some((e) => {
    const d = k.dayNumber(typeof e?.date === 'string' ? e.date.slice(0, 10) : e?.date);
    return d !== null && d > today;
  });
  const mismatches = [];
  for (const kind of ['day', 'night']) {
    if (mb[kind].status !== js[kind].status) {
      mismatches.push({ kind, asOf: mb.asOf, kernel: mb[kind].status, js: js[kind].status, count: mb[kind].count, note: hasFuture ? 'future-dated entries present (kernel ignores them, JS counts them)' : null });
    }
  }
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] currency shadow mismatch', JSON.stringify(mismatches));
  return mismatches;
}
