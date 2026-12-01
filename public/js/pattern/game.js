/**
 * Pattern Work — browser game shell: setup, input (keyboard + touch), fixed-step loop, canvas view, HUD,
 * radio prompts and the post-lap debrief card. All flight/scoring logic lives in the pure modules.
 * Strict CSP: no inline handlers/styles; dynamic values go through textContent and CSSOM properties.
 */
import * as Sim from './sim.js';
import { buildPrompt, gradeAnswer } from './radio.js';
import { scoreLap, CATEGORY_LABELS, WEIGHTS } from './scoring.js';
import { createAutopilot, autopilotInput } from './autopilot.js';
import { ACS_DOC } from './acs.js';

const $ = (id) => document.getElementById(id);
const data = (() => { try { return JSON.parse($('patternData').textContent || '{}'); } catch { return {}; } })();
const STORE_KEY = 'pilotlog.pattern.v1:' + (data.scope || 'local');
const DT = 1 / 30;
const RADIO_SECONDS = 12;
const LEG_ORDER = ['TAKEOFF', 'UPWIND', 'CROSSWIND', 'DOWNWIND', 'BASE', 'FINAL', 'ROLLOUT'];
const LEG_COLORS = { TAKEOFF: '#94a3b8', UPWIND: '#22d3ee', CROSSWIND: '#a78bfa', DOWNWIND: '#34f5a0', BASE: '#fbbf24', FINAL: '#f472d0', ROLLOUT: '#ffffff' };

const G = {
  lap: null, cfg: null, ap: null, demo: false, running: false, paused: false, speed: 2, acc: 0, last: 0,
  keys: new Set(), hold: { roll: 0, pitch: 0, thr: 0, yaw: 0 }, tap: [], trail: [], trailT: 0,
  prompt: null, promptShownAt: 0, promptAnswered: false, liveWind: null, field: '', errors: [],
};

// ---------- storage
function loadStore() { try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); return v && typeof v === 'object' ? v : { best: null, recent: [] }; } catch { return { best: null, recent: [] }; } }
function saveStore(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch { /* private mode */ } }
function renderBest() {
  const s = loadStore();
  $('pwBestScore').textContent = s.best ? String(s.best.score) : '—';
  $('pwBestMeta').textContent = s.best ? `RWY ${s.best.runway} · ${s.best.wind} · ${new Date(s.best.at).toLocaleDateString()}` : 'Fly a lap to set one';
}

// ---------- setup / wind
function windText(w) {
  if (!w || !w.speed) return 'CALM';
  const d = w.dir === null || w.dir === undefined ? 'VRB' : String(Math.round(w.dir)).padStart(3, '0') + '°';
  return `${d} ${Math.round(w.speed)}${w.gust ? 'G' + Math.round(w.gust) : ''} KT`;
}
function presetWind() { const [d, s, g] = $('pwWind').value.split('/').map(Number); return { dir: d, speed: s, gust: g }; }
function currentWind() { return $('pwLive').checked && G.liveWind?.ok ? G.liveWind.wind : presetWind(); }

