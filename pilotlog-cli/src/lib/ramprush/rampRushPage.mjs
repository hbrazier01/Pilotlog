/**
 * Ramp Rush (GET /play/ramp-rush): an FBO line-service arcade game.
 *
 * Static markup + external modules (/js/ramprush/*.js) and external stylesheets (/play/chrome.css,
 * /js/ramprush/ramprush.css), served under a strict CSP with no inline script and no inline style. Signed-in and
 * signed-out visitors can both play; best scores stay in this browser's localStorage under an opaque per-student
 * key and never reach the server. No database access.
 */
import crypto from 'node:crypto';
import { renderNav, demoQ } from '../cockpit/chrome.mjs';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const RAMP_RUSH_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const RAMP_RUSH_HEADERS = Object.freeze({
  'Content-Security-Policy': RAMP_RUSH_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
});

export function rampRushScope(ctx = {}) {
  const account = ctx.user?.account;
  if (ctx.demo || (account && !account.signedIn)) return 'sample';
  if (account?.studentId) return 's' + crypto.createHash('sha256').update('pilotlog.ramprush:' + account.studentId).digest('hex').slice(0, 20);
  return 'local';
}

/** JSON for a <script type="application/json"> data island: no character can close the tag. */
export function jsonIsland(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function renderRampRushPage(esc, ctx = {}) {
  const data = { scope: rampRushScope(ctx), signedIn: !!ctx.user?.account?.signedIn, demo: !!ctx.demo };
  const q = demoQ(ctx.demo, ctx.user);
  const spotBtns = ['GA1', 'GA2', 'GA3', 'GA4', 'J1', 'J2', 'J3', 'J4']
    .map((id, i) => `<button type="button" class="rr-spot" data-spot="${id}" title="Marshal to ${id} (key ${i + 1})">${id}<small>${i + 1}</small></button>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Ramp Rush — PilotLog</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="/play/chrome.css">
<link rel="stylesheet" href="/js/ramprush/ramprush.css">
</head><body class="rr">
<div class="page">
${renderNav(esc, { active: 'play', demo: ctx.demo, user: ctx.user, timeZone: ctx.settings?.timeZone || '' })}
<section class="glass rr-head">
  <div>
    <div class="eyebrow">Arcade · FBO ramp game</div>
    <h1 class="rr-title">RAMP RUSH</h1>
    <p class="rr-sub">Marshal, chock, fuel with the <b>right truck</b>, plug the GPU, push back, and get every airplane off the blocks before its slot closes. Jet-A into a piston or 100LL into a turbine is a <b>safety stop</b> — three strikes or a major incident ends the shift. Arcade game, not line-service training or certification.</p>
    <a class="play-back" href="/play${q}">← Back to arcade</a>
  </div>
  <div class="rr-best" aria-live="polite"><span class="eyebrow">Best shift</span><b id="rrBestScore">—</b><span class="dim" id="rrBestMeta">Work a shift to set one</span></div>
</section>

<section class="glass rr-setup" aria-label="Shift setup">
  <label>Shift<select id="rrLength"><option value="standard" selected>Ramp Shift · 3 min</option><option value="short">Short Shift · 2 min</option></select></label>
  <div class="rr-go"><button class="btn" type="button" id="rrStartBtn">Start shift ▸</button><button class="btn ghost" type="button" id="rrDemoBtn" title="Watch a lead line tech work a shift">Demo shift</button></div>
  <div class="rr-ctl"><button class="btn ghost sm" type="button" id="rrViewBtn" aria-pressed="true" title="Toggle 2.5D Tower Cam / 2D Tactical (V)">2.5D Tower</button><button class="btn ghost sm" type="button" id="rrRetroBtn" aria-pressed="false" title="Toggle Retro Dither / CRT look (D)">CRT Dither</button><button class="btn ghost sm" type="button" id="rrSpeedBtn" aria-pressed="false" title="Speed (X)">1×</button><button class="btn ghost sm" type="button" id="rrPauseBtn" aria-pressed="false" title="Pause (Space / P)">❚❚ Pause</button></div>
</section>

<section class="rr-stage">
  <div class="rr-canvas-wrap glass">
    <div class="rr-hud mono" aria-label="Shift status">
      <span class="rr-wave" id="rrWave">READY</span>
      <span>TIME <b id="rrTime">3:00</b></span>
      <span>SCORE <b id="rrScore">0</b></span>
      <span>COMBO <b id="rrCombo">×0</b></span>
      <span class="rr-strikes" id="rrStrikes" aria-label="Safety strikes"><i></i><i></i><i></i></span>
    </div>
    <canvas id="rrCanvas" role="img" aria-label="FBO ramp in 2.5D Tower Cam or 2D Tactical view with hangars, control tower, parking spots, fuel trucks, GPU cart and tug"></canvas>
    <div class="rr-toast hidden" id="rrToast" role="alert"></div>
    <div class="rr-paused hidden" id="rrPaused">PAUSED · Space to resume</div>
    <div class="rr-debrief hidden" id="rrDebrief" role="dialog" aria-modal="true" aria-labelledby="rrDbTitle"></div>
  </div>
  <aside class="rr-panel glass" aria-label="Dispatch">
    <div class="eyebrow">Arrivals &amp; ramp</div>
    <div class="rr-list" id="rrList" aria-live="polite"><p class="dim">Start a shift — traffic will call inbound.</p></div>
    <div class="rr-card" id="rrCard" aria-live="polite">
      <div class="rr-card-h"><b id="rrSelCall">—</b><span id="rrSelType" class="dim"></span></div>
      <div class="rr-tickets mono"><span>TICKET <b id="rrSelTicket">—</b></span><span>PLACARD <b id="rrSelPlacard">—</b></span></div>
      <div class="rr-svc mono" id="rrSelSvc"></div>
      <div class="rr-hint mono" id="rrSelHint">Select an aircraft (tap it or Tab).</div>
      <div class="rr-spots" id="rrSpots" aria-label="Marshal to spot">${spotBtns}</div>
      <div class="rr-actions">
        <button type="button" data-act="chock" title="Chocks &amp; cones (C)">Chocks &amp; cones <kbd>C</kbd></button>
        <button type="button" data-act="fuel100" class="g100" title="Fuel with the 100LL truck (F)">⛽ 100LL truck <kbd>F</kbd></button>
        <button type="button" data-act="fuelJet" class="gjet" title="Fuel with the Jet-A truck (J)">⛽ JET-A truck <kbd>J</kbd></button>
        <button type="button" data-act="gpu" title="Connect / disconnect GPU (G)">⚡ GPU <kbd>G</kbd></button>
        <button type="button" data-act="release" class="rel" title="Release / pushback (R)">Release ▸ <kbd>R</kbd></button>
      </div>
    </div>
    <details class="rr-keys"><summary>Controls</summary><ul class="mono">
      <li><b>Tap</b> aircraft to select · tap a spot to marshal</li><li><b>Tab / N</b> next aircraft · <b>1–8</b> spot (queued)</li>
      <li><b>C</b> chocks · <b>F</b> 100LL · <b>J</b> Jet-A · <b>G</b> GPU · <b>R</b> release</li><li><b>Space</b> pause · <b>X</b> 1×/2× · <b>V</b> 2.5D/2D · <b>D</b> CRT</li></ul></details>
    <div class="rr-log mono" id="rrLog" aria-label="Ramp radio log"></div>
  </aside>
</section>
</div>
<script type="application/json" id="rampRushData">${jsonIsland(data)}</script>
<script type="module" src="/js/play/clock.js"></script>
<script type="module" src="/js/ramprush/game.js"></script>
</body></html>`;
}
