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
import { zonedDate, RECHECK_REASONS } from '../public/js/scholarship/terms.js';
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
const TODAY = zonedDate(new Date()); // payout dates: calendar dates in America/Denver; confirmations in these tests happen "now"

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
  st = scheduleStates({ milestones: ms, verifications: v, disbursements: { m0: { id: 'd0', verificationId: 'v0' } }, award: { ...AWARD, recipientId: 'r' }, entries });
  assert.deepEqual(st.map((s) => s.state), ['paid', 'payable', 'awaiting', 'awaiting', 'awaiting']);
  assert.deepEqual(scheduleTotals(100000, ms, st), { awardedCents: 100000, readyToPayCents: 20000, onHoldCents: 0, paidCents: 10000, notYetEarnedCents: 70000 });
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
const PAY = { method: 'check', reference: 'Check no. 2001 (sample)', paymentDate: TODAY };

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
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 0, onHoldCents: 0, paidCents: 0, notYetEarnedCents: 100000 });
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
    assert.equal((await view(s, 'cfiAssigned', award)).body.schedule[0].verification.confirmedBy, s.accts.cfiAssigned.id, 'confirmer is the session account, not the body');
    assert.equal(v.body.schedule[0].verification, undefined, 'the sponsor gets dates, not the verification record');
    assert.equal(v.body.schedule[0].dates.verificationDate, TODAY);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 10000, onHoldCents: 0, paidCents: 0, notYetEarnedCents: 90000 });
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
    const p = await s.api('sponsor', 'POST', msUrl(award, mid[0], 'payout'), { method: 'ach', reference: 'ACH trace SAMPLE-0001', paymentDate: TODAY });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.equal(p.body.disbursement.status, 'paid'); assert.equal(p.body.disbursement.fundingSource, 'usd_manual'); assert.equal(p.body.disbursement.amountCents, 10000);
    assert.equal(p.body.disbursement.method, 'ach'); assert.equal(p.body.disbursement.paymentDate, TODAY); assert.equal(p.body.disbursement.recordedBy, s.accts.sponsor.id);
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['paid', 'payable', 'awaiting', 'awaiting', 'awaiting']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 20000, onHoldCents: 0, paidCents: 10000, notYetEarnedCents: 70000 });
    assert.equal(v.body.schedule[0].payout.referenceNote, 'ACH trace SAMPLE-0001');
    // the student sees Paid + date, not the sponsor's bookkeeping
    const sv = await view(s, 'student', award);
    assert.equal(sv.body.schedule[0].payout.status, 'paid'); assert.equal(sv.body.schedule[0].payout.paymentDate, TODAY); assert.ok(!('referenceNote' in sv.body.schedule[0].payout));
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
    assert.equal(v.body.schedule[4].verification, undefined, 'the sponsor does not see the review record or the feedback text');
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 90000, onHoldCents: 0, paidCents: 10000, notYetEarnedCents: 0 });
    // remaining payouts (check / ach / wire)
    for (const [i, method] of [[1, 'check'], [2, 'ach'], [3, 'wire'], [4, 'other']]) {
      const r = await s.api('sponsor', 'POST', msUrl(award, mid[i], 'payout'), { ...PAY, method, reference: 'Sample ref ' + i });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['paid', 'paid', 'paid', 'paid', 'paid']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 0, onHoldCents: 0, paidCents: 100000, notYetEarnedCents: 0 });
    // confirmed lesson evidence for the sponsor: count + date + dual time only
    assert.equal(v.body.schedule[2].verification, undefined);
    assert.equal(v.body.schedule[2].dates.achievementDate, l[4].date, 'the sponsor sees the 5th qualifying lesson date as the achievement date');
    assert.deepEqual((await view(s, 'student', award)).body.schedule[2].verification.lessons, { count: 5, targetCount: 5, flights: l.slice(0, 5).map((e) => ({ date: e.date, dualTenths: 13 })) });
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
    assert.ok(spHtml.includes('Paid $250</b> by Wire transfer · reference: Sample ref 3') && spHtml.includes('data-date="payment">' + TODAY + '<'));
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
      "VALUES ('ds_00000000000000a1', $1, 'mv_00000000000000a1', 10000, $2, 'ach', 'x', CURRENT_DATE, $3)", [award.id, SAMPLE_PAYEE.id, s.accts.sponsor.id]), /scholarship_ds_not_payable|scholarship_ds_verification_fk|foreign key/);
    // ... and exactly one target
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000a2', $1, 10000, $2, 'ach', 'x', CURRENT_DATE, $3)", [award.id, SAMPLE_PAYEE.id, s.accts.sponsor.id]), /scholarship_ds_target_ck|scholarship_ds_not_payable/);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    const vid = (await pool.query('SELECT id FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m0])).rows[0].id;
    // database: wrong amount, wrong recorder (the CFI) and manual source without method are refused
    const ins = (amount, by, method = 'ach') => pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, verification_id, milestone_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000b1', $1, $2, $7, $3, $4, $5, 'x', CURRENT_DATE, $6)", [award.id, vid, amount, SAMPLE_PAYEE.id, method, by, m0]);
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

