/**
 * Scholarship prototype — end to end against Postgres (PILOTLOG_TEST_DATABASE_URL):
 * sponsor creates a $5,000 award with "completed first solo earns 20%", the student logs a solo flight, only the
 * assigned CFI can confirm from their own session, and the sponsor sees a $1,000 Payable installment with evidence.
 * Rule choice (first-ever default / a solo flight), the CFI's separate first-ever attestation, invite-code redemption,
 * the sponsor progress view and its privacy, the operator role script.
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
  for (const k of ['sponsor', 'student', 'studentTwo', 'cfiAssigned', 'cfiOther']) cookies[k] = 'pl_sid=' + (await createSession(pool, { studentId: accts[k].id })).token;
  const call = (who, method, p, body) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: cookies[who] } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body !== undefined ? JSON.stringify(body) : undefined });
  const json = async (r) => ({ status: r.status, body: await r.json() });
  return { base, accts, call, json, close: () => new Promise((r) => srv.close(r)) };
}

const TERMS = (accts, over = {}) => ({ title: 'First-solo scholarship (sample)', cfiAccountId: accts.cfiAssigned.id,
  payeeId: SAMPLE_PAYEE.id, startsOn: '2026-11-01', endsOn: '2027-04-30', amount: '5000', percent: '20', milestone: 'first_solo', ...over });

/** Sponsor issues an award (rule: default first-ever unless over.soloRule) and, by default, the student redeems the invite code. */
async function createAward(s, over, redeemBy = 'student') {
  const r = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, over)));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  if (redeemBy) {
    const x = await s.json(await s.call(redeemBy, 'POST', '/api/v2/scholarship/redeem', { code: r.body.inviteCode }));
    assert.equal(x.status, 200, JSON.stringify(x.body));
  }
  return r.body;
}
const confirmUrl = (award) => '/api/v2/scholarship/awards/' + award.id + '/confirm';
const redeemCall = async (s, who, code) => s.json(await s.call(who, 'POST', '/api/v2/scholarship/redeem', { code }));
async function logFlight(s, entry, who = 'student') {
  const r = await s.json(await s.call(who, 'POST', '/api/cockpit/entries', { totalTime: 1.2, dayLandings: 3, from: 'KXYZ', ...entry }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const view = async (s, who, id) => s.json(await s.call(who, 'GET', '/api/v2/scholarship/awards/' + id));
const rowCount = async (pool, awardId) => Number((await pool.query('SELECT count(*)::int AS n FROM scholarship_installments WHERE award_id = $1', [awardId])).rows[0].n);

pgTest('end to end (default rule): issue -> invite code -> student redeems -> solo flight -> CFI attests and confirms -> sponsor sees $1,000 Payable', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    // The sponsor issues the award WITHOUT naming a rule: the default is first-ever solo.
    const created = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts)));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const award = created.body;
    assert.equal(award.soloRule, 'first_ever_solo');
    assert.equal((await pool.query('SELECT solo_rule FROM scholarship_rules WHERE award_id = $1', [award.id])).rows[0].solo_rule, 'first_ever_solo');
    assert.match(award.inviteCode, /^SCH(-[A-Z2-9]{5}){4}$/);
    // computed from the terms, not hardcoded
    let v = await view(s, 'sponsor', award.id);
    assert.equal(v.status, 200); assert.equal(v.body.relation, 'sponsor');
    assert.equal(v.body.award.amountCents, 500000); assert.equal(v.body.rule.percentBp, 2000); assert.equal(v.body.rule.installmentCents, 100000);
    assert.equal(v.body.soloRule.key, 'first_ever_solo');
    assert.equal(v.body.installment.state, 'pending'); assert.equal(v.body.installment.label, 'Awaiting solo flight');
    assert.equal(v.body.invite.state, 'live'); assert.deepEqual(v.body.qualifyingEntries, []);
    assert.equal(v.body.award.recipientId, null);
    // the student cannot see the award until the code is redeemed
    assert.equal((await view(s, 'student', award.id)).status, 404);
    const red = await redeemCall(s, 'student', award.inviteCode);
    assert.equal(red.status, 200); assert.equal(red.body.href, '/scholarship/awards/' + award.id);
    // student before flying: pending
    v = await view(s, 'student', award.id);
    assert.equal(v.body.installment.state, 'pending'); assert.equal(v.body.priorSoloOnRecord, false);
    // student logs a solo flight inside the period
    const flight = await logFlight(s, { date: '2026-12-03', solo: 1.2 });
    v = await view(s, 'student', award.id);
    assert.equal(v.body.installment.state, 'awaiting_cfi'); assert.equal(v.body.installment.label, 'Flight logged, awaiting CFI confirmation');
    const page = await s.call('student', 'GET', '/scholarship/awards/' + award.id);
    const html = await page.text();
    assert.equal(page.status, 200); assert.match(html, /Flight logged, awaiting CFI confirmation/); assert.match(html, /\$1,000\.00/);
    // assigned CFI sees the flight; under first-ever the UI needs the separate attestation ticked first
    v = await view(s, 'cfiAssigned', award.id);
    assert.deepEqual(v.body.qualifyingEntries.map((x) => x.id), [flight.id]);
    const cfiHtml = await (await s.call('cfiAssigned', 'GET', '/scholarship/awards/' + award.id)).text();
    assert.match(cfiHtml, /id="scAttest"/); assert.match(cfiHtml, /first-ever solo/);
    assert.match(cfiHtml, /data-confirm-entry="[0-9a-f]{16}" disabled/, 'confirm stays disabled until the attestation is ticked');
    // the flight alone is not enough
    const noAtt = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: flight.id }));
    assert.equal(noAtt.status, 422); assert.equal(noAtt.body.code, 'attestation_required');
    assert.equal(await rowCount(pool, award.id), 0);
    // with the explicit attestation it goes through
    const c = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: flight.id, attestFirstEver: true }));
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.equal(c.body.installment.status, 'payable'); assert.equal(c.body.installment.payableCents, 100000);
    assert.equal(c.body.installment.soloRule, 'first_ever_solo');
    assert.equal(c.body.installment.attestedBy, s.accts.cfiAssigned.id); assert.match(c.body.installment.attestedAt, /^\d{4}-\d\d-\d\dT/);
    // sponsor view: recipient name, qualifying flight (date + solo time only), CFI + time, amount, payee
    v = await view(s, 'sponsor', award.id);
    const rec = v.body.installment.record;
    assert.equal(v.body.installment.state, 'payable'); assert.equal(v.body.installment.label, 'Payable');
    assert.equal(rec.earnedBy, s.accts.student.id); assert.equal(rec.confirmedBy, s.accts.cfiAssigned.id);
    assert.equal(rec.entryDate, '2026-12-03'); assert.equal(rec.entrySoloTenths, 12); assert.ok(!('entryId' in rec), 'the sponsor is not given the entry id');
    assert.equal(rec.payableCents, 100000); assert.equal(rec.payeeId, SAMPLE_PAYEE.id); assert.match(rec.confirmedAt, /^\d{4}-\d\d-\d\dT/);
    assert.equal(rec.attestedBy, s.accts.cfiAssigned.id);
    assert.match(rec.evidenceSha256, /^[0-9a-f]{64}$/);
    assert.equal(v.body.names[rec.confirmedBy], 'Demo CFI A'); assert.equal(v.body.names[rec.earnedBy], 'Demo Student One');
    assert.deepEqual(v.body.qualifyingEntries, [], 'the sponsor never receives the logbook');
    const sp = await s.call('sponsor', 'GET', '/scholarship/awards/' + award.id);
    const spHtml = await sp.text();
    for (const k of Object.keys(SCHOLARSHIP_HEADERS)) assert.equal(sp.headers.get(k), SCHOLARSHIP_HEADERS[k], k);
    assert.equal(sp.headers.get('content-security-policy'), STRICT_CSP);
    for (const t of ['Demo Student One', '2026-12-03', '1.2 h', 'Demo CFI A', '$1,000.00', 'Sample Flight School (fictional)', 'Payable (recorded, not paid)', 'First-ever solo attested by']) assert.ok(spHtml.includes(t), t);
    assert.ok(!spHtml.includes(flight.id), 'no entry id on the sponsor page');
    assert.ok(!/<style\b/i.test(spHtml) && !/\sstyle=/i.test(spHtml) && !/\son[a-z]+=/i.test(spHtml));
    const scripts = [...spHtml.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    assert.ok(scripts.every((a) => /\bsrc="\/js\//.test(a)), 'external same-origin scripts only');
    assert.ok(!/FAA[- ](compliant|approved|certified)|complies with/i.test(spHtml));
    // the student now sees Payable; outsiders see nothing
    assert.equal((await view(s, 'student', award.id)).body.installment.state, 'payable');
    assert.equal((await view(s, 'cfiOther', award.id)).status, 404);
    assert.equal((await s.call('cfiOther', 'GET', '/scholarship/awards/' + award.id)).status, 404);
    const ev = (await pool.query('SELECT event FROM scholarship_events WHERE award_id = $1 ORDER BY id', [award.id])).rows.map((r) => r.event);
    assert.deepEqual(ev, ['award_created', 'invite_redeemed', 'confirm_refused', 'installment_payable']);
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
        payableCents: 999999, entryDate: '2027-01-01', soloTenths: 99, payeeId: 'py_ffffffffffffffff', attestFirstEver: true }));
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
    const award = await createAward(s, { soloRule: 'any_solo' });
    const f1 = await logFlight(s, { date: '2026-12-03', solo: 1.0 });
    const f2 = await logFlight(s, { date: '2026-12-10', solo: 1.4 });
    const url = '/api/v2/scholarship/awards/' + award.id + '/confirm';
    // concurrent double-submit (8 at once, two different entries)
    const burst = await Promise.all(Array.from({ length: 8 }, (_, i) => s.call('cfiAssigned', 'POST', url, { entryId: i % 2 ? f2.id : f1.id, attestFirstEver: true })));
    const codes = burst.map((r) => r.status).sort();
    assert.equal(codes.filter((c) => c === 201).length, 1, codes.join(','));
    assert.equal(codes.filter((c) => c === 409).length, 7, codes.join(','));
    // sequential repeat
    const again = await s.json(await s.call('cfiAssigned', 'POST', url, { entryId: f1.id, attestFirstEver: true }));
    assert.equal(again.status, 409); assert.equal(again.body.code, 'already_confirmed');
    assert.equal(await rowCount(pool, award.id), 1);
    // the database itself refuses a second row for the rule, even bypassing the application code
    const first = (await pool.query('SELECT * FROM scholarship_installments WHERE award_id = $1', [award.id])).rows[0];
    await assert.rejects(pool.query(
      `INSERT INTO scholarship_installments (id, award_id, rule_id, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id,
         entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256, solo_rule)
       VALUES ('in_ffffffffffffffff', $1, $2, 100000, $3, $4, $5, $6, '2026-12-10', 14, '{}', $7, $8, 'any_solo')`,
      [award.id, first.rule_id, SAMPLE_PAYEE.id, s.accts.student.id, s.accts.cfiAssigned.id, f2.id, 'ab'.repeat(16), 'cd'.repeat(32)]),
      (err) => err.code === '23505' && /scholarship_installments_rule_uq/.test(err.constraint || err.message));
    assert.equal(await rowCount(pool, award.id), 1);
    // under the default first-ever rule: 8 concurrent attested submits of the same flight also leave exactly one row
    const fe = await createAward(s);
    const burst2 = await Promise.all(Array.from({ length: 8 }, () => s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + fe.id + '/confirm', { entryId: f1.id, attestFirstEver: true })));
    const codes2 = burst2.map((r) => r.status).sort();
    assert.equal(codes2.filter((c) => c === 201).length, 1, codes2.join(',')); assert.equal(codes2.filter((c) => c === 409).length, 7, codes2.join(','));
    assert.equal(await rowCount(pool, fe.id), 1);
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
    await bad({ cfiAccountId: s.accts.sponsor.id }, /CFI/);                       // the sponsor holds no CFI role
    await bad({ soloRule: 'every_solo' }, /solo rules/);
    await bad({ soloRule: ['any_solo'] }, /solo rules/);
    await bad({ endsOn: '2026-10-01' }, /end date/);
    await bad({ amount: '50.555' }, /amount/);
    await bad({ percent: '120' }, /percent/);
    await bad({ payeeId: 'py_ffffffffffffffff' }, /payee/);
    await bad({ milestone: 'checkride' }, /milestone/);
    const other = await createAward(s, { amount: '7,250.50', percent: '12.5' });
    const v = await view(s, 'sponsor', other.id);
    assert.equal(v.body.rule.installmentCents, 90631);
    const f = await logFlight(s, { date: '2027-01-05', solo: 0.9 });
    const c = await s.json(await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + other.id + '/confirm', { entryId: f.id, attestFirstEver: true }));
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
    for (const p of ['/scholarship', '/scholarship/new', '/scholarship/redeem', '/scholarship/awards/aw_0000000000000001', '/api/v2/scholarship/awards/aw_0000000000000001']) {
      assert.equal((await fetch('http://127.0.0.1:' + p1 + p)).status, 404, p);
    }
    for (const p of ['/api/v2/scholarship/awards', '/api/v2/scholarship/redeem', '/api/v2/scholarship/awards/aw_0000000000000001/invite', '/api/v2/scholarship/awards/aw_0000000000000001/confirm']) {
      assert.equal((await fetch('http://127.0.0.1:' + p1 + p, { method: 'POST', headers: { origin: 'http://127.0.0.1:' + p1, 'content-type': 'application/json' }, body: '{}' })).status, 404, p);
    }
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

