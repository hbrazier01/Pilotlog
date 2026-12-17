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
import crypto from 'node:crypto';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { migrateScholarship, rollbackScholarship, SCHOLARSHIP_TABLES, SCHOLARSHIP_MIGRATION } from '../pilotlog-cli/src/lib/scholarship/schema.mjs';
import { migrateScholarshipMilestones } from '../pilotlog-cli/src/lib/scholarship/schemaMilestones.mjs';
import { registerScholarshipRoutes, SCHOLARSHIP_HEADERS } from '../pilotlog-cli/src/lib/scholarship/routes.mjs';
import { seedScholarshipSample, SAMPLE_PAYEE } from '../pilotlog-cli/src/lib/scholarship/seed.mjs';
import { STRICT_CSP } from '../pilotlog-cli/src/lib/cockpit/csp.mjs';
import { zonedDate } from '../public/js/scholarship/terms.js';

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
  await migrateScholarshipMilestones(pool); // db.mjs migrate() applies both when the flag is on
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
    assert.equal(page.status, 200); assert.match(html, /Flight logged, awaiting CFI confirmation/); assert.match(html, /\$1,000</); assert.match(html, /<h2>First-solo milestone<\/h2>/); assert.match(html, /data-amount-kind="potential"><span class="sc-amtlbl">Potential installment<\/span>\$1,000<\/div>/); assert.ok(!html.includes('payable</div>'));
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
    // sponsor view: recipient name, the three dates (achievement = the solo entry's date, CFI verification, payment), amount, payee
    v = await view(s, 'sponsor', award.id);
    assert.equal(v.body.installment.state, 'payable'); assert.equal(v.body.installment.label, 'Payable');
    assert.equal(v.body.installment.record, undefined, 'the sponsor gets no installment record');
    assert.deepEqual(v.body.installment.dates, { achievementDate: '2026-12-03', verificationDate: zonedDate(new Date()), paymentDate: null });
    assert.equal(v.body.names[s.accts.cfiAssigned.id], 'Demo CFI A'); assert.equal(v.body.names[s.accts.student.id], 'Demo Student One');
    const cv1 = await view(s, 'cfiAssigned', award.id);
    assert.equal(cv1.body.installment.record.entrySoloTenths, 12, 'the CFI still sees the solo time');
    assert.deepEqual(v.body.qualifyingEntries, [], 'the sponsor never receives the logbook');
    const sp = await s.call('sponsor', 'GET', '/scholarship/awards/' + award.id);
    const spHtml = await sp.text();
    for (const k of Object.keys(SCHOLARSHIP_HEADERS)) assert.equal(sp.headers.get(k), SCHOLARSHIP_HEADERS[k], k);
    assert.equal(sp.headers.get('content-security-policy'), STRICT_CSP);
    for (const t of ['Demo Student One', 'data-date="achievement">2026-12-03<', 'Demo CFI A', '$1,000', 'Sample Flight School (fictional)', 'Payable (recorded, not paid)']) assert.ok(spHtml.includes(t), t);
    for (const t of ['1.2 h', 'Solo time', 'Evidence commitment', 'Confirmed at', 'First-ever solo attested by']) assert.ok(!spHtml.includes(t), 'sponsor page must not show ' + t);
    assert.ok(spHtml.includes('$1,000 payable'), 'after the CFI confirms: "$1,000 payable"'); assert.ok(spHtml.includes('<h2>First-solo milestone</h2>')); assert.ok(!spHtml.includes('Potential installment'));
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

pgTest('a solo flight dated before the award period leaves an any-solo installment pending (and cannot be confirmed)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createAward(s, { soloRule: 'any_solo' });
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
    for (const p of ['/api/v2/scholarship/awards', '/api/v2/scholarship/redeem', '/api/v2/scholarship/awards/aw_0000000000000001/invite', '/api/v2/scholarship/awards/aw_0000000000000001/confirm',
      // Phase 1 (scholarship_002) routes are not mounted either
      '/api/v2/scholarship/awards/aw_0000000000000001/milestones/ms_0000000000000001/confirm', '/api/v2/scholarship/awards/aw_0000000000000001/milestones/ms_0000000000000001/payout',
      '/api/v2/scholarship/awards/aw_0000000000000001/milestones/ms_0000000000000001/recheck',
      '/api/v2/scholarship/awards/aw_0000000000000001/installments/in_0000000000000001/payout']) {
      assert.equal((await fetch('http://127.0.0.1:' + p1 + p, { method: 'POST', headers: { origin: 'http://127.0.0.1:' + p1, 'content-type': 'application/json' }, body: '{}' })).status, 404, p);
    }
    assert.equal((await pool.query("SELECT to_regclass('scholarship_awards') AS t")).rows[0].t, null, 'flag off: no scholarship tables');
    assert.equal((await pool.query("SELECT to_regclass('scholarship_milestones') AS t")).rows[0].t, null, 'flag off: no scholarship_002 tables');
    assert.equal((await pool.query("SELECT to_regclass('scholarship_mv_invalidations') AS t")).rows[0].t, null, 'flag off: no re-check table');
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE t.tgname = 'scholarship_flag_invalidated_evidence' AND c.relnamespace = current_schema()::regnamespace")).rows[0].n, 0, 'flag off: no logbook trigger');
    assert.equal((await fetch('http://127.0.0.1:' + p1 + '/scholarship/new?schedule=1')).status, 404);
  } finally { off.kill(); }
  const on = await boot({ DATABASE_URL: url, PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_ENABLE_SCHOLARSHIP: 'true' }, p2);
  try {
    assert.equal((await fetch('http://127.0.0.1:' + p2 + '/scholarship')).status, 401);
    assert.notEqual((await pool.query("SELECT to_regclass('scholarship_awards') AS t")).rows[0].t, null);
    assert.notEqual((await pool.query("SELECT to_regclass('scholarship_disbursements') AS t")).rows[0].t, null, 'flag on: scholarship_002 applied by migrate()');
    assert.notEqual((await pool.query("SELECT to_regclass('scholarship_mv_invalidations') AS t")).rows[0].t, null, 'flag on: re-check table applied');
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
    assert.equal(st.body.installment.state, 'conflict'); assert.equal(st.body.installment.label, "Doesn't meet this award's rule");
    assert.equal(st.body.priorSoloOnRecord, true); assert.deepEqual(st.body.qualifyingEntries, []);
    assert.match(await (await s.call('student', 'GET', '/scholarship/awards/' + a.id)).text(), /Your logbook needs review/);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'conflict', 'the sponsor sees only the conflict status');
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
    assert.equal((await view(s, 'student', a.id)).body.installment.state, 'conflict');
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
    assert.equal(x.api.installment.record, undefined); assert.deepEqual(x.api.installment.dates, { achievementDate: null, verificationDate: null, paymentDate: null }); noLeaks(x);
    // a later flight logged meanwhile does not change what the sponsor sees
    const later = await logFlight(s, { date: '2027-03-01', solo: 2.0, from: 'KLTR', remarks: 'PRIVATE-NOTE-DELTA' });
    secrets.push('KLTR', 'PRIVATE-NOTE-DELTA', later.id, '2027-03-01');
    x = await sponsorSees(); assert.equal(x.api.installment.state, 'awaiting_cfi'); noLeaks(x);
    // 3) Payable: now (and only now) the three dates (achievement = the solo entry's date), the amount, the payee; never the solo time
    const c = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId: flight.id, attestFirstEver: true }));
    assert.equal(c.status, 201);
    x = await sponsorSees();
    assert.equal(x.api.installment.state, 'payable'); assert.equal(x.api.installment.label, 'Payable');
    assert.equal(x.api.installment.record, undefined);
    assert.deepEqual(x.api.installment.dates, { achievementDate: '2026-12-03', verificationDate: zonedDate(new Date()), paymentDate: null });
    assert.equal(x.api.payee.name, SAMPLE_PAYEE.name);
    for (const t of ['data-date="achievement">2026-12-03<', 'Demo CFI A', '$1,000', SAMPLE_PAYEE.name]) assert.ok(x.pageText.includes(t), t);
    for (const t of ['1.2 h', 'Solo time', 'Evidence commitment']) assert.ok(!x.pageText.includes(t) && !x.apiText.includes(t), 'no solo time / evidence detail: ' + t);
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

