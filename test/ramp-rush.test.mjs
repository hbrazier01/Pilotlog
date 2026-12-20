/**
 * Ramp Rush unit tests: spawning, spot compatibility + wingtip clearance, Jet-A vs 100LL misfuel detection,
 * service completion, scoring/combos, shift end conditions, demo autoplay, page markup/CSP, route + Dashboard link.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as M from '../public/js/ramprush/model.js';
import { autoplayAction } from '../public/js/ramprush/autoplay.js';
import { hitTest, spotRect, aircraftPose, equipmentTargets, HOMES, VIEW_MODES, DEFAULT_VIEW_MODE, project, unproject, lightingAt, BAYER_4X4, W, H } from '../public/js/ramprush/render.js';
import { PREFS_KEY, DEFAULT_PREFS, loadPrefs, savePrefs, normalizeViewMode } from '../public/js/ramprush/prefs.js';
import { renderRampRushPage, RAMP_RUSH_CSP, RAMP_RUSH_HEADERS, rampRushScope, jsonIsland } from '../pilotlog-cli/src/lib/ramprush/rampRushPage.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A shift with no automatic spawns, so tests control traffic exactly. */
function quiet(opts = {}) { const s = M.createShift({ seed: 5, ...opts }); s.nextSpawnAt = Infinity; return s; }
/** Park an aircraft of `type` at `spot` and wait out the taxi-in. */
function parked(s, type, spot, extra = {}) { const a = M.spawnAircraft(s, { type, quick: false, badTicket: false, ...extra }); assert.ok(M.marshal(s, a.id, spot).ok); M.step(s, M.TIMES.taxiIn + 0.05); assert.equal(a.phase, 'parked'); return a; }
/** Full correct turn for a parked aircraft. */
function service(s, a) {
  assert.ok(M.chock(s, a.id).ok); M.step(s, M.TIMES.chocks + 0.05);
  assert.ok(M.fuel(s, a.id, a.fuel).ok);
  if (a.needsGpu) { assert.ok(M.gpu(s, a.id).ok); }
  M.step(s, M.AIRCRAFT_TYPES[a.type].fuelSecs + 0.1); assert.ok(a.fueled);
  if (a.needsGpu) { assert.equal(a.gpu, 'on'); assert.ok(M.gpu(s, a.id).ok); M.step(s, M.TIMES.gpuDisconnect + 0.05); }
  return M.release(s, a.id);
}

test('aircraft types: correct fuel grades and requested services', () => {
  const T = M.AIRCRAFT_TYPES;
  assert.equal(T.single.fuel, '100LL'); assert.equal(T.twin.fuel, '100LL');
  for (const k of ['turboprop', 'lightjet', 'midjet']) assert.equal(T[k].fuel, 'JET-A', k);
  assert.deepEqual([T.single.gpu, T.twin.gpu, T.turboprop.gpu, T.lightjet.gpu, T.midjet.gpu], [false, false, false, true, true]);
  assert.deepEqual(M.TYPE_KEYS.filter((k) => T[k].tow), ['midjet']);
  for (const k of M.TYPE_KEYS) { assert.ok(T[k].quickSlot < T[k].slot, `${k} quick-turn is tighter`); assert.equal(T[k].engine === 'piston', T[k].fuel === '100LL'); }
  assert.ok(T.midjet.points > T.lightjet.points && T.lightjet.points > T.single.points);
});

