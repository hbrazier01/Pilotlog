/**
 * Pattern Work (GET /play/pattern-work): a traffic-pattern aviation mini-game.
 *
 * The page is static markup + external modules (/js/pattern/*.js) and external stylesheets
 * (/play/chrome.css, /js/pattern/pattern.css), so it runs under a strict CSP with no inline script
 * and no inline style. Signed-in and signed-out visitors can both play; best scores live in this browser's
 * localStorage under an opaque per-student key and never reach the server.
 */
import crypto from 'node:crypto';
import { renderNav, demoQ } from '../cockpit/chrome.mjs';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const PATTERN_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const PATTERN_HEADERS = Object.freeze({
  'Content-Security-Policy': PATTERN_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
});

export function patternScope(ctx = {}) {
  const account = ctx.user?.account;
  if (ctx.demo || (account && !account.signedIn)) return 'sample';
  if (account?.studentId) return 's' + crypto.createHash('sha256').update('pilotlog.pattern:' + account.studentId).digest('hex').slice(0, 20);
  return 'local';
}

/** JSON for a <script type="application/json"> data island: no character can close the tag. */
export function jsonIsland(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const RUNWAY_PAIRS = Array.from({ length: 18 }, (_, i) => { const a = i + 1; return `${String(a).padStart(2, '0')}/${String(a + 18).padStart(2, '0')}`; });

export function renderPatternPage(esc, ctx = {}) {
  const home = /^[A-Z0-9]{3,4}$/.test(String(ctx.settings?.homeAirport || '')) ? ctx.settings.homeAirport : '';
  const data = { scope: patternScope(ctx), signedIn: !!ctx.user?.account?.signedIn, demo: !!ctx.demo, homeAirport: home };
  const q = demoQ(ctx.demo, ctx.user);
  const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Pattern Work — PilotLog</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="/play/chrome.css">
<link rel="stylesheet" href="/js/pattern/pattern.css">
</head><body class="pw">
<div class="page">
${renderNav(esc, { active: 'play', demo: ctx.demo, user: ctx.user, timeZone: ctx.settings?.timeZone || '' })}
<section class="glass pw-head">
  <div>
    <div class="eyebrow">Arcade · traffic pattern game</div>
    <h1 class="pw-title">PATTERN WORK</h1>
    <p class="pw-sub">Fly a full closed pattern — upwind, crosswind, downwind, base, final — and land in the touchdown zone. Scored on altitude, spacing, airspeed, radio calls and touchdown. Aviation mini-game only, not flight training or a substitute for instruction.</p>
    <a class="play-back" href="/play${q}">← Back to arcade</a>
  </div>
  <div class="pw-best" id="pwBest" aria-live="polite"><span class="eyebrow">Best lap</span><b id="pwBestScore">—</b><span class="dim" id="pwBestMeta">Fly a lap to set one</span></div>
</section>

<section class="glass pw-setup" id="pwSetup" aria-label="Lap setup">
  <label>Runway<select id="pwRunway">${RUNWAY_PAIRS.map((p) => opt(p, p, p === '17/35')).join('')}</select></label>
  <label>Active end<select id="pwEnd">${opt('auto', 'Into the wind', true)}${opt('a', 'Lower number', false)}${opt('b', 'Higher number', false)}</select></label>
  <label>Traffic<select id="pwSide">${opt('left', 'Left', true)}${opt('right', 'Right', false)}</select></label>
  <label>Pattern alt<select id="pwTpa">${opt('800', '800 ft AGL', false)}${opt('1000', '1,000 ft AGL', true)}${opt('1200', '1,200 ft AGL', false)}</select></label>
  <label>Airport<select id="pwMode">${opt('ctaf', 'Non-towered (CTAF)', true)}${opt('towered', 'Towered', false)}</select></label>
  <label>Wind<select id="pwWind">
    ${opt('320/10/0', 'Preset · 320° at 10 KT', true)}${opt('0/0/0', 'Calm', false)}${opt('260/12/0', 'Preset · 260° at 12 KT', false)}
    ${opt('300/15/22', 'Preset · 300° at 15 G22', false)}${opt('170/8/0', 'Preset · 170° at 8 KT', false)}</select></label>
  <label class="pw-live"><span><input type="checkbox" id="pwLive"> Live wind (METAR)</span><input id="pwIcao" maxlength="4" autocomplete="off" spellcheck="false" placeholder="ICAO" value="${esc(home)}" aria-label="ICAO airport code"></label>
  <label>Start<select id="pwStart">${opt('runway', 'Takeoff roll', true)}${opt('upwind', 'Airborne on upwind', false)}</select></label>
  <label>Sim speed<select id="pwSpeed">${opt('1', '1×', false)}${opt('2', '2×', true)}${opt('4', '4×', false)}</select></label>
  <div class="pw-go"><button class="btn" type="button" id="pwStartBtn">Start lap ▸</button><button class="btn ghost" type="button" id="pwDemoBtn" title="Watch the trainer fly a textbook lap">Demo lap</button></div>
  <div class="pw-windline mono" id="pwWindLine" aria-live="polite"></div>
</section>

<section class="pw-stage" id="pwStage">
  <div class="pw-canvas-wrap glass">
    <canvas id="pwCanvas" aria-label="Top-down traffic pattern view" role="img"></canvas>
    <div class="pw-legs mono" id="pwLegs" aria-label="Pattern legs"></div>
    <div class="pw-coach" id="pwCoach" aria-live="polite">Set up your lap and press Start.</div>
    <div class="pw-pause hidden" id="pwPaused">PAUSED · press P to resume</div>
    <div class="pw-radio hidden" id="pwRadio" role="dialog" aria-modal="true" aria-labelledby="pwRadioTitle">
      <div class="pw-radio-card">
        <div class="pw-radio-head"><span class="pw-freq mono" id="pwRadioFreq">CTAF</span><span class="eyebrow" id="pwRadioTitle">Radio call</span></div>
        <p id="pwRadioSit"></p>
        <div class="pw-radio-opts" id="pwRadioOpts"></div>
        <div class="pw-timer"><i id="pwRadioTimer"></i></div>
        <div class="dim mono pw-radio-hint">Keys 1–3 · sim paused</div>
      </div>
    </div>
    <div class="pw-debrief hidden" id="pwDebrief" role="dialog" aria-modal="true" aria-labelledby="pwDbTitle"></div>
  </div>
  <aside class="pw-panel glass" aria-label="Instruments">
    <div class="pw-inst"><span>IAS</span><b id="iIas">—</b><em>KT</em></div>
    <div class="pw-inst"><span>ALT</span><b id="iAlt">—</b><em id="iAltT">FT AGL</em></div>
    <div class="pw-inst"><span>VSI</span><b id="iVs">—</b><em>FPM</em></div>
    <div class="pw-inst"><span>HDG</span><b id="iHdg">—</b><em id="iTrk">TRK —</em></div>
    <div class="pw-inst"><span>CRAB</span><b id="iCrab">—</b><em id="iSlip">RUDDER 0°</em></div>
    <div class="pw-inst"><span>WIND</span><b id="iWind">—</b><em id="iWindC">—</em></div>
    <div class="pw-inst"><span>POWER</span><b id="iThr">—</b><em><i class="pw-bar"><i id="iThrBar"></i></i></em></div>
    <div class="pw-inst"><span>FLAPS</span><b id="iFlaps">UP</b><em>GEAR FIXED · DOWN</em></div>
    <div class="pw-ann mono" id="iAnn"></div>
    <details class="pw-keys"><summary>Controls</summary>
      <ul class="mono">
        <li><b>← → / A D</b> bank</li><li><b>↑ ↓ / W S</b> pitch</li><li><b>Q / E</b> power − / +</li>
        <li><b>1 2 3 4</b> power full · cruise · descent · idle</li><li><b>F / R</b> flaps down / up</li>
        <li><b>Z / X</b> rudder (de-crab)</li><li><b>G</b> go around</li><li><b>P</b> pause</li>
      </ul></details>
  </aside>
</section>

<section class="pw-touch" id="pwTouch" aria-label="Touch controls">
  <div class="pw-pad"><button type="button" data-hold="roll:-1" aria-label="Bank left">◀</button><button type="button" data-hold="pitch:1" aria-label="Pitch up">▲</button><button type="button" data-hold="pitch:-1" aria-label="Pitch down">▼</button><button type="button" data-hold="roll:1" aria-label="Bank right">▶</button></div>
  <div class="pw-pad"><button type="button" data-hold="thr:-1" aria-label="Power down">PWR−</button><button type="button" data-hold="thr:1" aria-label="Power up">PWR+</button><button type="button" data-tap="flapsDown" aria-label="Flaps down">FLAP▼</button><button type="button" data-tap="flapsUp" aria-label="Flaps up">FLAP▲</button></div>
  <div class="pw-pad"><button type="button" data-hold="yaw:-1" aria-label="Left rudder">RUD◀</button><button type="button" data-hold="yaw:1" aria-label="Right rudder">RUD▶</button><button type="button" data-tap="goAround" class="ga" aria-label="Go around">G/A</button><button type="button" data-tap="pause" aria-label="Pause">❚❚</button></div>
</section>
</div>
<script type="application/json" id="patternData">${jsonIsland(data)}</script>
<script type="module" src="/js/play/clock.js"></script>
<script type="module" src="/js/pattern/game.js"></script>
</body></html>`;
}