// ---------------------------------------------------------------------------------------------------------------------
// Conflict at redemption, correction (append-only history), automatic re-check, replacement (turn 2)
// ---------------------------------------------------------------------------------------------------------------------
const CONFLICT_LABEL = "Doesn't meet this award's rule";
const putEntry = async (s, who, id, patch) => s.json(await s.call(who, 'PUT', '/api/cockpit/entries/' + id, patch));
const corrections = async (pool) => (await pool.query('SELECT * FROM scholarship_entry_corrections ORDER BY id')).rows;
const page = async (s, who, p) => (await s.call(who, 'GET', p)).text();

pgTest('conflict at redemption: the student is told which entry needs review; the sponsor sees only the status, never the flight; no override', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0, remarks: 'sample prior solo' });
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const a = await createAward(s, undefined, null);
    const red = await redeemCall(s, 'student', a.inviteCode);
    // what the student sees at redemption: the entry's date, solo time and where to review it
    assert.equal(red.status, 200); assert.equal(red.body.soloRule, 'first_ever_solo');
    assert.deepEqual(red.body.conflict, [{ id: prior.id, date: '2026-09-15', soloTenths: 10, reviewHref: '/scholarship/entries/' + prior.id, logbookHref: '/cockpit/logbook#entry-' + prior.id }]);
    // ... and on the award page
    const stHtml = await page(s, 'student', '/scholarship/awards/' + a.id);
    assert.match(stHtml, /id="scConflict"/); assert.match(stHtml, /Your logbook needs review/);
    assert.ok(stHtml.includes('2026-09-15, solo 1.0 h'));
    assert.ok(stHtml.includes('href="/scholarship/entries/' + prior.id + '?award=' + a.id + '"'));
    assert.ok(stHtml.includes('/cockpit/logbook#entry-' + prior.id));
    assert.ok(!stHtml.includes('entry ' + inPeriod.id), 'only the conflicting entry is listed');
    const stJson = await view(s, 'student', a.id);
    assert.equal(stJson.body.installment.state, 'conflict'); assert.equal(stJson.body.installment.label, CONFLICT_LABEL);
    assert.deepEqual(stJson.body.conflict.entries.map((e) => e.id), [prior.id]);
    // the review page is the student's own entry only
    const rv = await s.call('student', 'GET', '/scholarship/entries/' + prior.id + '?award=' + a.id);
    assert.equal(rv.status, 200); assert.match(await rv.text(), /id="scEntryForm"/);
    const reviewHtml = await page(s, 'student', '/scholarship/entries/' + prior.id);
    for (const h of [stHtml, reviewHtml]) assert.ok(!/<script(?![^>]*\ssrc=)|\sstyle=|\son[a-z]+=/i.test(h), 'strict CSP: no inline script, style or handlers');
    assert.equal((await s.call('studentTwo', 'GET', '/scholarship/entries/' + prior.id)).status, 404);
    assert.equal((await s.call('sponsor', 'GET', '/scholarship/entries/' + prior.id)).status, 404);
    assert.equal((await s.call(null, 'GET', '/scholarship/entries/' + prior.id)).status, 401);
    // what the sponsor sees: the recipient's name and the status, and nothing about the earlier flight
    const sp = await view(s, 'sponsor', a.id);
    assert.equal(sp.body.installment.state, 'conflict'); assert.equal(sp.body.installment.label, CONFLICT_LABEL);
    assert.equal(sp.body.names[sp.body.award.recipientId], s.accts.student.name);
    const wire = JSON.stringify(sp.body);
    for (const secret of [prior.id, inPeriod.id, '2026-09-15', '2026-12-05', 'sample prior solo', '"conflict":', '"corrections"', 'priorSoloOnRecord', 'reviewHref', 'soloTenths']) {
      assert.ok(!wire.includes(secret), 'sponsor JSON must not contain ' + secret);
    }
    assert.deepEqual(sp.body.qualifyingEntries, []);
    const spHtml = await page(s, 'sponsor', '/scholarship/awards/' + a.id);
    assert.ok(spHtml.includes(CONFLICT_LABEL.replaceAll("'", '&#39;')) || spHtml.includes(CONFLICT_LABEL));
    for (const secret of [prior.id, inPeriod.id, '2026-09-15', '2026-12-05', 'sample prior solo', 'data-review-entry', 'id="scHistory"']) assert.ok(!spHtml.includes(secret), 'sponsor HTML must not contain ' + secret);
    assert.ok(!(await page(s, 'sponsor', '/scholarship')).includes('2026-09-15'));
    // no override: the CFI can't attest through it, and the API refuses
    const refused = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(refused.status, 422); assert.equal(refused.body.code, 'prior_solo_on_record');
    const cfiHtml = await page(s, 'cfiAssigned', '/scholarship/awards/' + a.id);
    assert.ok(!cfiHtml.includes('data-confirm-entry') && !cfiHtml.includes('id="scAttest"'));
    assert.match(cfiHtml, /There is no override/);
    assert.equal(await rowCount(pool, a.id), 0);
    // an any-solo award does not conflict, and the redemption response says so
    const b = await createAward(s, { soloRule: 'any_solo' }, null);
    const redB = await redeemCall(s, 'student', b.inviteCode);
    assert.deepEqual(redB.body.conflict, []);
    // nobody else gets the conflict (a redeem by a student with a clean logbook returns none)
    const c = await createAward(s, undefined, null);
    assert.deepEqual((await redeemCall(s, 'studentTwo', c.inviteCode)).body.conflict, []);
  } finally { await s.close(); }
}));