pgTest('strict sponsor privacy at every stage: the sponsor gets three dates per milestone (achievement, CFI verification, payment) and no lesson lists, lesson dates, counts, notes, corrections or entry details, in the API and the HTML', () => withSchema(async (pool) => {
  await migrateScholarship(pool); await migrateScholarshipMilestones(pool);
  const s = await boot(pool);
  try {
    // the scripted walkthrough, checked after every step, plus a non-qualifying lesson with a distinctive date
    const { WALKTHROUGH_STEPS } = await import('../pilotlog-cli/src/lib/scholarship/walkthrough.mjs');
    for (const step of WALKTHROUGH_STEPS) {
      const w = await runFiveMilestoneWalkthrough(pool, { through: step });
      const award = { id: w.award.id };
      const nq = await s.api('student', 'POST', '/api/cockpit/entries', { date: '2026-11-13', totalTime: 1.1, dual: 0, solo: 0, from: 'SMPL4', to: 'SMPL4', aircraftId: 'SAMPLE-A7', remarks: 'NONQUAL-REMARK-1131' });
      assert.equal(nq.status, 201, JSON.stringify(nq.body));
      const api = await s.call('sponsor', 'GET', '/api/v2/scholarship/awards/' + award.id); const apiText = await api.text();
      const html = (await page(s, 'sponsor', award)).text;
      const j = JSON.parse(apiText);
      assertSponsorPrivacy(step, apiText, html, j, { lessons: w.lessons, ids: [w.privateFlight.id, nq.body.id], texts: ['SMPL1', 'SMPL2', 'SMPL3', 'SMPL4', 'SAMPLE-A1', 'SAMPLE-A7',
        WALKTHROUGH_PRIVATE_REMARK, 'NONQUAL-REMARK-1131', 'Lesson 1 (fictional)', WALKTHROUGH_REVIEW_NOTES.slice(0, 40), w.privateFlight.date, '2026-11-13'] });
      // the three dates, per milestone
      const ver = (await pool.query('SELECT milestone_id, kind, evidence, confirmed_at, supersedes_id FROM scholarship_milestone_verifications WHERE award_id = $1 ORDER BY confirmed_at', [award.id])).rows;
      const paid = Object.fromEntries((await pool.query('SELECT milestone_id, payment_date FROM scholarship_disbursements WHERE award_id = $1', [award.id])).rows.map((r) => [r.milestone_id, r.payment_date.toISOString().slice(0, 10)]));
      for (const [i, m] of j.schedule.entries()) {
        const vs = ver.filter((x) => x.milestone_id === m.id);
        assert.deepEqual(Object.keys(m.dates).sort(), ['achievementDate', 'paymentDate', 'verificationDate'], step);
        if (!vs.length) { assert.deepEqual(m.dates, { achievementDate: null, verificationDate: null, paymentDate: null }, step); continue; }
        const latest = vs[vs.length - 1];
        let achieved = zonedDate(latest.confirmed_at);
        if (latest.kind === 'cumulative_lessons') achieved = latest.evidence.lessons.entries.map((e) => e.date).sort()[m.targetCount - 1];
        if (latest.kind === 'onboarding') achieved = zonedDate(latest.evidence.onboarding.redeemedAt);
        assert.equal(m.dates.achievementDate, achieved, step + ' milestone ' + (i + 1) + ' achievement date');
        assert.equal(m.dates.verificationDate, zonedDate(vs[0].confirmed_at), step);
        assert.equal(m.dates.paymentDate, paid[m.id] || null, step);
        if (m.dates.achievementDate) assert.ok(html.includes('data-date="achievement">' + m.dates.achievementDate + '<'), step + ': achievement date on the page');
        assert.ok(html.includes('data-date="verification">' + m.dates.verificationDate + '<'), step + ': verification date on the page');
      }
      if (step === 'all_paid') {
        // sample: lessons on 11-03, 11-07 (2nd), 11-12, 11-17, 11-21 (5th), 11-26, 12-01, 12-05 (8th)
        assert.deepEqual(j.schedule.slice(1, 4).map((m) => m.dates.achievementDate), ['2026-11-07', '2026-11-21', '2026-12-05']);
      }
      // the student and the CFI do see the logbook-derived detail (unchanged)
      if (WALKTHROUGH_STEPS.indexOf(step) >= WALKTHROUGH_STEPS.indexOf('lessons_logged_3')) {
        const cv = await view(s, 'cfiAssigned', award);
        assert.ok(cv.body.lessons.length >= 3);
        assert.ok(cv.body.schedule[1].verification === null || cv.body.schedule[1].verification.lessons, 'the CFI still sees the confirmed lesson list');
      }
      if (step === 'review_submitted') {
        assert.ok((await page(s, 'student', award)).text.includes(WALKTHROUGH_REVIEW_NOTES.slice(0, 40)), 'the student sees the feedback');
      }
    }
  } finally { await s.close(); }
}));

/** Sponsor JSON + HTML carry no lesson list, lesson date other than an achievement date, count, note, correction or entry detail. */
function assertSponsorPrivacy(step, apiText, html, j, { lessons, ids = [], texts = [], achievementDates = null }) {
  for (const t of [...lessons.map((e) => e.id), ...ids, ...texts]) {
    assert.ok(!apiText.includes(t), step + ': sponsor API leaks ' + t);
    assert.ok(!html.includes(t), step + ': sponsor page leaks ' + t);
  }
  const allowed = new Set(achievementDates || j.schedule.filter((m) => m.kind === 'cumulative_lessons' || m.kind === 'first_solo').map((m) => m.dates && m.dates.achievementDate).filter(Boolean));
  for (const e of lessons) {
    if (allowed.has(e.date)) continue;
    assert.ok(!apiText.includes(e.date), step + ': lesson date ' + e.date + ' in the sponsor API');
    assert.ok(!html.includes(e.date), step + ': lesson date ' + e.date + ' on the sponsor page');
  }
  for (const m of j.schedule) {
    assert.equal(m.verification, undefined, step + ': no verification record for the sponsor');
    assert.equal(m.progress, undefined, step + ': no live lesson counts for the sponsor');
    for (const k of ['lessons', 'solo', 'review', 'entryIds', 'evidenceSha256', 'confirmedAt', 'recheckReason', 'needsRecheck', 'verificationHistory']) assert.ok(!(k in m), step + ': ' + k + ' on a sponsor milestone');
  }
  for (const k of ['lessons', 'corrections', 'lessonCorrections', 'soloCandidates', 'conflict', 'clarify']) assert.equal(j[k], undefined, step + ': ' + k);
  assert.equal(j.award.createdAt, undefined); assert.equal(j.award.redeemedAt, undefined);
  for (const t of ['Evidence commitment', 'dual 1.', 'dual lessons confirmed', 'data-lesson-correction', 'Logbook correction history', 'CFI feedback', 'data-feedback']) {
    assert.ok(!html.includes(t), step + ': sponsor page shows ' + t);
  }
}

