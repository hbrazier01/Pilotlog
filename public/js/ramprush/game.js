/**
 * Ramp Rush page controller: DOM, input (mouse / touch / keyboard), the animation loop and localStorage scores.
 * All rules live in model.js; this file only calls its actions and renders. Exposes window.__rampRush for the
 * headless smoke test and the screenshot script.
 */
import * as M from './model.js';
import { autoplayAction } from './autoplay.js';
import { draw, hitTest, equipmentTargets, project, unproject, lightingAt, VIEW_MODES, W, H } from './render.js';
import { loadPrefs, savePrefs, normalizeViewMode } from './prefs.js';

const $ = (id) => document.getElementById(id);
const errors = [];
window.addEventListener('error', (e) => errors.push('error: ' + (e.message || e)));
window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + (e.reason?.message || e.reason)));
document.addEventListener('securitypolicyviolation', (e) => errors.push('csp: ' + e.violatedDirective + ' ' + e.blockedURI));

const data = (() => { try { return JSON.parse($('rampRushData').textContent || '{}'); } catch { return {}; } })();
const STORE_KEY = 'pilotlog.ramprush.v1.' + (/^[a-z0-9]{1,24}$/.test(data.scope || '') ? data.scope : 'local');
function loadStore() { try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); return v && typeof v === 'object' ? v : { best: null, recent: [] }; } catch { return { best: null, recent: [] }; } }
function saveStore(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* private mode */ } }

const canvas = $('rrCanvas'); const ctx = canvas.getContext('2d');
const retroCanvas = (() => { try { const c = document.createElement('canvas'); return c && typeof c.getContext === 'function' ? c : null; } catch { return null; } })();
const prefs = loadPrefs();
let viewMode = prefs.viewMode;
let retro = prefs.retro;

let state = M.createShift({ seed: 1 }); state.done = false;
let running = false, paused = false, speed = 1, demo = false, selectedId = null, lastTs = 0, nextAuto = 0, recorded = false;
let toastUntil = 0, flash = null, hoverSpot = null, visT = 0; const eqPos = {};

function fit() {
  const r = canvas.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
}
window.addEventListener('resize', fit);

function toast(msg, kind = '') {
  const t = $('rrToast'); t.textContent = msg; t.className = 'rr-toast ' + kind; toastUntil = performance.now() + (kind === 'bad' ? 2600 : 1500);
}

function renderBest() {
  const s = loadStore();
  $('rrBestScore').textContent = s.best ? String(s.best.score) : '—';
  $('rrBestMeta').textContent = s.best ? `${s.best.rank} · ${s.best.onTime} on time` : 'Work a shift to set one';
}

function syncPrefsUi() {
  const vb = $('rrViewBtn');
  if (vb) {
    const tower = viewMode === VIEW_MODES.TOWER;
    vb.textContent = tower ? '2.5D Tower' : '2D Tactical';
    vb.setAttribute('aria-pressed', String(tower));
  }
  const rb = $('rrRetroBtn');
  if (rb) {
    rb.setAttribute('aria-pressed', String(retro));
  }
  const wrap = document.querySelector('.rr-canvas-wrap');
  if (wrap && wrap.classList) wrap.classList.toggle('retro-on', retro);
}

function setViewMode(mode, persist = true) {
  viewMode = normalizeViewMode(mode);
  hoverSpot = null;
  if (persist) savePrefs({ viewMode, retro });
  syncPrefsUi();
  return viewMode;
}

function setRetro(on, persist = true) {
  retro = !!on;
  if (persist) savePrefs({ viewMode, retro });
  syncPrefsUi();
  return retro;
}

function start({ demo: isDemo = false, length = null, seed = null } = {}) {
  const len = length || $('rrLength').value || 'standard';
  const sd = seed ?? (isDemo ? 7 : (Date.now() ^ (performance.now() * 1000)) >>> 0);
  state = M.createShift({ seed: sd, length: len });
  running = true; paused = false; demo = !!isDemo; selectedId = null; recorded = false; nextAuto = 0; flash = null; hoverSpot = null;
  $('rrDebrief').classList.add('hidden'); $('rrPaused').classList.add('hidden'); $('rrPauseBtn').setAttribute('aria-pressed', 'false');
  toast(isDemo ? 'DEMO SHIFT · watch the lead line tech' : 'SHIFT START · Quiet Morning', 'good');
  return state;
}