pgTest('correction clears the conflict automatically, leaves an append-only history row, and the award reaches Payable through the normal CFI attestation', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0, remarks: 'sample prior solo' });
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const a = await createAward(s);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'conflict');
    // an unrelated edit (not date or solo time) is not a correction
    assert.equal((await putEntry(s, 'student', prior.id, { remarks: 'typo fixed' })).status, 200);
    assert.equal((await corrections(pool)).length, 0);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'conflict');
    // the student corrects the entry that was logged in error (it was a dual flight)
    const fix = await putEntry(s, 'student', prior.id, { solo: 0, dual: 1.0 });
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    const hist = await corrections(pool);
    assert.equal(hist.length, 1);
    assert.deepEqual({ kind: hist[0].kind, entry: hist[0].entry_id, od: hist[0].old_date, ot: hist[0].old_solo_tenths, nd: hist[0].new_date, nt: hist[0].new_solo_tenths, by: hist[0].changed_by, student: hist[0].student_id },
      { kind: 'edit', entry: prior.id, od: '2026-09-15', ot: 10, nd: '2026-09-15', nt: 0, by: s.accts.student.id, student: s.accts.student.id });
    assert.ok(hist[0].changed_at instanceof Date);
    assert.ok(!JSON.stringify(hist).includes('sample prior solo'), 'history copies only id, date and solo time');
    // derived, not stored: the sponsor's status moved on its own, and nothing about it is stored on the award
    const sp = await view(s, 'sponsor', a.id);
    assert.equal(sp.body.installment.state, 'awaiting_cfi'); assert.equal(sp.body.installment.label, 'Flight logged, awaiting CFI confirmation');
    const wire = JSON.stringify(sp.body);
    for (const secret of [prior.id, '2026-09-15', '"corrections"', 'oldSoloTenths']) assert.ok(!wire.includes(secret), 'sponsor JSON must not contain ' + secret);
    assert.ok(!(await page(s, 'sponsor', '/scholarship/awards/' + a.id)).includes('id="scHistory"'));
    // the student's page: the conflict is gone and the history is shown
    const st = await view(s, 'student', a.id);
    assert.equal(st.body.installment.state, 'awaiting_cfi'); assert.deepEqual(st.body.conflict.entries, []);
    assert.equal(st.body.corrections.length, 1); assert.equal(st.body.corrections[0].oldSoloTenths, 10); assert.equal(st.body.corrections[0].newSoloTenths, 0);
    const stHtml = await page(s, 'student', '/scholarship/awards/' + a.id);
    assert.ok(!stHtml.includes('id="scConflict"')); assert.match(stHtml, /id="scHistory"/); assert.match(stHtml, /2026-09-15, solo 1\.0 h → 2026-09-15, solo 0\.0 h/);
    // the CFI sees the history too, and can now attest through the normal flow (attestation still required)
    const cfi = await view(s, 'cfiAssigned', a.id);
    assert.equal(cfi.body.corrections.length, 1); assert.deepEqual(cfi.body.qualifyingEntries.map((e) => e.id), [inPeriod.id]);
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id }))).body.code, 'attestation_required');
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.installment.attestedBy, s.accts.cfiAssigned.id);
    assert.equal(await rowCount(pool, a.id), 1);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'payable');
    // the history is append-only: the database refuses to change or remove it
    for (const sql of ["UPDATE scholarship_entry_corrections SET old_solo_tenths = 0", "DELETE FROM scholarship_entry_corrections", "TRUNCATE scholarship_entry_corrections"]) {
      await assert.rejects(pool.query(sql), (e) => e.code === '23001' && /scholarship_append_only/.test(e.message), sql);
    }
    assert.equal((await corrections(pool)).length, 1);
  } finally { await s.close(); }
}));

pgTest('correction by deleting the entry, and by moving its date, are recorded; a later edit that re-creates a conflict is caught again', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 0.8 });
    const other = await logFlight(s, { date: '2026-10-01', solo: 0.5 });
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const a = await createAward(s);
    assert.equal((await view(s, 'student', a.id)).body.conflict.entries.length, 2);
    // moving the date of one into the award period keeps it a solo, so that is the *qualifying* kind of flight, not a conflict
    assert.equal((await putEntry(s, 'student', other.id, { date: '2026-12-06' })).status, 200);
    let st = await view(s, 'student', a.id);
    assert.deepEqual(st.body.conflict.entries.map((e) => e.id), [prior.id]); assert.equal(st.body.installment.state, 'conflict');
    const del = await s.json(await s.call('student', 'DELETE', '/api/cockpit/entries/' + prior.id));
    assert.equal(del.status, 200);
    st = await view(s, 'student', a.id);
    assert.equal(st.body.installment.state, 'awaiting_cfi'); assert.deepEqual(st.body.conflict.entries, []);
    const hist = await corrections(pool);
    assert.deepEqual(hist.map((h) => [h.kind, h.entry_id, h.old_date, h.old_solo_tenths, h.new_date, h.new_solo_tenths]),
      [['edit', other.id, '2026-10-01', 5, '2026-12-06', 5], ['delete', prior.id, '2026-09-15', 8, null, null]]);
    // a *new* solo logged before the award starts is a fresh conflict (the check re-runs on every read)
    const late = await logFlight(s, { date: '2026-10-20', solo: 0.3 });
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'conflict');
    assert.equal((await putEntry(s, 'student', late.id, { solo: 0 })).status, 200);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'awaiting_cfi');
    assert.equal((await corrections(pool)).length, 3);
    // once confirmed, the confirmation is the record: later logbook edits do not flip a payable award back
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(ok.status, 201);
    await logFlight(s, { date: '2026-08-01', solo: 2.0 });
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'payable');
    // another student's edits never appear in this student's history
    const two = await logFlight(s, { date: '2026-12-07', solo: 1.0 }, 'studentTwo');
    await putEntry(s, 'studentTwo', two.id, { solo: 0 });
    assert.equal((await view(s, 'student', a.id)).body.corrections.length, 3);
  } finally { await s.close(); }
}));