pgTest('sponsor privacy after a CFI re-check and on "Updated after payout": at most a changed achievement date; no lesson dates, counts, notes, corrections or details', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '1000', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 20000 },
      { kind: 'cumulative_lessons', targetCount: 3, amountCents: 30000 }, { kind: 'progress_review', amountCents: 40000 }] });
    const [m0, m1, m2, m3] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-07'), c = await logLesson(s, '2026-11-12'), d = await logLesson(s, '2026-11-19');
    const nq = await logLesson(s, '2026-11-23', { dual: 0, remarks: 'NONQUAL-REMARK-DISTINCT' });
    const cfi = (mid, what, body = {}) => s.api('cfiAssigned', 'POST', msUrl(award, mid, what), body);
    assert.equal((await cfi(m0, 'confirm')).status, 201);
    assert.equal((await cfi(m1, 'confirm', { entryIds: [a.id, b.id] })).status, 201);
    assert.equal((await cfi(m2, 'confirm', { entryIds: [a.id, b.id, c.id] })).status, 201);
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m2, 'payout'), PAY)).status, 201, 'milestone 3 is paid before the correction');
    const sponsorView = async (label, expected) => {
      const api = await s.call('sponsor', 'GET', '/api/v2/scholarship/awards/' + award.id); const apiText = await api.text();
      const html = (await page(s, 'sponsor', award)).text;
      const j = JSON.parse(apiText);
      assertSponsorPrivacy(label, apiText, html, j, { lessons: [a, b, c, d, nq], texts: ['SMPL1', 'SMPL2', 'SAMPLE-A9', 'NONQUAL-REMARK-DISTINCT', '2026-11-23', ...Object.values(RECHECK_REASONS)] });
      assert.deepEqual(j.schedule.map((m) => m.dates.achievementDate), expected, label + ': achievement dates');
      return j;
    };
    let j = await sponsorView('confirmed', [TODAY, '2026-11-07', '2026-11-12', null]);
    const onboarded = j.schedule[0].dates.achievementDate;
    assert.equal(j.schedule[2].dates.paymentDate, TODAY);
    // the student corrects lesson b (dual -> 0): milestones 2 and 3 lose a confirmed lesson
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + b.id, { dual: 0 })).status, 200);
    j = await sponsorView('needs re-check', [onboarded, '2026-11-07', '2026-11-12', null]);
    assert.equal(j.schedule[1].state, 'needs_recheck'); assert.equal(j.schedule[2].state, 'paid'); assert.equal(j.schedule[2].updatedAfterPayout, true);
    // the CFI re-checks both with the replacement lesson d (11-19)
    assert.equal((await cfi(m1, 'recheck', { entryIds: [a.id, d.id] })).status, 201);
    assert.equal((await cfi(m2, 'recheck', { entryIds: [a.id, c.id, d.id] })).status, 201);
    j = await sponsorView('after re-check', [onboarded, '2026-11-19', '2026-11-12', null]); // milestone 3 is paid: keeps the achievement date it was paid against
    assert.equal(j.schedule[1].state, 'payable'); assert.equal(j.schedule[2].updatedAfterPayout, true);
    assert.equal(j.schedule[1].dates.verificationDate, TODAY, 'the verification date stays the first confirmation date');
    // pay milestone 2, then a routine edit: nothing changes for the sponsor
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).status, 201);
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + d.id, { remarks: 'ROUTINE-EDIT', from: 'SMPL3' })).status, 200);
    j = await sponsorView('paid, routine edit', [onboarded, '2026-11-19', '2026-11-12', null]);
    assert.equal(j.schedule[1].updatedAfterPayout, false);
    void m3;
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
    assert.equal(v.body.schedule[0].state, 'needs_recheck', 'the confirmed evidence (a, b) no longer meets "2 lessons": CFI re-check needed');
    assert.equal(v.body.schedule[0].recheckReason, 'lessons_below_target');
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
    assert.equal(sp.body.schedule[0].verification, undefined);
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
    assert.deepEqual((await view(s, 'cfiAssigned', any)).body.schedule[1].verification.solo, { date: '2026-11-20', soloTenths: 11, soloRule: 'any_solo', attestedBy: null, attestedAt: null });
    assert.deepEqual(v.body.schedule[1].dates, { achievementDate: '2026-11-20', verificationDate: TODAY, paymentDate: null }, 'the sponsor gets the solo date as the achievement date, not the solo time');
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
    assert.match(html, /\$1,000 paid/); assert.ok(html.includes('Paid $1,000</b> by Check · reference:') && html.includes('data-date="payment">' + TODAY + '<')); assert.match(html, /data-step="payable" class="done"/);
  } finally { await s.close(); }
}));

pgTest('the scripted walkthrough reaches $1,000 paid; mid-way it shows Awaiting, Ready, Payable and Paid at once', () => withSchema(async (pool) => {
  await migrateScholarship(pool); await migrateScholarshipMilestones(pool);
  const full = await runFiveMilestoneWalkthrough(pool);
  let v = await full.store.viewFor(full.accts.sponsor.id, full.award.id);
  assert.deepEqual(v.totals, { awardedCents: 100000, readyToPayCents: 0, onHoldCents: 0, paidCents: 100000, notYetEarnedCents: 0 });
  const mid = await runFiveMilestoneWalkthrough(pool, { through: 'lessons_5_confirmed' });
  v = await mid.store.viewFor(mid.accts.sponsor.id, mid.award.id);
  assert.deepEqual(v.states.map((x) => x.state), ['paid', 'payable', 'payable', 'ready', 'awaiting']);
  assert.deepEqual(v.totals, { awardedCents: 100000, readyToPayCents: 45000, onHoldCents: 0, paidCents: 10000, notYetEarnedCents: 45000 });
}));

