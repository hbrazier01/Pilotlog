/**
 * Scholarship prototype — end to end against Postgres (PILOTLOG_TEST_DATABASE_URL):
 * sponsor creates a $5,000 award with "completed first solo earns 20%", the student logs a solo flight, only the
 * assigned CFI can confirm from their own session, and the sponsor sees a $1,000 Payable installment with evidence.
 * Also: pre-period solo stays pending, non-assigned CFI 403, unauthenticated 401, client reviewer fields ignored,
 * duplicate + concurrent confirmations leave one row (UNIQUE constraint too), flag off = 404, migration rollback.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pg from 'pg';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { migrateScholarship, rollbackScholarship, SCHOLARSHIP_TABLES, SCHOLARSHIP_MIGRATION } from '../pilotlog-cli/src/lib/scholarship/schema.mjs';
import { registerScholarshipRoutes, SCHOLARSHIP_HEADERS } from '../pilotlog-cli/src/lib/scholarship/routes.mjs';
import { seedScholarshipSample, SAMPLE_PAYEE } from '../pilotlog-cli/src/lib/scholarship/seed.mjs';
import { STRICT_CSP } from '../pilotlog-cli/src/lib/cockpit/csp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_ENABLE_SCHOLARSHIP: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function withSchema(fn) {
  const schema = 's_' + process.pid + '_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query('CREATE SCHEMA ' + schema);
  const u = new URL(TEST_DB); u.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 12 });
  try {
    await migrate(pool); await migrateAccountsV2(pool);
    return await fn(pool, u.toString());
  } finally {
    await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end();
  }
}

/** The same wiring readApi does with both flags on: v2 sessions, student routes, scholarship routes, legacy write guard. */
async function boot(pool) {
  await migrateScholarship(pool);
  const accts = await seedScholarshipSample(pool);
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.join(ROOT, 'public/js')));
  registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 });
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  registerScholarshipRoutes(app, { pool, escapeHtml: esc, env: ENV });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-sch-')), readEntries: () => [], escapeHtml: esc, accounts: scope, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  const cookies = {};
  for (const k of ['sponsor', 'student', 'cfiAssigned', 'cfiOther']) cookies[k] = 'pl_sid=' + (await createSession(pool, { studentId: accts[k].id })).token;
  const call = (who, method, p, body) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: cookies[who] } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body !== undefined ? JSON.stringify(body) : undefined });
  const json = async (r) => ({ status: r.status, body: await r.json() });
  return { base, accts, call, json, close: () => new Promise((r) => srv.close(r)) };
}

const TERMS = (accts, over = {}) => ({ title: 'First-solo scholarship (sample)', recipientEmail: accts.student.email, cfiAccountId: accts.cfiAssigned.id,
  payeeId: SAMPLE_PAYEE.id, startsOn: '2026-11-01', endsOn: '2027-04-30', amount: '5000', percent: '20', milestone: 'first_solo', ...over });

