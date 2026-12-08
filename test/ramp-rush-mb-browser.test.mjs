/**
 * Ramp Rush MoonBit preview — headless browser smoke test (same script as test/ramp-rush-browser.test.mjs, pointed
 * at /play/ramp-rush-mb and window.__rampRushMb): loads the preview under its real strict CSP, services an
 * aircraft end to end with clicks + keyboard, triggers a misfuel safety stop, marshals by tapping the canvas, runs
 * to the debrief, plays a demo shift, checks the mobile layout + touch on the canvas, and asserts zero console
 * errors, CSP violations or off-origin requests. Skipped when no Chrome is installed (CI sets
 * PUPPETEER_SKIP_DOWNLOAD); locally PUPPETEER_EXECUTABLE_PATH can point at any Chrome.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

let puppeteer = null, chrome = '';
try { puppeteer = (await import('puppeteer')).default; chrome = puppeteer.executablePath(); } catch { /* not installed */ }
const haveChrome = !!chrome && fs.existsSync(chrome);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

test('Ramp Rush MoonBit preview browser smoke: shift, full turn, misfuel strike, canvas marshal, debrief, demo, mobile, zero errors', { skip: haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)', timeout: 120000 }, async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrmbb-')), readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const problems = [];
  const watch = (page) => {
    page.on('pageerror', (e) => problems.push('pageerror: ' + e));
    page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
    page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:')) problems.push('external request: ' + r.url()); });
  };
  const rr = (page, fn, ...args) => page.evaluate(fn, ...args);
  try {
    const page = await browser.newPage(); watch(page);
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(`${base}/play/ramp-rush-mb?demo=1`, { waitUntil: 'networkidle0' });
    assert.equal(await rr(page, () => typeof window.__rampRushMb), 'object', 'MoonBit game module booted under CSP');
    assert.equal(await rr(page, () => window.__rampRushMb.engine), 'moonbit');
    assert.match(await page.$eval('#rrPreview', (e) => e.textContent), /PREVIEW[\s\S]*MoonBit/);
    assert.match(await page.$eval('#rrBuild', (e) => e.textContent), /MoonBit/);

    // 1) start a real shift; the clock runs
    await page.click('#rrStartBtn');
    await new Promise((r) => setTimeout(r, 600));
    let st = await rr(page, () => window.__rampRushMb.state());
    assert.ok(st.t > 0.2 && !st.done, `sim running: t=${st.t}`);
    await rr(page, () => window.__rampRushMb.setPaused(true));

    // 2) service a piston single end to end: spot button click, keyboard chocks, misfuel attempt, right truck, release
    const id = await rr(page, () => { const w = window.__rampRushMb; const id = w.spawn({ type: 'single', quick: false, badTicket: false }); w.select(id); return id; });
    await page.click('#rrSpots [data-spot="GA1"]');
    st = await rr(page, (i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i), id);
    assert.equal(st.phase, 'taxiIn'); assert.equal(st.spot, 'GA1');
    await rr(page, () => window.__rampRushMb.fastForward(3.2));
    await rr(page, () => window.__rampRushMb.setPaused(false));
    await page.keyboard.press('KeyC');
    await rr(page, () => window.__rampRushMb.setPaused(true));
    await rr(page, () => window.__rampRushMb.fastForward(2));
    await rr(page, () => window.__rampRushMb.setPaused(false));
    await page.click('.rr-actions [data-act="fuelJet"]');            // Jet-A into a piston → safety stop
    st = await rr(page, () => window.__rampRushMb.state());
    assert.equal(st.strikes, 1, 'misfuel strike recorded'); assert.equal(st.stats.misfuelStops, 1);
    assert.match(await page.$eval('#rrToast', (e) => e.textContent), /MISFUEL PREVENTED/);
    assert.equal(await page.$$eval('#rrStrikes i.on', (l) => l.length), 1);
    await page.click('.rr-actions [data-act="fuel100"]');
    await rr(page, () => window.__rampRushMb.setPaused(true));
    await rr(page, () => window.__rampRushMb.fastForward(7));
    await rr(page, () => window.__rampRushMb.setPaused(false));
    await page.keyboard.press('KeyR');
    await rr(page, () => window.__rampRushMb.fastForward(4));
    st = await rr(page, (i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i), id);
    assert.equal(st.outcome, 'onTime', 'serviced aircraft departed on time'); assert.ok(st.gone);

    // 3) marshal by tapping the canvas: light jet → J2
    const jid = await rr(page, () => { const w = window.__rampRushMb; const id = w.spawn({ type: 'lightjet', quick: true }); w.select(id); return id; });
    const box = await (await page.$('#rrCanvas')).boundingBox();
    // J2 centre in logical coords is (266, 240) on a 1000×640 canvas
    await page.mouse.click(box.x + (266 / 1000) * box.width, box.y + (240 / 640) * box.height);
    st = await rr(page, (i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i), jid);
    assert.equal(st.spot, 'J2', 'canvas tap marshalled to J2');

    // 4) run out the clock → debrief + best score saved
    await rr(page, () => window.__rampRushMb.fastForward(400));
    assert.equal(await page.$eval('#rrDebrief', (e) => e.classList.contains('hidden')), false, 'debrief shown');
    const db = await page.$eval('#rrDebrief', (e) => e.textContent);
    assert.match(db, /END OF SHIFT DEBRIEF/); assert.match(db, /Ramp Rookie|Line Tech|Lead Line|Ramp Boss/); assert.match(db, /SAFETY RECORD: 1 strike/); assert.match(db, /Aircraft turned on time/);
    const store = await rr(page, () => window.__rampRushMb.store());
    assert.ok(store.best && typeof store.best.score === 'number', 'best score saved to localStorage');
    assert.notEqual(await page.$eval('#rrBestScore', (e) => e.textContent), '—');

    // 5) demo shift autoplay: clean and productive
    await page.click('#rrAgainBtn'); await rr(page, () => window.__rampRushMb.setPaused(true));
    await page.click('#rrDemoBtn');
    await rr(page, () => window.__rampRushMb.fastForward(90));
    const ds = await rr(page, () => window.__rampRushMb.summary());
    assert.equal(ds.strikes, 0); assert.ok(ds.onTime >= 4, JSON.stringify(ds));
    assert.equal(await rr(page, () => window.__rampRushMb.view().demo), true);
    assert.deepEqual(await rr(page, () => window.__rampRushMb.errors()), []);
    await page.close();

    // 6) mobile: no horizontal overflow, touch actions work
    const m = await browser.newPage(); watch(m);
    await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await m.goto(`${base}/play/ramp-rush-mb`, { waitUntil: 'networkidle0' });
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
    await m.tap('#rrStartBtn');
    const mid = await m.evaluate(() => { const w = window.__rampRushMb; w.setPaused(true); const id = w.spawn({ type: 'twin', quick: false, badTicket: false }); w.select(id); return id; });
    await m.tap('#rrSpots [data-spot="GA3"]');
    assert.equal(await m.evaluate((i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i).spot, mid), 'GA3');
    const cb = await (await m.$('#rrCanvas')).boundingBox(); assert.ok(cb.width > 300 && cb.height > 180, JSON.stringify(cb));
    // touch on the canvas (scroll it into view; wait for the start toast, which sits over the canvas, to clear):
    // tap J1 to marshal the selected turboprop, then let the twin park in GA3 and tap it to select it.
    await m.waitForFunction(() => document.getElementById('rrToast').classList.contains('hidden'), { timeout: 5000 });
    const tid = await m.evaluate(() => { const w = window.__rampRushMb; const id = w.spawn({ type: 'turboprop', quick: false, badTicket: false }); w.select(id); w.setPaused(false); return id; }); // the PAUSED overlay covers the canvas
    await m.$eval('#rrCanvas', (e) => e.scrollIntoView({ block: 'center' }));
    const vb = await (await m.$('#rrCanvas')).boundingBox();
    const at = (lx, ly) => [vb.x + (lx / 1000) * vb.width, vb.y + (ly / 640) * vb.height];
    await m.touchscreen.tap(...at(106, 240));
    assert.equal(await m.evaluate((i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i).spot, tid), 'J1', 'touch marshalled to J1');
    await m.evaluate(() => window.__rampRushMb.fastForward(3.2));
    assert.equal(await m.evaluate((i) => window.__rampRushMb.state().aircraft.find((a) => a.id === i).phase, mid), 'parked');
    await m.touchscreen.tap(...at(306, 425));
    assert.equal(await m.evaluate(() => window.__rampRushMb.view().selectedId), mid, 'touch on a parked aircraft selects it');
    assert.deepEqual(await m.evaluate(() => window.__rampRushMb.errors()), []);
    await m.close();
    assert.deepEqual(problems, []);
  } finally { await browser.close(); srv.close(); }
});