test('spawning: deterministic per seed, wave mix, queue cap, generic callsigns, no spawns at the very end', () => {
  const run = (seed) => { const s = M.createShift({ seed }); M.step(s, 180); return s.aircraft.map((a) => `${a.callsign}:${a.type}:${a.quick}:${a.ticket}`); };
  assert.deepEqual(run(11), run(11)); assert.notDeepEqual(run(11), run(12));
  const s = M.createShift({ seed: 3 }); M.step(s, 180);
  assert.ok(s.done && s.endReason === 'time');
  assert.ok(s.stats.arrived >= 8, `traffic: ${s.stats.arrived}`); assert.ok(s.stats.diverted > 0 && s.stats.missedSlots > 0, 'an unattended ramp misses slots and diverts traffic');
  assert.ok(s.aircraft.every((a) => a.arrivedAt < s.duration - 8 + 0.11), 'no arrivals in the final seconds');
  assert.ok(s.aircraft.every((a) => /^N\d{1,4}[A-Z]{0,2}$/.test(a.callsign) && M.CALLSIGNS.includes(a.callsign)));
  // queue never exceeds the cap (nobody is servicing, so it fills)
  const q = M.createShift({ seed: 9 }); let maxQ = 0; for (let i = 0; i < 600; i++) { M.step(q, 0.25); maxQ = Math.max(maxQ, M.queuedAircraft(q).length); }
  assert.ok(maxQ <= M.QUEUE_LIMIT, `queue ${maxQ}`);
  // waves
  assert.equal(M.waveAt(0, 180).key, 'quiet'); assert.equal(M.waveAt(60, 180).key, 'rush'); assert.equal(M.waveAt(170, 180).key, 'peak'); assert.equal(M.waveAt(180, 180).key, 'peak');
  assert.equal(M.WAVES[0].weights.midjet, 0, 'quiet morning has no midsize jets');
  // forced spawn honours options
  const f = quiet(); const a = M.spawnAircraft(f, { type: 'lightjet', quick: true, badTicket: true });
  assert.equal(a.slotSecs, M.AIRCRAFT_TYPES.lightjet.quickSlot); assert.equal(a.ticket, '100LL'); assert.equal(a.fuel, 'JET-A');
  assert.equal(M.spawnAircraft(f, { type: 'single', quick: false }).quick, false);
  assert.equal(M.createShift({ length: 'short' }).duration, 120);
});

test('spot compatibility: jets never fit GA spots; occupied spots refused; wrong-size marshal is a penalty, not a strike', () => {
  const s = quiet();
  const jet = M.spawnAircraft(s, { type: 'lightjet' }), tp = M.spawnAircraft(s, { type: 'turboprop' }), sgl = M.spawnAircraft(s, { type: 'single' });
  for (const id of ['GA1', 'GA2', 'GA3', 'GA4']) { assert.equal(M.spotCheck(s, jet, id).code, 'WONT_FIT'); assert.equal(M.spotCheck(s, tp, id).code, 'WONT_FIT'); assert.ok(M.spotCheck(s, sgl, id).ok); }
  for (const id of ['J1', 'J2', 'J3', 'J4']) { assert.ok(M.spotCheck(s, jet, id).ok); assert.ok(M.spotCheck(s, sgl, id).ok, 'a piston can use a jet spot'); }
  const before = s.score;
  const r = M.marshal(s, jet.id, 'GA1'); assert.equal(r.ok, false); assert.equal(r.code, 'WONT_FIT');
  assert.equal(s.strikes, 0); assert.equal(s.score, before + M.POINTS.wrongSpot); assert.equal(s.stats.wrongSpot, 1); assert.equal(jet.phase, 'queued');
  assert.ok(M.marshal(s, sgl.id, 'GA1').ok);
  assert.equal(M.marshal(s, tp.id, 'GA2').code, 'WONT_FIT');
  const s2 = M.spawnAircraft(s, { type: 'twin' }); assert.equal(M.marshal(s, s2.id, 'GA1').code, 'OCCUPIED');
  assert.equal(M.marshal(s, s2.id, 'NOPE').code, 'NO_SPOT');
  assert.equal(M.marshal(s, sgl.id, 'GA2').code, 'BUSY');
  M.step(s, 4); assert.equal(M.marshal(s, sgl.id, 'GA2').code, 'NOT_QUEUED');
});

