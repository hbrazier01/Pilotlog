// Local-only: renders /cockpit/brief?demo=1 (synthetic SAMPLE weather, no network) and saves
// mobile (390) + desktop screenshots. Usage: OUT_DIR=/path node scripts/brief-shots.mjs
import express from 'express';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brief-'));
const app = express(); app.use(express.json());
registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, briefFetch: async () => { throw new Error('no network in screenshots'); } });
const srv = app.listen(0); const port = srv.address().port;
const out = process.env.OUT_DIR || '.';
const shots = [
  ['brief-mobile', '/cockpit/brief?demo=1&lesson=pattern', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['brief-desktop', '/cockpit/brief?demo=1&lesson=stalls%20and%20steep%20turns', { width: 1440, height: 900, deviceScaleFactor: 1 }],
  ['brief-outage-mobile', '/cockpit/brief?lesson=xc-prep', { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
];
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
for (const [name, p, vp] of shots) {
  await page.setViewport(vp); await page.goto(`http://127.0.0.1:${port}${p}`, { waitUntil: 'networkidle0' });
  const file = `${out}/${name}.png`;
  await page.screenshot({ path: file, fullPage: true }); console.log(file);
}
await browser.close(); srv.close();
