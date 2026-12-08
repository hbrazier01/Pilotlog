/**
 * Ramp Rush — MoonBit preview page shell (/play/ramp-rush-mb).
 *
 * Every game rule, the frame loop (tick, demo autoplay, equipment smoothing), the canvas renderer, hit-testing and
 * the keyboard / pointer / button mapping run in MoonBit (./ramprush_mb.js, compiled from moonbit/ramprush-mb with
 * `moon build --target js`). This file only wires DOM events to those exports and builds the dispatch panel,
 * HUD, toasts and debrief from the JSON they return. Best shifts use their own localStorage key, separate from
 * the live /play/ramp-rush game. Exposes window.__rampRushMb for the headless tests and the FPS benchmark.
 */
import * as mb from './ramprush_mb.js';
import { migrateLiveBest, MB_PREFIX, scopeOf } from './migrate.js';

const $ = (id) => document.getElementById(id);
const errors = [];
window.addEventListener('error', (e) => errors.push('error: ' + (e.message || e)));
window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + (e.reason?.message || e.reason)));
document.addEventListener('securitypolicyviolation', (e) => errors.push('csp: ' + e.violatedDirective + ' ' + e.blockedURI));

const data = (() => { try { return JSON.parse($('rampRushData').textContent || '{}'); } catch { return {}; } })();
const SCOPE = scopeOf(data);
const STORE_KEY = MB_PREFIX + SCOPE;
// One-time, read-only carry-over of the live game's saved best scores (never writes or deletes the live key).
let migration = { migrated: false, reason: 'storage-unavailable' };
try { migration = migrateLiveBest(localStorage, SCOPE); } catch { /* storage blocked */ }
function loadStore() { try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); return v && typeof v === 'object' ? v : { best: null, recent: [] }; } catch { return { best: null, recent: [] }; } }
function saveStore(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const canvas = $('rrCanvas');
mb.rr_attach(canvas.getContext('2d'));
let toastUntil = 0, recorded = false, demo = false, running = false;
const AVGAS = '100LL', JETA = 'JET-A', SPOT_IDS = ['GA1', 'GA2', 'GA3', 'GA4', 'J1', 'J2', 'J3', 'J4'];
const st = () => JSON.parse(mb.rr_state_json());
const view = () => JSON.parse(mb.rr_view_json());

function fit() {
  const r = canvas.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
}
window.addEventListener('resize', fit);

function drainToast() {
  const t = mb.rr_take_toast(); if (!t) return;
  const i = t.indexOf('|'); const kind = t.slice(0, i), msg = t.slice(i + 1);
  const el = $('rrToast'); el.textContent = msg; el.className = 'rr-toast ' + kind; toastUntil = performance.now() + (kind === 'bad' ? 2600 : 1500);
}

function renderBest() {
  const s = loadStore();
  $('rrBestScore').textContent = s.best ? String(s.best.score) : '—';
  $('rrBestMeta').textContent = s.best ? `${s.best.rank} · ${s.best.onTime} on time${s.best.carried ? ' · carried over from the live game' : ''}` : 'Work a shift to set one';
}

function start({ demo: isDemo = false, length = null, seed = null } = {}) {
  const len = length || $('rrLength').value || 'standard';
  const sd = seed ?? (isDemo ? 7 : (Date.now() ^ (performance.now() * 1000)) >>> 0);
  mb.rr_start(!!isDemo, len, sd >>> 0);
  demo = !!isDemo; running = true; recorded = false;
  $('rrDebrief').classList.add('hidden'); $('rrPaused').classList.add('hidden'); $('rrPauseBtn').setAttribute('aria-pressed', 'false');
  drainToast(); updatePanel(); updateHud();
  return st();
}

function after(r) { drainToast(); updatePanel(); updateHud(); if (mb.rr_take_debrief()) showDebrief(); return r; }
function act(kind, id = null, arg = '') { return after(JSON.parse(mb.rr_act(kind, id == null ? -1 : id, arg ?? ''))); }

const PHASE = { queued: 'HOLD', taxiIn: 'TAXI', parked: 'SPOT', tow: 'PUSH', taxiOut: 'OUT' };
const fmt = (s) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };

function updatePanel() {
  const state = st(); const selId = mb.rr_selected();
  const list = state.aircraft.filter((a) => !a.gone && a.phase !== 'taxiOut').sort((a, b) => a.slotAt - b.slotAt);
  $('rrList').replaceChildren(...(list.length ? list.map((a) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rr-item' + (a.id === selId ? ' sel' : ''); b.dataset.id = String(a.id);
    const remain = Math.ceil(a.slotAt - state.t);
    const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = a.spot && a.phase !== 'queued' ? a.spot : PHASE[a.phase];
    const nm = document.createElement('b'); nm.textContent = `${a.callsign}${a.quick ? ' · QT' : ''}`;
    const tm = document.createElement('span'); tm.className = 'tm' + (a.late ? ' late' : remain < 10 ? ' crit' : remain < 20 ? ' warn' : ''); tm.textContent = a.late ? 'LATE' : `${Math.max(0, remain)}s`;
    const s2 = document.createElement('span'); s2.className = 'st'; s2.textContent = `${a.label} · ${a.fuel}${a.needsGpu ? ' · GPU' : ''}${a.needsTow ? ' · TOW' : ''}`;
    b.append(ph, nm, tm, s2); return b;
  }) : [Object.assign(document.createElement('p'), { className: 'dim', textContent: running && !state.done ? 'Ramp clear — traffic inbound…' : 'Start a shift — traffic will call inbound.' })]));
  const a = selId >= 0 ? state.aircraft.find((x) => x.id === selId) : null;
  $('rrSelCall').textContent = a ? a.callsign : '—';
  $('rrSelType').textContent = a ? `${a.label} · ${a.span} ft${a.quick ? ' · QUICK TURN' : ''}` : '';
  const tk = $('rrSelTicket'); tk.textContent = a ? a.ticket : '—'; tk.className = a && a.ticket !== a.fuel ? 'mismatch' : '';
  $('rrSelPlacard').textContent = a ? `${a.fuel} ONLY` : '—';
  const svc = $('rrSelSvc'); svc.replaceChildren();
  if (a) {
    const add = (label, done, todo = !done) => { const s = document.createElement('span'); s.textContent = label; s.className = done ? 'done' : todo ? 'todo' : ''; svc.append(s); };
    add('Spot' + (a.spot ? ' ' + a.spot : ''), a.phase === 'parked' || a.phase === 'tow');
    add('Chocks & cones', a.chocked || a.phase === 'taxiOut');
    add(a.fueling ? `Fueling ${a.fuel}…` : `Fuel ${a.fuel}`, a.fueled);
    if (a.needsGpu) add(a.gpu === 'on' ? 'GPU ON (stow before release)' : 'GPU', a.gpuDone && a.gpu !== 'on');
    if (a.needsTow) add('Tow / pushback', a.towed);
  }
  const step = a ? mb.rr_next_step(a.id) : '';
  const HINT = { marshal: 'Marshal to a spot — green spots fit.', wait: 'Working…', chock: 'Set chocks & cones (C).', fuel: `Check the placard: fuel with the ${a?.fuel} truck.`, gpu: 'Connect the GPU (G).', gpuOff: 'Stow the GPU before release (G).', release: a?.needsTow ? 'Ready — pushback with the tug (R).' : 'Ready — release (R).' };
  $('rrSelHint').textContent = a ? (a.ticket !== a.fuel && !a.fueled ? '⚠ Ticket and placard disagree — fuel to the PLACARD. ' : '') + (HINT[step] || '') : 'Select an aircraft (tap it or Tab).';
  const queued = !!a && a.phase === 'queued';
  $('rrSpots').classList.toggle('hidden', !queued);
  for (const b of $('rrSpots').querySelectorAll('button')) { b.classList.toggle('fit', queued && mb.rr_spot_ok(a.id, b.dataset.spot)); b.disabled = !queued || mb.rr_occupied(b.dataset.spot); }
  const parked = !!a && a.phase === 'parked' && !state.done;
  for (const b of document.querySelectorAll('.rr-actions button')) {
    b.disabled = !parked;
    const k = b.dataset.act; const map = { chock: 'chock', fuel100: 'fuel', fuelJet: 'fuel', gpu: step === 'gpuOff' ? 'gpuOff' : 'gpu', release: 'release' };
    b.classList.toggle('next', parked && map[k] === step && (k.startsWith('fuel') ? (k === 'fuel100') === (a.fuel === AVGAS) : true));
  }
  const rel = document.querySelector('.rr-actions [data-act=release]'); rel.firstChild.textContent = a?.needsTow ? 'Pushback ▸ ' : 'Release ▸ ';
  $('rrLog').replaceChildren(...state.events.slice(-7).reverse().map((e) => { const d = document.createElement('div'); d.className = e.kind; d.textContent = `${fmt(e.t)} ${e.msg}`; return d; }));
}