test('wingtip clearance: two midsize jets side by side is a safety strike; non-adjacent or smaller neighbours are fine', () => {
  assert.equal(M.clearanceOk(63, 63, 72), false); assert.equal(M.clearanceOk(63, 54, 72), true); assert.equal(M.clearanceOk(50, 50, 72), true);
  assert.deepEqual(M.neighbours('J2').map((s) => s.id), ['J1', 'J3']); assert.deepEqual(M.neighbours('GA1').map((s) => s.id), ['GA2']);
  const s = quiet();
  parked(s, 'midjet', 'J1');
  const m2 = M.spawnAircraft(s, { type: 'midjet' });
  const r = M.marshal(s, m2.id, 'J2');
  assert.equal(r.code, 'CLEARANCE'); assert.ok(r.strike); assert.match(r.msg, /WINGTIP CLEARANCE/);
  assert.equal(s.strikes, 1); assert.equal(s.stats.clearanceStops, 1); assert.equal(m2.phase, 'queued');
  assert.deepEqual(M.compatibleSpots(s, m2), ['J3', 'J4']);
  assert.ok(M.marshal(s, m2.id, 'J3').ok);
  const lj = M.spawnAircraft(s, { type: 'lightjet' }); assert.ok(M.spotCheck(s, lj, 'J2').ok, 'light jet between two midsize jets clears');
});

test('misfuel detection: Jet-A in a piston and 100LL in a turbine are stopped before fueling, with a strike', () => {
  for (const [type, wrong] of [['single', 'JET-A'], ['twin', 'JET-A'], ['turboprop', '100LL'], ['lightjet', '100LL'], ['midjet', '100LL']]) {
    const s = quiet(); const a = parked(s, type, type === 'single' || type === 'twin' ? 'GA1' : 'J1');
    assert.equal(M.fuel(s, a.id, a.fuel).code, 'NO_CHOCKS', 'chocks before fuel');
    M.chock(s, a.id); M.step(s, 2);
    const score0 = s.score;
    const r = M.fuel(s, a.id, wrong);
    assert.equal(r.ok, false); assert.equal(r.code, 'MISFUEL'); assert.ok(r.strike); assert.match(r.msg, /MISFUEL PREVENTED/);
    assert.equal(s.strikes, 1); assert.equal(s.stats.misfuelStops, 1); assert.equal(s.score, score0 + M.POINTS.misfuel);
    assert.equal(a.fueled, false); assert.equal(a.fueling, false); assert.equal(s.equipment[wrong].busyWith, null, 'wrong truck never connected');
    assert.ok(M.fuel(s, a.id, a.fuel).ok, 'right grade still works'); assert.equal(s.equipment[a.fuel].busyWith, a.id);
  }
  const s = quiet(); const a = parked(s, 'single', 'GA1'); M.chock(s, a.id); M.step(s, 2);
  assert.equal(M.fuel(s, a.id, 'MOGAS').code, 'NO_TRUCK');
});

test('bad fuel ticket: fueling to the placard is a catch bonus; following the ticket is a misfuel strike', () => {
  const s = quiet(); const a = parked(s, 'turboprop', 'J1', { badTicket: true }); assert.equal(a.ticket, '100LL');
  M.chock(s, a.id); M.step(s, 2);
  assert.equal(M.fuel(s, a.id, a.ticket).code, 'MISFUEL');
  const sc = s.score; const r = M.fuel(s, a.id, a.fuel); assert.ok(r.ok && r.caught);
  assert.equal(s.stats.catches, 1); assert.equal(s.score, sc + M.POINTS.catchBonus);
});

