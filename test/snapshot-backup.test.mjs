/**
 * Tamper-evident logbook backup against Postgres (PILOTLOG_TEST_DATABASE_URL), wired like readApi:
 * ForeFlight CSV import -> append-only snapshot (+ pending anchor) -> Backups list / verify / download, undo adds an
 * "after undo" snapshot, tamper detection, authz (401 / 404), flags off (404, nothing anchors), the anchor queue with the
 * deterministic fake adapter (pending -> anchored, retry after failure, import unaffected), the scholarship tie-in
 * schema (CFI signature reference, evidence refs) and the migration rollback.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pg from 'pg';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { IMPORT_JSON_LIMIT } from '../pilotlog-cli/src/lib/logbook-import/service.mjs';
import { STRICT_CSP } from '../pilotlog-cli/src/lib/cockpit/csp.mjs';
import { migrateSnapshots, rollbackSnapshots, SNAPSHOT_TABLES, SNAPSHOT_MIGRATION } from '../pilotlog-cli/src/lib/snapshots/schema.mjs';
import { createSnapshotService } from '../pilotlog-cli/src/lib/snapshots/service.mjs';
import { registerSnapshotRoutes } from '../pilotlog-cli/src/lib/snapshots/routes.mjs';
import { processAnchorQueue } from '../pilotlog-cli/src/lib/snapshots/anchorQueue.mjs';
import { createFakeAnchorAdapter } from '../pilotlog-cli/src/lib/snapshots/anchor/adapter.mjs';
import { MAX_ANCHOR_ATTEMPTS } from '../pilotlog-cli/src/lib/snapshots/store.mjs';
import { snapshotBackupEnabled } from '../pilotlog-cli/src/lib/snapshots/flag.mjs';
import { sampleForeflightCsv, SAMPLE_BATCH_1, SAMPLE_BATCH_2 } from './fixtures/snapshot-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const BASE_ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test', PILOTLOG_IMPORT_COOLDOWN_MS: '0' };
const SNAP_ON = { ...BASE_ENV, PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'true' };
const ALL_ON = { ...SNAP_ON, PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: 'true', PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER: 'fake' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function withSchema(fn) {
  const schema = 's_' + process.pid + '_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query('CREATE SCHEMA ' + schema);
  const u = new URL(TEST_DB); u.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 10 });
  try {
    await migrate(pool); await migrateAccountsV2(pool);
    return await fn(pool);
  } finally {
    await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end();
  }
}

async function newAccount(pool, name) {
  const id = newStudentId();
  await pool.query("INSERT INTO students (id, display_name, status) VALUES ($1, $2, 'active')", [id, name]);
  return id;
}

/** readApi's wiring: v2 sessions, snapshot service + routes (when on), student routes with the hook, legacy guard, cockpit. */
async function boot(pool, { env = ALL_ON, adapter = null, migrateSnap = true } = {}) {
  if (migrateSnap) await migrateSnapshots(pool);
  const app = express();
  app.use('/api/cockpit/entries/import', express.json({ limit: IMPORT_JSON_LIMIT }));
  app.use(express.json());
  app.use('/js', express.static(path.join(ROOT, 'public/js')));
  registerAccountsV2(app, { pool, env, cleanupEveryMs: 0 });
  const service = snapshotBackupEnabled(env) ? createSnapshotService({ pool, env, adapter, startWorker: false, log: () => {} }) : null;
  if (service) registerSnapshotRoutes(app, { pool, escapeHtml: esc, env, service });
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env, snapshots: service });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-snap-')), readEntries: () => [], escapeHtml: esc, accounts: scope, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  const ids = { pilot: await newAccount(pool, 'Sample Pilot One'), other: await newAccount(pool, 'Sample Pilot Two'), cfi: await newAccount(pool, 'Sample CFI') };
  const cookies = {};
  for (const k of Object.keys(ids)) cookies[k] = 'pl_sid=' + (await createSession(pool, { studentId: ids[k] })).token;
  const call = (who, method, p, body) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: cookies[who] } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body !== undefined ? JSON.stringify(body) : undefined });
  const json = async (r) => ({ status: r.status, body: await r.json() });
  async function importCsv(who, text) {
    const prev = await json(await call(who, 'POST', '/api/cockpit/entries/import/preview', { text }));
    assert.equal(prev.status, 200, JSON.stringify(prev.body));
    const selected = prev.body.rows.filter((r) => r.selected).map((r) => r.id);
    assert.ok(selected.length > 0, 'preview selected rows');
    return json(await call(who, 'POST', '/api/cockpit/entries/import', { text, confirm: true, selected }));
  }
  const runQueue = (opts = {}) => processAnchorQueue({ pool, store: service.store, adapter: service.adapter, ...opts });
  return { base, ids, call, json, importCsv, service, runQueue, close: () => new Promise((r) => srv.close(r)) };
}

