/**
 * Headless-Chrome CSP test for every /cockpit page: loads each page with synthetic data (SAMPLE / demo, signed out and signed in,
 * and a legacy single-user server with a synthetic logbook) at desktop and 390px mobile, and asserts ZERO CSP violations
 * (securitypolicyviolation events + "Refused to ..." console lines), no console errors, no uncaught errors, and that the page
 * rendered. Also exercises the interactive paths that create markup or navigate after load (3D toggle, radio grading, brief form,
 * logbook form, countdown/ACS controls, Replay share card). Terrain/imagery tiles are answered locally; no upstream service is used.
 * Skipped when no Chrome is installed (CI sets PUPPETEER_SKIP_DOWNLOAD).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { serveNav } from './helpers/nav-server.mjs';
import { auditPage } from './helpers/csp-audit.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

let puppeteer = null, chrome = '';
try { puppeteer = (await import('puppeteer')).default; chrome = puppeteer.executablePath(); } catch { /* not installed */ }
const haveChrome = !!chrome && fs.existsSync(chrome);
const skip = haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const realFetch = globalThis.fetch;
globalThis.fetch = (u, ...a) => (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(String(u?.url || u)) ? realFetch(u, ...a) : Promise.reject(new Error('offline test')));

const PAGES = ['/cockpit', '/cockpit/brief', '/cockpit/replay', '/cockpit/radio', '/cockpit/logbook', '/cockpit/training', '/cockpit/countdown',
  '/cockpit/acs', '/cockpit/resources', '/cockpit/settings', '/cockpit/debrief', '/cockpit/import', '/cockpit/handoff', '/cockpit/wb?demo=1'];
const SIZES = [['desktop', 1280, 800], ['mobile', 390, 844]];

/** Synthetic (SAMPLE) logbook for the legacy server: no real names, no real tail numbers. */
const SAMPLE_ENTRIES = [
  { id: 'e1', date: '2026-10-01', from: 'KXXX', to: 'KXXX', aircraftId: 'N0SAMPLE', totalTime: 1.2, dual: 1.2, solo: 0, night: 0, remarks: 'SAMPLE pattern work' },
  { id: 'e2', date: '2026-10-08', from: 'KXXX', to: 'KXXX', aircraftId: 'N0SAMPLE', totalTime: 1.0, dual: 0.5, solo: 0.5, night: 0, remarks: 'SAMPLE solo' },
  { id: 'e3', date: '2026-10-15', from: 'KXXX', to: 'KYYY', aircraftId: 'N0SAMPLE', totalTime: 2.1, dual: 2.1, solo: 0, night: 0.4, remarks: 'SAMPLE cross-country' },
];
async function serveLegacy({ entries = SAMPLE_ENTRIES } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cspb-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify(entries));
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => entries, escapeHtml: esc, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise((r) => srv.close(r)) };
}
const launch = () => puppeteer.launch({ args: ['--no-sandbox'] });
const clean = (r, label) => {
  assert.equal(r.status, 200, label + ' status');
  assert.ok(r.csp.includes("script-src 'self'") && r.csp.includes("object-src 'none'"), label + ' has the CSP header');
  assert.deepEqual(r.violations, [], label + ' CSP violations');
  assert.deepEqual(r.consoleErrors, [], label + ' console errors');
  assert.deepEqual(r.pageErrors, [], label + ' page errors');
  assert.ok(r.bodyLen > 80, label + ' rendered');
};

for (const [name, serve, suffix] of [
  ['signed out (SAMPLE, accounts v2)', () => serveNav({ signedIn: false }), ''],
  ['signed in (accounts v2)', () => serveNav({ signedIn: true }), ''],
  ['legacy single-user, ?demo=1', serveLegacy, '?demo=1'],
]) {
  test('no CSP violations / console errors on any /cockpit page, desktop + 390px: ' + name, { skip, timeout: 280000 }, async () => {
    const s = await serve(); const browser = await launch(); let n = 0;
    try {
      for (const [label, w, h] of SIZES) {
        for (const p of PAGES) {
          const r = await auditPage(browser, s.base + (p.includes('?') ? p : p + suffix), { width: w, height: h });
          try {
            clean(r, name + ' ' + label + ' ' + p);
            // computed values reached the DOM through the CSSOM (data-st consumed), nothing left pending
            const pending = await r.page.evaluate(() => document.querySelectorAll('[data-st]').length);
            assert.equal(pending, 0, p + ' data-st still pending');
            n++;
          } finally { await r.close(); }
        }
      }
    } finally { await browser.close(); await s.close(); }
    assert.equal(n, SIZES.length * PAGES.length);
  });
}