test('service completion: truck/GPU/tug contention, readiness gates, GPU drive-off is a major incident', () => {
  const s = quiet();
  const a = parked(s, 'lightjet', 'J1'), b = parked(s, 'turboprop', 'J3');
  M.chock(s, a.id); M.chock(s, b.id); M.step(s, 2);
  assert.equal(M.release(s, a.id).code, 'NOT_READY');
  assert.ok(M.fuel(s, a.id, 'JET-A').ok); assert.equal(M.fuel(s, b.id, 'JET-A').code, 'TRUCK_BUSY');
  assert.equal(M.fuel(s, a.id, 'JET-A').code, 'FUELING');
  assert.ok(M.gpu(s, a.id).ok); assert.equal(s.equipment.gpu.with, a.id);
  assert.equal(M.gpu(s, b.id).code, 'NOT_REQUESTED');
  M.step(s, 10.2); assert.ok(a.fueled); assert.equal(s.equipment['JET-A'].busyWith, null); assert.ok(M.fuel(s, b.id, 'JET-A').ok);
  assert.deepEqual(M.readiness(a), []); assert.equal(M.nextStep(s, a), 'gpuOff');
  const r = M.release(s, a.id);
  assert.equal(r.code, 'MAJOR'); assert.ok(s.done); assert.equal(s.endReason, 'major'); assert.equal(s.majorIncident, 'GPU_DRIVE_OFF');
  assert.equal(M.rankFor(99999, { majorIncident: true }).label, 'Line Tech', 'major incident caps rank');
  assert.equal(M.chock(s, b.id).code, 'SHIFT_OVER');

  const t = quiet(); const m = parked(t, 'midjet', 'J1'), m2 = parked(t, 'midjet', 'J4');
  for (const x of [m, m2]) { M.chock(t, x.id); } M.step(t, 2);
  M.fuel(t, m.id, 'JET-A'); M.gpu(t, m.id); assert.equal(M.gpu(t, m2.id).code, 'GPU_BUSY');
  M.step(t, 12.2); M.gpu(t, m.id); M.step(t, 1.1); assert.equal(t.equipment.gpu.with, null);
  assert.ok(M.release(t, m.id).ok); assert.equal(m.phase, 'tow'); assert.equal(t.equipment.tug.busyWith, m.id);
  M.fuel(t, m2.id, 'JET-A'); M.gpu(t, m2.id); M.step(t, 12.2); M.gpu(t, m2.id); M.step(t, 1.1);
  if (m.phase === 'tow') assert.equal(M.release(t, m2.id).code, 'TUG_BUSY');
  M.step(t, 5); assert.ok(m.towed); assert.equal(t.equipment.tug.busyWith, null);
  assert.ok(M.release(t, m2.id).ok);
  M.step(t, 10); assert.ok(m.gone && m2.gone); assert.equal(M.occupant(t, 'J1'), null);
});

test('scoring & combos: on-time base + time bonus × combo, quick-turn multiplier, late turns, missed slots reset combo', () => {
  const s = quiet();
  const a = parked(s, 'single', 'GA1'); const r1 = service(s, a); assert.ok(r1.ok);
  const remain1 = a.slotAt - s.t; void remain1;
  assert.equal(a.outcome, 'onTime'); assert.equal(s.combo, 1); assert.equal(s.stats.onTime, 1); assert.equal(s.stats.cleanTurns, 1);
  const t0 = s.t; const b = parked(s, 'single', 'GA2'); const scoreBefore = s.score;
  const sv = service(s, b); assert.ok(sv.ok);
  const expected = Math.round((100 + (b.slotAt - s.t) * 2) * M.comboMultiplier(1)); void t0;
  assert.equal(s.score - scoreBefore, expected); assert.equal(s.combo, 2); assert.equal(s.bestCombo, 2);
  assert.equal(M.comboMultiplier(0), 1); assert.equal(M.comboMultiplier(3), 1.3); assert.equal(M.comboMultiplier(50), 2);
  // quick turn pays 1.5×
  const q = quiet(); const qa = parked(q, 'lightjet', 'J1', { quick: true }); const s0 = q.score; service(q, qa);
  assert.equal(q.score - s0, Math.round(240 * 1.5 + (qa.slotAt - q.t) * 2));
  // a strike resets the combo
  const c = M.spawnAircraft(s, { type: 'twin', badTicket: false }); M.marshal(s, c.id, 'GA3'); M.step(s, 3.1); M.chock(s, c.id); M.step(s, 2);
  M.fuel(s, c.id, 'JET-A'); assert.equal(s.combo, 0); assert.equal(c.clean, false);
  // missed slot: penalty, combo reset, late release pays a quarter
  const l = quiet(); const la = parked(l, 'single', 'GA1'); M.chock(l, la.id); M.step(l, 2); M.fuel(l, la.id, '100LL');
  l.combo = 4; const before = l.score; M.step(l, la.slotAt - l.t + 0.2);
  assert.ok(la.late); assert.equal(l.stats.missedSlots, 1); assert.equal(l.combo, 0); assert.equal(l.score, before + M.POINTS.missedSlot);
  const b2 = l.score; assert.ok(M.release(l, la.id).ok); assert.equal(la.outcome, 'late'); assert.equal(l.score - b2, 25); assert.equal(l.stats.late, 1);
  // a queued aircraft left too long diverts
  const d = quiet(); const da = M.spawnAircraft(d, { type: 'single' }); M.step(d, da.slotSecs + 16); assert.ok(da.gone); assert.equal(da.outcome, 'diverted'); assert.equal(d.stats.diverted, 1);
});

