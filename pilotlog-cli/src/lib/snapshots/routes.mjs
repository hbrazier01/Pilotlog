/**
 * routes.mjs — the pilot's tamper-evident backups. Registered by readApi ONLY when PILOTLOG_ENABLE_SNAPSHOT_BACKUP is on
 * AND accounts v2 is enabled. Flag off: nothing is mounted, every path 404s.
 *
 *   GET  /backups                              list (HTML)
 *   GET  /backups/:id[?verify=1]               details + anchor; ?verify=1 recomputes and shows the result (HTML)
 *   GET  /api/v2/backups                       list (JSON)
 *   GET  /api/v2/backups/:id                   details (JSON)
 *   GET  /api/v2/backups/:id/verify            recompute + compare (JSON)
 *   GET  /api/v2/backups/:id/download          bundle: canonical data, fingerprint, dates, anchor, how to verify (attachment)
 *   GET  /api/v2/backups/:id/canonical         the exact canonical bytes that were hashed (attachment; sha256sum it)
 *   POST /api/v2/backups/:id/anchor/retry      owner asks for another anchoring attempt now (failed rows only)
 *
 * Signed out: 401. Another account's snapshot (or an unknown id): 404, same body, so ids cannot be probed.
 * The owner is req.accountV2.studentId from the server-side session; no route takes an owner id from the client.
 */
import { sameOriginWritesV2 } from "../accounts/http.mjs";
import { STRICT_CSP } from "../cockpit/csp.mjs";
import { renderList, renderDetail, renderNotFound, renderSignInNeeded, pilotUser, DISCLAIMER } from "./pages.mjs";
import { CANONICAL_FORMAT } from "./canonical.mjs";

export const BACKUP_HEADERS = Object.freeze({
  "Content-Security-Policy": STRICT_CSP, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow",
});
const SIGN_IN_REQUIRED = { error: "sign in required", signIn: "/signin" };
const NOT_FOUND = { error: "not found" };

export const VERIFY_HOWTO = Object.freeze([
  "The fingerprint is SHA-256 over the UTF-8 bytes of canonical.json (a string in this file), with no trailing newline.",
  "With jq: jq -j .canonical.json <this file> | sha256sum   — the output must equal fingerprint.sha256.",
  "Or download the canonical file from the Backups page and run: sha256sum <file>.",
  "If anchor.status is anchored, look up anchor.txId on the Midnight test network named in anchor.network: the AirLog contract at anchor.contractAddress stores the same 32-byte hash.",
]);

export function downloadBundle(snapshot, canonicalText) {
  return {
    kind: "pilotlog.tamper-evident-backup", version: 1,
    snapshot: { id: snapshot.id, seq: snapshot.seq, savedAt: snapshot.createdAt, reason: snapshot.reason, importBatchId: snapshot.importBatchId,
      entryCount: snapshot.entryCount, entriesFrom: snapshot.entriesFrom, entriesTo: snapshot.entriesTo, logbookRef: snapshot.logbookRef },
    fingerprint: { algorithm: "SHA-256", sha256: snapshot.fingerprint, over: "canonical.json (UTF-8 bytes)" },
    canonical: { format: CANONICAL_FORMAT, json: canonicalText },
    anchor: snapshot.anchor ? {
      status: snapshot.anchor.status, network: snapshot.anchor.network, contractAddress: snapshot.anchor.contractAddress, txId: snapshot.anchor.txId,
      blockHeight: snapshot.anchor.blockHeight, blockHash: snapshot.anchor.blockHash, onchainRef: snapshot.anchor.onchainRef, anchoredAt: snapshot.anchor.anchoredAt,
    } : { status: "off" },
    cfiSignature: snapshot.cfiSignature ? { signedAt: snapshot.cfiSignature.signedAt, method: snapshot.cfiSignature.method } : null,
    howToVerify: VERIFY_HOWTO, note: DISCLAIMER,
  };
}

