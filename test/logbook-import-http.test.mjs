/**
 * Logbook CSV import over HTTP: the /cockpit/import page (200, strict CSP, no inline script/style/handlers), the preview,
 * commit and undo endpoints, signed-out vs signed-in behaviour, per-student isolation, idempotent re-import / re-undo,
 * legacy (accounts-off) behaviour, a headless-browser walk through the real UI, and the same flow against Postgres sessions.
 *
 * In-memory tests run everywhere (a memory-backed student store + a fake session header). Postgres tests need
 * PILOTLOG_TEST_DATABASE_URL; the browser test is skipped when Chrome is not installed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import pg from 'pg';
import { migrate } from '../pilotlog-cli/src/db.mjs';
import { migrateAccountsV2 } from '../pilotlog-cli/src/lib/accounts/schemaV2.mjs';
import { registerAccountsV2 } from '../pilotlog-cli/src/lib/accounts/http.mjs';
import { createSession } from '../pilotlog-cli/src/lib/accounts/sessions.mjs';
import { newStudentId } from '../pilotlog-cli/src/lib/accounts/ids.mjs';
import { registerStudentRoutes } from '../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { createStudentData } from '../pilotlog-cli/src/lib/accounts/studentData.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { closeLegacyWrites } from '../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { IMPORT_CSP, renderImportPage } from '../pilotlog-cli/src/lib/logbook-import/importPage.mjs';
import { IMPORT_JSON_LIMIT } from '../pilotlog-cli/src/lib/logbook-import/service.mjs';
import { renderLogbookPage } from '../pilotlog-cli/src/lib/cockpit/pages.mjs';
import { COCKPIT_NAV } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { foreflightExport, GOOD_FLIGHTS } from './fixtures/foreflight-synthetic.mjs';

const TEST_DB = process.env.PILOTLOG_TEST_DATABASE_URL;
const pgTest = TEST_DB ? test : test.skip;
const PREVIEW = '/api/cockpit/entries/import/preview';
const COMMIT = '/api/cockpit/entries/import';
const BATCHES = '/api/cockpit/entries/import/batches';
const UNDO = '/api/cockpit/entries/import/undo';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TEXT = foreflightExport();
const GOOD_COUNT = GOOD_FLIGHTS.length + 1; // 7 clean flights + 1 row that only warns

function memoryStore() {
  const m = new Map();
  return {
    backend: 'memory',
    async get(id, kind) { const v = m.get(`${id}:${kind}`); return v === undefined ? null : JSON.parse(v); },
    async put(id, kind, doc) { m.set(`${id}:${kind}`, JSON.stringify(doc)); },
    raw: m,
  };
}

/** Express app wired like readApi: import-sized JSON parser, student routes (memory or Postgres), legacy guard, cockpit routes. */
async function serve({ mode = 'memory', pool = null, cooldown = '0', dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-imp-')) } = {}) {
  const app = express();
  app.use(COMMIT, express.json({ limit: IMPORT_JSON_LIMIT }));
  app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  const store = memoryStore();
  let scope = null;
  const env = { PILOTLOG_IMPORT_COOLDOWN_MS: cooldown, PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
  if (mode === 'memory') {
    app.use((req, _res, next) => { const who = req.get('x-test-student'); if (who) req.accountV2 = { studentId: who }; next(); });
    scope = registerStudentRoutes(app, { pool: null, escapeHtml: esc, env, data: createStudentData(store) });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
  } else if (mode === 'pg') {
    assert.equal(registerAccountsV2(app, { pool, env: { ...env, PILOTLOG_ACCOUNTS_V2: 'true' }, cleanupEveryMs: 0 }).enabled, true);
    scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: { ...env, PILOTLOG_ACCOUNTS_V2: 'true' } });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
  } else {
    app.use(closeLegacyWrites({ accountsEnabled: false }));
  }
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const call = (method, p, { who = null, body, headers = {}, origin = base } = {}) => fetch(base + p, {
    method, redirect: 'manual',
    headers: { ...(who?.header ? { 'x-test-student': who.header } : {}), ...(who?.cookie ? { cookie: who.cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin } : {}), ...headers },
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  return { base, call, store, dataDir, close: () => new Promise((r) => srv.close(r)) };
}
const memStudent = () => ({ id: newStudentId(), get header() { return this.id; } });
const allIds = (preview) => preview.rows.filter((r) => r.selected).map((r) => r.id);

function assertStrictMarkup(html) {
  for (const [, attrs] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) assert.match(attrs, /\bsrc="/, `inline script: ${attrs}`);
  for (const [, , body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) assert.equal(body.trim(), '', 'script tags are empty (external only)');
  assert.ok(!/<style\b/i.test(html), 'no inline <style>');
  assert.ok(!/\sstyle\s*=/i.test(html), 'no style attributes');
  assert.ok(!/\son[a-z]+\s*=/i.test(html), 'no inline event handlers');
  assert.ok(!/javascript:/i.test(html), 'no javascript: URLs');
}

// ── Page, CSP, assets ────────────────────────────────────────────────────────
test('import page: HTTP 200 signed out, ?demo=1, and signed in; strict CSP header and markup; external assets load', async () => {
  const s = await serve();
  try {
    const A = memStudent();
    for (const [label, p, who, canImport] of [['signed out', '/cockpit/import', null, '0'], ['demo', '/cockpit/import?demo=1', null, '0'], ['signed in', '/cockpit/import', A, '1'], ['signed in + ?demo=1 ignored', '/cockpit/import?demo=1', A, '1']]) {
      const r = await s.call('GET', p, { who });
      assert.equal(r.status, 200, label);
      assert.equal(r.headers.get('content-security-policy'), IMPORT_CSP, label);
      assert.match(IMPORT_CSP, /script-src 'self'(;|$)/); assert.match(IMPORT_CSP, /style-src 'self'(;|$)/);
      assert.ok(!/unsafe-inline|unsafe-eval/.test(IMPORT_CSP));
      assert.equal(r.headers.get('cache-control'), 'no-store');
      const html = await r.text();
      assertStrictMarkup(html);
      assert.match(html, new RegExp(`data-can-import="${canImport}"`), label);
      assert.match(html, /<link rel="stylesheet" href="\/cockpit\/import\/chrome\.css">/);
      assert.match(html, /<script type="module" src="\/js\/logbook-import\/import\.js">/);
      assert.match(html, /unsigned/i); assert.match(html, /ForeFlight/);
      assert.match(html, /Preview import/); assert.match(html, /Confirm import/);
      assert.match(html, /Undo this import/); assert.match(html, /Recent imports/); assert.match(html, /Confirm undo/);
      if (!who) assert.match(html, /href="\/signin"/);
      if (who) assert.ok(!/data-demo="1"/.test(html) || p.includes('demo'), label);
    }
    const css = await s.call('GET', '/cockpit/import/chrome.css');
    assert.equal(css.status, 200); assert.match(css.headers.get('content-type'), /text\/css/);
    const cssText = await css.text(); assert.match(cssText, /\.im-confirm/); assert.match(cssText, /\.im-batch/);
    for (const asset of ['/js/logbook-import/import.js', '/js/play/clock.js']) {
      const r = await s.call('GET', asset); assert.equal(r.status, 200, asset); assert.match(r.headers.get('content-type'), /javascript/);
    }
  } finally { await s.close(); }
});

test('import page markup alone (renderImportPage) is strict-CSP clean for every state', () => {
  for (const ctx of [{ demo: true, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: false } } }, { demo: false, user: { name: 'X', initials: 'X', role: 'R', account: { signedIn: true } } }, {}]) {
    assertStrictMarkup(renderImportPage(esc, ctx));
  }
});

test('client script never builds HTML from file contents (textContent only) and uses no eval-like APIs', () => {
  const src = fs.readFileSync(path.resolve('public/js/logbook-import/import.js'), 'utf8');
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'setAttribute(\'style\'', 'setAttribute("style"', 'localStorage', 'sessionStorage']) {
    assert.ok(!src.includes(bad), `import.js must not use ${bad}`);
  }
  assert.match(src, /textContent/);
});