const replaceCall = async (s, who, id, body = {}) => s.json(await s.call(who, 'POST', '/api/v2/scholarship/awards/' + id + '/replace', body));
const confirmCall = async (s, award, entryId) => s.json(await s.call('cfiAssigned', 'POST', confirmUrl(award), { entryId }));
const instIns = (awardId) => ["INSERT INTO scholarship_installments (id, award_id, rule_id, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256, solo_rule)" +
  " SELECT 'in_' || substr(md5(random()::text), 1, 16), a.id, r.id, 100000, a.payee_id, a.recipient_account_id, a.cfi_account_id, 'ffffffffffffffff', '2026-12-10', 14, '{}', $2, $3, r.solo_rule" +
  " FROM scholarship_awards a JOIN scholarship_rules r ON r.award_id = a.id WHERE a.id = $1", [awardId, 'ab'.repeat(16), 'cd'.repeat(32)]];

pgTest('replacing an award: the original is kept, marked replaced and linked; only the replacement can become payable; recipient carries over', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const flight = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const a = await createAward(s); // redeemed, first-ever
    // guards: students, other sponsors and bad ids can't replace
    assert.equal((await replaceCall(s, 'student', a.id, { soloRule: 'any_solo' })).status, 403);
    assert.equal((await replaceCall(s, 'sponsor', 'aw_0000000000000000', { soloRule: 'any_solo' })).status, 404);
    assert.equal((await replaceCall(s, 'sponsor', a.id, { soloRule: 'sometimes' })).status, 400);
    assert.equal((await pool.query('SELECT status FROM scholarship_awards WHERE id = $1', [a.id])).rows[0].status, 'active');
    const r = await replaceCall(s, 'sponsor', a.id, { soloRule: 'any_solo' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.replacesId, a.id); assert.equal(r.body.carriedOver, 'recipient'); assert.equal(r.body.inviteCode, null);
    const rows = (await pool.query('SELECT id, status, replaced_by_award_id, replaces_award_id, replaced_at, recipient_account_id, amount_cents, cfi_account_id, payee_id FROM scholarship_awards ORDER BY created_at')).rows;
    assert.equal(rows.length, 2, 'the original is kept, not deleted');
    const [orig, repl] = rows;
    assert.equal(orig.id, a.id); assert.equal(orig.status, 'replaced'); assert.equal(orig.replaced_by_award_id, r.body.id); assert.ok(orig.replaced_at);
    assert.equal(repl.id, r.body.id); assert.equal(repl.status, 'active'); assert.equal(repl.replaces_award_id, a.id);
    assert.equal(repl.recipient_account_id, orig.recipient_account_id); assert.equal(repl.amount_cents, orig.amount_cents); assert.equal(repl.cfi_account_id, orig.cfi_account_id);
    assert.equal((await pool.query('SELECT solo_rule FROM scholarship_rules WHERE award_id = $1', [r.body.id])).rows[0].solo_rule, 'any_solo');
    assert.equal((await pool.query('SELECT solo_rule FROM scholarship_rules WHERE award_id = $1', [a.id])).rows[0].solo_rule, 'first_ever_solo', 'the original keeps its locked rule');
    const ev = async (id) => (await pool.query('SELECT event FROM scholarship_events WHERE award_id = $1 ORDER BY id', [id])).rows.map((x) => x.event);
    assert.ok((await ev(a.id)).includes('award_replaced')); assert.ok((await ev(r.body.id)).includes('award_issued_as_replacement'));
    // already replaced: can't replace twice
    const again = await replaceCall(s, 'sponsor', a.id, { soloRule: 'first_ever_solo' });
    assert.equal(again.status, 409); assert.equal(again.body.code, 'already_replaced');
    // confirms on the original return a clear error and write nothing
    for (const body of [{ entryId: flight.id, attestFirstEver: true }, { entryId: flight.id }]) {
      const c = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), body));
      assert.equal(c.status, 409); assert.equal(c.body.code, 'award_replaced'); assert.equal(c.body.replacedBy, r.body.id);
      assert.match(c.body.error, /replaced by another award and can no longer be confirmed/);
    }
    assert.equal(await rowCount(pool, a.id), 0);
    // the original is shown as replaced, non-payable, with a link to the replacement; never offers a confirm button
    for (const who of ['sponsor', 'student', 'cfiAssigned']) {
      const v = await view(s, who, a.id);
      assert.equal(v.body.installment.state, 'replaced'); assert.equal(v.body.replacedBy.id, r.body.id);
      const html = await page(s, who, '/scholarship/awards/' + a.id);
      assert.match(html, /id="scReplaced"/); assert.ok(html.includes('href="/scholarship/awards/' + r.body.id + '"'));
      assert.ok(!html.includes('data-confirm-entry') && !html.includes('id="scReplaceForm"') && !html.includes('id="scReissue"'));
      const rv = await view(s, who, r.body.id);
      assert.equal(rv.body.replaces.id, a.id);
      assert.match(await page(s, who, '/scholarship/awards/' + r.body.id), /id="scReplaces"/);
    }
    assert.match(await page(s, 'sponsor', '/scholarship'), /Replaced: not payable/);
    // the replacement goes through the normal flow; the original stays non-payable
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(r.body), { entryId: flight.id }));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal((await view(s, 'sponsor', r.body.id)).body.installment.state, 'payable');
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'replaced');
    assert.equal(await rowCount(pool, a.id), 0);
    // a payable award can't be replaced
    const late = await replaceCall(s, 'sponsor', r.body.id, { soloRule: 'first_ever_solo' });
    assert.equal(late.status, 409); assert.equal(late.body.code, 'already_payable');
    // the database refuses on its own (no app code): an installment on the replaced award, un-replacing, and deleting an award
    await assert.rejects(pool.query(...instIns(a.id)), (e) => e.code === '23514' && /scholarship_award_not_active/.test(e.message));
    await assert.rejects(pool.query("UPDATE scholarship_awards SET status = 'active' WHERE id = $1", [a.id]), (e) => /scholarship_award_replaced|scholarship_awards_replaced_ck/.test(e.message));
    await assert.rejects(pool.query("UPDATE scholarship_awards SET replaced_by_award_id = NULL, status = 'active', replaced_at = NULL WHERE id = $1", [a.id]), (e) => /scholarship_award_replaced/.test(e.message));
    await assert.rejects(pool.query("DELETE FROM scholarship_awards WHERE id = $1", [a.id]), (e) => /scholarship_append_only/.test(e.message));
    await assert.rejects(pool.query("UPDATE scholarship_awards SET status = 'replaced', replaced_by_award_id = $2, replaced_at = now() WHERE id = $1", [r.body.id, a.id]), (e) => /scholarship_award_payable/.test(e.message));
    assert.equal(await rowCount(pool, a.id), 0);
  } finally { await s.close(); }
}));

