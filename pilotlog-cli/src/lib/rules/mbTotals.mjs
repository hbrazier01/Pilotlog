/**
 * MoonBit rules kernel, slice 2 (logbook totals): shadow compare, prototype, off by default.
 *
 * Uses the same flag as slice 1 (PILOTLOG_ENABLE_MB_KERNEL=true, see ./mbKernel.mjs). With the flag
 * unset nothing here runs and the kernel module is never loaded. With it on, the production JS
 * totals are computed exactly as before and the MoonBit result is only compared; a response is
 * never taken from the kernel, and mismatches are logged only when NODE_ENV !== 'production'.
 *
 * Prototype computation, not an FAA determination.
 */
import { mbKernelEnabled, MB_KERNEL_FLAG } from './mbKernel.mjs';

export { mbKernelEnabled, MB_KERNEL_FLAG };

let totalsPromise = null;
export function loadTotalsKernel() {
  totalsPromise ||= import('../../../../public/js/rules/totals.js');
  return totalsPromise;
}

/**
 * Compare the MoonBit totals kernel with the production JS totals that were just computed.
 * profile 'api'    = computeTotals (readApi.mjs): total, pic, dual, xc, night, instrument, approaches... and landings
 * profile 'cockpit' = entryTotals (cockpit/entries.mjs): total, dual, solo, pic, night, xc and count
 * jsTotals is the production result (hours as Numbers, rounded to 0.1 or not); it is only read.
 * Entries with values off the tenth-of-an-hour grid are rounded per entry by the kernel, so each
 * can move a total by up to 0.05 h; those get that much slack. Resolves to an array of mismatches.
 */
export async function shadowCompareTotals(entries, jsTotals, profile, { env = process.env, log = console.warn } = {}) {
  const k = await loadTotalsKernel();
  const mb = k.totalsSummary(entries, { profile });
  if (mb.status !== 'ok') return [];
  const slack = mb.offGrid / 2 + 0.5;
  const mismatches = [];
  const hourFields = profile === 'cockpit' ? ['total', 'dual', 'solo', 'pic', 'night', 'xc'] : ['total', 'pic', 'dual', 'xc', 'night', 'actualInstrument', 'simulatedInstrument'];
  const countFields = profile === 'cockpit' ? [] : k.COUNT_COLUMNS;
  const js = jsTotals || {};
  for (const f of hourFields) {
    const want = Math.round(Number(js[f]) * 10);
    if (!Number.isFinite(want) || Math.abs(mb.tenths[f] - want) > slack) mismatches.push({ field: f, kernel: mb.tenths[f] / 10, js: Number(js[f]) });
  }
  for (const f of countFields) {
    const want = Number(js[f]);
    if (!Number.isFinite(want) || Math.abs(mb.counts[f] - want) > slack) mismatches.push({ field: f, kernel: mb.counts[f], js: want });
  }
  if (profile === 'cockpit' && js.count !== undefined && js.count !== mb.entries) mismatches.push({ field: 'count', kernel: mb.entries, js: js.count });
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] totals shadow mismatch', profile, JSON.stringify(mismatches));
  return mismatches;
}
