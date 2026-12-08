/**
 * MoonBit W&B + density altitude spike (GET /cockpit/wb?demo=1).
 *
 * SAMPLE - not for flight planning. Prototype only: generic made-up aircraft data, not FAA-approved,
 * and never a substitute for the aircraft's POH/AFM. The route only answers with ?demo=1 and is not
 * linked from the cockpit nav, so real users never land on it by accident.
 *
 * The math runs in the browser from /js/wb/wbda-kernel.mbt.js, compiled from moonbit/wbda to plain
 * JavaScript (MoonBit JS target), so the page keeps the repo's strict CSP: no inline script or style,
 * no 'unsafe-eval' and no 'wasm-unsafe-eval'.
 */
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const WB_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const WB_HEADERS = Object.freeze({
  'Content-Security-Policy': WB_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
});

export const WB_SAMPLE_LABEL = 'SAMPLE - not for flight planning';

export function renderWbPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#03060f">
<title>W&amp;B + Density Altitude (SAMPLE demo) — PilotLog</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="/play/chrome.css">
<link rel="stylesheet" href="/js/wb/wb.css">
</head><body class="wb">
<div class="page">
<div class="wb-banner" role="note"><strong>${WB_SAMPLE_LABEL}.</strong> Prototype demo with a generic, made-up aircraft. Not FAA-approved and not a replacement for the POH/AFM or an instructor. Do not use it to load or plan a real flight.</div>
<section class="glass wb-head">
  <div class="eyebrow">Prototype · MoonBit spike · demo only</div>
  <h1 class="wb-title">Weight &amp; Balance + Density Altitude</h1>
  <p class="wb-sub">Totals, CG and the envelope check come from a MoonBit kernel compiled to JavaScript. Machine-proven properties are listed in the receipt (docs/moonbit-wb-receipt.md); everything else is tested or not covered.</p>
</section>
<div class="wb-grid">
<section class="glass wb-card" aria-labelledby="wb-load-h">
  <h2 id="wb-load-h">SAMPLE loading <span class="wb-tag">SAMPLE-4S</span></h2>
  <form id="wb-form" class="wb-form" autocomplete="off">
    <div id="wb-stations"></div>
    <label class="wb-row"><span>Usable fuel (gal)</span><input id="wb-fuel" type="number" inputmode="decimal" step="0.1" min="0"></label>
  </form>
  <table class="wb-table" aria-label="Station moments"><thead><tr><th>Station</th><th>Weight lb</th><th>Arm in</th><th>Moment lb-in</th></tr></thead><tbody id="wb-rows"></tbody></table>
  <div id="wb-result" class="wb-result" role="status" aria-live="polite"></div>
  <svg id="wb-chart" class="wb-chart" viewBox="0 0 320 220" role="img" aria-label="SAMPLE CG envelope with the loaded point"></svg>
</section>
<section class="glass wb-card" aria-labelledby="wb-da-h">
  <h2 id="wb-da-h">Density altitude <span class="wb-tag">approximation</span></h2>
  <form id="da-form" class="wb-form" autocomplete="off">
    <label class="wb-row"><span>Field elevation (ft)</span><input id="da-elev" type="number" step="1" value="5000"></label>
    <label class="wb-row"><span>Altimeter (inHg)</span><input id="da-alt" type="number" step="0.01" value="29.92"></label>
    <label class="wb-row"><span>OAT (°C)</span><input id="da-oat" type="number" step="0.1" value="30"></label>
  </form>
  <div id="da-result" class="wb-result" role="status" aria-live="polite"></div>
  <p class="wb-note">PA = elevation + (29.92 − altimeter) × 1000. ISA = 15 °C − 2 °C per 1000 ft of PA. DA ≈ PA + 120 ft × (OAT − ISA). A rule-of-thumb approximation; the POH performance charts govern.</p>
</section>
</div>
<p class="wb-foot">${WB_SAMPLE_LABEL}. Kernel: <span id="wb-kernel">loading…</span></p>
</div>
<script type="module" src="/js/wb/wb-page.js"></script>
</body></html>`;
}