pgTest('migration scholarship_002: up is idempotent, rollback drops only what it created (scholarship_001 data intact), re-apply works', () => withSchema(async (pool) => {
  await migrateScholarship(pool);
  const accts = await seedScholarshipSample(pool);
  const reg = (t) => pool.query('SELECT to_regclass($1) AS t', [t]).then((r) => r.rows[0].t);
  const trig = async () => (await pool.query("SELECT t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND t.tgname LIKE 'scholarship%' AND c.relnamespace = current_schema()::regnamespace ORDER BY 1")).rows.map((r) => r.tgname);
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

// ───────────────────────── payout fixes: CFI re-check, atomic payout check, kept payouts, totals, payment dates ─────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sponsorSees = (body) => JSON.stringify(body);

test('scheduleStates/scheduleTotals: needs_recheck is on hold (not ready to pay); a paid milestone stays paid with flags; totals always add up', () => {
  const ms = [{ id: 'm0', position: 1, kind: 'onboarding', amountCents: 10000 }, { id: 'm1', position: 2, kind: 'cumulative_lessons', targetCount: 2, amountCents: 20000 },
    { id: 'm2', position: 3, kind: 'cumulative_lessons', targetCount: 3, amountCents: 30000 }, { id: 'm3', position: 4, kind: 'progress_review', amountCents: 40000 }];
  const award = { ...AWARD, recipientId: 'r' };
  const v = { m0: { id: 'v0' }, m1: { id: 'v1', evidenceIssue: 'lessons_below_target' }, m2: { id: 'v2' } };
  let st = scheduleStates({ milestones: ms, verifications: v, award, entries: [] });
  assert.deepEqual(st.map((s) => s.state), ['payable', 'needs_recheck', 'payable', 'awaiting']);
  assert.equal(st[1].recheckReason, 'lessons_below_target'); assert.equal(st[2].needsRecheck, false, 'a later confirmed milestone keeps its own state');
  assert.equal(st[3].blockedBy, 2); assert.equal(st[3].blockedReason, 'recheck');
  assert.deepEqual(scheduleTotals(100000, ms, st), { awardedCents: 100000, readyToPayCents: 40000, onHoldCents: 20000, paidCents: 0, notYetEarnedCents: 40000 });
  // paid + evidence broken later: still paid, flagged; paid then re-checked: still paid, updatedAfterPayout
  st = scheduleStates({ milestones: ms, verifications: v, disbursements: { m1: { id: 'd1', verificationId: 'v1' } }, award, entries: [] });
  assert.equal(st[1].state, 'paid'); assert.equal(st[1].needsRecheck, true); assert.equal(st[1].updatedAfterPayout, true);
  assert.deepEqual(scheduleTotals(100000, ms, st), { awardedCents: 100000, readyToPayCents: 40000, onHoldCents: 0, paidCents: 20000, notYetEarnedCents: 40000 });
  st = scheduleStates({ milestones: ms, verifications: { ...v, m1: { id: 'v1b' } }, disbursements: { m1: { id: 'd1', verificationId: 'v1' } }, award, entries: [] });
  assert.equal(st[1].state, 'paid'); assert.equal(st[1].needsRecheck, false); assert.equal(st[1].updatedAfterPayout, true);
  assert.equal(st[3].state, 'ready');
  assert.equal(MILESTONE_STATE_LABELS.needs_recheck, 'Needs CFI re-check');
  // payout dates: calendar dates in America/Denver
  assert.equal(zonedDate('2026-12-02T06:30:00Z'), '2026-12-01'); assert.equal(zonedDate('2026-12-02T07:00:00Z'), '2026-12-02');
  assert.equal(zonedDate('2026-07-02T05:59:00Z'), '2026-07-01', 'MDT (UTC-6) in summer');
});

pgTest('CFI re-check (lessons): an edit or delete that breaks the confirmed evidence -> Needs CFI re-check and payout blocked; only the assigned CFI re-checks; strict order; sticky until re-checked; routine edits change nothing', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '1000', schedule: [{ kind: 'onboarding', amountCents: 10000 },
      { kind: 'cumulative_lessons', targetCount: 2, amountCents: 20000 }, { kind: 'cumulative_lessons', targetCount: 3, amountCents: 30000 }, { kind: 'progress_review', amountCents: 40000 }] });
    const [m0, m1, m2, m3] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04'), c = await logLesson(s, '2026-11-05'), d = await logLesson(s, '2026-11-06'), e = await logLesson(s, '2026-11-07');
    const cfi = (mid, what, body = {}) => s.api('cfiAssigned', 'POST', msUrl(award, mid, what), body);
    assert.equal((await cfi(m0, 'confirm')).status, 201);
    assert.equal((await cfi(m1, 'confirm', { entryIds: [a.id, b.id] })).status, 201);
    assert.equal((await cfi(m2, 'confirm', { entryIds: [c.id, d.id, e.id] })).status, 201);
    let r = await cfi(m1, 'recheck', { entryIds: [a.id, c.id] });
    assert.equal(r.status, 409); assert.equal(r.body.code, 'recheck_not_needed');
    // routine edit (remarks + airport) on a confirmed lesson: nothing changes
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + b.id, { remarks: 'ROUTINE-EDIT-REMARK', from: 'SMPL3' })).status, 200);
    let v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['payable', 'payable', 'payable', 'ready']);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_mv_invalidations')).rows[0].n, 0);
    // dual set to 0 on b: milestone 2 (a, b) no longer has 2 qualifying lessons
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + b.id, { dual: 0 })).status, 200);
    v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['payable', 'needs_recheck', 'payable', 'awaiting'], 'milestone 3 is judged on its own evidence; the review is blocked');
    assert.equal(v.body.schedule[1].recheckReason, 'lessons_below_target'); assert.ok(v.body.schedule[1].recheckReasonText);
    assert.equal(v.body.schedule[3].blockedBy, 2); assert.equal(v.body.schedule[3].blockedReason, 'recheck');
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 40000, onHoldCents: 20000, paidCents: 0, notYetEarnedCents: 40000 });
    r = await cfi(m3, 'confirm', { notes: 'Sample feedback.' });
    assert.equal(r.status, 409); assert.equal(r.body.code, 'earlier_milestone_needs_recheck');
    r = await cfi(m1, 'confirm', { entryIds: [a.id, c.id] });
    assert.equal(r.status, 409); assert.equal(r.body.code, 'needs_cfi_recheck');
    r = await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY);
    assert.equal(r.status, 409); assert.equal(r.body.code, 'needs_cfi_recheck');
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m0, 'payout'), PAY)).status, 201, 'an unaffected milestone can still be paid');
    // sponsor: the state only, no reason, no corrections, no live counts
    const sp = await view(s, 'sponsor', award);
    assert.equal(sp.body.schedule[1].state, 'needs_recheck'); assert.equal(sp.body.schedule[1].stateLabel, 'Needs CFI re-check');
    for (const k of ['recheckReason', 'recheckReasonText', 'needsRecheck', 'verificationHistory', 'lessonCorrections', 'entryIds', 'changedAfterConfirmation']) assert.ok(!sponsorSees(sp.body).includes('"' + k + '"'), k);
    assert.deepEqual(sp.body.totals, { awardedCents: 100000, readyToPayCents: 30000, onHoldCents: 20000, paidCents: 10000, notYetEarnedCents: 40000 });
    const spHtml = (await page(s, 'sponsor', award)).text;
    assert.match(spHtml, /Needs CFI re-check/); assert.match(spHtml, /No details are shown here/);
    for (const t of Object.values(RECHECK_REASONS)) assert.ok(!spHtml.includes(t), 'reason leaked: ' + t);
    for (const t of ['data-lesson-correction', 'ROUTINE-EDIT-REMARK', 'SMPL3', 'data-recheck-note', 'Remaining']) assert.ok(!spHtml.includes(t), t);
    assert.ok(!spHtml.includes('data-payout-milestone="' + m1 + '"'), 'no payout form while it needs a re-check');
    for (const id of ['scTotReady', 'scTotPaid', 'scTotNotEarned', 'scTotOnHold']) assert.match(spHtml, new RegExp('id="' + id + '"'));
    assert.match(spHtml, />Ready to pay</); assert.match(spHtml, />Not yet earned</);
    // only the assigned CFI re-checks
    for (const who of ['student', 'sponsor', 'cfiOther']) {
      r = await s.api(who, 'POST', msUrl(award, m1, 'recheck'), { entryIds: [a.id, c.id] });
      assert.equal(r.status, 403, who);
    }
    // the CFI sees the correction and the re-check form
    const cfiHtml = (await page(s, 'cfiAssigned', award)).text;
    assert.match(cfiHtml, /data-lesson-correction=/); assert.match(cfiHtml, /data-ms-action="recheck"/); assert.match(cfiHtml, /data-recheck-note/);
    // re-check naming evidence that doesn't qualify now: refused, still blocked
    r = await cfi(m1, 'recheck', { entryIds: [a.id, b.id] });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'not_qualifying');
    assert.equal((await view(s, 'student', award)).body.schedule[1].state, 'needs_recheck');
    // a replacement qualifying lesson: a NEW append-only verification that supersedes the old one -> Payable
    const old = (await pool.query('SELECT id FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m1])).rows[0].id;
    r = await cfi(m1, 'recheck', { entryIds: [a.id, c.id] });
    assert.equal(r.status, 201, JSON.stringify(r.body)); assert.equal(r.body.verification.supersedesId, old);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m1])).rows[0].n, 2);
    v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['paid', 'payable', 'payable', 'ready']);
    assert.deepEqual(v.body.schedule[1].verification.entryIds, [a.id, c.id]);
    r = await cfi(m1, 'recheck', { entryIds: [a.id, c.id] });
    assert.equal(r.body.code, 'recheck_not_needed');
    // sticky: an edit that breaks the evidence and is then reverted still needs the CFI (c is in milestones 2 and 3)
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + c.id, { dual: 0 })).status, 200);
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + c.id, { dual: 1.3 })).status, 200);
    v = await view(s, 'student', award);
    assert.deepEqual(states(v), ['paid', 'needs_recheck', 'needs_recheck', 'awaiting']);
    // a deleted lesson drops milestone 3 further below its target
    assert.equal((await s.api('student', 'DELETE', '/api/cockpit/entries/' + e.id)).status, 200);
    r = await cfi(m2, 'recheck', { entryIds: [a.id, c.id, d.id] });
    assert.equal(r.status, 409); assert.equal(r.body.code, 'earlier_milestone_needs_recheck', 'strict order applies to re-checks too');
    assert.equal((await cfi(m1, 'recheck', { entryIds: [a.id, c.id] })).status, 201);
    r = await cfi(m2, 'recheck', { entryIds: [a.id, c.id, e.id] });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'not_recipient_entry');
    assert.equal((await cfi(m2, 'recheck', { entryIds: [a.id, c.id, d.id] })).status, 201);
    assert.equal((await cfi(m3, 'confirm', { notes: 'Sample feedback.' })).status, 201);
    v = await view(s, 'sponsor', award);
    assert.deepEqual(states(v), ['paid', 'payable', 'payable', 'payable']);
    assert.deepEqual(v.body.totals, { awardedCents: 100000, readyToPayCents: 90000, onHoldCents: 0, paidCents: 10000, notYetEarnedCents: 0 });
    const ev = (await pool.query("SELECT event, count(*)::int AS n FROM scholarship_events WHERE award_id = $1 AND event IN ('milestone_rechecked', 'milestone_recheck_refused') GROUP BY 1 ORDER BY 1", [award.id])).rows;
    assert.deepEqual(Object.fromEntries(ev.map((x) => [x.event, x.n])), { milestone_recheck_refused: 6, milestone_rechecked: 3 }); // no ORDER BY collation dependence
    await assert.rejects(pool.query('UPDATE scholarship_mv_invalidations SET issue = $1', ['x']), /append_only/);
    await assert.rejects(pool.query('DELETE FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m1]), /append_only/);
  } finally { await s.close(); }
}));

