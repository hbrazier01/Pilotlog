/**
 * Scholarship Phase 1 — multi-milestone schedules + separated verification (CFI) / payout (sponsor) layers.
 * Unit tests for the pure schedule math (always run) and Postgres integration tests (PILOTLOG_TEST_DATABASE_URL):
 * the fictional $1,000 five-milestone walkthrough end to end over HTTP, every milestone kind (onboarding,
 * cumulative_lessons, progress_review, first_solo inside a schedule), in-order confirmation, duplicate/concurrent
 * protection (transaction + FOR UPDATE + UNIQUE), authz (401/403/404), payout-before-verification refusals (API + DB),
 * strict sponsor privacy at every stage, append-only lesson corrections, replacement guards (incl. races), the
 * PR #59 single-rule installment payout, and migration scholarship_002 up + rollback.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
import { migrateScholarship, rollbackScholarship, SCHOLARSHIP_TABLES } from '../pilotlog-cli/src/lib/scholarship/schema.mjs';
import { migrateScholarshipMilestones, rollbackScholarshipMilestones, SCHOLARSHIP_MILESTONE_TABLES, SCHOLARSHIP_MILESTONES_MIGRATION } from '../pilotlog-cli/src/lib/scholarship/schemaMilestones.mjs';
import { registerScholarshipRoutes, SCHOLARSHIP_HEADERS } from '../pilotlog-cli/src/lib/scholarship/routes.mjs';
import { seedScholarshipSample, SAMPLE_PAYEE } from '../pilotlog-cli/src/lib/scholarship/seed.mjs';
import { runFiveMilestoneWalkthrough, WALKTHROUGH_PRIVATE_REMARK, WALKTHROUGH_REVIEW_NOTES } from '../pilotlog-cli/src/lib/scholarship/walkthrough.mjs';
import { STRICT_CSP } from '../pilotlog-cli/src/lib/cockpit/csp.mjs';
import {
  parseSchedule, scheduleStates, scheduleTotals, lessonEntryQualifies, qualifyingLessons, milestoneLabel,
  SAMPLE_FIVE_MILESTONE_SCHEDULE, SAMPLE_FIVE_MILESTONE_TOTAL_CENTS, MILESTONE_STATE_LABELS,
} from '../public/js/scholarship/terms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_ENABLE_SCHOLARSHIP: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AWARD = { startsOn: '2026-11-01', endsOn: '2027-04-30' };

// ───────────────────────── pure schedule math ─────────────────────────

test('parseSchedule: the $1,000 five-milestone sample is valid, ordered, integer cents, and sums to the award', () => {
  const s = parseSchedule(SAMPLE_FIVE_MILESTONE_SCHEDULE.map((m) => ({ ...m })), 100000);
  assert.equal(SAMPLE_FIVE_MILESTONE_TOTAL_CENTS, 100000);
  assert.deepEqual(s.map((m) => [m.position, m.kind, m.amountCents, m.targetCount]), [
    [1, 'onboarding', 10000, null], [2, 'cumulative_lessons', 20000, 2], [3, 'cumulative_lessons', 25000, 5], [4, 'cumulative_lessons', 25000, 8], [5, 'progress_review', 20000, null]]);
  assert.deepEqual(s.map(milestoneLabel), ['Onboarding', '2 dual lessons', '5 dual lessons', '8 dual lessons', 'CFI progress review + feedback']);
  // dollars text is accepted too (parsed as text, never through a float); 1, 3, 5, 7 lesson targets work
  const t = parseSchedule([{ kind: 'cumulative_lessons', targetCount: '1', amount: '0.10' }, { kind: 'cumulative_lessons', targetCount: 3, amount: '0.20' },
    { kind: 'cumulative_lessons', targetCount: 5, amountCents: 30 }, { kind: 'cumulative_lessons', targetCount: 7, amountCents: 41 }], 101);
  assert.deepEqual(t.map((m) => m.amountCents), [10, 20, 30, 41]);
});

test('parseSchedule refuses: wrong sum, fractional cents, non-increasing targets, duplicates, unknown kinds, empty/too long, bad solo rule', () => {
  const bad = (sched, total, code) => assert.throws(() => parseSchedule(sched, total), (e) => e.code === code, code);
  bad([{ kind: 'onboarding', amountCents: 10000 }], 100000, 'schedule_sum');
  bad([{ kind: 'onboarding', amountCents: 100.5 }], 100, 'bad_amount');
  bad([{ kind: 'onboarding', amountCents: '100' }], 100, 'bad_amount');
  bad([{ kind: 'onboarding', amount: '1.005' }], 100, 'bad_amount');
  bad([{ kind: 'onboarding', amountCents: 0 }], 100, 'bad_amount');
  bad([{ kind: 'cumulative_lessons', targetCount: 5, amountCents: 50 }, { kind: 'cumulative_lessons', targetCount: 5, amountCents: 50 }], 100, 'bad_target');
  bad([{ kind: 'cumulative_lessons', targetCount: 5, amountCents: 50 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 50 }], 100, 'bad_target');
  bad([{ kind: 'cumulative_lessons', targetCount: 2.5, amountCents: 100 }], 100, 'bad_target');
  bad([{ kind: 'cumulative_lessons', targetCount: 0, amountCents: 100 }], 100, 'bad_target');
  bad([{ kind: 'onboarding', amountCents: 50 }, { kind: 'onboarding', amountCents: 50 }], 100, 'bad_schedule');
  bad([{ kind: 'progress_review', amountCents: 50 }, { kind: 'progress_review', amountCents: 50 }], 100, 'bad_schedule');
  bad([{ kind: 'payday', amountCents: 100 }], 100, 'bad_milestone');
  bad([], 100, 'bad_schedule');
  bad(Array.from({ length: 13 }, () => ({ kind: 'cumulative_lessons', amountCents: 1 })), 13, 'bad_schedule');
  bad([{ kind: 'first_solo', soloRule: 'sometimes', amountCents: 100 }], 100, 'bad_solo_rule');
  assert.equal(parseSchedule([{ kind: 'first_solo', amountCents: 100 }], 100)[0].soloRule, 'first_ever_solo', 'first-ever is the default');
});

test('scheduleStates: in order, Awaiting -> Ready for CFI confirmation -> Payable -> Paid; totals; lessons need dual > 0 inside the period', () => {
  const ms = parseSchedule(SAMPLE_FIVE_MILESTONE_SCHEDULE.map((m) => ({ ...m })), 100000).map((m, i) => ({ ...m, id: 'm' + i }));
  const lesson = (d, dual = 1.2, id) => ({ id: id || (d.replace(/-/g, '') + '00000000').slice(0, 16), date: d, dual });
  const entries = [lesson('2026-11-03'), lesson('2026-11-05'), lesson('2026-11-07'), lesson('2026-10-30'), lesson('2026-11-09', 0), { id: 'abcdefabcdefabcd', date: '', dual: 1 }];
  assert.equal(qualifyingLessons(entries, AWARD).length, 3);
  assert.equal(lessonEntryQualifies(lesson('2026-10-30'), AWARD).ok, false);
  assert.equal(lessonEntryQualifies(lesson('2026-11-09', 0), AWARD).ok, false);
  let st = scheduleStates({ milestones: ms, award: { ...AWARD, recipientId: null }, entries: [] });
  assert.deepEqual(st.map((s) => s.state), ['awaiting', 'awaiting', 'awaiting', 'awaiting', 'awaiting']);
  st = scheduleStates({ milestones: ms, award: { ...AWARD, recipientId: 'r' }, entries });
  assert.deepEqual(st.map((s) => s.state), ['ready', 'awaiting', 'awaiting', 'awaiting', 'awaiting'], 'lessons wait for onboarding (in order)');
  assert.deepEqual(st[1].progress, { count: 2, logged: 3, target: 2 }); assert.equal(st[1].blockedBy, 1);
  const v = { m0: { id: 'v0' }, m1: { id: 'v1' } };
  st = scheduleStates({ milestones: ms, verifications: v, disbursements: { v0: { id: 'd0' } }, award: { ...AWARD, recipientId: 'r' }, entries });
  assert.deepEqual(st.map((s) => s.state), ['paid', 'payable', 'awaiting', 'awaiting', 'awaiting']);
  assert.deepEqual(scheduleTotals(100000, ms, st), { awardedCents: 100000, payableCents: 20000, paidCents: 10000, remainingCents: 70000 });
  st = scheduleStates({ milestones: ms, verifications: v, award: { ...AWARD, recipientId: 'r' }, entries, replaced: true });
  assert.deepEqual(st.map((s) => s.state), ['payable', 'payable', 'replaced', 'replaced', 'replaced']);
  assert.equal(MILESTONE_STATE_LABELS.ready, 'Ready for CFI confirmation');
});

// ───────────────────────── Postgres harness (same wiring readApi does with both flags on) ─────────────────────────

async function withSchema(fn) {
  const schema = 's_' + process.pid + '_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query('CREATE SCHEMA ' + schema);
  const u = new URL(TEST_DB); u.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 14 });
  try {
    await migrate(pool); await migrateAccountsV2(pool);
    return await fn(pool, u.toString());
  } finally {
    await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end();
  }
}

async function boot(pool) {
  await migrateScholarship(pool);
  await migrateScholarshipMilestones(pool);
  const accts = await seedScholarshipSample(pool);
  // a second sponsor account (not on any award) for the "other sponsor" checks
  await pool.query("INSERT INTO scholarship_roles (account_id, role, granted_by) VALUES ($1, 'sponsor', 'test') ON CONFLICT DO NOTHING", [accts.studentTwo.id]);
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.join(ROOT, 'public/js')));
  registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 });
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  registerScholarshipRoutes(app, { pool, escapeHtml: esc, env: ENV });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-schm-')), readEntries: () => [], escapeHtml: esc, accounts: scope, env: {} });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = 'http://127.0.0.1:' + srv.address().port;
  const cookies = {};
  for (const k of ['sponsor', 'student', 'studentTwo', 'cfiAssigned', 'cfiOther']) cookies[k] = 'pl_sid=' + (await createSession(pool, { studentId: accts[k].id })).token;
  const call = (who, method, p, body) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: cookies[who] } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body !== undefined ? JSON.stringify(body) : undefined });
  const json = async (r) => ({ status: r.status, body: await r.json() });
  const api = async (who, method, p, body) => json(await call(who, method, p, body));
  return { base, accts, call, json, api, close: () => new Promise((r) => srv.close(r)) };
}

const TERMS = (accts, over = {}) => ({ title: 'Milestone scholarship (sample)', cfiAccountId: accts.cfiAssigned.id, payeeId: SAMPLE_PAYEE.id,
  startsOn: AWARD.startsOn, endsOn: AWARD.endsOn, amount: '1000', schedule: SAMPLE_FIVE_MILESTONE_SCHEDULE.map((m) => ({ ...m })), ...over });

async function createScheduleAward(s, over = {}, redeemBy = 'student') {
  const r = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, over));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  if (redeemBy) {
    const x = await s.api(redeemBy, 'POST', '/api/v2/scholarship/redeem', { code: r.body.inviteCode });
    assert.equal(x.status, 200, JSON.stringify(x.body));
  }
  return r.body;
}
const msUrl = (award, mid, what) => '/api/v2/scholarship/awards/' + award.id + '/milestones/' + mid + '/' + what;
const view = (s, who, award) => s.api(who, 'GET', '/api/v2/scholarship/awards/' + award.id);
const page = async (s, who, award) => { const r = await s.call(who, 'GET', '/scholarship/awards/' + award.id); return { status: r.status, headers: r.headers, text: await r.text() }; };
async function logLesson(s, date, extra = {}, who = 'student') {
  const r = await s.api(who, 'POST', '/api/cockpit/entries', { date, totalTime: 1.3, dual: 1.3, from: 'SMPL1', to: 'SMPL2', aircraftId: 'SAMPLE-A9', remarks: 'PRIVATE-REMARK-' + date, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
const states = (v) => v.body.schedule.map((m) => m.state);
const PAY = { method: 'check', reference: 'Check no. 2001 (sample)', paymentDate: '2026-12-10' };

pgTest('five-milestone $1,000 walkthrough over HTTP: schedule -> redeem -> onboarding -> 2/5/8 lessons -> progress review -> manual payouts; totals at every stage', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, {}, null);
    assert.equal(award.ruleId, null); assert.equal(award.schedule.length, 5);
    assert.deepEqual(award.schedule.map((m) => [m.position, m.kind, m.amountCents]), [[1, 'onboarding', 10000], [2, 'cumulative_lessons', 20000], [3, 'cumulative_lessons', 25000], [4, 'cumulative_lessons', 25000], [5, 'progress_review', 20000]]);
    const mid = award.schedule.map((m) => m.id);
    let v = await view(s, 'sponsor', award);
    assert.equal(v.status, 200); assert.equal(v.body.scheduled, true);
    assert.deepEqual(states(v), ['awaiting', 'awaiting', 'awaiting', 'awaiting', 'awaiting']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, payableCents: 0, paidCents: 0, remainingCents: 100000 });
    // before redemption nothing can be confirmed
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[0], 'confirm'), {})).body.code, 'no_recipient');
    const red = await s.api('student', 'POST', '/api/v2/scholarship/redeem', { code: award.inviteCode });
    assert.equal(red.status, 200); assert.equal(red.body.soloRule, null); assert.deepEqual(red.body.conflict, []);
    v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['ready', 'awaiting', 'awaiting', 'awaiting', 'awaiting']);
    // onboarding
    let c = await s.api('cfiAssigned', 'POST', msUrl(award, mid[0], 'confirm'), { confirmedBy: s.accts.cfiOther.id });
    assert.equal(c.status, 201, JSON.stringify(c.body)); assert.equal(c.body.verification.status, 'payable'); assert.match(c.body.verification.evidenceSha256, /^[0-9a-f]{64}$/);
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['payable', 'awaiting', 'awaiting', 'awaiting', 'awaiting']);
    assert.equal(v.body.schedule[0].verification.confirmedBy, s.accts.cfiAssigned.id, 'confirmer is the session account, not the body');
    assert.deepEqual(v.body.totals, { awardedCents: 100000, payableCents: 10000, paidCents: 0, remainingCents: 90000 });
    // lessons: 1 logged -> awaiting; 2 logged -> ready
    const l = [await logLesson(s, '2026-11-03')];
    v = await view(s, 'student', award);
    assert.equal(v.body.schedule[1].state, 'awaiting'); assert.deepEqual(v.body.schedule[1].progress, { count: 1, logged: 1, target: 2 });
    l.push(await logLesson(s, '2026-11-08'));
    v = await view(s, 'cfiAssigned', award);
    assert.equal(v.body.schedule[1].state, 'ready'); assert.equal(v.body.schedule[1].stateLabel, 'Ready for CFI confirmation');
    assert.deepEqual(v.body.lessons.map((e) => e.id), l.map((e) => e.id));
    c = await s.api('cfiAssigned', 'POST', msUrl(award, mid[1], 'confirm'), { entryIds: l.map((e) => e.id) });
    assert.equal(c.status, 201, JSON.stringify(c.body)); assert.deepEqual(c.body.verification.entryIds, l.map((e) => e.id));
    // sponsor records the onboarding payout (ACH) -> Paid
    const p = await s.api('sponsor', 'POST', msUrl(award, mid[0], 'payout'), { method: 'ach', reference: 'ACH trace SAMPLE-0001', paymentDate: '2026-11-15' });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.equal(p.body.disbursement.status, 'paid'); assert.equal(p.body.disbursement.fundingSource, 'usd_manual'); assert.equal(p.body.disbursement.amountCents, 10000);
    assert.equal(p.body.disbursement.method, 'ach'); assert.equal(p.body.disbursement.paymentDate, '2026-11-15'); assert.equal(p.body.disbursement.recordedBy, s.accts.sponsor.id);
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['paid', 'payable', 'awaiting', 'awaiting', 'awaiting']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, payableCents: 20000, paidCents: 10000, remainingCents: 70000 });
    assert.equal(v.body.schedule[0].payout.referenceNote, 'ACH trace SAMPLE-0001');
    // the student sees Paid + date, not the sponsor's bookkeeping
    const sv = await view(s, 'student', award);
    assert.equal(sv.body.schedule[0].payout.status, 'paid'); assert.equal(sv.body.schedule[0].payout.paymentDate, '2026-11-15'); assert.ok(!('referenceNote' in sv.body.schedule[0].payout));
    // 5 and 8 lessons
    for (const d of ['2026-11-12', '2026-11-19', '2026-11-26', '2026-12-01', '2026-12-04', '2026-12-08']) l.push(await logLesson(s, d));
    v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['paid', 'payable', 'ready', 'awaiting', 'awaiting'], '8 lessons logged, but milestone 4 waits for 3 (in order)');
    assert.equal(v.body.schedule[3].blockedBy, 3);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[3], 'confirm'), { entryIds: l.map((e) => e.id) })).body.code, 'earlier_milestone_pending');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[2], 'confirm'), { entryIds: l.slice(0, 5).map((e) => e.id) })).status, 201);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[3], 'confirm'), { entryIds: l.map((e) => e.id) })).status, 201);
    // progress review: needs real feedback
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[4], 'confirm'), {})).body.code, 'notes_required');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[4], 'confirm'), { notes: '   ' })).body.code, 'notes_required');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid[4], 'confirm'), { notes: 'x'.repeat(4001) })).body.code, 'notes_too_long');
    c = await s.api('cfiAssigned', 'POST', msUrl(award, mid[4], 'confirm'), { notes: '  Sample feedback: steady progress; next, crosswind landings.  ' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    v = await view(s, 'student', award);
    assert.equal(v.body.schedule[4].verification.review.notes, 'Sample feedback: steady progress; next, crosswind landings.', 'the student sees the CFI feedback');
    v = await view(s, 'sponsor', award);
    assert.deepEqual(v.body.schedule[4].verification.review, { submitted: true }, 'the sponsor does not see the feedback text');
    assert.deepEqual(v.body.totals, { awardedCents: 100000, payableCents: 90000, paidCents: 10000, remainingCents: 0 });
    // remaining payouts (check / ach / wire)
    for (const [i, method] of [[1, 'check'], [2, 'ach'], [3, 'wire'], [4, 'other']]) {
      const r = await s.api('sponsor', 'POST', msUrl(award, mid[i], 'payout'), { ...PAY, method, reference: 'Sample ref ' + i });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['paid', 'paid', 'paid', 'paid', 'paid']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, payableCents: 0, paidCents: 100000, remainingCents: 0 });
    // confirmed lesson evidence for the sponsor: count + date + dual time only
    assert.deepEqual(v.body.schedule[2].verification.lessons, { count: 5, targetCount: 5, flights: l.slice(0, 5).map((e) => ({ date: e.date, dualTenths: 13 })) });
    // append-only audit trail for verification and payout recording
    const ev = (await pool.query('SELECT event FROM scholarship_events WHERE award_id = $1 ORDER BY id', [award.id])).rows.map((r) => r.event);
    assert.equal(ev.filter((e) => e === 'milestone_verified').length, 5); assert.equal(ev.filter((e) => e === 'payout_recorded').length, 5);
    await assert.rejects(pool.query("UPDATE scholarship_events SET event = 'x' WHERE award_id = $1", [award.id]), /append_only/);
    await assert.rejects(pool.query('DELETE FROM scholarship_events WHERE award_id = $1', [award.id]), /append_only/);
    await assert.rejects(pool.query("UPDATE scholarship_disbursements SET reference_note = 'changed'"), /append_only/);
    await assert.rejects(pool.query('DELETE FROM scholarship_milestone_verifications'), /append_only/);
    await assert.rejects(pool.query('UPDATE scholarship_milestones SET amount_cents = 1'), /append_only/, 'the schedule is locked at issuance');
    // pages: strict CSP, no inline style/script, the totals and the receipt
    for (const who of ['sponsor', 'student', 'cfiAssigned']) {
      const pgx = await page(s, who, award);
      assert.equal(pgx.status, 200); assert.equal(pgx.headers.get('content-security-policy'), STRICT_CSP);
      for (const k of Object.keys(SCHOLARSHIP_HEADERS)) assert.equal(pgx.headers.get(k), SCHOLARSHIP_HEADERS[k], k);
      assert.ok(!/<style\b/i.test(pgx.text) && !/\sstyle=/i.test(pgx.text) && !/\son[a-z]+=/i.test(pgx.text), who);
      assert.ok([...pgx.text.matchAll(/<script\b([^>]*)>/g)].every((m) => /\bsrc="\/js\//.test(m[1])), who);
      assert.ok(!/FAA[- ](compliant|approved|certified)|complies with/i.test(pgx.text));
      assert.match(pgx.text, /id="scTotPaid"><span class="sc-amtlbl">Paid<\/span><b>\$1,000<\/b>/);
    }
    const spHtml = (await page(s, 'sponsor', award)).text;
    assert.match(spHtml, /Paid \$250<\/b> by Wire transfer on 2026-12-10 · reference: Sample ref 3/);
  } finally { await s.close(); }
}));

pgTest('cumulative lessons: at least target DISTINCT qualifying entries of the recipient (dual > 0, inside the period); everything else is 422', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '300', schedule: [{ kind: 'cumulative_lessons', targetCount: 2, amountCents: 30000 }] });
    const mid = award.schedule[0].id;
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04');
    const early = await logLesson(s, '2026-10-30'), late = await logLesson(s, '2027-05-02');
    const soloOnly = await logLesson(s, '2026-11-06', { dual: 0, solo: 1.0 });
    const other = await logLesson(s, '2026-11-05', {}, 'studentTwo');
    const conf = (body) => s.api('cfiAssigned', 'POST', msUrl(award, mid, 'confirm'), body);
    assert.equal((await conf({ entryIds: [a.id] })).body.code, 'not_enough_lessons');
    assert.equal((await conf({ entryIds: [a.id, a.id] })).body.code, 'duplicate_entries');
    assert.equal((await conf({ entryIds: [a.id, early.id] })).body.code, 'not_qualifying');
    assert.equal((await conf({ entryIds: [a.id, late.id] })).body.code, 'not_qualifying');
    assert.equal((await conf({ entryIds: [a.id, soloOnly.id] })).body.code, 'not_qualifying');
    assert.equal((await conf({ entryIds: [a.id, other.id] })).body.code, 'not_recipient_entry', "another student's entry never counts");
    assert.equal((await conf({ entryIds: 'nope' })).body.code, 'bad_entries');
    assert.equal((await conf({ entryIds: [a.id, 'X'] })).body.code, 'bad_entries');
    assert.equal(Number((await pool.query('SELECT count(*) FROM scholarship_milestone_verifications')).rows[0].count), 0);
    const ok = await conf({ entryIds: [b.id, a.id] });
    assert.equal(ok.status, 201); assert.deepEqual(ok.body.verification.entryIds, [a.id, b.id], 'stored in date order');
    // DB backstop: a verification naming fewer than target distinct entries is refused by the trigger
    const ms2 = await createScheduleAward(s, { amount: '1', schedule: [{ kind: 'cumulative_lessons', targetCount: 3, amountCents: 100 }] });
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, entry_ids, evidence, evidence_salt, evidence_sha256) " +
      "VALUES ('mv_00000000000000f1', $1, $2, 'cumulative_lessons', 100, $3, $4, $5, ARRAY[$6, $6, $7], '{}', repeat('a', 32), repeat('b', 64))",
      [ms2.id, ms2.schedule[0].id, SAMPLE_PAYEE.id, s.accts.student.id, s.accts.cfiAssigned.id, a.id, b.id]), /scholarship_mv_entries/);
  } finally { await s.close(); }
}));

pgTest('authz: only the assigned CFI verifies (403 others), only the owning sponsor records payouts (403 student/CFI/other sponsor), 401 signed out, 404 non-parties', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s);
    const mid = award.schedule[0].id;
    for (const who of ['cfiOther', 'student', 'sponsor', 'studentTwo']) {
      const r = await s.api(who, 'POST', msUrl(award, mid, 'confirm'), {});
      assert.equal(r.status, 403, who); assert.equal(r.body.code, 'not_assigned_cfi');
    }
    assert.equal((await s.api(null, 'POST', msUrl(award, mid, 'confirm'), {})).status, 401);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, 'ms_0000000000000000', 'confirm'), {})).status, 404);
    assert.equal((await s.api('cfiAssigned', 'POST', '/api/v2/scholarship/awards/aw_0000000000000000/milestones/' + mid + '/confirm', {})).status, 404);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, mid, 'confirm'), {})).status, 201);
    for (const who of ['student', 'cfiAssigned', 'cfiOther', 'studentTwo']) {
      const r = await s.api(who, 'POST', msUrl(award, mid, 'payout'), PAY);
      assert.equal(r.status, 403, who); assert.equal(r.body.code, 'not_sponsor');
    }
    assert.equal((await s.api(null, 'POST', msUrl(award, mid, 'payout'), PAY)).status, 401);
    // non-parties can't see the award at all
    assert.equal((await view(s, 'cfiOther', award)).status, 404); assert.equal((await view(s, 'studentTwo', award)).status, 404);
    assert.equal((await page(s, 'cfiOther', award)).status, 404);
    // cross-origin writes are refused by the same-origin guard
    const xo = await fetch(s.base + msUrl(award, award.schedule[1].id, 'confirm'), { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
    assert.equal(xo.status, 403);
    // payout input validation (sponsor)
    const bad = async (body, code) => assert.equal((await s.api('sponsor', 'POST', msUrl(award, mid, 'payout'), { ...PAY, ...body })).body.code, code);
    await bad({ method: 'crypto' }, 'bad_method');
    await bad({ reference: '  ' }, 'bad_reference');
    await bad({ reference: 'x'.repeat(201) }, 'bad_reference');
    await bad({ paymentDate: '2099-01-01' }, 'bad_payment_date');
    await bad({ paymentDate: '2026-10-01' }, 'bad_payment_date');
    await bad({ paymentDate: '12/10/2026' }, 'bad_payment_date');
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, mid, 'payout'), PAY)).status, 201);
  } finally { await s.close(); }
}));

pgTest('payout before verification is refused (API 409 + database FK/trigger); duplicate and concurrent payouts leave exactly one row', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s);
    const [m0, m1] = award.schedule.map((m) => m.id);
    const r = await s.api('sponsor', 'POST', msUrl(award, m0, 'payout'), PAY);
    assert.equal(r.status, 409); assert.equal(r.body.code, 'not_payable');
    // database: a disbursement needs a verification row of the same award (FK) ...
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, verification_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000a1', $1, 'mv_00000000000000a1', 10000, $2, 'ach', 'x', '2026-12-01', $3)", [award.id, SAMPLE_PAYEE.id, s.accts.sponsor.id]), /scholarship_ds_not_payable|scholarship_ds_verification_fk|foreign key/);
    // ... and exactly one target
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000a2', $1, 10000, $2, 'ach', 'x', '2026-12-01', $3)", [award.id, SAMPLE_PAYEE.id, s.accts.sponsor.id]), /scholarship_ds_target_ck|scholarship_ds_not_payable/);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    const vid = (await pool.query('SELECT id FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m0])).rows[0].id;
    // database: wrong amount, wrong recorder (the CFI) and manual source without method are refused
    const ins = (amount, by, method = 'ach') => pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, verification_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000b1', $1, $2, $3, $4, $5, 'x', '2026-12-01', $6)", [award.id, vid, amount, SAMPLE_PAYEE.id, method, by]);
    await assert.rejects(ins(9999, s.accts.sponsor.id), /scholarship_ds_mismatch/);
    await assert.rejects(ins(10000, s.accts.cfiAssigned.id), /scholarship_ds_sponsor/);
    await assert.rejects(ins(10000, s.accts.sponsor.id, null), /scholarship_ds_manual_ck/);
    // concurrent payouts: exactly one 201, the rest 409
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => s.api('sponsor', 'POST', msUrl(award, m0, 'payout'), { ...PAY, reference: 'race ' + i })));
    assert.deepEqual(results.map((x) => x.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
    assert.ok(results.filter((x) => x.status === 409).every((x) => x.body.code === 'already_paid'));
    assert.equal(Number((await pool.query('SELECT count(*) FROM scholarship_disbursements WHERE verification_id = $1', [vid])).rows[0].count), 1);
    // UNIQUE (verification_id) is the backstop even without the application check
    await assert.rejects(ins(10000, s.accts.sponsor.id), /scholarship_ds_verification_uq|duplicate key/);
    // milestone 2 is still not payable
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).body.code, 'not_payable');
  } finally { await s.close(); }
}));

pgTest('duplicate and concurrent confirmations of one milestone leave exactly one verification (FOR UPDATE + UNIQUE milestone_id)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s);
    const m0 = award.schedule[0].id;
    const results = await Promise.all(Array.from({ length: 8 }, () => s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})));
    assert.deepEqual(results.map((x) => x.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).body.code, 'already_confirmed');
    assert.equal(Number((await pool.query('SELECT count(*) FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m0])).rows[0].count), 1);
    const row = (await pool.query('SELECT * FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m0])).rows[0];
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, evidence, evidence_salt, evidence_sha256) " +
      "VALUES ('mv_00000000000000c1', $1, $2, 'onboarding', 10000, $3, $4, $5, '{}', repeat('a', 32), repeat('b', 64))",
      [award.id, m0, SAMPLE_PAYEE.id, row.earned_by_account_id, row.confirmed_by_account_id]), /scholarship_mv_milestone_uq|duplicate key/);
    // the trigger refuses a verification by anyone but the assigned CFI, or for the wrong amount
    const m1 = award.schedule[4].id;
    const ins = (amount, by) => pool.query(
      "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, review_notes, evidence, evidence_salt, evidence_sha256) " +
      "VALUES ('mv_00000000000000c2', $1, $2, 'progress_review', $3, $4, $5, $6, 'ok', '{}', repeat('a', 32), repeat('b', 64))",
      [award.id, m1, amount, SAMPLE_PAYEE.id, s.accts.student.id, by]);
    await assert.rejects(ins(20000, s.accts.cfiOther.id), /scholarship_mv_parties/);
    await assert.rejects(ins(19999, s.accts.cfiAssigned.id), /scholarship_mv_mismatch/);
  } finally { await s.close(); }
}));

pgTest('strict sponsor privacy at every stage: no entry ids, airports, aircraft, remarks, unconfirmed flights or review notes in the sponsor API or HTML', () => withSchema(async (pool) => {
  await migrateScholarship(pool); await migrateScholarshipMilestones(pool);
  const s = await boot(pool);
  try {
    // the scripted walkthrough, checked after every step
    const { WALKTHROUGH_STEPS } = await import('../pilotlog-cli/src/lib/scholarship/walkthrough.mjs');
    for (const step of WALKTHROUGH_STEPS) {
      await pool.query('SELECT 1');
      const schema = (await pool.query('SELECT current_schema() AS s')).rows[0].s;
      assert.ok(schema);
      // fresh award per step (the sample accounts are reused)
      const w = await runFiveMilestoneWalkthrough(pool, { through: step });
      const award = { id: w.award.id };
      const api = await s.call('sponsor', 'GET', '/api/v2/scholarship/awards/' + award.id); const apiText = await api.text();
      const html = (await page(s, 'sponsor', award)).text;
      const confirmedIds = new Set((await pool.query('SELECT unnest(entry_ids) AS id FROM scholarship_milestone_verifications WHERE award_id = $1', [award.id])).rows.map((r) => r.id));
      const confirmedDates = new Set(w.lessons.filter((e) => confirmedIds.has(e.id)).map((e) => e.date));
      for (const t of [...w.lessons.map((e) => e.id), w.privateFlight.id, 'SMPL1', 'SMPL2', 'SMPL3', 'SAMPLE-A1', WALKTHROUGH_PRIVATE_REMARK, 'Lesson 1 (fictional)', WALKTHROUGH_REVIEW_NOTES.slice(0, 40), w.privateFlight.date]) {
        assert.ok(!apiText.includes(t), step + ': sponsor API leaks ' + t);
        assert.ok(!html.includes(t), step + ': sponsor page leaks ' + t);
      }
      for (const e of w.lessons) {
        if (confirmedDates.has(e.date)) continue;
        assert.ok(!apiText.includes(e.date) && !html.includes(e.date), step + ': unconfirmed lesson date ' + e.date + ' leaked');
      }
      const j = JSON.parse(apiText);
      assert.equal(j.lessons, undefined); assert.equal(j.corrections, undefined); assert.equal(j.lessonCorrections, undefined);
      assert.ok(j.schedule.every((m) => m.progress === null), step + ': no live lesson counts for the sponsor');
      // the student and the CFI do see the logbook-derived detail
      if (WALKTHROUGH_STEPS.indexOf(step) >= WALKTHROUGH_STEPS.indexOf('lessons_logged_3')) {
        const cv = await view(s, 'cfiAssigned', award);
        assert.ok(cv.body.lessons.length >= 3);
      }
      if (step === 'review_submitted') {
        assert.ok((await page(s, 'student', award)).text.includes(WALKTHROUGH_REVIEW_NOTES.slice(0, 40)), 'the student sees the feedback');
      }
    }
  } finally { await s.close(); }
}));

pgTest('append-only lesson corrections: editing or deleting a confirmed lesson entry is recorded (old/new), shown to student + CFI only, and progress re-derives', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'cumulative_lessons', targetCount: 2, amountCents: 20000 }, { kind: 'cumulative_lessons', targetCount: 3, amountCents: 30000 }] });
    const [m0, m1] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04'), c = await logLesson(s, '2026-11-05');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), { entryIds: [a.id, b.id] })).status, 201);
    let v = await view(s, 'student', award);
    assert.equal(v.body.schedule[1].state, 'ready');
    // the student corrects lesson b: dual 1.3 -> 0 (it was really a ground session)
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + b.id, { dual: 0 })).status, 200);
    v = await view(s, 'cfiAssigned', award);
    assert.equal(v.body.schedule[1].state, 'awaiting', 'progress re-derives from the current logbook');
    assert.deepEqual(v.body.schedule[1].progress, { count: 2, logged: 2, target: 3 });
    assert.equal(v.body.schedule[0].state, 'payable', 'a confirmed milestone keeps the evidence captured at confirmation');
    assert.equal(v.body.schedule[0].verification.changedAfterConfirmation, true);
    const lc = v.body.lessonCorrections;
    assert.equal(lc.length, 1); assert.equal(lc[0].entryId, b.id); assert.equal(lc[0].kind, 'edit');
    assert.equal(lc[0].oldDualTenths, 13); assert.equal(lc[0].newDualTenths, 0); assert.equal(lc[0].changedBy, s.accts.student.id);
    // delete is recorded too; move-date edit too
    assert.equal((await s.api('student', 'DELETE', '/api/cockpit/entries/' + c.id)).status, 200);
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + a.id, { date: '2026-11-02' })).status, 200);
    const rows = (await pool.query('SELECT entry_id, kind, old_date, new_date, old_dual_tenths, new_dual_tenths FROM scholarship_lesson_corrections ORDER BY id')).rows;
    assert.deepEqual(rows.map((r) => [r.entry_id, r.kind]), [[b.id, 'edit'], [c.id, 'delete'], [a.id, 'edit']]);
    assert.equal(rows[2].old_date, '2026-11-03'); assert.equal(rows[2].new_date, '2026-11-02');
    await assert.rejects(pool.query('UPDATE scholarship_lesson_corrections SET new_dual_tenths = 13'), /append_only/);
    await assert.rejects(pool.query('DELETE FROM scholarship_lesson_corrections'), /append_only/);
    await assert.rejects(pool.query('TRUNCATE scholarship_lesson_corrections'), /append_only/);
    const cfiHtml = (await page(s, 'cfiAssigned', award)).text;
    assert.match(cfiHtml, /data-lesson-correction=/); assert.match(cfiHtml, /data-changed-after/);
    // the sponsor sees none of it
    const sp = await view(s, 'sponsor', award);
    assert.equal(sp.body.lessonCorrections, undefined);
    assert.ok(!('changedAfterConfirmation' in sp.body.schedule[0].verification));
    assert.ok(!(await page(s, 'sponsor', award)).text.includes('data-lesson-correction'));
  } finally { await s.close(); }
}));

pgTest('first_solo / any_solo inside a schedule: conflict and attestation rules still apply, alongside onboarding', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    // a student who soloed before the award: first-ever milestone shows the conflict, any-solo works
    await logLesson(s, '2026-10-15', { dual: 0, solo: 1.0 });
    const fe = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'first_solo', amountCents: 40000 }] }, null);
    const red = await s.api('student', 'POST', '/api/v2/scholarship/redeem', { code: fe.inviteCode });
    assert.equal(red.body.soloRule, 'first_ever_solo'); assert.equal(red.body.conflict.length, 1, 'told at redemption which entry needs review');
    const solo = await logLesson(s, '2026-11-20', { dual: 0, solo: 1.1 });
    let v = await view(s, 'sponsor', fe);
    assert.deepEqual(states(v), ['ready', 'conflict']);
    assert.equal(v.body.schedule[1].stateLabel, "Doesn't meet this award's rule");
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(fe, fe.schedule[0].id, 'confirm'), {})).status, 201);
    const r = await s.api('cfiAssigned', 'POST', msUrl(fe, fe.schedule[1].id, 'confirm'), { entryId: solo.id, attestFirstEver: true });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'prior_solo_on_record');
    const any = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'first_solo', soloRule: 'any_solo', amountCents: 40000 }] });
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(any, any.schedule[0].id, 'confirm'), {})).status, 201);
    v = await view(s, 'cfiAssigned', any);
    assert.equal(v.body.schedule[1].state, 'ready'); assert.deepEqual(v.body.soloCandidates.map((e) => e.id), [solo.id]);
    const ok = await s.api('cfiAssigned', 'POST', msUrl(any, any.schedule[1].id, 'confirm'), { entryId: solo.id });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    v = await view(s, 'sponsor', any);
    assert.deepEqual(v.body.schedule[1].verification.solo, { date: '2026-11-20', soloTenths: 11, soloRule: 'any_solo', attestedBy: null, attestedAt: null });
    // first-ever (clean record) needs the explicit attestation
    const two = await createScheduleAward(s, { amount: '100', schedule: [{ kind: 'first_solo', amountCents: 10000 }] }, null);
    assert.equal((await s.api('studentTwo', 'POST', '/api/v2/scholarship/redeem', { code: two.inviteCode })).status, 200);
    const s2 = await logLesson(s, '2026-11-22', { dual: 0, solo: 0.8 }, 'studentTwo');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(two, two.schedule[0].id, 'confirm'), { entryId: s2.id })).body.code, 'attestation_required');
    const att = await s.api('cfiAssigned', 'POST', msUrl(two, two.schedule[0].id, 'confirm'), { entryId: s2.id, attestFirstEver: true });
    assert.equal(att.status, 201, JSON.stringify(att.body));
  } finally { await s.close(); }
}));

pgTest('replacement: a replaced schedule award can never have a milestone confirmed or paid (incl. a confirm racing the replace); verified awards cannot be replaced', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s);
    const rep = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards/' + award.id + '/replace', { title: 'Milestone scholarship (replacement)' });
    assert.equal(rep.status, 201, JSON.stringify(rep.body)); assert.equal(rep.body.carriedOver, 'recipient');
    const newMs = (await pool.query('SELECT kind, amount_cents, target_count FROM scholarship_milestones WHERE award_id = $1 ORDER BY position', [rep.body.id])).rows;
    assert.deepEqual(newMs.map((m) => [m.kind, Number(m.amount_cents), m.target_count]), [['onboarding', 10000, null], ['cumulative_lessons', 20000, 2], ['cumulative_lessons', 25000, 5], ['cumulative_lessons', 25000, 8], ['progress_review', 20000, null]], 'the schedule copies over');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, award.schedule[0].id, 'confirm'), {})).body.code, 'award_replaced');
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, award.schedule[0].id, 'payout'), PAY)).body.code, 'award_replaced');
    let v = await view(s, 'sponsor', award);
    assert.ok(v.body.schedule.every((m) => m.state === 'replaced'));
    // DB: a verification on the replaced award is refused by the trigger
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, evidence, evidence_salt, evidence_sha256) " +
      "VALUES ('mv_00000000000000d1', $1, $2, 'onboarding', 10000, $3, $4, $5, '{}', repeat('a', 32), repeat('b', 64))",
      [award.id, award.schedule[0].id, SAMPLE_PAYEE.id, s.accts.student.id, s.accts.cfiAssigned.id]), /scholarship_award_not_active/);
    // the replacement works
    const newMid = (await pool.query('SELECT id FROM scholarship_milestones WHERE award_id = $1 AND position = 1', [rep.body.id])).rows[0].id;
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl({ id: rep.body.id }, newMid, 'confirm'), {})).status, 201);
    // a verified award can't be replaced (API and DB)
    const again = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards/' + rep.body.id + '/replace', {});
    assert.equal(again.status, 409); assert.equal(again.body.code, 'already_payable');
    await assert.rejects(pool.query("UPDATE scholarship_awards SET status = 'replaced', replaced_by_award_id = $2, replaced_at = now() WHERE id = $1", [rep.body.id, award.id]), /scholarship_award_payable|replace/);
    // races: confirm vs replace on fresh awards; the original never ends up both replaced and verified
    for (let i = 0; i < 6; i++) {
      const a = await createScheduleAward(s);
      const [c, r] = await Promise.all([
        s.api('cfiAssigned', 'POST', msUrl(a, a.schedule[0].id, 'confirm'), {}),
        s.api('sponsor', 'POST', '/api/v2/scholarship/awards/' + a.id + '/replace', {}),
      ]);
      const st = (await pool.query('SELECT status FROM scholarship_awards WHERE id = $1', [a.id])).rows[0].status;
      const n = Number((await pool.query('SELECT count(*) FROM scholarship_milestone_verifications WHERE award_id = $1', [a.id])).rows[0].count);
      assert.ok((c.status === 201 && r.status === 409 && st === 'active' && n === 1) || (r.status === 201 && c.status === 409 && st === 'replaced' && n === 0), JSON.stringify({ c: c.status, r: r.status, st, n }));
    }
  } finally { await s.close(); }
}));

pgTest('schedule validation at issue (API 400) and in the database (deferred sum check; never both a rule and a schedule)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const bad = async (over, code) => { const r = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts, over)); assert.equal(r.status, 400, code); assert.equal(r.body.code, code); };
    await bad({ amount: '999.99' }, 'schedule_sum');
    await bad({ schedule: [{ kind: 'onboarding', amountCents: 99999.5 }, { kind: 'progress_review', amountCents: 0.5 }] }, 'bad_amount');
    await bad({ schedule: [] }, 'bad_schedule');
    await bad({ schedule: [{ kind: 'cumulative_lessons', targetCount: 5, amountCents: 50000 }, { kind: 'cumulative_lessons', targetCount: 3, amountCents: 50000 }] }, 'bad_target');
    assert.equal((await s.api('student', 'POST', '/api/v2/scholarship/awards', TERMS(s.accts))).status, 403, 'only a sponsor issues awards');
    const award = await createScheduleAward(s, {}, null);
    // database: milestones that don't sum to the award are refused at COMMIT
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query("INSERT INTO scholarship_awards (id, sponsor_account_id, cfi_account_id, payee_id, title, amount_cents, starts_on, ends_on) VALUES ('aw_00000000000000e1', $1, $2, $3, 'x', 1000, '2026-11-01', '2027-01-01')",
        [s.accts.sponsor.id, s.accts.cfiAssigned.id, SAMPLE_PAYEE.id]);
      await c.query("INSERT INTO scholarship_milestones (id, award_id, position, kind, amount_cents) VALUES ('ms_00000000000000e1', 'aw_00000000000000e1', 1, 'onboarding', 999)");
      await assert.rejects(c.query('COMMIT'), /scholarship_schedule_sum/);
    } finally { c.release(); }
    // a schedule award can't also get a PR #59 rule
    await assert.rejects(pool.query("INSERT INTO scholarship_rules (id, award_id, milestone_key, percent_bp) VALUES ('ru_00000000000000e1', $1, 'first_solo', 2000)", [award.id]), /scholarship_schedule_mixed/);
    // the builder is on the new-award form (5-milestone preset, external JS only)
    const html = await (await s.call('sponsor', 'GET', '/scholarship/new?schedule=1')).text();
    assert.match(html, /id="scPresetFive"/); assert.equal((html.match(/data-ms-row/g) || []).length, 6, '5 preset rows + 1 template row');
    assert.match(html, /value="schedule" checked/); assert.ok(!/\sstyle=|<style\b|\son[a-z]+=/i.test(html));
    const single = await (await s.call('sponsor', 'GET', '/scholarship/new')).text();
    assert.match(single, /value="single" checked/); assert.match(single, /id="scScheduleFields" hidden/);
  } finally { await s.close(); }
}));

pgTest('PR #59 single-rule awards: the installment can be recorded as Paid by the sponsor only, once', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const r = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards', { title: 'First-solo scholarship (sample)', cfiAccountId: s.accts.cfiAssigned.id, payeeId: SAMPLE_PAYEE.id,
      startsOn: AWARD.startsOn, endsOn: AWARD.endsOn, amount: '5000', percent: '20', milestone: 'first_solo', soloRule: 'any_solo' });
    assert.equal(r.status, 201);
    assert.equal((await s.api('student', 'POST', '/api/v2/scholarship/redeem', { code: r.body.inviteCode })).status, 200);
    const solo = await logLesson(s, '2026-12-03', { dual: 0, solo: 1.2 });
    const url = '/api/v2/scholarship/awards/' + r.body.id;
    const inst = (await s.api('cfiAssigned', 'POST', url + '/confirm', { entryId: solo.id })).body.installment;
    assert.equal(inst.status, 'payable');
    assert.equal((await s.api('student', 'POST', url + '/installments/' + inst.id + '/payout', PAY)).status, 403);
    assert.equal((await s.api('cfiAssigned', 'POST', url + '/installments/' + inst.id + '/payout', PAY)).status, 403);
    assert.equal((await s.api('sponsor', 'POST', url + '/installments/in_0000000000000000/payout', PAY)).status, 404);
    const p = await s.api('sponsor', 'POST', url + '/installments/' + inst.id + '/payout', PAY);
    assert.equal(p.status, 201, JSON.stringify(p.body)); assert.equal(p.body.disbursement.amountCents, 100000); assert.equal(p.body.disbursement.installmentId, inst.id);
    assert.equal((await s.api('sponsor', 'POST', url + '/installments/' + inst.id + '/payout', PAY)).body.code, 'already_paid');
    const v = await s.api('sponsor', 'GET', url);
    assert.equal(v.body.installment.state, 'paid'); assert.equal(v.body.installment.label, 'Paid'); assert.equal(v.body.installment.payout.method, 'check');
    const sv = await s.api('student', 'GET', url);
    assert.equal(sv.body.installment.state, 'paid'); assert.ok(!('referenceNote' in sv.body.installment.payout));
    const html = await (await s.call('sponsor', 'GET', '/scholarship/awards/' + r.body.id)).text();
    assert.match(html, /\$1,000 paid/); assert.match(html, /Paid \$1,000<\/b> by Check on 2026-12-10/); assert.match(html, /data-step="payable" class="done"/);
  } finally { await s.close(); }
}));

pgTest('the scripted walkthrough reaches $1,000 paid; mid-way it shows Awaiting, Ready, Payable and Paid at once', () => withSchema(async (pool) => {
  await migrateScholarship(pool); await migrateScholarshipMilestones(pool);
  const full = await runFiveMilestoneWalkthrough(pool);
  let v = await full.store.viewFor(full.accts.sponsor.id, full.award.id);
  assert.deepEqual(v.totals, { awardedCents: 100000, payableCents: 0, paidCents: 100000, remainingCents: 0 });
  const mid = await runFiveMilestoneWalkthrough(pool, { through: 'lessons_5_confirmed' });
  v = await mid.store.viewFor(mid.accts.sponsor.id, mid.award.id);
  assert.deepEqual(v.states.map((x) => x.state), ['paid', 'payable', 'payable', 'ready', 'awaiting']);
  assert.deepEqual(v.totals, { awardedCents: 100000, payableCents: 45000, paidCents: 10000, remainingCents: 45000 });
}));

pgTest('migration scholarship_002: up is idempotent, rollback drops only what it created (scholarship_001 data intact), re-apply works', () => withSchema(async (pool) => {
  await migrateScholarship(pool);
  const accts = await seedScholarshipSample(pool);
  const reg = (t) => pool.query('SELECT to_regclass($1) AS t', [t]).then((r) => r.rows[0].t);
  const trig = async () => (await pool.query("SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE 'scholarship%' ORDER BY 1")).rows.map((r) => r.tgname);
  const before001 = await trig();
  assert.deepEqual(await migrateScholarshipMilestones(pool), { applied: true });
  assert.deepEqual(await migrateScholarshipMilestones(pool), { applied: false });
  for (const t of SCHOLARSHIP_MILESTONE_TABLES) assert.notEqual(await reg(t), null, t);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [SCHOLARSHIP_MILESTONES_MIGRATION])).rows[0].n, 1);
  // a PR #59 award written before the rollback survives it
  await pool.query("INSERT INTO scholarship_awards (id, sponsor_account_id, cfi_account_id, payee_id, title, amount_cents, starts_on, ends_on) VALUES ('aw_00000000000000f1', $1, $2, $3, 'kept', 500000, '2026-11-01', '2027-01-01')",
    [accts.sponsor.id, accts.cfiAssigned.id, SAMPLE_PAYEE.id]);
  assert.deepEqual(await rollbackScholarshipMilestones(pool), { rolledBack: true });
  assert.deepEqual(await rollbackScholarshipMilestones(pool), { rolledBack: false });
  for (const t of SCHOLARSHIP_MILESTONE_TABLES) assert.equal(await reg(t), null, t);
  for (const t of SCHOLARSHIP_TABLES) assert.notEqual(await reg(t), null, t + ' (scholarship_001) is untouched');
  assert.deepEqual(await trig(), before001, 'only the scholarship_002 triggers are gone');
  assert.equal((await pool.query("SELECT title FROM scholarship_awards WHERE id = 'aw_00000000000000f1'")).rows[0].title, 'kept');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [SCHOLARSHIP_MILESTONES_MIGRATION])).rows[0].n, 0);
  const fns = (await pool.query("SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = current_schema() AND proname IN ('scholarship_ms_refuse_change','scholarship_mv_guard','scholarship_ds_guard','scholarship_dual_tenths')")).rows;
  assert.deepEqual(fns, []);
  // events are writable again without the append-only trigger (scholarship_001 behaviour restored)
  await pool.query("INSERT INTO scholarship_events (event) VALUES ('x')"); await pool.query("DELETE FROM scholarship_events WHERE event = 'x'");
  // re-apply, then the scholarship_001 rollback takes scholarship_002 down first
  assert.deepEqual(await migrateScholarshipMilestones(pool), { applied: true });
  await rollbackScholarship(pool);
  for (const t of [...SCHOLARSHIP_MILESTONE_TABLES, ...SCHOLARSHIP_TABLES]) assert.equal(await reg(t), null, t);
  await assert.rejects(migrateScholarshipMilestones(pool), /scholarship_001_awards must be applied first/);
}));
