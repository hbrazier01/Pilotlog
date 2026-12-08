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
 * Compare the MoonBit requirements kernel with the evaluate61109a result that was just computed
 * (jsResult is only read): actual, met, deficit and percent of every requirement, plus metCount and
 * allMet, must match exactly. Resolves to an array of mismatches ([] when they agree).
 *
 * Since evaluate61109a sums in whole ticks (each logged value rounded to tenths of an hour / whole
 * counts per entry, the requirement arithmetic on integers), the two earlier documented differences
 * are gone and no tolerance is applied:
 *   - float sums deciding met (a logbook adding up to exactly the minimum showed met=false): fixed in
 *     the JS oracle;
 *   - exact-half percents (JS float rounding could land one lower): the JS oracle now uses the same
 *     integer round-half-up formula;
 *   - off-grid logged values (the kernel rounded them per entry, the oracle only rounded the final
 *     sum): the JS oracle now rounds per entry too, so the off-grid slack is no longer needed.
 */
export async function shadowCompareRequirements(entries, opts, jsResult, { env = process.env, log = console.warn } = {}) {
  const k = await loadRequirementsKernel();
  const mb = k.requirementsSummary(entries, opts);
  if (mb.status !== 'ok' || !jsResult || !jsResult.requirements) return [];
  const mismatches = [];
  for (const [key, r] of Object.entries(jsResult.requirements)) {
    const m = mb.requirements[key];
    if (!m) { mismatches.push({ key, field: 'missing' }); continue; }
    for (const f of ['actual', 'met', 'deficit', 'pct']) {
      if (m[f] !== r[f]) mismatches.push({ key, field: f, kernel: m[f], js: r[f] });
    }
  }
  if (mb.metCount !== jsResult.metCount) mismatches.push({ key: 'metCount', kernel: mb.metCount, js: jsResult.metCount });
  if (mb.allMet !== jsResult.allMet) mismatches.push({ key: 'allMet', kernel: mb.allMet, js: jsResult.allMet });
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] requirements shadow mismatch', JSON.stringify(mismatches));
  return mismatches;
}
