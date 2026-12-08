/**
 * SAMPLE - not for flight planning. Not FAA-approved; does not replace the POH/AFM.
 *
 * Thin JS adapter over the MoonBit kernel compiled to JS (./wbda-kernel.mbt.js, generated from
 * moonbit/wbda by scripts/build-moonbit-wb.sh and committed). The kernel works in exact integers:
 * weight 0.1 lb, arm 0.01 in, fuel 0.1 gal, altimeter 0.01 inHg, OAT 0.1 C. This adapter only
 * rounds user input onto that grid and formats results; the PASS/FAIL decision and every total come
 * from the kernel. Station-limit warnings (seat/baggage/fuel maximums) are adapter-side checks.
 */
import { wb_evaluate, da_compute, kernel_version } from './wbda-kernel.mbt.js';
import { SAMPLE_LABEL } from './sample-aircraft.js';

export { SAMPLE_LABEL };
export const KERNEL_VERSION = kernel_version();

const grid = (x, scale) => {
  const n = Number(x);
  return Number.isFinite(n) ? Math.round(n * scale) : NaN;
};

/**
 * Weight & balance for an aircraft shaped like SAMPLE_AIRCRAFT.
 * load: { weightsLb: { [stationId]: number }, fuelGal: number }
 */
export function evaluateWB(aircraft, load = {}) {
  const weightsLb = load.weightsLb || {};
  const stations = aircraft.stations.map((s) => ({
    id: s.id, label: s.label, armIn: s.armIn, maxLb: s.maxLb ?? null,
    weightLb: s.fixed ? s.defaultLb : Number(weightsLb[s.id] ?? s.defaultLb),
  }));
  const fuelGal = Number(load.fuelGal ?? aircraft.fuel.defaultGal);
  const w10 = stations.map((s) => grid(s.weightLb, 10));
  const arms = [...stations.map((s) => grid(s.armIn, 100)), grid(aircraft.fuel.armIn, 100)];
  const fuel10 = grid(fuelGal, 10);
  const ex = aircraft.envelope.map((v) => grid(v.armIn, 100));
  const ey = aircraft.envelope.map((v) => grid(v.weightLb, 10));
  const all = [...w10, ...arms, fuel10, ...ex, ...ey];
  const base = { label: SAMPLE_LABEL, kernel: KERNEL_VERSION };
  if (all.some((n) => !Number.isSafeInteger(n))) {
    return { ...base, status: 'INVALID', envelope: 'INVALID', reason: 'Every weight, arm and fuel value must be a number.' };
  }
  const [status, tw, tm, edge, fw] = wb_evaluate(w10, arms, fuel10, ex, ey);
  if (status === -1) {
    return { ...base, status: 'INVALID', envelope: 'INVALID', reason: 'An input is outside the range this SAMPLE calculator supports (weights 0-20,000 lb, fuel 0-2,000 gal).' };
  }
  const totalWeightLb = tw / 10;
  const totalMomentLbIn = tm / 1000;
  const cgIn = tw > 0 ? tm / tw / 100 : null;
  const rows = stations.map((s, i) => ({ ...s, weightLb: w10[i] / 10, momentLbIn: (w10[i] * arms[i]) / 1000 }));
  rows.push({ id: 'fuel', label: aircraft.fuel.label, armIn: aircraft.fuel.armIn, fuelGal: fuel10 / 10, weightLb: fw / 10, momentLbIn: (fw * arms[5]) / 1000, maxLb: null });
  const stationWarnings = [];
  for (const r of rows) if (r.maxLb != null && r.weightLb > r.maxLb) stationWarnings.push(`${r.label}: ${r.weightLb} lb is over the SAMPLE limit of ${r.maxLb} lb`);
  if (fuel10 / 10 > aircraft.fuel.maxGal) stationWarnings.push(`Usable fuel: ${fuel10 / 10} gal is over the SAMPLE capacity of ${aircraft.fuel.maxGal} gal`);
  const envelope = status === 1 ? 'PASS' : 'FAIL';
  const reason = status === 1
    ? `CG ${cgIn.toFixed(2)} in at ${totalWeightLb.toFixed(1)} lb is inside the SAMPLE envelope.`
    : edge === -2 ? 'Total weight must be greater than zero.'
      : `Outside the SAMPLE envelope: ${aircraft.edgeReasons[edge] || `edge ${edge}`}.`;
  return {
    ...base,
    status: envelope === 'PASS' && stationWarnings.length === 0 ? 'PASS' : 'FAIL',
    envelope, violationEdge: edge, reason, stationWarnings,
    totalWeightLb, totalMomentLbIn, cgIn, fuelWeightLb: fw / 10, stations: rows,
  };
}

/**
 * Density altitude by the standard approximation (see docs/moonbit-wb.md):
 *   PA = elevation + (29.92 - altimeter) * 1000;  ISA = 15 - 2 * PA / 1000;  DA = PA + 120 * (OAT - ISA)
 */
export function densityAltitude({ fieldElevationFt, altimeterInHg, oatC } = {}) {
  const e = grid(fieldElevationFt, 1), a = grid(altimeterInHg, 100), t = grid(oatC, 10);
  const base = { label: SAMPLE_LABEL, kernel: KERNEL_VERSION };
  if (![e, a, t].every(Number.isSafeInteger)) return { ...base, ok: false, reason: 'Elevation, altimeter and OAT must be numbers.' };
  const [status, pa, dev500, da100] = da_compute(e, a, t);
  if (status !== 1) return { ...base, ok: false, reason: 'Outside the supported range (elevation -2,000 to 20,000 ft, altimeter 25.00-33.00 inHg, OAT -80 to 80 C).' };
  return {
    ...base, ok: true,
    inputs: { fieldElevationFt: e, altimeterInHg: a / 100, oatC: t / 10 },
    pressureAltitudeFt: pa,
    isaTempC: 15 - pa / 500,
    isaDeviationC: dev500 / 500,
    densityAltitudeFt: Math.round(da100 / 100),
    densityAltitudeExactFt: da100 / 100,
  };
}
