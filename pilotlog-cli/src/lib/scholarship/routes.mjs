/**
 * routes.mjs — scholarship sponsor side (prototype). Registered by readApi ONLY when PILOTLOG_ENABLE_SCHOLARSHIP is on
 * AND accounts v2 is enabled (PILOTLOG_ACCOUNTS_V2 + Postgres). Flag off: nothing is mounted, every path 404s.
 *
 *   GET  /scholarship                              hub: the signed-in account's awards (as sponsor / recipient / CFI)
 *   GET  /scholarship/new                          sponsor form (sponsor role only): terms + the rule picker
 *   GET  /scholarship/redeem                       student form: redeem an invite code (signed in)
 *   GET  /scholarship/awards/:id                   award page, shaped by the viewer's relation (others: 404)
 *   GET  /api/v2/scholarship/awards/:id            same, JSON
 *   POST /api/v2/scholarship/awards                sponsor issues an award {title, cfiAccountId, payeeId, startsOn, endsOn,
 *                                                  amount, percent, milestone, soloRule?} -> 201 + a single-use inviteCode
 *                                                  (soloRule: first_ever_solo (default) | any_solo). There is no recipient
 *                                                  lookup: a recipientEmail in the body is never read.
 *   POST /api/v2/scholarship/awards/:id/invite     sponsor replaces an unredeemed invite code (returned once)
 *   POST /api/v2/scholarship/awards/:id/replace    sponsor replaces an award (the rule is locked at issue, so this is how it
 *                                                  changes): the original is kept, marked replaced and linked; terms copy over
 *                                                  unless overridden; the recipient carries over if redeemed, else a new code
 *   GET  /scholarship/entries/:id                  the student's own logbook entry: review / correct it (date, solo, dual)
 *   POST /api/v2/scholarship/redeem                signed-in student redeems {code}; every failure gets the same 400; on
 *                                                  success also returns conflict[] (solo entries before the award starts)
 *   POST /api/v2/scholarship/awards/:id/confirm    assigned CFI confirms {entryId, ruleId?, attestFirstEver?}; under
 *                                                  first_ever_solo attestFirstEver must be exactly true (else 422)
 *
 * Identity: the acting account is req.accountV2.studentId from the server-side session cookie, nothing else. Body
 * fields such as reviewerMidname, reviewerRole, confirmedBy, cfiAccountId (on confirm) or studentId are never read.
 * Writes also pass the same-origin guard used by every /api/v2 write.
 */
import { sameOriginWritesV2 } from "../accounts/http.mjs";
import { STRICT_CSP } from "../cockpit/csp.mjs";
import { createScholarshipStore, ScholarshipError } from "./store.mjs";
import { renderHub, renderNewAward, renderAward, renderRedeem, renderEntryReview, renderNotFound, renderForbidden, renderSignInNeeded, viewerUser } from "./pages.mjs";
import { installmentCents, qualifyingEntriesForRule, SOLO_RULES, STATE_LABELS } from "../../../../public/js/scholarship/terms.js";

export const SCHOLARSHIP_HEADERS = Object.freeze({
  "Content-Security-Policy": STRICT_CSP, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow",
});

