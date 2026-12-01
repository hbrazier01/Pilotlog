/**
 * Regenerates the Ramp Rush screenshots in docs/ramp-rush/ (and an optional extra copy dir from argv[2]).
 * Usage: node scripts/ramp-rush-shots.mjs [extraOutDir]   — needs puppeteer's Chrome. Fails if any page error.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

const out = path.resolve('docs/ramp-rush'); fs.mkdirSync(out, { recursive: true });
const extra = process.argv[2] ? path.resolve(process.argv[2]) : null; if (extra) fs.mkdirSync(extra, { recursive: true });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = express(); app.use('/js', express.static(path.resolve('public/js')));
registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrs-')), readEntries: () => [], escapeHtml: esc });
const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
let failures = 0;
async function open(vp, q = '') {
  const page = await browser.newPage(); await page.setViewport(vp);
  page.errs = []; page.on('pageerror', (e) => page.errs.push(String(e))); page.on('console', (m) => m.type() === 'error' && page.errs.push(m.text()));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) page.errs.push('external request: ' + r.url()); });
  await page.goto(`${base}/cockpit/ramp-rush${q}`, { waitUntil: 'networkidle0' });
  return page;
}
async function snap(page, name, { el = null, full = false } = {}) {
  await new Promise((r) => setTimeout(r, 200));
  const file = `${out}/${name}.png`;
  if (el) await (await page.$(el)).screenshot({ path: file }); else await page.screenshot({ path: file, fullPage: full });
  if (extra) fs.copyFileSync(file, `${extra}/${name}.png`);
  const errs = [...page.errs, ...(await page.evaluate(() => window.__rampRush.errors()))];
  if (errs.length) failures++;
  console.log(file, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
}
const DESKTOP = { width: 1440, height: 1000 }, MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

// 1. desktop active ramp: demo shift in the Peak Push (busiest moment of seed 3)
let p = await open(DESKTOP);
await p.evaluate(() => { const w = window.__rampRush; w.start({ demo: true, seed: 3 }); w.fastForward(146); w.setPaused(true); });
await p.evaluate(() => { document.getElementById('rrPaused').classList.add('hidden'); document.getElementById('rrToast').classList.add('hidden'); });
await snap(p, 'ramprush-desktop-active');
await p.close();

// 2. service / fuel action: Jet-A truck on a light jet, GPU plugged in, then a 100LL-into-jet attempt → safety stop
p = await open(DESKTOP);
await p.evaluate(() => {
  const w = window.__rampRush; w.start({ seed: 21 }); w.setPaused(true);
  const s = w.spawn({ type: 'single', quick: false, badTicket: false }); w.select(s); w.act('marshal', s, 'GA2');
  const j = w.spawn({ type: 'lightjet', quick: true, badTicket: true }); w.act('marshal', j, 'J2');
  const t = w.spawn({ type: 'turboprop', quick: false, badTicket: false }); w.act('marshal', t, 'J4');
  w.fastForward(3.2); w.act('chock', j); w.act('chock', s); w.act('chock', t); w.fastForward(1.6);
  w.act('fuel', j, 'JET-A'); w.act('gpu', j); w.act('fuel', s, '100LL'); w.fastForward(3);
  w.select(t); w.act('fuel', t, '100LL');
});
await p.evaluate(() => document.getElementById('rrPaused').classList.add('hidden'));
await snap(p, 'ramprush-fuel-safety-stop');
await p.close();

// 3. mobile view mid-shift
p = await open(MOBILE);
await p.evaluate(() => { const w = window.__rampRush; w.start({ demo: true, seed: 3 }); w.fastForward(64); w.setPaused(true); document.getElementById('rrPaused').classList.add('hidden'); document.querySelector('.rr-stage').scrollIntoView({ block: 'start' }); });
await snap(p, 'ramprush-mobile');
await p.close();

// 4. end-of-shift debrief (a full 2-minute demo shift)
p = await open(DESKTOP);
await p.evaluate(() => { const w = window.__rampRush; w.start({ demo: true, seed: 42, length: 'short' }); w.fastForward(130); });
await snap(p, 'ramprush-debrief', { el: '.rr-canvas-wrap' });
await p.close();

await browser.close(); srv.close();
if (failures) { console.error(`${failures} screenshot(s) had page errors`); process.exit(1); }