export function registerSnapshotRoutes(app, { pool, escapeHtml: esc, env = process.env, service }) {
  const store = service.store;
  const guard = sameOriginWritesV2({ env });
  const owner = (req) => req.accountV2?.studentId || null;
  const html = (res, status, body) => res.status(status).set(BACKUP_HEADERS).type("html").send(body);
  const wrap = (fn, json = false) => async (req, res) => {
    try { await fn(req, res); } catch (err) {
      console.error("[snapshots] " + req.method + " " + req.path + ": " + err.message);
      if (!res.headersSent) json ? res.status(500).set("Cache-Control", "no-store").json({ error: "request failed" }) : html(res, 500, renderNotFound(esc, null));
    }
  };
  async function user(id) {
    const { rows } = await pool.query("SELECT display_name FROM students WHERE id = $1", [id]);
    return pilotUser(rows[0]?.display_name, id);
  }
  const api = (fn) => wrap(async (req, res) => {
    res.set("Cache-Control", "no-store").set("X-Content-Type-Options", "nosniff");
    const id = owner(req);
    if (!id) return res.status(401).json(SIGN_IN_REQUIRED);
    return fn(req, res, id);
  }, true);

  app.get("/backups", wrap(async (req, res) => {
    const id = owner(req);
    if (!id) return html(res, 401, renderSignInNeeded(esc));
    html(res, 200, renderList(esc, { user: await user(id), snapshots: await store.list(id) }));
  }));
  app.get("/backups/:id", wrap(async (req, res) => {
    const id = owner(req);
    if (!id) return html(res, 401, renderSignInNeeded(esc));
    const snapshot = await store.get(id, req.params.id);
    if (!snapshot) return html(res, 404, renderNotFound(esc, await user(id)));
    const verify = req.query.verify === "1" ? await store.verify(id, req.params.id) : null;
    html(res, 200, renderDetail(esc, { user: await user(id), snapshot, verify }));
  }));

  app.get("/api/v2/backups", api(async (req, res, id) => res.json({ ok: true, snapshots: await store.list(id) })));
  app.get("/api/v2/backups/:id", api(async (req, res, id) => {
    const s = await store.get(id, req.params.id);
    return s ? res.json({ ok: true, snapshot: s }) : res.status(404).json(NOT_FOUND);
  }));
  app.get("/api/v2/backups/:id/verify", api(async (req, res, id) => {
    const v = await store.verify(id, req.params.id);
    return v ? res.json(v) : res.status(404).json(NOT_FOUND);
  }));
  app.get("/api/v2/backups/:id/download", api(async (req, res, id) => {
    const s = await store.get(id, req.params.id);
    if (!s) return res.status(404).json(NOT_FOUND);
    const text = await store.canonicalText(id, s.id);
    res.set("Content-Disposition", 'attachment; filename="pilotlog-snapshot-' + s.id + '.json"');
    res.type("application/json").send(JSON.stringify(downloadBundle(s, text), null, 2) + "\n");
  }));
  app.get("/api/v2/backups/:id/canonical", api(async (req, res, id) => {
    const text = await store.canonicalText(id, req.params.id);
    if (text === null) return res.status(404).json(NOT_FOUND);
    res.set("Content-Disposition", 'attachment; filename="pilotlog-snapshot-' + req.params.id + '.canonical.json"');
    res.type("application/json").send(Buffer.from(text, "utf8"));
  }));
  app.post("/api/v2/backups/:id/anchor/retry", guard, api(async (req, res, id) => {
    if (!service.anchoring) return res.status(409).json({ error: "anchoring is off on this server" });
    if (!(await store.get(id, req.params.id))) return res.status(404).json(NOT_FOUND);
    const ok = await store.retryNow(id, req.params.id);
    if (!ok) return res.status(409).json({ error: "only a failed anchor can be retried" });
    (await service.ensureWorker())?.kick();
    res.json({ ok: true, status: "queued" });
  }));
}