test('Ramp Rush MoonBit preview: best scores carry over from the live key once, read-only, and the live page still reads its own key', { skip: haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)', timeout: 90000 }, async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrmbm-')), readEntries: () => [], escapeHtml: esc });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const LIVE_RAW = JSON.stringify({ best: { score: 1420, rank: 'Ramp Captain', onTime: 18, at: '2026-12-01', demo: false }, recent: [{ score: 1420, rank: 'Ramp Captain', onTime: 18, at: '2026-12-01', demo: false }] });
  try {
    const page = await browser.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    // seed the live game's key once, on the real origin, before any preview script runs
    await page.goto(`${base}/js/ramprush-mb/preview.css`);
    await page.evaluate((raw) => { localStorage.setItem('pilotlog.ramprush.v1.local', raw); }, LIVE_RAW);
    await page.goto(`${base}/play/ramp-rush-mb`, { waitUntil: 'networkidle0' });
    assert.deepEqual(await page.evaluate(() => window.__rampRushMb.migration()), { migrated: true, reason: 'migrated' });
    assert.equal(await page.$eval('#rrBestScore', (e) => e.textContent), '1420');
    assert.match(await page.$eval('#rrBestMeta', (e) => e.textContent), /Ramp Captain · 18 on time · carried over from the live game/);
    assert.equal(await page.evaluate(() => localStorage.getItem('pilotlog.ramprush.v1.local')), LIVE_RAW, 'live key untouched');
    await page.reload({ waitUntil: 'networkidle0' });
    assert.deepEqual(await page.evaluate(() => window.__rampRushMb.migration()), { migrated: false, reason: 'preview-key-exists' });
    await page.goto(`${base}/play/ramp-rush`, { waitUntil: 'networkidle0' });
    assert.equal(await page.$eval('#rrBestScore', (e) => e.textContent), '1420', 'live page still reads its own key');
    assert.equal(await page.evaluate(() => localStorage.getItem('pilotlog.ramprush.v1.local')), LIVE_RAW, 'live key untouched after visiting both');
    assert.deepEqual(errs, []);
  } finally { await browser.close(); srv.close(); }
});