test('Logbook links to the import (keeps demo query); Dashboard, Training and Play stay untouched; nav list unchanged', async () => {
  const s = await serve();
  try {
    let html = await (await s.call('GET', '/cockpit/logbook?demo=1')).text();
    assert.match(html, /<a class="btn sm" href="\/cockpit\/import\?demo=1" data-import-link/);
    const live = renderLogbookPage(esc, { demo: false, entries: [], user: { name: 'S', initials: 'S', role: 'R', account: { signedIn: true } } });
    assert.match(live, /href="\/cockpit\/import" data-import-link/);
    for (const p of ['/cockpit?demo=1', '/cockpit/training?demo=1', '/play?demo=1', '/cockpit/handoff?demo=1']) {
      const r = await s.call('GET', p); assert.equal(r.status, 200, p);
      const h = (await r.text()).replace(/<nav class="top">[\s\S]*?<\/nav>/, ''); // the grouped top bar (Logbook ▾ Import CSV) is intentional chrome
      assert.ok(!/data-import-link|\/cockpit\/import/.test(h), `${p} body must not mention the import`);
    }
    assert.deepEqual(COCKPIT_NAV.map((n) => n.label), ['Dashboard', 'Brief', 'Replay', 'Radio', 'Flight Plan', 'Logbook', 'Debrief', 'Training', 'Countdown', 'ACS', 'Resources', 'Settings']);
  } finally { await s.close(); }
});

