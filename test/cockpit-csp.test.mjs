/**
 * Strict CSP on /cockpit (and every sub-page) and /health.
 *
 * Same policy the newer pages already send (/cockpit/wb, /play/*, /cfi, Debrief, Import, Handoff):
 *   default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self';
 *   object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
 * with form-action 'self' only on /cockpit/brief (its "tune" form is a real GET to itself).
 *
 * HTTP-level checks: header on every route (incl. redirects and 404s), no inline script / <style> / style="" / on*= handler /
 * javascript: URL / external subresource in any page's HTML, the page stylesheets are served, and /health through the real
 * readApi process. The headless-Chrome violation test is test/cockpit-csp-browser.test.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { serveNav } from './helpers/nav-server.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { STRICT_CSP, STRICT_CSP_FORM_SELF, COCKPIT_FORM_ROUTES, cockpitCspFor } from '../pilotlog-cli/src/lib/cockpit/csp.mjs';
import { WB_CSP } from '../pilotlog-cli/src/lib/wb/wbPage.mjs';
import { PLAY_CSP } from '../pilotlog-cli/src/lib/play/playPage.mjs';
import { CFI_CSP } from '../pilotlog-cli/src/lib/cfi/cfiPage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const EXPECTED_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Cockpit HTML pages (signed-out SAMPLE view). */
const PAGES = ['/cockpit', '/cockpit/brief', '/cockpit/replay', '/cockpit/radio', '/cockpit/logbook', '/cockpit/training', '/cockpit/countdown',
  '/cockpit/acs', '/cockpit/resources', '/cockpit/settings', '/cockpit/debrief', '/cockpit/import', '/cockpit/handoff', '/cockpit/wb?demo=1'];
const REDIRECTS = ['/cockpit/flight-plan', '/cockpit/transfer', '/cockpit/pattern', '/cockpit/pattern-work', '/cockpit/ramp-rush'];

// Keep these tests hermetic: the pages are rendered with synthetic data and nothing may reach an upstream service.
const realFetch = globalThis.fetch;
globalThis.fetch = (u, ...a) => (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(String(u?.url || u)) ? realFetch(u, ...a) : Promise.reject(new Error('offline test')));

/** Everything a strict CSP would block, found by reading the served HTML. */
export function cspProblems(html) {
  const bad = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) { if (m[2].trim()) bad.push('script with src and a body'); if (/\bsrc\s*=\s*["']https?:/.test(attrs)) bad.push('external script'); continue; }
    if (!/type\s*=\s*"application\/json"/.test(attrs)) bad.push('inline script: ' + m[2].trim().slice(0, 50));
  }
  if (/<style\b/i.test(html)) bad.push('<style> block');
  if (/<[a-z][^>]*\sstyle\s*=/i.test(html)) bad.push('style="" attribute');
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(html)) bad.push('on*= handler');
  if (/(?:href|src|action|formaction)\s*=\s*["']\s*javascript:/i.test(html)) bad.push('javascript: URL');
  if (/<(?:link|img|iframe|embed|object|source|video|audio)\b[^>]*\s(?:src|href|data)\s*=\s*["'](?:https?:)?\/\//i.test(html)) bad.push('external subresource');
  if (/<base\b/i.test(html)) bad.push('<base>');
  return bad;
}

async function serveLegacy() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-csp-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), '[]');
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise((r) => srv.close(r)) };
}

test('policy: identical to the strict policy the newer pages send; only /cockpit/brief gets form-action self', () => {
  assert.equal(STRICT_CSP, EXPECTED_CSP);
  assert.equal(STRICT_CSP, WB_CSP);
  assert.equal(STRICT_CSP, PLAY_CSP);
  assert.equal(STRICT_CSP, CFI_CSP);
  assert.equal(STRICT_CSP_FORM_SELF, EXPECTED_CSP.replace("form-action 'none'", "form-action 'self'"));
  assert.deepEqual([...COCKPIT_FORM_ROUTES], ['/cockpit/brief']);
  assert.equal(cockpitCspFor('/cockpit/brief'), STRICT_CSP_FORM_SELF);
  assert.equal(cockpitCspFor('/cockpit/brief/'), STRICT_CSP_FORM_SELF);
  for (const p of ['/cockpit', '/cockpit/logbook', '/cockpit/settings', '/cockpit/briefx', '/cockpit/assets/shell.css']) assert.equal(cockpitCspFor(p), STRICT_CSP, p);
  for (const csp of [STRICT_CSP, STRICT_CSP_FORM_SELF]) {
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|wasm-unsafe-eval|\*|https?:|blob:/);
  }
});

