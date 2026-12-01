/**
 * Test harness for Ramp Mode: an Express app wired like readApi.mjs (JSON parser, student routes, legacy-write guard,
 * Ramp Mode routes, cockpit routes), in three modes:
 *   memory  accounts v2 on, memory-backed student store; the session is faked from an `x-test-student` header or a
 *           `test_student` cookie (so a real browser can be "signed in")
 *   pg      accounts v2 on with real Postgres sessions and student_docs
 *   legacy  accounts off
 * The server can be stopped and restarted on the same port to simulate losing and regaining signal.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerAccountsV2 } from '../../pilotlog-cli/src/lib/accounts/http.mjs';
import { registerStudentRoutes } from '../../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { createStudentData } from '../../pilotlog-cli/src/lib/accounts/studentData.mjs';
import { registerCockpitRoutes } from '../../pilotlog-cli/src/cockpitRoutes.mjs';
import { closeLegacyWrites } from '../../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';
import { registerRampRoutes } from '../../pilotlog-cli/src/lib/ramp/routes.mjs';
import { newStudentId } from '../../pilotlog-cli/src/lib/accounts/ids.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function memoryStore() {
  const m = new Map();
  return {
    backend: 'memory',
    async get(id, kind) { const v = m.get(`${id}:${kind}`); return v === undefined ? null : JSON.parse(v); },
    async put(id, kind, doc) { m.set(`${id}:${kind}`, JSON.stringify(doc)); },
    raw: m,
  };
}
export const memStudent = () => ({ id: newStudentId(), get header() { return this.id; } });

export async function startRampApp({ mode = 'memory', pool = null, env: extraEnv = {}, port = 0, store = memoryStore(), dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ramp-')) } = {}) {
  const app = express();
  app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  const env = { PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test', ...extraEnv };
  let scope = null;
  if (mode === 'memory') {
    app.use((req, _res, next) => {
      const who = req.get('x-test-student') || /(?:^|; )test_student=([^;]+)/.exec(req.get('cookie') || '')?.[1];
      if (who) req.accountV2 = { studentId: who };
      next();
    });
    scope = registerStudentRoutes(app, { pool: null, escapeHtml: esc, env, data: createStudentData(store) });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
  } else if (mode === 'pg') {
    const e2 = { ...env, PILOTLOG_ACCOUNTS_V2: 'true' };
    if (registerAccountsV2(app, { pool, env: e2, cleanupEveryMs: 0 }).enabled !== true) throw new Error('accounts v2 did not enable');
    scope = registerStudentRoutes(app, { pool, escapeHtml: esc, env: e2 });
    app.use(closeLegacyWrites({ accountsEnabled: true }));
  } else {
    app.use(closeLegacyWrites({ accountsEnabled: false }));
  }
  registerRampRoutes(app, { env });
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, accounts: scope });

  let srv = null; let boundPort = port;
  const sockets = new Set();
  const start = () => new Promise((ok) => {
    srv = http.createServer(app);
    srv.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
    srv.listen(boundPort, '127.0.0.1', () => { boundPort = srv.address().port; ok(); });
  });
  const stop = () => new Promise((ok) => { for (const s of sockets) s.destroy(); srv.close(() => ok()); });
  await start();
  const h = {
    store, dataDir, start, stop,
    get port() { return boundPort; },
    get base() { return `http://127.0.0.1:${boundPort}`; },
    call(method, p, { who = null, body, headers = {}, origin = true } = {}) {
      return fetch(h.base + p, {
        method, redirect: 'manual',
        headers: { ...(who?.header ? { 'x-test-student': who.header } : {}), ...(who?.cookie ? { cookie: who.cookie } : {}),
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(origin ? { origin: h.base } : {}), ...headers },
        body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      });
    },
  };
  return h;
}