test('logbook shows an IMPORTED · UNSIGNED pill and escapes imported remarks', () => {
  const entries = [{ id: 'a'.repeat(16), date: '2026-05-01', aircraftId: 'N123AB', totalTime: 1, source: 'csv-import', unsigned: true, remarks: '<script>alert(1)</script>' }];
  const html = renderLogbookPage(esc, { demo: false, entries, user: { name: 'S', initials: 'S', role: 'R', account: { signedIn: true } } });
  assert.match(html, /IMPORTED · UNSIGNED/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

// ── Signed out / demo ────────────────────────────────────────────────────────
test('signed out (v2 mode): preview works and writes nothing; commit is 401; cross-origin and bad bodies are refused', async () => {
  const s = await serve();
  try {
    const r = await s.call('POST', PREVIEW, { body: { text: TEXT } });
    assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
    const j = await r.json();
    assert.equal(j.ok, true); assert.equal(j.signedIn, false); assert.equal(j.demo, true); assert.equal(j.canImport, false); assert.equal(j.unsigned, true);
    assert.equal(j.summary.importable, GOOD_COUNT); assert.equal(j.format, 'foreflight');
    assert.equal(s.store.raw.size, 0, 'nothing stored');
    assert.equal((await s.call('POST', COMMIT, { body: { text: TEXT, confirm: true, selected: allIds(j) } })).status, 401);
    assert.equal((await s.call('GET', BATCHES, { body: undefined })).status, 401);
    assert.equal((await s.call('POST', UNDO, { body: { batchId: 'aaaaaaaaaaaa', confirm: true } })).status, 401);
    assert.equal(s.store.raw.size, 0);
    assert.equal((await s.call('POST', PREVIEW, { body: { text: TEXT }, origin: 'https://evil.example' })).status, 403);
    assert.equal((await s.call('POST', PREVIEW, { body: { text: TEXT }, origin: null })).status, 403);
    for (const body of [{}, { text: '' }, { text: 123 }, { text: 'Name,Notes\nx,y' }]) {
      const bad = await s.call('POST', PREVIEW, { body });
      assert.equal(bad.status, 400); const bj = await bad.json(); assert.equal(bj.ok, false); assert.ok(bj.error);
    }
  } finally { await s.close(); }
});

test('legacy mode (accounts off): page and stateless preview work, saving is closed (410), no file is touched', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-imp-legacy-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), '[]');
  const before = fs.readdirSync(dataDir).sort();
  const s = await serve({ mode: 'legacy', dataDir });
  try {
    const page = await s.call('GET', '/cockpit/import'); assert.equal(page.status, 200);
    assert.match(await page.text(), /data-can-import="0"/);
    const p = await s.call('POST', PREVIEW, { body: { text: TEXT } });
    assert.equal(p.status, 200); const j = await p.json(); assert.equal(j.canImport, false); assert.equal(j.summary.importable, GOOD_COUNT);
    const c = await s.call('POST', COMMIT, { body: { text: TEXT, confirm: true, selected: [0] } });
    assert.equal(c.status, 410); assert.equal((await c.json()).readOnly, true);
    const b = await s.call('GET', BATCHES); assert.equal(b.status, 410); assert.equal((await b.json()).readOnly, true);
    const u = await s.call('POST', UNDO, { body: { batchId: 'aaaaaaaaaaaa', confirm: true } });
    assert.equal(u.status, 410); assert.equal((await u.json()).readOnly, true);
    assert.deepEqual(fs.readdirSync(dataDir).sort(), before);
    assert.equal(fs.readFileSync(path.join(dataDir, 'entries.json'), 'utf8'), '[]');
  } finally { await s.close(); }
});

// ── Signed in (in-memory student store) ──────────────────────────────────────
test('signed in: preview → confirm → saved as unsigned; logbook updated; re-import is idempotent; students are isolated', async () => {
  const s = await serve();
  try {
    const A = memStudent(), B = memStudent();
    // A: preview (nothing saved)
    let r = await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } });
    const prev = await r.json();
    assert.equal(r.status, 200); assert.equal(prev.signedIn, true); assert.equal(prev.canImport, true); assert.equal(prev.demo, false);
    assert.equal(prev.summary.duplicates, 0); assert.equal(prev.duplicateCheck.against, 'your saved logbook');
    assert.deepEqual((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries, []);
    // commit requires an explicit confirm
    assert.equal((await s.call('POST', COMMIT, { who: A, body: { text: TEXT, selected: allIds(prev) } })).status, 400);
    assert.deepEqual((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries, []);
    // cross-origin commit refused even with a valid session
    assert.equal((await s.call('POST', COMMIT, { who: A, origin: 'https://evil.example', body: { text: TEXT, confirm: true, selected: allIds(prev) } })).status, 403);
    // A unticks one row, then confirms
    const picked = allIds(prev).slice(1);
    r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: picked, duplicateOverride: [] } });
    const done = await r.json();
    assert.equal(r.status, 201); assert.equal(done.imported, GOOD_COUNT - 1); assert.equal(done.unsigned, true); assert.match(done.batchId, /^[0-9a-f]{12}$/);
    const list = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.equal(list.length, GOOD_COUNT - 1);
    assert.ok(list.every((e) => e.unsigned === true && e.source === 'csv-import' && e.importBatch === done.batchId && /^[0-9a-f]{16}$/.test(e.id)));
    assert.ok(!list.some((e) => e.remarks === 'Pattern work, left traffic'), 'the unticked first flight was not imported');
    assert.ok(list.some((e) => e.remarks === 'Read back "hold short", then taxi [Route: KAPA KBJC KCFO]'));
    const keys = new Set(list.flatMap((e) => Object.keys(e)).filter((k) => k !== 'unsigned'));
    assert.ok(![...keys].some((k) => /sign|endorse|instructor|verif|cfi|attest/i.test(k)), `signature-like field in ${[...keys]}`);
    assert.ok(!/endorse|instructor/i.test(JSON.stringify(list)), 'no instructor/endorsement text copied from the file');
    // totals use the same math as hand-typed entries
    const totalHours = Math.round(list.reduce((t, e) => t + e.totalTime, 0) * 10) / 10;
    assert.equal(totalHours, done.totalHours);
    // idempotent re-import: everything already there is a duplicate, nothing is added
    const again = await (await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } })).json();
    assert.equal(again.summary.duplicates, GOOD_COUNT - 1); assert.equal(again.summary.importable, 1); assert.equal(again.duplicateCheck.entries, GOOD_COUNT - 1);
    assert.ok(again.rows.filter((x) => x.status === 'duplicate').every((x) => !x.selected && x.duplicateOf.kind === 'logbook'));
    r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: again.rows.filter((x) => x.entry && x.status === 'duplicate').map((x) => x.id) } });
    assert.equal(r.status, 400);
    r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: allIds(again) } }); // only the one left
    assert.equal((await r.json()).imported, 1);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_COUNT);
    const third = await (await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } })).json();
    assert.equal(third.summary.importable, 0); assert.equal(third.summary.duplicates, GOOD_COUNT);
    // B never sees A's flights: no duplicates, empty logbook; B's import lands only in B's logbook
    const bPrev = await (await s.call('POST', PREVIEW, { who: B, body: { text: TEXT } })).json();
    assert.equal(bPrev.summary.duplicates, 0); assert.equal(bPrev.duplicateCheck.entries, 0);
    assert.deepEqual((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries, []);
    assert.equal((await s.call('POST', COMMIT, { who: B, body: { text: TEXT, confirm: true, selected: [2] } })).status, 201);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 1);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_COUNT);
    // a single-entry POST still cannot claim the import source
    assert.equal((await s.call('POST', '/api/cockpit/entries', { who: A, body: { date: '2026-05-01', totalTime: 1, source: 'csv-import' } })).status, 400);
    // the imported entries show up on the Logbook page rendering path
    const logbook = renderLogbookPage(esc, { demo: false, entries: list, user: { name: 'S', initials: 'S', role: 'R', account: { signedIn: true } } });
    assert.ok((logbook.match(/IMPORTED · UNSIGNED/g) || []).length === list.length);
  } finally { await s.close(); }
});

