/**
 * Checkride Countdown wired into accounts v2: per-student persistence (student_countdown), additive +
 * reversible migration, and student isolation. Postgres tests run when PILOTLOG_TEST_DATABASE_URL is set;
 * each uses a throwaway schema.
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
import { migrateCountdown, rollbackCountdown, createCountdownStore, COUNTDOWN_MIGRATION } from '../pilotlog-cli/src/lib/accounts/countdownStore.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { registerCheckrideRoutes } from '../pilotlog-cli/src/checkrideRoutes.mjs';
import { applyCountdownPatch, normalizeCountdownDoc, configFromDoc, computeCountdown, countdownDemo } from '../pilotlog-cli/src/lib/checkride/countdown.mjs';
import { renderCountdownPage } from '../pilotlog-cli/src/lib/cockpit/countdownPage.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';

const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── always (no DB) ───────────────────────────────────────────────────────────
test('patch validation: dates, stage keys, manual keys, unknown fields, booleans', () => {
  const d = applyCountdownPatch(null, { targetFinish: '2027-02-15', writtenExpires: '2027-03-12', writtenExpiresExact: true,
    stageChecks: { stage1: { done: true, date: '2026-12-10' } }, manual: { pattern: true } });
  assert.deepEqual(d, { version: 1, targetFinish: '2027-02-15', writtenExpires: '2027-03-12', writtenExpiresExact: true,
    stageChecks: { stage1: { done: true, date: '2026-12-10' } }, manual: { pattern: true } });
  const un = applyCountdownPatch(d, { stageChecks: { stage1: { done: false } }, manual: { pattern: false }, targetFinish: null });
  assert.deepEqual(un.stageChecks, {}); assert.deepEqual(un.manual, {}); assert.equal(un.targetFinish, undefined);
  for (const bad of [
    { studentId: 'st_' + 'a'.repeat(24) }, { targetFinish: '2027-02-30' }, { targetFinish: '02/28/2027' }, { writtenExpires: '1999-01-01' },
    { stageChecks: { stage9: { done: true } } }, { stageChecks: { stage1: { done: 'yes' } } }, { manual: { anything: true } },
    { manual: { pattern: 1 } }, { writtenExpiresExact: 'true' }, [], null,
  ]) assert.throws(() => applyCountdownPatch(null, bad), undefined, JSON.stringify(bad));
});

test('normalize drops hand-edited junk; configFromDoc feeds computeCountdown', () => {
  const n = normalizeCountdownDoc({ targetFinish: 'nope', stageChecks: { stage2: { done: true, date: 'x' }, evil: { done: true } }, manual: { simDevice: true, x: true }, extra: 1 });
  assert.deepEqual(n, { version: 1, stageChecks: { stage2: { done: true, date: null } }, manual: { simDevice: true } });
  const cfg = configFromDoc({ targetFinish: '2027-01-31', stageChecks: { stage1: { done: true, date: '2026-12-01' } } });
  const cd = computeCountdown([], cfg, { asOf: '2026-11-30' });
  assert.equal(cd.deadlines.targetFinish.date, '2027-01-31');
  assert.equal(cd.stageChecks.done, 1);
  assert.equal(cd.deadlines.writtenExpires.date, '2027-03-31', 'default expiry when not saved');
});

test('page: editable shows controls + script; sample/legacy are read-only; nav has Countdown after Training', () => {
  const d = countdownDemo();
  const cd = computeCountdown(d.entries, d.config, { asOf: '2026-11-30' });
  const ed = renderCountdownPage(esc, { cd, editable: true, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: true } } });
  assert.equal((ed.match(/data-stage="stage\d"/g) || []).length, 3);
  assert.equal((ed.match(/data-manual="/g) || []).length, 3);
  // strict CSP: the save handler is the external /js/cockpit/countdown.js (only referenced when editable)
  const cdJs = fs.readFileSync(new URL('../public/js/cockpit/countdown.js', import.meta.url), 'utf8');
  assert.ok(ed.includes('id="cd-dates"') && ed.includes('src="/js/cockpit/countdown.js"') && cdJs.includes('/api/cockpit/countdown') && ed.includes('Saved to your account'));
  assert.ok(!/studentId|st_[0-9a-f]{24}/.test(cdJs), 'client never sends a student id');
  const demo = renderCountdownPage(esc, { cd, demo: true });
  assert.ok(!demo.includes('data-stage=') && !demo.includes('id="cd-dates"') && !demo.includes('/api/cockpit/countdown') && !demo.includes('js/cockpit/countdown.js') && demo.includes('SAMPLE data'));
  assert.match(demo, /<a class="on" href="\/cockpit\/countdown\?demo=1" aria-current="page" role="menuitem">Checkride Countdown<\/a>/);
  const labels = COCKPIT_NAV.map((n) => n.label);
  assert.equal(labels.indexOf('Countdown'), labels.indexOf('Training') + 1);
});

// ── Postgres ─────────────────────────────────────────────────────────────────
async function withSchema(fn, { countdown = true } = {}) {
  const schema = `s_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const u = new URL(TEST_DB); u.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 12 });
  try { await migrate(pool); await migrateAccountsV2(pool); if (countdown) await migrateCountdown(pool); return await fn(pool, schema); }
  finally { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); }
}
async function student(pool) {
  const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]);
  const s = await createSession(pool, { studentId: id });
  return { id, cookie: `pl_sid=${s.token}` };
}
async function serve(pool) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cd-'));
  const app = express(); app.use(express.json());
  assert.equal(registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 }).enabled, true);
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  registerCheckrideRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, safeJsonForScript: JSON.stringify });
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = (method, p, { who = null, body, origin = base } = {}) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: who.cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { call, close: () => new Promise((r) => srv.close(r)) };
}
/** Every table/column/type/nullability/default + constraint in the schema. */
async function snapshot(pool, schema) {
  const cols = (await pool.query(`SELECT table_name, column_name, data_type, is_nullable, column_default FROM information_schema.columns
    WHERE table_schema = $1 ORDER BY table_name, column_name`, [schema])).rows;
  const cons = (await pool.query(`SELECT conrelid::regclass::text AS t, conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
    WHERE connamespace = $1::regnamespace ORDER BY 1, 2`, [schema])).rows;
  const idx = (await pool.query(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = $1 ORDER BY 1, 2`, [schema])).rows;
  return { cols, cons, idx };
}
const without = (snap, table) => ({ cols: snap.cols.filter((c) => c.table_name !== table), cons: snap.cons.filter((c) => !c.t.endsWith(table)),
  idx: snap.idx.filter((i) => i.tablename !== table) });

pgTest('migration is additive, idempotent and reversible (only student_countdown changes; other data intact)', () => withSchema(async (pool, schema) => {
  const a = await student(pool);
  await pool.query(`INSERT INTO student_docs (student_id, kind, doc) VALUES ($1, 'entries', '[{"id":"0123456789abcdef","totalTime":1.2}]')`, [a.id]);
  const before = await snapshot(pool, schema);
  const docsBefore = (await pool.query('SELECT student_id, kind, doc FROM student_docs ORDER BY 1, 2')).rows;

  assert.deepEqual(await migrateCountdown(pool), { applied: true });
  assert.deepEqual(await migrateCountdown(pool), { applied: false }, 'idempotent');
  const up = await snapshot(pool, schema);
  assert.deepEqual(without(up, 'student_countdown'), before, 'nothing outside student_countdown changed');
  assert.deepEqual(up.cols.filter((c) => c.table_name === 'student_countdown').map((c) => c.column_name), ['doc', 'student_id', 'updated_at']);
  const log = await pool.query("SELECT count(*)::int AS n FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [COUNTDOWN_MIGRATION]);
  assert.equal(log.rows[0].n, 1);

  const store = createCountdownStore({ pool });
  await store.put(a.id, applyCountdownPatch(null, { stageChecks: { stage1: { done: true, date: '2026-12-10' } } }));
  await assert.rejects(store.put('st_' + '0'.repeat(24), {}), /foreign key|violates/i, 'FK to students');
  await assert.rejects(store.get('../etc'), /invalid student id/);

  assert.deepEqual(await rollbackCountdown(pool), { rolledBack: true, rowsDiscarded: 1 });
  assert.deepEqual(await rollbackCountdown(pool), { rolledBack: false, rowsDiscarded: 0 }, 'rollback idempotent');
  assert.deepEqual(await snapshot(pool, schema), before, 'schema identical to pre-migration');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM accounts_migration_log WHERE name = $1", [COUNTDOWN_MIGRATION])).rows[0].n, 0);
  assert.deepEqual((await pool.query('SELECT student_id, kind, doc FROM student_docs ORDER BY 1, 2')).rows, docsBefore, 'student data untouched');

  assert.deepEqual(await migrateCountdown(pool), { applied: true }, 're-apply after rollback');
  assert.equal(await createCountdownStore({ pool }).get(a.id), null);
}, { countdown: false }));

pgTest('db.migrate() applies the countdown table when accounts v2 is on', () => withSchema(async (pool) => {
  const prev = process.env.PILOTLOG_ACCOUNTS_V2;
  process.env.PILOTLOG_ACCOUNTS_V2 = 'true';
  try { await migrate(pool); } finally { if (prev === undefined) delete process.env.PILOTLOG_ACCOUNTS_V2; else process.env.PILOTLOG_ACCOUNTS_V2 = prev; }
  const { rows } = await pool.query("SELECT to_regclass('student_countdown') IS NOT NULL AS present");
  assert.equal(rows[0].present, true);
}, { countdown: false }));

pgTest('isolation: each student sees only their own logbook and saved countdown; signed-out is SAMPLE; writes guarded', () => withSchema(async (pool) => {
  const h = await serve(pool);
  try {
    const a = await student(pool), b = await student(pool);
    // A: 7.3 hrs, B: 12.9 hrs — distinct totals so leaks are visible on the page.
    for (const e of [{ date: '2026-10-01', totalTime: 3.1 }, { date: '2026-10-08', totalTime: 4.2, simulatedInstrument: 1.0 }])
      assert.equal((await h.call('POST', '/api/cockpit/entries', { who: a, body: { ...e, from: 'KAPA' } })).status, 201);
    const bSolo = await (await h.call('POST', '/api/cockpit/entries', { who: b, body: { date: '2026-10-02', totalTime: 12.9, solo: 12.9, from: 'KBJC' } })).json();
    assert.ok(bSolo.id);
    // B logs long-XC details on B's own flight through the checkride tracker; must not affect A.
    assert.equal((await h.call('PUT', `/api/checkride/flights/${bSolo.id}`, { who: b, body: { towerFullStops: 3 } })).status, 200);

    // A saves ticks + dates.
    let r = await h.call('PUT', '/api/cockpit/countdown', { who: a, body: { targetFinish: '2027-01-31', stageChecks: { stage1: { done: true, date: '2026-12-10' } }, manual: { pattern: true } } });
    assert.equal(r.status, 200, await r.clone().text());
    // A cannot address B: the API has no student id input, and smuggling one is rejected.
    r = await h.call('PUT', '/api/cockpit/countdown', { who: a, body: { studentId: b.id, stageChecks: { stage2: { done: true } } } });
    assert.equal(r.status, 400);

    const ja = await (await h.call('GET', '/api/cockpit/countdown', { who: a })).json();
    const jb = await (await h.call('GET', '/api/cockpit/countdown?demo=1', { who: b })).json();
    assert.equal(ja.countdown.minimums.loggedHours, 7.3);
    assert.equal(ja.countdown.minimums.byKey.instrument.actual, 1);
    assert.equal(ja.countdown.minimums.byKey.soloTowerOps.actual, 0, "B's flight details never reach A");
    assert.equal(ja.countdown.stageChecks.done, 1);
    assert.equal(ja.countdown.deadlines.targetFinish.date, '2027-01-31');
    assert.equal(jb.demo, false, '?demo=1 ignored for a session');
    assert.equal(jb.countdown.minimums.loggedHours, 12.9);
    assert.equal(jb.countdown.minimums.byKey.soloTowerOps.actual, 3);
    assert.equal(jb.countdown.stageChecks.done, 0, "A's ticks never reach B");
    assert.deepEqual(jb.doc, { version: 1, stageChecks: {}, manual: {} });
    assert.equal(jb.countdown.deadlines.targetFinish.date, '2027-02-28');

    const pa = await (await h.call('GET', '/cockpit/countdown', { who: a })).text();
    const pb = await (await h.call('GET', '/cockpit/countdown?demo=1', { who: b })).text();
    assert.ok(pa.includes('7.3 HRS') && !pa.includes('12.9 HRS') && pa.includes('Saved to your account') && pa.includes('data-stage="stage1" data-done="true"'));
    assert.ok(pb.includes('12.9 HRS') && !pb.includes('7.3 HRS') && pb.includes('data-stage="stage1" data-done="false"') && !pb.includes('SAMPLE data'));
    assert.ok(pa.includes('data-manual="pattern" checked') && !pb.includes('data-manual="pattern" checked'));

    // Signed out: SAMPLE page, read-only, and writes are 401; cross-origin writes 403.
    const out = await (await h.call('GET', '/cockpit/countdown')).text();
    assert.ok(out.includes('SAMPLE data') && !out.includes('7.3 HRS') && !out.includes('12.9 HRS') && !out.includes('id="cd-dates"'));
    assert.equal((await h.call('GET', '/api/cockpit/countdown')).status, 200);
    assert.equal((await h.call('PUT', '/api/cockpit/countdown', { body: { manual: { pattern: true } } })).status, 401);
    assert.equal((await h.call('PUT', '/api/cockpit/countdown', { who: a, origin: 'https://evil.example', body: { manual: { simDevice: true } } })).status, 403);
    assert.equal((await h.call('PUT', '/api/cockpit/countdown', { who: a, body: { targetFinish: '2027-13-01' } })).status, 400);

    // DB rows: exactly one countdown row, owned by A.
    const rows = (await pool.query('SELECT student_id, doc FROM student_countdown')).rows;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].student_id, a.id);
    assert.equal(rows[0].doc.manual.simDevice, undefined);
  } finally { await h.close(); }
}));

pgTest('missing countdown table (migration not yet run): page still renders defaults, write fails closed', () => withSchema(async (pool) => {
  const h = await serve(pool);
  try {
    const a = await student(pool);
    const r = await h.call('GET', '/cockpit/countdown', { who: a });
    assert.equal(r.status, 200);
    assert.ok((await r.text()).includes('CHECKRIDE COUNTDOWN'));
    assert.equal((await h.call('PUT', '/api/cockpit/countdown', { who: a, body: { manual: { pattern: true } } })).status, 500);
  } finally { await h.close(); }
}, { countdown: false }));
