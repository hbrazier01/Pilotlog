/**
 * Ramp Rush — MoonBit preview (/play/ramp-rush-mb): Node tests against the COMPILED MoonBit output
 * (public/js/ramprush-mb/ramprush_mb.js, built from moonbit/ramprush-mb by `moon build --target js`).
 *
 * - Differential parity: for a range of seeds and both shift lengths, a full demo-autoplay shift in the MoonBit
 *   build ends in a state that is deep-equal (every aircraft, timer, score, stat and log line) to the live JS
 *   model + autoplay. The MoonBit core reproduces the JS Mulberry32 PRNG bit for bit.
 * - Render parity: the canvas draw-call stream (every method call and style assignment) equals the live renderer.
 * - Rules through the exported API: fuel matching, slot timers, scoring, state transitions, GPU major incident,
 *   input mapping (pointer, keyboard).
 * - Route + CSP: the preview serves under the same strict CSP as the live game (no wasm-unsafe-eval, no inline
 *   script/style), is noindex and unlinked; the live /play/ramp-rush page is unaffected.
 * - Receipt: docs/ramp-rush-mb-receipt.md hashes match the committed sources and artifacts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as M from '../public/js/ramprush/model.js';
import { autoplayAction } from '../public/js/ramprush/autoplay.js';
import { draw } from '../public/js/ramprush/render.js';
import * as mb from '../public/js/ramprush-mb/ramprush_mb.js';
import { RAMP_RUSH_CSP } from '../pilotlog-cli/src/lib/ramprush/rampRushPage.mjs';
import { renderRampRushMbPage, RAMP_RUSH_MB_CSP, RAMP_RUSH_MB_HEADERS, RAMP_RUSH_MB_PATH } from '../pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { sourceHashes, treeDigest, artifactRows, ARTIFACTS } from '../scripts/ramp-rush-mb-receipt-lib.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (x) => JSON.parse(JSON.stringify(x));

/** The live game's demo loop (game.js tick + fastForward) driven headlessly. */
function jsDemo(seed, secs, length = 'standard') {
  const state = M.createShift({ seed, length }); let nextAuto = 0, selectedId = null;
  let left = secs;
  while (left > 0 && !state.done) {
    const h = Math.min(0.25, left);
    M.step(state, h);
    while (state.t >= nextAuto && !state.done) { const r = autoplayAction(state); if (r) selectedId = r.id; nextAuto += 0.7; }
    left -= h;
  }
  return { state, selectedId };
}
const mbState = () => JSON.parse(mb.rr_state_json());

function recorder() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'measureText') return (s) => { calls.push(['measureText', s]); return { width: s.length * 6.25 }; };
      return (...a) => calls.push([k, ...a.map((x) => (Array.isArray(x) ? JSON.stringify(x) : x))]);
    },
    set(_t, k, v) { calls.push(['=' + String(k), v]); return true; },
  });
  return { calls, ctx };
}