pgTest('CFI re-check (first solo): instructor aboard, solo removed, date outside the period, an earlier solo, deletion; first-ever attestation again; blocked until the CFI confirms qualifying evidence', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'first_solo', amountCents: 40000 }] });
    const [m0, m1] = award.schedule.map((m) => m.id);
    const solo = await logLesson(s, '2026-12-03', { dual: 0, solo: 1.2 });
    const cfi = (what, body = {}) => s.api('cfiAssigned', 'POST', msUrl(award, m1, what), body);
    const edit = async (id, body) => assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + id, body)).status, 200);
    const st = async () => (await view(s, 'cfiAssigned', award)).body.schedule[1];
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    assert.equal((await cfi('confirm', { entryId: solo.id, attestFirstEver: true })).status, 201);
    // instructor aboard (dual time added), then reverted: still blocked until the CFI re-checks
    await edit(solo.id, { dual: 1.0 });
    let m = await st(); assert.equal(m.state, 'needs_recheck'); assert.equal(m.recheckReason, 'instructor_aboard');
    await edit(solo.id, { dual: 0 });
    assert.equal((await st()).state, 'needs_recheck');
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).body.code, 'needs_cfi_recheck');
    let r = await cfi('recheck', { entryId: solo.id });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'attestation_required');
    assert.equal((await cfi('recheck', { entryId: solo.id, attestFirstEver: true })).status, 201);
    assert.equal((await st()).state, 'payable');
    // solo time removed
    await edit(solo.id, { solo: 0 });
    m = await st(); assert.equal(m.recheckReason, 'solo_time_removed');
    r = await cfi('recheck', { entryId: solo.id, attestFirstEver: true });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'not_qualifying');
    await edit(solo.id, { solo: 1.2 });
    assert.equal((await cfi('recheck', { entryId: solo.id, attestFirstEver: true })).status, 201);
    // date moved outside the award period
    await edit(solo.id, { date: '2027-05-02' });
    m = await st(); assert.equal(m.recheckReason, 'solo_date_outside_period');
    await edit(solo.id, { date: '2026-12-03' });
    assert.equal((await cfi('recheck', { entryId: solo.id, attestFirstEver: true })).status, 201);
    // an earlier solo appears: not first-ever any more; the CFI can't confirm it again
    const earlier = await logLesson(s, '2026-11-20', { dual: 0, solo: 1.0 });
    m = await st(); assert.equal(m.recheckReason, 'earlier_solo_on_record');
    r = await cfi('recheck', { entryId: solo.id, attestFirstEver: true });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'prior_solo_on_record');
    assert.equal((await s.api('student', 'DELETE', '/api/cockpit/entries/' + earlier.id)).status, 200);
    assert.equal((await cfi('recheck', { entryId: solo.id, attestFirstEver: true })).status, 201);
    // deleted
    assert.equal((await s.api('student', 'DELETE', '/api/cockpit/entries/' + solo.id)).status, 200);
    m = await st(); assert.equal(m.recheckReason, 'solo_entry_deleted');
    r = await cfi('recheck', { entryId: solo.id, attestFirstEver: true });
    assert.equal(r.status, 422); assert.equal(r.body.code, 'not_recipient_entry');
    const sp = await view(s, 'sponsor', award);
    assert.equal(sp.body.schedule[1].state, 'needs_recheck');
    assert.ok(!sponsorSees(sp.body).includes('solo_entry_deleted') && !sponsorSees(sp.body).includes('recheckReason'));
    const spHtml = (await page(s, 'sponsor', award)).text;
    for (const t of Object.values(RECHECK_REASONS)) assert.ok(!spHtml.includes(t));
    // a new first-ever solo logged and attested restores Payable
    const again = await logLesson(s, '2026-12-05', { dual: 0, solo: 1.1 });
    assert.equal((await cfi('recheck', { entryId: again.id, attestFirstEver: true })).status, 201);
    assert.equal((await st()).state, 'payable');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m1])).rows[0].n, 6);
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).status, 201);
  } finally { await s.close(); }
}));