const snapRows = async (pool, owner) => (await pool.query('SELECT * FROM logbook_snapshots WHERE owner_account_id = $1 ORDER BY seq', [owner])).rows;

pgTest('import -> snapshot with link; each later import appends; earlier snapshots never change; undo adds an "after undo" snapshot', () => withSchema(async (pool) => {
  const s = await boot(pool, { adapter: createFakeAnchorAdapter({ env: ALL_ON }) });
  try {
    const r1 = await s.importCsv('pilot', sampleForeflightCsv(SAMPLE_BATCH_1));
    assert.equal(r1.status, 201, JSON.stringify(r1.body));
    assert.equal(r1.body.imported, SAMPLE_BATCH_1.length);
    assert.match(r1.body.snapshot.id, /^ls_[0-9a-f]{16}$/);
    assert.equal(r1.body.snapshot.href, '/backups/' + r1.body.snapshot.id);
    assert.equal(r1.body.snapshot.entryCount, 3); assert.equal(r1.body.snapshot.anchor, 'pending');
    let rows = await snapRows(pool, s.ids.pilot);
    assert.equal(rows.length, 1);
    const first = { ...rows[0] };
    assert.equal(first.reason, 'import'); assert.equal(first.import_batch_id, r1.body.batchId); assert.equal(first.seq, 1);
    assert.equal(sha(first.canonical_json), first.fingerprint_sha256);
    assert.equal(first.logbook_ref, 'student_docs:entries');
    assert.equal(first.entries_from.toISOString().slice(0, 10), '2026-09-02');
    // the snapshot is of the logbook AS STORED
    const doc = (await pool.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [s.ids.pilot])).rows[0].doc;
    assert.equal(JSON.parse(first.canonical_json).entries.length, doc.length);

    const r2 = await s.importCsv('pilot', sampleForeflightCsv(SAMPLE_BATCH_2));
    assert.equal(r2.status, 201);
    rows = await snapRows(pool, s.ids.pilot);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].entry_count, 5); assert.equal(rows[1].seq, 2);
    assert.deepEqual({ ...rows[0] }, first, 'the first snapshot is byte-for-byte unchanged');
    assert.notEqual(rows[1].fingerprint_sha256, first.fingerprint_sha256);

    // existing undo keeps working, and adds a snapshot instead of deleting any
    const u = await s.json(await s.call('pilot', 'POST', '/api/cockpit/entries/import/undo', { batchId: r2.body.batchId, confirm: true }));
    assert.equal(u.status, 200); assert.equal(u.body.removed, SAMPLE_BATCH_2.length);
    assert.match(u.body.snapshot.id, /^ls_/); assert.equal(u.body.snapshot.entryCount, 3);
    rows = await snapRows(pool, s.ids.pilot);
    assert.equal(rows.length, 3);
    assert.equal(rows[2].reason, 'undo'); assert.equal(rows[2].import_batch_id, r2.body.batchId);
    assert.equal(rows[2].fingerprint_sha256, first.fingerprint_sha256, 'after undo the logbook equals the first snapshot again: same hash');
    assert.deepEqual({ ...rows[0] }, first);
    // the listing marks the undone import
    const list = await s.json(await s.call('pilot', 'GET', '/api/v2/backups'));
    assert.deepEqual(list.body.snapshots.map((x) => [x.seq, x.reason, x.undoneLater]), [[3, 'undo', false], [2, 'import', true], [1, 'import', false]]);
    // a second undo of the same batch removes nothing and adds no snapshot (idempotent, unchanged behaviour)
    const u2 = await s.json(await s.call('pilot', 'POST', '/api/cockpit/entries/import/undo', { batchId: r2.body.batchId, confirm: true }));
    assert.equal(u2.body.removed, 0); assert.equal(u2.body.snapshot, undefined);
    assert.equal((await snapRows(pool, s.ids.pilot)).length, 3);
    // the import page carries the (hidden until used) snapshot link
    const page = await (await s.call('pilot', 'GET', '/cockpit/import')).text();
    assert.match(page, /id="imSnapLink" href="\/backups" hidden/);
  } finally { await s.close(); }
}));