test('compiled MoonBit module exposes the game API and stays CSP-safe (no eval / Function / WebAssembly / host randomness)', () => {
  for (const f of ['rr_attach', 'rr_start', 'rr_frame', 'rr_act', 'rr_pointer', 'rr_key', 'rr_fast_forward', 'rr_spawn', 'rr_state_json', 'rr_summary_json', 'rr_hud', 'rr_draw_now']) {
    assert.equal(typeof mb[f], 'function', f);
  }
  // The MoonBit core runtime seeds its hash-table hasher once at load (crypto.getRandomValues, Math.random
  // fallback). It only affects internal hashing, never game state (Map iteration is insertion-ordered), so it is
  // excluded from the purity scan; everything else must be free of host randomness, clocks and eval.
  // The committed artifact is minified (esbuild), so the runtime's seed function is found structurally, not by name.
  const full = fs.readFileSync('public/js/ramprush-mb/ramprush_mb.js', 'utf8');
  const m = full.match(/(?:var |,)([\w$]+)=\(\)=>\{const [\w$]+=globalThis\.crypto;[\s\S]*?Math\.random\(\)\*4294967296\)\|0\}/);
  assert.ok(m, 'runtime hash-seed function present (shape changed? re-check purity by hand)');
  const src = full.replace(m[0], '');
  const seedName = m[1].replace(/\$/g, '\\$');
  assert.ok((src.match(new RegExp('(?<![\\w$.])' + seedName + '\\(\\)', 'g')) || []).length <= 1, 'runtime hash seed is read once only');
  assert.ok(!/\beval\(|new Function|WebAssembly|Math\.random|Date\.now|\bfetch\(|document\.|window\.|localStorage|importScripts/.test(src));
  const shell = fs.readFileSync('public/js/ramprush-mb/shell.js', 'utf8');
  assert.ok(!/\beval\(|new Function|WebAssembly|innerHTML/.test(shell));
});

test('differential parity: full demo shifts are state-identical to the live JS model (seeds × lengths)', () => {
  for (const length of ['standard', 'short']) {
    for (const seed of [1, 2, 3, 7, 21, 42, 99, 777, 12345, 2 ** 31 + 5, 4000000000]) {
      const { state } = jsDemo(seed, 400, length);
      mb.rr_start(true, length, seed); mb.rr_fast_forward(400);
      assert.deepEqual(mbState(), clone(state), `seed ${seed} ${length}`);
      assert.deepEqual(JSON.parse(mb.rr_summary_json()), M.summary(state), `summary seed ${seed} ${length}`);
    }
  }
  // the reference shift used by the MoonBit unit test
  const { state } = jsDemo(7, 400); const s = M.summary(state);
  assert.equal(s.score, 7642); assert.equal(s.onTime, 17); assert.equal(s.rank, 'Lead Line');
});

test('differential parity mid-shift (timers, queues, equipment in flight)', () => {
  for (const [seed, secs] of [[5, 17.3], [5, 64.9], [8, 101.1], [13, 133.7], [21, 171.2]]) {
    const { state, selectedId } = jsDemo(seed, secs);
    mb.rr_start(true, 'standard', seed); mb.rr_fast_forward(secs);
    assert.deepEqual(mbState(), clone(state), `seed ${seed} t=${secs}`);
    assert.equal(JSON.parse(mb.rr_view_json()).selectedId, selectedId);
  }
});

test('render parity: canvas draw-call stream equals the live renderer', () => {
  let total = 0;
  for (const [seed, secs] of [[3, 0], [3, 31], [3, 61.3], [7, 100], [21, 150.2], [99, 179.5], [4, 400]]) {
    const { state, selectedId } = jsDemo(seed, secs);
    mb.rr_start(true, 'standard', seed); if (secs) mb.rr_fast_forward(secs);
    const a = recorder(), b = recorder();
    draw(a.ctx, state, { selectedId });
    mb.rr_draw_now(b.ctx);
    assert.deepEqual(b.calls, a.calls, `seed ${seed} t=${secs}`);
    total += a.calls.length;
  }
  assert.ok(total > 2000, 'non-trivial frames compared: ' + total);
});

test('rules via the exported API: misfuel strike, catch, full turn, GPU drive-off, input mapping', () => {
  mb.rr_start(false, 'standard', 11);
  const id = mb.rr_spawn('single', 0, 0);
  mb.rr_select(id);
  let r = JSON.parse(mb.rr_act('marshal', -1, 'GA1')); assert.equal(r.ok, true);
  assert.equal(JSON.parse(mb.rr_act('chock', -1, '')).code, 'BUSY');
  const ac = () => mbState().aircraft.find((a) => a.id === id);
  // advance without autoplay: a non-demo shift's fast-forward is pure simulation
  mb.rr_fast_forward(3.1); assert.equal(ac().phase, 'parked');
  assert.equal(mb.rr_key('c', false), 2); assert.equal(ac().chocked, true);
  mb.rr_fast_forward(1.6);
  r = JSON.parse(mb.rr_act('fuel', -1, 'JET-A'));
  assert.equal(r.code, 'MISFUEL'); assert.equal(r.strike, true);
  let s = mbState(); assert.equal(s.strikes, 1); assert.equal(s.stats.misfuelStops, 1);
  assert.match(mb.rr_take_toast(), /^bad\|MISFUEL PREVENTED/);
  assert.equal(mb.rr_key('f', false), 2); assert.equal(ac().fueling, true);
  assert.equal(mb.rr_next_step(id), 'wait');
  mb.rr_fast_forward(6.2); assert.equal(ac().fueled, true); assert.equal(mb.rr_next_step(id), 'release');
  r = JSON.parse(mb.rr_act('release', id, '')); assert.equal(r.ok, true);
  s = mbState(); assert.equal(ac().outcome, 'onTime'); assert.equal(s.combo, 1); assert.ok(ac().points > 100);

  // slot timer: an untouched arrival misses its slot (-60) and diverts 15 s later
  const late = mb.rr_spawn('twin', 0, 0); const slot = mbState().aircraft.find((a) => a.id === late).slotAt;
  const before = mbState().score;
  mb.rr_fast_forward(slot - mbState().t + 0.2);
  const lt = mbState().aircraft.find((a) => a.id === late); assert.equal(lt.late, true);
  assert.ok(mbState().score <= before - 60);

  // pointer: tap a queued aircraft's spot → marshal; keyboard digits marshal too
  mb.rr_start(false, 'standard', 12);
  const p = mb.rr_spawn('turboprop', 1, 1); mb.rr_select(p);
  mb.rr_pointer(106, 240); // centre of J1
  let a = mbState().aircraft.find((x) => x.id === p); assert.equal(a.spot, 'J1'); assert.equal(a.phase, 'taxiIn'); assert.equal(a.quick, true);
  const q = mb.rr_spawn('single', 0, 0); mb.rr_select(q);
  assert.equal(mb.rr_key('2', false), 2); assert.equal(mbState().aircraft.find((x) => x.id === q).spot, 'GA2');
  assert.equal(mb.rr_key(' ', false) & 1, 1); assert.equal(JSON.parse(mb.rr_view_json()).paused, true);
  assert.equal(mb.rr_key('p', false) & 1, 1); assert.equal(JSON.parse(mb.rr_view_json()).paused, false);
  assert.equal(mb.rr_key('x', false) & 8, 8); assert.equal(JSON.parse(mb.rr_view_json()).speed, 2);

  // GPU still connected at release → major incident ends the shift
  mb.rr_start(false, 'standard', 13);
  const j = mb.rr_spawn('lightjet', 0, 0); mb.rr_select(j);
  mb.rr_act('marshal', j, 'J3'); mb.rr_fast_forward(3.1); mb.rr_act('chock', j, ''); mb.rr_fast_forward(1.6);
  assert.equal(JSON.parse(mb.rr_act('fuel', j, 'JET-A')).ok, true);
  assert.equal(JSON.parse(mb.rr_act('gpu', j, '')).ok, true); mb.rr_fast_forward(10.1);
  r = JSON.parse(mb.rr_act('release', j, '')); assert.equal(r.code, 'MAJOR');
  s = JSON.parse(mb.rr_summary_json()); assert.equal(s.endReason, 'major'); assert.equal(s.majorIncident, 'GPU_DRIVE_OFF');
  assert.equal(JSON.parse(mb.rr_act('chock', j, '')).code, 'NOT_RUNNING');
});

test('frame loop: dt clamp, speed, pause, smoothing and debrief flag', () => {
  const { ctx, calls } = recorder();
  mb.rr_attach(ctx);
  mb.rr_set_speed(1); mb.rr_set_paused(false);
  mb.rr_start(true, 'short', 3);
  mb.rr_frame(1000, 1000, 640); // first frame: dt = 0
  assert.equal(mbState().t, 0);
  mb.rr_frame(1016, 1000, 640);
  assert.ok(Math.abs(mbState().t - 0.016) < 1e-9);
  mb.rr_frame(3016, 1000, 640); // a 2 s stall is clamped to 0.1 s
  assert.ok(Math.abs(mbState().t - 0.116) < 1e-9);
  mb.rr_set_paused(true); mb.rr_frame(3032, 1000, 640); assert.ok(Math.abs(mbState().t - 0.116) < 1e-9);
  mb.rr_set_paused(false); mb.rr_set_speed(2); mb.rr_frame(3048, 1000, 640); assert.ok(Math.abs(mbState().t - 0.148) < 1e-9);
  assert.ok(calls.some((c) => c[0] === 'setTransform'));
  mb.rr_fast_forward(200);
  assert.equal(mb.rr_frame(3064, 1000, 640) & 1, 1, 'debrief flag once the shift ends');
  assert.equal(mb.rr_frame(3080, 1000, 640) & 1, 0);
  assert.match(mb.rr_hud(), /^SHIFT OVER · DEMO\|/);
});

test('page markup + headers: preview label, same strict CSP as live, noindex, external modules only', () => {
  assert.equal(RAMP_RUSH_MB_CSP, RAMP_RUSH_CSP, 'identical to the live Ramp Rush CSP');
  assert.ok(!/unsafe-inline|unsafe-eval|wasm-unsafe-eval/.test(RAMP_RUSH_MB_CSP));
  assert.equal(RAMP_RUSH_MB_HEADERS['X-Robots-Tag'], 'noindex, nofollow');
  const html = renderRampRushMbPage(esc, {});
  assert.match(html, /PREVIEW/); assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.match(html, /<script type="module" src="\/js\/ramprush-mb\/shell\.js"><\/script>/);
  assert.ok(!/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>/.test(html), 'no inline executable script');
  assert.ok(!/\sstyle=|<style/.test(html), 'no inline style');
  assert.ok(!/\son[a-z]+=/i.test(html), 'no inline handlers');
});

test('route: /play/ramp-rush-mb serves with the strict CSP; live /play/ramp-rush unchanged and nav does not link the preview', async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrmb-')), readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal(RAMP_RUSH_MB_PATH, '/play/ramp-rush-mb');
    let r = await fetch(base + '/play/ramp-rush-mb');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy'), RAMP_RUSH_CSP);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    const html = await r.text(); assert.match(html, /MoonBit/); assert.match(html, /id="rrCanvas"/);
    for (const f of ['ramprush_mb.js', 'shell.js']) { r = await fetch(`${base}/js/ramprush-mb/${f}`); assert.equal(r.status, 200, f); assert.match(r.headers.get('content-type'), /javascript/); }
    r = await fetch(base + '/js/ramprush-mb/preview.css'); assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/css/);
    r = await fetch(base + '/play/ramp-rush');
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-security-policy'), RAMP_RUSH_CSP);
    const live = await r.text(); assert.match(live, /\/js\/ramprush\/game\.js/); assert.ok(!/ramprush-mb|ramp-rush-mb/.test(live));
    r = await fetch(base + '/play'); const hub = await r.text(); assert.ok(!/ramp-rush-mb/.test(hub), 'arcade hub does not link the preview');
    assert.ok(!JSON.stringify(COCKPIT_NAV).includes('ramp-rush-mb'), 'top nav does not link the preview');
  } finally { srv.close(); }
});

test('receipt: docs/ramp-rush-mb-receipt.md hashes match the committed MoonBit sources and compiled artifacts', () => {
  const doc = fs.readFileSync('docs/ramp-rush-mb-receipt.md', 'utf8');
  const root = process.cwd();
  const src = sourceHashes(root);
  assert.ok(src.length >= 10, 'MoonBit sources found');
  for (const r of src) assert.ok(doc.includes(`| \`${r.sha256}\` | \`${r.file}\` |`), 'source hash recorded (rebuild + refresh receipt): ' + r.file);
  assert.ok(doc.includes(treeDigest(src)), 'source-tree digest recorded');
  for (const r of artifactRows(root, ARTIFACTS)) assert.ok(doc.includes(`| \`${r.sha256}\` | \`${r.file}\` | ${r.raw} |`), 'artifact hash recorded: ' + r.file);
});
