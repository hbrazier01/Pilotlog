/**
 * store.mjs — scholarship award store (Postgres, accounts v2). Every function takes the acting account id from the
 * server-side session (never from the request body). See schema.mjs for the tables.
 *
 * The confirmation (confirmFirstSolo) is the authoritative check. In one transaction it:
 *   1. locks the award row (SELECT ... FOR UPDATE), so concurrent confirmations for one award run one at a time;
 *   2. requires the acting account to be the award's cfi_account_id (403 otherwise);
 *   3. reads the recipient's own logbook (student_docs 'entries') and finds the named entry id there (422 if absent);
 *   4. checks the rule: solo time above 0 and a date inside the award period (422 otherwise);
 *   5. refuses if the rule already has an installment (409);
 *   6. inserts the 'payable' installment with the evidence captured now (entry id, date, solo tenths, CFI, time).
 * UNIQUE (rule_id) on scholarship_installments is the backstop: a second insert can never create a second row.
 */
import crypto from "node:crypto";
import { isValidStudentId } from "../accounts/ids.mjs";
import { normalizeEmail } from "../accounts/magicLink.mjs";
import {
  MILESTONES, parseDollarsToCents, parsePercentToBp, installmentCents, isIsoDate, entryQualifies, soloTenths,
} from "../../../../public/js/scholarship/terms.js";

