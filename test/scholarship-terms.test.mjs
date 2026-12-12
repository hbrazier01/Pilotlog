/**
 * Scholarship prototype — pure parts (no database): installment math from the terms, the first-solo rule,
 * the derived installment state, and proof that Mission Map is unchanged and separate.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  parseDollarsToCents, parsePercentToBp, installmentCents, formatCents, formatMoney, formatBp, ruleSentence, entryQualifies, qualifyingEntries,
  installmentState, soloTenths, STATE_LABELS, SOLO_RULES, DEFAULT_SOLO_RULE, hasEarlierSolo, conflictEntries, undatedSoloEntries, hasSoloBeforePeriod, entryQualifiesForRule, qualifyingEntriesForRule,
} from '../public/js/scholarship/terms.js';
import { newInviteCode, normalizeInviteCode, hashInviteCode } from '../pilotlog-cli/src/lib/scholarship/store.mjs';
import { canonicalJson, evidenceCommitment } from '../pilotlog-cli/src/lib/scholarship/store.mjs';
import { scholarshipEnabled } from '../pilotlog-cli/src/lib/scholarship/flag.mjs';
import { buildMissionMap } from '../pilotlog-cli/src/lib/replay/missionMap.mjs';

const AWARD = { startsOn: '2026-11-01', endsOn: '2027-04-30' };
const e = (id, date, solo, extra = {}) => ({ id, date, solo, totalTime: Math.max(1, solo), dual: 0, ...extra });

test('installment = amount x percent from the terms, integer cents: 20% of $5,000 = $1,000', () => {
  const amount = parseDollarsToCents('5000'), bp = parsePercentToBp('20');
  assert.equal(amount, 500000); assert.equal(bp, 2000);
  assert.equal(installmentCents(amount, bp), 100000);
  assert.equal(formatCents(installmentCents(amount, bp)), '$1,000.00');
  assert.equal(installmentCents(parseDollarsToCents('$5,000.00'), parsePercentToBp('20%')), 100000);
});

test('installment with different terms: $7,250.50 x 12.5% = $906.31 (half-up to the cent); $2,500 x 35% = $875', () => {
  assert.equal(installmentCents(parseDollarsToCents('7,250.50'), parsePercentToBp('12.5')), 90631); // 906.3125
  assert.equal(formatCents(90631), '$906.31');
  assert.equal(installmentCents(parseDollarsToCents('2500'), parsePercentToBp('35')), 87500);
  assert.equal(installmentCents(5, 5000), 3); // 2.5 cents rounds half up
  assert.equal(installmentCents(parseDollarsToCents('1000000'), 10000), 100000000);
  assert.equal(formatBp(2000), '20%'); assert.equal(formatBp(1250), '12.5%');
});

test('terms parsing rejects floats in disguise, zero, negatives and out-of-range values', () => {
  for (const bad of ['', 'abc', '-5', '0', '0.00', '5000.001', '1e3', '1000000.01', '5 000']) assert.throws(() => parseDollarsToCents(bad), bad);
  for (const bad of ['', '0', '-1', '100.01', '101', '12.345', 'x']) assert.throws(() => parsePercentToBp(bad), bad);
  assert.throws(() => installmentCents(1.5, 2000)); assert.throws(() => installmentCents(100, 0)); assert.throws(() => installmentCents(100, 10001));
});

test('first-solo rule: solo time above 0 and a date inside the award period (inclusive)', () => {
  assert.equal(entryQualifies(e('aaaaaaaaaaaaaaaa', '2026-11-01', 1.2), AWARD).ok, true);
  assert.equal(entryQualifies(e('aaaaaaaaaaaaaaaa', '2027-04-30', 0.5), AWARD).ok, true);
  assert.match(entryQualifies(e('aaaaaaaaaaaaaaaa', '2026-10-31', 1.2), AWARD).reason, /before the award period/);
  assert.match(entryQualifies(e('aaaaaaaaaaaaaaaa', '2027-05-01', 1.2), AWARD).reason, /after the award period/);
  assert.match(entryQualifies(e('aaaaaaaaaaaaaaaa', '2026-12-01', 0), AWARD).reason, /no solo time/);
  assert.match(entryQualifies(e('aaaaaaaaaaaaaaaa', '2026-12-01', 0.04), AWARD).reason, /no solo time/); // rounds to 0.0 h
  assert.match(entryQualifies(e('not-an-id', '2026-12-01', 1), AWARD).reason, /no valid id/);
  assert.match(entryQualifies(e('aaaaaaaaaaaaaaaa', '2026-02-30', 1), AWARD).reason, /no valid date/);
  assert.equal(soloTenths({ solo: 1.25 }), 13);
});

test('installment state: pending -> awaiting_cfi only for a qualifying entry; payable only with a confirmation', () => {
  const before = [e('aaaaaaaaaaaaaaaa', '2026-10-15', 1.0)];
  assert.equal(installmentState({ entries: before, award: AWARD, soloRule: 'any_solo' }), 'pending');
  const inside = [...before, e('bbbbbbbbbbbbbbbb', '2026-12-02', 0.8)];
  assert.equal(installmentState({ entries: inside, award: AWARD, soloRule: 'any_solo' }), 'awaiting_cfi');
  assert.deepEqual(qualifyingEntries(inside, AWARD).map((x) => x.id), ['bbbbbbbbbbbbbbbb']);
  assert.equal(installmentState({ entries: [], award: AWARD, confirmation: { id: 'in_x' } }), 'payable');
  // the three progress labels the sponsor sees, in order
  assert.deepEqual([STATE_LABELS.pending, STATE_LABELS.awaiting_cfi, STATE_LABELS.payable],
    ['Awaiting solo flight', 'Flight logged, awaiting CFI confirmation', 'Payable']);
});

test('rule choice: the default is first-ever solo; the sponsor can pick "a solo flight" instead', () => {
  assert.equal(DEFAULT_SOLO_RULE, 'first_ever_solo');
  assert.deepEqual(Object.keys(SOLO_RULES).sort(), ['any_solo', 'first_ever_solo']);
  assert.equal(SOLO_RULES.first_ever_solo.label, 'First-ever solo during the award period');
  assert.equal(SOLO_RULES.any_solo.label, 'A solo flight during the award period');
  // no soloRule argument = the default rule
  const prior = [e('aaaaaaaaaaaaaaaa', '2026-09-15', 1.0), e('bbbbbbbbbbbbbbbb', '2026-12-05', 1.1)];
  assert.equal(installmentState({ entries: prior, award: AWARD }), 'conflict');
});

test('first-ever rule: a student who soloed before the award is in conflict; the same logbook qualifies under "a solo flight"', () => {
  const prior = [e('aaaaaaaaaaaaaaaa', '2026-09-15', 1.0), e('bbbbbbbbbbbbbbbb', '2026-12-05', 1.1)];
  assert.equal(hasSoloBeforePeriod(prior, AWARD), true);
  assert.equal(installmentState({ entries: prior, award: AWARD, soloRule: 'first_ever_solo' }), 'conflict');
  assert.deepEqual(qualifyingEntriesForRule(prior, AWARD, 'first_ever_solo'), []);
  const r = entryQualifiesForRule(prior[1], prior, AWARD, 'first_ever_solo');
  assert.equal(r.ok, false); assert.equal(r.code, 'prior_solo_on_record');
  assert.equal(installmentState({ entries: prior, award: AWARD, soloRule: 'any_solo' }), 'awaiting_cfi');
  assert.deepEqual(qualifyingEntriesForRule(prior, AWARD, 'any_solo').map((x) => x.id), ['bbbbbbbbbbbbbbbb']);
  // a student with no earlier solo qualifies under both, on their earliest solo only under first-ever
  const fresh = [e('cccccccccccccccc', '2026-12-02', 0.9), e('dddddddddddddddd', '2026-12-09', 1.4), e('eeeeeeeeeeeeeeee', '2026-12-03', 0, { dual: 1.3 })];
  assert.deepEqual(qualifyingEntriesForRule(fresh, AWARD, 'first_ever_solo').map((x) => x.id), ['cccccccccccccccc']);
  assert.deepEqual(qualifyingEntriesForRule(fresh, AWARD, 'any_solo').map((x) => x.id), ['cccccccccccccccc', 'dddddddddddddddd']);
  // dual-only history is not a solo; a same-day second solo does not block the first
  assert.equal(hasEarlierSolo(fresh, fresh[0]), false);
  assert.equal(hasEarlierSolo([e('ffffffffffffffff', '2026-12-02', 1), e('0000000000000001', '2026-12-02', 1)], e('0000000000000001', '2026-12-02', 1)), false);
  // a solo with no usable date is NOT "earlier" any more: it is pending clarification (below)
  assert.equal(hasEarlierSolo([{ id: '9999999999999999', solo: 1 }, fresh[0]], fresh[0]), false);
});

test('half-cents round up: the installment is rounded half up to the cent, in integer math', () => {
  assert.equal(installmentCents(1, 5000), 1);     // 0.5 c -> 1 c
  assert.equal(installmentCents(5, 5000), 3);     // 2.5 c -> 3 c
  assert.equal(installmentCents(9, 5000), 5);     // 4.5 c -> 5 c
  assert.equal(installmentCents(10001, 5000), 5001); // 5000.5 c -> 5001 c
  assert.equal(installmentCents(10000, 5001), 5001);
  assert.equal(installmentCents(333, 3333), 111); // 110.9889 -> 111
  assert.equal(installmentCents(725050, 1250), 90631); // $7,250.50 x 12.5% = 906.3125 -> $906.31
  assert.equal(installmentCents(725050, 1251), 90704);  // 907.0 (907.03...) rounds to nearest, half up
  assert.equal(installmentCents(100001, 5000), 50001); // 50000.5 -> 50001 (not 50000)
});

test('invite codes: 100-bit, unguessable format, normalised, hashed (the code itself is never what is stored)', () => {
  const a = newInviteCode(), b = newInviteCode();
  assert.match(a, /^SCH(-[A-Z2-9]{5}){4}$/); assert.notEqual(a, b);
  const n = normalizeInviteCode(a);
  assert.match(n, /^[A-Z2-9]{20}$/);
  assert.equal(normalizeInviteCode(a.toLowerCase().replace(/-/g, ' ')), n); // case, spaces and hyphens are forgiven
  assert.equal(normalizeInviteCode(n), n);
  for (const bad of ['', 'SCH-AAAAA', 'I'.repeat(20), n + 'A', 'SCH-' + '0'.repeat(20), null, undefined, 42]) assert.equal(normalizeInviteCode(bad), null, String(bad));
  assert.match(hashInviteCode(n), /^[0-9a-f]{64}$/);
  assert.ok(!hashInviteCode(n).includes(n.toLowerCase()));
  assert.notEqual(hashInviteCode(n), hashInviteCode(normalizeInviteCode(b)));
  // 200 codes, no collisions
  assert.equal(new Set(Array.from({ length: 200 }, newInviteCode)).size, 200);
});

test('evidence commitment is reproducible and salted (shape for a later privacy-preserving proof)', () => {
  const ev = { v: 1, entry: { soloTenths: 12, id: 'bbbbbbbbbbbbbbbb', date: '2026-12-02' }, awardId: 'aw_0000000000000001' };
  assert.equal(canonicalJson(ev), canonicalJson({ awardId: 'aw_0000000000000001', entry: { date: '2026-12-02', id: 'bbbbbbbbbbbbbbbb', soloTenths: 12 }, v: 1 }));
  const salt = 'ab'.repeat(16);
  assert.match(evidenceCommitment(salt, ev), /^[0-9a-f]{64}$/);
  assert.equal(evidenceCommitment(salt, ev), evidenceCommitment(salt, JSON.parse(JSON.stringify(ev))));
  assert.notEqual(evidenceCommitment(salt, ev), evidenceCommitment('cd'.repeat(16), ev));
});

test('flag: PILOTLOG_ENABLE_SCHOLARSHIP is off unless exactly true/1', () => {
  assert.equal(scholarshipEnabled({}), false);
  for (const v of ['', '0', 'false', 'yes', 'on']) assert.equal(scholarshipEnabled({ PILOTLOG_ENABLE_SCHOLARSHIP: v }), false, v);
  for (const v of ['true', '1', ' TRUE ']) assert.equal(scholarshipEnabled({ PILOTLOG_ENABLE_SCHOLARSHIP: v }), true, v);
});

// ── Mission Map is unchanged and separate from the scholarship rule ──
const MISSION_MAP_SHA256_AT_CFB2453 = '3a95fc65ad1367b5b6430ab5eb0a25017447fb42786e9bd79727f27e2e29116b';

test('Mission Map unchanged: source identical to cfb2453; First Solo still = any entry with solo > 0 (any date)', () => {
  const src = fs.readFileSync(new URL('../pilotlog-cli/src/lib/replay/missionMap.mjs', import.meta.url));
  assert.equal(crypto.createHash('sha256').update(src).digest('hex'), MISSION_MAP_SHA256_AT_CFB2453,
    'missionMap.mjs changed; the scholarship work must not touch it');
  const first = (entries) => buildMissionMap(entries, {}, { asOf: '2027-01-15' }).items.find((i) => i.key === 'firstSolo');
  assert.deepEqual(first([]), { key: 'firstSolo', label: 'First Solo', status: 'locked', detail: 'No solo flights yet' });
  // A solo flight BEFORE an award period still completes Mission Map's First Solo (its behavior is untouched) ...
  const early = [e('aaaaaaaaaaaaaaaa', '2026-10-15', 1.0)];
  assert.deepEqual(first(early), { key: 'firstSolo', label: 'First Solo', status: 'complete', detail: 'Solo time logged' });
  // ... while the scholarship rule for an award starting later leaves the installment pending.
  assert.equal(installmentState({ entries: early, award: AWARD, soloRule: 'any_solo' }), 'pending');
});

test('scholarship code never imports Mission Map (the two milestone rules stay separate)', () => {
  for (const f of ['store.mjs', 'routes.mjs', 'pages.mjs', 'schema.mjs', 'seed.mjs', 'flag.mjs', 'roles.mjs']) {
    const s = fs.readFileSync(new URL('../pilotlog-cli/src/lib/scholarship/' + f, import.meta.url), 'utf8');
    assert.ok(!/missionMap/i.test(s.replace(/\/\*[\s\S]*?\*\//g, '')), f);
  }
  assert.ok(!/missionMap/i.test(fs.readFileSync(new URL('../public/js/scholarship/terms.js', import.meta.url), 'utf8')));
});

test('conflict and replaced states: conflict is first-ever only, lists only solos before the award, and clears when the record is corrected; replaced always wins', () => {
  const prior = [e('aaaaaaaaaaaaaaaa', '2026-09-15', 1.0), e('bbbbbbbbbbbbbbbb', '2026-12-05', 1.1), e('cccccccccccccccc', '2026-10-01', 0, { dual: 1.0 })];
  assert.deepEqual(conflictEntries(prior, AWARD, 'first_ever_solo').map((x) => x.id), ['aaaaaaaaaaaaaaaa']);
  assert.deepEqual(conflictEntries(prior, AWARD, 'any_solo'), [], 'no conflict under "a solo flight"');
  assert.equal(installmentState({ entries: prior, award: AWARD, soloRule: 'first_ever_solo' }), 'conflict');
  assert.equal(STATE_LABELS.conflict, "Doesn't meet this award's rule");
  // correcting the entry (solo -> 0) clears it, derived from the record each time
  const fixed = [e('aaaaaaaaaaaaaaaa', '2026-09-15', 0, { dual: 1.0 }), prior[1]];
  assert.deepEqual(conflictEntries(fixed, AWARD, 'first_ever_solo'), []);
  assert.equal(installmentState({ entries: fixed, award: AWARD, soloRule: 'first_ever_solo' }), 'awaiting_cfi');
  // an entry moved to inside the award period stops being a conflict
  assert.deepEqual(conflictEntries([e('aaaaaaaaaaaaaaaa', '2026-11-02', 1.0)], AWARD, 'first_ever_solo'), []);
  // a replaced award is replaced whatever the logbook says, and a confirmation can't coexist with it
  assert.equal(installmentState({ entries: prior, award: AWARD, soloRule: 'first_ever_solo', replaced: true }), 'replaced');
  assert.equal(installmentState({ entries: fixed, award: AWARD, soloRule: 'any_solo', replaced: true }), 'replaced');
  assert.equal(STATE_LABELS.replaced, "Replaced: can't become payable");
});

test('undated solos: pending clarification (first-ever only), never "earlier"; a confirmed dated conflict outranks them; dating resolves either way', () => {
  const U = { id: '9999999999999999', solo: 1.0 }; // no date
  const inPeriod = e('bbbbbbbbbbbbbbbb', '2026-12-05', 1.1);
  assert.deepEqual(undatedSoloEntries([U, inPeriod, e('cccccccccccccccc', '2026-12-01', 0, { dual: 1 })], 'first_ever_solo').map((x) => x.id), ['9999999999999999']);
  assert.deepEqual(undatedSoloEntries([U], 'any_solo'), []);
  assert.deepEqual(undatedSoloEntries([{ id: 'dddddddddddddddd', solo: 1, date: 'not a date' }], 'first_ever_solo').map((x) => x.id), ['dddddddddddddddd']);
  assert.deepEqual(undatedSoloEntries([{ id: 'dddddddddddddddd', solo: 0 }], 'first_ever_solo'), [], 'an undated dual flight is not a solo');
  assert.deepEqual(conflictEntries([U, inPeriod], AWARD, 'first_ever_solo'), [], 'undated is not a confirmed conflict');
  assert.equal(hasSoloBeforePeriod([U, inPeriod], AWARD), false);
  assert.equal(installmentState({ entries: [U, inPeriod], award: AWARD, soloRule: 'first_ever_solo' }), 'clarify');
  assert.equal(STATE_LABELS.clarify, 'Eligibility pending clarification');
  assert.equal(installmentState({ entries: [U, inPeriod], award: AWARD, soloRule: 'any_solo' }), 'awaiting_cfi');
  const q = entryQualifiesForRule(inPeriod, [U, inPeriod], AWARD, 'first_ever_solo');
  assert.equal(q.ok, false); assert.equal(q.code, 'solo_date_missing');
  // dated before the award: a confirmed conflict, and the conflict outranks a second, still-undated entry
  assert.equal(installmentState({ entries: [{ ...U, date: '2026-09-15' }, inPeriod], award: AWARD, soloRule: 'first_ever_solo' }), 'conflict');
  assert.equal(installmentState({ entries: [U, e('aaaaaaaaaaaaaaaa', '2026-09-15', 1.0), inPeriod], award: AWARD, soloRule: 'first_ever_solo' }), 'conflict');
  assert.equal(entryQualifiesForRule(inPeriod, [e('aaaaaaaaaaaaaaaa', '2026-09-15', 1.0), U, inPeriod], AWARD, 'first_ever_solo').code, 'prior_solo_on_record');
  // dated inside the period and the only solo: eligible
  assert.equal(installmentState({ entries: [{ ...U, date: '2026-12-05' }], award: AWARD, soloRule: 'first_ever_solo' }), 'awaiting_cfi');
  assert.equal(entryQualifiesForRule({ ...U, date: '2026-12-05' }, [{ ...U, date: '2026-12-05' }], AWARD, 'first_ever_solo').ok, true);
});

test('display money: whole dollars drop the cents, anything else keeps them ($1,000 vs $906.31), formatted from integer cents', () => {
  assert.equal(formatMoney(100000), '$1,000');
  assert.equal(formatMoney(90631), '$906.31');
  assert.equal(formatMoney(87500), '$875');
  assert.equal(formatMoney(500000), '$5,000');
  assert.equal(formatMoney(1), '$0.01');
  assert.equal(formatMoney(50), '$0.50');
  assert.equal(formatMoney(100000000), '$1,000,000');
  assert.equal(formatCents(100000), '$1,000.00', 'the two-decimal formatter is unchanged');
});

test('rule sentence: a full sentence matching the option the sponsor picked, with the configured percentage (20, 12.5, no trailing .0)', () => {
  assert.equal(ruleSentence('first_ever_solo', 2000), "The student's first-ever solo during the award period earns 20%.");
  assert.equal(ruleSentence('any_solo', 2000), 'A solo flight during the award period earns 20%.');
  assert.equal(ruleSentence('first_ever_solo', 1250), "The student's first-ever solo during the award period earns 12.5%.");
  assert.equal(ruleSentence('any_solo', 1250), 'A solo flight during the award period earns 12.5%.');
  assert.equal(ruleSentence('first_ever_solo', 1225), "The student's first-ever solo during the award period earns 12.25%.");
  assert.equal(ruleSentence(undefined, 3500), "The student's first-ever solo during the award period earns 35%.", 'no rule given = the default, first-ever');
});