function selected() { const a = selectedId != null ? M.aircraftById(state, selectedId) : null; return a && !a.gone && a.phase !== 'taxiOut' ? a : null; }

function feedback(r, ac) {
  if (!r) return r;
  if (r.code === 'MAJOR') toast(r.msg, 'bad');
  else if (r.strike) { toast(r.msg, 'bad'); if (ac?.spot) flash = { spot: ac.spot, until: state.t + 1.5, bad: true }; }
  else if (!r.ok) toast(r.msg, r.code === 'WONT_FIT' ? 'bad' : '');
  else if (r.caught) toast('MISFUEL CATCH · ticket was wrong — fueled to the placard +75', 'good');
  return r;
}

/** Perform a player action on the selected (or given) aircraft. */
function act(kind, id = selectedId, arg = null) {
  if (!running || state.done) return { ok: false, code: 'NOT_RUNNING', msg: 'Start a shift first' };
  const ac = id != null ? M.aircraftById(state, id) : null;
  if (!ac) return feedback({ ok: false, code: 'NO_SELECTION', msg: 'Select an aircraft first' });
  let r;
  if (kind === 'marshal') { r = M.marshal(state, ac.id, arg); if (r.code === 'CLEARANCE' || r.code === 'WONT_FIT') flash = { spot: arg, until: state.t + 1.5, bad: true }; else if (r.ok) flash = { spot: arg, until: state.t + 1, bad: false }; }
  else if (kind === 'chock') r = M.chock(state, ac.id);
  else if (kind === 'fuel') r = M.fuel(state, ac.id, arg);
  else if (kind === 'gpu') r = M.gpu(state, ac.id);
  else if (kind === 'release') r = M.release(state, ac.id);
  else r = { ok: false, code: 'UNKNOWN', msg: 'Unknown action' };
  feedback(r, ac); updatePanel(true); updateHud();
  // A player action can end the shift (third strike, GPU drive-off); tick() skips finished shifts, so show the debrief here.
  if (state.done) showDebrief();
  return r;
}

function cycle(dir = 1) {
  const list = M.activeAircraft(state).filter((a) => a.phase !== 'taxiOut').sort((a, b) => a.slotAt - b.slotAt);
  if (!list.length) { selectedId = null; return; }
  const i = list.findIndex((a) => a.id === selectedId);
  selectedId = list[(i + dir + list.length) % list.length].id; updatePanel(true);
}