test('legacy single-user with a synthetic logbook (no ?demo): Logbook, Dashboard, Countdown, Settings render clean', { skip, timeout: 200000 }, async () => {
  const s = await serveLegacy(); const browser = await launch();
  try {
    for (const p of ['/cockpit/logbook', '/cockpit', '/cockpit/countdown', '/cockpit/settings', '/cockpit/acs']) {
      const r = await auditPage(browser, s.base + p, { width: 390, height: 844 });
      try {
        clean(r, 'legacy ' + p); // weather is offline here (hermetic), the pages degrade without violating the policy
      } finally { await r.close(); }
    }
  } finally { await browser.close(); await s.close(); }
});

test('interactions that build markup or navigate after load stay inside the policy', { skip, timeout: 240000 }, async () => {
  const s = await serveNav({ signedIn: false }); const legacy = await serveLegacy(); const browser = await launch();
  try {
    // Dashboard: the 3D opt-in loads three.js + terrain tiles from this origin only.
    let r = await auditPage(browser, s.base + '/cockpit', { interact: async (page) => {
      await page.click('#view3d'); await new Promise((x) => setTimeout(x, 2500)); await page.click('#viewJourney');
    } });
    try { assert.deepEqual(r.violations, [], 'dashboard 3D toggle'); assert.deepEqual(r.pageErrors, []); } finally { await r.close(); }

    // Radio: pick a scenario, send a readback; the grade card is built with innerHTML (computed ring colour via data-st).
    r = await auditPage(browser, s.base + '/cockpit/radio', { interact: async (page) => {
      await page.waitForSelector('.sc');
      await page.click('#ptt').catch(() => {});
      await page.type('#sayIn', 'Sample Cessna one two three, ready for departure, runway one seven left');
      await page.click('#sayForm button[type=submit]');
      await new Promise((x) => setTimeout(x, 800));
    } });
    try {
      assert.deepEqual(r.violations, [], 'radio grading'); assert.deepEqual(r.pageErrors, []);
      const ring = await r.page.evaluate(() => { const e = document.querySelector('#grade .ring'); return e ? { p: e.style.getPropertyValue('--p'), left: document.querySelectorAll('[data-st]').length } : null; });
      assert.ok(ring && ring.p !== '' && ring.left === 0, 'grade ring got its --p through the CSSOM: ' + JSON.stringify(ring));
    } finally { await r.close(); }

    // Pre-Lesson Brief: the GET "tune" form really submits to /cockpit/brief (form-action 'self' on this route only).
    r = await auditPage(browser, legacy.base + '/cockpit/brief?demo=1', { interact: async (page) => {
      await page.evaluate(() => { const f = document.getElementById('tuneForm'); f.querySelector('button[type=submit], button:not([type])').click(); });
      await page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {});
    } });
    try {
      const v = await r.page.evaluate(() => window.__cspViolations || []);
      assert.deepEqual([...r.violations, ...v], [], 'brief tune form'); assert.deepEqual(r.pageErrors, []);
      assert.match(r.page.url(), /\/cockpit\/brief/);
    } finally { await r.close(); }

    // Logbook: the add-flight form is handled by /js/cockpit/logbook.js (fetch to this origin), not a native submit.
    r = await auditPage(browser, legacy.base + '/cockpit/logbook', { interact: async (page) => {
      await page.waitForSelector('#addEntry');
      await page.type('#addEntry [name=date]', '12072026'); await page.type('#addEntry [name=totalTime]', '1.1');
      await page.click('#addEntry button[type=submit]'); await new Promise((x) => setTimeout(x, 1200));
    } });
    try { assert.deepEqual(r.violations, [], 'logbook form'); assert.deepEqual(r.pageErrors, []); } finally { await r.close(); }

    // Replay (SAMPLE track): 3D scene + Share PNG (canvas.toBlob + object URL download).
    r = await auditPage(browser, s.base + '/cockpit/replay', { settleMs: 2500, interact: async (page) => {
      await page.click('#playBtn').catch(() => {}); await page.click('#shareBtn').catch(() => {}); await new Promise((x) => setTimeout(x, 800));
    } });
    try { assert.deepEqual(r.violations, [], 'replay'); assert.deepEqual(r.pageErrors, []); } finally { await r.close(); }
  } finally { await browser.close(); await s.close(); await legacy.close(); }
});