test('signed in: forged request fields cannot add entries, signatures or another source', async () => {
  const s = await serve();
  try {
    const A = memStudent();
    const r = await s.call('POST', COMMIT, { who: A, body: {
      text: TEXT, confirm: true, selected: [0], source: 'debrief', unsigned: false, signed: true, cfiSignature: 'x', studentId: newStudentId(),
      entries: [{ date: '2020-01-01', totalTime: 9, signed: true }], debrief: { reviewedByStudent: true },
    } });
    assert.equal(r.status, 201);
    const list = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].source, list[0].unsigned, list[0].signed, list[0].cfiSignature, list[0].debrief], ['csv-import', true, undefined, undefined, undefined]);
    assert.notEqual(list[0].date, '2020-01-01');
  } finally { await s.close(); }
});

test('commit cooldown: a second import inside the window is 429 with Retry-After; a failed attempt does not start it', async () => {
  const s = await serve({ cooldown: '600000' });
  try {
    const A = memStudent(), B = memStudent();
    assert.equal((await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: [] } })).status, 400, 'nothing selected');
    assert.equal((await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: [0] } })).status, 201, 'a failed attempt did not lock the account');
    const r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: [1] } });
    assert.equal(r.status, 429); assert.ok(Number(r.headers.get('retry-after')) > 0); assert.ok((await r.json()).retryAfterSeconds > 0);
    assert.equal((await s.call('POST', COMMIT, { who: B, body: { text: TEXT, confirm: true, selected: [1] } })).status, 201, 'cooldown is per account');
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 1);
  } finally { await s.close(); }
});

test('double-click safety: two simultaneous commits import once', async () => {
  const s = await serve({ cooldown: '600000' });
  try {
    const A = memStudent();
    const body = { text: TEXT, confirm: true, selected: [0, 1, 2] };
    const rs = await Promise.all([s.call('POST', COMMIT, { who: A, body }), s.call('POST', COMMIT, { who: A, body })]);
    assert.deepEqual(rs.map((x) => x.status).sort(), [201, 429]);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 3);
  } finally { await s.close(); }
});

test('body size: import routes accept ~1 MB of CSV text; the default 100 kb parser alone would reject it', async () => {
  const rows = ['Date,AircraftID,From,To,TotalTime,Remarks'];
  for (let i = 0; i < 1500; i++) rows.push(`2026-01-${String((i % 28) + 1).padStart(2, '0')},N123AB,KAPA,KAPA,${((i % 9) + 1) / 10},${'pattern work '.repeat(40)}${i}`);
  const big = rows.join('\n');
  assert.ok(big.length > 600_000 && big.length < 1_000_000);
  const s = await serve();
  try {
    const A = memStudent();
    const r = await s.call('POST', PREVIEW, { who: A, body: { text: big } });
    assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.summary.rowsInFile, 1500);
    // /preview shares the parser mounted on the import prefix; an unrelated route keeps the 100 kb default
    const other = await s.call('POST', '/api/cockpit/tracks/parse', { body: { text: big } });
    assert.equal(other.status, 413);
    const over = await s.call('POST', PREVIEW, { who: A, body: { text: 'x'.repeat(1_100_000) } });
    assert.equal(over.status, 413);
  } finally { await s.close(); }
  const readApi = fs.readFileSync(path.resolve('pilotlog-cli/src/readApi.mjs'), 'utf8');
  assert.match(readApi, /app\.use\("\/api\/cockpit\/entries\/import", express\.json\(\{ limit: IMPORT_JSON_LIMIT \}\)\);\napp\.use\(express\.json\(\)\);/, 'readApi mounts the 1 MB parser before the default one');
});

