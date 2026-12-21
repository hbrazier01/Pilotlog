/**
 * schema.mjs — tamper-evident logbook backup, migration snapshot_backup_001.
 *
 * Runs only when PILOTLOG_ACCOUNTS_V2 and PILOTLOG_ENABLE_SNAPSHOT_BACKUP are both on (db.mjs migrate()).
 *   up   : CREATE TABLE / INDEX / FUNCTION / TRIGGER IF NOT EXISTS for four new logbook_snapshot* / snapshot_* tables
 *          (+ a ddl row in accounts_migration_log). Purely additive: no existing table, column or row is changed.
 *   down : drops exactly those tables and functions (+ the log row). Nothing else is touched.
 * Both are idempotent and serialised with a transaction-scoped advisory lock (same pattern as scholarship/schema.mjs).
 *
 * Tables
 *   logbook_snapshots              append-only. One row per snapshot of a pilot's whole logbook: canonical text (TEXT,
 *                                  exact bytes, never JSONB which would reorder keys), SHA-256 fingerprint, entry count,
 *                                  covered date range, reason (import | undo), the import batch. UPDATE, DELETE and
 *                                  TRUNCATE are refused by triggers.
 *   logbook_snapshot_anchors       the anchor-status table: pending -> anchored | failed (retried). The fingerprint is
 *                                  pinned to the snapshot's by a composite foreign key; once anchored the row is frozen;
 *                                  rows are never deleted.
 *   logbook_snapshot_cfi_signatures  append-only, at most one per snapshot: the nullable CFI signature reference
 *                                  (cfi account id + signed_at + the fingerprint signed). Nothing writes it yet.
 *   snapshot_evidence_refs         append-only generic evidence pointer keyed by (subject_type, subject_id), e.g. a future
 *                                  scholarship milestone -> the exact anchored snapshot (and fingerprint) it relied on.
 */
export const SNAPSHOT_MIGRATION = "snapshot_backup_001";
const LOCK_KEY = 727011;

export const SNAPSHOT_TABLES = Object.freeze([
  "snapshot_evidence_refs", "logbook_snapshot_cfi_signatures", "logbook_snapshot_anchors", "logbook_snapshots",
]);
export const SNAPSHOT_FUNCTIONS = Object.freeze(["logbook_snapshot_refuse_change()", "logbook_snapshot_anchor_guard()"]);
export const ANCHOR_STATUSES = Object.freeze(["pending", "anchored", "failed"]);