const PHASE = { queued: 'HOLD', taxiIn: 'TAXI', parked: 'SPOT', tow: 'PUSH', taxiOut: 'OUT' };
let lastPanelKey = '';
function updatePanel(force = false) {
  const list = M.activeAircraft(state).filter((a) => a.phase !== 'taxiOut').sort((a, b) => a.slotAt - b.slotAt);
  if (selectedId != null && !selected()) selectedId = null;
  if (selectedId == null && list.length && running) selectedId = (list.find((a) => a.phase === 'queued') || list[0]).id;
  const key = JSON.stringify([list.map((a) => [a.id, a.phase, Math.ceil(a.slotAt - state.t), a.chocked, a.fueled, a.fueling, a.gpu, a.late]), selectedId, state.done, state.equipment]);
  if (!force && key === lastPanelKey) return; lastPanelKey = key;
  const box = $('rrList');
  box.replaceChildren(...(list.length ? list.map((a) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'rr-item' + (a.id === selectedId ? ' sel' : ''); b.dataset.id = String(a.id);
    const remain = Math.ceil(a.slotAt - state.t);
    const ph = document.createElement('span'); ph.className = 'ph'; ph.textContent = a.spot && a.phase !== 'queued' ? a.spot : PHASE[a.phase];
    const nm = document.createElement('b'); nm.textContent = `${a.callsign}${a.quick ? ' · QT' : ''}`;
    const tm = document.createElement('span'); tm.className = 'tm' + (a.late ? ' late' : remain < 10 ? ' crit' : remain < 20 ? ' warn' : ''); tm.textContent = a.late ? 'LATE' : `${Math.max(0, remain)}s`;
    const st = document.createElement('span'); st.className = 'st'; st.textContent = `${a.label} · ${a.fuel}${a.needsGpu ? ' · GPU' : ''}${a.needsTow ? ' · TOW' : ''}`;
    b.append(ph, nm, tm, st); return b;
  }) : [Object.assign(document.createElement('p'), { className: 'dim', textContent: running && !state.done ? 'Ramp clear — traffic inbound…' : 'Start a shift — traffic will call inbound.' })]));
  const a = selected();
  $('rrSelCall').textContent = a ? a.callsign : '—';
  $('rrSelType').textContent = a ? `${a.label} · ${a.span} ft${a.quick ? ' · QUICK TURN' : ''}` : '';
  const tk = $('rrSelTicket'); tk.textContent = a ? a.ticket : '—'; tk.className = a && a.ticket !== a.fuel ? 'mismatch' : '';
  $('rrSelPlacard').textContent = a ? `${a.fuel} ONLY` : '—';
  const svc = $('rrSelSvc'); svc.replaceChildren();
  if (a) {
    const add = (label, done) => { const s = document.createElement('span'); s.textContent = label; if (done) s.className = 'done'; svc.append(s); };
    add('CHOCKS', a.chocked); add(a.fuel, a.fueled);
    if (a.needsGpu) add(a.gpu === 'on' ? 'GPU ON' : 'GPU', a.gpuDone && a.gpu !== 'on');
    if (a.needsTow) add('PUSHBACK', a.towed);
  }
  const step = a ? M.nextStep(state, a) : null;
  const HINT = { marshal: 'Marshal to a spot — green spots fit.', wait: 'Working…', chock: 'Set chocks & cones (C).', fuel: `Check the placard: fuel with the ${a?.fuel} truck.`, gpu: 'Connect the GPU (G).', gpuOff: 'Stow the GPU before release (G).', release: a?.needsTow ? 'Ready — pushback with the tug (R).' : 'Ready — release (R).' };
  $('rrSelHint').textContent = a ? (a.ticket !== a.fuel && !a.fueled ? '⚠ Ticket and placard disagree — fuel to the PLACARD. ' : '') + (HINT[step] || '') : 'Select an aircraft (tap it or Tab).';
  const queued = a && a.phase === 'queued';
  $('rrSpots').classList.toggle('hidden', !queued);
  for (const b of $('rrSpots').querySelectorAll('button')) { b.classList.toggle('fit', !!queued && M.spotCheck(state, a, b.dataset.spot).ok); b.disabled = !queued || !!M.occupant(state, b.dataset.spot); }
  const parked = !!a && a.phase === 'parked' && !state.done;
  for (const b of document.querySelectorAll('.rr-actions button')) {
    b.disabled = !parked;
    const k = b.dataset.act; const map = { chock: 'chock', fuel100: 'fuel', fuelJet: 'fuel', gpu: step === 'gpuOff' ? 'gpuOff' : 'gpu', release: 'release' };
    b.classList.toggle('next', parked && map[k] === step && (k.startsWith('fuel') ? (k === 'fuel100') === (a.fuel === M.GRADES.AVGAS) : true));
  }
  const rel = document.querySelector('.rr-actions [data-act=release]'); rel.firstChild.textContent = a?.needsTow ? 'Pushback ▸ ' : 'Release ▸ ';
  const logEl = $('rrLog'); logEl.replaceChildren(...state.events.slice(-7).reverse().map((e) => { const d = document.createElement('div'); d.className = e.kind; d.textContent = `${fmt(e.t)} ${e.msg}`; return d; }));
}

const fmt = (s) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };

function updateHud() {
  const w = M.waveAt(state.t, state.duration); const wv = $('rrWave');
  wv.textContent = running ? (state.done ? 'SHIFT OVER' : w.label.toUpperCase()) + (demo ? ' · DEMO' : '') : 'READY'; wv.className = 'rr-wave ' + (running ? w.key : '');
  $('rrTime').textContent = fmt(state.duration - state.t);
  $('rrScore').textContent = String(state.score); $('rrCombo').textContent = '×' + state.combo;
  [...$('rrStrikes').children].forEach((el, i) => el.classList.toggle('on', i < state.strikes));
}

function showDebrief() {
  const s = M.summary(state); const store = loadStore();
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
  const safe = h('div', 'safety' + (s.safetyClean ? '' : ' bad'), s.safetyClean
    ? `SAFETY RECORD: CLEAN · 0 strikes · ${s.catches} misfuel catch${s.catches === 1 ? '' : 'es'}`
    : `SAFETY RECORD: ${s.strikes} strike${s.strikes === 1 ? '' : 's'} · ${s.misfuelStops} misfuel stop${s.misfuelStops === 1 ? '' : 's'} · ${s.clearanceStops} wingtip clearance stop${s.clearanceStops === 1 ? '' : 's'}${s.majorIncident ? ' · GPU drive-off' : ''}`);
  void safe;
  const best = loadStore().best; h('div', 'dim mono', best ? `Best: ${best.score} · ${best.rank}` : (demo ? 'Demo shifts are not saved as best scores.' : ''));
  const row = document.createElement('div'); row.className = 'row';
  const again = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', id: 'rrAgainBtn', textContent: 'Work another shift ▸' }); again.addEventListener('click', () => start());
  const dm = Object.assign(document.createElement('button'), { type: 'button', className: 'btn ghost', textContent: 'Demo shift' }); dm.addEventListener('click', () => start({ demo: true }));
  row.append(again, dm); card.append(row); el.append(card); el.classList.remove('hidden'); $('rrToast').classList.add('hidden'); toastUntil = 0;
}

function tick(dtSim) {
  if (!running || state.done) return;
  M.step(state, dtSim);
  if (demo) { while (state.t >= nextAuto && !state.done) { const r = autoplayAction(state); if (r) { selectedId = r.id; feedback(r.result, M.aircraftById(state, r.id)); } nextAuto += 0.7; } }
  if (state.done) { updatePanel(true); showDebrief(); }
}

function frame(ts) {
  const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0; lastTs = ts;
  visT += dt;
  if (running && !paused) tick(dt * speed);
  // smooth equipment movement (visual only)
  const tgt = equipmentTargets(state);
  for (const k of Object.keys(tgt)) { const p = eqPos[k] || (eqPos[k] = { x: tgt[k].x, y: tgt[k].y }); const f = Math.min(1, dt * 6); p.x += (tgt[k].x - p.x) * f; p.y += (tgt[k].y - p.y) * f; }
  const sx = canvas.width / W, sy = canvas.height / H;
  ctx.setTransform(sx, 0, 0, sy, 0, 0);
  draw(ctx, state, { selectedId, eq: eqPos, flash, mode: viewMode, retro, hoverSpot, visT, retroCanvas });
  updateHud(); updatePanel();
  if (toastUntil && performance.now() > toastUntil) { $('rrToast').classList.add('hidden'); toastUntil = 0; }
  requestAnimationFrame(frame);
}

function setPaused(v) { paused = !!v && running && !state.done; $('rrPaused').classList.toggle('hidden', !paused); $('rrPauseBtn').setAttribute('aria-pressed', String(paused)); }
function setSpeed(v) { speed = v === 2 ? 2 : 1; $('rrSpeedBtn').textContent = speed + '×'; $('rrSpeedBtn').setAttribute('aria-pressed', String(speed === 2)); }

function canvasCoords(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}