pgTest('snapshots are append-only at the database level (UPDATE, DELETE, TRUNCATE refused)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    await s.importCsv('pilot', sampleForeflightCsv());
    const [row] = await snapRows(pool, s.ids.pilot);
    await assert.rejects(() => pool.query("UPDATE logbook_snapshots SET canonical_json = '{}' WHERE id = $1", [row.id]), /append-only \(UPDATE refused\)/);
    await assert.rejects(() => pool.query("UPDATE logbook_snapshots SET entry_count = 0 WHERE id = $1", [row.id]), /append-only/);
    await assert.rejects(() => pool.query('DELETE FROM logbook_snapshots WHERE id = $1', [row.id]), /append-only \(DELETE refused\)/);
    await assert.rejects(() => pool.query('TRUNCATE logbook_snapshots CASCADE'), /append-only \(TRUNCATE refused\)/);
    await assert.rejects(() => pool.query("DELETE FROM logbook_snapshot_anchors WHERE snapshot_id = $1", [row.id]), /never deleted/);
    await assert.rejects(() => pool.query("UPDATE logbook_snapshot_anchors SET fingerprint_sha256 = $2 WHERE snapshot_id = $1", [row.id, 'f'.repeat(64)]), /fixed|foreign key/);
    assert.equal((await snapRows(pool, s.ids.pilot))[0].canonical_json, row.canonical_json);
  } finally { await s.close(); }
}));

pgTest('verify succeeds; a tampered stored row fails verification (trigger disabled to simulate tampering)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    const id = r.body.snapshot.id;
    const ok = await s.json(await s.call('pilot', 'GET', '/api/v2/backups/' + id + '/verify'));
    assert.equal(ok.status, 200); assert.equal(ok.body.ok, true);
    assert.equal(ok.body.recomputedFingerprint, ok.body.storedFingerprint);
    assert.deepEqual(ok.body.checks, { hashMatches: true, canonical: true, anchorMatches: null });
    const okPage = await (await s.call('pilot', 'GET', '/backups/' + id + '?verify=1')).text();
    assert.match(okPage, /Verified: fingerprint matches/);
    // tamper: someone with database access edits one flight's total time
    await pool.query('ALTER TABLE logbook_snapshots DISABLE TRIGGER logbook_snapshots_append_only');
    await pool.query("UPDATE logbook_snapshots SET canonical_json = replace(canonical_json, '\"totalTime\":1.2', '\"totalTime\":2.2') WHERE id = $1", [id]);
    await pool.query('ALTER TABLE logbook_snapshots ENABLE TRIGGER logbook_snapshots_append_only');
    const bad = await s.json(await s.call('pilot', 'GET', '/api/v2/backups/' + id + '/verify'));
    assert.equal(bad.body.ok, false); assert.equal(bad.body.checks.hashMatches, false);
    assert.notEqual(bad.body.recomputedFingerprint, bad.body.storedFingerprint);
    const badPage = await (await s.call('pilot', 'GET', '/backups/' + id + '?verify=1')).text();
    assert.match(badPage, /Verification FAILED/);
  } finally { await s.close(); }
}));

