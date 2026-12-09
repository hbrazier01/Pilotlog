/**
 * store.mjs — scholarship award store (Postgres, accounts v2). Every function takes the acting account id from the
 * server-side session (never from the request body). See schema.mjs for the tables.
 *
 * The confirmation (confirmFirstSolo) is the authoritative check. In one transaction it:
 *   1. locks the award row (SELECT ... FOR UPDATE), so concurrent confirmations for one award run one at a time;
 *   2. requires the acting account to be the award's cfi_account_id (403 otherwise);
 *   3. reads the recipient's own logbook (student_docs 'entries') and finds the named entry id there (422 if absent);
 *   4. checks the rule: solo time above 0 and a date inside the award period (422 otherwise). Under the default
 *      first_ever_solo rule it ALSO needs (a) the CFI's explicit, separate attestation (attestFirstEver === true, 422
 *      otherwise) and (b) no earlier solo on the recipient's record (422 otherwise). Under any_solo neither applies;
 *   5. refuses if the rule already has an installment (409);
 *   6. inserts the 'payable' installment with the evidence captured now (entry id, date, solo tenths, CFI, time).
 * UNIQUE (rule_id) on scholarship_installments is the backstop: a second insert can never create a second row.
 *
 * Recipients are linked by a single-use invite code (createAward returns it once; only its sha256 is stored). The
 * student redeems it while signed in (redeemInvite). Nothing here looks an account up by email, and every failed
 * redemption answers with the same message, so no endpoint can say whether an email or a code belongs to anyone.
 */
import crypto from "node:crypto";
import { isValidStudentId } from "../accounts/ids.mjs";
import {
  MILESTONES, SOLO_RULES, DEFAULT_SOLO_RULE, parseDollarsToCents, parsePercentToBp, installmentCents, isIsoDate, soloTenths,
  entryQualifies, entryQualifiesForRule, installmentState, hasSoloBeforePeriod,
} from "../../../../public/js/scholarship/terms.js";

export class ScholarshipError extends Error {
  constructor(status, message, code = "") { super(message); this.status = status; this.code = code; }
}

/** Invite codes: 20 chars from a 32-letter alphabet (100 bits), shown as SCH-XXXXX-XXXXX-XXXXX-XXXXX. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_TTL_DAYS = 14;
export const REDEEM_FAIL_LIMIT = 10;      // failed redemptions per account per hour
export function newInviteCode() {
  const b = crypto.randomBytes(20);
  let body = "";
  for (let i = 0; i < 20; i++) body += CODE_ALPHABET[b[i] & 31];
  return "SCH-" + body.match(/.{5}/g).join("-");
}
/** Normalised 20-char body, or null when the text can't be a code (case, spaces, hyphens and the SCH prefix are forgiven). */
export function normalizeInviteCode(input) {
  let t = String(input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (t.length === 23 && t.startsWith("SCH")) t = t.slice(3);
  return t.length === 20 && [...t].every((c) => CODE_ALPHABET.includes(c)) ? t : null;
}
export const hashInviteCode = (norm) => crypto.createHash("sha256").update("pilotlog-scholarship-invite-v1:" + norm).digest("hex");
const BAD_CODE = "That invite code isn't valid, has expired, or has already been used.";

const rid = (prefix) => prefix + "_" + crypto.randomBytes(8).toString("hex");
const dateStr = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v || "").slice(0, 10));