export const SNAPSHOT_UP_SQL = `
CREATE TABLE IF NOT EXISTS logbook_snapshots (
  id                  TEXT        PRIMARY KEY CHECK (id ~ '^ls_[0-9a-f]{16}$'),
  owner_account_id    TEXT        NOT NULL REFERENCES students(id),
  logbook_ref         TEXT        NOT NULL DEFAULT 'student_docs:entries' CHECK (logbook_ref ~ '^[a-z_]+:[a-z_]+$'),
  seq                 INTEGER     NOT NULL CHECK (seq >= 1),
  reason              TEXT        NOT NULL CHECK (reason IN ('import', 'undo')),
  import_batch_id     TEXT        CHECK (import_batch_id IS NULL OR import_batch_id ~ '^[0-9a-f]{12}$'),
  canonical_format    TEXT        NOT NULL,
  canonical_json      TEXT        NOT NULL,
  fingerprint_sha256  TEXT        NOT NULL CHECK (fingerprint_sha256 ~ '^[0-9a-f]{64}$'),
  entry_count         INTEGER     NOT NULL CHECK (entry_count >= 0),
  entries_from        DATE,
  entries_to          DATE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (entries_from IS NULL OR entries_to IS NULL OR entries_from <= entries_to),
  UNIQUE (owner_account_id, seq),
  UNIQUE (id, fingerprint_sha256)
);
CREATE INDEX IF NOT EXISTS logbook_snapshots_owner_idx ON logbook_snapshots (owner_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS logbook_snapshot_anchors (
  snapshot_id         TEXT        PRIMARY KEY,
  fingerprint_sha256  TEXT        NOT NULL,
  status              TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'anchored', 'failed')),
  attempts            INTEGER     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at     TIMESTAMPTZ DEFAULT now(),
  last_error          TEXT        CHECK (last_error IS NULL OR length(last_error) <= 500),
  adapter             TEXT,
  network             TEXT,
  contract_address    TEXT,
  tx_id               TEXT,
  block_height        BIGINT,
  block_hash          TEXT,
  onchain_ref         TEXT,
  anchored_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (snapshot_id, fingerprint_sha256) REFERENCES logbook_snapshots (id, fingerprint_sha256),
  CHECK (status <> 'anchored' OR (tx_id IS NOT NULL AND network IS NOT NULL AND anchored_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS logbook_snapshot_anchors_due_idx ON logbook_snapshot_anchors (next_attempt_at) WHERE status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS logbook_snapshot_cfi_signatures (
  snapshot_id         TEXT        PRIMARY KEY,
  fingerprint_sha256  TEXT        NOT NULL,
  cfi_account_id      TEXT        NOT NULL REFERENCES students(id),
  signed_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  method              TEXT        NOT NULL DEFAULT 'session_attestation' CHECK (method IN ('session_attestation', 'passkey')),
  signature_ref       TEXT        CHECK (signature_ref IS NULL OR length(signature_ref) <= 200),
  FOREIGN KEY (snapshot_id, fingerprint_sha256) REFERENCES logbook_snapshots (id, fingerprint_sha256)
);

CREATE TABLE IF NOT EXISTS snapshot_evidence_refs (
  id                     BIGSERIAL   PRIMARY KEY,
  subject_type           TEXT        NOT NULL CHECK (subject_type ~ '^[a-z][a-z0-9_]{1,39}$'),
  subject_id             TEXT        NOT NULL CHECK (length(subject_id) BETWEEN 1 AND 80),
  snapshot_id            TEXT        NOT NULL,
  fingerprint_sha256     TEXT        NOT NULL,
  created_by_account_id  TEXT        REFERENCES students(id),
  note                   TEXT        CHECK (note IS NULL OR length(note) <= 200),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (snapshot_id, fingerprint_sha256) REFERENCES logbook_snapshots (id, fingerprint_sha256),
  UNIQUE (subject_type, subject_id, snapshot_id)
);
CREATE INDEX IF NOT EXISTS snapshot_evidence_refs_snapshot_idx ON snapshot_evidence_refs (snapshot_id);

CREATE OR REPLACE FUNCTION logbook_snapshot_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION '%: rows are append-only (% refused)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'insufficient_privilege';
END
$fn$;

DROP TRIGGER IF EXISTS logbook_snapshots_append_only ON logbook_snapshots;
CREATE TRIGGER logbook_snapshots_append_only BEFORE UPDATE OR DELETE ON logbook_snapshots
  FOR EACH ROW EXECUTE FUNCTION logbook_snapshot_refuse_change();
DROP TRIGGER IF EXISTS logbook_snapshots_no_truncate ON logbook_snapshots;
CREATE TRIGGER logbook_snapshots_no_truncate BEFORE TRUNCATE ON logbook_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION logbook_snapshot_refuse_change();

DROP TRIGGER IF EXISTS logbook_snapshot_cfi_signatures_append_only ON logbook_snapshot_cfi_signatures;
CREATE TRIGGER logbook_snapshot_cfi_signatures_append_only BEFORE UPDATE OR DELETE ON logbook_snapshot_cfi_signatures
  FOR EACH ROW EXECUTE FUNCTION logbook_snapshot_refuse_change();
DROP TRIGGER IF EXISTS logbook_snapshot_cfi_signatures_no_truncate ON logbook_snapshot_cfi_signatures;
CREATE TRIGGER logbook_snapshot_cfi_signatures_no_truncate BEFORE TRUNCATE ON logbook_snapshot_cfi_signatures
  FOR EACH STATEMENT EXECUTE FUNCTION logbook_snapshot_refuse_change();

DROP TRIGGER IF EXISTS snapshot_evidence_refs_append_only ON snapshot_evidence_refs;
CREATE TRIGGER snapshot_evidence_refs_append_only BEFORE UPDATE OR DELETE ON snapshot_evidence_refs
  FOR EACH ROW EXECUTE FUNCTION logbook_snapshot_refuse_change();
DROP TRIGGER IF EXISTS snapshot_evidence_refs_no_truncate ON snapshot_evidence_refs;
CREATE TRIGGER snapshot_evidence_refs_no_truncate BEFORE TRUNCATE ON snapshot_evidence_refs
  FOR EACH STATEMENT EXECUTE FUNCTION logbook_snapshot_refuse_change();

-- Anchor rows move pending -> anchored | failed -> (retry) -> anchored. Never deleted; snapshot and fingerprint
-- never change; an anchored row is frozen.
CREATE OR REPLACE FUNCTION logbook_snapshot_anchor_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'logbook_snapshot_anchors: rows are never deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.snapshot_id IS DISTINCT FROM OLD.snapshot_id OR NEW.fingerprint_sha256 IS DISTINCT FROM OLD.fingerprint_sha256 THEN
    RAISE EXCEPTION 'logbook_snapshot_anchors: snapshot and fingerprint are fixed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'anchored' THEN
    RAISE EXCEPTION 'logbook_snapshot_anchors: an anchored row is final' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS logbook_snapshot_anchors_guard ON logbook_snapshot_anchors;
CREATE TRIGGER logbook_snapshot_anchors_guard BEFORE UPDATE OR DELETE ON logbook_snapshot_anchors
  FOR EACH ROW EXECUTE FUNCTION logbook_snapshot_anchor_guard();
DROP TRIGGER IF EXISTS logbook_snapshot_anchors_no_truncate ON logbook_snapshot_anchors;
CREATE TRIGGER logbook_snapshot_anchors_no_truncate BEFORE TRUNCATE ON logbook_snapshot_anchors
  FOR EACH STATEMENT EXECUTE FUNCTION logbook_snapshot_refuse_change();
`;

