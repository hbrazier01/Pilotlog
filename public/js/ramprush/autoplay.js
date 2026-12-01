/**
 * Ramp Rush demo autoplay — a pure, deterministic "lead line tech" policy over model.js.
 * Each call performs at most one action (like a human tapping), choosing the aircraft whose slot closes first.
 * It always fuels to the placard (never the ticket) and always stows the GPU before release.
 */
import { activeAircraft, nextStep, compatibleSpots, marshal, chock, fuel, gpu, release, SPOTS } from './model.js';

/** Prefer the smallest spot that fits so jet spots stay free for jets. */
function bestSpot(state, ac) {
  const ok = compatibleSpots(state, ac);
  const ga = ok.filter((id) => id.startsWith('GA'));
  if (ga.length) return ga[0];
  // On the jet row, prefer spots away from parked midsize jets (keeps clearance options open).
  const order = SPOTS.filter((s) => s.kind === 'jet').map((s) => s.id);
  return order.find((id) => ok.includes(id)) || null;
}

export function autoplayAction(state) {
  if (state.done) return null;
  const list = activeAircraft(state).slice().sort((a, b) => a.slotAt - b.slotAt);
  for (const ac of list) {
    const s = nextStep(state, ac);
    let r = null;
    if (s === 'marshal') { const spot = bestSpot(state, ac); if (spot) r = { kind: 'marshal', id: ac.id, spot, result: marshal(state, ac.id, spot) }; }
    else if (s === 'chock') r = { kind: 'chock', id: ac.id, result: chock(state, ac.id) };
    else if (s === 'fuel') r = { kind: 'fuel', id: ac.id, grade: ac.fuel, result: fuel(state, ac.id, ac.fuel) };
    else if (s === 'gpu' || s === 'gpuOff') r = { kind: s, id: ac.id, result: gpu(state, ac.id) };
    else if (s === 'release') r = { kind: 'release', id: ac.id, result: release(state, ac.id) };
    if (r && r.result.ok) return r;
    // GPU busy on one aircraft but fuel can still start on another: keep scanning.
    if (s === 'gpu' && !ac.fueled && !ac.fueling) continue;
  }
  return null;
}