pgTest('payouts are kept: a later correction to a paid milestone shows the sponsor "Updated after payout" (no details) and the student + CFI a re-check; routine edits change nothing; double-click still one row', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 40000 }] });
    const [m0, m1] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04'), c = await logLesson(s, '2026-11-05');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'confirm'), { entryIds: [a.id, b.id] })).status, 201);
    const clicks = await Promise.all([1, 2, 3].map(() => s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)));
    assert.deepEqual(clicks.map((x) => x.status).sort(), [201, 409, 409]);
    const before = (await pool.query('SELECT * FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows;
    assert.equal(before.length, 1);
    // routine edit: no flag anywhere
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + a.id, { remarks: 'ROUTINE-EDIT-REMARK', to: 'SMPL3' })).status, 200);
    let sp = await view(s, 'sponsor', award), sv = await view(s, 'student', award);
    assert.equal(sp.body.schedule[1].state, 'paid'); assert.equal(sp.body.schedule[1].updatedAfterPayout, false);
    assert.equal(sv.body.schedule[1].needsRecheck, false); assert.equal(sv.body.schedule[1].updatedAfterPayout, false);
    assert.ok(!(await page(s, 'sponsor', award)).text.includes('Updated after payout'));
    // the correction that breaks the paid evidence
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + b.id, { dual: 0 })).status, 200);
    sp = await view(s, 'sponsor', award);
    assert.equal(sp.body.schedule[1].state, 'paid'); assert.equal(sp.body.schedule[1].updatedAfterPayout, true);
    assert.equal(sp.body.schedule[1].payout.id, before[0].id); assert.equal(sp.body.schedule[1].payout.referenceNote, PAY.reference); assert.equal(sp.body.schedule[1].payout.paymentDate, PAY.paymentDate);
    for (const k of ['needsRecheck', 'recheckReason', 'lessonCorrections']) assert.ok(!sponsorSees(sp.body).includes('"' + k + '"'), k);
    assert.deepEqual(sp.body.totals, { awardedCents: 50000, readyToPayCents: 10000, onHoldCents: 0, paidCents: 40000, notYetEarnedCents: 0 });
    let spHtml = (await page(s, 'sponsor', award)).text;
    assert.match(spHtml, /data-updated-after-payout/); assert.match(spHtml, /Updated after payout/);
    for (const t of [...Object.values(RECHECK_REASONS), 'Needs CFI re-check', 'data-lesson-correction', 'ROUTINE-EDIT-REMARK']) assert.ok(!spHtml.includes(t), t);
    sv = await view(s, 'student', award);
    assert.equal(sv.body.schedule[1].state, 'paid'); assert.equal(sv.body.schedule[1].needsRecheck, true); assert.equal(sv.body.schedule[1].recheckReason, 'lessons_below_target');
    assert.match((await page(s, 'student', award)).text, /data-paid-needs-recheck/);
    assert.match((await page(s, 'cfiAssigned', award)).text, /data-ms-action="recheck"/);
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).body.code, 'already_paid');
    assert.deepEqual((await pool.query('SELECT * FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows, before, 'the payout record is untouched');
    // the CFI re-checks with a replacement lesson: still Paid, still "Updated after payout" for the sponsor, who keeps seeing the paid evidence
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'recheck'), { entryIds: [a.id, c.id] })).status, 201);
    sp = await view(s, 'sponsor', award); sv = await view(s, 'student', award);
    assert.equal(sp.body.schedule[1].state, 'paid'); assert.equal(sp.body.schedule[1].updatedAfterPayout, true);
    assert.equal(sp.body.schedule[1].verification, undefined);
    assert.equal(sp.body.schedule[1].dates.achievementDate, '2026-11-04', 'paid before the correction: the achievement date stays the one paid against (2nd of a 11-03, b 11-04), not the re-check (a 11-03, c 11-05)');
    assert.equal(sv.body.schedule[1].needsRecheck, false); assert.deepEqual(sv.body.schedule[1].verification.entryIds, [a.id, c.id]);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows[0].n, 1);
  } finally { await s.close(); }
}));

pgTest('atomic payout check: a logbook edit and a payout serialise on the logbook row; a stale sponsor screen gets 409 needs_cfi_recheck; a payout that commits first stays and is flagged', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 40000 }] });
    const [m0, m1] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04'), c = await logLesson(s, '2026-11-05');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'confirm'), { entryIds: [a.id, b.id] })).status, 201);
    const sid = s.accts.student.id;
    // the sponsor's page was rendered while the milestone was Payable (stale screen)
    assert.match((await page(s, 'sponsor', award)).text, new RegExp('data-payout-milestone="' + m1 + '"'));
    // 1) edit first: the logbook write holds its row lock; the payout waits for it, then re-evaluates and refuses
    const ed = await pool.connect();
    await ed.query('BEGIN');
    const doc = (await ed.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries' FOR UPDATE", [sid])).rows[0].doc;
    await ed.query("UPDATE student_docs SET doc = $2::jsonb WHERE student_id = $1 AND kind = 'entries'", [sid, JSON.stringify(doc.map((x) => (x.id === b.id ? { ...x, dual: 0 } : x)))]);
    let settled = false;
    const payout = s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY).then((x) => { settled = true; return x; });
    await sleep(500);
    assert.equal(settled, false, 'the payout waits for the logbook write');
    await ed.query('COMMIT'); ed.release();
    const res = await payout;
    assert.equal(res.status, 409, JSON.stringify(res.body)); assert.equal(res.body.code, 'needs_cfi_recheck');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows[0].n, 0);
    // the database refuses it too (guard), even without the API
    const vid1 = (await pool.query('SELECT id FROM scholarship_milestone_verifications WHERE milestone_id = $1', [m1])).rows[0].id;
    const dsIns = (db, id, vid) => db.query(
      "INSERT INTO scholarship_disbursements (id, award_id, verification_id, milestone_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ($1, $2, $3, $4, 40000, $5, 'ach', 'race sample', CURRENT_DATE, $6)", [id, award.id, vid, m1, SAMPLE_PAYEE.id, s.accts.sponsor.id]);
    await assert.rejects(dsIns(pool, 'ds_00000000000000c0', vid1), /scholarship_ds_needs_recheck/);
    // CFI re-checks; the old verification can no longer be paid (stale), only the new one
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'recheck'), { entryIds: [a.id, c.id] })).status, 201);
    const vid2 = (await pool.query('SELECT id FROM scholarship_milestone_verifications WHERE supersedes_id = $1', [vid1])).rows[0].id;
    await assert.rejects(dsIns(pool, 'ds_00000000000000c1', vid1), /scholarship_ds_stale_verification|scholarship_ds_needs_recheck/);
    // 2) payout first: the guarded insert holds FOR SHARE on the logbook row; the edit waits, then lands after the payout
    const pay = await pool.connect();
    await pay.query('BEGIN');
    await dsIns(pay, 'ds_00000000000000c2', vid2);
    let edited = false;
    const editP = s.api('student', 'PUT', '/api/cockpit/entries/' + c.id, { dual: 0 }).then((x) => { edited = true; return x; });
    await sleep(500);
    assert.equal(edited, false, 'the logbook write waits for the payout transaction');
    await pay.query('COMMIT'); pay.release();
    assert.equal((await editP).status, 200);
    const sp = await view(s, 'sponsor', award);
    assert.equal(sp.body.schedule[1].state, 'paid'); assert.equal(sp.body.schedule[1].updatedAfterPayout, true);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows[0].n, 1);
    assert.equal((await pool.query('SELECT paid FROM scholarship_mv_invalidations WHERE verification_id = $1', [vid2])).rows[0].paid, true);
  } finally { await s.close(); }
}));

