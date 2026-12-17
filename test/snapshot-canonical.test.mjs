/**
 * Tamper-evident backup — pure parts: canonical serialization + fingerprint, and the anchor adapters' safety rules.
 * No database. (Postgres + HTTP cases are in snapshot-backup.test.mjs.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { canonicalizeLogbook, canonicalJson, isCanonicalText, CANONICAL_FORMAT } from '../pilotlog-cli/src/lib/snapshots/canonical.mjs';
import { createFakeAnchorAdapter, assertAnchorAllowed, assertFingerprint, adapterFromEnv, AnchorRefusedError } from '../pilotlog-cli/src/lib/snapshots/anchor/adapter.mjs';
import { createMidnightTestnetAdapter, midnightConfigFromEnv } from '../pilotlog-cli/src/lib/snapshots/anchor/midnightAdapter.mjs';
import { snapshotBackupEnabled, midnightAnchorEnabled } from '../pilotlog-cli/src/lib/snapshots/flag.mjs';

const ON = { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'true', PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: 'true', NODE_ENV: 'test' };
const E1 = { id: 'a1b2c3d4e5f60708', date: '2026-09-02', aircraftId: 'N0000X', from: 'KXYZ', to: 'KXYZ', totalTime: 1.2, dual: 1.2, solo: 0,
  dayLandings: 4, nightLandings: 0, remarks: 'SAMPLE lesson', source: 'csv-import', importBatch: 'abcdefabcdef', unsigned: true, createdAt: '2026-12-01T10:00:00.000Z' };
const E2 = { id: 'b1b2c3d4e5f60708', date: '2026-09-09', aircraftId: 'N0001X', from: 'KXYZ', to: 'KQRS', totalTime: 1.6, xc: 1.6, dual: 1.6,
  tags: ['xc', 'dual'], remarks: 'SAMPLE xc', unsigned: true, createdAt: '2026-12-01T10:00:00.000Z' };
const sha = (t) => crypto.createHash('sha256').update(Buffer.from(t, 'utf8')).digest('hex');
const reorderKeys = (o) => Object.fromEntries(Object.entries(o).reverse());

test('flags default off; anchoring needs both flags; only "true"/"1" count', () => {
  assert.equal(snapshotBackupEnabled({}), false);
  assert.equal(midnightAnchorEnabled({}), false);
  assert.equal(midnightAnchorEnabled({ PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: 'true' }), false, 'anchor flag alone does nothing');
  assert.equal(snapshotBackupEnabled({ PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'yes' }), false);
  assert.equal(snapshotBackupEnabled({ PILOTLOG_ENABLE_SNAPSHOT_BACKUP: '1' }), true);
  assert.equal(midnightAnchorEnabled(ON), true);
});

test('canonical hashing is deterministic: same logbook -> same hash regardless of key order and storage order', () => {
  const a = canonicalizeLogbook([E1, E2]);
  const b = canonicalizeLogbook([reorderKeys(E2), reorderKeys(E1)]);
  const c = canonicalizeLogbook(JSON.parse(JSON.stringify([E1, E2])));
  assert.equal(a.canonicalJson, b.canonicalJson);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.fingerprint, c.fingerprint);
  assert.equal(a.fingerprint, sha(a.canonicalJson), 'fingerprint is plain SHA-256 of the canonical UTF-8 bytes');
  assert.match(a.fingerprint, /^[0-9a-f]{64}$/);
  assert.equal(a.entryCount, 2); assert.equal(a.entriesFrom, '2026-09-02'); assert.equal(a.entriesTo, '2026-09-09');
  assert.ok(a.canonicalJson.startsWith('{"entries":[{"aircraftId":"N0000X",'), a.canonicalJson.slice(0, 60));
  assert.ok(a.canonicalJson.endsWith('],"format":"' + CANONICAL_FORMAT + '"}'));
  assert.ok(!/\s(?=[":,{}\[\]])/.test(a.canonicalJson.replace(/"(?:[^"\\]|\\.)*"/g, '""')), 'no whitespace outside strings');
  assert.equal(isCanonicalText(a.canonicalJson), true);
  // pinned known-answer vector: changing the format must be a deliberate, documented version bump
  assert.equal(canonicalizeLogbook([]).canonicalJson, '{"entries":[],"format":"pilotlog.logbook-snapshot/v1"}');
  assert.equal(canonicalizeLogbook([]).fingerprint, sha('{"entries":[],"format":"pilotlog.logbook-snapshot/v1"}'));
});

test('numbers and dates are normalized (1.50 == 1.5, -0 == 0, offsets -> UTC); NaN/Infinity refused', () => {
  assert.equal(canonicalJson({ t: 1.50 }), canonicalJson({ t: 1.5 }));
  assert.equal(canonicalJson({ t: -0 }), '{"t":0}');
  assert.equal(canonicalJson({ t: 0.1 + 0.2 }), '{"t":0.3}');
  assert.equal(canonicalJson({ t: 2.0 }), '{"t":2}');
  assert.equal(canonicalJson({ at: '2026-05-01T09:30:00-06:00' }), '{"at":"2026-05-01T15:30:00.000Z"}');
  assert.equal(canonicalJson({ at: '2026-05-01T15:30:00Z' }), '{"at":"2026-05-01T15:30:00.000Z"}');
  assert.equal(canonicalJson({ d: '2026-05-01' }), '{"d":"2026-05-01"}', 'date-only kept');
  assert.equal(canonicalJson({ s: 'Cafe\u0301' }), canonicalJson({ s: 'Caf\u00e9' }), 'NFC');
  assert.equal(canonicalJson({ b: 1, a: undefined, c: null }), '{"b":1,"c":null}');
  assert.throws(() => canonicalJson({ t: NaN }), /finite/);
  assert.throws(() => canonicalJson({ t: Infinity }), /finite/);
});

test('any one-field change gives a different hash (every field of an entry, plus adding/removing an entry)', () => {
  const base = canonicalizeLogbook([E1, E2]).fingerprint;
  for (const k of Object.keys(E1)) {
    const v = E1[k];
    const changed = typeof v === 'number' ? v + 0.1 : typeof v === 'boolean' ? !v : typeof v === 'string' ? v + 'x' : v;
    const fp = canonicalizeLogbook([{ ...E1, [k]: changed }, E2]).fingerprint;
    assert.notEqual(fp, base, 'changing ' + k);
  }
  assert.notEqual(canonicalizeLogbook([{ ...E2, tags: ['dual', 'xc'] }, E1]).fingerprint, base, 'array order inside an entry matters');
  assert.notEqual(canonicalizeLogbook([{ ...E1, extra: null }, E2]).fingerprint, base, 'added key');
  assert.notEqual(canonicalizeLogbook([E1]).fingerprint, base, 'removed entry');
  assert.notEqual(canonicalizeLogbook([E1, E2, E2]).fingerprint, base, 'duplicated entry');
  assert.notEqual(canonicalizeLogbook([{ ...E1, totalTime: 1.3 }, E2]).fingerprint, base, 'a tenth of an hour');
});

test('isCanonicalText rejects altered or re-formatted text', () => {
  const { canonicalJson: t } = canonicalizeLogbook([E1]);
  assert.equal(isCanonicalText(t), true);
  assert.equal(isCanonicalText(JSON.stringify(JSON.parse(t), null, 2)), false, 'pretty-printed');
  assert.equal(isCanonicalText(t.replace('"totalTime":1.2', '"totalTime":1.20')), false);
  assert.equal(isCanonicalText('not json'), false);
});

test('fake adapter: deterministic receipt; refuses production and flag-off; accepts only a 64-hex fingerprint', async () => {
  const fp = canonicalizeLogbook([E1]).fingerprint;
  const a = createFakeAnchorAdapter({ env: ON, clock: () => new Date('2026-12-01T00:00:00Z') });
  const b = createFakeAnchorAdapter({ env: ON, clock: () => new Date('2026-12-01T00:00:00Z') });
  const ra = await a.anchor(fp), rb = await b.anchor(fp);
  assert.deepEqual(ra, rb);
  assert.match(ra.txId, /^[0-9a-f]{64}$/);
  for (const bad of [{ entries: [E1] }, 'ABCDEF', fp.toUpperCase(), fp + '0', JSON.stringify(E1)]) {
    await assert.rejects(() => a.anchor(bad), /fingerprint/);
  }
  await assert.rejects(() => createFakeAnchorAdapter({ env: { ...ON, NODE_ENV: 'production' } }).anchor(fp), AnchorRefusedError);
  await assert.rejects(() => createFakeAnchorAdapter({ env: { ...ON, PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: 'false' } }).anchor(fp), AnchorRefusedError);
  assert.throws(() => assertAnchorAllowed({ ...ON, NODE_ENV: 'Production' }), AnchorRefusedError);
  assert.throws(() => assertFingerprint(null), TypeError);
  assert.equal(await adapterFromEnv({ PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'true' }), null, 'anchoring off: no adapter at all');
  await assert.rejects(() => adapterFromEnv({ ...ON, NODE_ENV: 'production', PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER: 'fake' }), AnchorRefusedError);
});

test('Midnight adapter: refuses production, flag off, mainnet, and a public testnet without a configured wallet; passes only the fingerprint', async () => {
  assert.throws(() => createMidnightTestnetAdapter({ env: { ...ON, NODE_ENV: 'production' } }), AnchorRefusedError);
  assert.throws(() => createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: '' } }), AnchorRefusedError);
  assert.throws(() => createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_MIDNIGHT_NETWORK: 'mainnet' } }), /test networks only/);
  assert.throws(() => createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_MIDNIGHT_NETWORK: 'preview' } }), /PILOTLOG_MIDNIGHT_SEED_FILE/);
  assert.equal(midnightConfigFromEnv(ON).network, 'undeployed');
  const seen = [];
  const env = { ...ON };
  const ad = createMidnightTestnetAdapter({ env, loader: async () => ({ createAnchorClient: () => ({ anchorFingerprint: async (...args) => { seen.push(args); return { network: 'midnight-undeployed', txId: 'tx', anchoredAt: new Date().toISOString() }; } }) }) });
  const fp = canonicalizeLogbook([E1]).fingerprint;
  await ad.anchor(fp);
  assert.deepEqual(seen, [[fp]], 'the SDK client receives exactly one argument: the fingerprint');
  await assert.rejects(() => ad.anchor({ fp, entries: [E1] }), /fingerprint/);
  env.NODE_ENV = 'production';
  await assert.rejects(() => ad.anchor(fp), AnchorRefusedError, 'checked again on every call');
  assert.equal(seen.length, 1);
});

test('Midnight adapter: every attempt is bounded by PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS; a slow first sync is kept, a stuck connection is reset', async () => {
  // The adapter's timers are unref'd (they must not keep a server alive); keep the loop alive for this test (Node 20).
  const keepAlive = setInterval(() => {}, 1000);
  try {
  const fp = canonicalizeLogbook([E1]).fingerprint;
  assert.equal(midnightConfigFromEnv(ON).attemptTimeoutMs, 600000, 'default: 10 minutes per attempt');
  assert.equal(midnightConfigFromEnv(ON).connectTimeoutMs, 3600000, 'default: keep a syncing connection up to 1 hour');
  // regression (Preview run): the wallet-sync deadline handed to midnight-anchor follows the connect timeout, not a fixed 15 min
  assert.equal(midnightConfigFromEnv(ON).syncTimeoutMs, 3600000);
  assert.equal(midnightConfigFromEnv({ ...ON, PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS: '7200000' }).syncTimeoutMs, 7200000);
  let passed = null;
  const probe = createMidnightTestnetAdapter({ env: { ...ON }, loader: async () => ({ createAnchorClient: async (cfg) => { passed = cfg.syncTimeoutMs; return { anchorFingerprint: async () => ({ txId: 'tx' }) }; } }) });
  await probe.anchor(fp);
  assert.equal(passed, 3600000, 'createAnchorClient receives syncTimeoutMs');
  // 1) still connecting (e.g. a long first wallet sync): the attempt fails, but the same connection is reused next time
  let loads = 0; const signals = [];
  const slow = createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS: '1000' },
    loader: async () => { loads += 1; return { createAnchorClient: (cfg) => { signals.push(cfg.signal); return new Promise(() => {}); } }; } });
  await assert.rejects(() => slow.anchor(fp), /timed out while connecting; still syncing/);
  await assert.rejects(() => slow.anchor(fp), /still syncing/);
  assert.equal(loads, 1); assert.equal(signals[0].aborted, false);
  // 2) connecting for longer than PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS (Midnight down): reset and aborted; next try reconnects
  loads = 0; signals.length = 0;
  const dead = createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS: '1000', PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS: '1000' },
    loader: async () => { loads += 1; return { createAnchorClient: (cfg) => { signals.push(cfg.signal); return new Promise(() => {}); } }; } });
  await assert.rejects(() => dead.anchor(fp), /connection reset/);
  assert.equal(signals[0].aborted, true, 'the stuck connection is aborted (anchor.mjs stops its wallet)');
  await assert.rejects(() => dead.anchor(fp), /connection reset/);
  assert.equal(loads, 2);
  // 3) connected, but the transaction hangs: the client is closed and the next attempt reconnects
  loads = 0; let closed = 0;
  const hung = createMidnightTestnetAdapter({ env: { ...ON, PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS: '1000' },
    loader: async () => { loads += 1; return { createAnchorClient: async () => ({ anchorFingerprint: () => new Promise(() => {}), close: async () => { closed += 1; } }) }; } });
  await assert.rejects(() => hung.anchor(fp), /\(attempt timed out\)/);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(closed, 1);
  await assert.rejects(() => hung.anchor(fp), /attempt timed out/);
  assert.equal(loads, 2);
  } finally { clearInterval(keepAlive); }
});