// ───────────────────────── rule choice, attestation, invite codes, sponsor progress, role script ─────────────────────────

pgTest('rule picker: the default is first-ever solo; "a solo flight" can be chosen; anything else is refused', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const page = await (await s.call('sponsor', 'GET', '/scholarship/new')).text();
    assert.match(page, /id="scRulePicker"/);
    assert.match(page, /name="soloRule" value="first_ever_solo" checked/); assert.ok(!/name="soloRule" value="any_solo" checked/.test(page));
    assert.ok(page.includes('First-ever solo during the award period') && page.includes('A solo flight during the award period'));
    assert.ok(!/name="recipientEmail"/.test(page), 'no recipient email field any more');
    const dflt = await createAward(s, {}, null);
    const chosen = await createAward(s, { soloRule: 'any_solo' }, null);
    const explicit = await createAward(s, { soloRule: 'first_ever_solo' }, null);
    const rules = (await pool.query('SELECT award_id, solo_rule FROM scholarship_rules')).rows;
    const ruleOf = (a) => rules.find((r) => r.award_id === a.id).solo_rule;
    assert.equal(ruleOf(dflt), 'first_ever_solo'); assert.equal(ruleOf(chosen), 'any_solo'); assert.equal(ruleOf(explicit), 'first_ever_solo');
    assert.equal((await view(s, 'sponsor', chosen.id)).body.soloRule.label, 'A solo flight during the award period');
    for (const soloRule of ['every_solo', 'ANY_SOLO', 42, ['any_solo'], { a: 1 }]) {
      const r = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, { soloRule })));
      assert.equal(r.status, 400, JSON.stringify(soloRule)); assert.equal(r.body.code, 'bad_solo_rule');
    }
    // the database default is first-ever too
    await assert.rejects(pool.query("UPDATE scholarship_rules SET solo_rule = 'whatever' WHERE award_id = $1", [dflt.id]), (e) => e.code === '23514');
  } finally { await s.close(); }
}));