pgTest('download: bundle and canonical file carry a matching hash; how-to-verify note; no other account data', () => withSchema(async (pool) => {
  const s = await boot(pool, { adapter: createFakeAnchorAdapter({ env: ALL_ON }) });
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    await s.runQueue();
    const id = r.body.snapshot.id;
    const d = await s.call('pilot', 'GET', '/api/v2/backups/' + id + '/download');
    assert.equal(d.status, 200);
    assert.match(d.headers.get('content-disposition'), new RegExp('attachment; filename="pilotlog-snapshot-' + id + '.json"'));
    assert.equal(d.headers.get('cache-control'), 'no-store');
    const bundle = await d.json();
    assert.equal(sha(bundle.canonical.json), bundle.fingerprint.sha256, 'sha256(canonical) == fingerprint');
    assert.equal(bundle.fingerprint.sha256, r.body.snapshot.fingerprint);
    assert.equal(bundle.snapshot.savedAt.length, 24); assert.equal(bundle.snapshot.entryCount, 3);
    assert.equal(bundle.anchor.status, 'anchored'); assert.match(bundle.anchor.txId, /^[0-9a-f]{64}$/);
    assert.ok(bundle.howToVerify.some((l) => /sha256sum/.test(l)));
    assert.match(bundle.note, /tamper-evident/i); assert.match(bundle.note, /not an FAA record/);
    assert.ok(!JSON.stringify(bundle).includes(s.ids.pilot), 'owner account id is not in the download');
    const c = await s.call('pilot', 'GET', '/api/v2/backups/' + id + '/canonical');
    const bytes = Buffer.from(await c.arrayBuffer());
    assert.equal(sha(bytes), bundle.fingerprint.sha256, 'sha256sum of the canonical file == fingerprint');
    assert.equal(bytes.toString('utf8'), bundle.canonical.json);
  } finally { await s.close(); }
}));

pgTest('authz: 401 signed out, 404 for another pilot (and ids cannot be probed)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    const id = r.body.snapshot.id;
    for (const p of ['/api/v2/backups', '/api/v2/backups/' + id, '/api/v2/backups/' + id + '/verify', '/api/v2/backups/' + id + '/download', '/api/v2/backups/' + id + '/canonical']) {
      assert.equal((await s.call(null, 'GET', p)).status, 401, p);
    }
    assert.equal((await s.call(null, 'GET', '/backups')).status, 401);
    assert.equal((await s.call(null, 'GET', '/backups/' + id)).status, 401);
    assert.equal((await s.call(null, 'POST', '/api/v2/backups/' + id + '/anchor/retry', {})).status, 401);
    for (const p of ['/api/v2/backups/' + id, '/api/v2/backups/' + id + '/verify', '/api/v2/backups/' + id + '/download', '/api/v2/backups/' + id + '/canonical']) {
      const x = await s.call('other', 'GET', p);
      assert.equal(x.status, 404, p);
      assert.deepEqual(await x.json(), { error: 'not found' });
      const unknown = await s.call('other', 'GET', p.replace(id, 'ls_0000000000000000'));
      assert.equal(unknown.status, 404, 'unknown id answers the same');
    }
    assert.equal((await s.call('other', 'GET', '/backups/' + id)).status, 404);
    assert.equal((await s.call('other', 'POST', '/api/v2/backups/' + id + '/anchor/retry', {})).status, 404);
    assert.deepEqual((await s.json(await s.call('other', 'GET', '/api/v2/backups'))).body.snapshots, []);
    // a cross-origin write is refused before anything else
    const evil = await fetch(s.base + '/api/v2/backups/' + id + '/anchor/retry', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
    assert.equal(evil.status, 403);
  } finally { await s.close(); }
}));