pgTest('replacing an award whose code was never redeemed: the old code stops working, the replacement gets a new single-use code', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const a = await createAward(s, undefined, null);
    const r = await replaceCall(s, 'sponsor', a.id, { soloRule: 'any_solo' });
    assert.equal(r.status, 201); assert.equal(r.body.carriedOver, 'new_invite'); assert.match(r.body.inviteCode, /^SCH-/); assert.notEqual(r.body.inviteCode, a.inviteCode);
    assert.equal((await redeemCall(s, 'student', a.inviteCode)).status, 400, 'the original code is revoked');
    assert.equal((await pool.query('SELECT recipient_account_id FROM scholarship_awards WHERE id = $1', [a.id])).rows[0].recipient_account_id, null);
    assert.equal((await reissueCall(s, a.id)).status, 409);
    const ok = await redeemCall(s, 'student', r.body.inviteCode);
    assert.equal(ok.status, 200); assert.equal(ok.body.id, r.body.id);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_invites WHERE award_id = $1 AND redeemed_at IS NULL AND revoked_at IS NULL', [a.id])).rows[0].n, 0);
    // a rule change shows up in the replacement's conflict check: first-ever -> any-solo clears a genuine prior solo for the new award
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0 });
    await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    assert.equal((await view(s, 'student', r.body.id)).body.installment.state, 'awaiting_cfi');
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'replaced');
    assert.equal((await view(s, 'student', a.id)).status, 404, 'the student was never a party to the original');
    assert.ok(prior.id);
  } finally { await s.close(); }
}));
const reissueCall = async (s, id) => s.json(await s.call('sponsor', 'POST', '/api/v2/scholarship/awards/' + id + '/invite', {}));

