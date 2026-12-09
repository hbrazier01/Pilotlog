/**
 * seed.mjs — fictional sample accounts for the scholarship prototype (local / dev only).
 * Idempotent: accounts are found by their email identity and reused; roles and the payee are upserted.
 * All names are fictional. No real people, schools or aircraft.
 */
import { newStudentId } from "../accounts/ids.mjs";

export const SAMPLE_PAYEE = Object.freeze({ id: "py_00000000000000a1", name: "Sample Flight School (fictional)", kind: "school" });

export const SAMPLE_ACCOUNTS = Object.freeze([
  Object.freeze({ key: "sponsor", email: "sponsor.sample@pilotlog.test", name: "Sample Sponsor Fund", roles: ["sponsor"] }),
  Object.freeze({ key: "student", email: "student.sample@pilotlog.test", name: "Demo Student One", roles: [] }),
  Object.freeze({ key: "studentTwo", email: "student2.sample@pilotlog.test", name: "Demo Student Two", roles: [] }),
  Object.freeze({ key: "cfiAssigned", email: "cfi.assigned@pilotlog.test", name: "Demo CFI A", roles: ["cfi"] }),
  Object.freeze({ key: "cfiOther", email: "cfi.other@pilotlog.test", name: "Demo CFI B", roles: ["cfi"] }),
]);

/** Returns { sponsor, student, cfiAssigned, cfiOther } account ids and the payee. Needs accounts v2 + scholarship schema. */
export async function seedScholarshipSample(pool) {
  const out = {};
  for (const a of SAMPLE_ACCOUNTS) {
    const found = await pool.query("SELECT student_id FROM identities WHERE type = 'email' AND subject = $1", [a.email]);
    let id = found.rows[0]?.student_id;
    if (!id) {
      id = newStudentId();
      await pool.query("INSERT INTO students (id, display_name, status) VALUES ($1, $2, 'active')", [id, a.name]);
      await pool.query(
        "INSERT INTO identities (student_id, type, subject, verified_at, metadata) VALUES ($1, 'email', $2, now(), '{\"source\":\"scholarship-seed\"}')",
        [id, a.email]);
    } else {
      await pool.query("UPDATE students SET display_name = $2 WHERE id = $1", [id, a.name]);
    }
    for (const role of a.roles) {
      await pool.query("INSERT INTO scholarship_roles (account_id, role, granted_by) VALUES ($1, $2, 'seed') ON CONFLICT DO NOTHING", [id, role]);
    }
    out[a.key] = { id, email: a.email, name: a.name, roles: a.roles };
  }
  await pool.query("INSERT INTO scholarship_payees (id, name, kind) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name",
    [SAMPLE_PAYEE.id, SAMPLE_PAYEE.name, SAMPLE_PAYEE.kind]);
  out.payee = { ...SAMPLE_PAYEE };
  return out;
}
