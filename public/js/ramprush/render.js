/**
 * Ramp Rush canvas renderer + ramp geometry. Geometry helpers are pure (testable); draw() only touches the
 * 2D context it is handed. Logical canvas = 1000 × 640, scaled to the element by the caller.
 */
import { SPOTS, AIRCRAFT_TYPES, TIMES, GRADES, activeAircraft, queuedAircraft, spotCheck } from './model.js';

export const W = 1000, H = 640, PX_PER_FT = 2.15;
const TAXI_Y = 92;
export const HOMES = Object.freeze({ '100LL': { x: 880, y: 190 }, 'JET-A': { x: 950, y: 190 }, gpu: { x: 860, y: 560 }, tug: { x: 940, y: 560 } });
export const ENTRY = Object.freeze({ x: -60, y: TAXI_Y }), EXIT = Object.freeze({ x: 1060, y: TAXI_Y });

export function spotRect(id) {
  const s = SPOTS.find((x) => x.id === id); if (!s) return null;
  if (s.kind === 'jet') return { x: 30 + s.index * 160, y: 160, w: 152, h: 160, cx: 30 + s.index * 160 + 76, cy: 240 };
  return { x: 30 + s.index * 112, y: 366, w: 104, h: 118, cx: 30 + s.index * 112 + 52, cy: 425 };
}
export function queuePos(i) { return { x: 110 + i * 150, y: TAXI_Y }; }
const lerp = (a, b, f) => a + (b - a) * Math.max(0, Math.min(1, f));

/** Where an aircraft is drawn right now (logical px), its heading (rad, 0 = nose up) and scale. */
export function aircraftPose(state, ac) {
  const q = queuedAircraft(state);
  if (ac.phase === 'queued') { const p = queuePos(Math.max(0, q.indexOf(ac))); return { ...p, rot: Math.PI / 2, scale: 0.55 }; }
  const r = spotRect(ac.spot) || { cx: EXIT.x, cy: EXIT.y };
  if (ac.phase === 'taxiIn') {
    const f = 1 - (ac.busyUntil - state.t) / TIMES.taxiIn;
    const from = queuePos(0);
    if (f < 0.5) return { x: lerp(from.x, r.cx, f * 2), y: TAXI_Y, rot: Math.PI / 2, scale: lerp(0.55, 0.8, f * 2) };
    return { x: r.cx, y: lerp(TAXI_Y, r.cy, (f - 0.5) * 2), rot: Math.PI, scale: lerp(0.8, 1, (f - 0.5) * 2) };
  }
  if (ac.phase === 'tow') { const f = 1 - (ac.busyUntil - state.t) / TIMES.tow; return { x: r.cx, y: lerp(r.cy, r.cy - 40, f), rot: Math.PI, scale: 1 }; }
  if (ac.phase === 'taxiOut') {
    const f = 1 - (ac.busyUntil - state.t) / TIMES.taxiOut; const y0 = ac.towed ? r.cy - 40 : r.cy;
    if (f < 0.4) return { x: r.cx, y: lerp(y0, TAXI_Y, f / 0.4), rot: 0, scale: lerp(1, 0.8, f / 0.4) };
    return { x: lerp(r.cx, EXIT.x, (f - 0.4) / 0.6), y: TAXI_Y, rot: Math.PI / 2, scale: 0.8 };
  }
  return { x: r.cx, y: r.cy, rot: Math.PI, scale: 1 };
}

/** Equipment target positions (truck beside the wing, GPU at the nose, tug on the nosewheel). */
export function equipmentTargets(state) {
  const out = {};
  for (const k of ['100LL', 'JET-A', 'gpu', 'tug']) {
    const e = state.equipment[k]; const id = k === 'gpu' ? e.with : e.busyWith;
    const ac = id != null ? state.aircraft.find((a) => a.id === id && !a.gone) : null;
    if (!ac) { out[k] = { ...HOMES[k], busy: false }; continue; }
    const p = aircraftPose(state, ac); const half = (ac.span * PX_PER_FT) / 2;
    if (k === 'gpu') out[k] = { x: p.x - 26, y: p.y + (ac.len * PX_PER_FT) / 2 - 6, busy: true };
    else if (k === 'tug') out[k] = { x: p.x, y: p.y - (ac.len * PX_PER_FT) / 2 - 12, busy: true };
    else out[k] = { x: p.x + half * 0.55, y: p.y + 30, busy: true };
  }
  return out;
}

