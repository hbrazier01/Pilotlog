/**
 * Ramp Mode (offline-first flight capture): canonical form, validation, and the server-side reconciliation logic —
 * idempotency, conflicts, integrity seals, batch limits, concurrency, and the unsigned-only invariant.
 * Synthetic data only (N123AB-style tails, KXYZ-style airports).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalRampString, normalizeRampFlight, rampDigest, validateRampFlight, RAMP_FORMAT } from '../pilotlog-cli/src/lib/ramp/canonical.mjs';
import { planRampBatch, syncRampBatch, buildRampEntry, withStudentLock, RAMP_MAX_BATCH, RAMP_SOURCE, LOGBOOK_MAX_ENTRIES } from '../pilotlog-cli/src/lib/ramp/service.mjs';
import { createStudentData } from '../pilotlog-cli/src/lib/accounts/studentData.mjs';
import { memoryStore } from './helpers/ramp-harness.mjs';

const FLIGHT = { date: '2026-11-13', aircraftIdent: 'n123ab', aircraftType: 'c172', from: 'kxyz', to: 'kabc', total: '1.6', dual: 1.6, xc: 1.6, dayLandings: '2', remarks: ' pattern + XC ' };
const ID = 'a1b2c3d4-0000-4000-8000-000000000001';
const NOW = () => new Date('2026-11-30T18:00:00Z');
const mk = async (id = ID, flight = FLIGHT, extra = {}) => ({ clientEntryId: id, format: RAMP_FORMAT, sha256: await rampDigest(id, flight), capturedAt: '2026-11-30T17:59:00.000Z', flight, ...extra });
const student = { id: 'stu-test-0001' };
const mkData = () => createStudentData(memoryStore());

test('canonical: normalizes case/whitespace/precision and sorts keys; digest = sha256 of the canonical string', async () => {
  const n = normalizeRampFlight(FLIGHT);
  assert.equal(n.aircraftIdent, 'N123AB'); assert.equal(n.from, 'KXYZ'); assert.equal(n.total, 1.6); assert.equal(n.remarks, 'pattern + XC'); assert.equal(n.dayLandings, 2);
  assert.deepEqual(Object.keys(n), [...Object.keys(n)].sort());
  const s = canonicalRampString(ID, FLIGHT);
  assert.equal(await rampDigest(ID, FLIGHT), createHash('sha256').update(s).digest('hex'), 'WebCrypto digest matches node:crypto');
  assert.equal(canonicalRampString(ID, { ...FLIGHT, total: 1.60000001 }), s, 'float noise does not change the seal');
  assert.notEqual(canonicalRampString(ID, { ...FLIGHT, total: 1.7 }), s);
  assert.notEqual(canonicalRampString('other-id-123', FLIGHT), s, 'the seal binds the entry id');
  assert.deepEqual(Object.keys(normalizeRampFlight(null)).length, 13, 'garbage input still yields the fixed field set');
});

test('validate: catches the usual ramp-entry mistakes, including non-numeric hours', () => {
  assert.deepEqual(validateRampFlight(FLIGHT, { today: NOW() }), []);
  const fields = (f) => validateRampFlight(f, { today: NOW() }).map((i) => i.field).sort();
  assert.deepEqual(fields({ ...FLIGHT, total: 0 }), ['dual', 'total', 'xc']);
  assert.deepEqual(fields({ ...FLIGHT, dual: 2.0 }), ['dual']);
  assert.deepEqual(fields({ ...FLIGHT, date: '2027-01-05' }), ['date']);
  assert.deepEqual(fields({ ...FLIGHT, date: '11/13/2026' }), ['date']);
  assert.deepEqual(fields({ ...FLIGHT, from: 'denver' }), ['from']);
  assert.deepEqual(fields({ ...FLIGHT, aircraftIdent: '' }), ['aircraftIdent']);
  assert.deepEqual(fields({ ...FLIGHT, total: 30, dual: 1, xc: 1 }), ['total']);
  assert.deepEqual(fields({ ...FLIGHT, pic: 'abc' }), ['pic'], 'NaN hours are rejected, not sealed as null');
  assert.deepEqual(fields({ ...FLIGHT, dayLandings: 'x' }), ['dayLandings']);
  assert.deepEqual(fields({ ...FLIGHT, aircraftType: 'X'.repeat(11) }), ['aircraftType']);
  assert.deepEqual(fields({ ...FLIGHT, night: -1 }), ['night']);
});

test('plan: accepts once and builds an UNSIGNED ramp-offline logbook entry; retry = duplicate; changed contents = conflict', async () => {
  const e = await mk();
  let p = await planRampBatch([], [e], { now: NOW });
  assert.deepEqual(p.results, [{ clientEntryId: ID, status: 'accepted' }]);
  assert.equal(p.additions.length, 1);
  const [row] = p.additions;
  assert.equal(row.source, RAMP_SOURCE); assert.equal(row.unsigned, true);
  assert.equal(row.aircraftId, 'N123AB'); assert.equal(row.totalTime, 1.6); assert.equal(row.dual, 1.6); assert.equal(row.solo, 0); assert.equal(row.xc, 1.6);
  assert.equal(row.from, 'KXYZ'); assert.equal(row.to, 'KABC'); assert.equal(row.dayLandings, 2); assert.equal(row.remarks, 'pattern + XC');
  assert.match(row.id, /^[0-9a-f]{16}$/, 'ordinary logbook entry id');
  assert.deepEqual(row.ramp, { clientEntryId: ID, sha256: e.sha256, aircraftType: 'C172', capturedAt: '2026-11-30T17:59:00.000Z', receivedAt: '2026-11-30T18:00:00.000Z' });

  p = await planRampBatch([row], [e], { now: NOW });
  assert.deepEqual(p.results, [{ clientEntryId: ID, status: 'duplicate' }]); assert.equal(p.additions.length, 0, 'no double-logged hours');
  const changed = await mk(ID, { ...FLIGHT, total: 2.0, dual: 2.0, xc: 2.0 });
  p = await planRampBatch([row], [changed], { now: NOW });
  assert.equal(p.results[0].status, 'conflict'); assert.equal(p.additions.length, 0);
});

test('unsigned-only: no signature, endorsement, instructor or source can be smuggled in via the payload', async () => {
  const forged = {
    ...(await mk()),
    source: 'debrief', unsigned: false, cfiSigned: true, signed: true, signature: 'x', instructor: 'Someone', endorsement: '61.109', confirmed: true,
    flight: { ...FLIGHT, signed: true, cfiSigned: true, signature: 'x', instructor: 'Someone', source: 'csv-import', unsigned: false, endorsement: 'solo', id: 'deadbeefdeadbeef' },
  };
  forged.sha256 = await rampDigest(ID, forged.flight); // extra flight keys are not part of the canonical form
  const { additions } = await planRampBatch([], [forged], { now: NOW });
  assert.equal(additions.length, 1);
  const [e] = additions;
  assert.equal(e.source, 'ramp-offline'); assert.equal(e.unsigned, true);
  assert.notEqual(e.id, 'deadbeefdeadbeef');
  const keys = Object.keys(e).sort();
  assert.deepEqual(keys, ['aircraftId', 'createdAt', 'date', 'dayLandings', 'dual', 'from', 'id', 'night', 'nightLandings', 'pic', 'ramp', 'remarks', 'solo', 'source', 'to', 'totalTime', 'unsigned', 'xc'],
    'only allow-listed fields exist on the stored entry');
  assert.ok(!JSON.stringify(e).match(/signature|instructor|endorse|cfiSigned|"signed"|debrief/i));
  assert.deepEqual(Object.keys(e.ramp).sort(), ['aircraftType', 'capturedAt', 'clientEntryId', 'receivedAt', 'sha256']);
  const direct = buildRampEntry({ clientEntryId: ID, sha256: 'x', capturedAt: 'not a date', flight: FLIGHT }, { now: NOW() });
  assert.equal(direct.ramp.capturedAt, '', 'a bogus capturedAt is dropped'); assert.equal(direct.unsigned, true);
});

test('plan: integrity check rejects tampered contents and forged digests', async () => {
  const e = await mk();
  const tampered = { ...e, flight: { ...e.flight, total: 9.9, dual: 9.9, xc: 9.9 } };
  const forged = { ...e, clientEntryId: 'b1b2c3d4-0000-4000-8000-000000000002' };
  const p = await planRampBatch([], [tampered, forged, { ...e, sha256: '0'.repeat(64) }, { ...e, sha256: undefined }], { now: NOW });
  assert.deepEqual(p.results.map((x) => x.status), ['rejected', 'rejected', 'rejected', 'rejected']);
  assert.ok(p.results.every((x) => /sha256 mismatch/.test(x.reason)));
  assert.equal(p.additions.length, 0);
});

test('plan: a bad entry does not block good ones; same id twice in one batch is stored once; shape and size limits', async () => {
  const good = await mk('c1b2c3d4-0000-4000-8000-000000000003');
  const invalid = await mk('d1b2c3d4-0000-4000-8000-000000000004', { ...FLIGHT, dual: 5 });
  const p = await planRampBatch([], [invalid, { ...good, format: 2 }, { ...good, clientEntryId: 'x' }, null, good, good], { now: NOW });
  assert.deepEqual(p.results.map((x) => x.status), ['rejected', 'rejected', 'rejected', 'rejected', 'accepted', 'duplicate']);
  assert.equal(p.additions.length, 1);
  await assert.rejects(planRampBatch([], 'nope'), (e) => e.status === 400);
  await assert.rejects(planRampBatch([], Array(RAMP_MAX_BATCH + 1).fill(good)), (e) => e.status === 413);
  assert.deepEqual((await planRampBatch([], [])).results, []);
});

test('plan: ids are matched only against ramp entries, and a full logbook rejects instead of dropping', async () => {
  const e = await mk();
  const lookalike = { id: '0123456789abcdef', source: 'csv-import', ramp: { clientEntryId: ID, sha256: e.sha256 } };
  assert.equal((await planRampBatch([lookalike], [e], { now: NOW })).results[0].status, 'accepted', 'only source=ramp-offline entries count as the same flight');
  const full = Array.from({ length: LOGBOOK_MAX_ENTRIES }, (_, i) => ({ id: String(i) }));
  const p = await planRampBatch(full, [e], { now: NOW });
  assert.deepEqual(p.results, [{ clientEntryId: ID, status: 'rejected', reason: 'logbook is full' }]); assert.equal(p.additions.length, 0);
});

test('sync: persists to the student logbook once; resend after a lost response is a duplicate; other students are isolated', async () => {
  const data = mkData();
  const e = await mk();
  const r1 = await syncRampBatch(data, student, [e], { now: NOW });
  assert.equal(r1.unsigned, true); assert.equal(r1.results[0].status, 'accepted');
  const r2 = await syncRampBatch(data, student, [e], { now: NOW });
  assert.equal(r2.results[0].status, 'duplicate');
  assert.equal((await data.entries(student)).length, 1);
  const other = { id: 'stu-test-0002' };
  assert.equal((await syncRampBatch(data, other, [e], { now: NOW })).results[0].status, 'accepted', 'entry ids are scoped per student');
  assert.equal((await data.entries(student)).length, 1); assert.equal((await data.entries(other)).length, 1);
  await assert.rejects(syncRampBatch(data, null, [e]), (err) => err.status === 401);
  assert.equal((await syncRampBatch(data, student, [], { now: NOW })).results.length, 0);
});

test('sync: existing logbook entries are preserved and the new entry is appended', async () => {
  const data = mkData();
  const manual = { id: 'aaaaaaaaaaaaaaaa', date: '2026-10-01', totalTime: 1, dual: 1, solo: 0, from: 'KXYZ', to: 'KXYZ', createdAt: '2026-10-01T00:00:00.000Z' };
  await data.saveEntries(student, [manual]);
  await syncRampBatch(data, student, [await mk()], { now: NOW });
  const all = await data.entries(student);
  assert.equal(all.length, 2); assert.deepEqual(all[0], manual); assert.equal(all[1].source, 'ramp-offline');
});

test('sync: concurrent syncs of the same and of different entries never lose or double-log a flight (slow store)', async () => {
  const base = memoryStore();
  const slow = { ...base, async get(...a) { await new Promise((r) => setTimeout(r, 15)); return base.get(...a); }, async put(...a) { await new Promise((r) => setTimeout(r, 15)); return base.put(...a); } };
  const data = createStudentData(slow);
  const ids = [1, 2, 3, 4, 5, 6].map((n) => `e1b2c3d4-0000-4000-8000-00000000010${n}`);
  const entries = await Promise.all(ids.map((id) => mk(id)));
  const jobs = [
    ...[0, 1, 2, 3].map(() => syncRampBatch(data, student, [entries[0]], { now: NOW })), // same flight, four racing retries
    ...entries.slice(1).map((e) => syncRampBatch(data, student, [e], { now: NOW })),     // five different flights racing
  ];
  const out = await Promise.all(jobs);
  assert.deepEqual(out.slice(0, 4).map((r) => r.results[0].status).sort(), ['accepted', 'duplicate', 'duplicate', 'duplicate']);
  const stored = await data.entries(student);
  assert.equal(stored.length, 6, 'every distinct flight landed exactly once');
  assert.deepEqual(stored.map((e) => e.ramp.clientEntryId).sort(), [...ids].sort());
});

test('withStudentLock: serializes per student, runs different students in parallel, and survives a failing job', async () => {
  const order = [];
  const job = (label, ms, fail = false) => withStudentLock('lock-a', async () => { order.push(`${label}:start`); await new Promise((r) => setTimeout(r, ms)); order.push(`${label}:end`); if (fail) throw new Error('boom'); return label; });
  const p1 = job('one', 20, true); const p2 = job('two', 5);
  await assert.rejects(p1, /boom/); assert.equal(await p2, 'two');
  assert.deepEqual(order, ['one:start', 'one:end', 'two:start', 'two:end']);
  const par = [];
  await Promise.all(['x', 'y'].map((id) => withStudentLock(`lock-${id}`, async () => { par.push(`${id}:start`); await new Promise((r) => setTimeout(r, 15)); par.push(`${id}:end`); })));
  assert.deepEqual(par.slice(0, 2), ['x:start', 'y:start']);
});
