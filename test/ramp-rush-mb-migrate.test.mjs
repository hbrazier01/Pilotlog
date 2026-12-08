import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateLiveBest, scopeOf, LIVE_PREFIX, MB_PREFIX } from '../public/js/ramprush-mb/migrate.js';

// Storage double that records every mutation, so "read-only on the live key" is asserted, not assumed.
function store(init = {}) {
  const m = new Map(Object.entries(init)); const log = [];
  return {
    log, m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { log.push(['set', k]); m.set(k, String(v)); },
    removeItem: (k) => { log.push(['remove', k]); m.delete(k); },
    clear: () => { log.push(['clear']); m.clear(); },
  };
}
const LIVE = { best: { score: 1420, rank: 'Ramp Captain', onTime: 18, at: '2026-12-01', demo: false },
  recent: [{ score: 1420, rank: 'Ramp Captain', onTime: 18, at: '2026-12-01', demo: false }, { score: 900, rank: 'Lead', onTime: 11, at: '2026-11-30', demo: false }] };

test('carries best + recent from the live key into the empty preview key', () => {
  const s = store({ [LIVE_PREFIX + 'local']: JSON.stringify(LIVE) });
  assert.deepEqual(migrateLiveBest(s, 'local'), { migrated: true, reason: 'migrated' });
  const mb = JSON.parse(s.getItem(MB_PREFIX + 'local'));
  assert.equal(mb.best.score, 1420); assert.equal(mb.best.rank, 'Ramp Captain'); assert.equal(mb.best.onTime, 18);
  assert.equal(mb.best.carried, true);
  assert.deepEqual(mb.recent.map((r) => r.score), [1420, 900]);
});

test('read-only on the live key: never written, rewritten or removed (byte-identical afterwards)', () => {
  const raw = JSON.stringify(LIVE);
  const s = store({ [LIVE_PREFIX + 'local']: raw });
  migrateLiveBest(s, 'local');
  assert.equal(s.getItem(LIVE_PREFIX + 'local'), raw);
  assert.deepEqual(s.log, [['set', MB_PREFIX + 'local']], 'the only mutation is one write to the preview key');
});

test('idempotent and never overwrites: a second load or an existing preview store is left alone', () => {
  const s = store({ [LIVE_PREFIX + 'local']: JSON.stringify(LIVE) });
  migrateLiveBest(s, 'local');
  const first = s.getItem(MB_PREFIX + 'local'); s.log.length = 0;
  assert.deepEqual(migrateLiveBest(s, 'local'), { migrated: false, reason: 'preview-key-exists' });
  assert.equal(s.getItem(MB_PREFIX + 'local'), first); assert.equal(s.log.length, 0);
  const own = JSON.stringify({ best: { score: 5, rank: 'Trainee', onTime: 1, at: '', demo: false }, recent: [] });
  const s2 = store({ [LIVE_PREFIX + 'local']: JSON.stringify(LIVE), [MB_PREFIX + 'local']: own });
  assert.equal(migrateLiveBest(s2, 'local').migrated, false);
  assert.equal(s2.getItem(MB_PREFIX + 'local'), own);
});

test('no live record, or a malformed one: nothing is written', () => {
  for (const [live, reason] of [[undefined, 'no-live-record'], ['not json{', 'invalid-live-record'], ['null', 'invalid-live-record'], ['42', 'invalid-live-record'],
    [JSON.stringify({ best: 'x', recent: 'y' }), 'invalid-live-record'], [JSON.stringify({ best: { score: 'NaN' } }), 'invalid-live-record']]) {
    const s = store(live === undefined ? {} : { [LIVE_PREFIX + 'local']: live });
    assert.deepEqual(migrateLiveBest(s, 'local'), { migrated: false, reason });
    assert.equal(s.getItem(MB_PREFIX + 'local'), null); assert.deepEqual(s.log, []);
  }
});

test('sanitises: drops junk entries, clamps strings, caps recent at 10, no foreign fields carried', () => {
  const junk = { best: { score: 77.9, rank: 'R'.repeat(99), onTime: 'x', at: '2026-12-01T00:00:00Z', demo: true, evil: '<img onerror=1>' },
    recent: [null, 5, { score: 'a' }, ...Array.from({ length: 14 }, (_, i) => ({ score: i, rank: 'x', onTime: i, at: '', demo: false }))] };
  const s = store({ [LIVE_PREFIX + 'local']: JSON.stringify(junk) });
  assert.equal(migrateLiveBest(s, 'local').migrated, true);
  const mb = JSON.parse(s.getItem(MB_PREFIX + 'local'));
  assert.equal(mb.best.score, 77); assert.equal(mb.best.rank.length, 24); assert.equal(mb.best.onTime, 0);
  assert.equal(mb.best.at, '2026-12-01'); assert.equal(mb.best.demo, false); assert.ok(!('evil' in mb.best));
  assert.equal(mb.recent.length, 10);
});

test('scope: uses the same scope rule as the live page; other scopes are untouched', () => {
  assert.equal(scopeOf({ scope: 'abc123' }), 'abc123'); assert.equal(scopeOf({ scope: 'Bad Scope!' }), 'local'); assert.equal(scopeOf(null), 'local');
  const s = store({ [LIVE_PREFIX + 'abc']: JSON.stringify(LIVE), [LIVE_PREFIX + 'other']: JSON.stringify(LIVE) });
  migrateLiveBest(s, 'abc');
  assert.notEqual(s.getItem(MB_PREFIX + 'abc'), null); assert.equal(s.getItem(MB_PREFIX + 'other'), null);
});

test('storage that throws (blocked cookies / quota) is swallowed, never thrown into page load', () => {
  const boom = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual(migrateLiveBest(boom, 'local'), { migrated: false, reason: 'storage-unavailable' });
  const full = store({ [LIVE_PREFIX + 'local']: JSON.stringify(LIVE) }); full.setItem = () => { throw new Error('QuotaExceeded'); };
  assert.equal(migrateLiveBest(full, 'local').migrated, false);
});

test('the live game and the preview shell agree on the live key and shape (drift guard)', async () => {
  const fs = await import('node:fs');
  const live = fs.readFileSync('public/js/ramprush/game.js', 'utf8');
  assert.ok(live.includes("'pilotlog.ramprush.v1.'"), 'live storage key prefix unchanged');
  const shellSrc = fs.readFileSync('public/js/ramprush-mb/shell.js', 'utf8');
  assert.ok(shellSrc.includes('migrateLiveBest(localStorage, SCOPE)'));
  assert.ok(!/removeItem|localStorage\.clear|ramprush\.v1/.test(shellSrc), 'shell never touches or names the live key');
});
