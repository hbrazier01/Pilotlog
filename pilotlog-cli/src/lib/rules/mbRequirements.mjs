/**
 * MoonBit rules kernel, slice 3 (61.109(a)-style solo / cross-country requirements): shadow compare,
 * prototype, off by default.
 *
 * Uses the same flag as slices 1 and 2 (PILOTLOG_ENABLE_MB_KERNEL=true, see ./mbKernel.mjs). With the
 * flag unset nothing here runs and the kernel module is never loaded. With it on, evaluate61109a
 * computes its result exactly as before and the MoonBit result is only compared; a response is never
 * taken from the kernel, and mismatches are logged only when NODE_ENV !== 'production'.
 *
 * Prototype computation, not an FAA determination.
 */
import { mbKernelEnabled, MB_KERNEL_FLAG } from './mbKernel.mjs';

export { mbKernelEnabled, MB_KERNEL_FLAG };

let reqPromise = null;
export function loadRequirementsKernel() {
  reqPromise ||= import('../../../../public/js/rules/requirements.js');
  return reqPromise;
}

/**
 * The other documented difference: evaluate61109a decides "met" on a floating-point running sum of
 * hours, so a log that adds up to exactly the minimum in tenths (e.g. 1 + 0.2 + 1.4 + 0.4 = 2.9999999999999996)
 * can show "actual 3, required 3, deficit 0" yet met=false. The kernel sums whole tenths, so it says
 * met=true. Reported as a finding about the JS oracle; this PR does not change JS behavior.
 */
export function floatShortfall(js, mb) {
  return js.unit === 'hours' && mb.met === true && js.met === false && js.deficit === 0 && js.actual === js.required;
}

/** True when the exact percent actual/required*100 is precisely a half (ticks: tenths of an hour, or counts). */
export function exactPercentTie(requiredTicks, actualTicks) {
  return requiredTicks > 0 && actualTicks < requiredTicks && (200 * actualTicks) % (2 * requiredTicks) === requiredTicks;
}


/**
 * Compare the MoonBit requirements kernel with the evaluate61109a result that was just computed
 * (jsResult is only read). Entries with values off the tenth-of-an-hour grid are rounded per entry by
 * the kernel, so each can move an actual by up to 0.05 h: for those only the actuals are compared,
 * with that slack; otherwise actual, met, deficit and percent of every requirement and the totals
 * must match. Resolves to an array of mismatches ([] when they agree).
 *
 * One known, documented difference: the JS oracle's percent is Math.round(actual / required * 100) in
 * floating point, so when the exact percent is a half (e.g. 19.9 of 20 h = 99.5 %) the JS answer
 * depends on float error and can be one lower than the kernel's exact round-half-up. Such exact ties
 * are accepted when the kernel is exactly 1 higher; any other percent difference is a mismatch.
 */
export async function shadowCompareRequirements(entries, opts, jsResult, { env = process.env, log = console.warn } = {}) {
  const k = await loadRequirementsKernel();
  const mb = k.requirementsSummary(entries, opts);
  if (mb.status !== 'ok' || !jsResult || !jsResult.requirements) return [];
  const slack = mb.offGrid / 2 + 0.5;
  const mismatches = [];
  let floatCases = 0;
  for (const [key, r] of Object.entries(jsResult.requirements)) {
    const m = mb.requirements[key];
    if (!m) { mismatches.push({ key, field: 'missing' }); continue; }
    const scale = r.unit === 'hours' ? 10 : 1;
    if (mb.offGrid > 0) {
      if (r.unit !== 'event' && Math.abs(Math.round(m.actual * scale) - Math.round(r.actual * scale)) > slack) mismatches.push({ key, field: 'actual', kernel: m.actual, js: r.actual });
      continue;
    }
    for (const f of ['actual', 'met', 'deficit', 'pct']) {
      if (f === 'met' && floatShortfall(r, m)) { floatCases++; continue; }
      if (f === 'pct' && m.pct - r.pct === 1 && r.unit !== 'event' && exactPercentTie(Math.round(r.required * scale), Math.round(m.actual * scale))) continue;
      if (m[f] !== r[f]) mismatches.push({ key, field: f, kernel: m[f], js: r[f] });
    }
  }
  if (mb.offGrid === 0) {
    if (mb.metCount !== jsResult.metCount + floatCases) mismatches.push({ key: 'metCount', kernel: mb.metCount, js: jsResult.metCount });
    if (floatCases === 0 && mb.allMet !== jsResult.allMet) mismatches.push({ key: 'allMet', kernel: mb.allMet, js: jsResult.allMet });
  }
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] requirements shadow mismatch', JSON.stringify(mismatches));
  return mismatches;
}
