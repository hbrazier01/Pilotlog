/**
 * schema.mjs — scholarship sponsor side (prototype), migration scholarship_001_awards.
 *
 * Runs only when PILOTLOG_ACCOUNTS_V2 and PILOTLOG_ENABLE_SCHOLARSHIP are both on (db.mjs migrate()), after the
 * accounts v2 schema. Same pattern as countdownStore.mjs:
 *   up    : CREATE TABLE / INDEX IF NOT EXISTS for seven new scholarship_* tables (+ a ddl row in accounts_migration_log).
 *           Purely additive: no existing table, column, constraint or row is changed.
 *   down  : DROP TABLE IF EXISTS for those six tables only (+ removes the ddl log row). Nothing else is touched.
 * Both are idempotent and serialised with a transaction-scoped advisory lock.
 *
 * Accounts are the existing accounts v2 "students" rows. A sponsor or CFI is an account with a row in
 * scholarship_roles; there is no public route that grants a role (the operator script scripts/scholarship-grant-role.mjs does).
 *
 * Recipients are NOT looked up by email. The sponsor issues an award with no recipient and gets a single-use invite code
 * (stored only as a sha256 hash in scholarship_invites); the student redeems it while signed in, which sets the recipient.
 *
 * Money: integer cents and basis points only. "payable" is the only stored installment state; it records that the
 * installment is owed to the payee. Nothing here pays, schedules or transfers anything.
 *
 * Proof-ready shape (no proof code here): each confirmation stores a canonical evidence document, a random salt and
 * evidence_sha256 = sha256(salt || canonical JSON). A later privacy-preserving proof can bind to that commitment
 * without the evidence itself having to be shown. proof_json is reserved and nothing writes it.
 */
export const SCHOLARSHIP_MIGRATION = "scholarship_001_awards";
const LOCK_KEY = 727006;

export const SCHOLARSHIP_TABLES = Object.freeze([
  "scholarship_events", "scholarship_installments", "scholarship_invites", "scholarship_rules", "scholarship_awards", "scholarship_payees", "scholarship_roles",
]);

