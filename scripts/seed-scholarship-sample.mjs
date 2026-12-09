// Seed the scholarship prototype's fictional sample accounts into a LOCAL / DEV Postgres.
// Usage:
//   DATABASE_URL=postgres://... PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SCHOLARSHIP=true node scripts/seed-scholarship-sample.mjs
// Runs the normal migrations first (additive, idempotent), then upserts five accounts + one payee. Refuses NODE_ENV=production.
import { migrate, getPool } from "../pilotlog-cli/src/db.mjs";
import { seedScholarshipSample } from "../pilotlog-cli/src/lib/scholarship/seed.mjs";
import { scholarshipEnabled } from "../pilotlog-cli/src/lib/scholarship/flag.mjs";
import { accountsV2Enabled } from "../pilotlog-cli/src/lib/accounts/flag.mjs";

if (String(process.env.NODE_ENV || "").toLowerCase() === "production") { console.error("refusing to seed sample accounts with NODE_ENV=production"); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error("set DATABASE_URL (a local or dev database)"); process.exit(2); }
if (!accountsV2Enabled() || !scholarshipEnabled()) { console.error("set PILOTLOG_ACCOUNTS_V2=true and PILOTLOG_ENABLE_SCHOLARSHIP=true"); process.exit(2); }

const pool = getPool();
try {
  await migrate(pool);
  const s = await seedScholarshipSample(pool);
  console.log("\nScholarship sample accounts (fictional). Sign in at /signin with the email; the magic link prints in the server log.\n");
  for (const k of ["sponsor", "student", "studentTwo", "cfiAssigned", "cfiOther"]) {
    const a = s[k];
    console.log("  " + k.padEnd(12) + a.email.padEnd(32) + a.name.padEnd(22) + (a.roles.join(",") || "student") + "  " + a.id);
  }
  console.log("  payee       " + s.payee.name + "  " + s.payee.id + "\n");
} finally { await pool.end(); }
