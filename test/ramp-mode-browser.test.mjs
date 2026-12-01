/**
 * Ramp Mode in a real browser (headless Chrome via puppeteer; synthetic flights only): service worker installs, the page opens
 * with no server, flights logged offline survive reloads, signed-out devices stay local-only, a signed-in device syncs once
 * when the link returns (unsigned), tampering and lost responses are handled, and the console stays clean.
 * The link is cut two ways at once: Chrome offline emulation AND the local server actually stopped.
 * Set RAMP_SHOTS_DIR to save screenshots. Skips when Chrome cannot launch (e.g. CI without a browser).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startRampApp, memStudent } from './helpers/ramp-harness.mjs';

let puppeteer = null;
try { puppeteer = (await import('puppeteer')).default; } catch { /* optional */ }
const SHOTS = process.env.RAMP_SHOTS_DIR;

async function launch() {
  try { return await puppeteer.launch({ headless: true, args: ['--no-sandbox'] }); } catch { return null; }
}
const lampText = (page, id) => page.$eval(`#${id}-text`, (el) => el.textContent.trim());
const lampState = (page, id) => page.$eval(`#${id}`, (el) => el.dataset.state);
const count = (page, sel) => page.$$eval(sel, (els) => els.length);
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name), fullPage: true }); } };
const today = new Date().toLocaleDateString('en-CA');

async function fill(page, f) {
  await page.$$eval('#flight-form input, #flight-form textarea', (els, f) => { for (const el of els) if (el.name in f) el.value = String(f[el.name]); }, f);
  await page.click('#save-btn');
}
const waitCount = (page, sel, n, msg) => page.waitForFunction((s, n) => document.querySelectorAll(s).length === n, { timeout: 8000 }, sel, n).catch(async (e) => { throw new Error(`${msg}: ${e.message} / errors: ${await page.$eval('#form-errors', (el) => el.textContent).catch(() => '')}`); });