async function createAward(s, over) {
  const r = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, over)));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function logFlight(s, entry) {
  const r = await s.json(await s.call('student', 'POST', '/api/cockpit/entries', { totalTime: 1.2, dayLandings: 3, from: 'KXYZ', ...entry }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const view = async (s, who, id) => s.json(await s.call(who, 'GET', '/api/v2/scholarship/awards/' + id));
const rowCount = async (pool, awardId) => Number((await pool.query('SELECT count(*)::int AS n FROM scholarship_installments WHERE award_id = $1', [awardId])).rows[0].n);

pgTest('end to end: award -> solo flight -> Awaiting CFI confirmation -> assigned CFI confirms -> sponsor sees $1,000 Payable with evidence', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    // computed from the terms, not hardcoded
    let v = await view(s, 'sponsor', award.id);
    assert.equal(v.status, 200); assert.equal(v.body.relation, 'sponsor');
    assert.equal(v.body.award.amountCents, 500000); assert.equal(v.body.rule.percentBp, 2000); assert.equal(v.body.rule.installmentCents, 100000);
    assert.equal(v.body.installment.state, 'not_payable'); assert.deepEqual(v.body.qualifyingEntries, []);
    // student before flying: pending
    v = await view(s, 'student', award.id);
    assert.equal(v.body.installment.state, 'pending');
    // student logs a solo flight inside the period
    const flight = await logFlight(s, { date: '2026-12-03', solo: 1.2 });
    v = await view(s, 'student', award.id);
    assert.equal(v.body.installment.state, 'awaiting_cfi'); assert.equal(v.body.installment.label, 'Awaiting CFI confirmation');
    const page = await s.call('student', 'GET', '/scholarship/awards/' + award.id);
    const html = await page.text();
    assert.equal(page.status, 200); assert.match(html, /Awaiting CFI confirmation/); assert.match(html, /\$1,000\.00/);
    // assigned CFI sees the flight and confirms from their own session
    v = await view(s, 'cfiAssigned', award.id);
    assert.deepEqual(v.body.qualifyingEntries.map((x) => x.id), [flight.id]);
    const c = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: flight.id }));
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.installment.status, 'payable'); assert.equal(c.body.installment.payableCents, 100000);
    // sponsor view: who earned it, evidence, CFI + time, amount, payee
    v = await view(s, 'sponsor', award.id);
    const rec = v.body.installment.record;
    assert.equal(v.body.installment.state, 'payable');
    assert.equal(rec.earnedBy, s.accts.student.id); assert.equal(rec.confirmedBy, s.accts.cfiAssigned.id);
    assert.equal(rec.entryId, flight.id); assert.equal(rec.entryDate, '2026-12-03'); assert.equal(rec.entrySoloTenths, 12);
    assert.equal(rec.payableCents, 100000); assert.equal(rec.payeeId, SAMPLE_PAYEE.id); assert.match(rec.confirmedAt, /^\d{4}-\d\d-\d\dT/);
    assert.match(rec.evidenceSha256, /^[0-9a-f]{64}$/);
    assert.equal(v.body.names[rec.confirmedBy], 'Demo CFI A'); assert.equal(v.body.names[rec.earnedBy], 'Demo Student One');
    assert.deepEqual(v.body.qualifyingEntries, [], 'the sponsor never receives the logbook');
    const sp = await s.call('sponsor', 'GET', '/scholarship/awards/' + award.id);
    const spHtml = await sp.text();
    for (const k of Object.keys(SCHOLARSHIP_HEADERS)) assert.equal(sp.headers.get(k), SCHOLARSHIP_HEADERS[k], k);
    assert.equal(sp.headers.get('content-security-policy'), STRICT_CSP);
    for (const t of ['Demo Student One', flight.id, '2026-12-03', '1.2 h', 'Demo CFI A', '$1,000.00', 'Sample Flight School (fictional)', 'Payable (recorded, not paid)']) assert.ok(spHtml.includes(t), t);
    assert.ok(!/<style\b/i.test(spHtml) && !/\sstyle=/i.test(spHtml) && !/\son[a-z]+=/i.test(spHtml));
    const scripts = [...spHtml.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    assert.ok(scripts.every((a) => /\bsrc="\/js\//.test(a)), 'external same-origin scripts only');
    assert.ok(!/FAA[- ](compliant|approved|certified)|complies with/i.test(spHtml));
    // the student now sees Payable; outsiders see nothing
    assert.equal((await view(s, 'student', award.id)).body.installment.state, 'payable');
    assert.equal((await view(s, 'cfiOther', award.id)).status, 404);
    assert.equal((await s.call('cfiOther', 'GET', '/scholarship/awards/' + award.id)).status, 404);
    const ev = (await pool.query('SELECT event FROM scholarship_events WHERE award_id = $1 ORDER BY id', [award.id])).rows.map((r) => r.event);
    assert.deepEqual(ev, ['award_created', 'installment_payable']);
  } finally { await s.close(); }
}));

pgTest('a solo flight dated before the award period leaves the installment pending (and cannot be confirmed)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    const early = await logFlight(s, { date: '2026-10-31', solo: 1.5 });
    const v = await view(s, 'student', award.id);
    assert.equal(v.body.installment.state, 'pending'); assert.deepEqual(v.body.qualifyingEntries, []);
    assert.match(await (await s.call('student', 'GET', '/scholarship/awards/' + award.id)).text(), /outside the award period/);
    const c = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: early.id }));
    assert.equal(c.status, 422); assert.match(c.body.error, /before the award period/);
    // dual-only flight inside the period does not qualify either
    const dual = await logFlight(s, { date: '2026-12-01', dual: 1.2 });
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: dual.id }))).status, 422);
    assert.equal(await rowCount(pool, award.id), 0);
    assert.equal((await view(s, 'student', award.id)).body.installment.state, 'pending');
  } finally { await s.close(); }
}));