pgTest('HTML pages: strict CSP, no inline script/style/handlers, tamper-evident wording, never an FAA/legal claim', () => withSchema(async (pool) => {
  const s = await boot(pool, { adapter: createFakeAnchorAdapter({ env: ALL_ON }) });
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    await s.runQueue();
    for (const p of ['/backups', '/backups/' + r.body.snapshot.id, '/backups/' + r.body.snapshot.id + '?verify=1']) {
      const res = await s.call('pilot', 'GET', p);
      assert.equal(res.status, 200, p);
      assert.equal(res.headers.get('content-security-policy'), STRICT_CSP);
      assert.ok(!/unsafe-inline|unsafe-eval|wasm-unsafe-eval/.test(res.headers.get('content-security-policy')));
      const html = await res.text();
      assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html.replace(/<script type="application\/json"[^>]*>[\s\S]*?<\/script>/g, '')), 'no inline <script> in ' + p);
      assert.ok(!/<style/i.test(html) && !/\sstyle="/i.test(html) && !/\son[a-z]+=/i.test(html), 'no inline style/handlers in ' + p);
      assert.match(html, /tamper-evident/i);
      assert.ok(!/FAA[- ]compliant|legally valid(?! )/i.test(html.replace(/does not make any entry legally valid/g, '')), 'no compliance claim');
    }
    const detail = await (await s.call('pilot', 'GET', '/backups/' + r.body.snapshot.id)).text();
    assert.match(detail, /Midnight anchor/); assert.match(detail, /Transaction/); assert.match(detail, /fake-midnight/);
    assert.equal((await s.call('pilot', 'GET', '/js/backups/backups.js')).status, 200);
  } finally { await s.close(); }
}));

pgTest('flags off: routes 404, import answers as before (no snapshot field), nothing is migrated or anchored', () => withSchema(async (pool) => {
  // 1) both off: no tables (migrate() above ran with the flag off), no routes, unchanged import body
  assert.equal(snapshotBackupEnabled(process.env), false, 'the test process itself has the flag off');
  assert.equal((await pool.query("SELECT to_regclass('logbook_snapshots') AS t")).rows[0].t, null);
  const off = await boot(pool, { env: BASE_ENV, migrateSnap: false });
  try {
    for (const p of ['/backups', '/backups/ls_0000000000000000', '/api/v2/backups', '/api/v2/backups/ls_0000000000000000/verify']) {
      assert.equal((await off.call('pilot', 'GET', p)).status, 404, p);
    }
    const r = await off.importCsv('pilot', sampleForeflightCsv());
    assert.equal(r.status, 201); assert.equal('snapshot' in r.body, false);
    assert.deepEqual(Object.keys(r.body).sort(), ['batchId', 'format', 'ignored', 'imported', 'ok', 'totalHours', 'unsigned']);
  } finally { await off.close(); }
  // 2) snapshots on, anchoring off: snapshots are taken, no anchor rows, the adapter is never called
  const fake = createFakeAnchorAdapter({ env: SNAP_ON });
  const s = await boot(pool, { env: SNAP_ON, adapter: fake });
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    assert.equal(r.body.snapshot.anchor, 'off');
    assert.equal(Number((await pool.query('SELECT count(*) FROM logbook_snapshot_anchors')).rows[0].count), 0);
    const q = await processAnchorQueue({ pool, store: s.service.store, adapter: fake });
    assert.equal(q.processed, 0); assert.equal(fake.calls.length, 0);
    const html = await (await s.call('pilot', 'GET', '/backups')).text();
    assert.match(html, /Not anchored \(anchoring off\)/);
    assert.equal((await s.call('pilot', 'POST', '/api/v2/backups/' + r.body.snapshot.id + '/anchor/retry', {})).status, 409);
  } finally { await s.close(); }
}));