pgTest('race: concurrent confirms vs a replace can never leave a replaced award payable (row lock in the app, triggers in the database)', () => withSchema(async (pool, url) => {
  const s = await boot(pool);
  try {
    const flight = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    let replacedWins = 0, confirmWins = 0;
    for (let round = 0; round < 8; round++) {
      const a = await createAward(s, { soloRule: 'any_solo' });
      const calls = [];
      for (let i = 0; i < 6; i++) calls.push(confirmCall(s, a, flight.id));
      calls.splice(round % 4, 0, replaceCall(s, 'sponsor', a.id, { soloRule: 'any_solo' }));
      const out = await Promise.all(calls);
      const rep = out.find((x) => x.body.replacesId || x.body.code === 'already_payable' || x.body.code === 'already_replaced');
      const confirms = out.filter((x) => x !== rep);
      const orig = (await pool.query('SELECT status, replaced_by_award_id FROM scholarship_awards WHERE id = $1', [a.id])).rows[0];
      const n = await rowCount(pool, a.id);
      if (orig.status === 'replaced') {
        replacedWins++;
        assert.equal(rep.status, 201); assert.equal(n, 0, 'a replaced award has no installment');
        assert.ok(confirms.every((x) => x.status === 409 && x.body.code === 'award_replaced'), JSON.stringify(confirms.map((x) => x.body)));
      } else {
        confirmWins++;
        assert.equal(rep.status, 409); assert.equal(rep.body.code, 'already_payable'); assert.equal(n, 1);
        assert.equal(confirms.filter((x) => x.status === 201).length, 1);
      }
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM scholarship_installments i JOIN scholarship_awards w ON w.id = i.award_id WHERE w.status = 'replaced'")).rows[0].n, 0);
    }
    assert.equal(replacedWins + confirmWins, 8);
  } finally { await s.close(); }

  // The same guarantee with no app code at all: two raw connections, both orders.
  const s2 = await boot(pool);
  const mk = async () => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
  try {
    const flight = await logFlight(s2, { date: '2026-12-05', solo: 1.1 });
    assert.ok(flight.id);
    const flightAward = async () => { const a = await createAward(s2, { soloRule: 'any_solo' }); return a.id; };
    const replacement = async (c, origId) => {
      const o = (await c.query('SELECT * FROM scholarship_awards WHERE id = $1', [origId])).rows[0];
      const nid = 'aw_' + crypto.randomBytes(8).toString('hex');
      await c.query("INSERT INTO scholarship_awards (id, sponsor_account_id, recipient_account_id, cfi_account_id, payee_id, title, amount_cents, starts_on, ends_on, replaces_award_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [nid, o.sponsor_account_id, o.recipient_account_id, o.cfi_account_id, o.payee_id, o.title, o.amount_cents, o.starts_on, o.ends_on, origId]);
      return nid;
    };
    const pending = (p) => Promise.race([p.then(() => 'done', () => 'done'), new Promise((r) => setTimeout(() => r('waiting'), 400))]);
    // (1) installment inserted first (uncommitted); a concurrent replace must wait, then be refused
    {
      const id = await flightAward(); const c1 = await mk(), c2 = await mk();
      await c1.query('BEGIN'); await c1.query(...instIns(id));
      await c2.query('BEGIN'); const nid = await replacement(c2, id);
      const upd = c2.query("UPDATE scholarship_awards SET status = 'replaced', replaced_by_award_id = $2, replaced_at = now() WHERE id = $1", [id, nid]);
      const outcome = upd.then(() => 'replaced', (e) => e.message);
      assert.equal(await pending(upd), 'waiting', 'the replace waits for the in-flight installment');
      await c1.query('COMMIT');
      assert.match(await outcome, /scholarship_award_payable/);
      await c2.query('ROLLBACK'); await c1.end(); await c2.end();
      assert.equal((await pool.query('SELECT status FROM scholarship_awards WHERE id = $1', [id])).rows[0].status, 'active');
      assert.equal(await rowCount(pool, id), 1);
    }
    // (2) replace first (uncommitted); a concurrent installment insert must wait, then be refused
    {
      const id = await flightAward(); const c1 = await mk(), c2 = await mk();
      await c2.query('BEGIN'); const nid = await replacement(c2, id);
      await c2.query("UPDATE scholarship_awards SET status = 'replaced', replaced_by_award_id = $2, replaced_at = now() WHERE id = $1", [id, nid]);
      await c1.query('BEGIN');
      const ins = c1.query(...instIns(id));
      const outcome = ins.then(() => 'inserted', (e) => e.message);
      assert.equal(await pending(ins), 'waiting', 'the installment waits for the in-flight replace');
      await c2.query('COMMIT');
      assert.match(await outcome, /scholarship_award_not_active/);
      await c1.query('ROLLBACK'); await c1.end(); await c2.end();
      assert.equal(await rowCount(pool, id), 0);
    }
  } finally { await s2.close(); }
}));

pgTest('migration rollback also removes the trigger on student_docs and the scholarship functions; re-apply restores them', () => withSchema(async (pool) => {
  await migrateScholarship(pool);
  const trig = async () => (await pool.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname LIKE 'scholarship_%' AND NOT tgisinternal")).rows[0].n;
  const fns = async () => (await pool.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.proname LIKE 'scholarship_%' AND n.nspname = current_schema()")).rows[0].n;
  assert.ok((await trig()) >= 6); assert.equal(await fns(), 5);
  await rollbackScholarship(pool);
  assert.equal(await trig(), 0); assert.equal(await fns(), 0);
  assert.equal((await pool.query("SELECT to_regclass('student_docs') AS t")).rows[0].t !== null, true, 'student_docs itself is untouched');
  await migrateScholarship(pool);
  assert.ok((await trig()) >= 6); assert.equal(await fns(), 5);
}));

// ---------------------------------------------------------------------------------------------------------------------
// Undated solo entries (first-ever): pending clarification, not "earlier" (turn 4)
// ---------------------------------------------------------------------------------------------------------------------
const CLARIFY_LABEL = 'Eligibility pending clarification';
const htmlText = (h) => h.replaceAll('&#39;', "'");
/** A solo entry with no date, as an import or an old record could leave behind. Written straight to the logbook doc. */
async function addUndatedSolo(pool, studentId, id, solo = 1.0) {
  await pool.query(
    "INSERT INTO student_docs (student_id, kind, doc) VALUES ($1, 'entries', jsonb_build_array(jsonb_build_object('id', $2::text, 'totalTime', 1.2, 'solo', $3::numeric, 'dual', 0, 'from', 'KXYZ', 'to', 'KXYZ')))" +
    " ON CONFLICT (student_id, kind) DO UPDATE SET doc = student_docs.doc || EXCLUDED.doc", [studentId, id, solo]);
}

pgTest('undated solo: "Eligibility pending clarification" for student, CFI and sponsor; confirmation paused (422 solo_date_missing); sponsor sees no entry details; dating it before the award makes it a confirmed conflict', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1, remarks: 'sample in period' });
    const U = 'abababababababab';
    await addUndatedSolo(pool, s.accts.student.id, U, 1.0);
    const a = await createAward(s, undefined, null);
    const red = await redeemCall(s, 'student', a.inviteCode);
    // at redemption: which entry needs a date, with a link to review it
    assert.equal(red.status, 200); assert.deepEqual(red.body.conflict, []);
    assert.deepEqual(red.body.undated, [{ id: U, date: null, soloTenths: 10, reviewHref: '/scholarship/entries/' + U, logbookHref: '/cockpit/logbook#entry-' + U }]);
    // student
    const st = await view(s, 'student', a.id);
    assert.equal(st.body.installment.state, 'clarify'); assert.equal(st.body.installment.label, CLARIFY_LABEL);
    assert.deepEqual(st.body.clarify.entries.map((e) => e.id), [U]); assert.deepEqual(st.body.conflict.entries, []);
    const stHtml = await page(s, 'student', '/scholarship/awards/' + a.id);
    assert.match(stHtml, /id="scClarify"/); assert.ok(stHtml.includes('no date, solo 1.0 h'));
    assert.ok(stHtml.includes('href="/scholarship/entries/' + U + '?award=' + a.id + '"')); assert.ok(stHtml.includes('/cockpit/logbook#entry-' + U));
    assert.ok(!stHtml.includes('id="scConflict"'));
    // the progress bar: its own state, class and text (not the red conflict look)
    assert.match(stHtml, /<li data-step="pending" class="now clarify" data-flag="clarify" aria-current="step">/);
    assert.match(stHtml, /<span class="sc-tag" data-flag="clarify">Needs clarification<\/span>/);
    assert.ok(!stHtml.includes('now stop') && !stHtml.includes("Doesn&#39;t meet the rule"));
    const css = await fetch(s.base + '/cockpit/assets/scholarship.css');
    assert.equal(css.status, 200);
    const cssText = await css.text();
    assert.match(cssText, /\.sc-steps li\.now\.stop\{[^}]*#ff6b8b/); assert.match(cssText, /\.sc-steps li\.now\.clarify\{[^}]*#fb923c/);
    assert.ok(!/<script(?![^>]*\ssrc=)|\sstyle=|\son[a-z]+=/i.test(stHtml), 'strict CSP: no inline script, style or handlers');
    // CFI: paused, nothing to press, and the server refuses a direct confirm with a distinct code
    const cfi = await view(s, 'cfiAssigned', a.id);
    assert.equal(cfi.body.installment.state, 'clarify'); assert.deepEqual(cfi.body.qualifyingEntries, []);
    const cfiHtml = await page(s, 'cfiAssigned', '/scholarship/awards/' + a.id);
    assert.match(cfiHtml, /id="scClarifyCfi"/); assert.ok(!cfiHtml.includes('data-confirm-entry') && !cfiHtml.includes('id="scAttest"'));
    assert.match(cfiHtml, /data-flag="clarify"/);
    const direct = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(direct.status, 422); assert.equal(direct.body.code, 'solo_date_missing');
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: U, attestFirstEver: true }))).status, 422);
    assert.equal(await rowCount(pool, a.id), 0);
    assert.ok((await pool.query("SELECT 1 FROM scholarship_events WHERE event = 'confirm_refused' AND detail->>'reason' = 'solo_date_missing'")).rows.length >= 1);
    // sponsor: the status, never the entry
    const sp = await view(s, 'sponsor', a.id);
    assert.equal(sp.body.installment.state, 'clarify'); assert.equal(sp.body.installment.label, CLARIFY_LABEL);
    assert.equal(sp.body.names[sp.body.award.recipientId], s.accts.student.name);
    const wire = JSON.stringify(sp.body);
    for (const secret of [U, inPeriod.id, '2026-12-05', 'sample in period', '"clarify":', '"conflict":', '"corrections"', 'reviewHref', 'soloTenths', 'no date']) assert.ok(!wire.includes(secret), 'sponsor JSON must not contain ' + secret);
    const spHtml = await page(s, 'sponsor', '/scholarship/awards/' + a.id);
    assert.ok(spHtml.includes(CLARIFY_LABEL)); assert.match(spHtml, /id="scClarifySponsor"/); assert.match(spHtml, /<span class="sc-tag" data-flag="clarify">Needs clarification<\/span>/);
    for (const secret of [U, inPeriod.id, '2026-12-05', 'sample in period', 'data-review-entry', 'id="scHistory"', 'no date', 'id="scClarify"']) assert.ok(!spHtml.includes(secret), 'sponsor HTML must not contain ' + secret);
    assert.ok(!(await page(s, 'sponsor', '/scholarship')).includes(U));
    // an "a solo flight" award for the same student is unaffected by an undated entry
    const b = await createAward(s, { soloRule: 'any_solo' }, null);
    const redB = await redeemCall(s, 'student', b.inviteCode);
    assert.deepEqual(redB.body.undated, []); assert.equal((await view(s, 'student', b.id)).body.installment.state, 'awaiting_cfi');
    assert.equal(await (async () => (await corrections(pool)).length)(), 0, 'nothing has been corrected yet');
    // the student adds a date EARLIER than the award: the clarification resolves into a confirmed conflict
    const fix = await putEntry(s, 'student', U, { date: '2026-09-15' });
    assert.equal(fix.status, 200, JSON.stringify(fix.body));
    const hist = await corrections(pool);
    assert.equal(hist.length, 1);
    assert.deepEqual({ kind: hist[0].kind, entry: hist[0].entry_id, od: hist[0].old_date, ot: hist[0].old_solo_tenths, nd: hist[0].new_date, nt: hist[0].new_solo_tenths, by: hist[0].changed_by },
      { kind: 'edit', entry: U, od: null, ot: 10, nd: '2026-09-15', nt: 10, by: s.accts.student.id });
    const st2 = await view(s, 'student', a.id);
    assert.equal(st2.body.installment.state, 'conflict'); assert.equal(st2.body.installment.label, "Doesn't meet this award's rule");
    assert.deepEqual(st2.body.conflict.entries.map((e) => e.id), [U]); assert.deepEqual(st2.body.clarify.entries, []);
    const sp2 = await view(s, 'sponsor', a.id);
    assert.equal(sp2.body.installment.state, 'conflict'); assert.equal(sp2.body.installment.label, "Doesn't meet this award's rule");
    const spHtml2 = htmlText(await page(s, 'sponsor', '/scholarship/awards/' + a.id));
    assert.match(spHtml2, /<span class="sc-tag" data-flag="stop">Doesn't meet the rule<\/span>/); assert.match(spHtml2, /class="now stop"/);
    assert.ok(!spHtml2.includes(CLARIFY_LABEL));
    for (const secret of [U, '2026-09-15', 'id="scHistory"', 'oldSoloTenths', 'no date']) assert.ok(!(JSON.stringify(sp2.body) + spHtml2).includes(secret), 'sponsor must not see ' + secret);
    const stHtml2 = htmlText(await page(s, 'student', '/scholarship/awards/' + a.id));
    assert.match(stHtml2, /id="scConflict"/); assert.ok(stHtml2.includes('2026-09-15, solo 1.0 h')); assert.ok(!stHtml2.includes('id="scClarify"'));
    const refused = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }));
    assert.equal(refused.status, 422); assert.equal(refused.body.code, 'prior_solo_on_record');
    // both sides of the history: the CFI sees old and new values; the sponsor never does
    const cfi2 = await view(s, 'cfiAssigned', a.id);
    assert.equal(cfi2.body.corrections.length, 1);
    assert.deepEqual([cfi2.body.corrections[0].oldDate, cfi2.body.corrections[0].oldSoloTenths, cfi2.body.corrections[0].newDate, cfi2.body.corrections[0].newSoloTenths], [null, 10, '2026-09-15', 10]);
    assert.ok(htmlText(await page(s, 'cfiAssigned', '/scholarship/awards/' + a.id)).includes('no date, solo 1.0 h → 2026-09-15, solo 1.0 h'));
    assert.ok(htmlText(await page(s, 'student', '/scholarship/awards/' + a.id)).includes('no date, solo 1.0 h → 2026-09-15, solo 1.0 h'));
    assert.equal(await rowCount(pool, a.id), 0);
  } finally { await s.close(); }
}));