/** Hit test in logical coords → { kind:'aircraft', id } | { kind:'spot', id } | null. Aircraft win over spots. */
export function hitTest(state, x, y) {
  let best = null, bestD = Infinity;
  for (const ac of activeAircraft(state)) {
    const p = aircraftPose(state, ac); const r = Math.max(26, (ac.span * PX_PER_FT * p.scale) / 2.2);
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < r && d < bestD) { best = { kind: 'aircraft', id: ac.id }; bestD = d; }
  }
  if (best) return best;
  for (const s of SPOTS) { const r = spotRect(s.id); if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { kind: 'spot', id: s.id }; }
  return null;
}

const TYPE_COLORS = { single: '#e6edf7', twin: '#c7d2fe', turboprop: '#fde68a', lightjet: '#f5f5f5', midjet: '#e2e8f0' };

function drawPlane(ctx, ac, p) {
  const T = AIRCRAFT_TYPES[ac.type]; const s = PX_PER_FT * p.scale;
  const span = T.span * s, len = T.len * s;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(6, 8, span / 2, len / 2.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = TYPE_COLORS[ac.type]; ctx.strokeStyle = '#0b0f16'; ctx.lineWidth = 1.5;
  const jet = T.engine === 'turbine' && ac.type !== 'turboprop';
  const wingY = jet ? -len * 0.02 : -len * 0.18;
  // wing
  ctx.beginPath();
  if (jet) { ctx.moveTo(-len * 0.06, wingY - len * 0.08); ctx.lineTo(-span / 2, wingY + len * 0.16); ctx.lineTo(-span / 2, wingY + len * 0.22); ctx.lineTo(0, wingY + len * 0.1); ctx.lineTo(span / 2, wingY + len * 0.22); ctx.lineTo(span / 2, wingY + len * 0.16); ctx.lineTo(len * 0.06, wingY - len * 0.08); }
  else ctx.rect(-span / 2, wingY - len * 0.06, span, len * 0.13);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // fuselage
  ctx.beginPath(); ctx.ellipse(0, 0, Math.max(3, len * 0.075), len / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // tail
  ctx.beginPath(); ctx.rect(-span * 0.18, len * 0.38, span * 0.36, len * 0.08); ctx.fill(); ctx.stroke();
  // engines / props
  ctx.fillStyle = '#334155';
  if (ac.type === 'single') { ctx.fillRect(-len * 0.2, -len / 2 - 2, len * 0.4, 2.5); }
  else if (ac.type === 'twin' || ac.type === 'turboprop') { for (const sx of [-1, 1]) { ctx.fillRect(sx * span * 0.22 - 3, wingY - len * 0.16, 6, len * 0.2); ctx.fillRect(sx * span * 0.22 - len * 0.14, wingY - len * 0.17, len * 0.28, 2); } }
  else { for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * len * 0.11, len * 0.22, len * 0.045, len * 0.1, 0, 0, Math.PI * 2); ctx.fill(); } }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function drawTag(ctx, state, ac, p, selected) {
  const remain = ac.slotAt - state.t;
  const w = 124, h = 34; const x = Math.max(4, Math.min(W - w - 4, p.x - w / 2)); const y = Math.max(40, p.y - (ac.phase === 'queued' ? 52 : 82));
  ctx.save();
  roundRect(ctx, x, y, w, h, 6); ctx.fillStyle = selected ? 'rgba(40,52,8,.95)' : 'rgba(3,6,15,.86)'; ctx.fill();
  ctx.lineWidth = selected ? 2 : 1; ctx.strokeStyle = selected ? '#d7ff3a' : ac.late ? '#ff4d5e' : 'rgba(215,255,58,.35)'; ctx.stroke();
  ctx.font = '800 11px ui-monospace,Menlo,monospace'; ctx.fillStyle = '#e6edf7'; ctx.textBaseline = 'top';
  ctx.fillText(ac.callsign + (ac.quick ? ' QT' : ''), x + 6, y + 4);
  const tm = ac.late ? 'LATE' : `${Math.max(0, Math.ceil(remain))}s`;
  ctx.fillStyle = ac.late || remain < 10 ? '#ff4d5e' : remain < 20 ? '#fbbf24' : '#34f5a0'; ctx.textAlign = 'right'; ctx.fillText(tm, x + w - 6, y + 4); ctx.textAlign = 'left';
  // service icons
  let ix = x + 6; const iy = y + 19;
  const chip = (label, bg, fg, done) => { ctx.font = '700 9px ui-monospace,Menlo,monospace'; const tw = ctx.measureText(label).width + 8; roundRect(ctx, ix, iy, tw, 12, 3); ctx.fillStyle = done ? '#34f5a0' : bg; ctx.fill(); ctx.fillStyle = done ? '#06281c' : fg; ctx.fillText(label, ix + 4, iy + 2); ix += tw + 3; };
  chip(ac.fuel === GRADES.AVGAS ? '100LL' : 'JET-A', ac.fuel === GRADES.AVGAS ? '#1d4ed8' : '#05070c', '#fff', ac.fueled);
  if (ac.needsGpu) chip('GPU', '#3b2a05', '#fbbf24', ac.gpuDone && ac.gpu !== 'on');
  if (ac.needsTow) chip('TOW', '#2a0b3b', '#f472d0', ac.towed);
  if (ac.chocked) chip('▲', '#4a1d06', '#fb923c', false);
  ctx.restore();
}

function drawTruck(ctx, x, y, kind) {
  ctx.save(); ctx.translate(x, y);
  if (kind === 'gpu') { ctx.fillStyle = '#facc15'; ctx.fillRect(-12, -9, 24, 18); ctx.fillStyle = '#0b0f16'; ctx.font = '900 8px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GPU', 0, 0); }
  else if (kind === 'tug') { ctx.fillStyle = '#f97316'; ctx.fillRect(-11, -14, 22, 28); ctx.fillStyle = '#0b0f16'; ctx.fillRect(-7, -8, 14, 8); ctx.font = '900 7px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#0b0f16'; ctx.fillText('TUG', 0, 10); }
  else {
    const avgas = kind === GRADES.AVGAS;
    ctx.fillStyle = avgas ? '#1d4ed8' : '#05070c'; ctx.strokeStyle = avgas ? '#93c5fd' : '#e6edf7'; ctx.lineWidth = 1.5;
    ctx.fillRect(-14, -26, 28, 52); ctx.strokeRect(-14, -26, 28, 52); ctx.fillStyle = '#cbd5e1'; ctx.fillRect(-12, -24, 24, 9);
    ctx.save(); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#fff'; ctx.font = '900 9px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(avgas ? '100LL' : 'JET-A', -6, 0); ctx.restore();
  }
  ctx.restore();
}