let lastHud = '';
function updateHud() {
  const hud = mb.rr_hud(); if (hud === lastHud) return; lastHud = hud;
  const [wave, cls, time, score, combo, strikes] = hud.split('|');
  const wv = $('rrWave'); wv.textContent = wave; wv.className = 'rr-wave ' + cls;
  $('rrTime').textContent = time; $('rrScore').textContent = score; $('rrCombo').textContent = '×' + combo;
  [...$('rrStrikes').children].forEach((el, i) => el.classList.toggle('on', i < Number(strikes)));
}

function showDebrief() {
  const s = JSON.parse(mb.rr_summary_json()); const store = loadStore();
  let newBest = false;
  if (!recorded) {
    recorded = true;
    const rec = { score: s.score, rank: s.rank, onTime: s.onTime, at: new Date().toISOString().slice(0, 10), demo };
    if (!demo) { store.recent = [rec, ...(store.recent || [])].slice(0, 10); if (!store.best || s.score > store.best.score) { store.best = rec; newBest = true; } saveStore(store); }
    renderBest();
  }
  const why = { time: 'Shift complete', strikes: 'Shift stopped — three safety strikes', major: 'Shift stopped — MAJOR INCIDENT: released with the GPU connected' }[s.endReason] || '';
  const el = $('rrDebrief'); el.replaceChildren();
  const card = document.createElement('div'); card.className = 'rr-db';
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; card.append(e); return e; };
  h('h2', '', 'END OF SHIFT DEBRIEF' + (demo ? ' · DEMO' : '')).id = 'rrDbTitle';
  h('div', 'rank', s.rank.toUpperCase()); h('div', 'score', String(s.score));
  h('div', 'why' + (s.endReason === 'time' ? '' : ' bad'), why);
  if (newBest) h('div', 'newbest', '★ NEW BEST SHIFT');
  const dl = document.createElement('dl');
  for (const [k, v] of [['Aircraft turned on time', s.onTime], ['Turned late', s.late], ['Missed slots', s.missedSlots], ['Diverted (never parked)', s.diverted], ['Still on the ramp', s.leftOnRamp], ['Best combo', '×' + s.bestCombo], ['Bad fuel tickets caught', s.catches]]) {
    const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = String(v); dl.append(dt, dd);
  }
  card.append(dl);
  h('div', 'safety' + (s.safetyClean ? '' : ' bad'), s.safetyClean
    ? `SAFETY RECORD: CLEAN · 0 strikes · ${s.catches} misfuel catch${s.catches === 1 ? '' : 'es'}`
    : `SAFETY RECORD: ${s.strikes} strike${s.strikes === 1 ? '' : 's'} · ${s.misfuelStops} misfuel stop${s.misfuelStops === 1 ? '' : 's'} · ${s.clearanceStops} wingtip clearance stop${s.clearanceStops === 1 ? '' : 's'}${s.majorIncident ? ' · GPU drive-off' : ''}`);
  const best = loadStore().best; h('div', 'dim mono', best ? `Best: ${best.score} · ${best.rank}` : (demo ? 'Demo shifts are not saved as best scores.' : ''));
  const row = document.createElement('div'); row.className = 'row';
  const again = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', id: 'rrAgainBtn', textContent: 'Work another shift ▸' }); again.addEventListener('click', () => start());
  const dm = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ghost', textContent: 'Demo shift' }); dm.addEventListener('click', () => start({ demo: true }));
  row.append(again, dm); card.append(row); el.append(card); el.classList.remove('hidden'); $('rrToast').classList.add('hidden'); toastUntil = 0;
}

