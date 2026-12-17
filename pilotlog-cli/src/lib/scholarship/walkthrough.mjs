/**
 * walkthrough.mjs — the fictional $1,000 five-milestone sample award, scripted end to end against the store (local / dev only).
 * All people, the school, airports and aircraft are fictional. Used by scripts/scholarship-walkthrough-sample.mjs, the tests
 * and the screenshot run.
 *
 *   1. Onboarding                      $100
 *   2. 2 dual lessons                  $200
 *   3. 5 dual lessons                  $250
 *   4. 8 dual lessons                  $250
 *   5. CFI progress review + feedback  $200
 */
import crypto from "node:crypto";
import { seedScholarshipSample, SAMPLE_PAYEE } from "./seed.mjs";
import { createScholarshipStore } from "./store.mjs";
import { SAMPLE_FIVE_MILESTONE_SCHEDULE, zonedDate } from "../../../../public/js/scholarship/terms.js";

export const WALKTHROUGH_TERMS = Object.freeze({ title: "Milestone scholarship (sample)", amount: "1000", startsOn: "2026-11-01", endsOn: "2027-04-30" });

/** Fictional lesson log: nine dual lessons inside the period, one private pre-award flight (never shown to the sponsor). */
export const WALKTHROUGH_LESSON_DATES = Object.freeze(["2026-11-03", "2026-11-07", "2026-11-12", "2026-11-17", "2026-11-21", "2026-11-26", "2026-12-01", "2026-12-05", "2026-12-09"]);
export const WALKTHROUGH_PRIVATE_REMARK = "Sample private remark: practiced steep turns (fictional)";

export const WALKTHROUGH_STEPS = Object.freeze([
  "issued", "redeemed", "onboarding_confirmed", "lessons_logged_3", "lessons_2_confirmed", "onboarding_paid",
  "lessons_logged_9", "lessons_5_confirmed", "lessons_2_paid", "lessons_8_confirmed", "review_submitted", "all_paid",
]);

export const WALKTHROUGH_REVIEW_NOTES = "Solid progress across eight dual lessons (sample feedback). Pattern work and radio calls are consistent; "
  + "next focus is crosswind landings and emergency procedures before the pre-solo knowledge check.";

const entry = (date, i) => ({ id: crypto.createHash("sha256").update("walkthrough-lesson-" + date + "-" + i).digest("hex").slice(0, 16),
  date, totalTime: 1.2, dual: 1.2, solo: 0, from: "SMPL1", to: "SMPL2", aircraftId: "SAMPLE-A1", remarks: "Lesson " + (i + 1) + " (fictional)", dayLandings: 4 });

async function putEntries(pool, studentId, entries) {
  await pool.query("INSERT INTO student_docs (student_id, kind, doc) VALUES ($1, 'entries', $2) ON CONFLICT (student_id, kind) DO UPDATE SET doc = EXCLUDED.doc, updated_at = now()",
    [studentId, JSON.stringify(entries)]);
}

/**
 * Run the walkthrough up to and including step 'through'. Needs accounts v2 + scholarship_001 + scholarship_002.
 * Returns { accts, award: { id }, store, milestones }. The invite code is used internally and never returned.
 */
export async function runFiveMilestoneWalkthrough(pool, { through = "all_paid", paymentDate = zonedDate(new Date()) } = {}) {
  const stop = WALKTHROUGH_STEPS.indexOf(through);
  if (stop < 0) throw new Error("unknown walkthrough step: " + through);
  const accts = await seedScholarshipSample(pool);
  const store = createScholarshipStore({ pool });
  const at = (step) => WALKTHROUGH_STEPS.indexOf(step) <= stop;
  const created = await store.createAward(accts.sponsor.id, { ...WALKTHROUGH_TERMS, cfiAccountId: accts.cfiAssigned.id, payeeId: SAMPLE_PAYEE.id,
    schedule: SAMPLE_FIVE_MILESTONE_SCHEDULE.map((m) => ({ ...m })) });
  const awardId = created.id;
  const ms = await store.milestonesFor(awardId);
  const lessons = WALKTHROUGH_LESSON_DATES.map(entry);
  const privateFlight = { ...entry("2026-10-20", 99), remarks: WALKTHROUGH_PRIVATE_REMARK, from: "SMPL3", to: "SMPL3" };
  const cfi = accts.cfiAssigned.id, sponsor = accts.sponsor.id;
  const confirm = (i, extra = {}) => store.confirmMilestone({ actorId: cfi, awardId, milestoneId: ms[i].id, ...extra });
  const pay = (i, method, reference) => store.recordPayout({ actorId: sponsor, awardId, milestoneId: ms[i].id, method, reference, paymentDate });
  const lessonIds = (n) => lessons.slice(0, n).map((e) => e.id);
  if (at("redeemed")) {
    await store.redeemInvite(accts.student.id, created.inviteCode);
    await putEntries(pool, accts.student.id, [privateFlight]);
  }
  if (at("onboarding_confirmed")) await confirm(0);
  if (at("lessons_logged_3")) await putEntries(pool, accts.student.id, [privateFlight, ...lessons.slice(0, 3)]);
  if (at("lessons_2_confirmed")) await confirm(1, { entryIds: lessonIds(2) });
  if (at("onboarding_paid")) await pay(0, "ach", "ACH trace SAMPLE-0001");
  if (at("lessons_logged_9")) await putEntries(pool, accts.student.id, [privateFlight, ...lessons]);
  if (at("lessons_5_confirmed")) await confirm(2, { entryIds: lessonIds(5) });
  if (at("lessons_2_paid")) await pay(1, "check", "Check no. 1001 (sample)");
  if (at("lessons_8_confirmed")) await confirm(3, { entryIds: lessonIds(8) });
  if (at("review_submitted")) await confirm(4, { notes: WALKTHROUGH_REVIEW_NOTES });
  if (at("all_paid")) {
    await pay(2, "ach", "ACH trace SAMPLE-0003");
    await pay(3, "check", "Check no. 1002 (sample)");
    await pay(4, "ach", "ACH trace SAMPLE-0005");
  }
  return { accts, award: { id: awardId }, store, milestones: ms, lessons, privateFlight };
}
