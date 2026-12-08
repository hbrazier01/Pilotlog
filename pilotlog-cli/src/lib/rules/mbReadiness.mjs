/**
 * MoonBit rules kernel, slice 5 (checkride readiness): shadow compare, prototype, off by default.
 *
 * Same flag as the other slices (PILOTLOG_ENABLE_MB_KERNEL=true, see ./mbKernel.mjs). With the flag unset
 * nothing here runs and the kernel modules are never loaded. With it on, computeReadiness builds its result
 * with the JS exactly as before and this only compares: the composed kernels' phase, domain list, every
 * shown domain's status and priority, the three student training domains field by field (text included,
 * rebuilt from the kernel's integer figures) and the summary sentence (from the kernel's count and pick).
 * A response is never taken from the kernel; mismatches are logged only when NODE_ENV !== 'production'.
 *
 * Prototype computation, not an FAA determination.
 */
import { mbKernelEnabled, MB_KERNEL_FLAG } from './mbKernel.mjs';

export { mbKernelEnabled, MB_KERNEL_FLAG };

let readinessPromise = null;
export function loadReadinessKernel() {
  readinessPromise ||= import('../../../../public/js/rules/readiness.js');
  return readinessPromise;
}

const STUDENT = ['trainingProgress', 'requiredHours', 'soloReadiness'];

/**
 * js: { phaseKey, allDomains, summary } from computeReadiness (only read). summarize: the panel's
 * buildReadinessSummary; phases: PILOT_PHASES. Resolves to an array of mismatches ([] when they agree).
 */
export async function shadowCompareReadiness(profile, entries, asOf, js, { env = process.env, log = console.warn } = {}) {
  const k = await loadReadinessKernel();
  const fig = k.readinessFigures({ entries, asOf, phase: profile?.pilotPhase || 'student_ppl', external: k.externalFrom(js.allDomains) });
  const mismatches = [];
  if (fig.status !== 'ok') mismatches.push({ key: 'readiness', field: 'kernel refused', reason: fig.reason });
  else {
    if (fig.phase !== js.phaseKey) mismatches.push({ key: 'phase', kernel: fig.phase, js: js.phaseKey });
    const jsKeys = (js.phases[js.phaseKey] || js.phases.student_ppl).domains;
    if (JSON.stringify(fig.domainKeys) !== JSON.stringify(jsKeys)) mismatches.push({ key: 'domains', kernel: fig.domainKeys, js: jsKeys });
    for (const key of k.KERNEL_DOMAINS) {
      const d = js.allDomains[key] || {};
      if (fig.domains[key].status !== d.status || fig.domains[key].priority !== (d.priority ?? null)) {
        mismatches.push({ key, field: 'status', kernel: fig.domains[key], js: { status: d.status, priority: d.priority ?? null } });
      }
    }
    const objects = { ...js.allDomains };
    for (const key of STUDENT) {
      const mb = k.studentDomainObject(key, fig);
      objects[key] = mb;
      if (JSON.stringify(mb) !== JSON.stringify(js.allDomains[key])) mismatches.push({ key, field: 'object', kernel: mb, js: js.allDomains[key] });
    }
    const shown = {};
    for (const key of fig.domainKeys) shown[key] = js.allDomains[key];
    const jsSummary = js.summarize(shown);
    const mbSummary = k.summaryText(fig, js.allDomains);
    if (mbSummary !== jsSummary) mismatches.push({ key: 'summary', kernel: mbSummary, js: jsSummary });
  }
  if (mismatches.length && env.NODE_ENV !== 'production') log('[mb-kernel] readiness shadow mismatch', JSON.stringify(mismatches));
  return mismatches;
}
