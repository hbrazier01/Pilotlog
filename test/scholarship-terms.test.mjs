/**
 * Scholarship prototype — pure parts (no database): installment math from the terms, the first-solo rule,
 * the derived installment state, and proof that Mission Map is unchanged and separate.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  parseDollarsToCents, parsePercentToBp, installmentCents, formatCents, formatBp, entryQualifies, qualifyingEntries,
  installmentState, soloTenths, STATE_LABELS,
} from '../public/js/scholarship/terms.js';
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
  assert.equal(installmentState({ entries: before, award: AWARD }), 'pending');
  const inside = [...before, e('bbbbbbbbbbbbbbbb', '2026-12-02', 0.8)];
  assert.equal(installmentState({ entries: inside, award: AWARD }), 'awaiting_cfi');
  assert.deepEqual(qualifyingEntries(inside, AWARD).map((x) => x.id), ['bbbbbbbbbbbbbbbb']);
  assert.equal(installmentState({ entries: [], award: AWARD, confirmation: { id: 'in_x' } }), 'payable');
  assert.equal(STATE_LABELS.awaiting_cfi, 'Awaiting CFI confirmation');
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
  assert.equal(installmentState({ entries: early, award: AWARD }), 'pending');
});

test('scholarship code never imports Mission Map (the two milestone rules stay separate)', () => {
  for (const f of ['store.mjs', 'routes.mjs', 'pages.mjs', 'schema.mjs', 'seed.mjs', 'flag.mjs']) {
    const s = fs.readFileSync(new URL('../pilotlog-cli/src/lib/scholarship/' + f, import.meta.url), 'utf8');
    assert.ok(!/missionMap/i.test(s.replace(/\/\*[\s\S]*?\*\//g, '')), f);
  }
  assert.ok(!/missionMap/i.test(fs.readFileSync(new URL('../public/js/scholarship/terms.js', import.meta.url), 'utf8')));
});
