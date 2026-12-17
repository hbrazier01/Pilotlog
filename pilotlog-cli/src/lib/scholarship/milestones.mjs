/**
 * milestones.mjs — Phase 1 multi-milestone schedules: CFI verification and sponsor payout recording (Postgres).
 * Composed into the scholarship store by store.mjs (createScholarshipStore). See schemaMilestones.mjs for the tables.
 *
 * Verification (confirmMilestone): in ONE transaction, under SELECT ... FOR UPDATE on the award row and on the milestone row:
 *   1. the acting account (from the session, never the body) must be the award's assigned CFI (403);
 *   2. the award must be active (409 when replaced), the recipient must have redeemed (409), every EARLIER milestone must
 *      already be verified (409 earlier_milestone_pending), and this one must not be (409 already_confirmed);
 *   3. the milestone's own evidence check (422 when it fails):
 *        onboarding          nothing more than the CFI's confirmation (the redemption time is captured as evidence);
 *        cumulative_lessons  entryIds: at least targetCount DISTINCT entries of the recipient's logbook, each dual > 0 and
 *                            dated inside the award period (no duplicates in the request);
 *        progress_review     notes: required non-empty written feedback (<= 4000 chars);
 *        first_solo          the PR #59 check (entryId, rule, first-ever attestation, no earlier/undated solo);
 *   4. inserts the verification (status 'payable') with a canonical evidence document, a random salt and
 *      evidence_sha256 = sha256(salt || canonical JSON). UNIQUE (milestone_id) is the backstop for duplicates/races, and
 *      a trigger re-checks the award is active, the confirmer is the CFI and the amount/kind match the schedule.
 *
 * Payout (recordPayout): the award's sponsor only (403 for anyone else) records that a Payable milestone (or a PR #59
 * installment) was paid OUTSIDE PilotLog: method (ach | check | wire | other), payment date and a reference note. One row
 * per verification (UNIQUE; 409 on a second attempt); a trigger refuses it unless the thing is verified, the award is
 * active, the amount and payee match. funding_source is 'usd_manual'. Nothing here moves money.
 */
import crypto from "node:crypto";
import { isValidStudentId } from "../accounts/ids.mjs";
import {
  parseSchedule, lessonEntryQualifies, dualTenths, soloTenths, entryQualifies, entryQualifiesForRule, isIsoDate,
  scheduleStates, scheduleTotals, qualifyingLessons, qualifyingEntriesForRule, conflictEntries, undatedSoloEntries,
  zonedDate, PAYOUT_TIME_ZONE, sponsorMilestoneDates,
} from "../../../../public/js/scholarship/terms.js";
import { PAYOUT_METHODS } from "./schemaMilestones.mjs";

export const MILESTONE_ID_RE = /^ms_[0-9a-f]{16}$/;
export const INSTALLMENT_ID_RE = /^in_[0-9a-f]{16}$/;
export const MAX_REVIEW_NOTES = 4000;
export const MAX_REFERENCE_NOTE = 200;

const rid = (prefix) => prefix + "_" + crypto.randomBytes(8).toString("hex");
const iso = (v) => (v ? new Date(v).toISOString() : null);
const dateStr = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v || "").slice(0, 10));