export const SCHOLARSHIP_UP_SQL = `
CREATE TABLE IF NOT EXISTS scholarship_roles (
  account_id   TEXT        NOT NULL REFERENCES students(id),
  role         TEXT        NOT NULL CHECK (role IN ('sponsor', 'cfi')),
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  granted_by   TEXT        NOT NULL DEFAULT 'operator',
  PRIMARY KEY (account_id, role)
);

CREATE TABLE IF NOT EXISTS scholarship_payees (
  id           TEXT        PRIMARY KEY CHECK (id ~ '^py_[0-9a-f]{16}$'),
  name         TEXT        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  kind         TEXT        NOT NULL DEFAULT 'school' CHECK (kind IN ('school')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scholarship_awards (
  id                   TEXT        PRIMARY KEY CHECK (id ~ '^aw_[0-9a-f]{16}$'),
  sponsor_account_id   TEXT        NOT NULL REFERENCES students(id),
  recipient_account_id TEXT        REFERENCES students(id),  -- NULL until the student redeems the invite code
  cfi_account_id       TEXT        NOT NULL REFERENCES students(id),
  payee_id             TEXT        NOT NULL REFERENCES scholarship_payees(id),
  title                TEXT        NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  amount_cents         BIGINT      NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000),
  currency             TEXT        NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  starts_on            DATE        NOT NULL,
  ends_on              DATE        NOT NULL,
  status               TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_awards_period_ck CHECK (ends_on >= starts_on),
  CONSTRAINT scholarship_awards_parties_ck CHECK (recipient_account_id <> cfi_account_id
    AND recipient_account_id <> sponsor_account_id AND cfi_account_id <> sponsor_account_id)
);
CREATE INDEX IF NOT EXISTS scholarship_awards_sponsor_idx   ON scholarship_awards (sponsor_account_id);
CREATE INDEX IF NOT EXISTS scholarship_awards_recipient_idx ON scholarship_awards (recipient_account_id);
CREATE INDEX IF NOT EXISTS scholarship_awards_cfi_idx       ON scholarship_awards (cfi_account_id);

-- Milestone rules of an award. One rule per milestone per award (one milestone per award in this prototype). Percent in
-- basis points (2000 = 20%). solo_rule is the sponsor's choice at issue time: first_ever_solo (default) or any_solo.
CREATE TABLE IF NOT EXISTS scholarship_rules (
  id            TEXT        PRIMARY KEY CHECK (id ~ '^ru_[0-9a-f]{16}$'),
  award_id      TEXT        NOT NULL REFERENCES scholarship_awards(id),
  milestone_key TEXT        NOT NULL CHECK (milestone_key IN ('first_solo')),
  percent_bp    INT         NOT NULL CHECK (percent_bp > 0 AND percent_bp <= 10000),
  solo_rule     TEXT        NOT NULL DEFAULT 'first_ever_solo' CHECK (solo_rule IN ('first_ever_solo', 'any_solo')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT scholarship_rules_award_milestone_uq UNIQUE (award_id, milestone_key)
);

-- Single-use invite code for an award's recipient. Only the sha256 of the (normalised) code is stored; the code itself is
-- shown to the sponsor once. At most one live (unredeemed, unrevoked) code per award, and at most one redemption per award.
CREATE TABLE IF NOT EXISTS scholarship_invites (
  id                   TEXT        PRIMARY KEY CHECK (id ~ '^iv_[0-9a-f]{16}$'),
  award_id             TEXT        NOT NULL REFERENCES scholarship_awards(id),
  code_sha256          TEXT        NOT NULL UNIQUE CHECK (code_sha256 ~ '^[0-9a-f]{64}$'),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at           TIMESTAMPTZ NOT NULL,
  revoked_at           TIMESTAMPTZ,
  redeemed_by_account_id TEXT      REFERENCES students(id),
  redeemed_at          TIMESTAMPTZ,
  CONSTRAINT scholarship_invites_redeemed_ck CHECK ((redeemed_by_account_id IS NULL) = (redeemed_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_invites_live_uq ON scholarship_invites (award_id) WHERE redeemed_at IS NULL AND revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS scholarship_invites_redeemed_uq ON scholarship_invites (award_id) WHERE redeemed_at IS NOT NULL;

-- A row exists only once the assigned CFI confirmed the milestone: status 'payable'. UNIQUE (rule_id) means one
-- installment per rule, whatever the application code does (duplicate or concurrent confirmations).
CREATE TABLE IF NOT EXISTS scholarship_installments (
  id                      TEXT        PRIMARY KEY CHECK (id ~ '^in_[0-9a-f]{16}$'),
  award_id                TEXT        NOT NULL REFERENCES scholarship_awards(id),
  rule_id                 TEXT        NOT NULL REFERENCES scholarship_rules(id),
  status                  TEXT        NOT NULL DEFAULT 'payable' CHECK (status IN ('payable')),
  payable_cents           BIGINT      NOT NULL CHECK (payable_cents > 0),
  payee_id                TEXT        NOT NULL REFERENCES scholarship_payees(id),
  earned_by_account_id    TEXT        NOT NULL REFERENCES students(id),
  confirmed_by_account_id TEXT        NOT NULL REFERENCES students(id),
  confirmed_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  entry_id                TEXT        NOT NULL CHECK (entry_id ~ '^[0-9a-f]{16}$'),
  entry_date              DATE        NOT NULL,
  entry_solo_tenths       INT         NOT NULL CHECK (entry_solo_tenths > 0),
  solo_rule               TEXT        NOT NULL DEFAULT 'first_ever_solo' CHECK (solo_rule IN ('first_ever_solo', 'any_solo')),
  -- The CFI's explicit, separate attestation that this was the student's first-ever solo (who, and when). Required
  -- under first_ever_solo; never written under any_solo.
  first_solo_attested_by  TEXT        REFERENCES students(id),
  first_solo_attested_at  TIMESTAMPTZ,
  evidence                JSONB       NOT NULL,
  evidence_salt           TEXT        NOT NULL CHECK (evidence_salt ~ '^[0-9a-f]{32}$'),
  evidence_sha256         TEXT        NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  proof_json              JSONB,
  CONSTRAINT scholarship_installments_rule_uq UNIQUE (rule_id),
  CONSTRAINT scholarship_installments_reviewer_ck CHECK (confirmed_by_account_id <> earned_by_account_id),
  CONSTRAINT scholarship_installments_attest_ck CHECK (
    (solo_rule = 'first_ever_solo' AND first_solo_attested_by IS NOT NULL AND first_solo_attested_at IS NOT NULL AND first_solo_attested_by = confirmed_by_account_id)
    OR (solo_rule = 'any_solo' AND first_solo_attested_by IS NULL AND first_solo_attested_at IS NULL))
);
CREATE INDEX IF NOT EXISTS scholarship_installments_award_idx ON scholarship_installments (award_id);

-- Append-only audit trail (award created, confirmation accepted or refused and why).
CREATE TABLE IF NOT EXISTS scholarship_events (
  id          BIGSERIAL   PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  award_id    TEXT,
  actor_id    TEXT,
  event       TEXT        NOT NULL,
  detail      JSONB       NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS scholarship_events_award_idx ON scholarship_events (award_id, at);
`;

export const SCHOLARSHIP_DOWN_SQL = SCHOLARSHIP_TABLES.map((t) => "DROP TABLE IF EXISTS " + t + ";").join("\n");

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
export async function migrateScholarship(db) {
  if (!db) throw new Error("migrateScholarship requires a pg Pool or Client");
  return inTx(db, async (c) => {
    await c.query(SCHOLARSHIP_UP_SQL);
    const r = await c.query(
      "INSERT INTO accounts_migration_log (kind, name, mode, detail) VALUES ('ddl', $1, 'apply', '{}') ON CONFLICT (name) WHERE kind = 'ddl' DO NOTHING",
      [SCHOLARSHIP_MIGRATION]);
    return { applied: r.rowCount > 0 };
  });
}

/** Reverse (idempotent). Drops only the scholarship_* tables and their own log row. */
export async function rollbackScholarship(db) {
  if (!db) throw new Error("rollbackScholarship requires a pg Pool or Client");
  return inTx(db, async (c) => {
    const { rows } = await c.query("SELECT to_regclass('scholarship_awards') IS NOT NULL AS present");
    await c.query(SCHOLARSHIP_DOWN_SQL);
    await c.query("DELETE FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [SCHOLARSHIP_MIGRATION]);
    return { rolledBack: rows[0].present === true };
  });
}