function readConfig() {
  const pair = $('pwRunway').value.split('/').map(Number);
  const a = pair[0] * 10, b = pair[1] * 10;
  const wind = currentWind();
  const end = $('pwEnd').value;
  const hdg = end === 'a' ? a : end === 'b' ? b : Sim.activeRunwayFor(a, wind.dir === null ? { speed: 0 } : wind);
  return Sim.resolveConfig({
    runwayHeading: hdg, side: $('pwSide').value, tpaAgl: Number($('pwTpa').value), mode: $('pwMode').value,
    wind, startMode: $('pwStart').value,
  });
}
function updateWindLine() {
  const cfg = readConfig(); const w = cfg.wind;
  const comp = Sim.windComponents(w.dir, w.speed, cfg.runwayHeading);
  const el = $('pwWindLine'); el.textContent = '';
  const src = $('pwLive').checked ? (G.liveWind ? (G.liveWind.ok ? `LIVE ${G.liveWind.icao}` : 'OFFLINE PRESET') : 'LIVE (load on start)') : 'PRESET';
  const parts = [['', `${src} · WIND `], ['b', windText(w)], ['', ` · RWY `], ['b', Sim.runwayNumber(cfg.runwayHeading)],
    ['', ` · ${comp.head >= 0 ? 'HEAD' : 'TAIL'} ${Math.abs(comp.head).toFixed(0)} KT · X-WIND ${Math.abs(comp.cross).toFixed(0)} KT ${comp.cross >= 0 ? 'FROM RIGHT' : 'FROM LEFT'}`]];
  for (const [tag, t] of parts) { const n = tag ? document.createElement(tag) : document.createTextNode(t); if (tag) n.textContent = t; el.append(n); }
  if (G.liveWind && !G.liveWind.ok && $('pwLive').checked) { const s = document.createElement('span'); s.className = 'warn'; s.textContent = ' · live wind unavailable, preset used'; el.append(s); }
  if (G.liveWind?.ok && G.liveWind.raw && $('pwLive').checked) { const s = document.createElement('div'); s.textContent = G.liveWind.raw; el.append(s); }
}
async function loadLiveWind() {
  const icao = $('pwIcao').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(icao)) { G.liveWind = { ok: false, error: 'bad ICAO' }; updateWindLine(); return; }
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(`/api/cockpit/pattern/wind?icao=${encodeURIComponent(icao)}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    G.liveWind = await r.json();
  } catch { G.liveWind = { ok: false, source: 'offline', error: 'network' }; }
  finally { clearTimeout(t); }
  if (G.liveWind?.ok && Array.isArray(G.liveWind.runways) && G.liveWind.runways.length) {
    // pick the station runway with the most headwind and select its pair
    const w = G.liveWind.wind; let best = null;
    for (const rw of G.liveWind.runways) for (const h of rw.headings) { const hw = Sim.windComponents(w.dir, w.speed, h).head; if (!best || hw > best.hw) best = { h, hw }; }
    if (best) { const n = Math.round(Sim.wrap360(best.h) / 10) || 36; const lo = n > 18 ? n - 18 : n; $('pwRunway').value = `${String(lo).padStart(2, '0')}/${String(lo + 18).padStart(2, '0')}`; }
  }
  G.field = G.liveWind?.ok && G.liveWind.name ? titleField(G.liveWind.name) : '';
  updateWindLine();
}
function titleField(name) {
  const last = String(name).split('/').pop().replace(/\b(ARPT|AIRPORT|MUNI|RGNL|INTL)\b/gi, '').trim() || String(name);
  return last.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 30);
}

// ---------- lap lifecycle
async function startLap({ demo = false, cfg = null, autoDrive = false } = {}) {
  if ($('pwLive').checked && !cfg) await loadLiveWind();
  G.cfg = cfg ? Sim.resolveConfig(cfg) : readConfig();
  G.lap = Sim.createLap(G.cfg); G.ap = createAutopilot(); G.demo = demo; G.autoDrive = !!autoDrive && !demo;
  G.speed = Number($('pwSpeed').value) || 2; G.acc = 0; G.trail = []; G.trailT = 0; G.paused = false; G.running = true;
  G.seed = Math.floor(Date.now() / 1000) % 9973 + 1;
  $('pwDebrief').classList.add('hidden'); $('pwDebrief').parentElement.classList.remove('db-open'); $('pwRadio').classList.add('hidden'); $('pwPaused').classList.add('hidden');
  updateWindLine();
  document.body.classList.add('pw-flying');
  $('pwCanvas').focus?.();
}
function playerInput() {
  const k = G.keys, h = G.hold;
  const inp = {
    roll: Sim.clamp((k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0) + h.roll, -1, 1),
    pitch: Sim.clamp((k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) + h.pitch, -1, 1),
    yaw: Sim.clamp((k.has('KeyX') ? 1 : 0) - (k.has('KeyZ') ? 1 : 0) + h.yaw, -1, 1),
    throttleDelta: Sim.clamp((k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0) + h.thr, -1, 1),
  };
  while (G.tap.length) {
    const t = G.tap.shift();
    if (t === 'flapsDown') inp.flaps = Math.min(3, G.lap.flaps + 1);
    else if (t === 'flapsUp') inp.flaps = Math.max(0, G.lap.flaps - 1);
    else if (t === 'goAround') inp.goAround = true;
    else if (t.startsWith('thr:')) inp.throttle = Number(t.slice(4));
  }
  return inp;
}
function simStep() {
  const inp = G.demo || G.autoDrive ? autopilotInput(G.lap, G.ap) : playerInput();
  Sim.step(G.lap, inp, DT);
  G.trailT += DT;
  if (G.trailT >= 0.5) { G.trailT = 0; G.trail.push({ u: G.lap.u, v: G.lap.v, leg: G.lap.leg }); if (G.trail.length > 2000) G.trail.shift(); }
}
/** Run the sim synchronously (tests/headless): stops at a radio prompt or the end of the lap. */
function fastForward(seconds) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n && G.lap && !G.lap.done && !G.lap.radio.pending; i++) simStep();
  afterStep();
}
function afterStep() {
  if (!G.lap) return;
  if (G.lap.radio.pending && !G.prompt) openRadio();
  if (G.lap.done && G.running) endLap();
}

// ---------- radio
function openRadio() {
  const p = G.lap.radio.pending;
  G.prompt = buildPrompt({ id: p.id, mode: G.cfg.mode, side: G.cfg.side, runway: Sim.runwayNumber(G.cfg.runwayHeading), field: G.field || undefined, seed: G.seed });
  G.promptShownAt = performance.now(); G.promptAnswered = false;
  $('pwRadioFreq').textContent = G.cfg.mode === 'towered' ? 'TOWER' : 'CTAF';
  $('pwRadioTitle').textContent = G.prompt.title;
  $('pwRadioSit').textContent = G.prompt.situation;
  const box = $('pwRadioOpts'); box.textContent = '';
  G.prompt.options.forEach((o, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.choice = String(i);
    const n = document.createElement('i'); n.textContent = String(i + 1);
    const t = document.createElement('span'); t.textContent = o.text;
    b.append(n, t); b.addEventListener('click', () => answerRadio(i)); box.append(b);
  });
  $('pwRadio').classList.remove('hidden');
  if (G.demo) setTimeout(() => answerRadio(G.prompt?.answerIndex ?? 0), 1400);
}
function answerRadio(i) {
  if (!G.prompt || G.promptAnswered) return;
  G.promptAnswered = true;
  const g = gradeAnswer(G.prompt, i);
  const latency = (performance.now() - G.promptShownAt) / 1000;
  const btns = [...$('pwRadioOpts').querySelectorAll('button')];
  btns.forEach((b, j) => {
    b.disabled = true;
    if (j === G.prompt.answerIndex) b.classList.add('right');
    else if (j === i) b.classList.add('wrong');
    if (j === G.prompt.answerIndex || j === i) { const sm = document.createElement('small'); sm.textContent = G.prompt.options[j].why; b.children[1].append(sm); }
  });
  Sim.answerRadio(G.lap, { choice: i === null || i === undefined || i < 0 ? null : i, correct: g.correct, latencySec: +latency.toFixed(1) });
  const close = () => { $('pwRadio').classList.add('hidden'); G.prompt = null; G.last = performance.now(); };
  if (G.hold.fast) close(); else setTimeout(close, 1300);
}

// ---------- debrief
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
function resultLine(lap, sc) {
  const td = lap.td;
  if (lap.result === 'landed' && td) return `Landed RWY ${Sim.runwayNumber(lap.cfg.runwayHeading)} · ${td.u.toLocaleString()} ft past the threshold · ${-td.vs} fpm · ${td.ias.toFixed(0)} KT`;
  return { goAround: 'Go-around', offRunway: 'Off-runway landing', overrun: 'Ran off the end of the runway', leftPattern: 'Left the pattern', timeout: 'Timed out' }[lap.result] || 'Lap ended';
}
function endLap() {
  G.running = false; document.body.classList.remove('pw-flying');
  const sc = scoreLap(G.lap); G.lastScore = sc;
  const store = loadStore(); let isBest = false;
  if (!G.demo) {
    const rec = { score: sc.overall, at: new Date().toISOString(), runway: Sim.runwayNumber(G.cfg.runwayHeading), wind: windText(G.cfg.wind), side: G.cfg.side, mode: G.cfg.mode };
    store.recent = [rec, ...(Array.isArray(store.recent) ? store.recent : [])].slice(0, 10);
    if (!store.best || sc.overall > store.best.score) { store.best = rec; isBest = true; }
    saveStore(store); renderBest();
  }
  const card = el('div', 'db-card'); card.dataset.score = String(sc.overall);
  const top = el('div', 'db-top');
  const ring = el('div', 'db-ring' + (sc.overall < 55 ? ' low' : sc.overall < 75 ? ' mid' : '')); ring.style.setProperty('--p', String(sc.overall));
  ring.append(el('b', '', String(sc.overall)), el('small', '', 'SCORE'));
  const meta = el('div');
  const ttl = el('div', 'eyebrow', `Lap debrief${G.demo ? ' · demo lap (not saved)' : ''}`); ttl.id = 'pwDbTitle';
  meta.append(ttl, el('div', 'db-grade', sc.grade), el('div', 'db-result', resultLine(G.lap, sc)),
    el('div', 'db-result', `RWY ${Sim.runwayNumber(G.cfg.runwayHeading)} · ${G.cfg.side.toUpperCase()} TRAFFIC · TPA ${G.cfg.tpaAgl} FT AGL · WIND ${windText(G.cfg.wind)} · ${G.cfg.mode === 'towered' ? 'TOWERED' : 'CTAF'}`));
  if (isBest) meta.append(el('span', 'db-new', 'NEW BEST'));
  top.append(ring, meta);
  const rows = el('div', 'db-rows');
  for (const k of Object.keys(WEIGHTS)) {
    const v = sc.breakdown[k]; const row = el('div', 'db-row'); row.dataset.cat = k;
    const bar = el('div', 'bar'); const fill = el('i', v === null ? '' : v < 55 ? 'low' : v < 75 ? 'mid' : ''); fill.style.width = `${v ?? 0}%`; bar.append(fill);
    row.append(el('span', '', `${CATEGORY_LABELS[k].toUpperCase()} · ${WEIGHTS[k]}%`), bar, el('b', v === null ? 'na' : '', v === null ? 'N/A' : String(v)));
    rows.append(row);
  }
  card.append(top, rows);
  card.append(el('div', 'db-sec', `ACS weak spots · ${ACS_DOC} Private Pilot — Airplane`));
  if (sc.weakSpots.length) {
    const ul = el('ul', 'db-acs');
    for (const w of sc.weakSpots) {
      const li = el('li'); li.dataset.code = w.code;
      li.append(el('span', 'code', w.code), el('span', 'task', w.taskTitle), el('q', '', w.standard));
      const rs = el('ul'); for (const r of w.reasons) rs.append(el('li', '', r)); li.append(rs); ul.append(li);
    }
    card.append(ul);
  } else card.append(el('div', 'db-clean', 'No weak spots this lap — every graded item met its ACS tolerance.'));
  const act = el('div', 'db-act');
  const again = el('button', 'btn primary', 'Fly another lap ▸'); again.type = 'button'; again.id = 'pwAgain'; again.addEventListener('click', () => startLap());
  const setup = el('button', 'btn', 'Change setup'); setup.type = 'button'; setup.addEventListener('click', () => { $('pwDebrief').classList.add('hidden'); $('pwSetup').scrollIntoView({ behavior: 'smooth' }); });
  const demo = el('button', 'btn ghost', 'Watch a demo lap'); demo.type = 'button'; demo.addEventListener('click', () => startLap({ demo: true }));
  act.append(again, setup, demo); card.append(act);
  card.append(el('div', 'db-foot', 'Practice score from a simplified flight model — it is not logged to your logbook and is not an instructor evaluation. Best scores stay in this browser.'));
  const d = $('pwDebrief'); d.textContent = ''; d.append(card); d.classList.remove('hidden');
  d.parentElement.classList.add('db-open');
  again.focus({ preventScroll: true }); d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------- coach + HUD
function coach(lap) {
  const c = lap.cfg, tpa = c.tpaAgl.toLocaleString();
  switch (lap.leg) {
    case 'TAKEOFF': return `Full power. Keep the centerline. Rotate at ${c.vr} KT (↑ / W), then climb at Vy ${c.vy} KT.`;
    case 'UPWIND': return `Climb at ${c.vy} KT on the extended centerline (crab into the wind). Turn crosswind past the departure end within 300 ft of ${tpa} ft.`;
    case 'CROSSWIND': return `Level off at ${tpa} ft, power 2 (cruise). Roll out on downwind about 0.6 NM from the runway.`;
    case 'DOWNWIND': return lap.flags.abeam ? 'Abeam the numbers: power 3, flaps 10°, ~500 fpm descent. Turn base when the threshold is about 45° behind you.'
      : `Hold ${tpa} ft and ${c.vPattern} KT, 0.5–0.7 NM out (green band). Make your midfield call.`;
    case 'BASE': return 'Flaps 25°, 70 KT. Lead the turn to final — with a tailwind on base you will overshoot.';
    case 'FINAL': return `Flaps 40°, ${c.vApp} KT. Crab to hold the centerline, aim at the white bars. Flare ~15 ft, Z / X rudder to de-crab.`;
    default: return 'Touchdown — idle power, brake, hold the centerline.';
  }
}
function setInst(id, text, cls = '') { const n = $(id); n.textContent = text; n.className = cls; }
function hud() {
  const lap = G.lap; if (!lap) return;
  const c = lap.cfg;
  const tgtIas = lap.leg === 'UPWIND' || lap.leg === 'TAKEOFF' ? [c.vy - 5, c.vy + 10] : lap.leg === 'FINAL' ? [c.vApp - 5, c.vApp + 10] : lap.leg === 'BASE' ? [65, 80] : [c.vPattern - 10, c.vPattern + 10];
  const vst = Sim.stallSpeed(lap.flaps, lap.bank);
  setInst('iIas', lap.ias.toFixed(0), lap.airborne && lap.ias < vst + 5 ? 'bad' : lap.ias >= tgtIas[0] && lap.ias <= tgtIas[1] ? 'ok' : 'caut');
  const altOk = lap.leg === 'DOWNWIND' && !lap.flags.abeam ? Math.abs(lap.alt - c.tpaAgl) <= 100 : true;
  setInst('iAlt', Math.round(lap.alt).toLocaleString(), lap.leg === 'DOWNWIND' && !lap.flags.abeam ? (altOk ? 'ok' : 'caut') : '');
  $('iAltT').textContent = `TPA ${c.tpaAgl.toLocaleString()} AGL`;
  setInst('iVs', (lap.vs >= 0 ? '+' : '') + Math.round(lap.vs / 10) * 10, Math.abs(lap.vs) > 1000 ? 'caut' : '');
  setInst('iHdg', String(Math.round(lap.nose ?? lap.hdg) % 360 || 360).padStart(3, '0'));
  $('iTrk').textContent = `TRK ${String(Math.round(lap.track) % 360 || 360).padStart(3, '0')} · GS ${lap.gs.toFixed(0)}`;
  setInst('iCrab', `${lap.crab >= 0 ? 'R' : 'L'}${Math.abs(lap.crab).toFixed(0)}°`, Math.abs(lap.crab) > 15 ? 'caut' : '');
  $('iSlip').textContent = `RUDDER ${lap.slip >= 0 ? 'R' : 'L'}${Math.abs(lap.slip || 0).toFixed(0)}° · BANK ${Math.abs(lap.bank).toFixed(0)}°`;
  const w = lap.windNow || { dir: c.wind.dir, kt: c.wind.speed };
  $('iWind').textContent = windText({ dir: w.dir, speed: w.kt, gust: 0 });
  const comp = Sim.windComponents(w.dir, w.kt, c.runwayHeading);
  $('iWindC').textContent = `RWY ${Sim.runwayNumber(c.runwayHeading)} · ${comp.head >= 0 ? 'H' : 'T'}${Math.abs(comp.head).toFixed(0)} X${Math.abs(comp.cross).toFixed(0)}`;
  setInst('iThr', `${Math.round(lap.throttle * 100)}%`);
  $('iThrBar').style.width = `${Math.round(lap.throttle * 100)}%`;
  setInst('iFlaps', Sim.MODEL.FLAP_LABEL[lap.flaps]);
  const ann = $('iAnn'); ann.textContent = '';
  const add = (t, cls = '') => ann.append(el('span', cls, t));
  if (lap.stalled) add('STALL'); else if (lap.airborne && lap.stallWarn) add('STALL WARN');
  if (Math.abs(lap.bank) > 30) add('BANK', 'caut');
  if (lap.flaps > 0 && lap.ias > c.vfe) add('FLAP OVSPD');
  if (lap.airborne && lap.leg === 'FINAL' && lap.alt < 300 && lap.flaps < 2) add('CONFIG', 'caut');
  if (G.demo) add('DEMO', 'caut');
  const legs = $('pwLegs'); legs.textContent = '';
  const cur = LEG_ORDER.indexOf(lap.leg);
  for (const [i, L] of LEG_ORDER.entries()) legs.append(el('span', i < cur ? 'done' : i === cur ? 'on' : '', Sim.LEG_LABELS[L].toUpperCase()));
  $('pwCoach').textContent = lap.done ? 'Lap complete.' : coach(lap);
}

// ---------- canvas
const cv = $('pwCanvas'); const ctx = cv.getContext('2d');
function view(lap) {
  const c = lap.cfg, g = Sim.patternGeometry(c), s = g.s;
  const W = cv.width, H = cv.height;
  // landscape canvases lay the runway left→right; portrait (phones) point it up the screen
  const rot = W > H * 1.15 ? Math.PI / 2 : 0;
  const uMin = g.baseU - 4200, uMax = g.crosswindU + 2600;
  const vA = s * (g.spacingMaxFt + 2400), vB = -s * 2400;
  const vMin = Math.min(vA, vB), vMax = Math.max(vA, vB);
  const k = (rot ? Math.min(W / (uMax - uMin), H / (vMax - vMin)) : Math.min(W / (vMax - vMin), H / (uMax - uMin))) * 0.96;
  const cx = W / 2, cy = H / 2, um = (uMin + uMax) / 2, vm = (vMin + vMax) / 2;
  const sr = Math.sin(rot), cr = Math.cos(rot);
  const P = (u, v) => [cx + (u - um) * k * sr + (v - vm) * k * cr, cy - (u - um) * k * cr + (v - vm) * k * sr];
  return { k, P, g, c, s, rot };
}
function draw() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const lap = G.lap || Sim.createLap(readConfig());
  const V = view(lap); const { P, k, g, c, s, rot } = V; const px = dpr;
  // background: sectional-style dark chart with grid and soft terrain
  const bg = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#0a1a33'); bg.addColorStop(1, '#030812');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(120,160,255,.07)'; ctx.lineWidth = 1;
  const step = 0.25 * Sim.NM_FT * k;
  for (let x = (W / 2) % step; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = (H / 2) % step; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(52,245,160,.06)';
  for (let i = 0; i < 6; i++) { const [x, y] = P(-6000 + i * 2900, (i % 2 ? 1 : -1) * 6500); ctx.beginPath(); ctx.ellipse(x, y, (1800 + i * 300) * k, (1100 + i * 200) * k, i, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y, (1100 + i * 200) * k, (600 + i * 120) * k, i, 0, Math.PI * 2); ctx.stroke(); }
  // 1 NM ring (dashed magenta, sectional style)
  const [rx, ry] = P(c.runwayLengthFt / 2, 0);
  ctx.setLineDash([6 * px, 6 * px]); ctx.strokeStyle = 'rgba(244,114,208,.28)'; ctx.lineWidth = 1.5 * px;
  ctx.beginPath(); ctx.arc(rx, ry, Sim.NM_FT * k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  // downwind spacing band (0.5–0.7 NM)
  const b1 = P(g.crosswindU, s * g.spacingMinFt), b2 = P(g.baseU, s * g.spacingMaxFt);
  ctx.fillStyle = 'rgba(52,245,160,.07)'; ctx.fillRect(Math.min(b1[0], b2[0]), Math.min(b1[1], b2[1]), Math.abs(b2[0] - b1[0]), Math.abs(b2[1] - b1[1]));
  // extended centerline
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.setLineDash([10 * px, 10 * px]); ctx.lineWidth = 1 * px;
  let a = P(g.baseU - 4000, 0), bb = P(g.crosswindU + 2000, 0); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...bb); ctx.stroke(); ctx.setLineDash([]);
  // ideal pattern ghost
  const pts = [[c.runwayLengthFt, 0], [g.crosswindU, 0], [g.crosswindU, s * g.downwindOffsetFt], [g.baseU, s * g.downwindOffsetFt], [g.baseU, 0], [0, 0]];
  ctx.strokeStyle = 'rgba(34,211,238,.55)'; ctx.lineWidth = 2 * px; ctx.setLineDash([8 * px, 7 * px]);
  ctx.beginPath(); pts.forEach(([u, v], i) => { const [x, y] = P(u, v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = `800 ${10 * px}px ui-monospace,Menlo,monospace`; ctx.fillStyle = 'rgba(34,211,238,.75)'; ctx.textAlign = 'center';
  const lbl = (t, u, v) => { const [x, y] = P(u, v); ctx.fillText(t, x, y); };
  lbl('UPWIND', g.crosswindU - 1100, -s * 700); lbl('CROSSWIND', g.crosswindU + 700, s * g.downwindOffsetFt / 2);
  lbl('DOWNWIND', c.runwayLengthFt * 0.55, s * (g.downwindOffsetFt + 700)); lbl('BASE', g.baseU - 700, s * g.downwindOffsetFt / 2); lbl('FINAL', g.baseU / 2, -s * 700);
  // abeam marker + midfield marker
  const ab = P(0, s * g.downwindOffsetFt); ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(ab[0], ab[1], 4 * px, 0, Math.PI * 2); ctx.fill();
  lbl('ABEAM', 0, s * (g.downwindOffsetFt - 900));
  const mf = P(c.runwayLengthFt / 2, s * g.downwindOffsetFt); ctx.fillStyle = 'rgba(251,191,36,.8)'; ctx.fillRect(mf[0] - 3 * px, mf[1] - 3 * px, 6 * px, 6 * px);
  lbl('MIDFIELD', c.runwayLengthFt / 2, s * (g.downwindOffsetFt - 1100));
  ctx.fillStyle = 'rgba(34,211,238,.75)';
  // runway (width exaggerated to stay visible), drawn in a local frame pointing up the screen then rotated
  const wpx = Math.max(10 * px, c.runwayWidthFt * k * 2.2), Lp = c.runwayLengthFt * k;
  const t0 = P(0, 0);
  ctx.save(); ctx.translate(t0[0], t0[1]); ctx.rotate(rot);
  ctx.fillStyle = '#2b3240'; ctx.fillRect(-wpx / 2, -Lp, wpx, Lp);
  ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1 * px; ctx.strokeRect(-wpx / 2, -Lp, wpx, Lp);
  ctx.strokeStyle = '#fff'; ctx.setLineDash([6 * px, 6 * px]); ctx.beginPath(); ctx.moveTo(0, -8 * px); ctx.lineTo(0, -Lp + 8 * px); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(251,191,36,.4)'; ctx.fillRect(-wpx / 2, -g.tdzToFt * k, wpx, (g.tdzToFt - g.tdzFromFt) * k); // touchdown zone: aim point → +400 ft
  ctx.fillStyle = '#fff'; ctx.fillRect(-wpx / 2 + 1 * px, -g.tdzFromFt * k - 2 * px, wpx / 3, 4 * px); ctx.fillRect(wpx / 6 - 1 * px, -g.tdzFromFt * k - 2 * px, wpx / 3, 4 * px);
  ctx.fillRect(-wpx / 2, -2 * px, wpx, 2 * px); ctx.fillRect(-wpx / 2, -Lp, wpx, 2 * px);
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = `900 ${12 * px}px ui-monospace,Menlo,monospace`; ctx.textAlign = 'center';
  let q = P(-420, 0); ctx.fillText(Sim.runwayNumber(c.runwayHeading), q[0], q[1] + 4 * px);
  q = P(c.runwayLengthFt + 420, 0); ctx.fillText(Sim.runwayNumber(c.runwayHeading + 180), q[0], q[1] + 4 * px);
  // trail
  if (G.trail.length > 1) {
    ctx.lineWidth = 2.5 * px;
    for (let i = 1; i < G.trail.length; i++) { const p0 = G.trail[i - 1], p1 = G.trail[i]; ctx.strokeStyle = LEG_COLORS[p1.leg] || '#fff'; ctx.beginPath(); ctx.moveTo(...P(p0.u, p0.v)); ctx.lineTo(...P(p1.u, p1.v)); ctx.stroke(); }
  }
  // aircraft: nose orientation, ground-track vector (magenta)
  const [ax, ay] = P(lap.u, lap.v);
  const rel = Sim.wrap180((lap.nose ?? lap.hdg) - c.runwayHeading) * Sim.DEG + rot;
  const trel = Sim.wrap180(lap.track - c.runwayHeading) * Sim.DEG + rot;
  const len = Math.max(30 * px, lap.gs * Sim.KT_TO_FPS * 20 * k);
  ctx.strokeStyle = '#f472d0'; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.sin(trel) * len, ay - Math.cos(trel) * len); ctx.stroke();
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(rel); const sz = 13 * px;
  ctx.shadowColor = 'rgba(34,211,238,.9)'; ctx.shadowBlur = 12 * px; ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.moveTo(0, -sz); ctx.lineTo(sz * 0.16, -sz * 0.45); ctx.lineTo(sz, -sz * 0.15 + lap.bank / 60 * sz * 0.2); ctx.lineTo(sz, sz * 0.05); ctx.lineTo(sz * 0.16, -sz * 0.05);
  ctx.lineTo(sz * 0.12, sz * 0.62); ctx.lineTo(sz * 0.45, sz * 0.8); ctx.lineTo(sz * 0.45, sz * 0.95); ctx.lineTo(0, sz * 0.85); ctx.lineTo(-sz * 0.45, sz * 0.95); ctx.lineTo(-sz * 0.45, sz * 0.8);
  ctx.lineTo(-sz * 0.12, sz * 0.62); ctx.lineTo(-sz * 0.16, -sz * 0.05); ctx.lineTo(-sz, sz * 0.05); ctx.lineTo(-sz, -sz * 0.15 - lap.bank / 60 * sz * 0.2); ctx.lineTo(-sz * 0.16, -sz * 0.45); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = `800 ${10 * px}px ui-monospace,Menlo,monospace`; ctx.textAlign = 'left'; ctx.fillStyle = '#e6edf7';
  ctx.fillText(`${Math.round(lap.alt).toLocaleString()} FT  ${lap.ias.toFixed(0)} KT`, ax + 16 * px, ay - 10 * px);
  // wind arrow (top-right) + north arrow + scale bar
  const wx = W - 58 * px, wy = 78 * px, w = lap.windNow || { dir: c.wind.dir, kt: c.wind.speed };
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1 * px; ctx.beginPath(); ctx.arc(wx, wy, 26 * px, 0, Math.PI * 2); ctx.stroke();
  if (w.kt > 0.5 && w.dir !== null) {
    const to = (w.dir + 180 - c.runwayHeading) * Sim.DEG + rot; const L2 = 22 * px;
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3 * px; ctx.beginPath(); ctx.moveTo(wx - Math.sin(to) * L2, wy + Math.cos(to) * L2); ctx.lineTo(wx + Math.sin(to) * L2, wy - Math.cos(to) * L2); ctx.stroke();
    ctx.fillStyle = '#22d3ee'; ctx.save(); ctx.translate(wx + Math.sin(to) * L2, wy - Math.cos(to) * L2); ctx.rotate(to); ctx.beginPath(); ctx.moveTo(0, -6 * px); ctx.lineTo(5 * px, 4 * px); ctx.lineTo(-5 * px, 4 * px); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.textAlign = 'center'; ctx.fillStyle = '#e6edf7'; ctx.fillText(windText({ dir: w.dir, speed: w.kt }), wx, wy + 42 * px);
  const nr = (-c.runwayHeading) * Sim.DEG + rot; ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText('N', wx + Math.sin(nr) * 34 * px, wy - Math.cos(nr) * 34 * px + 4 * px);
  const sb = 0.5 * Sim.NM_FT * k, sy = (rot ? 58 : 92) * px; ctx.strokeStyle = '#e6edf7'; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.moveTo(16 * px, sy); ctx.lineTo(16 * px + sb, sy); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillText('0.5 NM', 16 * px, sy - 6 * px);
}

// ---------- loop
function frame(ts) {
  const dt = Math.min(0.1, (ts - (G.last || ts)) / 1000); G.last = ts;
  try {
    if (G.running && !G.paused && G.lap && !G.lap.radio.pending && !G.prompt) {
      G.acc += dt * G.speed;
      while (G.acc >= DT) { simStep(); G.acc -= DT; if (G.lap.radio.pending || G.lap.done) { G.acc = 0; break; } }
      afterStep();
    }
    if (G.prompt && !G.promptAnswered) {
      const left = Math.max(0, 1 - (performance.now() - G.promptShownAt) / 1000 / RADIO_SECONDS);
      $('pwRadioTimer').style.width = `${(left * 100).toFixed(1)}%`;
      if (left <= 0) answerRadio(null);
    }
    draw(); hud();
  } catch (err) { G.errors.push(String(err && err.stack || err)); console.error(err); }
  requestAnimationFrame(frame);
}

// ---------- input wiring
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);
window.addEventListener('keydown', (e) => {
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (G.prompt && !G.promptAnswered && /^Digit[1-4]$/.test(e.code)) { answerRadio(Number(e.code.slice(5)) - 1); e.preventDefault(); return; }
  if (!G.running) { if (e.code === 'Enter') { startLap(); e.preventDefault(); } return; }
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  G.keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyF') G.tap.push('flapsDown');
  else if (e.code === 'KeyR') G.tap.push('flapsUp');
  else if (e.code === 'KeyG') G.tap.push('goAround');
  else if (e.code === 'KeyP' || e.code === 'Space') togglePause();
  else if (/^Digit[1-4]$/.test(e.code)) G.tap.push('thr:' + [1, 0.75, 0.45, 0][Number(e.code.slice(5)) - 1]);
});
window.addEventListener('keyup', (e) => G.keys.delete(e.code));
window.addEventListener('blur', () => { G.keys.clear(); for (const k of Object.keys(G.hold)) G.hold[k] = 0; });
function togglePause() { if (!G.running) return; G.paused = !G.paused; $('pwPaused').classList.toggle('hidden', !G.paused); }
for (const b of document.querySelectorAll('[data-hold]')) {
  const [k, v] = b.dataset.hold.split(':');
  const on = (e) => { e.preventDefault(); G.hold[k] = Number(v); b.classList.add('on'); b.setPointerCapture?.(e.pointerId); };
  const off = () => { G.hold[k] = 0; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
for (const b of document.querySelectorAll('[data-tap]')) b.addEventListener('click', () => { if (b.dataset.tap === 'pause') togglePause(); else if (G.running) G.tap.push(b.dataset.tap); });
$('pwStartBtn').addEventListener('click', () => startLap());
$('pwDemoBtn').addEventListener('click', () => startLap({ demo: true }));
for (const id of ['pwRunway', 'pwEnd', 'pwSide', 'pwTpa', 'pwMode', 'pwWind', 'pwStart']) $(id).addEventListener('change', () => { if (!G.running) G.lap = null; updateWindLine(); });
$('pwSpeed').addEventListener('change', () => { G.speed = Number($('pwSpeed').value) || 2; });
$('pwLive').addEventListener('change', () => { if ($('pwLive').checked) loadLiveWind(); else updateWindLine(); });
$('pwIcao').addEventListener('change', () => { if ($('pwLive').checked) loadLiveWind(); });

// nav clock (the shared chrome's inline clock script is not allowed under this page's CSP)
const clock = document.getElementById('clock');
if (clock) {
  const tz = clock.dataset.tz || undefined;
  const tick = () => { try { clock.textContent = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' }).format(new Date()); } catch { clock.textContent = new Date().toISOString().slice(11, 19) + ' Z'; } };
  tick(); setInterval(tick, 1000);
}

// test / automation handle (read-mostly; drives the same code paths as the UI)
window.__patternWork = Object.freeze({
  // autoDrive: automation only (tests/screenshots) — the demo autopilot flies a normal, saved lap.
  start: (opts = {}) => startLap(opts),
  fastForward: (sec) => fastForward(sec),
  answer: (i) => answerRadio(i),
  setFast: (on) => { G.hold.fast = !!on; },
  state: () => G.lap && { leg: G.lap.leg, t: G.lap.t, done: G.lap.done, result: G.lap.result, pending: G.lap.radio.pending?.id || null, alt: G.lap.alt, ias: G.lap.ias, u: G.lap.u, abeam: !!G.lap.flags.abeam, asked: G.lap.radio.asked.length, prompt: !!G.prompt },
  promptAnswer: () => (G.prompt ? G.prompt.answerIndex : null),
  lastScore: () => G.lastScore || null,
  errors: () => G.errors.slice(),
  storeKey: STORE_KEY,
});

renderBest(); updateWindLine();
requestAnimationFrame(frame);