pgTest('a different, authenticated, non-assigned CFI is rejected (403) and the installment stays pending', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    const flight = await logFlight(s, { date: '2026-12-03', solo: 1.0 });
    const r = await s.json(await s.call('cfiOther', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm',
      { entryId: flight.id, cfiAccountId: s.accts.cfiAssigned.id, confirmedBy: s.accts.cfiAssigned.id, reviewerMidname: 'Demo CFI A', reviewerRole: 'cfi' }));
    assert.equal(r.status, 403); assert.equal(r.body.code, 'not_assigned_cfi');
    // the sponsor and the student cannot confirm either
    for (const who of ['sponsor', 'student']) {
      assert.equal((await s.call(who, 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: flight.id })).status, 403, who);
    }
    assert.equal(await rowCount(pool, award.id), 0);
    assert.equal((await view(s, 'student', award.id)).body.installment.state, 'awaiting_cfi');
    const refused = (await pool.query("SELECT actor_id, detail FROM scholarship_events WHERE event = 'confirm_refused'")).rows;
    assert.ok(refused.some((x) => x.actor_id === s.accts.cfiOther.id && x.detail.reason === 'not_assigned_cfi'));
  } finally { await s.close(); }
}));

pgTest('unauthenticated confirm is rejected (401); client-supplied reviewer fields are ignored', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    const flight = await logFlight(s, { date: '2026-12-03', solo: 1.0 });
    const anon = await s.json(await s.call(null, 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm',
      { entryId: flight.id, confirmedBy: s.accts.cfiAssigned.id, reviewerMidname: 'Demo CFI A', reviewerRole: 'cfi', studentId: s.accts.cfiAssigned.id }));
    assert.equal(anon.status, 401);
    // cross-origin write with a valid CFI session is rejected by the same-origin guard
    const xo = await fetch(s.base + '/api/v2/scholarship/awards/' + award.id + '/confirm', { method: 'POST',
      headers: { cookie: 'pl_sid=' + (await createSession(pool, { studentId: s.accts.cfiAssigned.id })).token, origin: 'https://evil.example', 'content-type': 'application/json' },
      body: JSON.stringify({ entryId: flight.id }) });
    assert.equal(xo.status, 403);
    assert.equal(await rowCount(pool, award.id), 0);
    // the assigned CFI posts forged reviewer fields naming someone else: the record names the session account only
    const ok = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm',
      { entryId: flight.id, confirmedBy: s.accts.cfiOther.id, confirmed_by_account_id: s.accts.cfiOther.id, reviewerMidname: 'Someone Else', reviewerRole: 'dpe',
        payableCents: 999999, entryDate: '2027-01-01', soloTenths: 99, payeeId: 'py_ffffffffffffffff' }));
    assert.equal(ok.status, 201);
    const row = (await pool.query('SELECT * FROM scholarship_installments WHERE award_id = $1', [award.id])).rows[0];
    assert.equal(row.confirmed_by_account_id, s.accts.cfiAssigned.id);
    assert.equal(Number(row.payable_cents), 100000); assert.equal(row.payee_id, SAMPLE_PAYEE.id);
    assert.equal(row.entry_solo_tenths, 10); assert.equal(row.entry_date.toISOString().slice(0, 10), '2026-12-03');
    assert.ok(!JSON.stringify(row.evidence).includes('Someone Else') && !JSON.stringify(row.evidence).includes('dpe'));
  } finally { await s.close(); }
}));

