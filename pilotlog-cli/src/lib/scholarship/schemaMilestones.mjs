/**
 * schemaMilestones.mjs — scholarship Phase 1: multi-milestone schedules + verification/payout split.
 * Migration scholarship_002_milestones_payouts. Runs after scholarship_001_awards, only when PILOTLOG_ACCOUNTS_V2 and
 * PILOTLOG_ENABLE_SCHOLARSHIP are both on (db.mjs migrate()).
 *
 *   up    : CREATE TABLE / INDEX IF NOT EXISTS for four new tables, their trigger functions and triggers, plus two
 *           guard triggers on scholarship_001 tables (rules, awards) and append-only triggers on scholarship_events.
 *           Purely additive: no existing table, column, constraint, function or row from scholarship_001 is changed.
 *   down  : drops exactly what up created (the four tables, the new triggers and functions, and its ddl log row).
 * Both are idempotent and serialised with the same transaction-scoped advisory lock as scholarship_001.
 *
 * Layers (kept separate on purpose):
 *   schedule      scholarship_milestones                 the award's ordered milestones (kind, amount in cents, target).
 *                                                         Locked at issuance (UPDATE/DELETE refused); sums to the award total.
 *   verification  scholarship_milestone_verifications    the assigned CFI's confirmation of one milestone + evidence
 *                                                         commitment (evidence_sha256) -> the milestone is Payable.
 *   disbursement  scholarship_disbursements              the sponsor's record that a Payable milestone (or a PR #59
 *                                                         single-rule installment) was paid OUTSIDE PilotLog -> Paid.
 *                                                         funding_source 'usd_manual' only for Phase 1; a later source
 *                                                         (e.g. 'stablecoin_escrow') is a new CHECK value + funding_detail,
 *                                                         without changing the schedule or verification layers.
 *   history       scholarship_lesson_corrections         append-only old/new values when a dual-time entry is edited/deleted.
 * Nothing here moves money.
 */
export const SCHOLARSHIP_MILESTONES_MIGRATION = "scholarship_002_milestones_payouts";
const LOCK_KEY = 727006; // same key as scholarship_001, so the two never interleave

export const SCHOLARSHIP_MILESTONE_TABLES = Object.freeze([
  "scholarship_disbursements", "scholarship_milestone_verifications", "scholarship_milestones", "scholarship_lesson_corrections",
]);
export const MILESTONE_KIND_SQL = "('onboarding', 'cumulative_lessons', 'progress_review', 'first_solo')";
export const FUNDING_SOURCES = Object.freeze(["usd_manual"]);
export const PAYOUT_METHODS = Object.freeze(["ach", "check", "wire", "other"]);

