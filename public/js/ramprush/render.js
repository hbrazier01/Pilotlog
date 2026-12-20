/**
 * Ramp Rush canvas renderer + ramp geometry (2.5D Tower Cam + 2D Tactical + dynamic time-of-day + Retro Dither/CRT).
 * Pure & deterministic: no DOM, clock, randomness, or network. draw() only touches the 2D context it is handed.
 * Logical canvas = 1000 × 640, scaled to the element by the caller.
 */
import { SPOTS, AIRCRAFT_TYPES, TIMES, GRADES, CLEARANCE_BUFFER_FT, activeAircraft, queuedAircraft, spotCheck, waveAt } from './model.js';

export const W = 1000, H = 640, PX_PER_FT = 2.15;
export const VIEW_MODES = Object.freeze({ TOWER: '2.5d', TACTICAL: '2d' });
export const DEFAULT_VIEW_MODE = VIEW_MODES.TOWER;

const TAXI_Y = 92;
export const HOMES = Object.freeze({ '100LL': { x: 880, y: 190 }, 'JET-A': { x: 950, y: 190 }, gpu: { x: 860, y: 560 }, tug: { x: 940, y: 560 } });
export const ENTRY = Object.freeze({ x: -60, y: TAXI_Y }), EXIT = Object.freeze({ x: 1060, y: TAXI_Y });

/** Elevated Tower Cam pinhole homography parameters (exact algebraic inverse on ground plane wz = 0). */
export const CAM = Object.freeze({
  cxWorld: 500,
  cxScreen: 500,
  syBase: 632,
  zNear: 960,
  f: 950,
  pitchCos: 0.62,
  pitchSin: 1.04,
  skewX: 0.06,
  zScale: 1.05,
});

/** Precomputed Bayer 4×4 ordered-dither threshold matrix normalized to [-0.5, 0.5). */
export const BAYER_4X4 = Object.freeze([
  -0.5000,  0.0000, -0.3750,  0.1250,
   0.2500, -0.2500,  0.3750, -0.1250,
  -0.3125,  0.1875, -0.4375,  0.0625,
   0.4375, -0.0625,  0.3125, -0.1875,
]);

export function spotRect(id) {
  const s = SPOTS.find((x) => x.id === id); if (!s) return null;
  if (s.kind === 'jet') return { x: 30 + s.index * 160, y: 160, w: 152, h: 160, cx: 30 + s.index * 160 + 76, cy: 240 };
  return { x: 30 + s.index * 112, y: 366, w: 104, h: 118, cx: 30 + s.index * 112 + 52, cy: 425 };
}
export function queuePos(i) { return { x: 110 + i * 150, y: TAXI_Y }; }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, f) => a + (b - a) * clamp(f, 0, 1);
const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

/** Project world (wx, wy, wz) into logical canvas (x, y, scale) for either '2.5d' Tower Cam or '2d' Tactical. */
export function project(wx, wy, wz = 0, mode = VIEW_MODES.TOWER) {
  if (mode === VIEW_MODES.TACTICAL) return { x: wx, y: wy, scale: 1 };
  const A = H - wy;
  const Z = CAM.zNear + A * CAM.pitchCos;
  const scale = CAM.f / Z;
  const x = CAM.cxScreen + (wx - CAM.cxWorld + CAM.skewX * A) * scale;
  const y = CAM.syBase - (A * CAM.pitchSin + wz * CAM.zScale) * scale;
  return { x, y, scale };
}

/** Exact inverse projection from logical canvas (sx, sy) onto the ground plane (wz = 0). */
export function unproject(sx, sy, mode = VIEW_MODES.TOWER) {
  if (mode === VIEW_MODES.TACTICAL) return { x: sx, y: sy };
  const dy = CAM.syBase - sy;
  const denom = CAM.pitchSin * CAM.f - dy * CAM.pitchCos;
  if (Math.abs(denom) < 1e-6) return { x: NaN, y: NaN };
  const A = (dy * CAM.zNear) / denom;
  const wy = H - A;
  const scale = CAM.f / (CAM.zNear + A * CAM.pitchCos);
  const wx = CAM.cxWorld + (sx - CAM.cxScreen) / scale - CAM.skewX * A;
  return { x: wx, y: wy };
}

/** Where an aircraft is drawn right now (logical world px), its heading (rad, 0 = nose up) and scale. */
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

/**
 * Hit test in logical canvas coords → { kind:'aircraft', id } | { kind:'spot', id } | null.
 * Defaults to '2d' for backward compatibility with direct world-coord callers; pass '2.5d' for Tower Cam.
 * Aircraft win over spots.
 */
export function hitTest(state, x, y, mode = VIEW_MODES.TACTICAL) {
  const is25d = mode === VIEW_MODES.TOWER;
  let best = null, bestD = Infinity;
  for (const ac of activeAircraft(state)) {
    const p = aircraftPose(state, ac);
    if (is25d) {
      const elev = ac.type === 'midjet' ? 10 : ac.type === 'lightjet' || ac.type === 'turboprop' ? 8 : 6;
      const sc = project(p.x, p.y, elev, VIEW_MODES.TOWER);
      const r = Math.max(24, (ac.span * PX_PER_FT * p.scale * sc.scale) / 2.15);
      const d = Math.hypot(x - sc.x, (y - sc.y) * 1.15);
      if (d < r && d < bestD) { best = { kind: 'aircraft', id: ac.id }; bestD = d; }
    } else {
      const r = Math.max(26, (ac.span * PX_PER_FT * p.scale) / 2.2);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < r && d < bestD) { best = { kind: 'aircraft', id: ac.id }; bestD = d; }
    }
  }
  if (best) return best;
  const wpt = is25d ? unproject(x, y, VIEW_MODES.TOWER) : { x, y };
  if (!Number.isFinite(wpt.x) || !Number.isFinite(wpt.y)) return null;
  for (const s of SPOTS) {
    const r = spotRect(s.id);
    if (wpt.x >= r.x && wpt.x <= r.x + r.w && wpt.y >= r.y && wpt.y <= r.y + r.h) return { kind: 'spot', id: s.id };
  }
  return null;
}

/* ── Dynamic time-of-day lighting across waves ────────────────────────────────────────────────────────── */

function mix3(a, b, t) {
  const f = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}