pgTest('the confirmation must name an entry from the recipient\'s own logbook', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    // the CFI's own logbook entry (not the recipient's) is refused
    const own = await s.json(await s.call('cfiAssigned', 'POST', '/api/cockpit/entries', { date: '2026-12-03', totalTime: 1, solo: 1 }));
    assert.equal(own.status, 201);
    const r = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: own.body.id }));
    assert.equal(r.status, 422); assert.equal(r.body.code, 'not_recipient_entry');
    assert.equal((await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + award.id + '/confirm', { entryId: '../x' })).status, 400);
    assert.equal((await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/aw_ffffffffffffffff/confirm', { entryId: own.body.id })).status, 404);
    assert.equal(await rowCount(pool, award.id), 0);
  } finally { await s.close(); }
}));

pgTest('duplicate confirmation (sequential and concurrent double-submit) leaves exactly one payable installment; DB constraint enforces it', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    const f1 = await logFlight(s, { date: '2026-12-03', solo: 1.0 });
    const f2 = await logFlight(s, { date: '2026-12-10', solo: 1.4 });
    const url = '/api/v2/scholarship/awards/' + award.id + '/confirm';
    // concurrent double-submit (8 at once, two different entries)
    const burst = await Promise.all(Array.from({ length: 8 }, (_, i) => s.call('cfiAssigned', 'POST', url, { entryId: i % 2 ? f2.id : f1.id })));
    const codes = burst.map((r) => r.status).sort();
    assert.equal(codes.filter((c) => c === 201).length, 1, codes.join(','));
    assert.equal(codes.filter((c) => c === 409).length, 7, codes.join(','));
    // sequential repeat
    const again = await s.json(await s.call('cfiAssigned', 'POST', url, { entryId: f1.id }));
    assert.equal(again.status, 409); assert.equal(again.body.code, 'already_confirmed');
    assert.equal(await rowCount(pool, award.id), 1);
    // the database itself refuses a second row for the rule, even bypassing the application code
    const first = (await pool.query('SELECT * FROM scholarship_installments WHERE award_id = $1', [award.id])).rows[0];
    await assert.rejects(pool.query(
      `INSERT INTO scholarship_installments (id, award_id, rule_id, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id,
         entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256)
       VALUES ('in_ffffffffffffffff', $1, $2, 100000, $3, $4, $5, $6, '2026-12-10', 14, '{}', $7, $8)`,
      [award.id, first.rule_id, SAMPLE_PAYEE.id, s.accts.student.id, s.accts.cfiAssigned.id, f2.id, 'ab'.repeat(16), 'cd'.repeat(32)]),
      (err) => err.code === '23505' && /scholarship_installments_rule_uq/.test(err.constraint || err.message));
    assert.equal(await rowCount(pool, award.id), 1);
  } finally { await s.close(); }
}));

pgTest('award creation: sponsor-only, parties validated, different terms compute a different installment', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    assert.equal((await s.call('student', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts))).status, 403);
    assert.equal((await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts))).status, 403);
    assert.equal((await s.call(null, 'POST', '/api/v2/scholarship/awards', TERMS(s.accts))).status, 401);
    assert.equal((await s.call('student', 'GET', '/scholarship/new')).status, 403);
    assert.equal((await s.call('sponsor', 'GET', '/scholarship/new')).status, 200);
    const bad = async (over, re) => { const r = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, over))); assert.equal(r.status, 400, JSON.stringify(over)); assert.match(r.body.error, re); };
    await bad({ cfiAccountId: s.accts.student.id }, /CFI/);                       // recipient is not a CFI
    await bad({ recipientEmail: s.accts.cfiAssigned.email }, /different/);        // recipient = CFI
    await bad({ recipientEmail: 'nobody@pilotlog.test' }, /no active PilotLog account/);
    await bad({ endsOn: '2026-10-01' }, /end date/);
    await bad({ amount: '50.555' }, /amount/);
    await bad({ percent: '120' }, /percent/);
    await bad({ payeeId: 'py_ffffffffffffffff' }, /payee/);
    await bad({ milestone: 'checkride' }, /milestone/);
    const other = await createAward(s, { amount: '7,250.50', percent: '12.5' });
    const v = await view(s, 'sponsor', other.id);
    assert.equal(v.body.rule.installmentCents, 90631);
    const f = await logFlight(s, { date: '2027-01-05', solo: 0.9 });
    const c = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + other.id + '/confirm', { entryId: f.id }));
    assert.equal(c.status, 201); assert.equal(c.body.installment.payableCents, 90631);
    // pages for each party render
    for (const who of ['sponsor', 'student', 'cfiAssigned']) {
      const r = await s.call(who, 'GET', '/scholarship');
      assert.equal(r.status, 200, who); assert.match(await r.text(), /\/scholarship\/awards\/aw_/);
    }
    assert.equal((await s.call(null, 'GET', '/scholarship')).status, 401);
    const css = await fetch(s.base + '/cockpit/assets/scholarship.css'); assert.equal(css.status, 200);
    assert.equal((await fetch(s.base + '/js/scholarship/scholarship.js')).status, 200);
  } finally { await s.close(); }
}));