export const SCHOLARSHIP_MILESTONES_UP_SQL = `
-- ── schedule ──
CREATE TABLE IF NOT EXISTS scholarship_milestones (
  id            TEXT        PRIMARY KEY CHECK (id ~ '^ms_[0-9a-f]{16}$'),
  award_id      TEXT        NOT NULL REFERENCES scholarship_awards(id),
  position      INT         NOT NULL CHECK (position BETWEEN 1 AND 12),
  kind          TEXT        NOT NULL CHECK (kind IN ${MILESTONE_KIND_SQL}),
  amount_cents  BIGINT      NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000),
  target_count  INT         CHECK (target_count BETWEEN 1 AND 200),
  solo_rule     TEXT        CHECK (solo_rule IN ('first_ever_solo', 'any_solo')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_milestones_position_uq UNIQUE (award_id, position),
  CONSTRAINT scholarship_milestones_id_award_uq UNIQUE (id, award_id),
  CONSTRAINT scholarship_milestones_shape_ck CHECK (((kind = 'cumulative_lessons') = (target_count IS NOT NULL)) AND ((kind = 'first_solo') = (solo_rule IS NOT NULL)))
);
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_milestones_onboarding_uq ON scholarship_milestones (award_id) WHERE kind = 'onboarding';
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_milestones_review_uq     ON scholarship_milestones (award_id) WHERE kind = 'progress_review';
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_milestones_solo_uq       ON scholarship_milestones (award_id) WHERE kind = 'first_solo';
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_milestones_target_uq     ON scholarship_milestones (award_id, target_count) WHERE kind = 'cumulative_lessons';

-- ── verification: one row per milestone, written only when the assigned CFI confirms it (status 'payable') ──
CREATE TABLE IF NOT EXISTS scholarship_milestone_verifications (
  id                      TEXT        PRIMARY KEY CHECK (id ~ '^mv_[0-9a-f]{16}$'),
  award_id                TEXT        NOT NULL REFERENCES scholarship_awards(id),
  milestone_id            TEXT        NOT NULL,
  kind                    TEXT        NOT NULL CHECK (kind IN ${MILESTONE_KIND_SQL}),
  status                  TEXT        NOT NULL DEFAULT 'payable' CHECK (status IN ('payable')),
  payable_cents           BIGINT      NOT NULL CHECK (payable_cents > 0),
  payee_id                TEXT        NOT NULL REFERENCES scholarship_payees(id),
  earned_by_account_id    TEXT        NOT NULL REFERENCES students(id),
  confirmed_by_account_id TEXT        NOT NULL REFERENCES students(id),
  confirmed_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  entry_ids               TEXT[]      NOT NULL DEFAULT '{}',
  review_notes            TEXT,
  solo_rule               TEXT        CHECK (solo_rule IN ('first_ever_solo', 'any_solo')),
  first_solo_attested_by  TEXT        REFERENCES students(id),
  first_solo_attested_at  TIMESTAMPTZ,
  evidence                JSONB       NOT NULL,
  evidence_salt           TEXT        NOT NULL CHECK (evidence_salt ~ '^[0-9a-f]{32}$'),
  evidence_sha256         TEXT        NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  proof_json              JSONB,
  CONSTRAINT scholarship_mv_milestone_uq UNIQUE (milestone_id),
  CONSTRAINT scholarship_mv_id_award_uq UNIQUE (id, award_id),
  CONSTRAINT scholarship_mv_milestone_fk FOREIGN KEY (milestone_id, award_id) REFERENCES scholarship_milestones (id, award_id),
  CONSTRAINT scholarship_mv_reviewer_ck CHECK (confirmed_by_account_id <> earned_by_account_id),
  CONSTRAINT scholarship_mv_notes_ck CHECK (((kind = 'progress_review') = (review_notes IS NOT NULL))
    AND (review_notes IS NULL OR length(btrim(review_notes)) BETWEEN 1 AND 4000)),
  CONSTRAINT scholarship_mv_entries_ck CHECK (kind IN ('cumulative_lessons', 'first_solo') OR cardinality(entry_ids) = 0),
  CONSTRAINT scholarship_mv_attest_ck CHECK (
    (kind <> 'first_solo' AND solo_rule IS NULL AND first_solo_attested_by IS NULL AND first_solo_attested_at IS NULL)
    OR (kind = 'first_solo' AND cardinality(entry_ids) = 1 AND solo_rule = 'first_ever_solo' AND first_solo_attested_by = confirmed_by_account_id AND first_solo_attested_at IS NOT NULL)
    OR (kind = 'first_solo' AND cardinality(entry_ids) = 1 AND solo_rule = 'any_solo' AND first_solo_attested_by IS NULL AND first_solo_attested_at IS NULL))
);
CREATE INDEX IF NOT EXISTS scholarship_mv_award_idx ON scholarship_milestone_verifications (award_id);

-- ── disbursement / funding: the sponsor's record of a payment made outside PilotLog (status 'paid') ──
CREATE TABLE IF NOT EXISTS scholarship_disbursements (
  id                     TEXT        PRIMARY KEY CHECK (id ~ '^ds_[0-9a-f]{16}$'),
  award_id               TEXT        NOT NULL REFERENCES scholarship_awards(id),
  verification_id        TEXT,
  installment_id         TEXT        REFERENCES scholarship_installments(id),
  status                 TEXT        NOT NULL DEFAULT 'paid' CHECK (status IN ('paid')),
  funding_source         TEXT        NOT NULL DEFAULT 'usd_manual' CHECK (funding_source IN ('usd_manual')),
  amount_cents           BIGINT      NOT NULL CHECK (amount_cents > 0),
  currency               TEXT        NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  payee_id               TEXT        NOT NULL REFERENCES scholarship_payees(id),
  method                 TEXT        CHECK (method IN ('ach', 'check', 'wire', 'other')),
  reference_note         TEXT        CHECK (length(btrim(reference_note)) BETWEEN 1 AND 200),
  payment_date           DATE        NOT NULL,
  paid_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by_account_id TEXT        NOT NULL REFERENCES students(id),
  funding_detail         JSONB       NOT NULL DEFAULT '{}',
  CONSTRAINT scholarship_ds_verification_fk FOREIGN KEY (verification_id, award_id) REFERENCES scholarship_milestone_verifications (id, award_id),
  CONSTRAINT scholarship_ds_target_ck CHECK ((verification_id IS NULL) <> (installment_id IS NULL)),
  CONSTRAINT scholarship_ds_verification_uq UNIQUE (verification_id),
  CONSTRAINT scholarship_ds_installment_uq UNIQUE (installment_id),
  CONSTRAINT scholarship_ds_manual_ck CHECK (funding_source <> 'usd_manual'
    OR (method IS NOT NULL AND reference_note IS NOT NULL AND funding_detail = '{}'::jsonb))
);
CREATE INDEX IF NOT EXISTS scholarship_ds_award_idx ON scholarship_disbursements (award_id);

-- ── append-only history of corrections to dual-time (lesson) entries; same pattern as scholarship_entry_corrections ──
CREATE TABLE IF NOT EXISTS scholarship_lesson_corrections (
  id                BIGSERIAL   PRIMARY KEY,
  student_id        TEXT        NOT NULL REFERENCES students(id),
  entry_id          TEXT        NOT NULL,
  kind              TEXT        NOT NULL CHECK (kind IN ('edit', 'delete')),
  old_date          TEXT,
  old_dual_tenths   INT         NOT NULL CHECK (old_dual_tenths >= 0),
  new_date          TEXT,
  new_dual_tenths   INT         CHECK (new_dual_tenths >= 0),
  changed_by        TEXT        NOT NULL REFERENCES students(id),
  changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_lesson_corrections_kind_ck CHECK ((kind = 'delete') = (new_dual_tenths IS NULL))
);
CREATE INDEX IF NOT EXISTS scholarship_lesson_corrections_student_idx ON scholarship_lesson_corrections (student_id, changed_at);

CREATE OR REPLACE FUNCTION scholarship_ms_refuse_change() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'scholarship_append_only: % on % is not allowed', TG_OP, TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_milestones_locked ON scholarship_milestones;
CREATE TRIGGER scholarship_milestones_locked BEFORE UPDATE OR DELETE ON scholarship_milestones FOR EACH ROW EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_mv_append_only ON scholarship_milestone_verifications;
CREATE TRIGGER scholarship_mv_append_only BEFORE UPDATE OR DELETE ON scholarship_milestone_verifications FOR EACH ROW EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_ds_append_only ON scholarship_disbursements;
CREATE TRIGGER scholarship_ds_append_only BEFORE UPDATE OR DELETE ON scholarship_disbursements FOR EACH ROW EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_lesson_corrections_append_only ON scholarship_lesson_corrections;
CREATE TRIGGER scholarship_lesson_corrections_append_only BEFORE UPDATE OR DELETE ON scholarship_lesson_corrections FOR EACH ROW EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_events_append_only ON scholarship_events;
CREATE TRIGGER scholarship_events_append_only BEFORE UPDATE OR DELETE ON scholarship_events FOR EACH ROW EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_ms_no_truncate ON scholarship_milestones;
CREATE TRIGGER scholarship_ms_no_truncate BEFORE TRUNCATE ON scholarship_milestones FOR EACH STATEMENT EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_mv_no_truncate ON scholarship_milestone_verifications;
CREATE TRIGGER scholarship_mv_no_truncate BEFORE TRUNCATE ON scholarship_milestone_verifications FOR EACH STATEMENT EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_ds_no_truncate ON scholarship_disbursements;
CREATE TRIGGER scholarship_ds_no_truncate BEFORE TRUNCATE ON scholarship_disbursements FOR EACH STATEMENT EXECUTE FUNCTION scholarship_ms_refuse_change();
DROP TRIGGER IF EXISTS scholarship_lc_no_truncate ON scholarship_lesson_corrections;
CREATE TRIGGER scholarship_lc_no_truncate BEFORE TRUNCATE ON scholarship_lesson_corrections FOR EACH STATEMENT EXECUTE FUNCTION scholarship_ms_refuse_change();

-- Schedule integrity, checked at COMMIT (deferred): the milestones of an award sum to its amount, and an award is EITHER a
-- PR #59 single-rule award (scholarship_rules) OR a schedule award (scholarship_milestones), never both.
CREATE OR REPLACE FUNCTION scholarship_ms_schedule_check() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE total bigint; amt bigint;
BEGIN
  SELECT amount_cents INTO amt FROM scholarship_awards WHERE id = NEW.award_id;
  SELECT COALESCE(sum(amount_cents), 0) INTO total FROM scholarship_milestones WHERE award_id = NEW.award_id;
  IF total IS DISTINCT FROM amt THEN
    RAISE EXCEPTION 'scholarship_schedule_sum: milestones of % sum to % cents, award is % cents', NEW.award_id, total, amt USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM scholarship_rules WHERE award_id = NEW.award_id) THEN
    RAISE EXCEPTION 'scholarship_schedule_mixed: award % already has a single rule', NEW.award_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_ms_schedule_check ON scholarship_milestones;
CREATE CONSTRAINT TRIGGER scholarship_ms_schedule_check AFTER INSERT ON scholarship_milestones
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION scholarship_ms_schedule_check();

CREATE OR REPLACE FUNCTION scholarship_ms_rule_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF EXISTS (SELECT 1 FROM scholarship_milestones WHERE award_id = NEW.award_id) THEN
    RAISE EXCEPTION 'scholarship_schedule_mixed: award % has a milestone schedule', NEW.award_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_rules_schedule_guard ON scholarship_rules;
CREATE TRIGGER scholarship_rules_schedule_guard BEFORE INSERT ON scholarship_rules FOR EACH ROW EXECUTE FUNCTION scholarship_ms_rule_guard();

-- Verification guard. Takes a shared lock on the award row (serialises with a concurrent replace), then requires: an ACTIVE
-- award; the confirmer is the award's assigned CFI and the earner its recipient; the payee and amount match the schedule;
-- the kind matches the milestone; cumulative lessons name at least target_count DISTINCT entries.
CREATE OR REPLACE FUNCTION scholarship_mv_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE a record; m record;
BEGIN
  SELECT status, cfi_account_id, recipient_account_id, payee_id INTO a FROM scholarship_awards WHERE id = NEW.award_id FOR SHARE;
  IF a.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'scholarship_award_not_active: award % is % and cannot become payable', NEW.award_id, COALESCE(a.status, 'missing') USING ERRCODE = 'check_violation';
  END IF;
  SELECT kind, amount_cents, target_count, solo_rule INTO m FROM scholarship_milestones WHERE id = NEW.milestone_id AND award_id = NEW.award_id;
  IF m.kind IS DISTINCT FROM NEW.kind OR m.amount_cents IS DISTINCT FROM NEW.payable_cents OR m.solo_rule IS DISTINCT FROM NEW.solo_rule THEN
    RAISE EXCEPTION 'scholarship_mv_mismatch: verification does not match milestone %', NEW.milestone_id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.confirmed_by_account_id IS DISTINCT FROM a.cfi_account_id OR NEW.earned_by_account_id IS DISTINCT FROM a.recipient_account_id OR NEW.payee_id IS DISTINCT FROM a.payee_id THEN
    RAISE EXCEPTION 'scholarship_mv_parties: confirmer must be the assigned CFI, earner the recipient, payee the award payee' USING ERRCODE = 'check_violation';
  END IF;
  IF m.kind = 'cumulative_lessons' AND ((SELECT count(DISTINCT x) FROM unnest(NEW.entry_ids) x) < m.target_count
      OR (SELECT count(DISTINCT x) FROM unnest(NEW.entry_ids) x) <> cardinality(NEW.entry_ids)
      OR EXISTS (SELECT 1 FROM unnest(NEW.entry_ids) x WHERE x !~ '^[0-9a-f]{16}$')) THEN
    RAISE EXCEPTION 'scholarship_mv_entries: needs at least % distinct qualifying entries', m.target_count USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_mv_guard ON scholarship_milestone_verifications;
CREATE TRIGGER scholarship_mv_guard BEFORE INSERT ON scholarship_milestone_verifications FOR EACH ROW EXECUTE FUNCTION scholarship_mv_guard();

-- Disbursement guard: only for an already verified (payable) milestone or PR #59 installment of an ACTIVE award, recorded by
-- that award's sponsor, for exactly the verified amount and payee. (The FK makes "no verification" impossible; this adds
-- the rest.)
CREATE OR REPLACE FUNCTION scholarship_ds_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE a record; v record;
BEGIN
  SELECT status, sponsor_account_id INTO a FROM scholarship_awards WHERE id = NEW.award_id FOR SHARE;
  IF a.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'scholarship_award_not_active: award % is % and cannot be paid', NEW.award_id, COALESCE(a.status, 'missing') USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.recorded_by_account_id IS DISTINCT FROM a.sponsor_account_id THEN
    RAISE EXCEPTION 'scholarship_ds_sponsor: only the award sponsor records a payout' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.verification_id IS NOT NULL THEN
    SELECT award_id, status, payable_cents, payee_id INTO v FROM scholarship_milestone_verifications WHERE id = NEW.verification_id;
  ELSE
    SELECT award_id, status, payable_cents, payee_id INTO v FROM scholarship_installments WHERE id = NEW.installment_id;
  END IF;
  IF v.status IS DISTINCT FROM 'payable' OR v.award_id IS DISTINCT FROM NEW.award_id THEN
    RAISE EXCEPTION 'scholarship_ds_not_payable: nothing verified to pay' USING ERRCODE = 'check_violation';
  END IF;
  IF v.payable_cents IS DISTINCT FROM NEW.amount_cents OR v.payee_id IS DISTINCT FROM NEW.payee_id THEN
    RAISE EXCEPTION 'scholarship_ds_mismatch: payout must match the verified amount and payee' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_ds_guard ON scholarship_disbursements;
CREATE TRIGGER scholarship_ds_guard BEFORE INSERT ON scholarship_disbursements FOR EACH ROW EXECUTE FUNCTION scholarship_ds_guard();

-- An award with any verified milestone can't be replaced (same rule as PR #59's installments).
CREATE OR REPLACE FUNCTION scholarship_ms_award_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.status = 'replaced' AND OLD.status = 'active' AND EXISTS (SELECT 1 FROM scholarship_milestone_verifications WHERE award_id = OLD.id) THEN
    RAISE EXCEPTION 'scholarship_award_payable: an award with a payable milestone cannot be replaced' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_awards_milestone_guard ON scholarship_awards;
CREATE TRIGGER scholarship_awards_milestone_guard BEFORE UPDATE ON scholarship_awards FOR EACH ROW EXECUTE FUNCTION scholarship_ms_award_guard();

-- Dual-time corrections (entries with dual > 0 before or after): old/new date and dual tenths only. Never remarks,
-- aircraft or airports. Same transaction as the logbook write.
CREATE OR REPLACE FUNCTION scholarship_dual_tenths(e jsonb) RETURNS int LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE WHEN jsonb_typeof(e) = 'object' AND (e->>'dual') ~ '^[0-9]+([.][0-9]+)?$' THEN round((e->>'dual')::numeric * 10)::int ELSE 0 END
$fn$;
CREATE OR REPLACE FUNCTION scholarship_log_lesson_corrections() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  eid text; oe jsonb; ne jsonb; newdoc jsonb; ot int; nt int;
BEGIN
  IF NEW.kind <> 'entries' OR jsonb_typeof(OLD.doc) <> 'array' THEN RETURN NEW; END IF;
  newdoc := CASE WHEN jsonb_typeof(NEW.doc) = 'array' THEN NEW.doc ELSE '[]'::jsonb END;
  FOR eid IN
    SELECT x->>'id' FROM jsonb_array_elements(OLD.doc) x WHERE scholarship_dual_tenths(x) > 0
    UNION
    SELECT x->>'id' FROM jsonb_array_elements(newdoc) x WHERE scholarship_dual_tenths(x) > 0
  LOOP
    CONTINUE WHEN eid IS NULL;
    SELECT x INTO oe FROM jsonb_array_elements(OLD.doc) x WHERE x->>'id' = eid LIMIT 1;
    CONTINUE WHEN oe IS NULL;
    SELECT x INTO ne FROM jsonb_array_elements(newdoc) x WHERE x->>'id' = eid LIMIT 1;
    ot := scholarship_dual_tenths(oe);
    IF ne IS NULL THEN
      INSERT INTO scholarship_lesson_corrections (student_id, entry_id, kind, old_date, old_dual_tenths, changed_by)
        VALUES (NEW.student_id, eid, 'delete', oe->>'date', ot, NEW.student_id);
    ELSE
      nt := scholarship_dual_tenths(ne);
      IF (oe->>'date') IS DISTINCT FROM (ne->>'date') OR ot <> nt THEN
        INSERT INTO scholarship_lesson_corrections (student_id, entry_id, kind, old_date, old_dual_tenths, new_date, new_dual_tenths, changed_by)
          VALUES (NEW.student_id, eid, 'edit', oe->>'date', ot, ne->>'date', nt, NEW.student_id);
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS scholarship_log_lesson_corrections ON student_docs;
CREATE TRIGGER scholarship_log_lesson_corrections AFTER UPDATE ON student_docs
  FOR EACH ROW WHEN (NEW.kind = 'entries') EXECUTE FUNCTION scholarship_log_lesson_corrections();
`;

