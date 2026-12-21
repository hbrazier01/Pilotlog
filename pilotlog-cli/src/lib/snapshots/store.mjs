/**
 * store.mjs — Postgres access for logbook snapshots, their anchor status, CFI signature references and evidence refs.
 * Every read is scoped by the owner account id the caller passes (from the server-side session, never the client).
 */
import crypto from "node:crypto";
import { canonicalizeLogbook, sha256Hex, isCanonicalText } from "./canonical.mjs";

export const SNAPSHOT_ID_RE = /^ls_[0-9a-f]{16}$/;
export const MAX_ANCHOR_ATTEMPTS = 6;
export const newSnapshotId = () => "ls_" + crypto.randomBytes(8).toString("hex");
/** 30 s, 1 min, 2 min, ... capped at 1 h. */
export const retryDelayMs = (attempts) => Math.min(3_600_000, 30_000 * 2 ** Math.max(0, attempts - 1));

const iso = (d) => (d ? new Date(d).toISOString() : null);
const day = (d) => (d ? (typeof d === "string" ? d.slice(0, 10) : new Date(d).toISOString().slice(0, 10)) : null);

function anchorView(a) {
  if (!a) return null;
  return {
    status: a.status, attempts: Number(a.attempts), nextAttemptAt: iso(a.next_attempt_at), lastError: a.last_error || null,
    adapter: a.adapter || null, network: a.network || null, contractAddress: a.contract_address || null, txId: a.tx_id || null,
    blockHeight: a.block_height === null || a.block_height === undefined ? null : Number(a.block_height), blockHash: a.block_hash || null,
    onchainRef: a.onchain_ref || null, anchoredAt: iso(a.anchored_at), fingerprint: a.fingerprint_sha256,
  };
}

function snapshotView(r) {
  return {
    id: r.id, ownerAccountId: r.owner_account_id, logbookRef: r.logbook_ref, seq: Number(r.seq), reason: r.reason,
    importBatchId: r.import_batch_id || null, format: r.canonical_format, fingerprint: r.fingerprint_sha256,
    entryCount: Number(r.entry_count), entriesFrom: day(r.entries_from), entriesTo: day(r.entries_to), createdAt: iso(r.created_at),
    anchor: anchorView(r.a_status ? {
      status: r.a_status, attempts: r.a_attempts, next_attempt_at: r.a_next, last_error: r.a_error, adapter: r.a_adapter, network: r.a_network,
      contract_address: r.a_contract, tx_id: r.a_tx, block_height: r.a_height, block_hash: r.a_block, onchain_ref: r.a_ref,
      anchored_at: r.a_at, fingerprint_sha256: r.a_fp,
    } : null),
    cfiSignature: r.sig_cfi ? { cfiAccountId: r.sig_cfi, signedAt: iso(r.sig_at), method: r.sig_method, fingerprint: r.sig_fp } : null,
    undoneLater: r.undone_later === true,
  };
}

const SELECT_SNAPSHOT = `
  SELECT s.id, s.owner_account_id, s.logbook_ref, s.seq, s.reason, s.import_batch_id, s.canonical_format, s.fingerprint_sha256,
         s.entry_count, s.entries_from, s.entries_to, s.created_at,
         a.status AS a_status, a.attempts AS a_attempts, a.next_attempt_at AS a_next, a.last_error AS a_error, a.adapter AS a_adapter,
         a.network AS a_network, a.contract_address AS a_contract, a.tx_id AS a_tx, a.block_height AS a_height, a.block_hash AS a_block,
         a.onchain_ref AS a_ref, a.anchored_at AS a_at, a.fingerprint_sha256 AS a_fp,
         g.cfi_account_id AS sig_cfi, g.signed_at AS sig_at, g.method AS sig_method, g.fingerprint_sha256 AS sig_fp,
         (s.reason = 'import' AND EXISTS (SELECT 1 FROM logbook_snapshots u WHERE u.owner_account_id = s.owner_account_id
            AND u.reason = 'undo' AND u.import_batch_id = s.import_batch_id)) AS undone_later
    FROM logbook_snapshots s
    LEFT JOIN logbook_snapshot_anchors a ON a.snapshot_id = s.id
    LEFT JOIN logbook_snapshot_cfi_signatures g ON g.snapshot_id = s.id`;

