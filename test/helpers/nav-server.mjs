/** Memory-backed cockpit server (signed-out → SAMPLE + SIGN IN chip) for nav tests and screenshots. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { registerStudentRoutes } from '../../pilotlog-cli/src/lib/accounts/studentRoutes.mjs';
import { createStudentData } from '../../pilotlog-cli/src/lib/accounts/studentData.mjs';
import { registerCockpitRoutes } from '../../pilotlog-cli/src/cockpitRoutes.mjs';
import { closeLegacyWrites } from '../../pilotlog-cli/src/lib/accounts/legacyGuard.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function memoryStore() {
  const m = new Map();
  return {
    backend: 'memory',
    async get(id, kind) { const v = m.get(`${id}:${kind}`); return v === undefined ? null : JSON.parse(v); },
    async put(id, kind, doc) { m.set(`${id}:${kind}`, JSON.stringify(doc)); },
  };
}

export async function serveNav({ port = 0, signedIn = false } = {}) {
  const app = express(); app.use(express.json());
  app.use('/js', express.static(path.resolve('public/js')));
  const env = { PILOTLOG_COOKIE_SECURE: 'false', NODE_ENV: 'test' };
  app.use((req, _res, next) => { if (signedIn) req.accountV2 = { studentId: 'st_' + 'a'.repeat(24) }; next(); });
  const scope = registerStudentRoutes(app, { pool: null, escapeHtml: esc, env, data: createStudentData(memoryStore()) });
  app.use(closeLegacyWrites({ accountsEnabled: true }));
  registerCockpitRoutes(app, { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pl-nav-')), readEntries: () => [], escapeHtml: esc, accounts: scope });
  const srv = await new Promise((r) => { const s = app.listen(port, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) };
}