test('per-account logbook cap (5,000) blocks an import that would pass it', async () => {
  const s = await serve();
  try {
    const A = memStudent();
    await s.store.put(A.id, 'entries', Array.from({ length: 4999 }, (_, i) => ({ id: i.toString(16).padStart(16, '0'), date: '2020-01-01', totalTime: 0.1 + (i % 5) / 10, aircraftId: 'N0' + i })));
    const r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: [0, 1] } });
    assert.equal(r.status, 400); assert.match((await r.json()).error, /5,000/);
  } finally { await s.close(); }
});

// ── Headless browser: the real page under its real CSP ───────────────────────
let puppeteer = null, chrome = '';
try { puppeteer = (await import('puppeteer')).default; chrome = puppeteer.executablePath(); } catch { /* not installed */ }
const haveChrome = !!chrome && fs.existsSync(chrome);

test('browser: paste → preview → untick → confirm → saved; zero CSP violations/console errors; signed-out is preview-only', { skip: haveChrome ? false : 'Chrome not installed (PUPPETEER_SKIP_DOWNLOAD)', timeout: 120000 }, async () => {
  const s = await serve();
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const problems = [];
  const watch = (page) => {
    page.on('pageerror', (e) => problems.push('pageerror: ' + e));
    page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('requestfailed', (r) => problems.push('requestfailed: ' + r.url()));
    page.on('request', (r) => { if (!r.url().startsWith(s.base) && !r.url().startsWith('data:')) problems.push('external request: ' + r.url()); });
  };
  try {
    const A = memStudent();
    const page = await browser.newPage(); watch(page);
    await page.setExtraHTTPHeaders({ 'x-test-student': A.id });
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(`${s.base}/cockpit/import`, { waitUntil: 'networkidle0' });
    // an unmistakable markup payload in the comments must render as text, not run
    const text = foreflightExport({ flights: [...GOOD_FLIGHTS, { Date: '2026-03-03', AircraftID: 'N123AB', From: 'KAPA', To: 'KAPA', TotalTime: '0.8', DualReceived: '0.8', PilotComments: '<img src=x onerror=window.__pwned=1>' }], bad: [] });
    await page.$eval('#imText', (el, v) => { el.value = v; }, text);
    await page.click('#imPreview');
    await page.waitForSelector('#imResult:not([hidden]) #imRows tr');
    const rows = await page.$$eval('#imRows tr', (trs) => trs.length);
    assert.equal(rows, GOOD_FLIGHTS.length + 1);
    assert.equal(await page.evaluate(() => window.__pwned), undefined, 'imported text never executes');
    assert.equal(await page.$$eval('#imRows img', (n) => n.length), 0);
    assert.match(await page.$eval('#imGauges', (el) => el.textContent), /Ready to import/);
    // untick the first row, review, cancel, review again, confirm
    await page.click('#imRows tr:first-child input[type=checkbox]');
    assert.match(await page.$eval('#imSel', (el) => el.textContent), new RegExp(`${GOOD_FLIGHTS.length} flights selected`));
    await page.click('#imReview');
    assert.equal(await page.$eval('#imConfirm', (el) => el.hidden), false);
    assert.match(await page.$eval('#imConfirmText', (el) => el.textContent), /Import 7 flights/);
    await page.click('#imConfirmNo');
    assert.equal(await page.$eval('#imConfirm', (el) => el.hidden), true);
    assert.deepEqual((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries, [], 'nothing saved before the confirm click');
    await page.click('#imReview'); await page.click('#imConfirmYes');
    await page.waitForSelector('#imDone:not([hidden])');
    assert.match(await page.$eval('#imDoneText', (el) => el.textContent), /Imported 7 flights.*unsigned/);
    const saved = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.equal(saved.length, GOOD_FLIGHTS.length);
    assert.ok(saved.every((e) => e.unsigned === true && e.source === 'csv-import'));
    // second pass: the same text is now all duplicates, and the confirm button has nothing ticked
    await page.click('#imAgain');
    await page.$eval('#imText', (el, v) => { el.value = v; }, text);
    await page.click('#imPreview');
    await page.waitForSelector('#imResult:not([hidden]) #imRows tr');
    assert.match(await page.$eval('#imGauges', (el) => el.textContent), /Duplicates/);
    assert.equal(await page.$eval('#imReview', (el) => el.disabled), false, 'the one new flight is still selected');
    // undo is two-tap: cancel leaves the flights, confirm removes only that batch
    await page.waitForSelector('#imBatches:not([hidden])');
    assert.match(await page.$eval('#imBatchList', (el) => el.textContent), /7 flights/);
    await page.click('#imBatchList button');
    assert.equal(await page.$eval('#imUndoConfirm', (el) => el.hidden), false);
    assert.match(await page.$eval('#imUndoText', (el) => el.textContent), /Remove 7 flights/);
    await page.click('#imUndoNo');
    assert.equal(await page.$eval('#imUndoConfirm', (el) => el.hidden), true);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_FLIGHTS.length);
    await page.click('#imBatchList button');
    await page.click('#imUndoYes');
    await page.waitForFunction(() => /Removed 7 flights/.test(document.getElementById('imUndoMsg').textContent));
    assert.deepEqual((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries, []);
    assert.match(await page.$eval('#imBatchList', (el) => el.textContent), /No imports to undo/);
    // signed-out visitor: preview only
    const out = await browser.newPage(); watch(out);
    await out.goto(`${s.base}/cockpit/import?demo=1`, { waitUntil: 'networkidle0' });
    await out.$eval('#imText', (el, v) => { el.value = v; }, TEXT);
    await out.click('#imPreview');
    await out.waitForSelector('#imResult:not([hidden]) #imRows tr');
    assert.equal(await out.$eval('#imReview', (el) => el.hidden), true, 'no import button when signed out');
    assert.equal(await out.$eval('#imBatches', (el) => el.hidden), true, 'no undo list when signed out');
    assert.match(await out.$eval('#imSel', (el) => el.textContent), /Sign in/);
    assert.equal(await out.$$eval('#imRows input[type=checkbox]:not([disabled])', (n) => n.length), 0);
    // error path: a file that is not a logbook
    await out.$eval('#imText', (el) => { el.value = 'hello,world\n1,2'; });
    await out.click('#imPreview');
    await out.waitForFunction(() => /Date column/.test(document.getElementById('imMsg').textContent));
    assert.equal(await out.$eval('#imResult', (el) => el.hidden), true);
    assert.deepEqual(problems.filter((p) => !/status of 400/.test(p)), []);
  } finally { await browser.close(); await s.close(); }
});


// ── Undo import ──────────────────────────────────────────────────────────────
const hid = (n) => n.toString(16).padStart(16, '0');
function seedEntries(store, student, list) { store.raw.set(`${student.id}:entries`, JSON.stringify(list)); }
function readEntries(store, student) { const raw = store.raw.get(`${student.id}:entries`); return raw ? JSON.parse(raw) : []; }

function sampleEntries(batchA, batchB) {
  return [
    { id: hid(1), date: '2026-05-01', aircraftId: 'N123AB', from: 'KAPA', to: 'KBJC', totalTime: 1.2, source: 'csv-import', importFormat: 'foreflight', importBatch: batchA, unsigned: true, createdAt: '2026-11-01T00:00:00.000Z', remarks: 'batch A 1' },
    { id: hid(2), date: '2026-05-02', aircraftId: 'N123AB', from: 'KBJC', to: 'KAPA', totalTime: 1.0, source: 'csv-import', importFormat: 'foreflight', importBatch: batchA, unsigned: true, createdAt: '2026-11-01T00:01:00.000Z', remarks: 'batch A 2' },
    { id: hid(3), date: '2026-05-03', aircraftId: 'N456CD', from: 'KAPA', to: 'KAPA', totalTime: 0.8, source: 'csv-import', importFormat: 'csv', importBatch: batchB, unsigned: true, createdAt: '2026-12-01T00:00:00.000Z', remarks: 'batch B' },
    { id: hid(4), date: '2026-05-04', aircraftId: 'N999ZZ', from: 'KAPA', to: 'KAPA', totalTime: 1.1, createdAt: '2026-10-01T00:00:00.000Z', remarks: 'hand logged' },
    { id: hid(5), date: '2026-05-05', aircraftId: 'N0000A', from: 'KAPA', to: 'KAPA', totalTime: 0.7, source: 'ramp-offline', unsigned: true, createdAt: '2026-11-15T00:00:00.000Z', remarks: 'ramp' },
    { id: hid(6), date: '2026-05-06', aircraftId: 'N123AB', from: 'KAPA', to: 'KAPA', totalTime: 1.5, source: 'csv-import', importFormat: 'foreflight', importBatch: batchA, unsigned: false, signed: true, cfiSignature: 'x', createdAt: '2026-11-01T00:02:00.000Z', remarks: 'later signed' },
  ];
}

test('undo: lists recent batches and removes only that unsigned csv-import batch; other entries stay; re-undo is 0', async () => {
  const s = await serve();
  try {
    const A = memStudent(), B = memStudent();
    const batchA = 'aaaaaaaaaaaa', batchB = 'bbbbbbbbbbbb', batchC = 'cccccccccccc';
    seedEntries(s.store, A, sampleEntries(batchA, batchB));
    seedEntries(s.store, B, [
      { id: hid(20), date: '2026-05-01', aircraftId: 'N123AB', totalTime: 2, source: 'csv-import', importBatch: batchC, unsigned: true, createdAt: '2026-12-01T12:00:00.000Z' },
    ]);

    const listed = await s.call('GET', BATCHES, { who: A });
    assert.equal(listed.status, 200); assert.equal(listed.headers.get('cache-control'), 'no-store');
    const body = await listed.json();
    assert.equal(body.ok, true); assert.equal(body.signedIn, true);
    assert.deepEqual(body.batches.map((b) => b.batchId), [batchB, batchA]);
    assert.equal(body.batches[0].count, 1); assert.equal(body.batches[1].count, 2);
    assert.equal(body.batches[1].hours, 2.2);
    assert.ok(!body.batches.some((b) => b.batchId === batchC), 'student B batch is not listed for A');

    // confirm is required; bad/cross-origin ids are refused; nothing is deleted
    assert.equal((await s.call('POST', UNDO, { who: A, body: { batchId: batchA } })).status, 400);
    assert.equal((await s.call('POST', UNDO, { who: A, body: { batchId: batchA, confirm: 'true' } })).status, 400);
    assert.equal((await s.call('POST', UNDO, { who: A, body: { batchId: 'not-valid', confirm: true } })).status, 400);
    assert.equal((await s.call('POST', UNDO, { who: A, origin: 'https://evil.example', body: { batchId: batchA, confirm: true } })).status, 403);
    assert.equal(readEntries(s.store, A).length, 6);

    const undone = await s.call('POST', UNDO, { who: A, body: { batchId: batchA, confirm: true } });
    assert.equal(undone.status, 200);
    const u = await undone.json();
    assert.equal(u.ok, true); assert.equal(u.removed, 2); assert.equal(u.kept, 1); assert.equal(u.unsigned, true); assert.equal(u.batchId, batchA);
    assert.deepEqual(u.batches.map((b) => b.batchId), [batchB]);
    const left = (await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries;
    assert.deepEqual(left.map((e) => e.id), [hid(3), hid(4), hid(5), hid(6)]);
    assert.equal(left.find((e) => e.id === hid(4)).remarks, 'hand logged');
    assert.equal(left.find((e) => e.id === hid(5)).source, 'ramp-offline');
    assert.equal(left.find((e) => e.id === hid(6)).signed, true);
    assert.equal(left.find((e) => e.id === hid(3)).importBatch, batchB);

    const again = await (await s.call('POST', UNDO, { who: A, body: { batchId: batchA, confirm: true } })).json();
    assert.equal(again.ok, true); assert.equal(again.removed, 0); assert.equal(again.kept, 1);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, 4);

    // A cannot undo B's batch (same id space, different student)
    const sneak = await (await s.call('POST', UNDO, { who: A, body: { batchId: batchC, confirm: true } })).json();
    assert.equal(sneak.removed, 0);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 1);
    assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries[0].importBatch, batchC);

    // unknown but well-formed batch: success, zero removed
    const missing = await (await s.call('POST', UNDO, { who: A, body: { batchId: 'dddddddddddd', confirm: true } })).json();
    assert.equal(missing.ok, true); assert.equal(missing.removed, 0);
  } finally { await s.close(); }
});

