/**
 * roles.mjs — operator-side role grants for the scholarship prototype. There is deliberately NO web UI and no HTTP route
 * for this: a sponsor or CFI role is granted from a shell by an operator (scripts/scholarship-grant-role.mjs).
 * Looking an account up by email is fine here because it runs in the operator's shell, never in a request.
 */
import { normalizeEmail } from "../accounts/magicLink.mjs";
import { isValidStudentId } from "../accounts/ids.mjs";

export const GRANTABLE_ROLES = Object.freeze(["sponsor", "cfi"]);

export class RoleScriptError extends Error {}

/**
 * Grant (or, with revoke, remove) a role. Dry run unless apply is true.
 * Target: exactly one of email (an active account's verified email identity) or accountId.
 * Returns { action, changed, accountId, displayName, role }.
 */
export async function setScholarshipRole(db, { email = "", accountId = "", role, revoke = false, apply = false, grantedBy = "operator-script" }) {
  if (!GRANTABLE_ROLES.includes(role)) throw new RoleScriptError("role must be one of: " + GRANTABLE_ROLES.join(", "));
  if ((email ? 1 : 0) + (accountId ? 1 : 0) !== 1) throw new RoleScriptError("give exactly one of --email or --account-id");
  const has = await db.query("SELECT to_regclass('scholarship_roles') IS NOT NULL AS ok");
  if (!has.rows[0].ok) throw new RoleScriptError("scholarship_roles does not exist: run the app once with PILOTLOG_ACCOUNTS_V2=true and PILOTLOG_ENABLE_SCHOLARSHIP=true to apply the migration first");
  let id = accountId;
  if (email) {
    let e;
    try { e = normalizeEmail(email); } catch { e = ""; }
    if (!e) throw new RoleScriptError("that doesn't look like an email address");
    const { rows } = await db.query("SELECT s.id FROM identities i JOIN students s ON s.id = i.student_id WHERE i.type = 'email' AND i.subject = $1 AND s.status = 'active'", [e]);
    if (!rows.length) throw new RoleScriptError("no active account has that email identity (the person must sign in once first)");
    id = rows[0].id;
  } else if (!isValidStudentId(id)) throw new RoleScriptError("--account-id is not a valid account id");
  const acct = await db.query("SELECT id, display_name, status FROM students WHERE id = $1", [id]);
  if (!acct.rows.length || acct.rows[0].status !== "active") throw new RoleScriptError("no active account with that id");
  const displayName = acct.rows[0].display_name || "";
  const cur = await db.query("SELECT 1 FROM scholarship_roles WHERE account_id = $1 AND role = $2", [id, role]);
  const present = cur.rows.length > 0;
  const changed = revoke ? present : !present;
  const base = { accountId: id, displayName, role };
  if (!apply) return { ...base, changed, action: (revoke ? "would revoke" : "would grant") + (changed ? "" : " (nothing to do)") };
  if (changed) {
    if (revoke) await db.query("DELETE FROM scholarship_roles WHERE account_id = $1 AND role = $2", [id, role]);
    else await db.query("INSERT INTO scholarship_roles (account_id, role, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [id, role, grantedBy]);
    await db.query("INSERT INTO scholarship_events (award_id, actor_id, event, detail) VALUES (NULL, $1, $2, $3)",
      [id, revoke ? "role_revoked" : "role_granted", JSON.stringify({ role, by: grantedBy })]);
  }
  return { ...base, changed, action: changed ? (revoke ? "revoked" : "granted") : (revoke ? "already absent" : "already granted") };
}