/** Canonical JSON (sorted keys) so the evidence commitment is reproducible. */
export function canonicalJson(v) {
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
export function evidenceCommitment(salt, evidence) {
  return crypto.createHash("sha256").update(salt).update(canonicalJson(evidence)).digest("hex");
}

async function tx(pool, fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally { c.release(); }
}

async function logEvent(db, { awardId = null, actorId = null, event, detail = {} }) {
  await db.query("INSERT INTO scholarship_events (award_id, actor_id, event, detail) VALUES ($1, $2, $3, $4)",
    [awardId, actorId, event, JSON.stringify(detail)]);
}

function awardRow(r) {
  return {
    id: r.id, title: r.title, sponsorId: r.sponsor_account_id, recipientId: r.recipient_account_id, cfiId: r.cfi_account_id,
    payeeId: r.payee_id, amountCents: Number(r.amount_cents), currency: r.currency,
    startsOn: dateStr(r.starts_on), endsOn: dateStr(r.ends_on), status: r.status, createdAt: new Date(r.created_at).toISOString(),
  };
}

export function createScholarshipStore({ pool }) {
  if (!pool) throw new Error("scholarship store requires Postgres");

  async function roles(accountId) {
    if (!isValidStudentId(accountId)) return [];
    const { rows } = await pool.query("SELECT role FROM scholarship_roles WHERE account_id = $1 ORDER BY role", [accountId]);
    return rows.map((r) => r.role);
  }

  async function names(ids) {
    const list = [...new Set(ids.filter(isValidStudentId))];
    if (!list.length) return {};
    const { rows } = await pool.query("SELECT id, display_name FROM students WHERE id = ANY($1)", [list]);
    return Object.fromEntries(rows.map((r) => [r.id, r.display_name || "PilotLog account"]));
  }

  async function payees() {
    const { rows } = await pool.query("SELECT id, name, kind FROM scholarship_payees ORDER BY name");
    return rows;
  }

  async function cfis() {
    const { rows } = await pool.query(
      `SELECT s.id, COALESCE(s.display_name, 'CFI account') AS name FROM scholarship_roles r JOIN students s ON s.id = r.account_id
        WHERE r.role = 'cfi' AND s.status = 'active' ORDER BY 2`);
    return rows;
  }

  async function insertInvite(c, awardId) {
    const code = newInviteCode();
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 86400000).toISOString();
    await c.query("INSERT INTO scholarship_invites (id, award_id, code_sha256, expires_at) VALUES ($1, $2, $3, $4)",
      [rid("iv"), awardId, hashInviteCode(normalizeInviteCode(code)), expiresAt]);
    return { code, expiresAt };
  }

  /**
   * Sponsor issues an award + its first-solo rule + a single-use invite code. There is no recipient yet: the student
   * redeems the code. input.soloRule: 'first_ever_solo' (default) or 'any_solo'. A recipientEmail, if sent, is never read.
   */
  async function createAward(sponsorId, input = {}) {
    if (!(await roles(sponsorId)).includes("sponsor")) throw new ScholarshipError(403, "only a sponsor account can create awards", "not_sponsor");
    const title = String(input.title ?? "").trim().slice(0, 120) || "First-solo scholarship";
    let amountCents, percentBp;
    try { amountCents = parseDollarsToCents(input.amount); percentBp = parsePercentToBp(input.percent); }
    catch (err) { throw new ScholarshipError(400, err.message, "bad_terms"); }
    const startsOn = String(input.startsOn ?? ""), endsOn = String(input.endsOn ?? "");
    if (!isIsoDate(startsOn) || !isIsoDate(endsOn)) throw new ScholarshipError(400, "start and end dates must be YYYY-MM-DD", "bad_dates");
    if (endsOn < startsOn) throw new ScholarshipError(400, "the end date must be on or after the start date", "bad_dates");
    const milestone = String(input.milestone ?? "first_solo");
    if (!MILESTONES[milestone]) throw new ScholarshipError(400, "unknown milestone", "bad_milestone");
    const soloRule = input.soloRule === undefined || input.soloRule === null || input.soloRule === "" ? DEFAULT_SOLO_RULE : input.soloRule;
    if (typeof soloRule !== "string" || !Object.hasOwn(SOLO_RULES, soloRule)) throw new ScholarshipError(400, "choose one of the solo rules offered", "bad_solo_rule");
    const cfiId = String(input.cfiAccountId ?? "");
    if (!isValidStudentId(cfiId) || !(await roles(cfiId)).includes("cfi")) throw new ScholarshipError(400, "choose a CFI account from the list", "no_cfi");
    if (cfiId === sponsorId) throw new ScholarshipError(400, "sponsor and CFI must be different accounts", "same_party");
    const payeeId = String(input.payeeId ?? "");
    const { rows: py } = await pool.query("SELECT id FROM scholarship_payees WHERE id = $1", [payeeId]);
    if (!py.length) throw new ScholarshipError(400, "choose a payee from the list", "no_payee");

    return tx(pool, async (c) => {
      const id = rid("aw"), ruleId = rid("ru");
      await c.query(
        `INSERT INTO scholarship_awards (id, sponsor_account_id, recipient_account_id, cfi_account_id, payee_id, title, amount_cents, starts_on, ends_on)
         VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8)`, [id, sponsorId, cfiId, payeeId, title, amountCents, startsOn, endsOn]);
      await c.query("INSERT INTO scholarship_rules (id, award_id, milestone_key, percent_bp, solo_rule) VALUES ($1, $2, $3, $4, $5)", [ruleId, id, milestone, percentBp, soloRule]);
      const invite = await insertInvite(c, id);
      await logEvent(c, { awardId: id, actorId: sponsorId, event: "award_created",
        detail: { amountCents, percentBp, soloRule, installmentCents: installmentCents(amountCents, percentBp), startsOn, endsOn } });
      return { id, ruleId, soloRule, inviteCode: invite.code, inviteExpiresAt: invite.expiresAt };
    });
  }

  /** Sponsor replaces an unredeemed invite code (the old one stops working). The new code is returned once. */
  async function reissueInvite(sponsorId, awardId) {
    return tx(pool, async (c) => {
      const award = await loadAward(awardId, c, { lock: true });
      if (!award || award.sponsorId !== sponsorId) throw new ScholarshipError(404, "award not found", "no_award");
      if (award.recipientId) throw new ScholarshipError(409, "this invite has already been redeemed", "already_redeemed");
      await c.query("UPDATE scholarship_invites SET revoked_at = now() WHERE award_id = $1 AND redeemed_at IS NULL AND revoked_at IS NULL", [award.id]);
      const invite = await insertInvite(c, award.id);
      await logEvent(c, { awardId: award.id, actorId: sponsorId, event: "invite_reissued" });
      return { id: award.id, inviteCode: invite.code, inviteExpiresAt: invite.expiresAt };
    });
  }

  /**
   * The signed-in student redeems an invite code and becomes the award's recipient. Single use, race-safe (the invite and
   * award rows are locked). Every failure (unknown, malformed, used, revoked or expired) gets the same message, and an
   * account that keeps failing is rate-limited.
   */
  async function redeemInvite(accountId, rawCode) {
    if (!isValidStudentId(accountId)) throw new ScholarshipError(401, "sign in required", "signin");
    const { rows: fails } = await pool.query(
      "SELECT count(*)::int AS n FROM scholarship_events WHERE actor_id = $1 AND event = 'redeem_failed' AND at > now() - interval '1 hour'", [accountId]);
    if (fails[0].n >= REDEEM_FAIL_LIMIT) throw new ScholarshipError(429, "Too many invalid codes. Try again in an hour.", "rate_limited");
    const fail = async () => { await logEvent(pool, { actorId: accountId, event: "redeem_failed" }); throw new ScholarshipError(400, BAD_CODE, "bad_code"); };
    const norm = normalizeInviteCode(rawCode);
    if (!norm) return fail();
    let result;
    try {
      result = await tx(pool, async (c) => {
        const inv = await c.query(
          "SELECT id, award_id, expires_at, revoked_at, redeemed_at FROM scholarship_invites WHERE code_sha256 = $1 FOR UPDATE", [hashInviteCode(norm)]);
        const row = inv.rows[0];
        if (!row || row.redeemed_at || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) return null;
        const award = await loadAward(row.award_id, c, { lock: true });
        if (!award || award.recipientId) return null;
        if (accountId === award.sponsorId || accountId === award.cfiId) {
          throw new ScholarshipError(409, "This account is already the sponsor or the CFI on that award, so it can't also be the recipient.", "party_conflict");
        }
        await c.query("UPDATE scholarship_invites SET redeemed_by_account_id = $2, redeemed_at = now() WHERE id = $1", [row.id, accountId]);
        await c.query("UPDATE scholarship_awards SET recipient_account_id = $2 WHERE id = $1 AND recipient_account_id IS NULL", [award.id, accountId]);
        await logEvent(c, { awardId: award.id, actorId: accountId, event: "invite_redeemed" });
        return { id: award.id };
      });
    } catch (err) {
      if (err && err.code === "23505") return fail(); // a concurrent redemption of the same award won
      throw err;
    }
    return result || fail();
  }

  async function loadAward(id, db = pool, { lock = false } = {}) {
    if (!/^aw_[0-9a-f]{16}$/.test(String(id || ""))) return null;
    const { rows } = await db.query("SELECT * FROM scholarship_awards WHERE id = $1" + (lock ? " FOR UPDATE" : ""), [id]);
    return rows.length ? awardRow(rows[0]) : null;
  }

  async function rulesFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT id, milestone_key, percent_bp, solo_rule FROM scholarship_rules WHERE award_id = $1 ORDER BY created_at, id", [awardId]);
    return rows.map((r) => ({ id: r.id, milestone: r.milestone_key, percentBp: Number(r.percent_bp), soloRule: r.solo_rule }));
  }

  async function installmentsFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT * FROM scholarship_installments WHERE award_id = $1", [awardId]);
    return rows.map((r) => ({
      id: r.id, ruleId: r.rule_id, status: r.status, payableCents: Number(r.payable_cents), payeeId: r.payee_id,
      earnedBy: r.earned_by_account_id, confirmedBy: r.confirmed_by_account_id, confirmedAt: new Date(r.confirmed_at).toISOString(),
      entryId: r.entry_id, entryDate: dateStr(r.entry_date), entrySoloTenths: Number(r.entry_solo_tenths),
      evidenceSha256: r.evidence_sha256, soloRule: r.solo_rule,
      attestedBy: r.first_solo_attested_by || null, attestedAt: r.first_solo_attested_at ? new Date(r.first_solo_attested_at).toISOString() : null,
    }));
  }

  /** The viewer's relation to an award: 'sponsor' | 'recipient' | 'cfi' | null (the three are distinct by constraint). */
  function relation(award, accountId) {
    if (!award || !accountId) return null;
    if (award.sponsorId === accountId) return "sponsor";
    if (award.recipientId === accountId) return "recipient";
    if (award.cfiId === accountId) return "cfi";
    return null;
  }

  async function recipientEntries(recipientId, db = pool) {
    if (!recipientId) return [];
    const { rows } = await db.query("SELECT doc FROM student_docs WHERE student_id = $1 AND kind = 'entries'", [recipientId]);
    return Array.isArray(rows[0]?.doc) ? rows[0].doc : [];
  }

  async function listFor(accountId) {
    if (!isValidStudentId(accountId)) return [];
    const { rows } = await pool.query(
      `SELECT * FROM scholarship_awards WHERE sponsor_account_id = $1 OR recipient_account_id = $1 OR cfi_account_id = $1
        ORDER BY created_at DESC LIMIT 100`, [accountId]);
    return rows.map(awardRow).map((a) => ({ ...a, relation: relation(a, accountId) }));
  }

  /**
   * Assigned CFI confirms the first-solo milestone on one named entry. actorId comes from the session only.
   * attestFirstEver is the CFI's separate first-ever attestation; it is required (strictly === true) under first_ever_solo.
   * Returns the installment. Throws ScholarshipError(401|403|404|409|422).
   */
  async function confirmFirstSolo({ actorId, awardId, ruleId, entryId, attestFirstEver = false }) {
    if (!isValidStudentId(actorId)) throw new ScholarshipError(401, "sign in required", "signin");
    if (!/^[0-9a-f]{16}$/.test(String(entryId || ""))) throw new ScholarshipError(400, "entryId must name one logbook entry", "bad_entry");
    try {
      return await tx(pool, async (c) => {
        const award = await loadAward(awardId, c, { lock: true });
        if (!award) throw new ScholarshipError(404, "award not found", "no_award");
        if (award.cfiId !== actorId) {
          await logEvent(pool, { awardId: award.id, actorId, event: "confirm_refused", detail: { reason: "not_assigned_cfi", entryId } });
          throw new ScholarshipError(403, "only the CFI assigned to this award can confirm it", "not_assigned_cfi");
        }
        if (award.status !== "active") throw new ScholarshipError(409, "award is not active", "inactive");
        const rules = await rulesFor(award.id, c);
        const rule = ruleId ? rules.find((r) => r.id === ruleId) : rules.find((r) => r.milestone === "first_solo");
        if (!rule || rule.milestone !== "first_solo") throw new ScholarshipError(404, "rule not found on this award", "no_rule");
        const done = await c.query("SELECT 1 FROM scholarship_installments WHERE rule_id = $1", [rule.id]);
        if (done.rows.length) throw new ScholarshipError(409, "this installment is already confirmed", "already_confirmed");
        if (!award.recipientId) throw new ScholarshipError(409, "the recipient has not redeemed the invite code yet", "no_recipient");
        const entries = await recipientEntries(award.recipientId, c);
        const entry = entries.find((e) => e && e.id === entryId);
        if (!entry) throw new ScholarshipError(422, "that entry is not in the recipient's logbook", "not_recipient_entry");
        const firstEver = rule.soloRule === "first_ever_solo";
        const refuse = async (status, message, code) => {
          await logEvent(pool, { awardId: award.id, actorId, event: "confirm_refused", detail: { reason: code, entryId } });
          throw new ScholarshipError(status, message, code);
        };
        // 1) the flight itself: solo time above 0, dated inside the award period (any rule)
        const base = entryQualifies(entry, award);
        if (!base.ok) await refuse(422, "entry does not qualify: " + base.reason, "not_qualifying");
        // 2) first-ever solo needs the CFI's explicit, separate attestation on top of the flight
        if (firstEver && attestFirstEver !== true) {
          await refuse(422, "this award needs the CFI's explicit attestation that this was the student's first-ever solo", "attestation_required");
        }
        // 3) and the logbook must not already show an earlier solo, whatever the CFI attests
        const q = entryQualifiesForRule(entry, entries, award, rule.soloRule);
        if (!q.ok) await refuse(422, "entry does not qualify: " + q.reason, q.code);

        const confirmedAt = new Date().toISOString();
        const payable = installmentCents(award.amountCents, rule.percentBp);
        const evidence = {
          v: 2, awardId: award.id, ruleId: rule.id, milestone: rule.milestone, soloRule: rule.soloRule,
          entry: { id: entry.id, date: entry.date, soloTenths: soloTenths(entry) },
          period: { startsOn: award.startsOn, endsOn: award.endsOn },
          earnedBy: award.recipientId, confirmedBy: actorId, confirmedAt, payableCents: payable, payeeId: award.payeeId,
          firstEverAttestation: firstEver ? { attestedBy: actorId, attestedAt: confirmedAt } : null,
        };
        const salt = crypto.randomBytes(16).toString("hex");
        const id = rid("in");
        const ins = await c.query(
          `INSERT INTO scholarship_installments (id, award_id, rule_id, status, payable_cents, payee_id, earned_by_account_id,
             confirmed_by_account_id, confirmed_at, entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256,
             solo_rule, first_solo_attested_by, first_solo_attested_at)
           VALUES ($1, $2, $3, 'payable', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           ON CONFLICT (rule_id) DO NOTHING RETURNING id`,
          [id, award.id, rule.id, payable, award.payeeId, award.recipientId, actorId, confirmedAt, entry.id, entry.date, soloTenths(entry),
            JSON.stringify(evidence), salt, evidenceCommitment(salt, evidence),
            rule.soloRule, firstEver ? actorId : null, firstEver ? confirmedAt : null]);
        if (!ins.rows.length) throw new ScholarshipError(409, "this installment is already confirmed", "already_confirmed");
        await logEvent(c, { awardId: award.id, actorId, event: "installment_payable", detail: { installmentId: id, entryId: entry.id, payableCents: payable, soloRule: rule.soloRule, firstEverAttested: firstEver } });
        return (await installmentsFor(award.id, c)).find((i) => i.id === id);
      });
    } catch (err) {
      if (err && err.code === "23505") throw new ScholarshipError(409, "this installment is already confirmed", "already_confirmed");
      throw err;
    }
  }

  /**
   * Everything a page needs for one award, shaped for the viewer's relation.
   * PRIVACY: the sponsor's view never carries logbook entries. The only logbook-derived facts the sponsor gets are the
   * progress state (computed here, server side) and, once confirmed, the one qualifying flight's date and solo time.
   */
  async function viewFor(accountId, awardId) {
    const award = await loadAward(awardId);
    const rel = relation(award, accountId);
    if (!rel) return null;
    const [rules, installments, payeeRows, inviteRows] = await Promise.all([rulesFor(award.id), installmentsFor(award.id),
      pool.query("SELECT id, name, kind FROM scholarship_payees WHERE id = $1", [award.payeeId]),
      rel === "sponsor" ? pool.query("SELECT expires_at, revoked_at, redeemed_at FROM scholarship_invites WHERE award_id = $1 ORDER BY created_at DESC LIMIT 1", [award.id]) : { rows: [] }]);
    const rule = rules.find((r) => r.milestone === "first_solo");
    const inst = rule ? installments.find((i) => i.ruleId === rule.id) || null : null;
    const soloRule = rule ? rule.soloRule : DEFAULT_SOLO_RULE;
    const allEntries = await recipientEntries(award.recipientId);
    const state = installmentState({ confirmation: inst, entries: allEntries, award, soloRule });
    const entries = rel === "sponsor" ? [] : allEntries;
    const priorSolo = soloRule === "first_ever_solo" && !inst && hasSoloBeforePeriod(allEntries, award);
    const inv = inviteRows.rows[0];
    const invite = rel !== "sponsor" ? null : award.recipientId ? { state: "redeemed" }
      : inv && !inv.revoked_at && !inv.redeemed_at && new Date(inv.expires_at).getTime() > Date.now() ? { state: "live", expiresAt: new Date(inv.expires_at).toISOString() } : { state: "expired" };
    const who = await names([award.sponsorId, award.recipientId, award.cfiId, ...installments.map((i) => i.confirmedBy)]);
    return { relation: rel, award, rules, rule, soloRule, installments, installment: inst, state, priorSolo, invite, payee: payeeRows.rows[0] || null, entries, names: who };
  }

  return { roles, names, payees, cfis, createAward, reissueInvite, redeemInvite, loadAward, rulesFor, installmentsFor, relation, listFor, confirmFirstSolo, viewFor, recipientEntries };
}