pgTest('anchor queue: pending -> anchored; failures are retried with backoff; import never fails because anchoring failed; only the fingerprint reaches the adapter', () => withSchema(async (pool) => {
  let now = new Date(Date.now() + 5_000); // rows are created with next_attempt_at = now() (DB clock)
  const fake = createFakeAnchorAdapter({ env: ALL_ON, failTimes: 2, clock: () => now });
  const s = await boot(pool, { adapter: fake });
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    assert.equal(r.status, 201, 'import succeeds while the adapter is failing');
    const id = r.body.snapshot.id;
    const status = async () => (await pool.query('SELECT * FROM logbook_snapshot_anchors WHERE snapshot_id = $1', [id])).rows[0];
    assert.equal((await status()).status, 'pending');
    let q = await s.runQueue({ now: () => now });
    assert.deepEqual([q.processed, q.failed], [1, 1]);
    let a = await status();
    assert.equal(a.status, 'failed'); assert.equal(a.attempts, 1); assert.match(a.last_error, /simulated network failure/);
    assert.equal(a.next_attempt_at.getTime(), now.getTime() + 30_000);
    q = await s.runQueue({ now: () => now });
    assert.equal(q.processed, 0, 'not retried before next_attempt_at');
    now = new Date(now.getTime() + 31_000);
    await s.runQueue({ now: () => now });
    a = await status();
    assert.equal(a.attempts, 2); assert.equal(a.next_attempt_at.getTime(), now.getTime() + 60_000, 'backoff doubles');
    // the pilot asks for a retry now
    assert.equal((await s.call('pilot', 'POST', '/api/v2/backups/' + id + '/anchor/retry', {})).status, 200);
    await s.runQueue({ now: () => new Date(Date.now() + 1000) });
    a = await status();
    assert.equal(a.status, 'anchored'); assert.equal(a.attempts, 3); assert.equal(a.last_error, null); assert.equal(a.next_attempt_at, null);
    assert.equal(a.fingerprint_sha256, r.body.snapshot.fingerprint);
    assert.equal(a.tx_id, sha('fake-midnight-tx:' + r.body.snapshot.fingerprint));
    assert.equal(a.adapter, 'fake');
    await assert.rejects(() => pool.query("UPDATE logbook_snapshot_anchors SET status = 'failed' WHERE snapshot_id = $1", [id]), /anchored row is final/);
    assert.equal((await s.call('pilot', 'POST', '/api/v2/backups/' + id + '/anchor/retry', {})).status, 409, 'nothing to retry once anchored');
    // the adapter only ever saw the fingerprint, one argument per call
    assert.equal(fake.calls.length, 3);
    for (const args of fake.calls) { assert.equal(args.length, 1); assert.equal(args[0], r.body.snapshot.fingerprint); }
    // rewriting BOTH the text and its fingerprint (trigger disabled) is still blocked: the anchor row pins the fingerprint
    await pool.query('ALTER TABLE logbook_snapshots DISABLE TRIGGER logbook_snapshots_append_only');
    try {
      await assert.rejects(() => pool.query("UPDATE logbook_snapshots SET canonical_json = '{}', fingerprint_sha256 = $2 WHERE id = $1", [id, sha('{}')]), /foreign key/);
    } finally { await pool.query('ALTER TABLE logbook_snapshots ENABLE TRIGGER logbook_snapshots_append_only'); }
    // verify now also checks the anchored fingerprint
    const v = await s.json(await s.call('pilot', 'GET', '/api/v2/backups/' + id + '/verify'));
    assert.deepEqual(v.body.checks, { hashMatches: true, canonical: true, anchorMatches: true });
    // an adapter that always throws: the import is still 201, the row ends 'failed' with retries used up
    const broken = { name: 'broken', network: 'x', calls: [], async anchor(fp) { this.calls.push(fp); throw new Error('node unreachable'); } };
    const r2 = await s.importCsv('pilot', sampleForeflightCsv([{ Date: '2026-11-01', AircraftID: 'N0000X', From: 'KXYZ', To: 'KXYZ', TotalTime: '1.0', DualReceived: '1.0' }]));
    assert.equal(r2.status, 201);
    for (let i = 0; i < MAX_ANCHOR_ATTEMPTS + 2; i++) await processAnchorQueue({ pool, store: s.service.store, adapter: broken, now: () => new Date(Date.now() + (i + 1) * 3_700_000) });
    const b = (await pool.query('SELECT * FROM logbook_snapshot_anchors WHERE snapshot_id = $1', [r2.body.snapshot.id])).rows[0];
    assert.equal(b.status, 'failed'); assert.equal(b.attempts, MAX_ANCHOR_ATTEMPTS); assert.equal(b.next_attempt_at, null);
    assert.equal(broken.calls.length, MAX_ANCHOR_ATTEMPTS, 'stops after the attempt budget');
    const html = await (await s.call('pilot', 'GET', '/backups/' + r2.body.snapshot.id)).text();
    assert.match(html, /Anchor failed · retries used up/); assert.match(html, /data-retry-anchor=/);
  } finally { await s.close(); }
}));

