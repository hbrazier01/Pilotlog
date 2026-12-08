/**
 * Regression: the live Ramp Rush end-of-shift debrief must appear when a PLAYER ACTION ends the shift (third safety
 * strike, or releasing with the GPU still connected), not only when the clock runs out. game.js is loaded against a
 * minimal fake DOM (no browser needed, so this runs in CI), and driven through its window.__rampRush test hook.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

function el() {
  const classes = new Set(); const attrs = {}; let first = null;
  const e = {
    textContent: '', className: '', dataset: {}, disabled: false, children: [], id: '', value: 'standard',
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, on) => { if (on === undefined ? !classes.has(c) : on) classes.add(c); else classes.delete(c); } },
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k],
    addEventListener() {}, append(...n) { e.children.push(...n); }, replaceChildren(...n) { e.children = n; },
    querySelectorAll: () => [], querySelector: () => el(), closest: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 640 }),
    getContext: () => new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true }),
    get firstChild() { return first || (first = { textContent: '' }); },
    classes,
  };
  return e;
}

async function loadGame() {
  const els = new Map();
  const get = (id) => { if (!els.has(id)) { const e = el(); e.id = id; els.set(id, e); } return els.get(id); };
  get('rampRushData').textContent = '{"scope":"sample"}';
  get('rrStrikes').children = [el(), el(), el()];
  const store = new Map();
  const win = { addEventListener() {}, devicePixelRatio: 1 };
  globalThis.window = win;
  globalThis.document = {
    getElementById: get, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [],
    createElement: () => el(),
  };
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  globalThis.location = { search: '' };
  globalThis.requestAnimationFrame = () => 0; // no free-running loop; the test advances time itself
  await import('../public/js/ramprush/game.js?debrief-regression');
  return { w: win.__rampRush, debrief: get('rrDebrief'), store };
}

const { w, debrief, store } = await loadGame();
const shown = () => !debrief.classList.contains('hidden');
const text = () => { const walk = (n) => (n ? [n.textContent || '', ...(n.children || []).map(walk)].join(' ') : ''); return walk(debrief); };

/** Park, chock a ready aircraft of `type` on `spot` (non-demo shift, no automatic traffic acting for us). */
function prepare(type, spot, seed) {
  w.start({ seed });
  const id = w.spawn({ type, quick: false, badTicket: false }); w.select(id);
  assert.equal(w.act('marshal', id, spot).ok, true);
  w.fastForward(3.1);
  assert.equal(w.act('chock', id).ok, true);
  w.fastForward(1.6);
  return id;
}

test('third safety strike by a player action shows the debrief', () => {
  const id = prepare('single', 'GA1', 41);
  assert.equal(shown(), false, 'no debrief mid-shift');
  w.act('fuel', id, 'JET-A'); w.act('fuel', id, 'JET-A');
  assert.equal(shown(), false, 'two strikes: shift continues');
  const r = w.act('fuel', id, 'JET-A');
  assert.equal(r.code, 'MISFUEL');
  const st = w.state(); assert.equal(st.done, true); assert.equal(st.endReason, 'strikes');
  assert.equal(shown(), true, 'debrief visible after the third strike');
  assert.match(text(), /END OF SHIFT DEBRIEF/);
  assert.match(text(), /three safety strikes/);
  assert.ok(w.store().best, 'the shift was recorded as a best score');
});

test('releasing with the GPU connected (major incident) shows the debrief', () => {
  const id = prepare('lightjet', 'J1', 43);
  assert.equal(w.act('fuel', id, 'JET-A').ok, true);
  assert.equal(w.act('gpu', id).ok, true);
  w.fastForward(10.1);
  assert.equal(shown(), false);
  const r = w.act('release', id);
  assert.equal(r.code, 'MAJOR');
  assert.equal(w.state().endReason, 'major');
  assert.equal(shown(), true, 'debrief visible after the GPU drive-off');
  assert.match(text(), /MAJOR INCIDENT/);
});

test('normal shift end by the clock still shows the debrief exactly once and records one best', () => {
  w.start({ seed: 45 });
  assert.equal(shown(), false, 'start hides a previous debrief');
  w.fastForward(400);
  assert.equal(w.state().endReason, 'time');
  assert.equal(shown(), true);
  assert.match(text(), /Shift complete/);
  assert.equal(w.store().recent.length >= 1, true);
  const n = w.store().recent.length;
  w.fastForward(10); // finished shifts do nothing more
  assert.equal(w.store().recent.length, n);
  assert.deepEqual(w.errors(), []);
  assert.ok(store.size >= 1);
});
