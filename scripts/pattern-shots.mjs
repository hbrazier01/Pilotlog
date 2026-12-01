// Local-only: serves /play/pattern-work with a stub context (no database, no network beyond 127.0.0.1; live wind
// stays off so nothing calls aviationweather.gov) and saves desktop flight, radio prompt, mobile and debrief shots.
// Usage: OUT_DIR=/path node scripts/pattern-shots.mjs
import express from 'express';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const out = process.env.OUT_DIR || '.'; fs.mkdirSync(out, { recursive: true });

const app = express(); app.use(express.json());
app.use('/js', express.static(path.resolve('public/js')));
const loadContext = async () => ({ demo: true, entries: [], user: { name: 'JORDAN P.', initials: 'JP', role: 'PRIVATE PILOT STUDENT', sample: true, account: { signedIn: false } }, settings: { homeAirport: '', timeZone: 'America/Denver' } });
registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pattern-')), readEntries: () => [], escapeHtml: esc, accounts: { loadContext } });
const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const base = `http://127.0.0.1:${srv.address().port}`;
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1440, height: 1000, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
let failures = 0;
async function open(vp) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(vp);
  page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e))); page.on('console', (m) => m.type() === 'error' && page.errs.push(m.text() + ' ' + (m.location()?.url || '')));
  page.on('request', (r) => { if (!r.url().startsWith(base)) page.errs.push('external request: ' + r.url()); });
  await page.goto(`${base}/play/pattern-work`, { waitUntil: 'networkidle0' });
  return page;
}
async function snap(page, name, { full = false, el = null } = {}) {
  await new Promise((r) => setTimeout(r, 250));
  const file = `${out}/${name}.png`;
  if (el) await (await page.$(el)).screenshot({ path: file }); else await page.screenshot({ path: file, fullPage: full });
  const errs = [...page.errs, ...(await page.evaluate(() => window.__patternWork.errors()))];
  if (errs.length) failures++;
  console.log(file, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
}
const pick = (sel, v) => async (page) => page.select(sel, v);

// 1. desktop active flight: crosswind preset, flown to late downwind
let p = await open(DESKTOP);
await pick('#pwWind', '260/12/0')(p);
await p.evaluate(async () => {
  const w = window.__patternWork; await w.start({ autoDrive: true }); w.setFast(true); let n = 0;
  while (n++ < 4000 && !w.state().done && !(w.state().leg === 'DOWNWIND' && w.state().u < 2500)) { w.fastForward(0.5); if (w.state().pending) w.answer(w.promptAnswer()); }
  w.setFast(false);
});
await snap(p, 'pattern-desktop-flight');
await p.close();

// 2. radio prompt (midfield downwind, CTAF)
p = await open(DESKTOP);
await p.evaluate(async () => { await window.__patternWork.start({ autoDrive: true }); window.__patternWork.fastForward(600); });
await snap(p, 'pattern-radio-prompt');
await p.close();

// 3. mobile view in flight (final approach)
p = await open(MOBILE);
await pick('#pwWind', '300/15/22')(p);
await p.evaluate(async () => { const w = window.__patternWork; await w.start({ autoDrive: true }); w.setFast(true); let n = 0; while (w.state().leg !== 'FINAL' && n++ < 2000 && !w.state().done) { w.fastForward(0.5); if (w.state().pending) w.answer(w.promptAnswer()); } w.fastForward(20); w.setFast(false); });
await p.evaluate(() => document.getElementById('pwCanvas').scrollIntoView({ block: 'start' }));
await snap(p, 'pattern-mobile');
await p.close();

// 4. post-lap debrief: gusty crosswind, right traffic, one wrong radio answer
p = await open(DESKTOP);
await pick('#pwWind', '300/15/22')(p); await pick('#pwSide', 'right')(p);
await p.evaluate(async () => {
  const w = window.__patternWork; await w.start({ autoDrive: true }); w.setFast(true); let wrong = true, n = 0;
  while (!w.state().done && n++ < 400) {
    w.fastForward(5);
    if (w.state().pending) { const opts = [...document.querySelectorAll('#pwRadioOpts button')]; const bad = opts.findIndex((b) => /please advise|^\d?Roger/.test(b.textContent)); w.answer(wrong && bad >= 0 ? bad : w.promptAnswer()); wrong = false; }
  }
});
await new Promise((r) => setTimeout(r, 400));
await snap(p, 'pattern-debrief', { el: '.pw-canvas-wrap' });
await p.close();

await browser.close(); srv.close();
if (failures) { console.error(`${failures} screenshot(s) had page errors`); process.exit(1); }