test('undo: 401 when signed out / demo header is absent; 410 when accounts are off; signed-in page exposes the undo UI cleanly', async () => {
  const s = await serve();
  try {
    const A = memStudent();
    seedEntries(s.store, A, sampleEntries('aaaaaaaaaaaa', 'bbbbbbbbbbbb'));
    assert.equal((await s.call('GET', BATCHES)).status, 401);
    assert.equal((await s.call('POST', UNDO, { body: { batchId: 'aaaaaaaaaaaa', confirm: true } })).status, 401);
    assert.equal(readEntries(s.store, A).length, 6, 'signed-out undo must not touch a stored logbook');
    const html = await (await s.call('GET', '/cockpit/import', { who: A })).text();
    assert.match(html, /id="imBatches"/); assert.match(html, /id="imUndoConfirm"/);
    assert.match(html, /Confirm undo/); assert.match(html, /Undo this import/);
    assertStrictMarkup(html);
  } finally { await s.close(); }

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-undo-legacy-'));
  fs.writeFileSync(path.join(dataDir, 'entries.json'), JSON.stringify([{ id: hid(1), date: '2026-05-01', totalTime: 1, source: 'csv-import', importBatch: 'aaaaaaaaaaaa', unsigned: true }]));
  const before = fs.readFileSync(path.join(dataDir, 'entries.json'), 'utf8');
  const legacy = await serve({ mode: 'legacy', dataDir });
  try {
    assert.equal((await legacy.call('GET', BATCHES)).status, 410);
    const u = await legacy.call('POST', UNDO, { body: { batchId: 'aaaaaaaaaaaa', confirm: true } });
    assert.equal(u.status, 410); assert.equal((await u.json()).readOnly, true);
    assert.equal(fs.readFileSync(path.join(dataDir, 'entries.json'), 'utf8'), before);
  } finally { await legacy.close(); }
});