pgTest('first-ever rule: the CFI must attest separately (422 without it); the attestation is stored with who and when', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s);
    const f1 = await logFlight(s, { date: '2026-12-03', solo: 1.0 });
    const f2 = await logFlight(s, { date: '2026-12-10', solo: 1.4 });
    // only the student's first solo can be offered or attested; a later solo is refused even with the attestation
    const offered = (await view(s, 'cfiAssigned', award.id)).body.qualifyingEntries.map((x) => x.id);
    assert.deepEqual(offered, [f1.id]);
    const later = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: f2.id, attestFirstEver: true }));
    assert.equal(later.status, 422); assert.equal(later.body.code, 'prior_solo_on_record');
    // missing or non-boolean attestations are refused: only the JSON boolean true counts
    for (const body of [{ entryId: f1.id }, { entryId: f1.id, attestFirstEver: false }, { entryId: f1.id, attestFirstEver: 'true' },
      { entryId: f1.id, attestFirstEver: 1 }, { entryId: f1.id, attestFirstEver: 'yes' }, { entryId: f1.id, attestFirstEver: [true] }, { entryId: f1.id, attestation: true }]) {
      const r = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), body));
      assert.equal(r.status, 422, JSON.stringify(body)); assert.equal(r.body.code, 'attestation_required');
    }
    assert.equal(await rowCount(pool, award.id), 0);
    assert.equal((await view(s, 'student', award.id)).body.installment.state, 'awaiting_cfi', 'still not payable');
    assert.equal((await view(s, 'sponsor', award.id)).body.installment.state, 'awaiting_cfi');
    // the attestation does not widen who may confirm
    assert.equal((await s.call('cfiOther', 'POST', confirmUrl(award), { entryId: f1.id, attestFirstEver: true })).status, 403);
    assert.equal((await s.call('student', 'POST', confirmUrl(award), { entryId: f1.id, attestFirstEver: true })).status, 403);
    assert.equal((await s.call(null, 'POST', confirmUrl(award), { entryId: f1.id, attestFirstEver: true })).status, 401);
    assert.equal(await rowCount(pool, award.id), 0);
    const before = Date.now();
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: f1.id, attestFirstEver: true, attestedBy: s.accts.cfiOther.id }));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const row = (await pool.query('SELECT * FROM scholarship_installments WHERE award_id = $1', [award.id])).rows[0];
    assert.equal(row.solo_rule, 'first_ever_solo');
    assert.equal(row.first_solo_attested_by, s.accts.cfiAssigned.id, 'attested by the session CFI, never a body field');
    assert.equal(row.confirmed_by_account_id, s.accts.cfiAssigned.id);
    assert.ok(row.first_solo_attested_at.getTime() >= before - 2000 && row.first_solo_attested_at.getTime() <= Date.now() + 2000);
    assert.equal(row.evidence.soloRule, 'first_ever_solo'); assert.equal(row.evidence.firstEverAttestation.attestedBy, s.accts.cfiAssigned.id);
    // the refusals were logged
    const refused = (await pool.query("SELECT detail->>'reason' AS r FROM scholarship_events WHERE event = 'confirm_refused' AND award_id = $1", [award.id])).rows.map((x) => x.r);
    assert.ok(refused.includes('attestation_required') && refused.includes('prior_solo_on_record'));
    // the database itself insists on the attestation under first-ever (and forbids one under any_solo)
    const ins = (rule, by, at) => pool.query(
      "INSERT INTO scholarship_installments (id, award_id, rule_id, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256, solo_rule, first_solo_attested_by, first_solo_attested_at)" +
      " VALUES ('in_eeeeeeeeeeeeeeee', $1, $2, 1, $3, $4, $5, $6, '2026-12-10', 14, '{}', $7, $8, $9, $10, $11)",
      [award.id, 'ru_0000000000000000', SAMPLE_PAYEE.id, s.accts.student.id, s.accts.cfiAssigned.id, f2.id, 'ab'.repeat(16), 'cd'.repeat(32), rule, by, at]);
    await assert.rejects(ins('first_ever_solo', null, null), (e) => e.code === '23514' && /attest_ck/.test(e.constraint));
    await assert.rejects(ins('any_solo', s.accts.cfiAssigned.id, new Date()), (e) => e.code === '23514' && /attest_ck/.test(e.constraint));
  } finally { await s.close(); }
}));

