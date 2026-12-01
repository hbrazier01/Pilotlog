/**
 * Club Switch Helper with accounts v2 (Postgres): the packet page and its JSON read only the session student's own
 * logbook; signed out shows SAMPLE data; ?demo=1 never swaps a signed-in student to SAMPLE; device-storage scopes
 * differ per student and never expose the raw id. Runs when PILOTLOG_TEST_DATABASE_URL is set; throwaway schema per test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import pg from 'pg';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { HANDOFF_CSP } from '../pilotlog-cli/src/lib/handoff/handoffPage.mjs';

const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function withSchema(fn) {
  const schema = `s_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const u = new URL(TEST_DB); u.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 8 });
  try { await migrate(pool); await migrateAccountsV2(pool); return await fn(pool); }
  finally { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); }
}
async function student(pool) {
  const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]);
  const s = await createSession(pool, { studentId: id });
  return { id, cookie: `pl_sid=${s.token}` };
}
async function serve(pool) {
  const app = express(); app.use(express.json());
  assert.equal(registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 }).enabled, true);
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-hoa-'));
  // A legacy shared-file logbook that must never leak into a student's packet.
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify([{ id: 'legacy1', date: '2026-01-01', aircraftId: 'LEGACY-1', totalTime: 9.9, dual: 9.9 }]));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = (method, p, { who = null, body } = {}) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: who.cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { call, close: () => new Promise((r) => srv.close(r)) };
}
const island = (html) => JSON.parse(html.match(/<script type="application\/json" id="handoffData">([\s\S]*?)<\/script>/)[1]);

pgTest('handoff: per-student isolation, signed-out SAMPLE, ?demo=1 ignored when signed in, opaque storage scope', async () => {
  await withSchema(async (pool) => {
    const s = await serve(pool);
    try {
      const A = await student(pool), B = await student(pool);
      for (const body of [
        { date: '2026-10-01', aircraftId: 'N0000A', totalTime: 1.5, dual: 1.5, dayLandings: 4 },
        { date: '2026-10-08', aircraftId: 'SIM-AATD', totalTime: 1.0, dual: 1.0, simulatedInstrument: 1.0 },
      ]) assert.equal((await s.call('POST', '/api/cockpit/entries', { who: A, body })).status, 201);
      assert.equal((await s.call('POST', '/api/cockpit/entries', { who: B, body: { date: '2026-10-02', aircraftId: 'N0000B', totalTime: 2.2, solo: 2.2, dayLandings: 3 } })).status, 201);
      assert.equal((await s.call('PUT', '/api/cockpit/settings', { who: A, body: { tailNumber: 'N0000A', aircraftLabel: 'DA40' } })).status, 200);

      // A sees only A
      let r = await s.call('GET', '/cockpit/handoff', { who: A });
      assert.equal(r.status, 200); assert.equal(r.headers.get('content-security-policy'), HANDOFF_CSP); assert.equal(r.headers.get('cache-control'), 'no-store');
      let html = await r.text(); let d = island(html);
      assert.equal(d.summary.sample, false);
      assert.equal(d.summary.hours.aircraft.totalTime, 1.5); assert.equal(d.summary.hours.device.totalTime, 1);
      assert.deepEqual(d.summary.aircraft.map((a) => [a.aircraftId, a.type]), [['N0000A', 'DA40'], ['SIM-AATD', 'Training device']]);
      assert.ok(!html.includes('N0000B') && !html.includes('LEGACY-1') && !html.includes('SMPL-A') && !html.includes('SAMPLE DATA'));
      assert.ok(!html.includes(A.id) && !html.includes(B.id), 'raw student ids never rendered');
      const scopeA = d.scope;

      // ?demo=1 is ignored for a session
      r = await s.call('GET', '/cockpit/handoff?demo=1', { who: A }); d = island(await r.text());
      assert.equal(d.summary.sample, false); assert.equal(d.summary.hours.aircraft.totalTime, 1.5); assert.equal(d.scope, scopeA);

      // B sees only B, with a different device-storage scope
      r = await s.call('GET', '/cockpit/handoff', { who: B }); html = await r.text(); d = island(html);
      assert.equal(d.summary.hours.aircraft.totalTime, 2.2); assert.equal(d.summary.hours.simDetected, false);
      assert.ok(!html.includes('N0000A') && !html.includes('SIM-AATD') && !html.includes('LEGACY-1'));
      assert.notEqual(d.scope, scopeA); assert.match(d.scope, /^s[0-9a-f]{20}$/);

      // JSON endpoint follows the same scoping
      let j = await (await s.call('GET', '/api/cockpit/handoff', { who: B })).json();
      assert.equal(j.signedIn, true); assert.equal(j.demo, false); assert.equal(j.handoff.hours.flightCount, 1);
      j = await (await s.call('GET', '/api/cockpit/handoff?demo=1', { who: A })).json();
      assert.equal(j.demo, false); assert.equal(j.handoff.hours.flightCount, 2);

      // signed out → SAMPLE only
      r = await s.call('GET', '/cockpit/handoff'); html = await r.text(); d = island(html);
      assert.equal(d.summary.sample, true); assert.equal(d.scope, 'sample');
      assert.match(html, /SAMPLE DATA/); assert.match(html, /SMPL-A/);
      assert.ok(!html.includes('N0000A') && !html.includes('N0000B') && !html.includes('LEGACY-1'));
      j = await (await s.call('GET', '/api/cockpit/handoff')).json();
      assert.equal(j.demo, true); assert.equal(j.signedIn, false);
    } finally { await s.close(); }
  });
});
