// Local-only: signed-in Checkride Countdown screenshots against a THROWAWAY Postgres schema (synthetic student + demo logbook).
// Clicks Stage 1, one CFI check-off and saves a written-expiry date through the real UI, then captures desktop + mobile.
// Usage: PILOTLOG_TEST_DATABASE_URL=postgres://…/pilotlog_test OUT_DIR=/path node scripts/countdown-shots-signed-in.mjs
import express from 'express'; import pg from 'pg'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import puppeteer from 'puppeteer';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { migrateCountdown } from '../pilotlog-cli/src/lib/accounts/countdownStore.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { countdownDemo } from '../pilotlog-cli/src/lib/checkride/countdown.mjs';
const DB = process.env.PILOTLOG_TEST_DATABASE_URL; if (!DB) throw new Error('set PILOTLOG_TEST_DATABASE_URL (a throwaway test database)');
const OUT = process.env.OUT_DIR || '.';
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const schema = 'shot_' + Date.now(); const admin = new pg.Pool({ connectionString: DB, max: 1 }); await admin.query(`CREATE SCHEMA ${schema}`);
const u = new URL(DB); u.searchParams.set('options', `-c search_path=${schema}`); const pool = new pg.Pool({ connectionString: u.toString() });
try {
  await migrate(pool); await migrateAccountsV2(pool); await migrateCountdown(pool);
  const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]); const s = await createSession(pool, { studentId: id });
  const app = express(); app.use(express.json()); registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 });
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'shot-')), readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = app.listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const H = { cookie: `pl_sid=${s.token}`, origin: base, 'content-type': 'application/json' };
  for (const e of countdownDemo().entries) { const { id: _i, ...b } = e; const r = await fetch(base + '/api/cockpit/entries', { method: 'POST', headers: H, body: JSON.stringify(b) }); if (r.status !== 201) throw new Error(await r.text()); }
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] }); const page = await browser.newPage();
  await page.setCookie({ name: 'pl_sid', value: s.token, url: base });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 1440, height: 900 }); await page.goto(base + '/cockpit/countdown', { waitUntil: 'networkidle0' });
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('[data-stage="stage1"]')]);
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('[data-manual="pattern"]')]);
  await page.$eval('#cd-dates input[name="writtenExpires"]', (el) => { el.value = '2027-03-12'; });
  await page.click('#cd-dates input[name="writtenExpiresExact"]');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('#cd-dates button[type="submit"]')]);
  console.log('saved', JSON.stringify((await pool.query('SELECT doc FROM student_countdown WHERE student_id = $1', [id])).rows[0]?.doc));
  await page.screenshot({ path: `${OUT}/countdown-signed-in-desktop.png`, fullPage: true });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await page.goto(base + '/cockpit/countdown', { waitUntil: 'networkidle0' });
  await page.screenshot({ path: `${OUT}/countdown-signed-in-mobile.png`, fullPage: true });
  await browser.close(); srv.close();
} finally { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); }