pgTest('a student who soloed before the award: pending and refused under first-ever (UI offers nothing); the same student qualifies under "a solo flight"', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0 });
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    // --- award A: default rule (first-ever) ---
    const a = await createAward(s);
    let st = await view(s, 'student', a.id);
    assert.equal(st.body.installment.state, 'pending'); assert.equal(st.body.installment.label, 'Awaiting solo flight');
    assert.equal(st.body.priorSoloOnRecord, true); assert.deepEqual(st.body.qualifyingEntries, []);
    assert.match(await (await s.call('student', 'GET', '/scholarship/awards/' + a.id)).text(), /first-ever rule can.t be met/);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'pending', 'the sponsor sees only "Awaiting solo flight"');
    const cfi = await view(s, 'cfiAssigned', a.id);
    assert.deepEqual(cfi.body.qualifyingEntries, []); assert.equal(cfi.body.priorSoloOnRecord, true);
    // the UI does not let it go through: no confirm button, no attestation box
    const cfiHtml = await (await s.call('cfiAssigned', 'GET', '/scholarship/awards/' + a.id)).text();
    assert.ok(!cfiHtml.includes('data-confirm-entry') && !cfiHtml.includes('id="scAttest"'));
    assert.match(cfiHtml, /no flight can be attested as their first-ever solo/);
    // the API refuses too: without the attestation, and with it
    const noAtt = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id }));
    assert.equal(noAtt.status, 422); assert.equal(noAtt.body.code, 'attestation_required');
    const withAtt = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(withAtt.status, 422); assert.equal(withAtt.body.code, 'prior_solo_on_record');
    const priorTry = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: prior.id, attestFirstEver: true }));
    assert.equal(priorTry.status, 422); // dated before the award period
    assert.equal(await rowCount(pool, a.id), 0);
    assert.equal((await view(s, 'student', a.id)).body.installment.state, 'pending');
    // --- award B: same student, same period, rule "a solo flight" ---
    const b = await createAward(s, { soloRule: 'any_solo' });
    st = await view(s, 'student', b.id);
    assert.equal(st.body.installment.state, 'awaiting_cfi'); assert.deepEqual(st.body.qualifyingEntries.map((x) => x.id), [inPeriod.id]);
    assert.equal((await view(s, 'sponsor', b.id)).body.installment.state, 'awaiting_cfi');
    const cfiB = await (await s.call('cfiAssigned', 'GET', '/scholarship/awards/' + b.id)).text();
    assert.ok(!cfiB.includes('id="scAttest"'), 'no first-ever attestation under "a solo flight"');
    assert.match(cfiB, /data-confirm-entry="[0-9a-f]{16}">Confirm solo flight/);
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(b), { entryId: inPeriod.id }));
    assert.equal(ok.status, 201, JSON.stringify(ok.body)); assert.equal(ok.body.installment.soloRule, 'any_solo');
    assert.equal(ok.body.installment.attestedBy, null);
    const row = (await pool.query('SELECT * FROM scholarship_installments WHERE award_id = $1', [b.id])).rows[0];
    assert.equal(row.first_solo_attested_by, null); assert.equal(row.first_solo_attested_at, null);
    assert.equal((await view(s, 'sponsor', b.id)).body.installment.state, 'payable');
    // the prior solo before the period does not count under "a solo flight" either
    const c = await createAward(s, { soloRule: 'any_solo' });
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(c), { entryId: prior.id }))).status, 422);
  } finally { await s.close(); }
}));