export function milestoneRow(r) {
  return { id: r.id, awardId: r.award_id, position: Number(r.position), kind: r.kind, amountCents: Number(r.amount_cents),
    targetCount: r.target_count === null ? null : Number(r.target_count), soloRule: r.solo_rule || null };
}
function verificationRow(r) {
  return {
    id: r.id, milestoneId: r.milestone_id, kind: r.kind, status: r.status, payableCents: Number(r.payable_cents), payeeId: r.payee_id,
    earnedBy: r.earned_by_account_id, confirmedBy: r.confirmed_by_account_id, confirmedAt: iso(r.confirmed_at),
    entryIds: r.entry_ids || [], reviewNotes: r.review_notes, soloRule: r.solo_rule || null,
    attestedBy: r.first_solo_attested_by || null, attestedAt: iso(r.first_solo_attested_at),
    evidence: r.evidence, evidenceSha256: r.evidence_sha256,
    supersedesId: r.supersedes_id || null, latest: r.is_latest !== false, evidenceIssue: r.evidence_issue || null,
  };
}
/** { [milestoneId]: latest verification } (the one no re-check has superseded). */
export function latestByMilestone(verifications) {
  return Object.fromEntries(verifications.filter((v) => v.latest).map((v) => [v.milestoneId, v]));
}
function disbursementRow(r) {
  return {
    id: r.id, verificationId: r.verification_id || null, milestoneId: r.milestone_id || null, installmentId: r.installment_id || null, status: r.status,
    fundingSource: r.funding_source, amountCents: Number(r.amount_cents), currency: r.currency, payeeId: r.payee_id,
    method: r.method, referenceNote: r.reference_note, paymentDate: dateStr(r.payment_date), paidAt: iso(r.paid_at), recordedBy: r.recorded_by_account_id,
  };
}

/** Latest allowed payment date: today as a calendar date in PAYOUT_TIME_ZONE (America/Denver). */
const todayInZone = () => zonedDate(new Date());

