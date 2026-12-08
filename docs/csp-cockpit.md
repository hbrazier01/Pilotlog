# Strict CSP on /cockpit and /health

Every response under `/cockpit` and `GET /health` sends the same policy the newer pages (`/cockpit/wb`, `/play/*`, `/cfi`) already used:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self';
object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

No `unsafe-inline`, `unsafe-eval` or `wasm-unsafe-eval`. The only variation is `form-action 'self'` on `/cockpit/brief` (its "tune" form is a real GET to itself).
Code: `pilotlog-cli/src/lib/cockpit/csp.mjs` (`cockpitCsp` middleware mounted at `/cockpit`, `healthHeaders`). Pages that set their own policy later
(Debrief, Import, Handoff, W&B, Play, CFI) overwrite the header, as before.

## How pages comply

- **Stylesheets.** No inline `<style>`. The shared shell CSS and each page's CSS are served from `/cockpit/assets/<name>.css?v=<hash>`
  (`registerPageCss` in `lib/cockpit/chrome.mjs`; each page module registers its own).
- **Scripts.** No inline `<script>`. Client code lives in `public/js/cockpit/*.js` (dashboard, replay, brief, countdown, settings, logbook); the clock is
  `/js/play/clock.js`. Server data reaches them through `<script type="application/json" id="...Boot">` islands.
- **`style=""` attributes.** Static ones became classes in `public/js/cockpit/utility.css` (`!important`, to keep the precedence the attributes had).
  Computed ones (bar widths, positions, gauge angles, ring colours) are rendered as `data-st="prop:value;..."` and applied through the CSSOM by
  `/js/cockpit/dynstyle.js` (`style.setProperty` is allowed by `style-src 'self'`; markup built later calls `window.plApplyDataStyles(root)`).
- **Tests.** `test/cockpit-csp.test.mjs` (headers on every route, redirects, 404s, real `readApi` process for `/health`, HTML scan for anything the policy
  blocks) and `test/cockpit-csp-browser.test.mjs` (headless Chrome, zero `securitypolicyviolation` events / console errors, desktop + 390px, signed out / signed in /
  legacy, plus the interactive paths). The browser test is skipped when Chrome is not installed.

## Not covered by this change

- `/cockpit/debrief` and `/cockpit/handoff` keep their own earlier policies, which still allow `style-src 'unsafe-inline'` (they carry `style=""` attributes). Hardening them is a follow-up.
- Pages outside `/cockpit`: `/checkride` (inline script + `onclick`), `/`, `/dashboard`, `/profile` and the other legacy wallet pages, `/account`, `/signin` (own policy).