test('shift end conditions: time limit, three strikes, major incident; ranks; summary', () => {
  const s = quiet({ length: 'short' }); M.step(s, 119); assert.equal(s.done, false); M.step(s, 2); assert.ok(s.done); assert.equal(s.endReason, 'time'); assert.equal(s.t, 120);
  M.step(s, 5); assert.equal(s.t, 120, 'no time after the end');
  const k = quiet(); const a = parked(k, 'single', 'GA1'); M.chock(k, a.id); M.step(k, 2);
  M.fuel(k, a.id, 'JET-A'); M.fuel(k, a.id, 'JET-A'); assert.equal(k.done, false); M.fuel(k, a.id, 'JET-A');
  assert.ok(k.done); assert.equal(k.endReason, 'strikes'); assert.equal(M.summary(k).safetyClean, false); assert.equal(M.summary(k).misfuelStops, 3);
  assert.deepEqual(M.RANKS.map((r) => r.label), ['Ramp Rookie', 'Line Tech', 'Lead Line', 'Ramp Boss']);
  assert.equal(M.rankFor(0).label, 'Ramp Rookie'); assert.equal(M.rankFor(2000).label, 'Line Tech'); assert.equal(M.rankFor(4500).label, 'Lead Line'); assert.equal(M.rankFor(8000).label, 'Ramp Boss');
  assert.equal(M.rankFor(9000, { strikes: 3 }).label, 'Line Tech');
  const sum = M.summary(M.createShift()); for (const key of ['score', 'rank', 'onTime', 'missedSlots', 'misfuelStops', 'clearanceStops', 'catches', 'bestCombo', 'safetyClean']) assert.ok(key in sum, key);
});

test('demo autoplay: clean, deterministic shift with zero strikes and real throughput', () => {
  const play = (seed) => { const s = M.createShift({ seed }); while (!s.done) { M.step(s, 0.25); autoplayAction(s); } return M.summary(s); };
  const a = play(7), b = play(7); assert.deepEqual(a, b);
  for (const seed of [1, 7, 42]) { const r = play(seed); assert.equal(r.strikes, 0); assert.equal(r.misfuelStops, 0); assert.ok(r.onTime >= 10, JSON.stringify(r)); assert.ok(r.score > 4500, String(r.score)); assert.equal(r.endReason, 'time'); }
  assert.equal(autoplayAction(Object.assign(M.createShift(), { done: true })), null);
});