pgTest('anchor queue: when the network is down, one failed attempt ends the batch (other rows stay pending for the next run)', () => withSchema(async (pool) => {
  const broken = { name: 'broken', network: 'x', calls: [], async anchor(fp) { this.calls.push(fp); throw new Error('node unreachable'); } };
  const s = await boot(pool, { adapter: broken });
  try {
    const r1 = await s.importCsv('pilot', sampleForeflightCsv());
    const r2 = await s.importCsv('pilot', sampleForeflightCsv([{ Date: '2026-11-02', AircraftID: 'N0000X', From: 'KXYZ', To: 'KQRS', TotalTime: '1.2', DualReceived: '1.2' }]));
    assert.equal(r1.status, 201); assert.equal(r2.status, 201);
    const q = await processAnchorQueue({ pool, store: s.service.store, adapter: broken, now: () => new Date(Date.now() + 5_000) });
    assert.deepEqual([q.processed, q.failed, broken.calls.length], [1, 1, 1]);
    const rows = (await pool.query('SELECT status, attempts FROM logbook_snapshot_anchors ORDER BY status')).rows;
    assert.deepEqual(rows.map((x) => x.status + ':' + x.attempts), ['failed:1', 'pending:0']);
  } finally { await s.close(); }
}));

pgTest('a snapshot failure never fails the import (the import is saved; the response carries a warning)', () => withSchema(async (pool) => {
  const s = await boot(pool, { env: SNAP_ON });
  try {
    // break the snapshot insert only (simulated outage of the backup table)
    await pool.query('ALTER TABLE logbook_snapshots ADD CONSTRAINT test_block CHECK (entry_count < 0) NOT VALID');
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    assert.equal(r.status, 201); assert.equal(r.body.imported, 3);
    assert.equal(r.body.snapshot, null); assert.match(r.body.snapshotWarning, /could not be saved/);
    const doc = (await pool.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [s.ids.pilot])).rows[0].doc;
    assert.equal(doc.length, 3);
  } finally { await s.close(); }
}));

