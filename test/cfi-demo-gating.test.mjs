/**
 * Find-a-CFI preview: demo-only access with PILOTLOG_ENABLE_CFI_PREVIEW off, mirroring /cockpit/wb (PR #46).
 *   - /cfi?demo=1, /cfi/<instructor>?demo=1, /cfi/me?demo=1 (+ /cfi/chrome.css?demo=1) render with the flag off, SAMPLE only
 *   - X-Robots-Tag: noindex, nofollow + <meta name="robots" content="noindex,nofollow">
 *   - without ?demo=1 and flag off: every /cfi* route 404
 *   - signed-in real logbook data never appears in demo-only mode (accounts v2, needs PILOTLOG_TEST_DATABASE_URL)
 *   - no CFI link in the nav
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import pg from 'pg';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { CFI_CSP, CFI_HEADERS } from '../pilotlog-cli/src/lib/cfi/cfiPage.mjs';
import { sampleContext } from '../pilotlog-cli/src/lib/cfi/routes.mjs';
import { NAV_GROUPS, COCKPIT_NAV, renderNav } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DEMO_PAGES = ['/cfi?demo=1', '/cfi/demo-c?demo=1', '/cfi/me?demo=1'];

async function serveLegacy(env, entries = []) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cfid-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify(entries));
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, env });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise((r) => srv.close(r)) };
}
const island = (html) => JSON.parse(html.match(/id="cfiData">([\s\S]*?)<\/script>/)[1]);

test('flag off: the three demo pages render (200), noindex header + meta, strict CSP, SAMPLE labels, stylesheet carries ?demo=1', async () => {
  for (const env of [{}, { PILOTLOG_ENABLE_CFI_PREVIEW: 'false' }, { PILOTLOG_ENABLE_CFI_PREVIEW: '0' }]) {
    const s = await serveLegacy(env, [{ id: 'real1', date: '2026-10-01', aircraftId: 'REALLOG', totalTime: 33.3, dual: 33.3 }]);
    try {
      for (const p of DEMO_PAGES) {
        const r = await fetch(s.base + p);
        assert.equal(r.status, 200, p + ' ' + JSON.stringify(env));
        for (const [k, v] of Object.entries(CFI_HEADERS)) assert.equal(r.headers.get(k), v, k + ' ' + p);
        assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
        const html = await r.text();
        assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
        assert.equal(html.match(/<link rel="stylesheet" href="([^"]+)">/)[1], '/cfi/chrome.css?demo=1');
        const d = island(html);
        assert.equal(d.demo, true); assert.equal(d.scope, 'sample');
        assert.match(html, /SAMPLE/); assert.match(html, /demo only/i);
        assert.ok(!html.includes('REALLOG') && !html.includes('33.3'), 'no file logbook data: ' + p);
        assert.ok(!/Open without \?demo=1/.test(html), 'no invitation to drop ?demo=1 (that 404s while the flag is off)');
        const css = await fetch(s.base + '/cfi/chrome.css?demo=1'); assert.equal(css.status, 200); await css.text();
      }
      assert.ok(!/unsafe-|wasm|\*|https?:/.test(CFI_CSP));
    } finally { await s.close(); }
  }
  assert.equal(sampleContext().demo, true);
});

test('flag off: every /cfi* route without ?demo=1 is 404; APIs stay closed even with ?demo=1; demo=0 is not demo', async () => {
  const s = await serveLegacy({});
  try {
    for (const p of ['/cfi', '/cfi/', '/cfi/demo-c', '/cfi/me', '/cfi/chrome.css', '/cfi?demo=0', '/cfi/demo-c?demo=true', '/cfi/me?demo=',
      '/api/cfi/instructors', '/api/cfi/instructors?demo=1', '/api/cfi/match?demo=1&airport=KAPA', '/api/cfi/record?demo=1&fields=total']) {
      const r = await fetch(s.base + p);
      assert.equal(r.status, 404, p);
      assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow', p);
      await r.arrayBuffer();
    }
    let r = await fetch(s.base + '/cfi/not-a-cfi?demo=1'); assert.equal(r.status, 404, 'unknown instructor id'); await r.text();
  } finally { await s.close(); }
});

test('flag on: unchanged behavior (non-demo pages render and read the file logbook in legacy mode)', async () => {
  const s = await serveLegacy({ PILOTLOG_ENABLE_CFI_PREVIEW: 'true' }, [{ id: 'l1', date: '2026-10-01', aircraftId: 'N0000A', totalTime: 4.4, dual: 4.4 }]);
  try {
    let r = await fetch(s.base + '/cfi'); assert.equal(r.status, 200);
    const html = await r.text(); const d = island(html);
    assert.equal(d.demo, false); assert.equal(d.summary.fields.total.value, 4.4);
    assert.equal(html.match(/<link rel="stylesheet" href="([^"]+)">/)[1], '/cfi/chrome.css');
    r = await fetch(s.base + '/cfi/chrome.css'); assert.equal(r.status, 200); await r.text();
    r = await fetch(s.base + '/api/cfi/instructors'); assert.equal(r.status, 200); await r.text();
  } finally { await s.close(); }
});

test('nav: no CFI link anywhere in the cockpit nav', () => {
  assert.ok(!JSON.stringify({ NAV_GROUPS, COCKPIT_NAV }).includes('/cfi'));
  for (const demo of [true, false]) assert.ok(!/href="\/cfi/.test(renderNav(esc, { active: 'dashboard', demo })));
});

const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const ENV = { PILOTLOG_ACCOUNTS_V2: 'true', PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };

pgTest('accounts v2, flag off: a signed-in student on a demo URL sees only SAMPLE; non-demo URLs 404', async () => {
  const schema = 's_' + process.pid + '_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Pool({ connectionString: TEST_DB, max: 1 });
  await admin.query('CREATE SCHEMA ' + schema);
  const u = new URL(TEST_DB); u.searchParams.set('options', '-c search_path=' + schema);
  const pool = new pg.Pool({ connectionString: u.toString(), max: 8 });
  let srv;
  try {
    await migrate(pool); await migrateAccountsV2(pool);
    const app = express(); app.use(express.json());
    registerAccountsV2(app, { pool, env: ENV, cleanupEveryMs: 0 });
    const scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: ENV });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-cfida-'));
    registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope, env: {} });
    srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const base = 'http://127.0.0.1:' + srv.address().port;
    const id = newStudentId(); await pool.query('INSERT INTO students (id) VALUES ($1)', [id]);
    const sess = await createSession(pool, { studentId: id });
    const cookie = 'pl_sid=' + sess.token;
    const call = (method, p, body) => fetch(base + p, { method, redirect: 'manual',
      headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}), origin: base }, body: body ? JSON.stringify(body) : undefined });
    const pr = await call('POST', '/api/cockpit/entries', { date: '2026-10-01', aircraftId: 'N0000Z', totalTime: 21.3, dual: 21.3, dayLandings: 3 }); assert.equal(pr.status, 201);
    for (const p of DEMO_PAGES) {
      const r = await call('GET', p); assert.equal(r.status, 200, p);
      assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
      const html = await r.text(); const d = island(html);
      assert.equal(d.demo, true, p); assert.equal(d.scope, 'sample', p);
      assert.ok(!html.includes('N0000Z') && !html.includes('21.3') && !html.includes(id), 'no signed-in data: ' + p);
      // internal links keep ?demo=1 so they don't 404
      for (const m of html.matchAll(/href="(\/cfi[^"#]*)/g)) if (!m[1].startsWith('/cfi/chrome.css')) assert.match(m[1], /demo=1/, m[1]);
    }
    for (const p of ['/cfi', '/cfi/demo-c', '/cfi/me', '/api/cfi/record?fields=total']) {
      const r = await call('GET', p); assert.equal(r.status, 404, p); await r.arrayBuffer();
    }
  } finally {
    if (srv) await new Promise((r) => srv.close(r));
    await pool.end(); await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.end();
  }
});
