// Grant or revoke a scholarship role (sponsor or cfi) on an existing account. Operator-only: there is no web UI.
//
//   DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --email person@example.test --role sponsor            (dry run)
//   DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --email person@example.test --role sponsor --apply
//   DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --account-id st_... --role cfi --revoke --apply
//
// The account must already exist (the person signed in once). It is a dry run unless --apply is given. The scholarship
// tables must exist (start the app once with PILOTLOG_ACCOUNTS_V2=true and PILOTLOG_ENABLE_SCHOLARSHIP=true).
// Exit codes: 0 ok, 1 refused (message printed), 2 usage / no DATABASE_URL.
import { getPool } from "../pilotlog-cli/src/db.mjs";
import { setScholarshipRole, RoleScriptError, GRANTABLE_ROLES } from "../pilotlog-cli/src/lib/scholarship/roles.mjs";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes("--" + n);
const val = (n) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : ""; };
const usage = () => { console.error("usage: DATABASE_URL=... node scripts/scholarship-grant-role.mjs (--email <email> | --account-id <id>) --role <" + GRANTABLE_ROLES.join("|") + "> [--revoke] [--apply]"); process.exit(2); };

if (!process.env.DATABASE_URL) { console.error("set DATABASE_URL"); process.exit(2); }
const email = val("email"), accountId = val("account-id"), role = val("role");
if (!role || (!email && !accountId)) usage();

const pool = getPool();
try {
  const out = await setScholarshipRole(pool, { email, accountId, role, revoke: flag("revoke"), apply: flag("apply") });
  console.log(out.action + ": " + role + " for " + (out.displayName || "(no display name)") + " (" + out.accountId + ")" + (flag("apply") ? "" : "  [dry run: add --apply to write]"));
} catch (err) {
  if (err instanceof RoleScriptError) { console.error("refused: " + err.message); process.exitCode = 1; } else throw err;
} finally { await pool.end(); }