pgTest('undated solo that is the only solo: adding a date inside the award period makes it eligible, and the CFI attests it to Payable', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const U = 'cdcdcdcdcdcdcdcd';
    await addUndatedSolo(pool, s.accts.student.id, U, 1.2);
    const a = await createAward(s, undefined, null);
    const red = await redeemCall(s, 'student', a.inviteCode);
    assert.deepEqual(red.body.undated.map((e) => e.id), [U]);
    for (const who of ['student', 'cfiAssigned', 'sponsor']) {
      const v = await view(s, who, a.id);
      assert.equal(v.body.installment.state, 'clarify', who); assert.equal(v.body.installment.label, CLARIFY_LABEL, who);
    }
    assert.ok(!JSON.stringify((await view(s, 'sponsor', a.id)).body).includes(U));
    // the undated entry itself can't be confirmed either (no date), and nothing is written
    const early = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: U, attestFirstEver: true }));
    assert.equal(early.status, 422); assert.equal(await rowCount(pool, a.id), 0);
    // add the date: inside the period, and it is the only solo
    assert.equal((await putEntry(s, 'student', U, { date: '2026-12-05' })).status, 200);
    const hist = await corrections(pool);
    assert.deepEqual(hist.map((h) => [h.kind, h.entry_id, h.old_date, h.old_solo_tenths, h.new_date, h.new_solo_tenths]), [['edit', U, null, 12, '2026-12-05', 12]]);
    for (const who of ['student', 'cfiAssigned', 'sponsor']) {
      const v = await view(s, who, a.id);
      assert.equal(v.body.installment.state, 'awaiting_cfi', who); assert.equal(v.body.installment.label, 'Flight logged, awaiting CFI confirmation', who);
    }
    const cfiHtml = await page(s, 'cfiAssigned', '/scholarship/awards/' + a.id);
    assert.match(cfiHtml, /id="scAttest"/); assert.ok(cfiHtml.includes('data-confirm-entry="' + U + '"')); assert.ok(!cfiHtml.includes('id="scClarifyCfi"'));
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: U }))).body.code, 'attestation_required');
    const ok = await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: U, attestFirstEver: true }));
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.installment.attestedBy, s.accts.cfiAssigned.id);
    const sp = await view(s, 'sponsor', a.id);
    assert.equal(sp.body.installment.state, 'payable');
    // the history is still there and the sponsor still has no correction details
    assert.equal((await corrections(pool)).length, 1);
    assert.ok(!JSON.stringify(sp.body).includes('oldDate') && !('corrections' in sp.body));
  } finally { await s.close(); }
}));

