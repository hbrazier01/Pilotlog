/**
 * MoonBit rules kernel, slice 4 (ACS progress): shadow compare, prototype, off by default.
 *
 * Same flag as the other slices (PILOTLOG_ENABLE_MB_KERNEL=true, see ./mbKernel.mjs). With the flag unset
 * nothing here runs and the kernel module is never loaded. With it on, buildRecordSummary builds the
 * `acs` field with the JS reference exactly as before and the MoonBit result is only compared; a response
 * is never taken from the kernel, and mismatches are logged only when NODE_ENV !== 'production'.
 *
 * Prototype computation, not an FAA determination.
 */
import { mbKernelEnabled, MB_KERNEL_FLAG } from './mbKernel.mjs';

export { mbKernelEnabled, MB_KERNEL_FLAG };

let acsPromise = null;
export function loadAcsKernel() {
  acsPromise ||= import('../../../../public/js/rules/acs.js');
  return acsPromise;
}

/**
 * Compare the MoonBit field for the same marks (and parts) with the JS field that was just built
 * (jsField is only read). The field is a plain JSON object, so it must match exactly: counts, percent,
 * every area figure, the text. Resolves to an array of mismatches ([] when they agree).
 */
export async function shadowCompareAcs(marks, jsField, parts, { env = process.env, log = console.warn } = {}) {
  const k = await loadAcsKernel();
  const mb = k.acsField(marks, parts);
  const mismatches = [];
  if (!mb) mismatches.push({ key: 'acs', field: 'kernel refused the marks' });
  else if (JSON.stringify(mb) !== JSON.stringify(jsField)) {
    for (const key of new Set([...Object.keys(mb), ...Object.keys(jsField || {})])) {
      if (JSON.stringify(mb[key]) !== JSON.stringify((jsField || {})[key])) mismatches.push({ key, field: 'value', kernel: mb[key], js: (jsField || {})[key] });
    }
  }
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] acs shadow mismatch', JSON.stringify(mismatches));
  return mismatches;
}