pgTest('invite codes: single use, hashed at rest, same answer for every bad code; recipients are never looked up by email', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    // an existing account's email and a made-up one are handled identically (and neither is read)
    const known = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', { ...TERMS(s.accts), recipientEmail: s.accts.student.email }));
    const unknown = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards', { ...TERMS(s.accts), recipientEmail: 'nobody-at-all@pilotlog.test' }));
    assert.equal(known.status, 201); assert.equal(unknown.status, 201);
    assert.deepEqual(Object.keys(known.body).sort(), Object.keys(unknown.body).sort());
    for (const a of [known.body, unknown.body]) assert.equal((await view(s, 'sponsor', a.id)).body.award.recipientId, null);
    // at rest: only a sha256 hash
    const code = known.body.inviteCode;
    const inv = (await pool.query('SELECT * FROM scholarship_invites WHERE award_id = $1', [known.body.id])).rows;
    assert.equal(inv.length, 1); assert.match(inv[0].code_sha256, /^[0-9a-f]{64}$/);
    const norm = code.replace(/^SCH-/, '').replace(/-/g, '');
    const everything = JSON.stringify([inv, (await pool.query('SELECT * FROM scholarship_awards')).rows, (await pool.query('SELECT * FROM scholarship_events')).rows]);
    assert.ok(!everything.includes(code) && !everything.includes(norm), 'the code is never stored or logged');
    assert.ok(Date.parse(inv[0].expires_at) > Date.now() + 13 * 86400000);
    // not signed in -> 401; the award is invisible and unconfirmable before redemption
    assert.equal((await s.call(null, 'POST', '/api/v2/scholarship/redeem', { code })).status, 401);
    assert.equal((await view(s, 'student', known.body.id)).status, 404);
    const early = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(known.body), { entryId: '0123456789abcdef', attestFirstEver: true }));
    assert.equal(early.status, 409); assert.equal(early.body.code, 'no_recipient');
    // cross-origin redeem is refused by the same-origin guard
    const xo = await fetch(s.base + '/api/v2/scholarship/redeem', { method: 'POST', headers: { cookie: 'pl_sid=' + (await createSession(pool, { studentId: s.accts.student.id })).token, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    assert.equal(xo.status, 403);
    // the sponsor or the CFI redeeming their own code is a conflict and must not consume it
    for (const who of ['sponsor', 'cfiAssigned']) { const r = await redeemCall(s, who, code); assert.equal(r.status, 409); assert.equal(r.body.code, 'party_conflict'); }
    // forgiving format: lower case, spaces
    const ok = await redeemCall(s, 'student', code.toLowerCase().replace(/-/g, ' '));
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const row = (await pool.query('SELECT * FROM scholarship_invites WHERE award_id = $1', [known.body.id])).rows[0];
    assert.equal(row.redeemed_by_account_id, s.accts.student.id); assert.ok(row.redeemed_at);
    assert.equal((await view(s, 'student', known.body.id)).status, 200);
    // single use: a second redemption (same or another account) fails with the generic answer
    const again = await redeemCall(s, 'studentTwo', code);
    const same = await redeemCall(s, 'student', code);
    const garbage = await redeemCall(s, 'studentTwo', 'SCH-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ');
    const malformed = await redeemCall(s, 'studentTwo', 'hello');
    const missing = await s.json(await s.call('studentTwo', 'POST', '/api/v2/scholarship/redeem', {}));
    for (const r of [again, same, garbage, malformed, missing]) { assert.equal(r.status, 400); assert.deepEqual(r.body, again.body); }
    assert.equal(again.body.code, 'bad_code');
    assert.equal((await view(s, 'studentTwo', known.body.id)).status, 404);
    assert.equal((await pool.query('SELECT recipient_account_id FROM scholarship_awards WHERE id = $1', [known.body.id])).rows[0].recipient_account_id, s.accts.student.id);
    // expired and replaced codes look exactly like unknown ones
    const exp = await createAward(s, {}, null);
    await pool.query("UPDATE scholarship_invites SET expires_at = now() - interval '1 minute' WHERE award_id = $1", [exp.id]);
    const expired = await redeemCall(s, 'studentTwo', exp.inviteCode);
    assert.deepEqual(expired.body, again.body); assert.equal(expired.status, 400);
    assert.equal((await view(s, 'sponsor', exp.id)).body.invite.state, 'expired');
    const rep = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {}));
    assert.equal(rep.status, 201); assert.notEqual(rep.body.inviteCode, exp.inviteCode);
    const fresh = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {}));
    assert.equal((await redeemCall(s, 'studentTwo', rep.body.inviteCode)).status, 400, 'a replaced code stops working');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_invites WHERE award_id = $1 AND redeemed_at IS NULL AND revoked_at IS NULL', [exp.id])).rows[0].n, 1, 'one live code per award');
    // only the award's sponsor can replace a code, and not after redemption
    assert.equal((await s.call('student', 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {})).status, 404);
    assert.equal((await s.call('cfiAssigned', 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {})).status, 404);
    assert.equal((await s.call(null, 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {})).status, 401);
    assert.equal((await redeemCall(s, 'studentTwo', fresh.body.inviteCode)).status, 200);
    const after = await s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards/' + exp.id + '/invite', {}));
    assert.equal(after.status, 409); assert.equal(after.body.code, 'already_redeemed');
  } finally { await s.close(); }
}));

