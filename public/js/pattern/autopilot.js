/**
 * Pattern Work — "demo lap" autopilot. Flies a textbook pattern with the same inputs a player has
 * (roll/pitch rates, throttle, flaps), so it proves the flight model can score well and powers the
 * "Watch a demo lap" button and the tests. Wind correction: heading = track + asin(−crosswind / TAS).
 */
import { clamp, wrap180, wrap360, DEG, FPM_PER_KT, NM_FT, sideSign, windAt, windVector, trimPitch, trimThrottle } from './sim.js';

export function createAutopilot() { return { phase: null }; }

function headingForTrack(st, trackDeg) {
  const w = windAt(st.cfg.wind, st.t), wv = windVector(w.dir, w.kt);
  const rn = { x: Math.cos(trackDeg * DEG), y: -Math.sin(trackDeg * DEG) }; // right normal of the track
  const wc = wv.x * rn.x + wv.y * rn.y;
  return wrap360(trackDeg + Math.asin(clamp(-wc / Math.max(40, st.ias), -0.6, 0.6)) / DEG);
}

/** Desired ground track (absolute) to follow a line at runway-relative angle `a` through runway point (u0, v0). */
function lineTrack(st, a, u0, v0, gain = 0.02, maxCut = 30) {
  const pu = st.u - u0, pv = st.v - v0;
  const e = -Math.sin(a * DEG) * pu + Math.cos(a * DEG) * pv; // + = right of the desired track
  return wrap360(st.cfg.runwayHeading + a - clamp(e * gain, -maxCut, maxCut));
}

export function autopilotInput(st, ap) {
  const c = st.cfg, s = sideSign(c.side), L = c.runwayLengthFt, D = 0.6 * NM_FT, TPA = c.tpaAgl;
  if (!ap.phase) ap.phase = st.onGround ? 'takeoff' : 'upwind';
  let track = c.runwayHeading, vt = c.vy, flaps = 0, mode = 'speedOnPitch', throttle = 1, vsDes = 0, maxBank = 25;

  if (ap.phase === 'takeoff') {
    const pitchCmd = st.ias > c.vr + 1 ? 8 : 0;
    if (st.airborne && st.alt > 50) ap.phase = 'upwind';
    return { roll: 0, pitch: clamp((pitchCmd - st.pitch) / 2, -1, 1), throttle: 1, flaps: 0, autoLevel: false };
  }
  if (ap.phase === 'upwind') {
    track = lineTrack(st, 0, 0, 0);
    if (st.alt >= TPA - 250 && st.u > L + 1500) ap.phase = 'crosswind';
  }
  if (ap.phase === 'crosswind') {
    track = wrap360(c.runwayHeading + s * 90);
    if (Math.abs(st.v) >= D - 800) ap.phase = 'downwind';
  }
  if (ap.phase === 'downwind') {
    track = lineTrack(st, 180, 0, s * D, 0.015, 25);
    if (st.u <= 0) { ap.phase = 'abeam'; }
  }
  if (ap.phase === 'abeam') {
    track = lineTrack(st, 180, 0, s * D, 0.015, 25);
    if (st.u <= -D * 0.95) ap.phase = 'base';
  }
  if (ap.phase === 'base') {
    track = wrap360(c.runwayHeading - s * 90);
    if (Math.abs(st.v) <= 1900) ap.phase = 'final';
  }
  if (ap.phase === 'final') { track = lineTrack(st, 0, 0, 0, 0.06, 30); maxBank = 22; }

  // vertical / speed plan per phase
  const climbing = st.alt < TPA - 40 && ['upwind', 'crosswind', 'downwind'].includes(ap.phase);
  if (climbing) { mode = 'speedOnPitch'; vt = c.vy; throttle = 1; }
  else if (ap.phase === 'crosswind' || ap.phase === 'downwind' || ap.phase === 'upwind') {
    mode = 'altHold'; vt = c.vPattern; vsDes = clamp((TPA - st.alt) * 3, -500, 500);
  } else if (ap.phase === 'abeam') { mode = 'speedOnPitch'; vt = 80; throttle = 0.3; flaps = 1; }
  else if (ap.phase === 'base') { mode = 'speedOnPitch'; vt = 72; throttle = 0.28; flaps = 2; }
  else if (ap.phase === 'final') {
    flaps = 3; vt = c.vApp; mode = 'glide';
    const gp = Math.max(0, (c.aimPointFt - st.u)) * Math.tan(3 * DEG);
    vsDes = -st.gs * FPM_PER_KT * Math.tan(3 * DEG) + clamp((gp - st.alt) * 4, -500, 500);
    if (st.alt < 20) { mode = 'flare'; }
  }

  let pitchCmd, thr = throttle;
  if (mode === 'speedOnPitch') pitchCmd = trimPitch(vt, throttle, flaps) + clamp((st.ias - vt) * 0.6, -6, 6);
  else if (mode === 'flare') { thr = 0; pitchCmd = Math.asin(clamp(-220 / (Math.max(st.ias, 40) * FPM_PER_KT), -0.5, 0.5)) / DEG; }
  else {
    pitchCmd = Math.asin(clamp(vsDes / (Math.max(st.ias, 40) * FPM_PER_KT), -0.3, 0.3)) / DEG;
    thr = clamp(trimThrottle(vt, pitchCmd, flaps) + (vt - st.ias) * 0.06, 0, 1);
  }
  const hdgCmd = st.onGround ? c.runwayHeading : headingForTrack(st, track);
  const bankCmd = clamp(wrap180(hdgCmd - st.hdg) * 1.6, -maxBank, maxBank);
  return {
    roll: clamp((bankCmd - st.bank) / 4, -1, 1),
    yaw: mode === 'flare' ? clamp(wrap180(c.runwayHeading - st.hdg) / 15, -1, 1) : 0,
    pitch: clamp((pitchCmd - st.pitch) / 1.5, -1, 1),
    throttle: thr, flaps, autoLevel: false,
  };
}