/** Draw a full frame. view = { selectedId, eq (smoothed equipment positions), flash: { spot, until, bad } } */
export function draw(ctx, state, view = {}) {
  ctx.save();
  // asphalt
  ctx.fillStyle = '#151a22'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1b212b'; for (let i = 0; i < 26; i++) ctx.fillRect((i * 97) % W, (i * 53) % H, 60, 2);
  // taxiway
  ctx.fillStyle = '#10141b'; ctx.fillRect(0, TAXI_Y - 38, W, 76);
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(0, TAXI_Y); ctx.lineTo(W, TAXI_Y); ctx.stroke();
  ctx.strokeStyle = 'rgba(250,204,21,.8)'; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(0, TAXI_Y - 38); ctx.lineTo(W, TAXI_Y - 38); ctx.moveTo(0, TAXI_Y + 38); ctx.lineTo(W, TAXI_Y + 38); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = '800 10px ui-monospace,Menlo,monospace'; ctx.fillStyle = '#facc15'; ctx.textBaseline = 'middle';
  ctx.fillText('◀ TWY A · ENTRY', 8, TAXI_Y - 26); ctx.textAlign = 'right'; ctx.fillText('TO RUNWAY ▶', W - 8, TAXI_Y - 26); ctx.textAlign = 'left';
  // spots
  const sel = view.selectedId != null ? state.aircraft.find((a) => a.id === view.selectedId && !a.gone) : null;
  for (const s of SPOTS) {
    const r = spotRect(s.id);
    let col = 'rgba(250,204,21,.75)';
    if (sel && sel.phase === 'queued') col = spotCheck(state, sel, s.id).ok ? 'rgba(52,245,160,.95)' : 'rgba(255,77,94,.55)';
    if (view.flash && view.flash.spot === s.id && view.flash.until > state.t) col = view.flash.bad ? '#ff4d5e' : '#34f5a0';
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash(s.kind === 'jet' ? [] : [6, 4]); ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]);
    // lead-in line + T-bar stop
    ctx.strokeStyle = 'rgba(250,204,21,.45)'; ctx.beginPath(); ctx.moveTo(r.cx, r.y); ctx.lineTo(r.cx, r.y + r.h - 18); ctx.moveTo(r.cx - 14, r.y + r.h - 18); ctx.lineTo(r.cx + 14, r.y + r.h - 18); ctx.stroke();
    ctx.fillStyle = col; ctx.font = '900 12px ui-monospace,Menlo,monospace'; ctx.fillText(s.id, r.x + 6, r.y + r.h - 9);
    ctx.fillStyle = 'rgba(125,138,165,.9)'; ctx.font = '700 8px ui-monospace,Menlo,monospace'; ctx.textAlign = 'right'; ctx.fillText(`≤${s.maxSpan} FT`, r.x + r.w - 5, r.y + r.h - 9); ctx.textAlign = 'left';
  }
  ctx.fillStyle = 'rgba(125,138,165,.9)'; ctx.font = '800 10px ui-monospace,Menlo,monospace';
  ctx.fillText('JET ROW · 72 FT CENTRES', 30, 150); ctx.fillText('GA ROW · 50 FT CENTRES', 30, 356);
  // fuel farm
  ctx.fillStyle = '#0d1118'; ctx.fillRect(840, 130, 150, 120); ctx.strokeStyle = 'rgba(255,77,94,.6)'; ctx.setLineDash([4, 4]); ctx.strokeRect(840, 130, 150, 120); ctx.setLineDash([]);
  ctx.fillStyle = '#ff4d5e'; ctx.fillText('FUEL FARM · NO SMOKING', 846, 142);
  // FBO building + equipment parking
  ctx.fillStyle = '#0f1a2e'; ctx.fillRect(0, 590, 820, 50); ctx.fillStyle = '#d7ff3a'; ctx.font = '900 12px ui-monospace,Menlo,monospace'; ctx.fillText('FBO · LINE OFFICE · CUSTOMER LOUNGE', 16, 614);
  ctx.strokeStyle = 'rgba(215,255,58,.4)'; ctx.strokeRect(830, 520, 160, 80); ctx.fillStyle = 'rgba(215,255,58,.7)'; ctx.font = '800 9px ui-monospace,Menlo,monospace'; ctx.fillText('GSE PARKING', 836, 530);
  // aircraft
  const list = activeAircraft(state);
  for (const ac of list) {
    const p = aircraftPose(state, ac); drawPlane(ctx, ac, p);
    if (ac.chocked && ac.phase === 'parked') { ctx.fillStyle = '#fb923c'; for (const dx of [-30, 30]) { ctx.beginPath(); ctx.moveTo(p.x + dx, p.y - 46); ctx.lineTo(p.x + dx - 5, p.y - 38); ctx.lineTo(p.x + dx + 5, p.y - 38); ctx.closePath(); ctx.fill(); } }
  }
  // equipment
  const eq = view.eq || equipmentTargets(state);
  drawTruck(ctx, eq['100LL'].x, eq['100LL'].y, '100LL'); drawTruck(ctx, eq['JET-A'].x, eq['JET-A'].y, 'JET-A');
  drawTruck(ctx, eq.gpu.x, eq.gpu.y, 'gpu'); drawTruck(ctx, eq.tug.x, eq.tug.y, 'tug');
  // hose / cable
  for (const k of ['100LL', 'JET-A']) { const e = state.equipment[k]; if (e.busyWith != null) { const ac = list.find((a) => a.id === e.busyWith); if (ac) { const p = aircraftPose(state, ac); ctx.strokeStyle = k === '100LL' ? '#60a5fa' : '#e6edf7'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(eq[k].x, eq[k].y); ctx.quadraticCurveTo(p.x + 10, p.y + 30, p.x + 6, p.y); ctx.stroke(); } } }
  if (state.equipment.gpu.with != null) { const ac = list.find((a) => a.id === state.equipment.gpu.with); if (ac) { const p = aircraftPose(state, ac); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(eq.gpu.x, eq.gpu.y); ctx.lineTo(p.x - 6, p.y + 10); ctx.stroke(); } }
  // tags on top
  for (const ac of list) { if (ac.phase === 'taxiOut') continue; drawTag(ctx, state, ac, aircraftPose(state, ac), view.selectedId === ac.id); }
  if (!list.length && !state.done) { ctx.fillStyle = 'rgba(125,138,165,.8)'; ctx.font = '700 13px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.fillText(state.t > 0 ? 'Ramp clear — traffic inbound…' : 'Press Start shift', W / 2, 520); ctx.textAlign = 'left'; }
  ctx.restore();
}