test('browser: offline capture survives reloads; signed-out stays local; signed-in syncs once, unsigned, when the link returns', { timeout: 120_000 }, async (t) => {
  const browser = puppeteer && await launch();
  if (!browser) return t.skip('Chrome unavailable');
  const server = await startRampApp();
  const base = server.base;
  const A = memStudent();
  const errors = [];
  const posts = [];
  const stored = async () => (await server.store.get(A.id, 'entries')) || [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION_REFUSED|ERR_FAILED/.test(m.text())) errors.push(`console: ${m.text()}`); });
    page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
    await page.setViewport({ width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

    // 1) First online visit, signed out: service worker installs; the page is local-only.
    await page.goto(`${base}/ramp/?demo=1`, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 10_000 });
    assert.equal(await lampText(page, 'lamp-net'), 'ONLINE');
    await page.waitForFunction(() => document.querySelector('#lamp-acct-text').textContent === 'LOCAL ONLY');
    assert.equal(await page.$eval('#acct-note', (el) => !el.hidden), true, 'signed-out note is shown');
    assert.equal(await lampText(page, 'lamp-outbox'), '0 PENDING');
    await shot(page, '1-signed-out-local-only.png');

    // 2) Signed out: a flight is saved on the device and never sent, even on SYNC NOW.
    await fill(page, { date: today, aircraftIdent: 'N123AB', aircraftType: 'C172', from: 'KXYZ', to: 'KXYZ', total: '1.1', dual: '1.1', dayLandings: '4', remarks: 'Pattern work' });
    await waitCount(page, '#pending-list li', 1, 'signed-out save');
    await page.click('#sync-btn');
    await page.waitForFunction(() => document.querySelector('#lamp-sync-text').textContent === 'LOCAL');
    assert.equal(posts.length, 0, 'no sync request was made while signed out');
    assert.equal(await lampText(page, 'lamp-outbox'), '1 PENDING');

    // 3) Sign in (session cookie) and reload: the waiting flight syncs automatically, unsigned.
    await page.setCookie({ name: 'test_student', value: A.id, url: base });
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.querySelector('#lamp-acct-text').textContent === 'SIGNED IN');
    await page.waitForFunction(() => document.querySelector('#lamp-outbox-text').textContent === '0 PENDING');
    await waitCount(page, '#synced-list li', 1, 'synced history');
    assert.match(await page.$eval('#synced-list li', (el) => el.textContent), /SYNCED.*UNSIGNED/);
    assert.doesNotMatch(await page.$eval('#synced-list li', (el) => el.textContent), /CFI SIGNED|SIGNED BY/);
    let rows = await stored();
    assert.equal(rows.length, 1); assert.equal(rows[0].unsigned, true); assert.equal(rows[0].source, 'ramp-offline'); assert.equal(rows[0].aircraftId, 'N123AB');

    // 4) Cut the link (offline emulation + server down). The page still opens from the service worker cache.
    await page.setOfflineMode(true);
    await server.stop();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rampReady === true, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelector('#lamp-net-text').textContent === 'OFFLINE');
    assert.equal(await count(page, '#synced-list li'), 1, 'recent history is readable offline');

    // 5) Log three flights at the ramp.
    const flights = [
      { aircraftIdent: 'N123AB', aircraftType: 'C172', from: 'KXYZ', to: 'KXYZ', total: '2.1', dual: '2.1', dayLandings: '6', remarks: 'Pattern work' },
      { aircraftIdent: 'N456CD', aircraftType: 'PA28', from: 'KXYZ', to: 'KABC', total: '1.6', dual: '1.6', xc: '1.6', dayLandings: '2', remarks: 'Dual XC' },
      { aircraftIdent: 'N789EF', aircraftType: 'C172', from: 'KXYZ', to: 'KXYZ', total: '1.2', dual: '1.2', dayLandings: '3', remarks: 'Steep turns, slow flight' },
    ];
    for (const [i, f] of flights.entries()) { await fill(page, { date: today, ...f }); await waitCount(page, '#pending-list li', i + 1, `offline save ${i + 1}`); }
    assert.equal(await lampText(page, 'lamp-outbox'), '3 PENDING'); assert.equal(await lampState(page, 'lamp-outbox'), 'amber');
    assert.equal(await lampText(page, 'lamp-sync'), 'HOLD');
    assert.equal((await stored()).length, 1, 'nothing reached the server while offline');
    await shot(page, '2-offline-3-pending.png');

    // 5b) Validation stops a bad entry before it is stored.
    await fill(page, { date: today, aircraftIdent: 'N123AB', from: 'KXYZ', to: 'KXYZ', total: '1.0', dual: '2.0' });
    await page.waitForFunction(() => /DUAL: Cannot exceed total/.test(document.querySelector('#form-errors').textContent));
    assert.equal(await count(page, '#pending-list li'), 3);

    // 6) Reload with no server and no signal: everything is still on the device, every seal verifies.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__rampReady === true);
    await waitCount(page, '#pending-list li', 3, 'persistence after reload');
    assert.deepEqual(await page.$$eval('#pending-list li', (els) => els.map((e) => e.dataset.integrity)), ['ok', 'ok', 'ok']);

    // 7) Tamper with one stored flight behind the app's back: the broken seal is caught, flagged, and never sent.
    await page.evaluate(() => new Promise((ok, fail) => {
      const r = indexedDB.open('pilotlog-ramp');
      r.onsuccess = () => {
        const tx = r.result.transaction('pending_flights', 'readwrite'); const s = tx.objectStore('pending_flights');
        s.getAll().onsuccess = (ev) => { const rec = ev.target.result.find((x) => x.flight.aircraftIdent === 'N789EF'); rec.flight.total = 9.9; s.put(rec); };
        tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error);
      };
    }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelectorAll('#pending-list li[data-integrity="tampered"]').length === 1);
    assert.equal(await lampState(page, 'lamp-outbox'), 'red');
    assert.match(await page.$eval('#pending-list li[data-integrity="tampered"]', (el) => el.textContent), /SEAL BROKEN — NOT SENT/);
    await shot(page, '3-offline-tamper-flagged.png');

    // 8) Link returns, but the first response is lost on the way back: the device keeps the flights and retries safely.
    await server.start();
    await page.setRequestInterception(true);
    let dropped = false;
    page.on('request', (req) => {
      if (req.method() === 'POST' && req.url().endsWith('/api/v2/ramp/sync') && !dropped) {
        dropped = true;
        fetch(req.url(), { method: 'POST', headers: { 'content-type': 'application/json', origin: base, cookie: `test_student=${A.id}` }, body: req.postData() })
          .then(() => req.abort('failed'), () => req.abort('failed')); // the server processed it; the browser never hears back
      } else req.continue();
    });
    await page.setOfflineMode(false); // the page's "online" handler makes the first sync attempt, and it is dropped
    await page.waitForFunction(() => document.querySelector('#lamp-sync-text').textContent === 'RETRY', { timeout: 15_000 })
      .catch(async (e) => { throw new Error(`${e.message}; sync lamp=${await lampText(page, 'lamp-sync')} dropped=${dropped} net=${await lampText(page, 'lamp-net')} acct=${await lampText(page, 'lamp-acct')} pending=${await count(page, '#pending-list li')} errors=${errors.join('|')}`); });
    assert.equal(dropped, true);
    assert.equal((await stored()).length, 3, 'server stored the two intact flights even though the device never heard back');
    assert.equal(await count(page, '#pending-list li'), 3, 'device kept all three until it hears back');

    // 9) Retry: the server answers duplicate, the device clears the two sealed flights, the tampered one stays put.
    await page.click('#sync-btn');
    await page.waitForFunction(() => document.querySelectorAll('#pending-list li').length === 1, { timeout: 15_000 });
    assert.equal(await page.$eval('#pending-list li', (el) => el.dataset.integrity), 'tampered');
    assert.equal((await stored()).length, 3, 'retry did not double-log');
    await waitCount(page, '#synced-list li', 3, 'synced history');
    rows = await stored();
    assert.ok(rows.every((r) => r.unsigned === true && r.source === 'ramp-offline'));
    assert.deepEqual(rows.map((r) => r.aircraftId).sort(), ['N123AB', 'N123AB', 'N456CD']);

    // 10) Second tab + another sync: still exactly three. Discard needs two taps.
    const tab2 = await browser.newPage();
    await tab2.goto(`${base}/ramp/`, { waitUntil: 'networkidle0' });
    await tab2.waitForFunction(() => window.__rampReady === true && document.querySelectorAll('#pending-list li').length === 1);
    await page.bringToFront(); // a hidden tab does not run animation frames, which page.click waits for
    await page.click('#sync-btn');
    await new Promise((r) => setTimeout(r, 600));
    assert.equal((await stored()).length, 3);
    await page.click('#pending-list button[data-act=discard]');
    await page.waitForFunction(() => /CONFIRM DISCARD/.test(document.querySelector('#pending-list button[data-act=discard]')?.textContent || ''), { timeout: 5000 });
    assert.equal(await count(page, '#pending-list li'), 1, 'first tap only asks to confirm');
    await page.click('#pending-list button[data-act=discard]');
    await waitCount(page, '#pending-list li', 0, 'discard');
    await page.waitForFunction(() => document.querySelector('#lamp-outbox-text').textContent === '0 PENDING');
    await tab2.waitForFunction(() => document.querySelectorAll('#pending-list li').length === 0, { timeout: 5000 });
    await page.click('#clear-synced-btn');
    await waitCount(page, '#synced-list li', 0, 'clear history');
    await shot(page, '4-online-synced-clean.png');
    assert.equal((await stored()).length, 3, 'discarding or clearing the device never touches the server');
    assert.deepEqual(errors, [], errors.join('\n'));
  } finally {
    await browser.close();
    await server.stop().catch(() => {});
  }
});

test('browser: the logbook links to Ramp Mode and the page opens from there', { timeout: 60_000 }, async (t) => {
  const browser = puppeteer && await launch();
  if (!browser) return t.skip('Chrome unavailable');
  const server = await startRampApp();
  try {
    const page = await browser.newPage();
    await page.goto(`${server.base}/cockpit/logbook?demo=1`, { waitUntil: 'networkidle0' });
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('a[data-ramp-link]')]);
    assert.equal(new URL(page.url()).pathname, '/ramp/');
    await page.waitForFunction(() => window.__rampReady === true);
    assert.equal(await page.$eval('a[data-back-link]', (a) => a.getAttribute('href')), '/cockpit/logbook');
  } finally { await browser.close(); await server.stop().catch(() => {}); }
});
