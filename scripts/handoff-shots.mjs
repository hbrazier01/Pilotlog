// Local-only: renders /cockpit/handoff with (1) a stub signed-in student logbook and (2) signed-out SAMPLE data,
// no database and no network beyond 127.0.0.1, and saves desktop + mobile + print screenshots.
// Usage: OUT_DIR=/path node scripts/handoff-shots.mjs
import express from 'express';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const out = process.env.OUT_DIR || '.'; fs.mkdirSync(out, { recursive: true });

// Synthetic logbook (fake IDs): mostly type A, a few type B after a club switch, one training-device session.
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const entries = [];
for (let i = 0; i < 18; i++) entries.push({ id: `e${i}`, date: day(140 - i * 6), aircraftId: 'N0000A', totalTime: 1.3, dual: i >= 12 && i < 15 ? 0 : 1.3, solo: i >= 12 && i < 15 ? 1.2 : 0, dayLandings: 3,
  night: i === 10 ? 1.1 : 0, nightLandings: i === 10 ? 4 : 0, xc: i === 16 ? 1.6 : 0, xcDistanceNm: i === 16 ? 60 : 0, simulatedInstrument: i === 8 ? 0.5 : 0, towerFullStops: i === 13 ? 3 : 0, from: 'KXXX', to: 'KXXX' });
entries.push({ id: 'b1', date: day(8), aircraftId: 'N0000B', aircraftType: 'PA-28-181', totalTime: 1.4, dual: 1.4, dayLandings: 5, from: 'KXXX', to: 'KXXX' });
entries.push({ id: 's1', date: day(30), aircraftId: 'SIM-AATD', totalTime: 1.0, dual: 1.0, simulatedInstrument: 1.0 });
const user = { name: 'STUDENT PILOT', initials: 'SP', role: 'PRIVATE PILOT STUDENT', sample: false, account: { signedIn: true, studentId: 'st_screenshot' } };
const settings = { homeAirport: 'KXXX', timeZone: 'America/Denver', tailNumber: 'N0000A', aircraftLabel: 'DA40' };

function serve(signedIn) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  const loadContext = signedIn
    ? async () => ({ demo: false, entries, cr: { flightDetails: {}, testDate: null }, user, settings })
    : async () => ({ demo: true, entries: [], user: { name: 'JORDAN P.', initials: 'JP', role: 'PRIVATE PILOT STUDENT', sample: true, account: { signedIn: false } }, settings: { homeAirport: 'KAPA', timeZone: 'America/Denver' } });
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-')), readEntries: () => [], escapeHtml: esc, accounts: { loadContext } });
  return new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
}
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
async function shot(srv, name, vp, { print = false } = {}) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(vp);
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto(`http://127.0.0.1:${srv.address().port}/cockpit/handoff`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    const tick = (id) => { const c = document.querySelector(`[data-check="${id}"]`); if (c && !c.checked) c.click(); };
    ['studentCert', 'medical', 'citizenship', 'preSoloWritten', 'soloEndorsement', 'clubPaperwork', 'clubMedical', 'clubStudentCert'].forEach(tick);
    const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event(el.tagName === 'INPUT' && el.type !== 'date' || el.tagName === 'TEXTAREA' ? 'input' : 'change', { bubbles: true })); };
    set('[data-medclass]', '3rd'); set('[data-date="medical"]', '2026-03-02'); set('[data-date="writtenTest"]', '2025-03-10');
    set('#newClub', 'New Flying Club'); set('#newAircraftType', 'PA-28-181');
    set('#notes', 'Last lesson: steep turns and slow flight. Needs more crosswind landings.');
  });
  if (print) await page.emulateMediaType('print');
  const file = `${out}/${name}.png`;
  await page.screenshot({ path: file, fullPage: true }); console.log(file, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
  if (print) await page.pdf({ path: `${out}/${name}.pdf`, format: 'letter', printBackground: true });
  await page.close();
}
const a = await serve(true), b = await serve(false);
await shot(a, 'handoff-desktop', DESKTOP);
await shot(a, 'handoff-mobile', MOBILE);
await shot(a, 'handoff-print', { width: 816, height: 1056 }, { print: true });
await shot(b, 'handoff-sample-desktop', DESKTOP);
await shot(b, 'handoff-sample-mobile', MOBILE);
await browser.close(); a.close(); b.close();