function frame(ts) {
  const flags = mb.rr_frame(ts, canvas.width, canvas.height);
  drainToast();
  if (flags & 2 || flags & 1) updatePanel();
  if (flags & 1) showDebrief();
  updateHud();
  if (toastUntil && performance.now() > toastUntil) { $('rrToast').classList.add('hidden'); toastUntil = 0; }
  requestAnimationFrame(frame);
}

function setPaused(v) { const p = mb.rr_set_paused(!!v); $('rrPaused').classList.toggle('hidden', !p); $('rrPauseBtn').setAttribute('aria-pressed', String(p)); return p; }
function setSpeed(v) { const s = mb.rr_set_speed(v); $('rrSpeedBtn').textContent = s + '×'; $('rrSpeedBtn').setAttribute('aria-pressed', String(s === 2)); return s; }

// input: pointer (mouse + touch + pen) → logical coords → MoonBit hit-test / marshal / select
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  mb.rr_pointer(((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 640);
  after(null);
});
$('rrList').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { mb.rr_select(Number(b.dataset.id)); updatePanel(); } });
$('rrSpots').addEventListener('click', (e) => { const b = e.target.closest('[data-spot]'); if (b) act('marshal', null, b.dataset.spot); });
document.querySelector('.rr-actions').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const k = b.dataset.act;
  if (k === 'fuel100') act('fuel', null, AVGAS); else if (k === 'fuelJet') act('fuel', null, JETA); else act(k);
});
$('rrStartBtn').addEventListener('click', () => start());
$('rrDemoBtn').addEventListener('click', () => start({ demo: true }));
$('rrPauseBtn').addEventListener('click', () => setPaused(!view().paused));
$('rrSpeedBtn').addEventListener('click', () => setSpeed(view().speed === 2 ? 1 : 2));
document.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('select,input,textarea')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const r = mb.rr_key(e.key.toLowerCase(), e.shiftKey);
  if (r & 1) e.preventDefault();
  if (r & 4) setPaused(view().paused);
  if (r & 8) setSpeed(view().speed);
  if (r) after(null);
});

fit(); renderBest(); updatePanel(); requestAnimationFrame(frame);
$('rrBuild').textContent = mb.rr_build();
if (new URLSearchParams(location.search).get('autoplay') === '1') start({ demo: true });

window.__rampRushMb = Object.freeze({
  start, act, setPaused, setSpeed,
  cycle(dir = 1) { mb.rr_cycle(dir); updatePanel(); },
  select(id) { mb.rr_select(id); updatePanel(); },
  state: st,
  summary: () => JSON.parse(mb.rr_summary_json()),
  view,
  /** Advance the simulation instantly by `sec` simulated seconds (demo autoplay still acts). */
  fastForward(sec) { mb.rr_fast_forward(sec); after(null); },
  spawn(opts = {}) { const id = mb.rr_spawn(opts.type || '', opts.quick == null ? -1 : (opts.quick ? 1 : 0), opts.badTicket == null ? -1 : (opts.badTicket ? 1 : 0)); updatePanel(); return id; },
  store: () => loadStore(),
  migration: () => ({ ...migration }),
  errors: () => errors.slice(),
  engine: 'moonbit',
});
