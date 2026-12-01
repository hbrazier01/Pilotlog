// Local-only: renders /cockpit/countdown?demo=1 (synthetic data) and saves desktop + mobile screenshots. Usage: OUT_DIR=/path node scripts/countdown-shots.mjs
import express from 'express';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-'));
const app = express(); app.use(express.json());
registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc });
const srv = app.listen(0); const port = srv.address().port;
const url = `http://127.0.0.1:${port}/cockpit/countdown?demo=1`;
const r = await fetch(url); console.log('status', r.status);
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
for (const [name, vp] of [['desktop', { width: 1440, height: 900, deviceScaleFactor: 1 }], ['mobile', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  await page.setViewport(vp); await page.goto(url, { waitUntil: 'networkidle0' });
  const out = `${process.env.OUT_DIR || '.'}/countdown-${name}.png`;
  await page.screenshot({ path: out, fullPage: true }); console.log(out);
}
await browser.close(); srv.close();