pgTest('payment date vs the CFI confirmation date, as calendar dates in America/Denver: day before 422, same day 201, day after 201 (API and database)', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    // confirmed 2026-12-02 06:30 UTC = 2026-12-01 23:30 in Denver: the confirmation date is 2026-12-01 (UTC would say 12-02)
    const mk = async (n) => {
      const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'progress_review', amountCents: 40000 }] }, n === 0 ? 'student' : 'studentTwo');
      const mid = award.schedule[0].id;
      const rec = (await pool.query('SELECT recipient_account_id AS r FROM scholarship_awards WHERE id = $1', [award.id])).rows[0].r;
      await pool.query(
        "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, payable_cents, payee_id, earned_by_account_id, confirmed_by_account_id, confirmed_at, evidence, evidence_salt, evidence_sha256) " +
        "VALUES ($1, $2, $3, 'onboarding', 10000, $4, $5, $6, '2026-12-02T06:30:00Z', '{\"v\":3,\"sample\":true}', repeat('a', 32), repeat('b', 64))",
        ['mv_00000000000000e' + n, award.id, mid, SAMPLE_PAYEE.id, rec, s.accts.cfiAssigned.id]);
      return { award, mid };
    };
    const A = await mk(0), B = await mk(1);
    const pay = (x, date) => s.api('sponsor', 'POST', msUrl(x.award, x.mid, 'payout'), { ...PAY, paymentDate: date });
    let r = await pay(A, '2026-11-30');
    assert.equal(r.status, 422); assert.equal(r.body.code, 'payment_before_confirmation'); assert.equal(r.body.confirmedOn, '2026-12-01');
    assert.match(r.body.error, /America\/Denver/);
    await assert.rejects(pool.query(
      "INSERT INTO scholarship_disbursements (id, award_id, verification_id, milestone_id, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
      "VALUES ('ds_00000000000000e9', $1, 'mv_00000000000000e1', $2, 10000, $3, 'ach', 'x', '2026-11-30', $4)", [B.award.id, B.mid, SAMPLE_PAYEE.id, s.accts.sponsor.id]), /scholarship_ds_payment_before_confirmation/);
    r = await pay(A, '2026-12-01');
    assert.equal(r.status, 201, 'same calendar day (Denver) is allowed: ' + JSON.stringify(r.body));
    r = await pay(B, '2026-12-02');
    assert.equal(r.status, 201, 'the day after: ' + JSON.stringify(r.body));
    const html = (await page(s, 'sponsor', A.award)).text;
    assert.match(html, /data-date="verification">2026-12-01</, 'the CFI verification date is shown in America/Denver too');
  } finally { await s.close(); }
}));

pgTest('single-rule (PR #59) awards: the sponsor sees the three dates only; no solo time, aircraft, airports, remarks, corrections or other logbook details (JSON and HTML), before and after payout', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const r = await s.api('sponsor', 'POST', '/api/v2/scholarship/awards', { title: 'First-solo scholarship (sample)', cfiAccountId: s.accts.cfiAssigned.id, payeeId: SAMPLE_PAYEE.id,
      startsOn: AWARD.startsOn, endsOn: AWARD.endsOn, amount: '5000', percent: '20', milestone: 'first_solo', soloRule: 'any_solo' });
    assert.equal(r.status, 201);
    assert.equal((await s.api('student', 'POST', '/api/v2/scholarship/redeem', { code: r.body.inviteCode })).status, 200);
    const other = await logLesson(s, '2026-11-17', { remarks: 'OTHER-FLIGHT-REMARK', from: 'SMPL7', to: 'SMPL8', aircraftId: 'SAMPLE-B3' });
    const solo = await logLesson(s, '2026-12-03', { dual: 0, solo: 1.4, remarks: 'SOLO-REMARK-PRIVATE', from: 'SMPL5', to: 'SMPL6', aircraftId: 'SAMPLE-B2' });
    const url = '/api/v2/scholarship/awards/' + r.body.id;
    const secrets = [other.id, solo.id, 'OTHER-FLIGHT-REMARK', 'SOLO-REMARK-PRIVATE', 'SMPL5', 'SMPL6', 'SMPL7', 'SMPL8', 'SAMPLE-B2', 'SAMPLE-B3', '2026-11-17',
      'Solo time', '1.4 h', 'Evidence commitment', 'Confirmed at', 'entrySoloTenths', 'evidenceSha256', '"record"', 'attestedBy', 'Logbook correction history', 'data-correction'];
    const check = async (label, dates) => {
      const api = await s.call('sponsor', 'GET', url); const apiText = await api.text();
      const html = (await page(s, 'sponsor', { id: r.body.id })).text;
      const j = JSON.parse(apiText);
      assert.deepEqual(j.installment.dates, dates, label);
      for (const t of secrets) { assert.ok(!apiText.includes(t), label + ': sponsor JSON leaks ' + t); assert.ok(!html.includes(t), label + ': sponsor page leaks ' + t); }
      if (dates.achievementDate) {
        assert.ok(html.includes('data-date="achievement">' + dates.achievementDate + '<'), label);
        assert.ok(html.includes('data-date="verification">' + dates.verificationDate + '<'), label);
        assert.ok(html.includes('data-date="payment">' + (dates.paymentDate || '—') + '<'), label);
      }
      return j;
    };
    await check('before confirmation', { achievementDate: null, verificationDate: null, paymentDate: null });
    const c = await s.api('cfiAssigned', 'POST', url + '/confirm', { entryId: solo.id });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    let j = await check('payable', { achievementDate: '2026-12-03', verificationDate: TODAY, paymentDate: null });
    assert.ok(j.award.createdAt === undefined);
    const spHtml = (await page(s, 'sponsor', { id: r.body.id })).text;
    assert.match(spHtml, new RegExp('data-payout-installment="' + c.body.installment.id + '"'), 'the sponsor can still record the payout');
    // the student corrects the solo entry (solo 1.4 -> 1.6) and edits remarks: correction history is not for the sponsor
    assert.equal((await s.api('student', 'PUT', '/api/cockpit/entries/' + solo.id, { solo: 1.6, remarks: 'CORRECTED-REMARK-PRIVATE' })).status, 200);
    await check('after a correction', { achievementDate: '2026-12-03', verificationDate: TODAY, paymentDate: null });
    const p = await s.api('sponsor', 'POST', url + '/installments/' + c.body.installment.id + '/payout', PAY);
    assert.equal(p.status, 201, JSON.stringify(p.body));
    j = await check('paid', { achievementDate: '2026-12-03', verificationDate: TODAY, paymentDate: TODAY });
    assert.equal(j.installment.payout.referenceNote, PAY.reference, 'the sponsor keeps their own payment record');
    // student and CFI views are unchanged: they still see the solo time, entry id and evidence
    for (const who of ['student', 'cfiAssigned']) {
      const v = await s.api(who, 'GET', url);
      assert.equal(v.body.installment.record.entryId, solo.id, who);
      assert.equal(v.body.installment.record.entrySoloTenths, 14, who + ': the solo time captured at confirmation');
      assert.ok((await page(s, who, { id: r.body.id })).text.includes('Solo time'), who + ' page still shows the solo time');
    }
  } finally { await s.close(); }
}));

