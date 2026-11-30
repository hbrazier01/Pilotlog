/**
 * countdownStore.mjs — per-student Checkride Countdown settings (accounts v2 only).
 *
 * Migration accounts_v2_004_countdown:
 *   up    : CREATE TABLE IF NOT EXISTS student_countdown (+ ddl row in accounts_migration_log).
 *           Purely additive — no existing table, column, constraint or row is changed.
 *   down  : DROP TABLE IF EXISTS student_countdown (+ removes its ddl log row). Only this feature's
 *           own table is touched; rolling back discards saved countdown ticks/dates (nothing else).
 * Both are idempotent and serialised with a transaction-scoped advisory lock (same pattern as schemaV2).
 *
 * Every store call takes an explicit, validated studentId from the server-side session — there is no
 * route that accepts a student id from the client.
 */
import { isValidStudentId } from "./ids.mjs";

export const COUNTDOWN_MIGRATION = "accounts_v2_004_countdown";
const LOCK_KEY = 727005;
const MAX_DOC_BYTES = 64 * 1024;

export const COUNTDOWN_UP_SQL = `
CREATE TABLE IF NOT EXISTS student_countdown (
  student_id  TEXT        PRIMARY KEY REFERENCES students(id),
  doc         JSONB       NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;
export const COUNTDOWN_DOWN_SQL = `DROP TABLE IF EXISTS student_countdown;`;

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
export async function migrateCountdown(db) {
  if (!db) throw new Error("migrateCountdown requires a pg Pool or Client");
  return inTx(db, async (c) => {
    await c.query(COUNTDOWN_UP_SQL);
    const r = await c.query(
      `INSERT INTO accounts_migration_log (kind, name, mode, detail)
       VALUES ('ddl', $1, 'apply', '{}') ON CONFLICT (name) WHERE kind = 'ddl' DO NOTHING`, [COUNTDOWN_MIGRATION]);
    return { applied: r.rowCount > 0 };
  });
}

/** Reverse (idempotent). Drops only student_countdown and its own log row. */
export async function rollbackCountdown(db) {
  if (!db) throw new Error("rollbackCountdown requires a pg Pool or Client");
  return inTx(db, async (c) => {
    const { rows } = await c.query("SELECT to_regclass('student_countdown') IS NOT NULL AS present");
    const present = rows[0].present === true;
    let dropped = 0;
    if (present) dropped = Number((await c.query("SELECT count(*)::int AS n FROM student_countdown")).rows[0].n);
    await c.query(COUNTDOWN_DOWN_SQL);
    await c.query("DELETE FROM accounts_migration_log WHERE kind = 'ddl' AND name = $1", [COUNTDOWN_MIGRATION]);
    return { rolledBack: present, rowsDiscarded: dropped };
  });
}

export function createCountdownStore({ pool }) {
  if (!pool) throw new Error("countdown store requires Postgres (accounts v2)");
  const assertId = (id) => { if (!isValidStudentId(id)) throw new Error("invalid student id"); };
  return {
    async get(studentId) {
      assertId(studentId);
      const { rows } = await pool.query("SELECT doc FROM student_countdown WHERE student_id = $1", [studentId]);
      return rows.length ? rows[0].doc : null;
    },
    async put(studentId, doc) {
      assertId(studentId);
      const json = JSON.stringify(doc ?? {});
      if (Buffer.byteLength(json) > MAX_DOC_BYTES) throw new Error("document too large");
      await pool.query(
        `INSERT INTO student_countdown (student_id, doc) VALUES ($1, $2)
         ON CONFLICT (student_id) DO UPDATE SET doc = EXCLUDED.doc, updated_at = now()`, [studentId, json]);
    },
  };
}
