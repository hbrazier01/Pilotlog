// Run the fictional $1,000 five-milestone scholarship walkthrough into a LOCAL / DEV Postgres (Phase 1, scholarship_002).
// Usage:
//   DATABASE_URL=postgres://... PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SCHOLARSHIP=true node scripts/scholarship-walkthrough-sample.mjs [--through <step>]
// Steps: issued, redeemed, onboarding_confirmed, lessons_logged_3, lessons_2_confirmed, onboarding_paid, lessons_logged_9,
//        lessons_5_confirmed, lessons_2_paid, lessons_8_confirmed, review_submitted, all_paid (default).
// Runs the normal migrations first (additive, idempotent). Refuses NODE_ENV=production. Prints no invite code. Moves no money.
import { migrate, getPool } from "../pilotlog-cli/src/db.mjs";
import { runFiveMilestoneWalkthrough, WALKTHROUGH_STEPS } from "../pilotlog-cli/src/lib/scholarship/walkthrough.mjs";
import { scholarshipEnabled } from "../pilotlog-cli/src/lib/scholarship/flag.mjs";
import { accountsV2Enabled } from "../pilotlog-cli/src/lib/accounts/flag.mjs";
import { formatMoney } from "../public/js/scholarship/terms.js";

if (String(process.env.NODE_ENV || "").toLowerCase() === "production") { console.error("refusing to run the sample walkthrough with NODE_ENV=production"); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error("set DATABASE_URL (a local or dev database)"); process.exit(2); }
if (!accountsV2Enabled() || !scholarshipEnabled()) { console.error("set PILOTLOG_ACCOUNTS_V2=true and PILOTLOG_ENABLE_SCHOLARSHIP=true"); process.exit(2); }
const i = process.argv.indexOf("--through");
const through = i > 0 ? process.argv[i + 1] : "all_paid";
if (!WALKTHROUGH_STEPS.includes(through)) { console.error("--through must be one of: " + WALKTHROUGH_STEPS.join(", ")); process.exit(2); }

const pool = getPool();
try {
  await migrate(pool);
  const w = await runFiveMilestoneWalkthrough(pool, { through });
  const v = await w.store.viewFor(w.accts.sponsor.id, w.award.id);
  console.log("\nSample five-milestone award (fictional), through step '" + through + "': /scholarship/awards/" + w.award.id + "\n");
  for (const m of v.milestones) {
    const s = v.states.find((x) => x.milestoneId === m.id);
    console.log("  " + m.position + ". " + m.kind.padEnd(20) + formatMoney(m.amountCents).padStart(8) + "  " + s.state);
  }
  const t = v.totals;
  console.log("\n  awarded " + formatMoney(t.awardedCents) + " · ready to pay " + formatMoney(t.readyToPayCents) + " · on hold " + formatMoney(t.onHoldCents) + " · paid " + formatMoney(t.paidCents) + " · not yet earned " + formatMoney(t.notYetEarnedCents) + "\n");
} finally { await pool.end(); }