test('render geometry: spots inside canvas, hit-testing, equipment parks home when idle', () => {
  for (const id of M.SPOT_IDS) { const r = spotRect(id); assert.ok(r.x >= 0 && r.x + r.w <= 1000 && r.y >= 0 && r.y + r.h <= 640, id); }
  const s = quiet(); const a = parked(s, 'single', 'GA2');
  const p = aircraftPose(s, a); assert.deepEqual(hitTest(s, p.x, p.y), { kind: 'aircraft', id: a.id });
  const r = spotRect('J3'); assert.deepEqual(hitTest(s, r.x + 5, r.y + 5), { kind: 'spot', id: 'J3' });
  assert.equal(hitTest(s, 995, 5), null);
  const eq = equipmentTargets(s); assert.equal(eq['100LL'].x, HOMES['100LL'].x); assert.equal(eq.tug.busy, false);
  M.chock(s, a.id); M.step(s, 2); M.fuel(s, a.id, '100LL'); assert.equal(equipmentTargets(s)['100LL'].busy, true);
});

test('model/autoplay/render stay pure: no DOM, clock, randomness or network', () => {
  for (const f of ['public/js/ramprush/model.js', 'public/js/ramprush/autoplay.js', 'public/js/ramprush/render.js']) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/Math\.random|Date\.now|performance\.|fetch\(|document\.|window\.|localStorage/.test(src), f);
  }
});

test('page markup: strict-CSP friendly (no inline script/style/handlers), data island escaped, scope opaque', () => {
  const html = renderRampRushPage(esc, { demo: true, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: false } } });
  for (const [, attrs] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) assert.ok(/\bsrc=/.test(attrs) || /type="application\/json"/.test(attrs), `inline executable script: ${attrs}`);
  assert.ok(!/<style\b/i.test(html)); assert.ok(!/\sstyle=/i.test(html)); assert.ok(!/\son[a-z]+=/i.test(html));
  assert.match(html, /<link rel="stylesheet" href="\/js\/ramprush\/ramprush.css">/); assert.match(html, /<script type="module" src="\/js\/ramprush\/game.js">/);
  assert.match(html, /id="rrCanvas"/); assert.match(html, /data-act="fuel100"/); assert.match(html, /data-act="fuelJet"/); assert.match(html, /data-spot="J4"/); assert.match(html, /id="rrViewBtn"/); assert.match(html, /id="rrRetroBtn"/);
  assert.equal(jsonIsland({ a: '</script>&' }), '{"a":"\\u003c/script\\u003e\\u0026"}');
  assert.equal(rampRushScope({ demo: true }), 'sample');
  const sc = rampRushScope({ user: { account: { signedIn: true, studentId: 'st_123' } } }); assert.match(sc, /^s[0-9a-f]{20}$/); assert.ok(!sc.includes('st_123'));
  assert.equal(rampRushScope({}), 'local');
});