pgTest('invite codes: concurrent redemption of one code has exactly one winner; repeated bad codes are rate-limited', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s, {}, null);
    const results = await Promise.all(['student', 'studentTwo', 'student', 'studentTwo', 'student', 'studentTwo'].map((w) => redeemCall(s, w, award.inviteCode)));
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join(','));
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.status === 400 && r.body.code === 'bad_code'));
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_invites WHERE award_id = $1 AND redeemed_at IS NOT NULL', [award.id])).rows[0].n, 1);
    // guessing: 10 bad codes, then the account is locked out for the hour (even for a valid code)
    const other = await createAward(s, {}, null);
    for (let i = 0; i < 10; i++) assert.equal((await redeemCall(s, 'cfiOther', 'SCH-AAAAA-AAAAA-AAAAA-AAAA' + (i % 8 + 2))).status, 400);
    const locked = await redeemCall(s, 'cfiOther', other.inviteCode);
    assert.equal(locked.status, 429); assert.equal(locked.body.code, 'rate_limited');
    assert.equal((await pool.query('SELECT recipient_account_id FROM scholarship_awards WHERE id = $1', [other.id])).rows[0].recipient_account_id, null);
    assert.equal((await redeemCall(s, 'studentTwo', other.inviteCode)).status, 200, 'other accounts are not affected');
  } finally { await s.close(); }
}));