export function createSnapshotStore({ pool }) {
  if (!pool) throw new Error("snapshot store needs a pg pool");
  return {
    /**
     * Take a snapshot of the owner's logbook AS STORED (student_docs kind 'entries'), in one transaction:
     * read the doc, canonicalize, insert the append-only row, and (when `queueAnchor`) a pending anchor row.
     */
    async createSnapshot(ownerId, { reason, batchId = null, queueAnchor = false }) {
      if (!["import", "undo"].includes(reason)) throw new Error("snapshot reason must be import or undo");
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        // One snapshot at a time per owner, so seq is gap-free and the doc read below is the one being snapshotted.
        await c.query("SELECT pg_advisory_xact_lock(727012, hashtext($1))", [ownerId]);
        const doc = await c.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [ownerId]);
        const entries = Array.isArray(doc.rows[0]?.doc) ? doc.rows[0].doc : [];
        const canon = canonicalizeLogbook(entries);
        const { rows: [{ next }] } = await c.query("SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM logbook_snapshots WHERE owner_account_id = $1", [ownerId]);
        const id = newSnapshotId();
        await c.query(
          `INSERT INTO logbook_snapshots (id, owner_account_id, logbook_ref, seq, reason, import_batch_id, canonical_format, canonical_json,
             fingerprint_sha256, entry_count, entries_from, entries_to)
           VALUES ($1, $2, 'student_docs:entries', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [id, ownerId, next, reason, batchId, canon.format, canon.canonicalJson, canon.fingerprint, canon.entryCount, canon.entriesFrom, canon.entriesTo]);
        if (queueAnchor) {
          await c.query("INSERT INTO logbook_snapshot_anchors (snapshot_id, fingerprint_sha256, status) VALUES ($1, $2, 'pending')", [id, canon.fingerprint]);
        }
        await c.query("COMMIT");
        return { id, seq: Number(next), fingerprint: canon.fingerprint, entryCount: canon.entryCount, entriesFrom: canon.entriesFrom, entriesTo: canon.entriesTo, anchorQueued: !!queueAnchor };
      } catch (err) {
        await c.query("ROLLBACK").catch(() => {});
        throw err;
      } finally { c.release(); }
    },

    async list(ownerId) {
      const { rows } = await pool.query(SELECT_SNAPSHOT + " WHERE s.owner_account_id = $1 ORDER BY s.seq DESC", [ownerId]);
      return rows.map(snapshotView);
    },

    /** The owner's snapshot, or null (unknown id OR another account's: callers answer 404 either way). */
    async get(ownerId, id) {
      if (!SNAPSHOT_ID_RE.test(String(id))) return null;
      const { rows } = await pool.query(SELECT_SNAPSHOT + " WHERE s.id = $1 AND s.owner_account_id = $2", [id, ownerId]);
      return rows[0] ? snapshotView(rows[0]) : null;
    },

    async canonicalText(ownerId, id) {
      if (!SNAPSHOT_ID_RE.test(String(id))) return null;
      const { rows } = await pool.query("SELECT canonical_json FROM logbook_snapshots WHERE id = $1 AND owner_account_id = $2", [id, ownerId]);
      return rows[0] ? rows[0].canonical_json : null;
    },

    /**
     * Recompute and compare. Checks: (1) sha256(stored canonical text) == stored fingerprint, (2) the stored text is
     * still canonical, (3) when anchored, the anchored fingerprint == the stored fingerprint.
     */
    async verify(ownerId, id) {
      const snap = await this.get(ownerId, id);
      if (!snap) return null;
      const text = await this.canonicalText(ownerId, id);
      const recomputed = sha256Hex(text);
      const hashMatches = recomputed === snap.fingerprint;
      const canonical = isCanonicalText(text);
      const anchorMatches = snap.anchor?.status === "anchored" ? snap.anchor.fingerprint === snap.fingerprint : null;
      return {
        ok: hashMatches && canonical && anchorMatches !== false, snapshotId: id, storedFingerprint: snap.fingerprint, recomputedFingerprint: recomputed,
        checks: { hashMatches, canonical, anchorMatches }, checkedAt: new Date().toISOString(), anchor: snap.anchor,
      };
    },

    // ── anchor queue ──
    /** Claim due rows (pending, or failed with attempts left and next_attempt_at due). SKIP LOCKED: safe with several workers. */
    async claimDue(client, { limit = 5, now = new Date() } = {}) {
      const { rows } = await client.query(
        `SELECT snapshot_id, fingerprint_sha256, attempts FROM logbook_snapshot_anchors
          WHERE status IN ('pending', 'failed') AND attempts < $1 AND next_attempt_at IS NOT NULL AND next_attempt_at <= $2
          ORDER BY next_attempt_at, snapshot_id LIMIT $3 FOR UPDATE SKIP LOCKED`, [MAX_ANCHOR_ATTEMPTS, now, limit]);
      return rows;
    },
    async markAnchored(client, snapshotId, adapterName, r) {
      await client.query(
        `UPDATE logbook_snapshot_anchors SET status = 'anchored', attempts = attempts + 1, next_attempt_at = NULL, last_error = NULL,
           adapter = $2, network = $3, contract_address = $4, tx_id = $5, block_height = $6, block_hash = $7, onchain_ref = $8, anchored_at = $9
         WHERE snapshot_id = $1`,
        [snapshotId, adapterName, String(r.network), r.contractAddress ? String(r.contractAddress) : null, String(r.txId),
          Number.isFinite(Number(r.blockHeight)) ? Number(r.blockHeight) : null, r.blockHash ? String(r.blockHash) : null,
          r.onchainRef ? String(r.onchainRef) : null, r.anchoredAt || new Date().toISOString()]);
    },
    async markFailed(client, snapshotId, adapterName, attemptsBefore, message, now = new Date()) {
      const attempts = attemptsBefore + 1;
      const next = attempts >= MAX_ANCHOR_ATTEMPTS ? null : new Date(now.getTime() + retryDelayMs(attempts));
      await client.query(
        "UPDATE logbook_snapshot_anchors SET status = 'failed', attempts = $2, next_attempt_at = $3, last_error = $4, adapter = $5 WHERE snapshot_id = $1",
        [snapshotId, attempts, next, String(message || "anchor failed").slice(0, 500), adapterName]);
    },
    /** Owner asks for a retry now: only a failed row, only theirs. Resets the attempt budget's clock, not its count past max. */
    async retryNow(ownerId, id) {
      const { rowCount } = await pool.query(
        `UPDATE logbook_snapshot_anchors a SET next_attempt_at = now(), attempts = LEAST(a.attempts, $3 - 1)
           FROM logbook_snapshots s WHERE a.snapshot_id = s.id AND s.id = $1 AND s.owner_account_id = $2 AND a.status = 'failed'`,
        [id, ownerId, MAX_ANCHOR_ATTEMPTS]);
      return rowCount === 1;
    },

    // ── scholarship tie-in (schema-level; no routes) ──
    /** Record a CFI's signature reference for a snapshot (append-only, one per snapshot). Not exposed by any route yet. */
    async recordCfiSignature({ snapshotId, cfiAccountId, method = "session_attestation", signatureRef = null }) {
      const { rows } = await pool.query(
        `INSERT INTO logbook_snapshot_cfi_signatures (snapshot_id, fingerprint_sha256, cfi_account_id, method, signature_ref)
         SELECT id, fingerprint_sha256, $2, $3, $4 FROM logbook_snapshots WHERE id = $1 RETURNING snapshot_id, signed_at`,
        [snapshotId, cfiAccountId, method, signatureRef]);
      return rows[0] || null;
    },
    /** Point any subject (e.g. subject_type 'scholarship_milestone') at an exact snapshot + fingerprint as its evidence. */
    async addEvidenceRef({ subjectType, subjectId, snapshotId, createdBy = null, note = null }) {
      const { rows } = await pool.query(
        `INSERT INTO snapshot_evidence_refs (subject_type, subject_id, snapshot_id, fingerprint_sha256, created_by_account_id, note)
         SELECT $1, $2, id, fingerprint_sha256, $4, $5 FROM logbook_snapshots WHERE id = $3 RETURNING id, fingerprint_sha256`,
        [subjectType, subjectId, snapshotId, createdBy, note]);
      return rows[0] || null;
    },
    async evidenceFor(subjectType, subjectId) {
      const { rows } = await pool.query(
        `SELECT r.snapshot_id, r.fingerprint_sha256, r.created_at, s.owner_account_id, s.entries_from, s.entries_to, s.created_at AS snapshot_at,
                a.status AS anchor_status, a.tx_id, g.cfi_account_id, g.signed_at
           FROM snapshot_evidence_refs r JOIN logbook_snapshots s ON s.id = r.snapshot_id
           LEFT JOIN logbook_snapshot_anchors a ON a.snapshot_id = s.id LEFT JOIN logbook_snapshot_cfi_signatures g ON g.snapshot_id = s.id
          WHERE r.subject_type = $1 AND r.subject_id = $2 ORDER BY r.id`, [subjectType, subjectId]);
      return rows.map((r) => ({
        snapshotId: r.snapshot_id, fingerprint: r.fingerprint_sha256, ownerAccountId: r.owner_account_id, entriesFrom: day(r.entries_from),
        entriesTo: day(r.entries_to), snapshotAt: iso(r.snapshot_at), anchorStatus: r.anchor_status || null, txId: r.tx_id || null,
        cfiSigned: !!r.cfi_account_id, cfiAccountId: r.cfi_account_id || null, cfiSignedAt: iso(r.signed_at),
      }));
    },
  };
}