pgTest('scholarship tie-in (schema only): coverage fields, nullable CFI signature reference, evidence refs pinned to a fingerprint', () => withSchema(async (pool) => {
  const s = await boot(pool, { adapter: createFakeAnchorAdapter({ env: ALL_ON }) });
  try {
    const r = await s.importCsv('pilot', sampleForeflightCsv());
    await s.runQueue();
    const id = r.body.snapshot.id, fp = r.body.snapshot.fingerprint;
    const store = s.service.store;
    let snap = await store.get(s.ids.pilot, id);
    assert.equal(snap.ownerAccountId, s.ids.pilot); assert.equal(snap.logbookRef, 'student_docs:entries');
    assert.equal(snap.entriesFrom, '2026-09-02'); assert.equal(snap.entriesTo, '2026-09-16');
    assert.ok(snap.createdAt); assert.equal(snap.cfiSignature, null, 'not signed by default');
    // CFI signature reference: one per snapshot, pinned to the snapshot's fingerprint, append-only
    const sig = await store.recordCfiSignature({ snapshotId: id, cfiAccountId: s.ids.cfi });
    assert.equal(sig.snapshot_id, id);
    snap = await store.get(s.ids.pilot, id);
    assert.equal(snap.cfiSignature.cfiAccountId, s.ids.cfi); assert.equal(snap.cfiSignature.fingerprint, fp); assert.equal(snap.cfiSignature.method, 'session_attestation');
    await assert.rejects(() => store.recordCfiSignature({ snapshotId: id, cfiAccountId: s.ids.cfi }), /duplicate key/);
    await assert.rejects(() => pool.query("INSERT INTO logbook_snapshot_cfi_signatures (snapshot_id, fingerprint_sha256, cfi_account_id) VALUES ($1, $2, $3)", [id, 'a'.repeat(64), s.ids.cfi]), /duplicate key|foreign key/);
    await assert.rejects(() => pool.query('UPDATE logbook_snapshot_cfi_signatures SET signed_at = now()'), /append-only/);
    await assert.rejects(() => pool.query('DELETE FROM logbook_snapshot_cfi_signatures'), /append-only/);
    await assert.rejects(() => pool.query("INSERT INTO logbook_snapshot_cfi_signatures (snapshot_id, fingerprint_sha256, cfi_account_id, method) VALUES ($1, $2, $3, 'wet_ink')", [id, fp, s.ids.cfi]), /check constraint/);
    // evidence refs: a future scholarship milestone points at this exact anchored snapshot
    const ref = await store.addEvidenceRef({ subjectType: 'scholarship_milestone', subjectId: 'ms_sample_0001', snapshotId: id, createdBy: s.ids.cfi, note: 'SAMPLE' });
    assert.equal(ref.fingerprint_sha256, fp);
    const ev = await store.evidenceFor('scholarship_milestone', 'ms_sample_0001');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].snapshotId, ev[0].fingerprint, ev[0].anchorStatus, ev[0].cfiSigned, ev[0].entriesFrom, ev[0].entriesTo], [id, fp, 'anchored', true, '2026-09-02', '2026-09-16']);
    assert.deepEqual(await store.evidenceFor('scholarship_milestone', 'nope'), []);
    await assert.rejects(() => store.addEvidenceRef({ subjectType: 'scholarship_milestone', subjectId: 'ms_sample_0001', snapshotId: id }), /duplicate key/);
    await assert.rejects(() => pool.query("INSERT INTO snapshot_evidence_refs (subject_type, subject_id, snapshot_id, fingerprint_sha256) VALUES ('scholarship_milestone', 'x', $1, $2)", [id, 'b'.repeat(64)]), /foreign key/, 'an evidence ref cannot claim a different fingerprint');
    await assert.rejects(() => pool.query("INSERT INTO snapshot_evidence_refs (subject_type, subject_id, snapshot_id, fingerprint_sha256) VALUES ('Bad Type!', 'x', $1, $2)", [id, fp]), /check constraint/);
    await assert.rejects(() => pool.query('UPDATE snapshot_evidence_refs SET note = NULL'), /append-only/);
    await assert.rejects(() => pool.query('DELETE FROM snapshot_evidence_refs'), /append-only/);
    assert.equal(await store.addEvidenceRef({ subjectType: 'scholarship_milestone', subjectId: 'x', snapshotId: 'ls_0000000000000000' }), null, 'unknown snapshot: nothing inserted');
  } finally { await s.close(); }
}));

pgTest('migration is additive, idempotent and rolls back cleanly (only its own tables, functions and log row)', () => withSchema(async (pool) => {
  const before = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  const sid = await newAccount(pool, 'Sample Pilot');
  await pool.query("INSERT INTO student_docs (student_id, kind, doc) VALUES ($1, 'entries', '[]')", [sid]);
  assert.equal((await migrateSnapshots(pool)).applied, true);
  assert.equal((await migrateSnapshots(pool)).applied, false, 'second run is a no-op');
  const mid = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(mid.filter((t) => !before.includes(t)).sort(), [...SNAPSHOT_TABLES].sort());
  const store = (await import('../pilotlog-cli/src/lib/snapshots/store.mjs')).createSnapshotStore({ pool });
  await store.createSnapshot(sid, { reason: 'import', batchId: 'abcdefabcdef', queueAnchor: true });
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM accounts_migration_log WHERE kind = $1 AND name = $2', ['ddl', SNAPSHOT_MIGRATION])).rows[0].n, 1);
  assert.equal((await rollbackSnapshots(pool)).rolledBack, true);
  const after = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(after, before, 'exactly the pre-migration tables remain');
  const fns = (await pool.query("SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = current_schema() AND proname LIKE 'logbook_snapshot%'")).rows;
  assert.deepEqual(fns, []);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM accounts_migration_log WHERE kind = $1 AND name = $2', ['ddl', SNAPSHOT_MIGRATION])).rows[0].n, 0);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM students WHERE id = $1', [sid])).rows[0].n, 1, 'accounts untouched');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM student_docs WHERE student_id = $1", [sid])).rows[0].n, 1, 'logbook untouched');
  assert.equal((await rollbackSnapshots(pool)).rolledBack, false, 'rollback is idempotent');
  assert.equal((await migrateSnapshots(pool)).applied, true, 'and can be re-applied');
}));