export const SNAPSHOT_DOWN_SQL = [
  ...SNAPSHOT_TABLES.map((t) => "DROP TABLE IF EXISTS " + t + ";"),
  ...SNAPSHOT_FUNCTIONS.map((f) => "DROP FUNCTION IF EXISTS " + f + ";"),
].join("\n");

async function inTx(db, fn) {
  const isPool = typeof db.totalCount === "number";
  const client = isPool ? await db.connect() : db;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    if (client !== db) client.release();
  }
}

/** Apply (idempotent). Requires the accounts v2 schema (students, accounts_migration_log). */
export async function migrateSnapshots(db) {
  if (!db) throw new Error("migrateSnapshots requires a pg Pool or Client");
  return inTx(db, async (c) => {
    await c.query(SNAPSHOT_UP_SQL);
    const r = await c.query(
      "INSERT INTO accounts_migration_log (kind, name, mode, detail) VALUES ('ddl', $1, 'apply', '{}') ON CONFLICT (name) WHERE kind = 'ddl' DO NOTHING",
      [SNAPSHOT_MIGRATION]);
    return { applied: r.rowCount > 0 };
  });
}

/** Reverse (idempotent). Drops only the four snapshot tables, their two functions and their own log row. */
export async function rollbackSnapshots(db) {
  if (!db) throw new Error("rollbackSnapshots requires a pg Pool or Client");
  return inTx(db, async (c) => {
    const { rows } = await c.query("SELECT to_regclass('logbook_snapshots') IS NOT NULL AS present");
    await c.query(SNAPSHOT_DOWN_SQL);
    await c.query("DELETE FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [SNAPSHOT_MIGRATION]);
    return { rolledBack: rows[0].present === true };
  });
}