export const SCHOLARSHIP_MILESTONES_DOWN_SQL = [
  "DROP TRIGGER IF EXISTS scholarship_log_lesson_corrections ON student_docs;",
  "DO $do$ BEGIN IF to_regclass('scholarship_events') IS NOT NULL THEN DROP TRIGGER IF EXISTS scholarship_events_append_only ON scholarship_events; END IF; END $do$;",
  "DO $do$ BEGIN IF to_regclass('scholarship_rules') IS NOT NULL THEN DROP TRIGGER IF EXISTS scholarship_rules_schedule_guard ON scholarship_rules; END IF; END $do$;",
  "DO $do$ BEGIN IF to_regclass('scholarship_awards') IS NOT NULL THEN DROP TRIGGER IF EXISTS scholarship_awards_milestone_guard ON scholarship_awards; END IF; END $do$;",
  ...SCHOLARSHIP_MILESTONE_TABLES.map((t) => "DROP TABLE IF EXISTS " + t + ";"),
  ...["scholarship_log_lesson_corrections()", "scholarship_dual_tenths(jsonb)", "scholarship_ms_award_guard()", "scholarship_ds_guard()",
    "scholarship_mv_guard()", "scholarship_ms_rule_guard()", "scholarship_ms_schedule_check()", "scholarship_ms_refuse_change()"].map((f) => "DROP FUNCTION IF EXISTS " + f + ";"),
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

/** Apply (idempotent). Requires scholarship_001_awards (and so the accounts v2 schema). */
export async function migrateScholarshipMilestones(db) {
  if (!db) throw new Error("migrateScholarshipMilestones requires a pg Pool or Client");
  return inTx(db, async (c) => {
    const { rows } = await c.query("SELECT to_regclass('scholarship_awards') IS NOT NULL AS present");
    if (!rows[0].present) throw new Error("scholarship_001_awards must be applied first");
    await c.query(SCHOLARSHIP_MILESTONES_UP_SQL);
    const r = await c.query(
      "INSERT INTO accounts_migration_log (kind, name, mode, detail) VALUES ('ddl', $1, 'apply', '{}') ON CONFLICT (name) WHERE kind = 'ddl' DO NOTHING",
      [SCHOLARSHIP_MILESTONES_MIGRATION]);
    return { applied: r.rowCount > 0 };
  });
}

/** Reverse (idempotent). Drops only what scholarship_002 created; scholarship_001 tables and rows are untouched. */
export async function rollbackScholarshipMilestones(db) {
  if (!db) throw new Error("rollbackScholarshipMilestones requires a pg Pool or Client");
  return inTx(db, async (c) => {
    const { rows } = await c.query("SELECT to_regclass('scholarship_milestones') IS NOT NULL AS present");
    await c.query(SCHOLARSHIP_MILESTONES_DOWN_SQL);
    const log = await c.query("SELECT to_regclass('accounts_migration_log') IS NOT NULL AS present");
    if (log.rows[0].present) await c.query("DELETE FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [SCHOLARSHIP_MILESTONES_MIGRATION]);
    return { rolledBack: rows[0].present === true };
  });
}