export function registerScholarshipRoutes(app, { pool, escapeHtml: esc, env = process.env, store: injected = null }) {
  const store = injected ?? createScholarshipStore({ pool });
  const guard = sameOriginWritesV2({ env });
  const actor = (req) => req.accountV2?.studentId || null;
  const html = (res, status, body) => res.status(status).set(SCHOLARSHIP_HEADERS).type("html").send(body);
  const wrap = (fn, json = false) => async (req, res) => {
    try { await fn(req, res); } catch (err) {
      if (err instanceof ScholarshipError) {
        if (json) return res.status(err.status).set("Cache-Control", "no-store").json({ ok: false, error: err.message, code: err.code, ...(err.extra || {}) });
        return html(res, err.status, renderForbidden(esc, null, err.message));
      }
      console.error("[scholarship] " + req.method + " " + req.path + ": " + err.message);
      if (!res.headersSent) json ? res.status(500).json({ ok: false, error: "request failed" }) : html(res, 500, renderForbidden(esc, null, "Something went wrong."));
    }
  };
  async function who(req) {
    const id = actor(req);
    const roles = await store.roles(id);
    const name = (await store.names([id]))[id];
    return { id, roles, user: viewerUser(name, roles, id) };
  }

  app.get("/scholarship", wrap(async (req, res) => {
    if (!actor(req)) return html(res, 401, renderSignInNeeded(esc));
    const w = await who(req);
    html(res, 200, renderHub(esc, { user: w.user, roles: w.roles, awards: await store.listFor(w.id) }));
  }));

  app.get("/scholarship/new", wrap(async (req, res) => {
    if (!actor(req)) return html(res, 401, renderSignInNeeded(esc));
    const w = await who(req);
    if (!w.roles.includes("sponsor")) return html(res, 403, renderForbidden(esc, w.user, "Only a sponsor account can create awards."));
    html(res, 200, renderNewAward(esc, { user: w.user, cfis: await store.cfis(), payees: await store.payees(), defaults: {} }));
  }));

  app.get("/scholarship/redeem", wrap(async (req, res) => {
    if (!actor(req)) return html(res, 401, renderSignInNeeded(esc));
    const w = await who(req);
    html(res, 200, renderRedeem(esc, { user: w.user }));
  }));

  app.get("/scholarship/entries/:id", wrap(async (req, res) => {
    if (!actor(req)) return html(res, 401, renderSignInNeeded(esc));
    const w = await who(req);
    const found = await store.entryForReview(w.id, req.params.id);
    if (!found) return html(res, 404, renderNotFound(esc, w.user));
    html(res, 200, renderEntryReview(esc, { user: w.user, ...found, back: /^aw_[0-9a-f]{16}$/.test(String(req.query.award || "")) ? "/scholarship/awards/" + req.query.award : "/scholarship" }));
  }));

  app.get("/scholarship/awards/:id", wrap(async (req, res) => {
    if (!actor(req)) return html(res, 401, renderSignInNeeded(esc));
    const w = await who(req);
    const view = await store.viewFor(w.id, req.params.id);
    if (!view) return html(res, 404, renderNotFound(esc, w.user));
    html(res, 200, renderAward(esc, { user: w.user, view }));
  }));

  app.get("/api/v2/scholarship/awards/:id", wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    const view = await store.viewFor(id, req.params.id);
    if (!view) return res.status(404).json({ ok: false, error: "award not found" });
    res.json({ ok: true, ...publicView(view) });
  }, true));

  app.post("/api/v2/scholarship/awards", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    const b = req.body || {};
    const out = await store.createAward(id, {
      title: b.title, cfiAccountId: b.cfiAccountId, payeeId: b.payeeId, startsOn: b.startsOn, endsOn: b.endsOn,
      amount: b.amount, percent: b.percent, milestone: b.milestone, soloRule: b.soloRule,
    });
    // The code is shown once, here. Only its hash is stored.
    res.status(201).json({ ok: true, id: out.id, ruleId: out.ruleId, soloRule: out.soloRule, inviteCode: out.inviteCode,
      inviteExpiresAt: out.inviteExpiresAt, href: "/scholarship/awards/" + out.id });
  }, true));

  app.post("/api/v2/scholarship/awards/:id/replace", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    const b = req.body || {};
    const out = await store.replaceAward(id, req.params.id, {
      title: b.title, cfiAccountId: b.cfiAccountId, payeeId: b.payeeId, startsOn: b.startsOn, endsOn: b.endsOn,
      amount: b.amount, percent: b.percent, soloRule: b.soloRule,
    });
    res.status(201).json({ ok: true, id: out.id, replacesId: out.replacesId, soloRule: out.soloRule, carriedOver: out.carriedOver,
      inviteCode: out.inviteCode, inviteExpiresAt: out.inviteExpiresAt, href: "/scholarship/awards/" + out.id });
  }, true));

  app.post("/api/v2/scholarship/awards/:id/invite", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    const out = await store.reissueInvite(id, req.params.id);
    res.status(201).json({ ok: true, id: out.id, inviteCode: out.inviteCode, inviteExpiresAt: out.inviteExpiresAt, href: "/scholarship/awards/" + out.id });
  }, true));

  app.post("/api/v2/scholarship/redeem", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    const out = await store.redeemInvite(id, typeof req.body?.code === "string" ? req.body.code : "");
    // conflict: solo flights dated before the award starts (first-ever rule only), so the student hears about it right now
    res.status(200).json({ ok: true, id: out.id, href: "/scholarship/awards/" + out.id, soloRule: out.soloRule, conflict: out.conflict, undated: out.undated });
  }, true));

  app.post("/api/v2/scholarship/awards/:id/confirm", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    // Only entryId, ruleId and attestFirstEver are read from the body. Reviewer identity is the session account.
    // attestFirstEver counts only as the boolean true (not "true", 1 or "yes").
    const b = req.body || {};
    const installment = await store.confirmFirstSolo({ actorId: id, awardId: req.params.id, ruleId: typeof b.ruleId === "string" ? b.ruleId : null,
      entryId: typeof b.entryId === "string" ? b.entryId : "", attestFirstEver: b.attestFirstEver === true });
    res.status(201).json({ ok: true, installment });
  }, true));

  return { store };
}

const ruleInfo = (key) => ({ key, label: (SOLO_RULES[key] || SOLO_RULES.first_ever_solo).label });

/**
 * JSON view. PRIVACY: the sponsor never receives logbook entries, entry ids, or any other flight. They get the recipient's
 * name (in names), a progress state, and, once confirmed, only the qualifying flight's date and solo time plus who
 * confirmed it and when, the amount and the payee. During a first-ever conflict the sponsor gets the state
 * "conflict" and nothing about which flight. The student and the assigned CFI get the entries that satisfy the rule, the
 * conflicting entries and the correction history.
 */
export function publicView(view) {
  const { relation, award, rule, soloRule, installment: inst, state, conflict, undated, corrections, replacedBy, replaces, invite, payee, entries, names } = view;
  let record = inst;
  if (inst && relation === "sponsor") {
    // Only the qualifying flight's date + solo time. Not its entry id.
    const { entryId, ...rest } = inst; // eslint-disable-line no-unused-vars
    record = rest;
  }
  const party = relation === "sponsor" ? {} : { conflict: { entries: conflict }, clarify: { entries: undated }, corrections };
  return {
    relation, award: { ...award }, payee, names,
    soloRule: ruleInfo(soloRule),
    rule: rule ? { id: rule.id, milestone: rule.milestone, percentBp: rule.percentBp, soloRule, installmentCents: installmentCents(award.amountCents, rule.percentBp) } : null,
    installment: { state, label: STATE_LABELS[state], record },
    replacedBy, replaces,
    ...(relation === "sponsor" ? { invite } : { priorSoloOnRecord: conflict.length > 0 }),
    ...party,
    qualifyingEntries: relation === "sponsor" ? [] : qualifyingEntriesForRule(entries, award, soloRule).map((e) => ({ id: e.id, date: e.date, solo: e.solo })),
  };
}
