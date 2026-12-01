// Local-only: renders /cockpit/debrief with a stub signed-in student (no database, no network) and saves
// mobile + desktop screenshots. The speech engine is faked in the page so the "recording" frame is reproducible.
// Usage: OUT_DIR=/path node scripts/debrief-shots.mjs
import express from 'express';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debrief-'));
const app = express(); app.use(express.json());
app.use('/js', express.static(path.resolve('public/js')));
const user = { name: 'STUDENT PILOT', initials: 'SP', role: 'PRIVATE PILOT STUDENT', sample: false, account: { signedIn: true, studentId: 'st_screenshot' } };
registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc,
  accounts: { loadContext: async () => ({ demo: false, entries: [], user, settings: { homeAirport: 'KAPA', timeZone: 'America/Denver' } }) } });
const srv = app.listen(0); const port = srv.address().port;
const out = process.env.OUT_DIR || '.';
fs.mkdirSync(out, { recursive: true });
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };

const FAKE_SPEECH = `(() => {
  const words = 'One point four hours with my instructor. Steep turns first, the right one was solid but I lost about 150 feet on the left one'.split(' ');
  class FakeRec { start() { let i = 0; this._t = setInterval(() => { i = Math.min(words.length, i + 3);
      this.onresult && this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: words.slice(0, i).join(' ') }], { isFinal: false })] }); }, 60); }
    stop() { clearInterval(this._t); this.onend && this.onend(); } }
  window.webkitSpeechRecognition = FakeRec; window.SpeechRecognition = FakeRec;
  navigator.mediaDevices && (navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no mic in screenshots')));
})();`;
const NO_SPEECH = `delete window.SpeechRecognition; delete window.webkitSpeechRecognition; window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined;`;

const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
async function shot(name, vp, { init = FAKE_SPEECH, act = async () => {}, full = true } = {}) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(init);
  await page.setViewport(vp);
  await page.goto(`http://127.0.0.1:${port}/cockpit/debrief`, { waitUntil: 'networkidle0' });
  await act(page);
  const file = `${out}/${name}.png`;
  await page.screenshot({ path: file, fullPage: full }); console.log(file);
  await page.close();
}
const sheet = async (page) => { await page.click('#sample'); await page.click('#process'); await page.click('#confirm'); await new Promise((r) => setTimeout(r, 150)); };
await shot('debrief-desktop-sheet', DESKTOP, { act: sheet });
await shot('debrief-mobile-sheet', MOBILE, { act: sheet });
await shot('debrief-mobile-recording', MOBILE, { full: false, act: async (page) => { await page.click('#ptt'); await new Promise((r) => setTimeout(r, 1500)); } });
await shot('debrief-desktop-recording', DESKTOP, { full: false, act: async (page) => { await page.click('#ptt'); await new Promise((r) => setTimeout(r, 1500)); } });
await shot('debrief-mobile-typed-fallback', MOBILE, { init: NO_SPEECH, full: false });
await browser.close(); srv.close();