export class ScholarshipError extends Error {
  constructor(status, message, code = "") { super(message); this.status = status; this.code = code; }
}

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

  /** Recipient lookup by the email identity on their PilotLog account (sponsor types it on the form). */
  async function accountByEmail(email) {
    let e;
    try { e = normalizeEmail(email); } catch { return null; }
    if (!e) return null;
    const { rows } = await pool.query(
      `SELECT s.id FROM identities i JOIN students s ON s.id = i.student_id WHERE i.type = 'email' AND i.subject = $1 AND s.status = 'active'`, [e]);
    return rows[0]?.id || null;
  }

  /** Sponsor creates an award + its first-solo rule. Input is validated here; ids of the parties are resolved server-side. */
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
    const recipientId = await accountByEmail(input.recipientEmail);
    if (!recipientId) throw new ScholarshipError(400, "no active PilotLog account has that recipient email", "no_recipient");
    const cfiId = String(input.cfiAccountId ?? "");
    if (!isValidStudentId(cfiId) || !(await roles(cfiId)).includes("cfi")) throw new ScholarshipError(400, "choose a CFI account from the list", "no_cfi");
    if (recipientId === cfiId || recipientId === sponsorId || cfiId === sponsorId) {
      throw new ScholarshipError(400, "sponsor, recipient and CFI must be three different accounts", "same_party");
    }
    const payeeId = String(input.payeeId ?? "");
    const { rows: py } = await pool.query("SELECT id FROM scholarship_payees WHERE id = $1", [payeeId]);
    if (!py.length) throw new ScholarshipError(400, "choose a payee from the list", "no_payee");

    return tx(pool, async (c) => {
      const id = rid("aw"), ruleId = rid("ru");
      await c.query(
        `INSERT INTO scholarship_awards (id, sponsor_account_id, recipient_account_id, cfi_account_id, payee_id, title, amount_cents, starts_on, ends_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [id, sponsorId, recipientId, cfiId, payeeId, title, amountCents, startsOn, endsOn]);
      await c.query("INSERT INTO scholarship_rules (id, award_id, milestone_key, percent_bp) VALUES ($1, $2, $3, $4)", [ruleId, id, milestone, percentBp]);
      await logEvent(c, { awardId: id, actorId: sponsorId, event: "award_created",
        detail: { amountCents, percentBp, installmentCents: installmentCents(amountCents, percentBp), startsOn, endsOn } });
      return { id, ruleId };
    });
  }

  async function loadAward(id, db = pool, { lock = false } = {}) {
    if (!/^aw_[0-9a-f]{16}$/.test(String(id || ""))) return null;
    const { rows } = await db.query("SELECT * FROM scholarship_awards WHERE id = $1" + (lock ? " FOR UPDATE" : ""), [id]);
    return rows.length ? awardRow(rows[0]) : null;
  }

  async function rulesFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT id, milestone_key, percent_bp FROM scholarship_rules WHERE award_id = $1 ORDER BY created_at, id", [awardId]);
    return rows.map((r) => ({ id: r.id, milestone: r.milestone_key, percentBp: Number(r.percent_bp) }));
  }

  async function installmentsFor(awardId, db = pool) {
    const { rows } = await db.query("SELECT * FROM scholarship_installments WHERE award_id = $1", [awardId]);
    return rows.map((r) => ({
      id: r.id, ruleId: r.rule_id, status: r.status, payableCents: Number(r.payable_cents), payeeId: r.payee_id,
      earnedBy: r.earned_by_account_id, confirmedBy: r.confirmed_by_account_id, confirmedAt: new Date(r.confirmed_at).toISOString(),
      entryId: r.entry_id, entryDate: dateStr(r.entry_date), entrySoloTenths: Number(r.entry_solo_tenths),
      evidenceSha256: r.evidence_sha256,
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
   * Returns the installment. Throws ScholarshipError(401|403|404|409|422).
   */
  async function confirmFirstSolo({ actorId, awardId, ruleId, entryId }) {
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
        const entries = await recipientEntries(award.recipientId, c);
        const entry = entries.find((e) => e && e.id === entryId);
        if (!entry) throw new ScholarshipError(422, "that entry is not in the recipient's logbook", "not_recipient_entry");
        const q = entryQualifies(entry, award);
        if (!q.ok) throw new ScholarshipError(422, "entry does not qualify: " + q.reason, "not_qualifying");

        const confirmedAt = new Date().toISOString();
        const payable = installmentCents(award.amountCents, rule.percentBp);
        const evidence = {
          v: 1, awardId: award.id, ruleId: rule.id, milestone: rule.milestone,
          entry: { id: entry.id, date: entry.date, soloTenths: soloTenths(entry) },
          period: { startsOn: award.startsOn, endsOn: award.endsOn },
          earnedBy: award.recipientId, confirmedBy: actorId, confirmedAt, payableCents: payable, payeeId: award.payeeId,
        };
        const salt = crypto.randomBytes(16).toString("hex");
        const id = rid("in");
        const ins = await c.query(
          `INSERT INTO scholarship_installments (id, award_id, rule_id, status, payable_cents, payee_id, earned_by_account_id,
             confirmed_by_account_id, confirmed_at, entry_id, entry_date, entry_solo_tenths, evidence, evidence_salt, evidence_sha256)
           VALUES ($1, $2, $3, 'payable', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (rule_id) DO NOTHING RETURNING id`,
          [id, award.id, rule.id, payable, award.payeeId, award.recipientId, actorId, confirmedAt, entry.id, entry.date, soloTenths(entry),
            JSON.stringify(evidence), salt, evidenceCommitment(salt, evidence)]);
        if (!ins.rows.length) throw new ScholarshipError(409, "this installment is already confirmed", "already_confirmed");
        await logEvent(c, { awardId: award.id, actorId, event: "installment_payable", detail: { installmentId: id, entryId: entry.id, payableCents: payable } });
        return (await installmentsFor(award.id, c)).find((i) => i.id === id);
      });
    } catch (err) {
      if (err && err.code === "23505") throw new ScholarshipError(409, "this installment is already confirmed", "already_confirmed");
      throw err;
    }
  }

  /** Everything a page needs for one award, shaped for the viewer's relation. Returns null if the viewer has none. */
  async function viewFor(accountId, awardId) {
    const award = await loadAward(awardId);
    const rel = relation(award, accountId);
    if (!rel) return null;
    const [rules, installments, payeeRows] = await Promise.all([rulesFor(award.id), installmentsFor(award.id),
      pool.query("SELECT id, name, kind FROM scholarship_payees WHERE id = $1", [award.payeeId])]);
    // The sponsor never sees the recipient's logbook; the recipient and the assigned CFI see the qualifying entries.
    const entries = rel === "sponsor" ? [] : await recipientEntries(award.recipientId);
    const who = await names([award.sponsorId, award.recipientId, award.cfiId, ...installments.map((i) => i.confirmedBy)]);
    return { relation: rel, award, rules, installments, payee: payeeRows.rows[0] || null, entries, names: who };
  }

  return { roles, names, payees, cfis, accountByEmail, createAward, loadAward, rulesFor, installmentsFor, relation, listFor, confirmFirstSolo, viewFor, recipientEntries };
}