pgTest('sponsor progress view: recipient name + three states; the sponsor API and page never carry other logbook entries', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    // a logbook with distinctive private content: other flights, airports and remarks the sponsor must never see
    const other1 = await logFlight(s, { date: '2026-11-20', dual: 1.5, totalTime: 1.5, from: 'KPRV', remarks: 'PRIVATE-NOTE-ALPHA', solo: 0 });
    const other2 = await logFlight(s, { date: '2027-02-02', dual: 0.7, totalTime: 0.7, from: 'KSEC', remarks: 'PRIVATE-NOTE-BRAVO', solo: 0 });
    const secrets = [other1.id, other2.id, 'KPRV', 'KSEC', 'PRIVATE-NOTE-ALPHA', 'PRIVATE-NOTE-BRAVO', '2026-11-20', '2027-02-02'];
    const award = await createAward(s, {}, null);
    const sponsorSees = async () => {
      const api = await s.call('sponsor', 'GET', '/api/v2/scholarship/awards/' + award.id);
      const page = await s.call('sponsor', 'GET', '/scholarship/awards/' + award.id);
      const hub = await s.call('sponsor', 'GET', '/scholarship');
      const [apiText, pageText, hubText] = [await api.text(), await page.text(), await hub.text()];
      assert.equal(api.status, 200); assert.equal(page.status, 200);
      return { api: JSON.parse(apiText), apiText, pageText, hubText };
    };
    const noLeaks = (x, allow = []) => {
      for (const t of secrets) for (const [k, text] of [['api', x.apiText], ['page', x.pageText], ['hub', x.hubText]]) assert.ok(!text.includes(t) || allow.includes(t), k + ' leaks ' + t);
      assert.deepEqual(x.api.qualifyingEntries, []); assert.ok(!('entries' in x.api) && !('logbook' in x.api));
    };
    // 0) code issued, not redeemed: no recipient name yet
    let x = await sponsorSees();
    assert.equal(x.api.installment.state, 'pending'); assert.match(x.pageText, /Invite code not redeemed yet/);
    assert.match(x.pageText, /id="scReissue"/); noLeaks(x);
    await redeemCall(s, 'student', award.inviteCode);
    // 1) Awaiting solo flight: recipient's name is shown, the logbook (which has other flights) is not
    x = await sponsorSees();
    assert.equal(x.api.installment.state, 'pending'); assert.equal(x.api.installment.label, 'Awaiting solo flight');
    assert.equal(x.api.names[x.api.award.recipientId], 'Demo Student One'); assert.match(x.pageText, /Demo Student One/);
    assert.match(x.pageText, /data-step="pending" class="now" aria-current="step"/); assert.match(x.pageText, /id="scState" data-state="pending"/);
    noLeaks(x);
    // 2) Flight logged, awaiting CFI confirmation
    const flight = await logFlight(s, { date: '2026-12-03', solo: 1.2, from: 'KQLF', remarks: 'PRIVATE-NOTE-CHARLIE' });
    secrets.push('KQLF', 'PRIVATE-NOTE-CHARLIE', flight.id);
    x = await sponsorSees();
    assert.equal(x.api.installment.state, 'awaiting_cfi'); assert.equal(x.api.installment.label, 'Flight logged, awaiting CFI confirmation');
    assert.match(x.pageText, /data-step="pending" class="done"/); assert.match(x.pageText, /data-step="awaiting_cfi" class="now" aria-current="step"/);
    assert.equal(x.api.installment.record, null); noLeaks(x);
    // a later flight logged meanwhile does not change what the sponsor sees
    const later = await logFlight(s, { date: '2027-03-01', solo: 2.0, from: 'KLTR', remarks: 'PRIVATE-NOTE-DELTA' });
    secrets.push('KLTR', 'PRIVATE-NOTE-DELTA', later.id, '2027-03-01');
    x = await sponsorSees(); assert.equal(x.api.installment.state, 'awaiting_cfi'); noLeaks(x);
    // 3) Payable: now (and only now) the one qualifying flight's date and solo time, the CFI, when, the amount, the payee
    const c = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: flight.id, attestFirstEver: true }));
    assert.equal(c.status, 201);
    x = await sponsorSees();
    assert.equal(x.api.installment.state, 'payable'); assert.equal(x.api.installment.label, 'Payable');
    const rec = x.api.installment.record;
    assert.deepEqual(Object.keys(rec).sort(), ['attestedAt', 'attestedBy', 'confirmedAt', 'confirmedBy', 'earnedBy', 'entryDate', 'entrySoloTenths', 'evidenceSha256', 'id', 'payableCents', 'payeeId', 'ruleId', 'soloRule', 'status']);
    assert.equal(rec.entryDate, '2026-12-03'); assert.equal(rec.entrySoloTenths, 12); assert.equal(rec.payableCents, 100000);
    assert.equal(x.api.names[rec.confirmedBy], 'Demo CFI A'); assert.equal(x.api.payee.name, SAMPLE_PAYEE.name);
    for (const t of ['2026-12-03', '1.2 h', 'Demo CFI A', '$1,000.00', SAMPLE_PAYEE.name]) assert.ok(x.pageText.includes(t), t);
    assert.match(x.pageText, /data-step="payable" class="done"/); assert.match(x.pageText, /id="scState" data-state="payable"/);
    noLeaks(x, []);
    for (const t of secrets) assert.ok(!x.apiText.includes(t) && !x.pageText.includes(t), 'still no leak of ' + t);
    // the sponsor's other routes do not hand out the logbook either: the student's logbook API is the student's alone
    assert.equal((await s.json(await s.call('sponsor', 'GET', '/api/cockpit/entries'))).body.entries?.length ?? 0, 0);
  } finally { await s.close(); }
}));

