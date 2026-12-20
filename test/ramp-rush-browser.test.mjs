/**
 * Ramp Rush headless smoke test: loads /play/ramp-rush in Chrome under its real CSP, starts a shift, services
 * an aircraft end to end with clicks + keyboard, triggers a misfuel safety stop, marshals by tapping the canvas,
 * runs to the end-of-shift debrief (best score saved), plays a demo shift, checks the mobile layout, and asserts
 * zero console errors, page errors, CSP violations or off-origin requests. Skipped when no Chrome is installed.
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

test('Ramp Rush browser smoke: shift, full turn, misfuel strike, canvas marshal, debrief, demo, mobile, zero errors', { skip: haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)', timeout: 120000 }, async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrb-')), readEntries: () => [], escapeHtml: esc });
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
    await page.goto(`${base}/play/ramp-rush?demo=1`, { waitUntil: 'networkidle0' });
    assert.equal(await rr(page, () => typeof window.__rampRush), 'object', 'game module booted under CSP');

    // 1) start a real shift; the clock runs
    await page.click('#rrStartBtn');
    await new Promise((r) => setTimeout(r, 600));
    let st = await rr(page, () => window.__rampRush.state());
    assert.ok(st.t > 0.2 && !st.done, `sim running: t=${st.t}`);
    await rr(page, () => window.__rampRush.setPaused(true));

    // 2) service a piston single end to end: spot button click, keyboard chocks, misfuel attempt, right truck, release
    const id = await rr(page, () => { const w = window.__rampRush; const id = w.spawn({ type: 'single', quick: false, badTicket: false }); w.select(id); return id; });
    await page.click('#rrSpots [data-spot="GA1"]');
    st = await rr(page, (i) => window.__rampRush.state().aircraft.find((a) => a.id === i), id);
    assert.equal(st.phase, 'taxiIn'); assert.equal(st.spot, 'GA1');
    await rr(page, () => window.__rampRush.fastForward(3.2));
    await rr(page, () => window.__rampRush.setPaused(false));
    await page.keyboard.press('KeyC');
    await rr(page, () => window.__rampRush.setPaused(true));
    await rr(page, () => window.__rampRush.fastForward(2));
    await rr(page, () => window.__rampRush.setPaused(false));
    await page.click('.rr-actions [data-act="fuelJet"]');            // Jet-A into a piston → safety stop
    st = await rr(page, () => window.__rampRush.state());
    assert.equal(st.strikes, 1, 'misfuel strike recorded'); assert.equal(st.stats.misfuelStops, 1);
    assert.match(await page.$eval('#rrToast', (e) => e.textContent), /MISFUEL PREVENTED/);
    assert.equal(await page.$$eval('#rrStrikes i.on', (l) => l.length), 1);
    await page.click('.rr-actions [data-act="fuel100"]');
    await rr(page, () => window.__rampRush.setPaused(true));
    await rr(page, () => window.__rampRush.fastForward(7));
    await rr(page, () => window.__rampRush.setPaused(false));
    await page.keyboard.press('KeyR');
    await rr(page, () => window.__rampRush.fastForward(4));
    st = await rr(page, (i) => window.__rampRush.state().aircraft.find((a) => a.id === i), id);
    assert.equal(st.outcome, 'onTime', 'serviced aircraft departed on time'); assert.ok(st.gone);

    // 3) verify default 2.5D Tower Cam, marshal by tapping the canvas in 2.5D (light jet → J2), then toggle 2D & Retro CRT
    assert.equal(await rr(page, () => window.__rampRush.view().viewMode), '2.5d', 'defaults to 2.5D Tower Cam');
    assert.equal(await rr(page, () => window.__rampRush.view().retro), false, 'Retro CRT defaults off');
    const jid = await rr(page, () => { const w = window.__rampRush; const id = w.spawn({ type: 'lightjet', quick: true }); w.select(id); return id; });
    const box = await (await page.$('#rrCanvas')).boundingBox();
    const j2Screen = await rr(page, () => window.__rampRush.project(266, 240, 0, '2.5d'));
    await page.mouse.click(box.x + (j2Screen.x / 1000) * box.width, box.y + (j2Screen.y / 640) * box.height);
    st = await rr(page, (i) => window.__rampRush.state().aircraft.find((a) => a.id === i), jid);
    assert.equal(st.spot, 'J2', '2.5D canvas tap marshalled to J2');

    // Toggle to 2D Tactical and marshal another aircraft by tapping canvas at 2D world coords for J3 (426, 240)
    await page.click('#rrViewBtn');
    assert.equal(await rr(page, () => window.__rampRush.view().viewMode), '2d', 'toggled to 2D Tactical');
    const jid2 = await rr(page, () => { const w = window.__rampRush; const id = w.spawn({ type: 'turboprop', quick: false }); w.select(id); return id; });
    await page.mouse.click(box.x + (426 / 1000) * box.width, box.y + (240 / 640) * box.height);
    st = await rr(page, (i) => window.__rampRush.state().aircraft.find((a) => a.id === i), jid2);
    assert.equal(st.spot, 'J3', '2D canvas tap marshalled to J3');

    // Toggle Retro Dither / CRT on and back off, and switch back to 2.5D
    await page.click('#rrRetroBtn');
    assert.equal(await rr(page, () => window.__rampRush.view().retro), true, 'Retro CRT enabled');
    await page.click('#rrRetroBtn');
    await page.click('#rrViewBtn');
    assert.equal(await rr(page, () => window.__rampRush.view().viewMode), '2.5d', 'toggled back to 2.5D Tower Cam');

    // 4) run out the clock → debrief + best score saved
    await rr(page, () => window.__rampRush.fastForward(400));
    assert.equal(await page.$eval('#rrDebrief', (e) => e.classList.contains('hidden')), false, 'debrief shown');
    const db = await page.$eval('#rrDebrief', (e) => e.textContent);
    assert.match(db, /END OF SHIFT DEBRIEF/); assert.match(db, /Ramp Rookie|Line Tech|Lead Line|Ramp Boss/); assert.match(db, /SAFETY RECORD: 1 strike/); assert.match(db, /Aircraft turned on time/);
    const store = await rr(page, () => window.__rampRush.store());
    assert.ok(store.best && typeof store.best.score === 'number', 'best score saved to localStorage');
    assert.notEqual(await page.$eval('#rrBestScore', (e) => e.textContent), '—');

    // 5) demo shift autoplay: clean and productive
    await page.click('#rrAgainBtn'); await rr(page, () => window.__rampRush.setPaused(true));
    await page.click('#rrDemoBtn');
    await rr(page, () => window.__rampRush.fastForward(90));
    const ds = await rr(page, () => window.__rampRush.summary());
    assert.equal(ds.strikes, 0); assert.ok(ds.onTime >= 4, JSON.stringify(ds));
    assert.equal(await rr(page, () => window.__rampRush.view().demo), true);
    assert.deepEqual(await rr(page, () => window.__rampRush.errors()), []);
    await page.close();

    // 6) mobile: no horizontal overflow, touch actions work
    const m = await browser.newPage(); watch(m);
    await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await m.goto(`${base}/play/ramp-rush`, { waitUntil: 'networkidle0' });
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal scroll');
    await m.tap('#rrStartBtn');
    const mid = await m.evaluate(() => { const w = window.__rampRush; w.setPaused(true); const id = w.spawn({ type: 'twin', quick: false, badTicket: false }); w.select(id); return id; });
    await m.tap('#rrSpots [data-spot="GA3"]');
    assert.equal(await m.evaluate((i) => window.__rampRush.state().aircraft.find((a) => a.id === i).spot, mid), 'GA3');
    const cb = await (await m.$('#rrCanvas')).boundingBox(); assert.ok(cb.width > 300 && cb.height > 180, JSON.stringify(cb));
    assert.deepEqual(await m.evaluate(() => window.__rampRush.errors()), []);
    await m.close();
    assert.deepEqual(problems, []);
  } finally { await browser.close(); srv.close(); }
});
