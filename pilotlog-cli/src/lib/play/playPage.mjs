/**
 * Play hub (GET /play): aviation mini-games, clearly separated from logbook and flight training.
 *
 * Static markup + external stylesheets (/play/chrome.css, /js/play/play.css) and /js/play/clock.js,
 * so the page runs under a strict CSP with no inline script and no inline style. Signed-in and
 * signed-out visitors can both open the hub and launch any of the games. No database access.
 */
import { renderNav, demoQ } from '../cockpit/chrome.mjs';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const PLAY_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const PLAY_HEADERS = Object.freeze({
  'Content-Security-Policy': PLAY_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
});

export function renderPlayHub(esc, ctx = {}) {
  const q = demoQ(ctx.demo, ctx.user);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Play — PilotLog Arcade</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="/play/chrome.css">
<link rel="stylesheet" href="/js/play/play.css">
</head><body class="play">
<div class="page">
${renderNav(esc, { active: 'play', demo: ctx.demo, user: ctx.user, timeZone: ctx.settings?.timeZone || '' })}
<section class="glass play-hero">
  <div class="eyebrow">PilotLog arcade</div>
  <h1 class="play-title">PLAY</h1>
  <p class="play-lead">Aviation mini-games. Not flight training, not a syllabus, and not a substitute for instruction or certification.</p>
  <a class="play-back" href="/cockpit${q}">← Back to PilotLog</a>
</section>
<section class="play-grid" aria-label="Games">
  <article class="glass play-card">
    <div class="eyebrow">Traffic pattern</div>
    <h2>PATTERN WORK</h2>
    <p>Fly a closed pattern — upwind, crosswind, downwind, base, final — and land in the touchdown zone. Scored on altitude, spacing, airspeed, radio calls and touchdown.</p>
    <a class="btn" href="/play/pattern-work${q}" data-play-pattern>Launch Pattern Work ▸</a>
  </article>
  <article class="glass play-card">
    <div class="eyebrow">FBO line service</div>
    <h2>RAMP RUSH</h2>
    <p>Marshal arrivals into GA or jet spots, chock and cone them, fuel with the right truck, plug the GPU, and turn every aircraft before its slot closes.</p>
    <a class="btn" href="/play/ramp-rush${q}" data-play-ramp>Launch Ramp Rush ▸</a>
  </article>
  <article class="glass play-card">
    <div class="eyebrow">One-tap flight path</div>
    <h2>AMBER VECTOR</h2>
    <p>One tap is all you get. Stay on the flight path, hit the beacons, and fight through storms for max distance.</p>
    <a class="btn" href="https://ambervector.digitalaviationpool.com" target="_blank" rel="noopener noreferrer" data-play-amber>Launch Amber Vector ↗</a>
  </article>
</section>
</div>
<script type="module" src="/js/play/clock.js"></script>
</body></html>`;
}