pgTest('migration is additive and rollback-safe: rollback drops only scholarship_* tables; re-apply works', () => withSchema(async (pool) => {
  await rollbackScholarship(pool); // start from "not applied" even if the outer env had the flag on
  const before = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual((await migrateScholarship(pool)).applied, true);
  assert.deepEqual((await migrateScholarship(pool)).applied, false); // idempotent
  const mid = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(mid.filter((t) => !before.includes(t)).sort(), [...SCHOLARSHIP_TABLES].sort());
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM accounts_migration_log WHERE name = $1", [SCHOLARSHIP_MIGRATION])).rows[0].n, 1);
  assert.equal((await rollbackScholarship(pool)).rolledBack, true);
  const after = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((r) => r.table_name);
  assert.deepEqual(after, before);
  assert.equal((await rollbackScholarship(pool)).rolledBack, false);
  assert.equal((await migrateScholarship(pool)).applied, true);
}));

pgTest('readApi boot: flag off = no scholarship routes and no scholarship tables; flag on = routes live', () => withSchema(async (pool, url) => {
  const boot = (env, port) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'pilotlog-cli/src/readApi.mjs')], {
      env: { ...process.env, PORT: String(port), PILOTLOG_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-schb-')), PILOTLOG_COOKIE_SECURE: 'false', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('boot timeout: ' + out)); }, 20000);
    child.stdout.on('data', (d) => { out += d; if (out.includes('listening on')) { clearTimeout(timer); resolve(child); } });
    child.stderr.on('data', (d) => { out += d; });
  });
  const p1 = 21000 + Math.floor(Math.random() * 400), p2 = p1 + 500;
  await rollbackScholarship(pool); // start from "not applied" even if the outer env had the flag on
  const off = await boot({ DATABASE_URL: url, PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_ENABLE_SCHOLARSHIP: '' }, p1);
  try {
    for (const p of ['/scholarship', '/scholarship/new', '/scholarship/awards/aw_0000000000000001', '/api/v2/scholarship/awards/aw_0000000000000001']) {
      assert.equal((await fetch('http://127.0.0.1:' + p1 + p)).status, 404, p);
    }
    assert.equal((await fetch('http://127.0.0.1:' + p1 + '/api/v2/scholarship/awards', { method: 'POST', headers: { origin: 'http://127.0.0.1:' + p1, 'content-type': 'application/json' }, body: '{}' })).status, 404);
    assert.equal((await pool.query("SELECT to_regclass('scholarship_awards') AS t")).rows[0].t, null, 'flag off: no scholarship tables');
  } finally { off.kill(); }
  const on = await boot({ DATABASE_URL: url, PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_ENABLE_SCHOLARSHIP: 'true' }, p2);
  try {
    assert.equal((await fetch('http://127.0.0.1:' + p2 + '/scholarship')).status, 401);
    assert.notEqual((await pool.query("SELECT to_regclass('scholarship_awards') AS t")).rows[0].t, null);
  } finally { on.kill(); }
}));

pgTest('legacy PATCH /attestations/:id stays closed (410) with scholarship on; client reviewer fields cannot reach it', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const r = await s.call('cfiAssigned', 'PATCH', '/attestations/abc', { action: 'approve', reviewerMidname: 'Demo CFI A', reviewerRole: 'cfi' });
    assert.equal(r.status, 410);
    assert.equal((await s.call('cfiAssigned', 'POST', '/attestations', { flightId: 'x', type: 'solo' })).status, 410);
  } finally { await s.close(); }
}));