pgTest('operator role script: dry run by default, --apply grants, --revoke removes; no HTTP route grants roles', () => withSchema(async (pool, url) => {
  const s = await boot(pool);
  try {
    const run = (args, env = {}) => new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(ROOT, 'scripts/scholarship-grant-role.mjs'), ...args], { env: { PATH: process.env.PATH, DATABASE_URL: url, ...env } });
      let out = '', err = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
      child.on('close', (code) => resolve({ code, out, err }));
    });
    const roleOf = async (id) => (await pool.query('SELECT role FROM scholarship_roles WHERE account_id = $1 ORDER BY 1', [id])).rows.map((r) => r.role);
    const two = s.accts.studentTwo;
    assert.deepEqual(await roleOf(two.id), []);
    let r = await run(['--email', two.email, '--role', 'sponsor']);
    assert.equal(r.code, 0, r.err); assert.match(r.out, /would grant: sponsor for Demo Student Two/); assert.match(r.out, /dry run/);
    assert.deepEqual(await roleOf(two.id), [], 'a dry run writes nothing');
    r = await run(['--email', two.email, '--role', 'sponsor', '--apply']);
    assert.equal(r.code, 0, r.err); assert.match(r.out, /^granted: sponsor/);
    assert.deepEqual(await roleOf(two.id), ['sponsor']);
    assert.equal((await pool.query("SELECT granted_by FROM scholarship_roles WHERE account_id = $1", [two.id])).rows[0].granted_by, 'operator-script');
    r = await run(['--email', two.email, '--role', 'sponsor', '--apply']);
    assert.match(r.out, /already granted/); assert.deepEqual(await roleOf(two.id), ['sponsor']);
    r = await run(['--account-id', two.id, '--role', 'cfi', '--apply']);
    assert.deepEqual(await roleOf(two.id), ['cfi', 'sponsor']);
    // the new sponsor can now create awards through the app
    assert.equal((await s.call('studentTwo', 'GET', '/scholarship/new')).status, 200);
    r = await run(['--email', two.email, '--role', 'cfi', '--revoke', '--apply']);
    assert.match(r.out, /^revoked: cfi/); r = await run(['--account-id', two.id, '--role', 'sponsor', '--revoke', '--apply']);
    assert.deepEqual(await roleOf(two.id), []);
    assert.equal((await s.call('studentTwo', 'GET', '/scholarship/new')).status, 403);
    const events = (await pool.query("SELECT event FROM scholarship_events WHERE actor_id = $1 AND event LIKE 'role_%' ORDER BY id", [two.id])).rows.map((x) => x.event);
    assert.deepEqual(events, ['role_granted', 'role_granted', 'role_revoked', 'role_revoked']);
    // refusals: bad role, unknown email, both targets, malformed id
    for (const args of [['--email', two.email, '--role', 'admin'], ['--email', 'nobody@pilotlog.test', '--role', 'cfi'], ['--email', two.email, '--account-id', two.id, '--role', 'cfi'], ['--account-id', 'st_xyz', '--role', 'cfi'], ['--email', 'not-an-email', '--role', 'cfi']]) {
      r = await run([...args, '--apply']); assert.equal(r.code, 1, args.join(' ') + ' ' + r.err); assert.match(r.err, /^refused:/);
    }
    assert.deepEqual(await roleOf(two.id), []);
    assert.equal((await run(['--email', two.email], {})).code, 2); // usage
    assert.equal((await run(['--email', two.email, '--role', 'cfi'], { DATABASE_URL: '' })).code, 2);
    // there is no HTTP route that grants a role
    for (const [m, p] of [['POST', '/api/v2/scholarship/roles'], ['POST', '/api/v2/scholarship/roles/grant'], ['PUT', '/api/v2/scholarship/roles'], ['POST', '/scholarship/roles'], ['POST', '/api/v2/scholarship/admin/roles']]) {
      const res = await s.call('sponsor', m, p, { role: 'sponsor', accountId: two.id }); assert.ok([404, 405, 410].includes(res.status), m + ' ' + p + ' ' + res.status); // 410 = the legacy write guard, not a route
    }
    assert.deepEqual(await roleOf(two.id), []);
  } finally { await s.close(); }
}));

test('no code path looks a recipient up by email (only the operator script and the sample seed read email identities)', () => {
  for (const f of ['store.mjs', 'routes.mjs', 'pages.mjs', 'schema.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, 'pilotlog-cli/src/lib/scholarship', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/identities|recipientEmail|normalizeEmail|accountByEmail/.test(src), f + ' must not look accounts up by email');
  }
  for (const f of ['scholarship.js', 'terms.js']) assert.ok(!/recipientEmail/.test(fs.readFileSync(path.join(ROOT, 'public/js/scholarship', f), 'utf8')), f);
});