pgTest('a confirmed conflict outranks an undated entry; fixing the conflict then falls back to clarification until the date is added', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0 });
    const inPeriod = await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const U = 'efefefefefefefef';
    await addUndatedSolo(pool, s.accts.student.id, U, 0.5);
    const a = await createAward(s, undefined, null);
    const red = await redeemCall(s, 'student', a.inviteCode);
    assert.deepEqual(red.body.conflict.map((e) => e.id), [prior.id]); assert.deepEqual(red.body.undated.map((e) => e.id), [U]);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'conflict');
    const stHtml = await page(s, 'student', '/scholarship/awards/' + a.id);
    assert.match(stHtml, /id="scConflict"/); assert.match(stHtml, /id="scClarify"/);
    assert.equal((await putEntry(s, 'student', prior.id, { solo: 0, dual: 1.0 })).status, 200);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'clarify');
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }))).body.code, 'solo_date_missing');
    assert.equal((await putEntry(s, 'student', U, { date: '2026-12-06' })).status, 200);
    assert.equal((await view(s, 'sponsor', a.id)).body.installment.state, 'awaiting_cfi');
    // the earliest dated solo is the first-ever one: the later one is refused, the earliest goes through
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: U, attestFirstEver: true }))).body.code, 'prior_solo_on_record');
    assert.equal((await s.json(await s.call('cfiAssigned', 'POST', confirmUrl(a), { entryId: inPeriod.id, attestFirstEver: true }))).status, 201);
    assert.equal((await corrections(pool)).length, 2);
  } finally { await s.close(); }
}));

pgTest('correction details: the CFI sees old and new values for an eligibility-changing correction; the sponsor never does (API, page, hub)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const prior = await logFlight(s, { date: '2026-09-15', solo: 1.0 });
    await logFlight(s, { date: '2026-12-05', solo: 1.1 });
    const a = await createAward(s);
    assert.equal((await putEntry(s, 'student', prior.id, { solo: 0, dual: 1.0 })).status, 200);
    const cfi = await view(s, 'cfiAssigned', a.id);
    assert.equal(cfi.body.corrections.length, 1);
    const c = cfi.body.corrections[0];
    assert.deepEqual([c.kind, c.entryId, c.oldDate, c.oldSoloTenths, c.newDate, c.newSoloTenths, c.changedBy], ['edit', prior.id, '2026-09-15', 10, '2026-09-15', 0, s.accts.student.id]);
    const cfiHtml = htmlText(await page(s, 'cfiAssigned', '/scholarship/awards/' + a.id));
    assert.match(cfiHtml, /id="scHistory"/); assert.ok(cfiHtml.includes('2026-09-15, solo 1.0 h → 2026-09-15, solo 0.0 h'));
    const sp = await view(s, 'sponsor', a.id);
    const wire = JSON.stringify(sp.body);
    for (const x of ['corrections', 'oldDate', 'oldSoloTenths', 'newSoloTenths', prior.id, '2026-09-15']) assert.ok(!wire.includes(x), 'sponsor JSON must not contain ' + x);
    for (const p of ['/scholarship/awards/' + a.id, '/scholarship']) {
      const h = htmlText(await page(s, 'sponsor', p));
      for (const x of ['id="scHistory"', 'solo 1.0 h', 'solo 0.0 h', '→', prior.id, '2026-09-15', 'data-correction']) assert.ok(!h.includes(x), p + ' must not contain ' + x);
    }
    // and the sponsor can't read the history any other way
    assert.equal((await s.call('sponsor', 'GET', '/scholarship/entries/' + prior.id)).status, 404);
  } finally { await s.close(); }
}));

pgTest('rule wording: the award page Rule line and the new-award form sentence follow the chosen option and the configured percentage (20 and 12.5), in every view', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const text = (h) => h.replaceAll('&#39;', "'");
    const FE = (pct) => "The student's first-ever solo during the award period earns " + pct + '%';
    const ANY = (pct) => 'A solo flight during the award period earns ' + pct + '%';
    const form = text(await (await s.call('sponsor', 'GET', '/scholarship/new')).text());
    assert.ok(form.includes(FE(20)), 'form shows the first-ever sentence');
    assert.ok(form.includes('id="scRuleSentence"'));
    assert.ok(!form.includes('Completed first solo earns'), 'old percent label is gone');
    assert.ok(form.includes('Percent of the award (%)'));
    assert.ok(!/<script(?![^>]*\ssrc=)|\sstyle=|\son[a-z]+=/i.test(form), 'strict CSP');
    const cases = [
      [{ soloRule: 'first_ever_solo', percent: '12.5' }, FE('12.5'), ANY('12.5')],
      [{ soloRule: 'any_solo', percent: '12.5' }, ANY('12.5'), FE('12.5')],
      [{ soloRule: 'any_solo', percent: '20' }, ANY(20), FE(20)],
      [{}, FE(20), ANY(20)],
    ];
    for (const [over, want, notWant] of cases) {
      const a = await createAward(s, over);
      for (const who of ['sponsor', 'student', 'cfiAssigned']) {
        const h = text(await (await s.call(who, 'GET', '/scholarship/awards/' + a.id)).text());
        assert.ok(h.includes('<dt>Rule</dt><dd>' + want), who + ' ' + JSON.stringify(over) + ' should show: ' + want);
        assert.ok(!h.includes(notWant), who + ' should not show the other rule sentence');
        assert.ok(!h.includes('Completed first solo earns'), 'old rule label is gone');
      }
    }
  } finally { await s.close(); }
}));