pgTest('a paid milestone keeps its original three dates after a later edit and a CFI re-check with a replacement lesson on a different date (JSON and HTML); the append-only history keeps both confirmations', () => withSchema(async (pool) => {
  const s = await boot(pool);
  try {
    const award = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 40000 }] });
    const [m0, m1] = award.schedule.map((m) => m.id);
    const a = await logLesson(s, '2026-11-03'), b = await logLesson(s, '2026-11-04'), c = await logLesson(s, '2026-11-21');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m0, 'confirm'), {})).status, 201);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'confirm'), { entryIds: [a.id, b.id] })).status, 201);
    // an UNPAID milestone: after an edit and a re-check with a different lesson, the achievement date may change
    const award2 = await createScheduleAward(s, { amount: '500', schedule: [{ kind: 'onboarding', amountCents: 10000 }, { kind: 'cumulative_lessons', targetCount: 2, amountCents: 40000 }] }, 'studentTwo');
    const u1 = award2.schedule[1].id;
    const x = await logLesson(s, '2026-11-03', {}, 'studentTwo'), y = await logLesson(s, '2026-11-04', {}, 'studentTwo'), z = await logLesson(s, '2026-11-21', {}, 'studentTwo');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award2, award2.schedule[0].id, 'confirm'), {})).status, 201);
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award2, u1, 'confirm'), { entryIds: [x.id, y.id] })).status, 201);
    assert.equal((await s.api('studentTwo', 'PUT', '/api/cockpit/entries/' + y.id, { dual: 0 })).status, 200);
    assert.equal((await view(s, 'sponsor', award2)).body.schedule[1].dates.achievementDate, '2026-11-04');
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award2, u1, 'recheck'), { entryIds: [x.id, z.id] })).status, 201);
    assert.equal((await view(s, 'sponsor', award2)).body.schedule[1].dates.achievementDate, '2026-11-21', 'unpaid: the re-check can change the achievement date');

    // the PAID milestone
    const orig = { achievementDate: '2026-11-04', verificationDate: TODAY, paymentDate: TODAY };
    assert.equal((await s.api('sponsor', 'POST', msUrl(award, m1, 'payout'), PAY)).status, 201);
    const before = await view(s, 'sponsor', award);
    assert.deepEqual(before.body.schedule[1].dates, orig);
    const paidVerification = (await pool.query('SELECT verification_id FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows[0].verification_id;
    const checkOriginal = async (label) => {
      const sp = await view(s, 'sponsor', award);
      assert.deepEqual(sp.body.schedule[1].dates, orig, label + ': JSON');
      const html = (await page(s, 'sponsor', award)).text;
      const li = html.slice(html.indexOf('data-milestone="' + m1 + '"'), html.indexOf('</li>', html.indexOf('data-milestone="' + m1 + '"')));
      assert.ok(li.includes('data-date="achievement">2026-11-04<'), label + ': HTML achievement date');
      assert.ok(li.includes('data-date="verification">' + TODAY + '<'), label + ': HTML verification date');
      assert.ok(li.includes('data-date="payment">' + TODAY + '<'), label + ': HTML payment date');
      assert.ok(!li.includes('2026-11-21'), label + ': the replacement lesson date is not shown');
      return sp;
    };
    // later edit invalidates the paid evidence
    assert.equal((await s.api('student', 'DELETE', '/api/cockpit/entries/' + b.id)).status, 200);
    let sp = await checkOriginal('paid evidence deleted');
    assert.equal(sp.body.schedule[1].state, 'paid'); assert.equal(sp.body.schedule[1].updatedAfterPayout, true);
    // the CFI re-checks with a replacement lesson on a different date
    assert.equal((await s.api('cfiAssigned', 'POST', msUrl(award, m1, 'recheck'), { entryIds: [a.id, c.id] })).status, 201);
    sp = await checkOriginal('after the re-check');
    assert.equal(sp.body.schedule[1].updatedAfterPayout, true);
    // internal history: original confirmation + re-check, append-only; the disbursement still points at the original
    const hist = (await pool.query('SELECT id, supersedes_id, entry_ids FROM scholarship_milestone_verifications WHERE milestone_id = $1 ORDER BY confirmed_at, id', [m1])).rows;
    assert.equal(hist.length, 2);
    assert.equal(hist[0].id, paidVerification); assert.equal(hist[0].supersedes_id, null); assert.deepEqual([...hist[0].entry_ids].sort(), [a.id, b.id].sort());
    assert.equal(hist[1].supersedes_id, paidVerification); assert.deepEqual([...hist[1].entry_ids].sort(), [a.id, c.id].sort());
    const sv = await view(s, 'student', award);
    assert.deepEqual(sv.body.schedule[1].verification.entryIds.slice().sort(), [a.id, c.id].sort(), 'the student sees the latest (re-checked) evidence');
    await assert.rejects(pool.query('DELETE FROM scholarship_milestone_verifications WHERE id = $1', [paidVerification]), /append_only|foreign key|violates/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM scholarship_disbursements WHERE milestone_id = $1', [m1])).rows[0].n, 1);
  } finally { await s.close(); }
}));