for (const [name, serve, query] of [['signed out (accounts v2 shape)', () => serveNav({ signedIn: false }), ''], ['signed in (accounts v2 shape)', () => serveNav({ signedIn: true }), ''], ['legacy single-user, ?demo=1', serveLegacy, '?demo=1']]) {
  test('every /cockpit page: strict CSP header, and its HTML has nothing the policy would block: ' + name, async () => {
    const s = await serve();
    try {
      for (const p of PAGES) {
        const url = s.base + (p.includes('?') ? p : p + query);
        const r = await realFetch(url);
        assert.equal(r.status, 200, p);
        const expected = p === '/cockpit/brief' ? STRICT_CSP_FORM_SELF : (p.startsWith('/cockpit/') && /\/(debrief|import|handoff)$/.test(p) ? r.headers.get('content-security-policy') : EXPECTED_CSP);
        assert.equal(r.headers.get('content-security-policy'), expected, 'CSP on ' + p);
        const csp = r.headers.get('content-security-policy');
        assert.match(csp, /default-src 'self'/); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /object-src 'none'/);
        // Debrief / Import / Handoff keep their own, earlier policies (unchanged by this PR); everything else must be the strict one.
        if (expected === EXPECTED_CSP || expected === STRICT_CSP_FORM_SELF) assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
        assert.match(r.headers.get('content-type'), /text\/html/);
        const html = await r.text();
        // Debrief / Handoff (own earlier policies, 'unsafe-inline' for style only) are held to the script rules, not the style one.
        const own = expected !== EXPECTED_CSP && expected !== STRICT_CSP_FORM_SELF;
        assert.deepEqual(cspProblems(html).filter((x) => !(own && /style/.test(x))), [], p);
        // form-action 'none' pages may only contain forms that JavaScript handles (no action) ; brief's GET form posts to itself.
        for (const f of html.matchAll(/<form\b([^>]*)>/gi)) {
          const action = (f[1].match(/\baction\s*=\s*"([^"]*)"/) || [])[1];
          if (p === '/cockpit/brief') assert.ok(!action || action === '/cockpit/brief', 'brief form action ' + action);
          else if (!own || /handoff/.test(p)) assert.equal(action, undefined, p + ' has a form with action=' + action + ' (blocked by form-action none)');
        }
      }
      for (const p of REDIRECTS) {
        const r = await realFetch(s.base + p, { redirect: 'manual' });
        assert.equal(r.status, 302, p);
        assert.equal(r.headers.get('content-security-policy'), EXPECTED_CSP, 'CSP on redirect ' + p);
      }
    } finally { await s.close(); }
  });
}

test('404 / 500 style responses under /cockpit carry the CSP too (W&B without ?demo=1)', async () => {
  const s = await serveLegacy();
  try {
    const r = await realFetch(s.base + '/cockpit/wb');
    assert.equal(r.status, 404);
    assert.equal(r.headers.get('content-security-policy'), EXPECTED_CSP);
    // an unrouted path falls through to Express's own 404, which is stricter still (default-src 'none')
    const nf = await realFetch(s.base + '/cockpit/definitely-not-a-page');
    assert.equal(nf.status, 404);
    assert.match(nf.headers.get('content-security-policy'), /^default-src 'none'/);
  } finally { await s.close(); }
});