export function createMilestoneOps({ pool, tx, logEvent, loadAward, recipientEntries, ScholarshipError, evidenceCommitment }) {
  async function milestonesFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT * FROM scholarship_milestones WHERE award_id = $1 ORDER BY position", [awardId]);
    return rows.map(milestoneRow);
  }
  async function verificationsFor(awardId, db = pool) {
    // evidence_issue: does the confirmed evidence still qualify against the recipient's CURRENT logbook (SQL, see schema)?
    const { rows } = await db.query(
      "SELECT v.*, scholarship_mv_evidence_issue(v.id) AS evidence_issue, NOT EXISTS (SELECT 1 FROM scholarship_milestone_verifications s WHERE s.supersedes_id = v.id) AS is_latest " +
      "FROM scholarship_milestone_verifications v WHERE v.award_id = $1 ORDER BY v.confirmed_at, v.id", [awardId]);
    return rows.map(verificationRow);
  }
  async function disbursementsFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT * FROM scholarship_disbursements WHERE award_id = $1 ORDER BY paid_at, id", [awardId]);
    return rows.map(disbursementRow);
  }
  async function lessonCorrectionsFor(studentId, since = null, db = pool) {
    if (!studentId) return [];
    const { rows } = await db.query(
      "SELECT id, entry_id, kind, old_date, old_dual_tenths, new_date, new_dual_tenths, changed_by, changed_at FROM scholarship_lesson_corrections " +
      "WHERE student_id = $1 AND ($2::timestamptz IS NULL OR changed_at >= $2) ORDER BY changed_at, id LIMIT 200", [studentId, since]);
    return rows.map((r) => ({ id: Number(r.id), entryId: r.entry_id, kind: r.kind, oldDate: r.old_date, oldDualTenths: r.old_dual_tenths,
      newDate: r.new_date, newDualTenths: r.new_dual_tenths === null ? null : r.new_dual_tenths, changedBy: r.changed_by, changedAt: iso(r.changed_at) }));
  }

  /** Insert a validated schedule for a new award (inside the caller's transaction). */
  async function insertSchedule(c, awardId, schedule) {
    for (const m of schedule) {
      await c.query("INSERT INTO scholarship_milestones (id, award_id, position, kind, amount_cents, target_count, solo_rule) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [rid("ms"), awardId, m.position, m.kind, m.amountCents, m.targetCount, m.soloRule]);
    }
  }

  /**
   * Assigned CFI verifies one milestone. actorId comes from the session only. body: { entryIds?, entryId?, notes?, attestFirstEver? }.
   * Returns the verification. Throws ScholarshipError(401|403|404|409|422).
   */
  async function confirmMilestone(args) { return verifyMilestone("confirm", args); }
  /**
   * Assigned CFI re-checks a milestone whose confirmed evidence no longer qualifies (state needs_recheck, or paid with
   * needsRecheck). Same body and evidence rules as confirmMilestone (first-ever attestation again where it applies). Writes
   * a NEW append-only verification that supersedes the latest one; Payable again only if the evidence named now qualifies.
   */
  async function recheckMilestone(args) { return verifyMilestone("recheck", args); }

  async function verifyMilestone(mode, { actorId, awardId, milestoneId, entryIds = null, entryId = null, notes = null, attestFirstEver = false }) {
    const recheck = mode === "recheck";
    if (!isValidStudentId(actorId)) throw new ScholarshipError(401, "sign in required", "signin");
    if (!MILESTONE_ID_RE.test(String(milestoneId || ""))) throw new ScholarshipError(404, "milestone not found", "no_milestone");
    try {
      return await tx(pool, async (c) => {
        const award = await loadAward(awardId, c, { lock: true });
        if (!award) throw new ScholarshipError(404, "award not found", "no_award");
        const refuse = async (status, message, code, viaPool = true) => {
          await logEvent(viaPool ? pool : c, { awardId: award.id, actorId, event: recheck ? "milestone_recheck_refused" : "milestone_confirm_refused", detail: { reason: code, milestoneId } });
          throw new ScholarshipError(status, message, code);
        };
        if (award.cfiId !== actorId) await refuse(403, "only the CFI assigned to this award can confirm its milestones", "not_assigned_cfi");
        if (award.status === "replaced") throw new ScholarshipError(409, "this award was replaced by another award and can no longer be confirmed", "award_replaced", { replacedBy: award.replacedBy });
        if (award.status !== "active") throw new ScholarshipError(409, "award is not active", "inactive");
        const { rows: mr } = await c.query("SELECT * FROM scholarship_milestones WHERE id = $1 AND award_id = $2 FOR UPDATE", [milestoneId, award.id]);
        if (!mr.length) throw new ScholarshipError(404, "milestone not found on this award", "no_milestone");
        const m = milestoneRow(mr[0]);
        const latest = latestByMilestone(await verificationsFor(award.id, c));
        const cur = latest[m.id] || null;
        if (!recheck && cur) {
          if (cur.evidenceIssue) throw new ScholarshipError(409, "this milestone needs a CFI re-check: its confirmed evidence no longer qualifies", "needs_cfi_recheck");
          throw new ScholarshipError(409, "this milestone is already confirmed", "already_confirmed");
        }
        if (recheck && !cur) throw new ScholarshipError(409, "this milestone hasn't been confirmed yet, so there is nothing to re-check", "not_confirmed");
        if (recheck && !cur.evidenceIssue) throw new ScholarshipError(409, "the confirmed evidence still qualifies; no re-check is needed", "recheck_not_needed");
        if (!award.recipientId) throw new ScholarshipError(409, "the recipient has not redeemed the invite code yet", "no_recipient");
        // Strict order: every earlier milestone must be confirmed AND its evidence must still qualify.
        for (const e of (await milestonesFor(award.id, c)).filter((x) => x.position < m.position)) {
          const ev = latest[e.id];
          if (!ev) await refuse(409, "milestone " + e.position + " must be confirmed before this one", "earlier_milestone_pending");
          if (ev.evidenceIssue) await refuse(409, "milestone " + e.position + " needs a CFI re-check before this one", "earlier_milestone_needs_recheck");
        }
        const entries = await recipientEntries(award.recipientId, c);
        const confirmedAt = new Date().toISOString();
        let refs = [], evidenceDetail = {}, reviewNotes = null, firstEver = false;
        if (m.kind === "onboarding") {
          const inv = await c.query("SELECT redeemed_at FROM scholarship_invites WHERE award_id = $1 AND redeemed_at IS NOT NULL LIMIT 1", [award.id]);
          evidenceDetail = { onboarding: { redeemedAt: iso(inv.rows[0]?.redeemed_at) } };
        } else if (m.kind === "cumulative_lessons") {
          if (!Array.isArray(entryIds) || entryIds.length > 200 || !entryIds.every((x) => typeof x === "string" && /^[0-9a-f]{16}$/.test(x))) {
            await refuse(422, "name the qualifying lesson entries (entryIds)", "bad_entries");
          }
          if (new Set(entryIds).size !== entryIds.length) await refuse(422, "the same entry is named more than once", "duplicate_entries");
          if (entryIds.length < m.targetCount) await refuse(422, "this milestone needs at least " + m.targetCount + " qualifying dual lessons; " + entryIds.length + " named", "not_enough_lessons");
          const picked = [];
          for (const id of entryIds) {
            const e = entries.find((x) => x && x.id === id);
            if (!e) await refuse(422, "entry " + id + " is not in the recipient's logbook", "not_recipient_entry");
            const q = lessonEntryQualifies(e, award);
            if (!q.ok) await refuse(422, "entry " + id + " does not qualify: " + q.reason, "not_qualifying");
            picked.push({ id: e.id, date: e.date, dualTenths: dualTenths(e) });
          }
          picked.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
          refs = picked.map((p) => p.id);
          evidenceDetail = { lessons: { targetCount: m.targetCount, count: picked.length, entries: picked } };
        } else if (m.kind === "progress_review") {
          const text = typeof notes === "string" ? notes.trim() : "";
          if (!text) await refuse(422, "the progress review needs written feedback for the student", "notes_required");
          if (text.length > MAX_REVIEW_NOTES) await refuse(422, "feedback is limited to " + MAX_REVIEW_NOTES + " characters", "notes_too_long");
          reviewNotes = text;
          evidenceDetail = { review: { notesSha256: crypto.createHash("sha256").update(text).digest("hex"), length: text.length } };
        } else if (m.kind === "first_solo") {
          if (!/^[0-9a-f]{16}$/.test(String(entryId || ""))) throw new ScholarshipError(400, "entryId must name one logbook entry", "bad_entry");
          const e = entries.find((x) => x && x.id === entryId);
          if (!e) await refuse(422, "that entry is not in the recipient's logbook", "not_recipient_entry");
          const base = entryQualifies(e, award);
          if (!base.ok) await refuse(422, "entry does not qualify: " + base.reason, "not_qualifying");
          firstEver = m.soloRule === "first_ever_solo";
          if (firstEver && attestFirstEver !== true) await refuse(422, "this milestone needs the CFI's explicit attestation that this was the student's first-ever solo", "attestation_required");
          const q = entryQualifiesForRule(e, entries, award, m.soloRule);
          if (!q.ok) await refuse(422, "entry does not qualify: " + q.reason, q.code);
          refs = [e.id];
          evidenceDetail = { solo: { id: e.id, date: e.date, soloTenths: soloTenths(e), dualTenths: dualTenths(e), soloRule: m.soloRule } };
        }
        const evidence = {
          v: 3, awardId: award.id, milestoneId: m.id, position: m.position, kind: m.kind, targetCount: m.targetCount,
          period: { startsOn: award.startsOn, endsOn: award.endsOn }, earnedBy: award.recipientId, confirmedBy: actorId, confirmedAt,
          payableCents: m.amountCents, payeeId: award.payeeId, ...evidenceDetail,
          firstEverAttestation: firstEver ? { attestedBy: actorId, attestedAt: confirmedAt } : null,
          ...(recheck ? { recheck: { supersedes: cur.id, previousIssue: cur.evidenceIssue } } : {}),
        };
        const salt = crypto.randomBytes(16).toString("hex");
        const id = rid("mv");
        const ins = await c.query(
          "INSERT INTO scholarship_milestone_verifications (id, award_id, milestone_id, kind, status, payable_cents, payee_id, earned_by_account_id, " +
          "confirmed_by_account_id, confirmed_at, entry_ids, review_notes, solo_rule, first_solo_attested_by, first_solo_attested_at, evidence, evidence_salt, evidence_sha256, supersedes_id) " +
          "VALUES ($1, $2, $3, $4, 'payable', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) ON CONFLICT DO NOTHING RETURNING id",
          [id, award.id, m.id, m.kind, m.amountCents, award.payeeId, award.recipientId, actorId, confirmedAt, refs, reviewNotes,
            m.kind === "first_solo" ? m.soloRule : null, firstEver ? actorId : null, firstEver ? confirmedAt : null,
            JSON.stringify(evidence), salt, evidenceCommitment(salt, evidence), recheck ? cur.id : null]);
        if (!ins.rows.length) throw recheck ? new ScholarshipError(409, "this milestone was just re-checked; reload the page", "recheck_conflict") : new ScholarshipError(409, "this milestone is already confirmed", "already_confirmed");
        await logEvent(c, { awardId: award.id, actorId, event: recheck ? "milestone_rechecked" : "milestone_verified",
          detail: { verificationId: id, milestoneId: m.id, position: m.position, kind: m.kind, payableCents: m.amountCents, entryCount: refs.length,
            ...(recheck ? { supersedes: cur.id, previousIssue: cur.evidenceIssue } : {}) } });
        return (await verificationsFor(award.id, c)).find((v) => v.id === id);
      });
    } catch (err) {
      if (err && err.code === "23505") throw recheck ? new ScholarshipError(409, "this milestone was just re-checked; reload the page", "recheck_conflict") : new ScholarshipError(409, "this milestone is already confirmed", "already_confirmed");
      if (err && err.code === "23514" && /scholarship_mv_evidence_invalid/.test(err.message || "")) {
        throw new ScholarshipError(409, "the logbook changed while this was being confirmed; reload and check the evidence again", "evidence_changed");
      }
      if (err && err.code === "23514" && /scholarship_mv_recheck_not_needed/.test(err.message || "")) {
        throw new ScholarshipError(409, "the confirmed evidence qualifies again; no re-check is needed", "recheck_not_needed");
      }
      if (err && err.code === "23514" && /scholarship_award_not_active/.test(err.message || "")) {
        throw new ScholarshipError(409, "this award was replaced by another award and can no longer be confirmed", "award_replaced");
      }
      throw err;
    }
  }

  /**
   * Sponsor records a manual USD payout for one Payable milestone (milestoneId) or PR #59 installment (installmentId).
   * Returns the disbursement. Throws ScholarshipError(400|401|403|404|409).
   */
  async function recordPayout({ actorId, awardId, milestoneId = null, installmentId = null, method, reference, paymentDate }) {
    if (!isValidStudentId(actorId)) throw new ScholarshipError(401, "sign in required", "signin");
    const target = milestoneId ? "milestone" : "installment";
    if (milestoneId ? !MILESTONE_ID_RE.test(String(milestoneId)) : !INSTALLMENT_ID_RE.test(String(installmentId || ""))) throw new ScholarshipError(404, target + " not found", "no_" + target);
    try {
      return await tx(pool, async (c) => {
        const award = await loadAward(awardId, c, { lock: true });
        if (!award) throw new ScholarshipError(404, "award not found", "no_award");
        if (award.sponsorId !== actorId) {
          await logEvent(pool, { awardId: award.id, actorId, event: "payout_refused", detail: { reason: "not_sponsor", milestoneId, installmentId } });
          throw new ScholarshipError(403, "only this award's sponsor can record a payout", "not_sponsor");
        }
        if (award.status !== "active") throw new ScholarshipError(409, "this award was replaced and can't be paid", "award_replaced", { replacedBy: award.replacedBy });
        const m = String(method ?? "");
        if (!PAYOUT_METHODS.includes(m)) throw new ScholarshipError(400, "choose a payment method: ACH, check, wire or other", "bad_method");
        const ref = typeof reference === "string" ? reference.trim() : "";
        if (!ref || ref.length > MAX_REFERENCE_NOTE) throw new ScholarshipError(400, "add a reference note (1 to " + MAX_REFERENCE_NOTE + " characters), e.g. a check number or transfer reference", "bad_reference");
        const today = todayInZone();
        const pd = paymentDate === undefined || paymentDate === null || paymentDate === "" ? today : String(paymentDate);
        if (!isIsoDate(pd) || pd > today || pd < award.startsOn) throw new ScholarshipError(400, "payment date must be YYYY-MM-DD, not in the future (" + PAYOUT_TIME_ZONE + ") and not before the award starts", "bad_payment_date");
        let verified;
        if (milestoneId) {
          const { rows: mr } = await c.query("SELECT id FROM scholarship_milestones WHERE id = $1 AND award_id = $2", [milestoneId, award.id]);
          if (!mr.length) throw new ScholarshipError(404, "milestone not found on this award", "no_milestone");
          // the milestone's LATEST verification (not superseded by a re-check), locked for this transaction
          const { rows } = await c.query(
            "SELECT v.id, v.payable_cents, v.payee_id, v.confirmed_at FROM scholarship_milestone_verifications v WHERE v.milestone_id = $1 AND v.award_id = $2 " +
            "AND NOT EXISTS (SELECT 1 FROM scholarship_milestone_verifications s WHERE s.supersedes_id = v.id) FOR UPDATE OF v", [milestoneId, award.id]);
          verified = rows[0];
        } else {
          const { rows } = await c.query("SELECT id, payable_cents, payee_id, confirmed_at FROM scholarship_installments WHERE id = $1 AND award_id = $2 FOR UPDATE", [installmentId, award.id]);
          if (!rows.length) throw new ScholarshipError(404, "installment not found on this award", "no_installment");
          verified = rows[0];
        }
        if (!verified) {
          await logEvent(pool, { awardId: award.id, actorId, event: "payout_refused", detail: { reason: "not_payable", milestoneId } });
          throw new ScholarshipError(409, "this milestone isn't Payable yet: the assigned CFI has to confirm it first", "not_payable");
        }
        const dup = milestoneId
          ? await c.query("SELECT 1 FROM scholarship_disbursements WHERE milestone_id = $1", [milestoneId])
          : await c.query("SELECT 1 FROM scholarship_disbursements WHERE installment_id = $1", [verified.id]);
        if (dup.rows.length) throw new ScholarshipError(409, "a payout is already recorded for this " + target, "already_paid");
        if (milestoneId) {
          // Atomic eligibility check: lock the recipient's logbook row (FOR SHARE) and re-evaluate the confirmed evidence in this
          // transaction. A logbook edit committed before this point is seen; one that starts after waits for this commit.
          const { rows: iss } = await c.query("SELECT scholarship_mv_evidence_issue($1, true) AS issue", [verified.id]);
          if (iss[0].issue) {
            await logEvent(pool, { awardId: award.id, actorId, event: "payout_refused", detail: { reason: "needs_cfi_recheck", milestoneId } });
            throw new ScholarshipError(409, "this milestone needs a CFI re-check before it can be paid (the student's record changed after the CFI confirmed it)", "needs_cfi_recheck");
          }
        }
        const confirmedOn = zonedDate(verified.confirmed_at);
        if (pd < confirmedOn) {
          throw new ScholarshipError(422, "payment date " + pd + " is before the CFI confirmed this " + target + " on " + confirmedOn + " (calendar dates in " + PAYOUT_TIME_ZONE + "); use " + confirmedOn + " or later", "payment_before_confirmation", { confirmedOn });
        }
        const id = rid("ds");
        const ins = milestoneId
          ? await c.query(
            "INSERT INTO scholarship_disbursements (id, award_id, verification_id, milestone_id, funding_source, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
            "VALUES ($1, $2, $3, $4, 'usd_manual', $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING RETURNING id",
            [id, award.id, verified.id, milestoneId, Number(verified.payable_cents), verified.payee_id, m, ref, pd, actorId])
          : await c.query(
            "INSERT INTO scholarship_disbursements (id, award_id, installment_id, funding_source, amount_cents, payee_id, method, reference_note, payment_date, recorded_by_account_id) " +
            "VALUES ($1, $2, $3, 'usd_manual', $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id",
            [id, award.id, verified.id, Number(verified.payable_cents), verified.payee_id, m, ref, pd, actorId]);
        if (!ins.rows.length) throw new ScholarshipError(409, "a payout is already recorded for this " + target, "already_paid");
        await logEvent(c, { awardId: award.id, actorId, event: "payout_recorded",
          detail: { disbursementId: id, milestoneId, installmentId, amountCents: Number(verified.payable_cents), method: m, fundingSource: "usd_manual", paymentDate: pd } });
        return (await disbursementsFor(award.id, c)).find((d) => d.id === id);
      });
    } catch (err) {
      if (err && err.code === "23505") throw new ScholarshipError(409, "a payout is already recorded for this " + target, "already_paid");
      if (err && err.code === "23514" && /scholarship_ds_(needs_recheck|stale_verification)/.test(err.message || "")) {
        throw new ScholarshipError(409, "this milestone needs a CFI re-check before it can be paid (the student's record changed after the CFI confirmed it)", "needs_cfi_recheck");
      }
      if (err && err.code === "23514" && /scholarship_ds_payment_before_confirmation/.test(err.message || "")) {
        throw new ScholarshipError(422, "payment date is before the CFI's confirmation date (" + PAYOUT_TIME_ZONE + ")", "payment_before_confirmation");
      }
      throw err;
    }
  }

  /**
   * The schedule part of an award view, for one viewer. Every logbook-derived value is computed on read.
   * PRIVACY: for the sponsor this carries no entries, no entry ids, no counts of unconfirmed flights and no review notes;
   * only per-milestone state, and for verified milestones the confirmed evidence summary (see routes.publicView).
   */
  async function scheduleView(award, relation) {
    const [milestones, verifications, disbursements] = await Promise.all([milestonesFor(award.id), verificationsFor(award.id), disbursementsFor(award.id)]);
    const vByM = latestByMilestone(verifications);
    const dByM = Object.fromEntries(disbursements.filter((d) => d.milestoneId).map((d) => [d.milestoneId, d]));
    const allEntries = await recipientEntries(award.recipientId);
    const states = scheduleStates({ milestones, verifications: vByM, disbursements: dByM, award, entries: allEntries, replaced: award.status === "replaced" });
    const totals = scheduleTotals(award.amountCents, milestones, states);
    const sponsor = relation === "sponsor";
    const solo = milestones.find((m) => m.kind === "first_solo") || null;
    const lessonCorrections = sponsor || !award.recipientId ? [] : await lessonCorrectionsFor(award.recipientId, award.createdAt);
    // evidence entries corrected after the CFI confirmed them (student + CFI only)
    const changedAfter = {};
    if (!sponsor) {
      for (const v of verifications) {
        const hit = lessonCorrections.find((c) => v.entryIds.includes(c.entryId) && c.changedAt > v.confirmedAt);
        if (hit) changedAfter[v.id] = true;
      }
    }
    const sponsorDates = {};
    if (sponsor) {
      for (const m of milestones) {
        const first = verifications.find((x) => x.milestoneId === m.id && !x.supersedesId) || null;
        const d = dByM[m.id] || null;
        // paid: anchor to the verification the disbursement was paid against, so later edits/re-checks keep the original dates
        const paidAgainst = d ? verifications.find((x) => x.id === d.verificationId) || null : null;
        sponsorDates[m.id] = sponsorMilestoneDates(m, paidAgainst || vByM[m.id] || null, first, d);
      }
    }
    return {
      milestones, verifications, latest: vByM, disbursementsByMilestone: dByM, disbursements, states, totals, sponsorDates,
      lessons: sponsor ? [] : qualifyingLessons(allEntries, award),
      soloCandidates: sponsor || !solo ? [] : qualifyingEntriesForRule(allEntries, award, solo.soloRule),
      soloConflict: sponsor || !solo ? [] : conflictEntries(allEntries, award, solo.soloRule),
      soloUndated: sponsor || !solo ? [] : undatedSoloEntries(allEntries, solo.soloRule),
      lessonCorrections, changedAfter,
    };
  }

  return { milestonesFor, verificationsFor, disbursementsFor, lessonCorrectionsFor, insertSchedule, confirmMilestone, recheckMilestone, recordPayout, scheduleView, parseSchedule };
}