test('import page after a commit shows the new batch, and Dashboard / Training / Play / Ramp stay free of undo UI', async () => {
  const s = await serve();
  try {
    const A = memStudent();
    const prev = await (await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } })).json();
    const r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: allIds(prev) } });
    const done = await r.json();
    assert.equal(r.status, 201);
    const listed = await (await s.call('GET', BATCHES, { who: A })).json();
    assert.equal(listed.batches.length, 1);
    assert.equal(listed.batches[0].batchId, done.batchId);
    assert.equal(listed.batches[0].count, done.imported);
    for (const p of ['/cockpit?demo=1', '/cockpit/training?demo=1', '/play?demo=1']) {
      const h = await (await s.call('GET', p)).text();
      assert.ok(!/imUndo|Recent imports|Undo this import/.test(h), `${p} must not mention undo-import`);
    }
  } finally { await s.close(); }
});

// ── Postgres (accounts v2 sessions) ──────────────────────────────────────────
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

pgTest('postgres: signed-in import end to end (sessions, student_docs), unsigned, idempotent, isolated, signed-out refused', async () => {
  await withSchema(async (pool) => {
    const s = await serve({ mode: 'pg', pool });
    try {
      const A = await pgStudent(pool), B = await pgStudent(pool);
      // signed out: preview OK (stateless), commit 401, no rows
      let r = await s.call('POST', PREVIEW, { body: { text: TEXT } });
      assert.equal(r.status, 200); assert.equal((await r.json()).canImport, false);
      assert.equal((await s.call('POST', COMMIT, { body: { text: TEXT, confirm: true, selected: [0] } })).status, 401);
      assert.equal((await pool.query('SELECT count(*)::int AS n FROM student_docs')).rows[0].n, 0);

      // page: signed-in view allows import; ?demo=1 never switches a session to SAMPLE
      for (const p of ['/cockpit/import', '/cockpit/import?demo=1']) {
        const page = await s.call('GET', p, { who: A }); assert.equal(page.status, 200);
        assert.equal(page.headers.get('content-security-policy'), IMPORT_CSP);
        const html = await page.text(); assert.match(html, /data-can-import="1"/); assertStrictMarkup(html);
      }

      // A: preview → commit
      const prev = await (await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } })).json();
      assert.equal(prev.canImport, true); assert.equal(prev.summary.importable, GOOD_COUNT);
      r = await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: allIds(prev) } });
      assert.equal(r.status, 201); const done = await r.json(); assert.equal(done.imported, GOOD_COUNT);
      const { rows } = await pool.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [A.id]);
      assert.equal(rows[0].doc.length, GOOD_COUNT);
      assert.ok(rows[0].doc.every((e) => e.unsigned === true && e.source === 'csv-import' && e.importBatch === done.batchId));
      assert.ok(rows[0].doc.every((e) => !('signed' in e) && !('cfiSignature' in e) && !('instructor' in e)));
      const sim = rows[0].doc.find((e) => e.aircraftId === 'FFS-C172'); assert.equal(sim.device, true);

      // idempotent
      const again = await (await s.call('POST', PREVIEW, { who: A, body: { text: TEXT } })).json();
      assert.equal(again.summary.importable, 0); assert.equal(again.summary.duplicates, GOOD_COUNT);
      assert.equal((await s.call('POST', COMMIT, { who: A, body: { text: TEXT, confirm: true, selected: allIds(again).concat(again.rows.map((x) => x.id)) } })).status, 400);
      assert.equal((await pool.query("SELECT jsonb_array_length(doc) AS n FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [A.id])).rows[0].n, GOOD_COUNT);

      // B is isolated: sees none of A's data, own import lands only in B
      const bPrev = await (await s.call('POST', PREVIEW, { who: B, body: { text: TEXT } })).json();
      assert.equal(bPrev.summary.duplicates, 0);
      assert.equal((await s.call('POST', COMMIT, { who: B, body: { text: TEXT, confirm: true, selected: [0, 1] } })).status, 201);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 2);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_COUNT);

      // A cannot undo B's batch; B's undo does not touch A; re-undo is idempotent
      const bEntries = (await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries;
      const bBatch = bEntries[0].importBatch;
      assert.equal((await s.call('POST', UNDO, { who: A, body: { batchId: bBatch, confirm: true } })).status, 200);
      assert.equal((await (await (await s.call('POST', UNDO, { who: A, body: { batchId: bBatch, confirm: true } })).json())).removed, 0);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 2);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_COUNT);
      const undone = await (await s.call('POST', UNDO, { who: B, body: { batchId: bBatch, confirm: true } })).json();
      assert.equal(undone.removed, 2); assert.equal(undone.kept, 0);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: B })).json()).entries.length, 0);
      assert.equal((await (await s.call('GET', '/api/cockpit/entries', { who: A })).json()).entries.length, GOOD_COUNT);
      assert.equal((await (await s.call('POST', UNDO, { who: B, body: { batchId: bBatch, confirm: true } })).json()).removed, 0);
      assert.equal((await s.call('GET', BATCHES)).status, 401);
      assert.equal((await s.call('POST', UNDO, { body: { batchId: bBatch, confirm: true } })).status, 401);

      // imported flights flow into the same readiness math: the Logbook page + club-switch packet read them (device time split out)
      const hand = await (await s.call('GET', '/api/cockpit/handoff', { who: A })).json();
      assert.equal(hand.signedIn, true);
      assert.equal(hand.handoff.hours.device.totalTime, 1);
      assert.ok(hand.handoff.hours.aircraft.flights >= 6);
    } finally { await s.close(); }
  });
});