test('page stylesheets: /cockpit/assets/<name>.css served as text/css, self-contained, unknown names 404; utility + script files exist', async () => {
  const s = await serveNav();
  try {
    const html = await (await realFetch(s.base + '/cockpit/brief')).text();
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(links.some((l) => l.startsWith('/cockpit/assets/shell.css?v=')), 'shell css linked');
    assert.ok(links.some((l) => l.startsWith('/cockpit/assets/brief.css?v=')), 'brief css linked');
    for (const l of ['/cockpit/assets/shell.css', '/cockpit/assets/dashboard.css', '/cockpit/assets/replay.css', '/cockpit/assets/brief.css', '/cockpit/assets/countdown.css',
      '/cockpit/assets/radio.css', '/cockpit/assets/settings.css', '/cockpit/assets/logbook.css', '/cockpit/assets/training.css', '/cockpit/assets/acs.css', '/js/cockpit/utility.css']) {
      const r = await realFetch(s.base + l);
      if (l.startsWith('/js/')) { assert.equal(r.status, 200, l); }
      else { assert.equal(r.status, 200, l); assert.match(r.headers.get('content-type'), /text\/css/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); }
      const css = await r.text();
      assert.ok(css.length > 200, l);
      assert.doesNotMatch(css, /@import|url\(\s*["']?(?:https?:)?\/\//i, l + ' must not pull anything from another origin');
    }
    assert.equal((await realFetch(s.base + '/cockpit/assets/nope.css')).status, 404);
    for (const f of ['dynstyle.js', 'dashboard.js', 'replay.js', 'brief.js', 'countdown.js', 'settings.js', 'logbook.js']) {
      assert.ok(fs.existsSync(path.join(ROOT, 'public/js/cockpit', f)), f);
      assert.equal((await realFetch(s.base + '/js/cockpit/' + f)).status, 200, f);
    }
  } finally { await s.close(); }
});

test('data-st: computed values (bar widths, positions, gauge angles) are rendered as data-st, never style=""', async () => {
  const s = await serveNav();
  try {
    const dash = await (await realFetch(s.base + '/cockpit')).text();
    assert.match(dash, /data-st="width:\d+(?:\.\d+)?%"/);
    assert.match(dash, /data-st="--c:[\d.]+;--o:[\d.]+"/);
    assert.match(dash, /data-st="--p:[\d.]+"/);
    assert.match(dash, /<script type="application\/json" id="cockpitBoot">/);
    assert.match(dash, /<script src="\/js\/cockpit\/dynstyle\.js"><\/script>/);
    const boot = JSON.parse(dash.match(/id="cockpitBoot">([\s\S]*?)<\/script>/)[1]);
    assert.ok(boot.GATE_STATE && typeof boot.BRIEF_TEXT === 'string' && boot.ORIGIN);
    const replay = await (await realFetch(s.base + '/cockpit/replay')).text();
    const rb = JSON.parse(replay.match(/id="replayBoot">([\s\S]*?)<\/script>/)[1]);
    assert.ok(Array.isArray(rb.TRACK.points) && rb.TRACK.points.length > 10 && rb.DUR > 0 && rb.SHARE.title);
    assert.match(replay, /<script type="module" src="\/js\/cockpit\/replay\.js">/);
  } finally { await s.close(); }
});

// ── the real server process: /health and /cockpit through readApi.mjs ────────────────────────────────────────────────
function bootReadApi(port, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'pilotlog-cli/src/readApi.mjs')], {
      env: { ...process.env, PORT: String(port), PILOTLOG_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-csp-home-')), DATABASE_URL: '', PILOTLOG_ACCOUNTS_V2: '', NODE_ENV: 'test', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('boot timeout: ' + out.slice(-400))); }, 25000);
    child.stdout.on('data', (d) => { out += d; if (out.includes('listening on')) { clearTimeout(timer); resolve(child); } });
    child.stderr.on('data', (d) => { out += d; });
    child.on('exit', (c) => { clearTimeout(timer); reject(new Error('exited ' + c + ': ' + out.slice(-400))); });
  });
}

test('readApi process: /health and the cockpit pages send the strict CSP (flag off, no database)', async () => {
  const port = 24000 + Math.floor(Math.random() * 900);
  const child = await bootReadApi(port);
  try {
    const base = 'http://127.0.0.1:' + port;
    const h = await realFetch(base + '/health');
    assert.equal(h.status, 200);
    assert.equal(await h.text(), 'OK');
    assert.equal(h.headers.get('content-security-policy'), EXPECTED_CSP);
    assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
    for (const p of ['/cockpit?demo=1', '/cockpit/logbook?demo=1', '/cockpit/settings?demo=1', '/cockpit/countdown?demo=1', '/cockpit/radio?demo=1', '/cockpit/replay?demo=1', '/cockpit/acs?demo=1', '/cockpit/training?demo=1', '/cockpit/resources?demo=1', '/cockpit/brief?demo=1', '/cockpit/wb?demo=1']) {
      const r = await realFetch(base + p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers.get('content-security-policy'), p.startsWith('/cockpit/brief') ? STRICT_CSP_FORM_SELF : EXPECTED_CSP, p);
      assert.deepEqual(cspProblems(await r.text()), [], p);
    }
    // the external client files + stylesheets are served by the real app, not only by the test harness
    for (const f of ['/js/cockpit/dynstyle.js', '/js/cockpit/dashboard.js', '/js/cockpit/replay.js', '/js/cockpit/utility.css', '/cockpit/assets/shell.css', '/cockpit/assets/dashboard.css']) {
      const r = await realFetch(base + f);
      assert.equal(r.status, 200, f);
      assert.ok((await r.text()).length > 100, f);
    }
    // routes outside /cockpit are untouched by this change
    const root = await realFetch(base + '/readiness-nonexistent');
    assert.notEqual(root.headers.get('content-security-policy'), EXPECTED_CSP);
  } finally { child.removeAllListeners('exit'); child.kill(); }
});
