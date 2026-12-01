/**
 * Pre-Lesson Brief with accounts v2 (Postgres): each signed-in student gets a brief built from THEIR OWN
 * saved airports; signed out is SAMPLE with no upstream weather call; ?demo=1 never replaces a session;
 * a forged ?student= style parameter is ignored. Runs when PILOTLOG_TEST_DATABASE_URL is set.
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
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { clearBriefCache } from '../pilotlog-cli/src/lib/brief/fetch.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AWC = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures/awc-kapa-kcfo-2026-11-30.json'), 'utf8'));
const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function withSchema(fn) {
  const schema = `s_${process.pid}_${Math.random().toString(36).slice(2, 10)}`;
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const u = new URL(TEST_DB); u.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 8 });
  try { await migrate(pool); await migrateAccountsV2(pool); return await fn(pool); }
  finally { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); }
}
async function student(pool) {
  const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]);
  const s = await createSession(pool, { studentId: id });
  return { id, cookie: `pl_sid=${s.token}` };
}
/** Weather stub that answers for any requested ids with a minimal VFR METAR (no network). */
function awcStub() {
  const calls = [];
  const ids = (u) => new URL(u).searchParams.get('ids').split(',');
  const f = async (url) => {
    calls.push(String(url));
    const p = /\/api\/data\/(\w+)\?/.exec(String(url))[1];
    const body = p === 'metar' ? ids(url).map((id) => ({ ...AWC.metar[0], icaoId: id, rawOb: `METAR ${id} 301853Z 02003KT 10SM CLR 15/M10 A2977` }))
      : p === 'taf' ? [] : ids(url).map((id) => ({ ...AWC.airport[0], icaoId: id, name: `${id} FIELD` }));
    return { status: 200, ok: true, json: async () => body };
  };
  f.calls = calls;
  return f;
}
async function serve(pool, briefFetch) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-brief-v2-'));
  // Legacy single-user settings file says KDEN — a v2 session must never see it.
  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({ homeAirport: 'KDEN', alternateAirport: 'KBKF' }));
  const app = express(); app.use(express.json());
  assert.equal(registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 }).enabled, true);
  const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope, briefFetch });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = (method, p, { who = null, body } = {}) => fetch(base + p, { method, redirect: 'manual',
    headers: { ...(who ? { cookie: who.cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), origin: base },
    body: body === undefined ? undefined : JSON.stringify(body) });
  return { call, close: () => new Promise((r) => srv.close(r)) };
}

pgTest('v2: each student’s brief uses only their own saved airports; signed out = SAMPLE with no upstream call', () => withSchema(async (pool) => {
  clearBriefCache();
  const f = awcStub();
  const s = await serve(pool, f);
  try {
    const A = await student(pool), B = await student(pool);
    assert.equal((await s.call('PUT', '/api/cockpit/settings', { who: A, body: { homeAirport: 'KBJC', alternateAirport: 'KFNL' } })).status, 200);
    assert.equal((await s.call('PUT', '/api/cockpit/settings', { who: B, body: { homeAirport: 'KCOS', alternateAirport: 'KPUB' } })).status, 200);
    // Signed-out write of the new field is refused like every other settings write.
    assert.equal((await s.call('PUT', '/api/cockpit/settings', { body: { alternateAirport: 'KSQL' } })).status, 401);

    const out = await (await s.call('GET', '/api/cockpit/brief')).json();
    assert.equal(out.demo, true); assert.equal(out.signedIn, false);
    assert.deepEqual(out.airports.map((x) => x.icao), ['KAPA', 'KCFO']);
    assert.equal(f.calls.length, 0, 'signed-out SAMPLE never calls aviationweather.gov');

    const a = await (await s.call('GET', '/api/cockpit/brief?demo=1&student=' + B.id, { who: A })).json();
    assert.equal(a.demo, false, '?demo=1 is ignored for a session'); assert.equal(a.signedIn, true);
    assert.deepEqual(a.airports.map((x) => x.icao), ['KBJC', 'KFNL']);
    const b = await (await s.call('GET', '/api/cockpit/brief', { who: B })).json();
    assert.deepEqual(b.airports.map((x) => x.icao), ['KCOS', 'KPUB']);
    const urls = f.calls.join(' ');
    assert.match(urls, /ids=KBJC,KFNL/); assert.match(urls, /ids=KCOS,KPUB/);
    assert.doesNotMatch(urls, /KDEN|KBKF/, 'legacy single-user settings never leak into a v2 session');

    const htmlA = await (await s.call('GET', '/cockpit/brief?lesson=pattern', { who: A })).text();
    assert.ok(htmlA.includes('KBJC') && !htmlA.includes('KCOS') && !htmlA.includes('SAMPLE brief'));
    assert.match(htmlA, /href="\/account"/);
    const htmlOut = await (await s.call('GET', '/cockpit/brief')).text();
    assert.match(htmlOut, /SAMPLE brief/); assert.ok(!htmlOut.includes('KBJC') && !htmlOut.includes('KCOS'));
  } finally { await s.close(); }
}));