async function serve(dataDir) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('GET /play/ramp-rush: strict CSP + security headers, assets served', async () => {
  const s = await serve(fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rr-')));
  try {
    let r = await fetch(s.base + '/play/ramp-rush');
    assert.equal(r.status, 200);
    for (const [k, v] of Object.entries(RAMP_RUSH_HEADERS)) assert.equal(r.headers.get(k), v, k);
    assert.match(RAMP_RUSH_CSP, /script-src 'self'(;|$)/); assert.match(RAMP_RUSH_CSP, /style-src 'self'(;|$)/);
    assert.ok(!/unsafe-inline|unsafe-eval/.test(RAMP_RUSH_CSP)); assert.match(RAMP_RUSH_CSP, /frame-ancestors 'none'/); assert.match(RAMP_RUSH_CSP, /object-src 'none'/);
    const html = await r.text(); assert.match(html, /RAMP RUSH/); assert.ok(!/\sstyle=/.test(html));
    assert.match(html, /href="\/play" data-play-link/);
    r = await fetch(s.base + '/play/ramp-rush?demo=1'); assert.equal(r.status, 200); assert.match(await r.text(), /"demo":true/);
    for (const f of ['game.js', 'model.js', 'autoplay.js', 'render.js', 'prefs.js']) { r = await fetch(`${s.base}/js/ramprush/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), /javascript/); }
    r = await fetch(s.base + '/js/ramprush/ramprush.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/);
    r = await fetch(s.base + '/play/chrome.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/); assert.match(await r.text(), /nav\.top/);
    assert.ok(!COCKPIT_NAV.some((n) => /ramp|\/play/.test(n.href)), 'concept nav unchanged');
  } finally { await s.close(); }
});

test('public-repo clean: no personal names, employer/club/airport names, or real tail numbers in Ramp Rush files', () => {
  const files = ['public/js/ramprush/model.js', 'public/js/ramprush/autoplay.js', 'public/js/ramprush/render.js', 'public/js/ramprush/prefs.js', 'public/js/ramprush/game.js', 'public/js/ramprush/ramprush.css',
    'pilotlog-cli/src/lib/ramprush/rampRushPage.mjs', 'scripts/ramp-rush-shots.mjs', 'docs/ramp-rush/README.md', 'test/ramp-rush-browser.test.mjs'];
  const banned = new RegExp(['hol' + 'land', 'bra' + 'zier', 'jet' + 'center', 'as' + 'pen', 'centen' + 'nial', 'K' + 'APA', 'K' + 'CFO', 'N27' + '2DS', 'N50' + '5JF', 'N64' + '8DS', 'N66' + '0PS', 'gis' + 'elle', 'hai' + 'lee', 'phil' + 'lip'].join('|'), 'i');
  for (const f of files) if (fs.existsSync(f)) assert.ok(!banned.test(fs.readFileSync(f, 'utf8')), f);
});

test('2.5D Tower Cam projection & unproject round-trip + hit-testing in 2.5D and 2D modes', () => {
  assert.equal(DEFAULT_VIEW_MODE, VIEW_MODES.TOWER);
  assert.equal(VIEW_MODES.TOWER, '2.5d');
  assert.equal(VIEW_MODES.TACTICAL, '2d');

  // Exact ground-plane round-trip across all spots and ramp landmarks
  const pts = [
    [0, 92], [500, 92], [1000, 92],
    [880, 190], [950, 190], [860, 560], [940, 560],
    ...M.SPOT_IDS.map((id) => { const r = spotRect(id); return [r.cx, r.cy]; }),
  ];
  for (const [wx, wy] of pts) {
    const p25 = project(wx, wy, 0, '2.5d');
    assert.ok(p25.x >= 0 && p25.x <= W && p25.y >= 0 && p25.y <= H, `2.5D point in bounds: (${wx},${wy}) -> (${p25.x},${p25.y})`);
    const u25 = unproject(p25.x, p25.y, '2.5d');
    assert.ok(Math.hypot(u25.x - wx, u25.y - wy) < 1e-8, `round-trip error too large at (${wx},${wy})`);

    const p2d = project(wx, wy, 0, '2d');
    assert.deepEqual({ x: p2d.x, y: p2d.y, scale: p2d.scale }, { x: wx, y: wy, scale: 1 });
    assert.deepEqual(unproject(p2d.x, p2d.y, '2d'), { x: wx, y: wy });
  }

  // Elevation lifts screen y upward in 2.5D (smaller y) and is unchanged in 2D
  const g = project(500, 300, 0, '2.5d');
  const e = project(500, 300, 40, '2.5d');
  assert.ok(e.y < g.y, 'positive wz lifts upward in 2.5D');
  assert.equal(project(500, 300, 40, '2d').y, 300);

  // Spot & aircraft hit-testing in both 2.5D and 2D modes
  const s = quiet();
  const a = parked(s, 'lightjet', 'J2');
  const p = aircraftPose(s, a);
  const scAc = project(p.x, p.y, 8, '2.5d');
  assert.deepEqual(hitTest(s, scAc.x, scAc.y, '2.5d'), { kind: 'aircraft', id: a.id }, '2.5D hits parked aircraft');
  assert.deepEqual(hitTest(s, p.x, p.y, '2d'), { kind: 'aircraft', id: a.id }, '2D hits parked aircraft');

  for (const id of M.SPOT_IDS) {
    if (id === 'J2') continue;
    const r = spotRect(id);
    const sp25 = project(r.cx, r.cy, 0, '2.5d');
    assert.deepEqual(hitTest(s, sp25.x, sp25.y, '2.5d'), { kind: 'spot', id }, `2.5D hits spot ${id}`);
    assert.deepEqual(hitTest(s, r.cx, r.cy, '2d'), { kind: 'spot', id }, `2D hits spot ${id}`);
  }
  assert.equal(hitTest(s, 500, 12, '2.5d'), null, 'sky click in 2.5D hits nothing');
});

test('dynamic time-of-day lighting transitions smoothly across Quiet Morning, Quick-Turn Rush, and Dusk/Night Peak', () => {
  const morn = lightingAt(10, 180);
  const rush = lightingAt(76, 180);
  const dusk = lightingAt(118, 180);
  const night = lightingAt(160, 180);

  assert.equal(morn.phase, 'quiet');
  assert.equal(rush.phase, 'rush');
  assert.equal(dusk.phase, 'peak');
  assert.equal(night.phase, 'peak');

  // Quiet Morning: lights off, shorter shadows
  assert.equal(morn.taxiLightsIntensity, 0);
  assert.equal(morn.floodlightIntensity, 0);
  assert.equal(morn.strobeIntensity, 0);
  assert.equal(morn.lightbarIntensity, 0);

  // Quick-Turn Rush: longer, more angled golden-hour shadows
  assert.ok(rush.rushMix > 0.9, `rushMix=${rush.rushMix}`);
  assert.ok(rush.shadowScale > morn.shadowScale, 'shadows lengthen in Quick-Turn Rush');
  assert.ok(rush.sunVec.x > morn.sunVec.x, 'sun angle stretches shadows in Quick-Turn Rush');

  // Dusk/Night Peak: smooth ramp to full night lighting
  assert.ok(dusk.nightMix > 0 && dusk.nightMix < night.nightMix, 'smooth dusk transition');
  assert.equal(night.nightMix, 1);
  assert.equal(night.taxiLightsIntensity, 1);
  assert.equal(night.floodlightIntensity, 1);
  assert.equal(night.strobeIntensity, 1);
  assert.equal(night.lightbarIntensity, 1);

  // Accepts a state object directly
  const st = M.createShift({ seed: 3 }); st.t = 155;
  assert.equal(lightingAt(st).phase, 'peak');
  assert.equal(lightingAt(st).taxiLightsIntensity, 1);

  // Bayer 4x4 ordered-dither matrix sanity
  assert.equal(BAYER_4X4.length, 16);
  for (const v of BAYER_4X4) assert.ok(v >= -0.5 && v < 0.5);
});

test('UI preferences persistence: defaults, round-trip, validation, and unavailable localStorage fallback', () => {
  assert.deepEqual(DEFAULT_PREFS, { viewMode: '2.5d', retro: false });
  assert.equal(normalizeViewMode('2d'), '2d');
  assert.equal(normalizeViewMode('2.5d'), '2.5d');
  assert.equal(normalizeViewMode('bogus'), '2.5d');

  // In-memory mock storage
  const map = new Map();
  const mem = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
  assert.deepEqual(loadPrefs(mem), { viewMode: '2.5d', retro: false });
  assert.equal(savePrefs({ viewMode: '2d', retro: true }, mem), true);
  assert.ok(map.has(PREFS_KEY));
  assert.deepEqual(loadPrefs(mem), { viewMode: '2d', retro: true });

  // Corrupt JSON & invalid values fall back cleanly
  map.set(PREFS_KEY, '{bad json');
  assert.deepEqual(loadPrefs(mem), { viewMode: '2.5d', retro: false });
  map.set(PREFS_KEY, JSON.stringify({ viewMode: 'invalid', retro: 'yes' }));
  assert.deepEqual(loadPrefs(mem), { viewMode: '2.5d', retro: false });

  // Throwing / private-mode storage does not throw
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(loadPrefs(broken), { viewMode: '2.5d', retro: false });
  assert.equal(savePrefs({ viewMode: '2d', retro: true }, broken), false);
});