// input
canvas.addEventListener('pointerdown', (e) => {
  const { x, y } = canvasCoords(e);
  const hit = hitTest(state, x, y, viewMode); if (!hit) return;
  const a = selected();
  if (hit.kind === 'spot' && a && a.phase === 'queued') act('marshal', a.id, hit.id);
  else if (hit.kind === 'aircraft') { selectedId = hit.id; updatePanel(true); }
  else if (hit.kind === 'spot') { const occ = M.occupant(state, hit.id); if (occ) { selectedId = occ.id; updatePanel(true); } }
});
canvas.addEventListener('pointermove', (e) => {
  const a = selected();
  if (!a || a.phase !== 'queued') { hoverSpot = null; return; }
  const { x, y } = canvasCoords(e);
  const hit = hitTest(state, x, y, viewMode);
  hoverSpot = hit && hit.kind === 'spot' ? hit.id : null;
});
canvas.addEventListener('pointerleave', () => { hoverSpot = null; });

$('rrList').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { selectedId = Number(b.dataset.id); updatePanel(true); } });
$('rrSpots').addEventListener('click', (e) => { const b = e.target.closest('[data-spot]'); if (b) act('marshal', selectedId, b.dataset.spot); });
document.querySelector('.rr-actions').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const k = b.dataset.act;
  if (k === 'fuel100') act('fuel', selectedId, M.GRADES.AVGAS); else if (k === 'fuelJet') act('fuel', selectedId, M.GRADES.JETA); else act(k);
});
$('rrStartBtn').addEventListener('click', () => start());
$('rrDemoBtn').addEventListener('click', () => start({ demo: true }));
$('rrPauseBtn').addEventListener('click', () => setPaused(!paused));
$('rrSpeedBtn').addEventListener('click', () => setSpeed(speed === 2 ? 1 : 2));
if ($('rrViewBtn')) $('rrViewBtn').addEventListener('click', () => setViewMode(viewMode === VIEW_MODES.TOWER ? VIEW_MODES.TACTICAL : VIEW_MODES.TOWER));
if ($('rrRetroBtn')) $('rrRetroBtn').addEventListener('click', () => setRetro(!retro));

document.addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('select,input,textarea')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase(); const a = selected();
  if (k === ' ' || k === 'p') { e.preventDefault(); setPaused(!paused); return; }
  if (k === 'x') { setSpeed(speed === 2 ? 1 : 2); return; }
  if (k === 'v') { setViewMode(viewMode === VIEW_MODES.TOWER ? VIEW_MODES.TACTICAL : VIEW_MODES.TOWER); return; }
  if (k === 'd') { setRetro(!retro); return; }
  if (k === 'tab' || k === 'n') { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); return; }
  if (!running || paused) return;
  if (a && a.phase === 'queued' && /^[1-8]$/.test(k)) { act('marshal', a.id, M.SPOT_IDS[Number(k) - 1]); return; }
  if (k === 'c') act('chock'); else if (k === 'f') act('fuel', selectedId, M.GRADES.AVGAS); else if (k === 'j') act('fuel', selectedId, M.GRADES.JETA);
  else if (k === 'g') act('gpu'); else if (k === 'r') act('release');
});

fit(); renderBest(); syncPrefsUi(); updatePanel(true); requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('autoplay') === '1') start({ demo: true });

window.__rampRush = Object.freeze({
  start, act, setPaused, setSpeed, cycle, setViewMode, setRetro,
  select(id) { selectedId = id; updatePanel(true); },
  setHoverSpot(spotId) { hoverSpot = spotId || null; },
  project: (wx, wy, wz = 0, mode = viewMode) => project(wx, wy, wz, mode),
  unproject: (sx, sy, mode = viewMode) => unproject(sx, sy, mode),
  lighting: () => lightingAt(state),
  state: () => JSON.parse(JSON.stringify(state)),
  summary: () => M.summary(state),
  view: () => ({ running, paused, speed, demo, selectedId, viewMode, retro }),
  /** Advance the simulation instantly by `sec` simulated seconds (demo autoplay still acts). */
  fastForward(sec) { let left = sec; while (left > 0 && running && !state.done) { const h = Math.min(0.25, left); tick(h); left -= h; } updatePanel(true); updateHud(); },
  spawn(opts) { const a = M.spawnAircraft(state, opts); updatePanel(true); return a.id; },
  store: () => loadStore(),
  errors: () => errors.slice(),
});
