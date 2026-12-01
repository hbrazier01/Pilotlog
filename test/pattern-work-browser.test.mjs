/**
 * Pattern Work headless smoke test: loads /play/pattern-work in Chrome under its real CSP, flies a lap with the
 * keyboard, then completes a lap (radio prompts answered by clicking), checks the debrief + saved best score,
 * the mobile touch layout, and that there were zero console errors, page errors, CSP violations or
 * off-origin requests. Skipped when no Chrome is installed (CI sets PUPPETEER_SKIP_DOWNLOAD).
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('Pattern Work browser smoke: keyboard flight, full lap with radio clicks, debrief, best score, mobile, zero errors', { skip: haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)', timeout: 120000 }, async () => {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-pwb-')), readEntries: () => [], escapeHtml: esc });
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
  try {
    const page = await browser.newPage(); watch(page);
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(`${base}/play/pattern-work?demo=1`, { waitUntil: 'networkidle0' });
    assert.equal(await page.evaluate(() => typeof window.__patternWork), 'object', 'game module booted under CSP');

    // 1) keyboard: start, full power, rotate, climb, bank
    await page.click('#pwStartBtn');
    await page.keyboard.down('KeyE');
    await sleep(2500);
    let st = await page.evaluate(() => window.__patternWork.state());
    assert.ok(st.t > 2 && st.ias > 10, `sim running: ${JSON.stringify(st)}`);
    await page.evaluate(() => window.__patternWork.fastForward(12));
    await page.keyboard.down('ArrowUp'); await sleep(1200); await page.keyboard.up('ArrowUp');
    await page.evaluate(() => window.__patternWork.fastForward(15));
    st = await page.evaluate(() => window.__patternWork.state());
    assert.ok(st.alt > 50 && st.leg === 'UPWIND', `airborne on upwind via keyboard: ${JSON.stringify(st)}`);
    await page.keyboard.up('KeyE');
    await page.keyboard.press('KeyP'); assert.equal(await page.$eval('#pwPaused', (e) => e.classList.contains('hidden')), false, 'pause overlay');
    await page.keyboard.press('KeyP');

    // 2) full lap: autopilot inputs, radio prompts answered by clicking the correct option
    await page.evaluate(async () => { await window.__patternWork.start({ autoDrive: true }); window.__patternWork.setFast(true); });
    let prompts = 0;
    for (let i = 0; i < 200; i++) {
      await page.evaluate(() => window.__patternWork.fastForward(10));
      st = await page.evaluate(() => window.__patternWork.state());
      if (st.pending) {
        assert.equal(await page.$eval('#pwRadio', (e) => e.classList.contains('hidden')), false, 'radio dialog visible');
        const n = await page.$$eval('#pwRadioOpts button', (b) => b.length); assert.equal(n, 3);
        const idx = await page.evaluate(() => window.__patternWork.promptAnswer());
        await page.click(`#pwRadioOpts button:nth-child(${idx + 1})`); prompts++;
      }
      if (st.done) break;
    }
    assert.equal(prompts, 2, 'midfield + base prompts');
    await page.waitForSelector('#pwDebrief:not(.hidden) .db-card', { timeout: 5000 });
    const score = Number(await page.$eval('.db-card', (e) => e.dataset.score));
    assert.ok(score >= 85 && score <= 100, `score ${score}`);
    assert.equal(await page.$$eval('.db-row', (r) => r.length), 5, 'five category rows');
    const radio = await page.$eval('.db-row[data-cat="radio"] b', (e) => e.textContent); assert.equal(radio, '100');
    const store = await page.evaluate(() => JSON.parse(localStorage.getItem(window.__patternWork.storeKey)));
    assert.equal(store.best.score, score); assert.equal(store.recent.length, 1);
    assert.equal(await page.$eval('#pwBestScore', (e) => e.textContent), String(score));
    await page.click('#pwAgain');
    st = await page.evaluate(() => window.__patternWork.state());
    assert.ok(st.t < 1 && !st.done, 'fly another lap restarts');
    assert.equal(await page.$eval('#pwDebrief', (e) => e.classList.contains('hidden')), true);
    await page.close();

    // 3) mobile: touch controls visible, a tap on a hold button drives the sim
    const m = await browser.newPage(); watch(m);
    await m.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await m.goto(`${base}/play/pattern-work`, { waitUntil: 'networkidle0' });
    assert.equal(await m.$eval('#pwTouch', (e) => getComputedStyle(e).display), 'grid', 'touch pads shown on mobile');
    await m.tap('#pwStartBtn'); await sleep(300);
    await m.tap('[data-tap="flapsDown"]'); await sleep(200);
    assert.ok(await m.evaluate(() => window.__patternWork.state().t > 0));
    await sleep(400);
    await m.close();
    assert.deepEqual(problems, [], problems.join('\n'));
  } finally { await browser.close(); srv.close(); }
});
