/**
 * Ramp Mode over HTTP: page, service worker, manifest and static assets (200, headers, strict CSP), the status and sync
 * endpoints, the auth boundary (signed in = syncs to that student's own logbook; signed out / demo / accounts-off = local only),
 * the unsigned-only invariant end to end, the kill switch, and that no other route changed. A Postgres run (real sessions and
 * student_docs) needs PILOTLOG_TEST_DATABASE_URL.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { RAMP_CSP, rampModeEnabled } from '../pilotlog-cli/src/lib/ramp/routes.mjs';
import { rampDigest, RAMP_FORMAT } from '../pilotlog-cli/src/lib/ramp/canonical.mjs';
import { RAMP_MAX_BATCH } from '../pilotlog-cli/src/lib/ramp/service.mjs';
import { startRampApp, memStudent } from './helpers/ramp-harness.mjs';

const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const SYNC = '/api/v2/ramp/sync';
const STATUS = '/api/v2/ramp/status';
const FLIGHT = { date: '2026-11-13', aircraftIdent: 'N123AB', aircraftType: 'C172', from: 'KXYZ', to: 'KABC', total: 1.6, dual: 1.6, pic: 0, xc: 1.6, night: 0, dayLandings: 2, nightLandings: 0, remarks: 'Dual XC' };
const idn = (n) => `f1b2c3d4-0000-4000-8000-${String(n).padStart(12, '0')}`;
const mk = async (n = 1, flight = FLIGHT) => ({ clientEntryId: idn(n), format: RAMP_FORMAT, sha256: await rampDigest(idn(n), flight), capturedAt: '2026-11-30T17:00:00.000Z', flight });

function assertStrictMarkup(html) {
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) { assert.match(attrs, /\bsrc="/, `inline script: ${attrs}`); assert.equal(body.trim(), '', 'script tags are empty (external only)'); }
  assert.ok(!/<style\b/i.test(html), 'no inline <style>');
  assert.ok(!/\sstyle\s*=/i.test(html), 'no style attributes');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'no inline event handlers');
  assert.ok(!/javascript:/i.test(html), 'no javascript: URLs');
}

test('ramp: the CSP is strict and rampModeEnabled is on by default with an explicit kill switch', () => {
  assert.match(RAMP_CSP, /default-src 'none'/); assert.match(RAMP_CSP, /script-src 'self'(;|$)/); assert.match(RAMP_CSP, /style-src 'self'(;|$)/);
  assert.match(RAMP_CSP, /worker-src 'self'/); assert.match(RAMP_CSP, /manifest-src 'self'/); assert.match(RAMP_CSP, /frame-ancestors 'none'/);
  assert.doesNotMatch(RAMP_CSP, /unsafe-|\*|https?:/);
  assert.equal(rampModeEnabled({}), true); assert.equal(rampModeEnabled({ PILOTLOG_RAMP_MODE: 'true' }), true);
  for (const v of ['false', 'FALSE', '0', 'off', 'no', 'disabled', ' off ']) assert.equal(rampModeEnabled({ PILOTLOG_RAMP_MODE: v }), false, v);
});

test('ramp page, worker, manifest and assets: HTTP 200 with strict CSP, nosniff, right types, signed out / demo / signed in / accounts off', async () => {
  for (const mode of ['memory', 'legacy']) {
    const s = await startRampApp({ mode });
    try {
      const A = memStudent();
      for (const [label, p, who] of [['signed out', '/ramp/', null], ['demo', '/ramp/?demo=1', null], ['signed in', '/ramp/', mode === 'memory' ? A : null]]) {
        const r = await s.call('GET', p, { who });
        assert.equal(r.status, 200, `${mode} ${label}`);
        assert.equal(r.headers.get('content-security-policy'), RAMP_CSP);
        assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
        assert.equal(r.headers.get('cache-control'), 'no-cache');
        assert.match(r.headers.get('content-type'), /^text\/html/);
        const html = await r.text();
        assertStrictMarkup(html);
        assert.match(html, /<link rel="manifest" href="\/ramp\/manifest\.webmanifest">/);
        assert.match(html, /<script type="module" src="\/ramp\/js\/app\.js">/);
        assert.match(html, /unsigned/i); assert.match(html, /N123AB/); assert.match(html, /id="lamp-net"/); assert.match(html, /id="lamp-acct"/);
      }
      const types = { '/ramp/sw.js': /javascript/, '/ramp/manifest.webmanifest': /manifest\+json/, '/ramp/icon.svg': /svg/, '/ramp/ramp.css': /css/, '/ramp/js/app.js': /javascript/, '/ramp/js/outbox.js': /javascript/, '/ramp/js/canonical.js': /javascript/ };
      for (const [p, re] of Object.entries(types)) {
        const r = await s.call('GET', p); assert.equal(r.status, 200, p);
        assert.equal(r.headers.get('content-security-policy'), RAMP_CSP, p); assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
        assert.match(r.headers.get('content-type'), re, p);
      }
      const sw = await s.call('GET', '/ramp/sw.js');
      assert.equal(sw.headers.get('service-worker-allowed'), '/ramp/'); assert.equal(sw.headers.get('cache-control'), 'no-cache');
      const redirect = await s.call('GET', '/ramp?demo=1');
      assert.equal(redirect.status, 301); assert.equal(redirect.headers.get('location'), '/ramp/?demo=1');
      assert.equal((await s.call('GET', '/ramp')).headers.get('location'), '/ramp/');
      assert.equal((await s.call('GET', '/ramp/nope.js')).status, 404);
      assert.equal((await s.call('GET', '/ramp/..%2fpackage.json')).status === 200, false, 'no path traversal out of public/ramp');
      assert.equal((await s.call('GET', '/ramp/index.html')).headers.get('content-security-policy'), RAMP_CSP, 'even the direct file path carries the CSP');
    } finally { await s.stop(); }
  }
});

test('manifest and service worker: scoped to /ramp/, cache only the Ramp Mode shell, every cached URL exists, never an API', async () => {
  const s = await startRampApp();
  try {
    const m = await (await s.call('GET', '/ramp/manifest.webmanifest')).json();
    assert.equal(m.start_url, '/ramp/'); assert.equal(m.scope, '/ramp/'); assert.equal(m.display, 'standalone');
    assert.ok(m.name && m.short_name && m.theme_color && m.background_color);
    for (const ic of m.icons) assert.equal((await s.call('GET', ic.src)).status, 200);
    const sw = await (await s.call('GET', '/ramp/sw.js')).text();
    const shell = JSON.parse(/const SHELL = (\[[^\]]*\])/.exec(sw)[1]);
    assert.ok(shell.length >= 7);
    for (const u of shell) { assert.match(u, /^\/ramp\//); assert.equal((await s.call('GET', u)).status, 200, `${u} is cacheable`); }
    for (const u of ['/ramp/', '/ramp/js/app.js', '/ramp/js/outbox.js', '/ramp/js/canonical.js', '/ramp/ramp.css', '/ramp/manifest.webmanifest']) assert.ok(shell.includes(u), u);
    assert.ok(!shell.some((u) => u.includes('/api/') || u.includes('/cockpit') || u.includes('/play') || u.includes('sw.js')));
    assert.match(sw, /e\.request\.method !== "GET"/); assert.match(sw, /url\.origin !== self\.location\.origin/); assert.match(sw, /!SHELL\.includes\(url\.pathname\)/);
    assert.match(sw, /pilotlog-ramp-shell-v\d+/, 'versioned cache name, old versions are deleted on activate');
    assert.doesNotMatch(sw, /eval\(|importScripts|innerHTML/);
    const html = await (await s.call('GET', '/ramp/')).text();
    for (const [, src] of html.matchAll(/(?:src|href)="(\/ramp\/[^"]+)"/g)) assert.ok(shell.includes(src), `page asset ${src} is in the offline shell`);
    assert.ok(shell.includes('/ramp/js/canonical.js'), 'worker pre-caches the shared module the outbox imports');
  } finally { await s.stop(); }
});

test('client source: strict-CSP friendly (no eval/innerHTML/inline handlers), no hard-coded sign claims', () => {
  for (const f of ['app.js', 'outbox.js', 'sw.js']) {
    const src = fs.readFileSync(path.join('public/ramp', f.endsWith('sw.js') ? f : `js/${f}`), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /\beval\s*\(|new Function|innerHTML|insertAdjacentHTML|document\.write|setAttribute\(["']on/i, f);
  }
  const app = fs.readFileSync('public/ramp/js/app.js', 'utf8');
  assert.doesNotMatch(app, /cfiSigned|signed:\s*true|endorsement/i);
});

test('status: signedIn only with a real session; ?demo=1 never changes it; never cached; accounts-off is local-only', async () => {
  for (const mode of ['memory', 'legacy']) {
    const s = await startRampApp({ mode });
    try {
      for (const p of [STATUS, `${STATUS}?demo=1`]) {
        const r = await s.call('GET', p);
        assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await r.json(), { signedIn: false, sync: false, mode: 'local', signIn: '/signin' });
      }
      if (mode === 'memory') {
        for (const p of [STATUS, `${STATUS}?demo=1`]) {
          const j = await (await s.call('GET', p, { who: memStudent() })).json();
          assert.deepEqual(j, { signedIn: true, sync: true, mode: 'sync', signIn: null });
        }
      }
    } finally { await s.stop(); }
  }
});

test('auth boundary: signed out and accounts-off cannot sync (401, nothing stored); cross-origin and unsafe requests are refused', async () => {
  for (const mode of ['memory', 'legacy']) {
    const s = await startRampApp({ mode });
    try {
      const e = await mk();
      for (const p of [SYNC, `${SYNC}?demo=1`]) {
        const r = await s.call('POST', p, { body: { entries: [e] } });
        assert.equal(r.status, 401, `${mode} ${p}`);
        assert.deepEqual(await r.json(), { error: 'sign in required', signIn: '/signin' });
      }
      assert.equal([...s.store.raw.keys()].length, 0, 'nothing written for a signed-out device');
      assert.equal(fs.existsSync(path.join(s.dataDir, 'entries.json')), false, 'no legacy global file written either');
    } finally { await s.stop(); }
  }
  const s = await startRampApp();
  try {
    const A = memStudent(); const e = await mk();
    assert.equal((await s.call('POST', SYNC, { who: A, body: { entries: [e] }, origin: false })).status, 403, 'no Origin');
    assert.equal((await s.call('POST', SYNC, { who: A, body: { entries: [e] }, origin: false, headers: { origin: 'https://evil.example' } })).status, 403, 'cross-origin');
    assert.equal((await s.call('GET', SYNC, { who: A })).status, 404, 'GET is not a sync');
    assert.equal([...s.store.raw.keys()].length, 0);
  } finally { await s.stop(); }
});

test('signed-in sync: stores UNSIGNED entries in that student only; idempotent; conflicts and tampering are refused per entry', async () => {
  const s = await startRampApp();
  try {
    const A = memStudent(); const B = memStudent();
    const e1 = await mk(1); const e2 = await mk(2, { ...FLIGHT, date: '2026-11-14', total: 2, dual: 2, xc: 0, dayLandings: 6 });
    let r = await s.call('POST', SYNC, { who: A, body: { entries: [e1, e2] } });
    assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
    let j = await r.json(); assert.equal(j.unsigned, true); assert.deepEqual(j.results.map((x) => x.status), ['accepted', 'accepted']);
    const entries = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.equal(entries.length, 2);
    for (const e of entries) { assert.equal(e.source, 'ramp-offline'); assert.equal(e.unsigned, true); assert.ok(!/signature|instructor|endorse|cfiSigned/i.test(JSON.stringify(e))); }
    assert.equal(entries[0].aircraftId, 'N123AB'); assert.equal(entries[0].totalTime, 1.6); assert.equal(entries[1].dayLandings, 6);
    // retry after a "lost response", plus a changed copy and a tampered copy
    const changed = await mk(1, { ...FLIGHT, total: 3, dual: 3, xc: 0 });
    const tampered = { ...(await mk(3)), flight: { ...FLIGHT, total: 9 } };
    j = await (await s.call('POST', SYNC, { who: A, body: { entries: [e1, e2, changed, tampered] } })).json();
    assert.deepEqual(j.results.map((x) => x.status), ['duplicate', 'duplicate', 'conflict', 'rejected']);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 2, 'no double-logged hours');
    // ?demo=1 on a signed-in session still writes to that student's own logbook, never SAMPLE data
    assert.equal((await (await s.call('POST', `${SYNC}?demo=1`, { who: A, body: { entries: [await mk(4)] } })).json()).results[0].status, 'accepted');
    // student B is isolated: same ids are new for B, and B never sees A's flights
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 0);
    j = await (await s.call('POST', SYNC, { who: B, body: { entries: [e1] } })).json();
    assert.equal(j.results[0].status, 'accepted');
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 1);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 3);
  } finally { await s.stop(); }
});

test('signed-in sync: forged signature/endorsement/source fields in the payload never reach the stored entry', async () => {
  const s = await startRampApp();
  try {
    const A = memStudent();
    const flight = { ...FLIGHT, signed: true, cfiSigned: true, signature: 'x', instructor: 'Someone', source: 'debrief', unsigned: false };
    const e = { ...(await mk(7, flight)), source: 'csv-import', unsigned: false, cfiSigned: true, signed: true, endorsement: '61.87' };
    const j = await (await s.call('POST', SYNC, { who: A, body: { entries: [e] } })).json();
    assert.equal(j.results[0].status, 'accepted');
    const [row] = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.equal(row.source, 'ramp-offline'); assert.equal(row.unsigned, true);
    assert.ok(!/signature|instructor|endorse|cfiSigned|"signed"|debrief/i.test(JSON.stringify(row)), JSON.stringify(row));
    // the regular entry endpoint still refuses to mint a ramp-offline entry directly
    const direct = await s.call('POST', '/api/cockpit/entries', { who: A, body: { date: '2026-11-13', totalTime: 1, source: 'ramp-offline' } });
    assert.equal(direct.status, 400);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 1);
  } finally { await s.stop(); }
});

test('sync endpoint: input validation (not an array, too many, bad JSON, empty) and limits', async () => {
  const s = await startRampApp();
  try {
    const A = memStudent();
    assert.equal((await s.call('POST', SYNC, { who: A, body: { entries: 'nope' } })).status, 400);
    assert.equal((await s.call('POST', SYNC, { who: A, body: {} })).status, 400);
    assert.equal((await s.call('POST', SYNC, { who: A, body: { entries: Array(RAMP_MAX_BATCH + 1).fill(await mk()) } })).status, 413);
    assert.equal((await s.call('POST', SYNC, { who: A, body: '{not json' })).status, 400);
    const empty = await s.call('POST', SYNC, { who: A, body: { entries: [] } });
    assert.equal(empty.status, 200); assert.deepEqual((await empty.json()).results, []);
    const many = await Promise.all(Array.from({ length: RAMP_MAX_BATCH }, (_, i) => mk(100 + i)));
    const full = await (await s.call('POST', SYNC, { who: A, body: { entries: many } })).json();
    assert.ok(full.results.every((x) => x.status === 'accepted'));
  } finally { await s.stop(); }
});

test('logbook: the Ramp Mode entry point is linked from the Logbook; ramp entries show an UNSIGNED pill; nothing else links to it', async () => {
  const s = await startRampApp();
  try {
    const A = memStudent();
    for (const [who, p] of [[null, '/cockpit/logbook?demo=1'], [A, '/cockpit/logbook']]) {
      const html = await (await s.call('GET', p, { who })).text();
      assert.match(html, /<a class="btn sm" href="\/ramp\/" data-ramp-link/, p);
    }
    await s.call('POST', SYNC, { who: A, body: { entries: [await mk()] } });
    const html = await (await s.call('GET', '/cockpit/logbook', { who: A })).text();
    assert.match(html, /RAMP · UNSIGNED/); assert.match(html, /not signed by an instructor/);
    assert.doesNotMatch(html, /RAMP · SIGNED|CFI SIGNED/i);
    for (const p of ['/cockpit?demo=1', '/cockpit/training?demo=1', '/play', '/play/pattern-work', '/play/ramp-rush', '/cockpit/import?demo=1', '/cockpit/brief?demo=1', '/cockpit/debrief?demo=1', '/cockpit/handoff?demo=1', '/cockpit/countdown?demo=1']) {
      const r = await s.call('GET', p); assert.equal(r.status, 200, p);
      assert.doesNotMatch((await r.text()).replace(/<nav class="top">[\s\S]*?<\/nav>/, ''), /data-ramp-link|href="\/ramp\/?"/, `${p} body stays clean (only the top-bar Logbook menu links it)`);
    }
  } finally { await s.stop(); }
});

test('kill switch: PILOTLOG_RAMP_MODE=false removes the page and API and serves a self-unregistering worker', async () => {
  const s = await startRampApp({ env: { PILOTLOG_RAMP_MODE: 'false' } });
  try {
    for (const p of ['/ramp/', '/ramp', '/ramp/js/app.js', STATUS]) assert.equal((await s.call('GET', p)).status, 404, p);
    assert.equal((await s.call('POST', SYNC, { who: memStudent(), body: { entries: [await mk()] } })).status, 404);
    const sw = await s.call('GET', '/ramp/sw.js');
    assert.equal(sw.status, 200); assert.equal(sw.headers.get('cache-control'), 'no-cache'); assert.equal(sw.headers.get('content-security-policy'), RAMP_CSP);
    const body = await sw.text();
    assert.match(body, /registration\.unregister\(\)/); assert.match(body, /caches\.delete/); assert.doesNotMatch(body, /addEventListener\("fetch"/);
    assert.equal((await s.call('GET', '/cockpit/logbook?demo=1')).status, 200, 'the rest of the app is unaffected');
  } finally { await s.stop(); }
});

// ── Postgres (accounts v2 sessions + student_docs) ───────────────────────────
async function withSchema(fn) {
  const schema = `s_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const u = new URL(TEST_DB); u.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 8 });
  try { await migrate(pool); await migrateAccountsV2(pool); return await fn(pool); }
  finally { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); }
}
async function pgStudent(pool) {
  const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]);
  const sess = await createSession(pool, { studentId: id });
  return { id, cookie: `pl_sid=${sess.token}` };
}

pgTest('postgres: real sessions sync unsigned flights idempotently, concurrent retries land once, signed-out is refused, students are isolated', async () => {
  await withSchema(async (pool) => {
    const s = await startRampApp({ mode: 'pg', pool });
    try {
      const A = await pgStudent(pool); const B = await pgStudent(pool);
      assert.equal((await (await s.call('GET', STATUS)).json()).signedIn, false);
      assert.equal((await (await s.call('GET', STATUS, { who: A })).json()).signedIn, true);
      assert.equal((await s.call('POST', SYNC, { body: { entries: [await mk(1)] } })).status, 401);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM student_docs')).rows[0].n, 0);
      const ids = [1, 2, 3, 4];
      const entries = await Promise.all(ids.map((n) => mk(n)));
      // racing syncs: every device retries the same full batch at once
      const rs = await Promise.all([0, 1, 2, 3, 4].map(() => s.call('POST', SYNC, { who: A, body: { entries } }).then((r) => r.json())));
      const counts = { accepted: 0, duplicate: 0 };
      for (const r of rs) for (const x of r.results) counts[x.status] += 1;
      assert.deepEqual(counts, { accepted: 4, duplicate: 16 });
      const { rows } = await pool.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [A.id]);
      assert.equal(rows[0].doc.length, 4);
      assert.ok(rows[0].doc.every((e) => e.source === 'ramp-offline' && e.unsigned === true && !/signature|instructor|endorse|cfiSigned/i.test(JSON.stringify(e))));
      assert.deepEqual(rows[0].doc.map((e) => e.ramp.clientEntryId).sort(), ids.map(idn));
      // B isolated
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM student_docs WHERE student_id = $1", [B.id])).rows[0].n, 0);
      assert.equal((await (await s.call('POST', SYNC, { who: B, body: { entries: [entries[0]] } })).json()).results[0].status, 'accepted');
      assert.equal((await pool.query("SELECT jsonb_array_length(doc) AS n FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [A.id])).rows[0].n, 4);
      // cross-origin with a valid cookie is refused
      assert.equal((await s.call('POST', SYNC, { who: A, body: { entries }, origin: false, headers: { origin: 'https://evil.example' } })).status, 403);
    } finally { await s.stop(); }
  });
});
