/**
 * Post-Flight Debrief with accounts v2 (Postgres): debrief entries go through the existing per-student
 * POST /api/cockpit/entries path, need the student's confirmation, are stored UNSIGNED with source 'debrief',
 * and stay isolated per student. Runs when PILOTLOG_TEST_DATABASE_URL is set; each test uses a throwaway schema.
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
import { extractDebrief, toEntryPayload } from '../public/js/debrief/extractor.js';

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
/** Wired like readApi in v2 mode: student routes, then the legacy write guard, then legacy cockpit routes. */
async function serve(pool) {
  const app = express(); app.use(express.json());
  assert.equal(registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 }).enabled, true);
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-dba-')), readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = (method, p, { who = null, body, origin = base } = {}) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: who.cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { call, close: () => new Promise((r) => srv.close(r)) };
}
const draft = () => extractDebrief('1.3 hours. Steep turns, lost 150 feet on the left one. Pattern work, 4 touch and goes, floated the first landing.', { today: '2026-11-30' });

pgTest('debrief save: confirm required, stored unsigned with source debrief, per-student isolation, 401 signed out', async () => {
  await withSchema(async (pool) => {
    const s = await serve(pool);
    try {
      const A = await student(pool), B = await student(pool);
      const docs = async (who) => (await pool.query("SELECT doc FROM student_docs WHERE student_id=$1 AND kind='entries'", [who.id])).rows[0]?.doc ?? [];

      // not confirmed → 400, nothing written
      let r = await s.call('POST', '/api/cockpit/entries', { who: A, body: toEntryPayload(draft()) });
      assert.equal(r.status, 400); assert.match((await r.json()).error, /confirm/);
      assert.deepEqual(await docs(A), []);

      // signed out → 401 (no session), cross-site → rejected
      r = await s.call('POST', '/api/cockpit/entries', { body: toEntryPayload(draft(), { confirmed: true }) });
      assert.equal(r.status, 401);
      r = await s.call('POST', '/api/cockpit/entries', { who: A, origin: 'https://evil.example', body: toEntryPayload(draft(), { confirmed: true }) });
      assert.ok(r.status === 403 || r.status === 401, `cross-site got ${r.status}`);
      assert.deepEqual(await docs(A), []);

      // confirmed → 201, unsigned, signature-ish fields dropped
      r = await s.call('POST', '/api/cockpit/entries', { who: A, body: { ...toEntryPayload(draft(), { confirmed: true }), cfiSignature: 'forged', signedBy: 'CFI', studentId: B.id } });
      assert.equal(r.status, 201);
      const e = await r.json();
      assert.equal(e.source, 'debrief'); assert.equal(e.totalTime, 1.3); assert.equal(e.dayLandings, 4); assert.equal(e.dual, 1.3);
      assert.deepEqual(e.debrief.acsTasks, ['PA.III.B', 'PA.IV.B', 'PA.V.A']);
      assert.equal(e.debrief.unsigned, true);
      for (const k of ['cfiSignature', 'signedBy', 'studentId', 'confirmed', 'transcript']) assert.ok(!(k in e), k);
      const storedA = await docs(A);
      assert.equal(storedA.length, 1); assert.equal(storedA[0].id, e.id);
      assert.deepEqual(await docs(B), [], 'a body studentId never selects another student');

      // B cannot see, edit or delete A's entry
      const listB = await (await s.call('GET', '/api/cockpit/entries', { who: B })).json();
      assert.deepEqual(listB.entries, []);
      assert.equal((await s.call('PUT', `/api/cockpit/entries/${e.id}`, { who: B, body: { remarks: 'hijack' } })).status, 404);
      assert.equal((await s.call('DELETE', `/api/cockpit/entries/${e.id}`, { who: B })).status, 404);

      // A can edit remarks; an edit cannot change the source or add a signature
      r = await s.call('PUT', `/api/cockpit/entries/${e.id}`, { who: A, body: { remarks: 'edited', source: 'paper_import', debrief: { acsTasks: [] }, cfiSignature: 'x' } });
      assert.equal(r.status, 200);
      const ed = await r.json();
      assert.equal(ed.remarks, 'edited'); assert.equal(ed.source, 'debrief'); assert.deepEqual(ed.debrief.acsTasks, ['PA.III.B', 'PA.IV.B', 'PA.V.A']);
      assert.ok(!('cfiSignature' in ed));

      // pages: A's logbook shows the unsigned debrief entry, B's does not; debrief page save mode per session
      const logA = await (await s.call('GET', '/cockpit/logbook', { who: A })).text();
      const logB = await (await s.call('GET', '/cockpit/logbook', { who: B })).text();
      assert.match(logA, /DEBRIEF · UNSIGNED/); assert.doesNotMatch(logB, /DEBRIEF · UNSIGNED/);
      assert.match(await (await s.call('GET', '/cockpit/debrief', { who: A })).text(), /data-save="student"/);
      assert.match(await (await s.call('GET', '/cockpit/debrief')).text(), /data-save="signin"/);
      assert.match(await (await s.call('GET', '/cockpit/debrief?demo=1', { who: A })).text(), /data-save="student"/, '?demo=1 never downgrades a session');
    } finally { await s.close(); }
  });
});