function mixPalette(morn, rush, night, rushMix, nightMix) {
  const day = mix3(morn, rush, rushMix);
  return mix3(day, night, nightMix);
}
const rgb = (c, a = 1) => (a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`);

const PAL_MORN = {
  skyTop: [46, 98, 160], skyBot: [148, 198, 232], horizon: [192, 220, 236],
  grass: [44, 68, 52], asphalt: [48, 57, 70], asphaltHi: [59, 70, 86], taxiway: [36, 44, 56],
  hangarRoof: [96, 114, 138], hangarFront: [66, 80, 100], hangarSide: [44, 55, 72], hangarDoor: [34, 43, 56],
  towerWall: [164, 178, 196], towerSide: [112, 126, 146], towerGlass: [42, 92, 122],
  markings: [250, 204, 21],
};
const PAL_RUSH = {
  skyTop: [74, 58, 106], skyBot: [232, 146, 84], horizon: [252, 190, 116],
  grass: [54, 58, 40], asphalt: [44, 46, 56], asphaltHi: [58, 57, 68], taxiway: [33, 35, 44],
  hangarRoof: [122, 104, 98], hangarFront: [86, 74, 72], hangarSide: [52, 46, 54], hangarDoor: [38, 34, 42],
  towerWall: [204, 176, 148], towerSide: [132, 106, 94], towerGlass: [92, 98, 114],
  markings: [252, 198, 36],
};
const PAL_NIGHT = {
  skyTop: [7, 11, 26], skyBot: [22, 30, 58], horizon: [38, 42, 74],
  grass: [12, 20, 22], asphalt: [18, 23, 33], asphaltHi: [24, 31, 45], taxiway: [13, 17, 26],
  hangarRoof: [30, 38, 56], hangarFront: [22, 29, 44], hangarSide: [14, 19, 30], hangarDoor: [11, 15, 24],
  towerWall: [48, 58, 78], towerSide: [28, 35, 50], towerGlass: [24, 68, 92],
  markings: [215, 180, 32],
};

/**
 * Compute deterministic time-of-day lighting state from shift state or (t, duration).
 * Smoothly transitions: Quiet Morning (0..0.25) -> Quick-Turn Rush (0.25..0.60) -> Dusk/Night Peak Push (0.60..1.00).
 */
export function lightingAt(tOrState, durationArg) {
  let t = 0, duration = 180;
  if (tOrState && typeof tOrState === 'object') {
    t = Number(tOrState.t) || 0;
    duration = Number(tOrState.duration) || 180;
  } else {
    t = Number(tOrState) || 0;
    duration = Number(durationArg) || 180;
  }
  const progress = duration > 0 ? clamp(t / duration, 0, 1) : 0;
  const wave = waveAt(t, duration);
  // Smooth blend factors
  const rushMix = smoothstep(0.18, 0.36, progress);
  const nightMix = smoothstep(0.54, 0.78, progress);
  // Sun / shadow vector: short morning shadow -> long golden-hour shadow -> softer floodlight night shadow
  const sunX = lerp(lerp(10, 28, rushMix), 6, nightMix);
  const sunY = lerp(lerp(8, 18, rushMix), 10, nightMix);
  const shadowAlpha = lerp(lerp(0.36, 0.48, rushMix), 0.28, nightMix);
  const shadowScale = lerp(lerp(1.0, 1.38, rushMix), 0.95, nightMix);

  const taxiLightsIntensity = smoothstep(0.52, 0.72, progress);
  const floodlightIntensity = smoothstep(0.56, 0.76, progress);
  const strobeIntensity = smoothstep(0.48, 0.70, progress);
  const lightbarIntensity = smoothstep(0.54, 0.74, progress);

  const palette = {};
  for (const k of Object.keys(PAL_MORN)) {
    palette[k] = rgb(mixPalette(PAL_MORN[k], PAL_RUSH[k], PAL_NIGHT[k], rushMix, nightMix));
  }
  const phaseLabel = wave.key === 'peak' ? 'Dusk / Night Peak' : wave.label;

  return {
    progress,
    phase: wave.key,
    label: phaseLabel,
    rushMix,
    nightMix,
    sunVec: { x: sunX, y: sunY },
    shadowAlpha,
    shadowScale,
    taxiLightsIntensity,
    floodlightIntensity,
    strobeIntensity,
    lightbarIntensity,
    palette,
  };
}

/* ── Geometry & 3D helpers ────────────────────────────────────────────────────────────────────────────── */

const TYPE_COLORS = { single: '#e6edf7', twin: '#c7d2fe', turboprop: '#fde68a', lightjet: '#f5f5f5', midjet: '#e2e8f0' };
const TYPE_SHADE = { single: '#9fb2cc', twin: '#8b9be0', turboprop: '#d4b448', lightjet: '#b8c2d0', midjet: '#9fb0c4' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawQuadWorld(ctx, x1, y1, x2, y2, mode) {
  const p1 = project(x1, y1, 0, mode), p2 = project(x2, y1, 0, mode);
  const p3 = project(x2, y2, 0, mode), p4 = project(x1, y2, 0, mode);
  poly(ctx, [p1, p2, p3, p4]);
}

function drawBox3D(ctx, x1, y1, x2, y2, z0, z1, colors, mode) {
  const bl = project(x1, y2, z0, mode), br = project(x2, y2, z0, mode);
  const fl = project(x1, y1, z0, mode), fr = project(x2, y1, z0, mode);
  const tbl = project(x1, y2, z1, mode), tbr = project(x2, y2, z1, mode);
  const tfl = project(x1, y1, z1, mode), tfr = project(x2, y1, z1, mode);
  // Visible side wall depending on horizontal position relative to screen center
  const midX = (x1 + x2) / 2;
  if (midX < CAM.cxWorld + 40) {
    // Right side visible
    poly(ctx, [fr, br, tbr, tfr]);
    ctx.fillStyle = colors.side; ctx.fill();
  } else {
    // Left side visible
    poly(ctx, [fl, bl, tbl, tfl]);
    ctx.fillStyle = colors.side; ctx.fill();
  }
  // Front wall (y = y2)
  poly(ctx, [bl, br, tbr, tbl]);
  ctx.fillStyle = colors.front; ctx.fill();
  if (colors.stroke) { ctx.strokeStyle = colors.stroke; ctx.lineWidth = 1; ctx.stroke(); }
  // Roof
  poly(ctx, [tfl, tfr, tbr, tbl]);
  ctx.fillStyle = colors.roof; ctx.fill();
  if (colors.stroke) { ctx.strokeStyle = colors.stroke; ctx.lineWidth = 1; ctx.stroke(); }
  return { bl, br, fl, fr, tbl, tbr, tfl, tfr };
}

/* ── Sky, Hangars, Control Tower & Floodlights (2.5D Tower Cam) ───────────────────────────────────────── */

const STARS = [
  [48, 22], [112, 36], [186, 18], [264, 42], [332, 16], [418, 28], [492, 19],
  [578, 34], [648, 15], [724, 38], [790, 21], [862, 30], [938, 18], [972, 46],
];

function drawSkyAndHorizon(ctx, light) {
  const horY = project(500, -90, 0, VIEW_MODES.TOWER).y;
  const g = ctx.createLinearGradient(0, 0, 0, horY + 26);
  if (g && g.addColorStop) {
    g.addColorStop(0, light.palette.skyTop);
    g.addColorStop(0.75, light.palette.skyBot);
    g.addColorStop(1, light.palette.horizon);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = light.palette.skyTop;
  }
  ctx.fillRect(0, 0, W, horY + 26);

  // Subtle sun glow during morning & golden hour
  if (light.nightMix < 0.85) {
    const sunAlpha = (1 - light.nightMix) * (0.28 + light.rushMix * 0.34);
    const sx = lerp(240, 120, light.rushMix), sy = lerp(54, 118, light.rushMix);
    const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 140);
    if (sg && sg.addColorStop) {
      sg.addColorStop(0, light.rushMix > 0.3 ? `rgba(255,214,140,${sunAlpha.toFixed(3)})` : `rgba(255,250,230,${sunAlpha.toFixed(3)})`);
      sg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = sg; ctx.fillRect(0, 0, W, horY + 26);
    }
  }

  // Stars at dusk/night
  if (light.nightMix > 0.35) {
    const sa = (light.nightMix - 0.35) / 0.65;
    ctx.fillStyle = `rgba(226,240,255,${(sa * 0.78).toFixed(3)})`;
    for (let i = 0; i < STARS.length; i++) {
      const [sx, sy] = STARS[i];
      ctx.fillRect(sx, sy, i % 3 === 0 ? 2 : 1.5, i % 3 === 0 ? 2 : 1.5);
    }
  }

  // Distant airfield ridge / treeline silhouette
  ctx.fillStyle = light.nightMix > 0.5 ? '#10182b' : light.rushMix > 0.3 ? '#3b3549' : '#3a5468';
  ctx.beginPath();
  ctx.moveTo(0, horY + 20);
  const ridge = [0, 8, 120, -4, 260, 4, 410, -8, 560, 2, 710, -6, 860, 4, 1000, -2];
  for (let i = 0; i < ridge.length; i += 2) ctx.lineTo(ridge[i], horY + ridge[i + 1]);
  ctx.lineTo(W, horY + 24); ctx.lineTo(0, horY + 24); ctx.closePath(); ctx.fill();
}

function drawHangarsAndTower(ctx, light, visT) {
  const m = VIEW_MODES.TOWER;
  const pal = light.palette;
  const stroke = light.nightMix > 0.5 ? 'rgba(148,180,220,.22)' : 'rgba(15,23,42,.38)';

  // North Hangar Row (behind TWY A, wy = -72..-12)
  const hangars = [
    { x1: 30, x2: 265, y1: -72, y2: -12, h: 52, label: 'HANGAR 1' },
    { x1: 295, x2: 550, y1: -76, y2: -12, h: 62, label: 'HANGAR 2' },
    { x1: 580, x2: 810, y1: -70, y2: -12, h: 56, label: 'FBO EXEC' },
  ];

  for (const hg of hangars) {
    // Ground shadow cast forward/side from hangar
    const shDx = light.sunVec.x * 1.15, shDy = light.sunVec.y * 0.9;
    poly(ctx, [
      project(hg.x1, hg.y2, 0, m),
      project(hg.x2, hg.y2, 0, m),
      project(hg.x2 + shDx, hg.y2 + shDy, 0, m),
      project(hg.x1 + shDx, hg.y2 + shDy, 0, m),
    ]);
    ctx.fillStyle = `rgba(4,8,18,${(light.shadowAlpha * 0.72).toFixed(3)})`; ctx.fill();

    const box = drawBox3D(ctx, hg.x1, hg.y1, hg.x2, hg.y2, 0, hg.h, {
      roof: pal.hangarRoof, front: pal.hangarFront, side: pal.hangarSide, stroke,
    }, m);

    // Architectural roof fascia stripe
    const s1 = project(hg.x1, hg.y2, hg.h - 7, m), s2 = project(hg.x2, hg.y2, hg.h - 7, m);
    poly(ctx, [box.tbl, box.tbr, s2, s1]);
    ctx.fillStyle = light.nightMix > 0.5 ? 'rgba(215,255,58,.45)' : 'rgba(215,255,58,.75)'; ctx.fill();

    // Hangar bay door on front wall
    const dw1 = hg.x1 + 24, dw2 = hg.x2 - 24;
    const d1 = project(dw1, hg.y2, 0, m), d2 = project(dw2, hg.y2, 0, m);
    const d3 = project(dw2, hg.y2, hg.h * 0.62, m), d4 = project(dw1, hg.y2, hg.h * 0.62, m);
    poly(ctx, [d1, d2, d3, d4]);
    ctx.fillStyle = pal.hangarDoor; ctx.fill();
    ctx.strokeStyle = 'rgba(148,163,184,.28)'; ctx.lineWidth = 1; ctx.stroke();

    // Ribbed bay door segments
    for (let k = 1; k <= 3; k++) {
      const rx = lerp(dw1, dw2, k / 4);
      const rb = project(rx, hg.y2, 0, m), rt = project(rx, hg.y2, hg.h * 0.62, m);
      ctx.beginPath(); ctx.moveTo(rb.x, rb.y); ctx.lineTo(rt.x, rt.y); ctx.stroke();
    }

    // Warm interior apron spill at dusk/night
    if (light.floodlightIntensity > 0.05) {
      const glow = light.floodlightIntensity;
      poly(ctx, [d1, d2, project(dw2, hg.y2 + 22, 0, m), project(dw1, hg.y2 + 22, 0, m)]);
      ctx.fillStyle = `rgba(255,216,138,${(glow * 0.16).toFixed(3)})`; ctx.fill();
    }

    // Subtle hangar label
    const lp = project((hg.x1 + hg.x2) / 2, hg.y2, hg.h * 0.77, m);
    ctx.fillStyle = light.nightMix > 0.5 ? 'rgba(226,232,240,.75)' : 'rgba(241,245,249,.88)';
    ctx.font = '800 8px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(hg.label, lp.x, lp.y); ctx.textAlign = 'left';

    // Rooftop red obstruction light at dusk/night
    if (light.strobeIntensity > 0.05) {
      const ob = project(hg.x2 - 8, hg.y2, hg.h + 4, m);
      ctx.fillStyle = `rgba(255,60,72,${(light.strobeIntensity * 0.9).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(ob.x, ob.y, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Control Tower on North-East perimeter (wx = 852..934, wy = -66..-8) — clear of all playable spots
  const tx1 = 858, tx2 = 928, ty1 = -62, ty2 = -12;
  // Base podium
  drawBox3D(ctx, tx1 - 10, ty1 - 4, tx2 + 10, ty2 + 4, 0, 22, {
    roof: pal.hangarRoof, front: pal.hangarFront, side: pal.hangarSide, stroke,
  }, m);
  // Tower shaft
  drawBox3D(ctx, tx1 + 10, ty1 + 6, tx2 - 10, ty2 - 6, 22, 104, {
    roof: pal.towerWall, front: pal.towerWall, side: pal.towerSide, stroke,
  }, m);
  // Observation catwalk ledge
  drawBox3D(ctx, tx1 + 1, ty1, tx2 - 1, ty2, 104, 112, {
    roof: pal.hangarRoof, front: pal.towerSide, side: pal.hangarSide, stroke,
  }, m);
  // Angled glass cab (wider at top)
  const cabB1 = project(tx1 + 4, ty2, 112, m), cabB2 = project(tx2 - 4, ty2, 112, m);
  const cabT1 = project(tx1 - 3, ty2 + 2, 140, m), cabT2 = project(tx2 + 3, ty2 + 2, 140, m);
  const cabL1 = project(tx1 + 4, ty1 + 2, 112, m), cabLT1 = project(tx1 - 3, ty1 - 1, 140, m);
  // Left glass face
  poly(ctx, [cabL1, cabB1, cabT1, cabLT1]);
  ctx.fillStyle = light.nightMix > 0.45 ? 'rgba(34,92,118,.88)' : pal.towerGlass; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke();
  // Front glass face
  poly(ctx, [cabB1, cabB2, cabT2, cabT1]);
  ctx.fillStyle = light.nightMix > 0.45 ? 'rgba(255,210,120,.38)' : pal.towerGlass; ctx.fill();
  if (light.nightMix > 0.45) {
    // Warm ATC console glow inside cab at night
    const cg = ctx.createLinearGradient(0, cabT1.y, 0, cabB1.y);
    if (cg && cg.addColorStop) {
      cg.addColorStop(0, 'rgba(34,211,238,.28)');
      cg.addColorStop(1, `rgba(251,191,36,${(light.nightMix * 0.65).toFixed(3)})`);
      ctx.fillStyle = cg; ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(203,213,225,.45)'; ctx.lineWidth = 1; ctx.stroke();
  // Cab mullions
  for (const frac of [0.33, 0.67]) {
    ctx.beginPath();
    ctx.moveTo(lerp(cabB1.x, cabB2.x, frac), lerp(cabB1.y, cabB2.y, frac));
    ctx.lineTo(lerp(cabT1.x, cabT2.x, frac), lerp(cabT1.y, cabT2.y, frac));
    ctx.stroke();
  }
  // Cab overhang roof
  drawBox3D(ctx, tx1 - 6, ty1 - 3, tx2 + 6, ty2 + 4, 140, 149, {
    roof: pal.hangarRoof, front: pal.hangarFront, side: pal.hangarSide, stroke,
  }, m);
  // Antenna mast & rotating airport beacon
  const mastB = project((tx1 + tx2) / 2, (ty1 + ty2) / 2, 149, m);
  const mastT = project((tx1 + tx2) / 2, (ty1 + ty2) / 2, 186, m);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(mastB.x, mastB.y); ctx.lineTo(mastT.x, mastT.y); ctx.stroke();
  // Rotating green/white airport beacon at dusk/night
  const bPulse = 0.5 + 0.5 * Math.sin(visT * 3.4);
  const bGreen = Math.sin(visT * 1.7) >= 0;
  if (light.strobeIntensity > 0.05) {
    const ba = light.strobeIntensity * (0.45 + 0.55 * bPulse);
    const bg = ctx.createRadialGradient(mastT.x, mastT.y, 1, mastT.x, mastT.y, 18);
    if (bg && bg.addColorStop) {
      bg.addColorStop(0, bGreen ? `rgba(52,245,160,${ba.toFixed(3)})` : `rgba(248,250,252,${ba.toFixed(3)})`);
      bg.addColorStop(1, 'rgba(52,245,160,0)');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(mastT.x, mastT.y, 18, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = light.strobeIntensity > 0.1 ? (bGreen ? '#34f5a0' : '#ffffff') : '#ff4d5e';
  ctx.beginPath(); ctx.arc(mastT.x, mastT.y, 2.8, 0, Math.PI * 2); ctx.fill();

  // West Apron Hangar framing the left edge (wx = -130..-14, wy = 160..460) — clear of J1/GA1
  drawBox3D(ctx, -125, 165, -18, 455, 0, 48, {
    roof: pal.hangarRoof, front: pal.hangarFront, side: pal.hangarSide, stroke,
  }, m);
}

function drawFloodlights(ctx, light, mode) {
  if (light.floodlightIntensity <= 0.02) return;
  const intensity = light.floodlightIntensity;
  const pools = [
    { px: 165, py: 28, tx: 170, ty: 225, rad: 185 },
    { px: 425, py: 28, tx: 430, ty: 235, rad: 195 },
    { px: 685, py: 28, tx: 650, ty: 225, rad: 185 },
    { px: 220, py: 584, tx: 230, ty: 430, rad: 175 },
    { px: 540, py: 584, tx: 520, ty: 430, rad: 175 },
  ];
  ctx.save();
  for (const fl of pools) {
    const tgt = project(fl.tx, fl.ty, 0, mode);
    const rad = fl.rad * tgt.scale;
    const g = ctx.createRadialGradient(tgt.x, tgt.y, rad * 0.08, tgt.x, tgt.y, rad);
    if (g && g.addColorStop) {
      g.addColorStop(0, `rgba(255,236,186,${(intensity * 0.24).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(255,222,160,${(intensity * 0.11).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,210,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(tgt.x, tgt.y, rad, rad * (mode === VIEW_MODES.TOWER ? 0.62 : 1), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mode === VIEW_MODES.TOWER && fl.py < 100) {
      // Floodlight mast pole + glowing lamp head on north apron
      const baseP = project(fl.px, fl.py, 0, mode);
      const topP = project(fl.px, fl.py, 58, mode);
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(baseP.x, baseP.y); ctx.lineTo(topP.x, topP.y); ctx.stroke();
      const hg = ctx.createRadialGradient(topP.x, topP.y, 1, topP.x, topP.y, 16);
      if (hg && hg.addColorStop) {
        hg.addColorStop(0, `rgba(255,248,220,${(intensity * 0.95).toFixed(3)})`);
        hg.addColorStop(1, 'rgba(255,230,170,0)');
        ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(topP.x, topP.y, 16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#fffbeb'; ctx.fillRect(topP.x - 4, topP.y - 2, 8, 3.5);
    }
  }
  ctx.restore();
}

function drawTaxiwayEdgeLights(ctx, light, mode) {
  const glow = light.taxiLightsIntensity;
  for (const wy of [TAXI_Y - 38, TAXI_Y + 38]) {
    for (let wx = 28; wx <= 972; wx += 72) {
      const p = project(wx, wy, 2, mode);
      if (glow > 0.04) {
        const rad = (mode === VIEW_MODES.TOWER ? 15 : 13) * p.scale;
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, rad);
        if (g && g.addColorStop) {
          g.addColorStop(0, `rgba(186,230,253,${(glow * 0.98).toFixed(3)})`);
          g.addColorStop(0.4, `rgba(59,130,246,${(glow * 0.82).toFixed(3)})`);
          g.addColorStop(1, 'rgba(37,99,235,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.2 * p.scale, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#1e3a5f';
        ctx.beginPath(); ctx.arc(p.x, p.y, 2 * p.scale, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

/* ── Wingtip-clearance cues ───────────────────────────────────────────────────────────────────────────── */

function drawClearanceCue(ctx, state, sel, spot, r, mode, isHovered) {
  const chk = spotCheck(state, sel, spot.id);
  const halfSpan = (sel.span * PX_PER_FT) / 2;
  const buf = CLEARANCE_BUFFER_FT * PX_PER_FT;
  const wy = r.cy;
  const ok = chk.ok;
  const col = ok ? (isHovered ? '#34f5a0' : 'rgba(52,245,160,.85)') : 'rgba(255,77,94,.88)';
  const fillCol = ok
    ? (isHovered ? 'rgba(52,245,160,.16)' : 'rgba(52,245,160,.07)')
    : (isHovered ? 'rgba(255,77,94,.18)' : 'rgba(255,77,94,.08)');

  ctx.save();
  // Projected wingtip envelope fill inside spot
  drawQuadWorld(ctx, r.cx - halfSpan, wy - 16, r.cx + halfSpan, wy + 16, mode);
  ctx.fillStyle = fillCol; ctx.fill();

  // Wingspan bar + wingtip bracket ticks
  const wl = project(r.cx - halfSpan, wy, 1, mode);
  const wr = project(r.cx + halfSpan, wy, 1, mode);
  const tl1 = project(r.cx - halfSpan, wy - 14, 1, mode), tl2 = project(r.cx - halfSpan, wy + 14, 1, mode);
  const tr1 = project(r.cx + halfSpan, wy - 14, 1, mode), tr2 = project(r.cx + halfSpan, wy + 14, 1, mode);

  ctx.strokeStyle = col;
  ctx.lineWidth = isHovered ? 2.4 : 1.7;
  ctx.setLineDash(ok ? [5, 4] : [3, 3]);
  ctx.beginPath();
  ctx.moveTo(wl.x, wl.y); ctx.lineTo(wr.x, wr.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Solid wingtip end-caps
  ctx.beginPath();
  ctx.moveTo(tl1.x, tl1.y); ctx.lineTo(tl2.x, tl2.y);
  ctx.moveTo(tr1.x, tr1.y); ctx.lineTo(tr2.x, tr2.y);
  ctx.stroke();

  // Outer clearance buffer ticks (10 ft safety margin) when hovered or on conflict
  if (isHovered || !ok) {
    const bl1 = project(r.cx - halfSpan - buf * 0.5, wy - 9, 1, mode);
    const bl2 = project(r.cx - halfSpan - buf * 0.5, wy + 9, 1, mode);
    const br1 = project(r.cx + halfSpan + buf * 0.5, wy - 9, 1, mode);
    const br2 = project(r.cx + halfSpan + buf * 0.5, wy + 9, 1, mode);
    ctx.strokeStyle = ok ? 'rgba(52,245,160,.55)' : 'rgba(255,77,94,.75)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(bl1.x, bl1.y); ctx.lineTo(bl2.x, bl2.y);
    ctx.moveTo(br1.x, br1.y); ctx.lineTo(br2.x, br2.y);
    ctx.stroke();
  }

  // Conflict badge (CLEARANCE / TOO WIDE)
  if (!ok && (chk.code === 'CLEARANCE' || chk.code === 'WONT_FIT')) {
    const cp = project(r.cx, wy - 24, 2, mode);
    ctx.font = '800 8px ui-monospace,Menlo,monospace';
    ctx.fillStyle = '#ff6b7a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(chk.code === 'CLEARANCE' ? 'WINGTIP!' : 'TOO WIDE', cp.x, cp.y);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

/* ── Aircraft & Equipment Rendering ───────────────────────────────────────────────────────────────────── */

function tracePlaneShape(ctx, ac, span, len) {
  const T = AIRCRAFT_TYPES[ac.type];
  const jet = T.engine === 'turbine' && ac.type !== 'turboprop';
  const wingY = jet ? -len * 0.02 : -len * 0.18;
  // wing
  ctx.beginPath();
  if (jet) {
    ctx.moveTo(-len * 0.06, wingY - len * 0.08);
    ctx.lineTo(-span / 2, wingY + len * 0.16);
    ctx.lineTo(-span / 2, wingY + len * 0.22);
    ctx.lineTo(0, wingY + len * 0.1);
    ctx.lineTo(span / 2, wingY + len * 0.22);
    ctx.lineTo(span / 2, wingY + len * 0.16);
    ctx.lineTo(len * 0.06, wingY - len * 0.08);
  } else {
    ctx.rect(-span / 2, wingY - len * 0.06, span, len * 0.13);
  }
  ctx.closePath();
}

function drawPlane(ctx, ac, p, mode, light, visT) {
  const T = AIRCRAFT_TYPES[ac.type];
  const is25d = mode === VIEW_MODES.TOWER;
  const elev = is25d ? (ac.type === 'midjet' ? 10 : ac.type === 'lightjet' || ac.type === 'turboprop' ? 8 : 6) : 0;
  const gPos = project(p.x, p.y, 0, mode);
  const bPos = project(p.x, p.y, elev, mode);
  const s = PX_PER_FT * p.scale * bPos.scale;
  const span = T.span * s, len = T.len * s;
  const jet = T.engine === 'turbine' && ac.type !== 'turboprop';
  const wingY = jet ? -len * 0.02 : -len * 0.18;
  const ySquash = is25d ? 0.78 : 1;

  // 1) Grounded cast shadow offset by sun vector
  const shWorld = project(p.x + light.sunVec.x * 0.55 * p.scale, p.y + light.sunVec.y * 0.55 * p.scale, 0, mode);
  ctx.save();
  ctx.translate(shWorld.x, shWorld.y);
  if (is25d) ctx.scale(1, ySquash);
  ctx.rotate(p.rot);
  ctx.fillStyle = `rgba(4,7,14,${light.shadowAlpha.toFixed(3)})`;
  const shSpan = span * (0.94 + (light.shadowScale - 1) * 0.18);
  const shLen = len * (0.94 + (light.shadowScale - 1) * 0.22);
  tracePlaneShape(ctx, ac, shSpan, shLen); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, Math.max(3, shLen * 0.08), shLen / 2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-shSpan * 0.18, shLen * 0.38, shSpan * 0.36, shLen * 0.08);
  ctx.restore();

  // Taxi / landing light cone at dusk/night when moving
  if (light.strobeIntensity > 0.1 && (ac.phase === 'taxiIn' || ac.phase === 'taxiOut' || ac.phase === 'queued')) {
    ctx.save();
    ctx.translate(gPos.x, gPos.y);
    if (is25d) ctx.scale(1, ySquash);
    ctx.rotate(p.rot);
    const beamLen = len * 1.4;
    const bg = ctx.createLinearGradient(0, -len * 0.45, 0, -len * 0.45 - beamLen);
    if (bg && bg.addColorStop) {
      bg.addColorStop(0, `rgba(255,248,214,${(light.strobeIntensity * 0.36).toFixed(3)})`);
      bg.addColorStop(1, 'rgba(255,248,214,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-4, -len * 0.45); ctx.lineTo(-span * 0.32, -len * 0.45 - beamLen);
      ctx.lineTo(span * 0.32, -len * 0.45 - beamLen); ctx.lineTo(4, -len * 0.45);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // 2) Aircraft body (slightly elevated in 2.5D)
  ctx.save();
  ctx.translate(bPos.x, bPos.y);
  if (is25d) ctx.scale(1, ySquash);
  ctx.rotate(p.rot);

  // Subtle 2.5D underside thickness lip
  if (is25d) {
    ctx.save();
    ctx.translate(0, 3);
    ctx.fillStyle = TYPE_SHADE[ac.type];
    tracePlaneShape(ctx, ac, span, len); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, Math.max(3, len * 0.08), len / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = TYPE_COLORS[ac.type];
  ctx.strokeStyle = light.nightMix > 0.5 ? '#1e293b' : '#0b0f16';
  ctx.lineWidth = 1.4;
  // wing
  tracePlaneShape(ctx, ac, span, len); ctx.fill(); ctx.stroke();
  // fuselage
  ctx.beginPath(); ctx.ellipse(0, 0, Math.max(3, len * 0.078), len / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // cockpit windshield
  ctx.fillStyle = '#0f172a';
  ctx.beginPath(); ctx.ellipse(0, -len * 0.28, Math.max(2, len * 0.048), len * 0.075, 0, 0, Math.PI * 2); ctx.fill();
  // tailplane + vertical fin cue
  ctx.fillStyle = TYPE_COLORS[ac.type];
  ctx.beginPath(); ctx.rect(-span * 0.18, len * 0.38, span * 0.36, len * 0.08); ctx.fill(); ctx.stroke();
  if (is25d) {
    ctx.fillStyle = TYPE_SHADE[ac.type];
    ctx.fillRect(-1.8, len * 0.30, 3.6, len * 0.18);
  }
  // engines / props
  ctx.fillStyle = '#334155';
  if (ac.type === 'single') { ctx.fillRect(-len * 0.2, -len / 2 - 2, len * 0.4, 2.5); }
  else if (ac.type === 'twin' || ac.type === 'turboprop') {
    for (const sx of [-1, 1]) {
      ctx.fillRect(sx * span * 0.22 - 3, wingY - len * 0.16, 6, len * 0.2);
      ctx.fillRect(sx * span * 0.22 - len * 0.14, wingY - len * 0.17, len * 0.28, 2);
    }
  } else {
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * len * 0.11, len * 0.22, len * 0.045, len * 0.1, 0, 0, Math.PI * 2); ctx.fill(); }
  }

  // 3) Dusk / Night wingtip nav lights, strobes & anti-collision beacon
  if (light.strobeIntensity > 0.05) {
    const st = light.strobeIntensity;
    const tipY = jet ? wingY + len * 0.19 : wingY;
    // Port (red) and Starboard (green) nav lights
    for (const [sx, col, halo] of [[-1, '#ff4d5e', 'rgba(255,77,94,'], [1, '#34f5a0', 'rgba(52,245,160,']]) {
      const tx = sx * (span / 2);
      const ng = ctx.createRadialGradient(tx, tipY, 0.5, tx, tipY, 9);
      if (ng && ng.addColorStop) {
        ng.addColorStop(0, halo + (st * 0.85).toFixed(3) + ')');
        ng.addColorStop(1, halo + '0)');
        ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(tx, tipY, 9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(tx, tipY, 2.1, 0, Math.PI * 2); ctx.fill();
    }
    // White double-flash wingtip strobes (phase-offset per aircraft id)
    const cyc = (visT * 1.15 + ac.id * 0.37) % 1;
    const strobeOn = cyc < 0.09 || (cyc > 0.15 && cyc < 0.24);
    if (strobeOn) {
      for (const sx of [-1, 1]) {
        const tx = sx * (span / 2);
        const sg = ctx.createRadialGradient(tx, tipY, 1, tx, tipY, 16);
        if (sg && sg.addColorStop) {
          sg.addColorStop(0, `rgba(255,255,255,${(st * 0.98).toFixed(3)})`);
          sg.addColorStop(0.4, `rgba(200,235,255,${(st * 0.55).toFixed(3)})`);
          sg.addColorStop(1, 'rgba(200,235,255,0)');
          ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(tx, tipY, 16, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(tx, tipY, 2.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Red pulsing anti-collision beacon on fuselage spine
    const bcyc = (visT * 0.95 + ac.id * 0.51) % 1;
    const beaconOn = bcyc < 0.28;
    if (beaconOn) {
      const bg = ctx.createRadialGradient(0, len * 0.14, 1, 0, len * 0.14, 13);
      if (bg && bg.addColorStop) {
        bg.addColorStop(0, `rgba(255,55,70,${(st * 0.95).toFixed(3)})`);
        bg.addColorStop(1, 'rgba(255,55,70,0)');
        ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, len * 0.14, 13, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ff384c'; ctx.beginPath(); ctx.arc(0, len * 0.14, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawSpinningLightbar(ctx, x, y, intensity, visT, seed) {
  if (intensity <= 0.05) return;
  const ang = visT * 5.2 + seed;
  ctx.save();
  ctx.translate(x, y);
  // Dual rotating amber beams
  for (const offset of [0, Math.PI]) {
    ctx.save();
    ctx.rotate(ang + offset);
    const g = ctx.createLinearGradient(0, 0, 26, 0);
    if (g && g.addColorStop) {
      g.addColorStop(0, `rgba(251,191,36,${(intensity * 0.72).toFixed(3)})`);
      g.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, -8); ctx.lineTo(26, 8); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // Glowing amber halo + core
  const hg = ctx.createRadialGradient(0, 0, 1, 0, 0, 12);
  if (hg && hg.addColorStop) {
    hg.addColorStop(0, `rgba(254,240,138,${(intensity * 0.98).toFixed(3)})`);
    hg.addColorStop(0.5, `rgba(245,158,11,${(intensity * 0.65).toFixed(3)})`);
    hg.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawTruck(ctx, wx, wy, kind, mode, light, visT) {
  const is25d = mode === VIEW_MODES.TOWER;
  const p = project(wx, wy, 0, mode);
  const sc = p.scale;

  // Ground shadow
  const sh = project(wx + light.sunVec.x * 0.35, wy + light.sunVec.y * 0.35, 0, mode);
  ctx.save();
  ctx.translate(sh.x, sh.y);
  ctx.fillStyle = `rgba(4,7,14,${(light.shadowAlpha * 0.85).toFixed(3)})`;
  if (kind === 'gpu') ctx.fillRect(-12 * sc, -9 * sc, 24 * sc, 18 * sc);
  else if (kind === 'tug') ctx.fillRect(-11 * sc, -14 * sc, 22 * sc, 28 * sc);
  else ctx.fillRect(-14 * sc, -26 * sc, 28 * sc, 52 * sc);
  ctx.restore();

  if (is25d) {
    if (kind === 'gpu') {
      drawBox3D(ctx, wx - 12, wy - 9, wx + 12, wy + 9, 0, 10, {
        roof: '#facc15', front: '#ca8a04', side: '#a16207', stroke: '#0b0f16',
      }, mode);
      const tp = project(wx, wy, 10, mode);
      ctx.fillStyle = '#0b0f16'; ctx.font = '900 7px ui-monospace,Menlo,monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GPU', tp.x, tp.y); ctx.textAlign = 'left';
    } else if (kind === 'tug') {
      drawBox3D(ctx, wx - 11, wy - 14, wx + 11, wy + 14, 0, 11, {
        roof: '#f97316', front: '#c2410c', side: '#9a3412', stroke: '#0b0f16',
      }, mode);
      const tp = project(wx, wy + 2, 11, mode);
      ctx.fillStyle = '#0b0f16'; ctx.font = '900 7px ui-monospace,Menlo,monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TUG', tp.x, tp.y); ctx.textAlign = 'left';
      const lb = project(wx, wy - 4, 14, mode);
      drawSpinningLightbar(ctx, lb.x, lb.y, light.lightbarIntensity, visT, 2.1);
    } else {
      const avgas = kind === GRADES.AVGAS;
      drawBox3D(ctx, wx - 14, wy - 25, wx + 14, wy + 25, 0, 15, {
        roof: avgas ? '#2563eb' : '#1e293b',
        front: avgas ? '#1d4ed8' : '#0f172a',
        side: avgas ? '#1e3a8a' : '#05070c',
        stroke: avgas ? '#93c5fd' : '#e2e8f0',
      }, mode);
      // Cab roof strip
      const c1 = project(wx - 12, wy - 23, 15.5, mode), c2 = project(wx + 12, wy - 23, 15.5, mode);
      const c3 = project(wx + 12, wy - 14, 15.5, mode), c4 = project(wx - 12, wy - 14, 15.5, mode);
      poly(ctx, [c1, c2, c3, c4]); ctx.fillStyle = '#cbd5e1'; ctx.fill();
      const tp = project(wx, wy + 4, 16, mode);
      ctx.fillStyle = '#ffffff'; ctx.font = '900 8px ui-monospace,Menlo,monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(avgas ? '100LL' : 'JET-A', tp.x, tp.y); ctx.textAlign = 'left';
      const lb = project(wx, wy - 18, 18, mode);
      drawSpinningLightbar(ctx, lb.x, lb.y, light.lightbarIntensity, visT, avgas ? 0.4 : 3.7);
    }
    return;
  }

  // 2D Tactical top-down vehicle
  ctx.save(); ctx.translate(p.x, p.y);
  if (kind === 'gpu') {
    ctx.fillStyle = '#facc15'; ctx.fillRect(-12, -9, 24, 18);
    ctx.fillStyle = '#0b0f16'; ctx.font = '900 8px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('GPU', 0, 0);
  } else if (kind === 'tug') {
    ctx.fillStyle = '#f97316'; ctx.fillRect(-11, -14, 22, 28);
    ctx.fillStyle = '#0b0f16'; ctx.fillRect(-7, -8, 14, 8);
    ctx.font = '900 7px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#0b0f16'; ctx.fillText('TUG', 0, 10);
    drawSpinningLightbar(ctx, 0, -4, light.lightbarIntensity, visT, 2.1);
  } else {
    const avgas = kind === GRADES.AVGAS;
    ctx.fillStyle = avgas ? '#1d4ed8' : '#05070c'; ctx.strokeStyle = avgas ? '#93c5fd' : '#e6edf7'; ctx.lineWidth = 1.5;
    ctx.fillRect(-14, -26, 28, 52); ctx.strokeRect(-14, -26, 28, 52);
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(-12, -24, 24, 9);
    ctx.save(); ctx.rotate(-Math.PI / 2); ctx.fillStyle = '#fff'; ctx.font = '900 9px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(avgas ? '100LL' : 'JET-A', -6, 0); ctx.restore();
    drawSpinningLightbar(ctx, 0, -19, light.lightbarIntensity, visT, avgas ? 0.4 : 3.7);
  }
  ctx.restore();
}

function drawTag(ctx, state, ac, p, selected, mode) {
  const remain = ac.slotAt - state.t;
  const sp = project(p.x, p.y, mode === VIEW_MODES.TOWER ? 18 : 0, mode);
  const w = 124, h = 34;
  const x = clamp(sp.x - w / 2, 4, W - w - 4);
  const yOff = mode === VIEW_MODES.TOWER ? (ac.phase === 'queued' ? 46 : 64) : (ac.phase === 'queued' ? 52 : 82);
  const y = clamp(sp.y - yOff, 42, H - h - 4);
  ctx.save();
  roundRect(ctx, x, y, w, h, 6);
  ctx.fillStyle = selected ? 'rgba(40,52,8,.95)' : 'rgba(3,6,15,.88)'; ctx.fill();
  ctx.lineWidth = selected ? 2 : 1;
  ctx.strokeStyle = selected ? '#d7ff3a' : ac.late ? '#ff4d5e' : 'rgba(215,255,58,.38)'; ctx.stroke();
  ctx.font = '800 11px ui-monospace,Menlo,monospace'; ctx.fillStyle = '#e6edf7'; ctx.textBaseline = 'top';
  ctx.fillText(ac.callsign + (ac.quick ? ' QT' : ''), x + 6, y + 4);
  const tm = ac.late ? 'LATE' : `${Math.max(0, Math.ceil(remain))}s`;
  ctx.fillStyle = ac.late || remain < 10 ? '#ff4d5e' : remain < 20 ? '#fbbf24' : '#34f5a0';
  ctx.textAlign = 'right'; ctx.fillText(tm, x + w - 6, y + 4); ctx.textAlign = 'left';
  let ix = x + 6; const iy = y + 19;
  const chip = (label, bg, fg, done) => {
    ctx.font = '700 9px ui-monospace,Menlo,monospace';
    const tw = ctx.measureText(label).width + 8;
    roundRect(ctx, ix, iy, tw, 12, 3);
    ctx.fillStyle = done ? '#34f5a0' : bg; ctx.fill();
    ctx.fillStyle = done ? '#06281c' : fg; ctx.fillText(label, ix + 4, iy + 2);
    ix += tw + 3;
  };
  chip(ac.fuel === GRADES.AVGAS ? '100LL' : 'JET-A', ac.fuel === GRADES.AVGAS ? '#1d4ed8' : '#05070c', '#fff', ac.fueled);
  if (ac.needsGpu) chip('GPU', '#3b2a05', '#fbbf24', ac.gpuDone && ac.gpu !== 'on');
  if (ac.needsTow) chip('TOW', '#2a0b3b', '#f472d0', ac.towed);
  if (ac.chocked) chip('▲', '#4a1d06', '#fb923c', false);
  ctx.restore();
}

/* ── Retro BX3D Ordered-Dither + Subtle CRT Post-Process ──────────────────────────────────────────────── */

/**
 * Apply BX3D-inspired Bayer 4×4 ordered-dither quantization using an optional caller-supplied offscreen canvas,
 * followed by crisp subtle CRT scanlines and phosphor vignette. Pure (no DOM creation).
 */
export function applyRetroDither(ctx, retroCanvas) {
  if (retroCanvas && typeof retroCanvas.getContext === 'function') {
    const rw = 500, rh = 320;
    if (retroCanvas.width !== rw) retroCanvas.width = rw;
    if (retroCanvas.height !== rh) retroCanvas.height = rh;
    const rctx = retroCanvas.getContext('2d', { willReadFrequently: true });
    if (rctx && typeof rctx.drawImage === 'function' && typeof rctx.getImageData === 'function' && ctx.canvas) {
      rctx.imageSmoothingEnabled = false;
      rctx.drawImage(ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height, 0, 0, rw, rh);
      const img = rctx.getImageData(0, 0, rw, rh);
      if (img && img.data) {
        const d = img.data;
        const step = 42; // 7 quantization levels per channel: punchy retro 3D look, high legibility
        for (let y = 0; y < rh; y++) {
          const row = (y & 3) << 2;
          let off = y * rw * 4;
          for (let x = 0; x < rw; x++) {
            const b = BAYER_4X4[row | (x & 3)] * step;
            let r = d[off] + b;
            let g = d[off + 1] + b;
            let bl = d[off + 2] + b;
            d[off] = clamp(Math.round(r / step) * step, 0, 255);
            d[off + 1] = clamp(Math.round(g / step) * step, 0, 255);
            d[off + 2] = clamp(Math.round(bl / step) * step, 0, 255);
            off += 4;
          }
        }
        rctx.putImageData(img, 0, 0);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(retroCanvas, 0, 0, rw, rh, 0, 0, W, H);
        ctx.restore();
      }
    }
  }
  // Subtle CRT scanlines + phosphor vignette (runs even without offscreen canvas)
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  // Slight green/amber phosphor warmth tint
  ctx.fillStyle = 'rgba(180,255,190,0.03)';
  ctx.fillRect(0, 0, W, H);
  // CRT corner vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.68);
  if (vg && vg.addColorStop) {
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,6,14,0.44)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/* ── Main Frame Renderer ──────────────────────────────────────────────────────────────────────────────── */

/**
 * Draw a full frame.
 * view = { selectedId, eq, flash: { spot, until, bad }, mode: '2.5d'|'2d', retro: bool, hoverSpot, visT, retroCanvas }
 */
export function draw(ctx, state, view = {}) {
  const mode = view.mode === VIEW_MODES.TACTICAL ? VIEW_MODES.TACTICAL : VIEW_MODES.TOWER;
  const is25d = mode === VIEW_MODES.TOWER;
  const light = lightingAt(state);
  const pal = light.palette;
  const visT = typeof view.visT === 'number' ? view.visT : (state.t || 0);

  ctx.save();

  // 1) Background: sky + airfield verge (2.5D) or asphalt base (2D)
  if (is25d) {
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, W, H);
    drawSkyAndHorizon(ctx, light);
    // Airfield grass & outer apron slab covering full width
    const horY = project(500, -10, 0, mode).y;
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, horY, W, H - horY);
    // Main concrete/asphalt FBO ramp surface (extends slightly past 0..1000 so edges stay clean)
    drawQuadWorld(ctx, -35, 16, 1035, H + 20, mode);
    ctx.fillStyle = pal.asphalt; ctx.fill();
    // Subtle asphalt expansion joints
    ctx.strokeStyle = pal.asphaltHi; ctx.lineWidth = 1;
    for (let wy = 140; wy <= 580; wy += 65) {
      const a = project(-10, wy, 0, mode), b = project(1010, wy, 0, mode);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let wx = 100; wx <= 900; wx += 160) {
      const a = project(wx, 132, 0, mode), b = project(wx, 590, 0, mode);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  } else {
    ctx.fillStyle = pal.asphalt; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = pal.asphaltHi;
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 97) % W, (i * 53) % H, 60, 2);
  }

  // 2) Taxiway A
  drawQuadWorld(ctx, -40, TAXI_Y - 38, 1040, TAXI_Y + 38, mode);
  ctx.fillStyle = pal.taxiway; ctx.fill();
  // Centerline
  const twL = project(-20, TAXI_Y, 0, mode), twR = project(1020, TAXI_Y, 0, mode);
  ctx.strokeStyle = pal.markings; ctx.lineWidth = 2; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(twL.x, twL.y); ctx.lineTo(twR.x, twR.y); ctx.stroke();
  // Edge lines
  ctx.strokeStyle = 'rgba(250,204,21,.75)'; ctx.lineWidth = 1.6; ctx.setLineDash([10, 8]);
  for (const ey of [TAXI_Y - 38, TAXI_Y + 38]) {
    const a = project(-20, ey, 0, mode), b = project(1020, ey, 0, mode);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.setLineDash([]);
  // Taxiway labels
  const lblL = project(12, TAXI_Y - 24, 0, mode), lblR = project(988, TAXI_Y - 24, 0, mode);
  ctx.font = '800 9.5px ui-monospace,Menlo,monospace'; ctx.fillStyle = pal.markings; ctx.textBaseline = 'middle';
  ctx.fillText('◀ TWY A · ENTRY', lblL.x, lblL.y);
  ctx.textAlign = 'right'; ctx.fillText('TO RUNWAY ▶', lblR.x, lblR.y); ctx.textAlign = 'left';

  // Blue taxiway edge lights
  drawTaxiwayEdgeLights(ctx, light, mode);

  // 3) Hangars + Control Tower (in 2.5D, drawn behind the apron & spots)
  if (is25d) drawHangarsAndTower(ctx, light, visT);

  // 4) Ramp floodlight ground pools
  drawFloodlights(ctx, light, mode);

  // 5) Parking spots + wingtip-clearance cues
  const sel = view.selectedId != null ? state.aircraft.find((a) => a.id === view.selectedId && !a.gone) : null;
  for (const s of SPOTS) {
    const r = spotRect(s.id);
    const isHovered = view.hoverSpot === s.id;
    let col = light.nightMix > 0.5 ? 'rgba(250,204,21,.62)' : 'rgba(250,204,21,.78)';
    if (sel && sel.phase === 'queued') col = spotCheck(state, sel, s.id).ok ? 'rgba(52,245,160,.95)' : 'rgba(255,77,94,.62)';
    if (view.flash && view.flash.spot === s.id && view.flash.until > state.t) col = view.flash.bad ? '#ff4d5e' : '#34f5a0';

    drawQuadWorld(ctx, r.x, r.y, r.x + r.w, r.y + r.h, mode);
    if (isHovered && sel && sel.phase === 'queued') {
      ctx.fillStyle = spotCheck(state, sel, s.id).ok ? 'rgba(52,245,160,.10)' : 'rgba(255,77,94,.10)';
      ctx.fill();
    }
    ctx.strokeStyle = col; ctx.lineWidth = isHovered ? 2.6 : 2;
    ctx.setLineDash(s.kind === 'jet' ? [] : [6, 4]); ctx.stroke(); ctx.setLineDash([]);

    // Lead-in line + T-bar stop
    const l1 = project(r.cx, r.y, 0, mode), l2 = project(r.cx, r.y + r.h - 18, 0, mode);
    const t1 = project(r.cx - 14, r.y + r.h - 18, 0, mode), t2 = project(r.cx + 14, r.y + r.h - 18, 0, mode);
    ctx.strokeStyle = 'rgba(250,204,21,.45)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(l1.x, l1.y); ctx.lineTo(l2.x, l2.y); ctx.moveTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.stroke();

    // Spot ID + max wingspan label
    const idP = project(r.x + 7, r.y + r.h - 10, 0, mode);
    const spP = project(r.x + r.w - 6, r.y + r.h - 10, 0, mode);
    ctx.fillStyle = col; ctx.font = '900 11.5px ui-monospace,Menlo,monospace'; ctx.textBaseline = 'middle';
    ctx.fillText(s.id, idP.x, idP.y);
    ctx.fillStyle = light.nightMix > 0.5 ? 'rgba(148,163,184,.85)' : 'rgba(165,178,200,.9)';
    ctx.font = '700 8px ui-monospace,Menlo,monospace'; ctx.textAlign = 'right';
    ctx.fillText(`≤${s.maxSpan} FT`, spP.x, spP.y); ctx.textAlign = 'left';

    // Wingtip-clearance cue when a queued aircraft is selected
    if (sel && sel.phase === 'queued') {
      drawClearanceCue(ctx, state, sel, s, r, mode, isHovered);
    }
  }

  // Row labels
  const jrP = project(30, 149, 0, mode), grP = project(30, 355, 0, mode);
  ctx.fillStyle = light.nightMix > 0.5 ? 'rgba(148,163,184,.85)' : 'rgba(190,204,224,.9)';
  ctx.font = '800 9.5px ui-monospace,Menlo,monospace'; ctx.textBaseline = 'middle';
  ctx.fillText('JET ROW · 72 FT CENTRES', jrP.x, jrP.y);
  ctx.fillText('GA ROW · 50 FT CENTRES', grP.x, grP.y);

  // 6) Fuel Farm + GSE Parking + FBO Apron Edge
  drawQuadWorld(ctx, 840, 130, 990, 250, mode);
  ctx.fillStyle = light.nightMix > 0.5 ? '#0b0f18' : '#111827'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,77,94,.65)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
  const ffP = project(846, 142, 0, mode);
  ctx.fillStyle = '#ff4d5e'; ctx.font = '800 9px ui-monospace,Menlo,monospace';
  ctx.fillText('FUEL FARM · NO SMOKING', ffP.x, ffP.y);

  drawQuadWorld(ctx, 830, 520, 990, 600, mode);
  ctx.strokeStyle = 'rgba(215,255,58,.45)'; ctx.lineWidth = 1.5; ctx.stroke();
  const gseP = project(836, 530, 0, mode);
  ctx.fillStyle = 'rgba(215,255,58,.78)'; ctx.font = '800 9px ui-monospace,Menlo,monospace';
  ctx.fillText('GSE PARKING', gseP.x, gseP.y);

  // FBO building strip along foreground
  drawQuadWorld(ctx, 0, 590, 820, 640, mode);
  ctx.fillStyle = light.nightMix > 0.5 ? '#0b1220' : '#0f1a2e'; ctx.fill();
  const fboP = project(16, 614, 0, mode);
  ctx.fillStyle = '#d7ff3a'; ctx.font = '900 11.5px ui-monospace,Menlo,monospace';
  ctx.fillText('FBO · LINE OFFICE · CUSTOMER LOUNGE', fboP.x, fboP.y);

  // 7) Depth-sorted aircraft + equipment (back-to-front by world y so 2.5D overlap looks natural)
  const list = activeAircraft(state);
  const eq = view.eq || equipmentTargets(state);

  // Fuel hoses & GPU cable on ground plane before vehicles/aircraft
  for (const k of ['100LL', 'JET-A']) {
    const e = state.equipment[k];
    if (e.busyWith != null) {
      const ac = list.find((a) => a.id === e.busyWith);
      if (ac) {
        const p = aircraftPose(state, ac);
        const a1 = project(eq[k].x, eq[k].y, 2, mode);
        const a2 = project(p.x + 10, p.y + 30, 1, mode);
        const a3 = project(p.x + 6, p.y, 3, mode);
        ctx.strokeStyle = k === '100LL' ? '#60a5fa' : '#e6edf7'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.quadraticCurveTo(a2.x, a2.y, a3.x, a3.y); ctx.stroke();
      }
    }
  }
  if (state.equipment.gpu.with != null) {
    const ac = list.find((a) => a.id === state.equipment.gpu.with);
    if (ac) {
      const p = aircraftPose(state, ac);
      const g1 = project(eq.gpu.x, eq.gpu.y, 2, mode);
      const g2 = project(p.x - 6, p.y + 10, 3, mode);
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();
    }
  }

  const drawables = [];
  for (const ac of list) {
    const p = aircraftPose(state, ac);
    drawables.push({ sortY: p.y, kind: 'ac', ac, p });
  }
  for (const k of ['100LL', 'JET-A', 'gpu', 'tug']) {
    drawables.push({ sortY: eq[k].y, kind: 'eq', eqKind: k, x: eq[k].x, y: eq[k].y });
  }
  drawables.sort((a, b) => a.sortY - b.sortY);

  for (const item of drawables) {
    if (item.kind === 'ac') {
      drawPlane(ctx, item.ac, item.p, mode, light, visT);
      if (item.ac.chocked && item.ac.phase === 'parked') {
        ctx.fillStyle = '#fb923c';
        for (const dx of [-30, 30]) {
          const cp = project(item.p.x + dx, item.p.y - 44, 0, mode);
          const sz = 5 * cp.scale;
          ctx.beginPath(); ctx.moveTo(cp.x, cp.y - sz * 1.4); ctx.lineTo(cp.x - sz, cp.y); ctx.lineTo(cp.x + sz, cp.y); ctx.closePath(); ctx.fill();
        }
      }
    } else {
      drawTruck(ctx, item.x, item.y, item.eqKind, mode, light, visT);
    }
  }

  // 8) Optional Retro BX3D Ordered-Dither + CRT scanline pass (applied to the 3D scene before crisp callsign tags)
  if (view.retro) {
    applyRetroDither(ctx, view.retroCanvas);
  }

  // 9) Aircraft callsign tags on top (always crisp & legible)
  for (const ac of list) {
    if (ac.phase === 'taxiOut') continue;
    drawTag(ctx, state, ac, aircraftPose(state, ac), view.selectedId === ac.id, mode);
  }

  if (!list.length && !state.done) {
    const mp = project(W / 2, 520, 0, mode);
    ctx.fillStyle = light.nightMix > 0.5 ? 'rgba(180,196,220,.85)' : 'rgba(205,218,238,.9)';
    ctx.font = '700 13px ui-monospace,Menlo,monospace'; ctx.textAlign = 'center';
    ctx.fillText(state.t > 0 ? 'Ramp clear — traffic inbound…' : 'Press Start shift', mp.x, mp.y);
    ctx.textAlign = 'left';
  }

  ctx.restore();
}
