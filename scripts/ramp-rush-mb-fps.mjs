/**
 * Emulated-mobile frame-rate benchmark: live Ramp Rush (/play/ramp-rush, hand-written JS) vs the MoonBit preview
 * (/play/ramp-rush-mb). Headless Chrome via puppeteer, iPhone 13 device emulation (390x844 @3x, touch, mobile UA)
 * and CDP CPU throttling. Runs the deterministic demo shift (seed 7) in each, fast-forwards into the busy
 * Peak Push wave, then samples requestAnimationFrame for a fixed window. Also times each game frame callback
 * (JS + canvas command recording, not raster/composite) through a rAF wrapper injected via DevTools.
 *
 * These are EMULATED numbers (desktop CPU slowed down by CDP), not a real phone.
 * Usage: PUPPETEER_EXECUTABLE_PATH=/path/to/chrome node scripts/ramp-rush-mb-fps.mjs [throttle=4] [seconds=10] [runs=3]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import puppeteer, { KnownDevices } from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

const throttle = Number(process.argv[2] || 4), secs = Number(process.argv[3] || 10), runs = Number(process.argv[4] || 3);
const app = express();
app.use('/js', express.static(path.resolve('public/js')));
registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-rrfps-')), readEntries: () => [], escapeHtml: (s) => String(s ?? '') });
const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

async function measure(route, hook, phase) {
  const page = await browser.newPage();
  await page.emulate(KnownDevices['iPhone 13']);
  await page.evaluateOnNewDocument(() => {
    const raf = window.requestAnimationFrame.bind(window); window.__work = [];
    window.requestAnimationFrame = (cb) => raf((t) => { const s = performance.now(); cb(t); window.__work.push(performance.now() - s); });
  });
  await page.goto(`${base}${route}?autoplay=1`, { waitUntil: 'networkidle0' });
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.evaluate((h, ph) => { const w = window[h]; w.start({ demo: true, seed: 7 }); if (ph === 'busy') w.fastForward(100); }, hook, phase);
  await new Promise((r) => setTimeout(r, 2000)); // warm-up
  const out = await page.evaluate((ms) => new Promise((res) => {
    window.__work.length = 0; const ts = []; const t0 = performance.now();
    const f = (t) => { ts.push(t); if (t - t0 < ms) requestAnimationFrame(f); else res({ ts, work: window.__work.slice() }); };
    requestAnimationFrame(f);
  }), secs * 1000);
  const errs = await page.evaluate((h) => window[h].errors(), hook);
  await page.close();
  const d = out.ts.slice(1).map((t, i) => t - out.ts[i]);
  const span = (out.ts[out.ts.length - 1] - out.ts[0]) / 1000;
  const work = out.work; // includes the sampler's own (trivial) rAF callback
  return { fps: (out.ts.length - 1) / span, p50: pct(d, 0.5), p95: pct(d, 0.95), jank: d.filter((x) => x > 25).length / d.length, work: mean(work), workP95: pct(work, 0.95), errs };
}

const rows = [];
for (const phase of ['early', 'busy']) {
  for (let i = 0; i < runs; i++) {
    for (const [name, route, hook] of [['live JS', '/play/ramp-rush', '__rampRush'], ['MoonBit', '/play/ramp-rush-mb', '__rampRushMb']]) {
      const r = await measure(route, hook, phase); rows.push({ name, phase, ...r });
      console.log(`${phase.padEnd(5)} ${name.padEnd(8)} run ${i + 1}: ${r.fps.toFixed(1)} fps · frame p50 ${r.p50.toFixed(1)} ms p95 ${r.p95.toFixed(1)} ms · >25 ms ${(r.jank * 100).toFixed(1)}% · rAF callback work mean ${r.work.toFixed(2)} ms p95 ${r.workP95.toFixed(2)} ms${r.errs.length ? ' · ERR ' + r.errs.join(';') : ''}`);
    }
  }
}
console.log(`\nSummary (iPhone 13 emulation, CPU throttle ${throttle}x, ${secs}s windows, mean of ${runs} runs; emulated, not a real phone):`);
for (const phase of ['early', 'busy']) for (const name of ['live JS', 'MoonBit']) {
  const r = rows.filter((x) => x.name === name && x.phase === phase);
  console.log(`  ${phase.padEnd(5)} ${name.padEnd(8)} ${mean(r.map((x) => x.fps)).toFixed(1)} fps · p95 frame ${mean(r.map((x) => x.p95)).toFixed(1)} ms · callback work ${mean(r.map((x) => x.work)).toFixed(2)} ms (p95 ${mean(r.map((x) => x.workP95)).toFixed(2)} ms)`);
}
await browser.close(); srv.close();
