/**
 * routes.mjs — scholarship sponsor side (prototype). Registered by readApi ONLY when PILOTLOG_ENABLE_SCHOLARSHIP is on
 * AND accounts v2 is enabled (PILOTLOG_ACCOUNTS_V2 + Postgres). Flag off: nothing is mounted, every path 404s.
 *
 *   GET  /scholarship                              hub: the signed-in account's awards (as sponsor / recipient / CFI)
 *   GET  /scholarship/new                          sponsor form (sponsor role only)
 *   GET  /scholarship/awards/:id                   award page, shaped by the viewer's relation (others: 404)
 *   GET  /api/v2/scholarship/awards/:id            same, JSON
 *   POST /api/v2/scholarship/awards                sponsor creates an award {title, recipientEmail, cfiAccountId, payeeId,
 *                                                  startsOn, endsOn, amount, percent, milestone}
 *   POST /api/v2/scholarship/awards/:id/confirm    assigned CFI confirms {entryId, ruleId?}
 *
 * Identity: the acting account is req.accountV2.studentId from the server-side session cookie, nothing else. Body
 * fields such as reviewerMidname, reviewerRole, confirmedBy, cfiAccountId (on confirm) or studentId are never read.
 * Writes also pass the same-origin guard used by every /api/v2 write.
 */
import { sameOriginWritesV2 } from "../accounts/http.mjs";
import { STRICT_CSP } from "../cockpit/csp.mjs";
import { createScholarshipStore, ScholarshipError } from "./store.mjs";
import { renderHub, renderNewAward, renderAward, renderNotFound, renderForbidden, renderSignInNeeded, viewerUser } from "./pages.mjs";
import { installmentCents, installmentState, qualifyingEntries, STATE_LABELS } from "../../../../public/js/scholarship/terms.js";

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
        if (json) return res.status(err.status).set("Cache-Control", "no-store").json({ ok: false, error: err.message, code: err.code });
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
    html(res, 200, renderNewAward(esc, { user: w.user, cfis: await store.cfis(), payees: await store.payees(),
      defaults: { recipientEmail: typeof req.query.recipient === "string" ? req.query.recipient.slice(0, 254) : "" } }));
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
      title: b.title, recipientEmail: b.recipientEmail, cfiAccountId: b.cfiAccountId, payeeId: b.payeeId,
      startsOn: b.startsOn, endsOn: b.endsOn, amount: b.amount, percent: b.percent, milestone: b.milestone,
    });
    res.status(201).json({ ok: true, id: out.id, ruleId: out.ruleId, href: "/scholarship/awards/" + out.id });
  }, true));

  app.post("/api/v2/scholarship/awards/:id/confirm", guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = actor(req);
    if (!id) return res.status(401).json({ ok: false, error: "sign in required", signIn: "/signin" });
    // Only entryId (and optionally ruleId) are read from the body. Reviewer identity is the session account.
    const b = req.body || {};
    const installment = await store.confirmFirstSolo({ actorId: id, awardId: req.params.id, ruleId: typeof b.ruleId === "string" ? b.ruleId : null,
      entryId: typeof b.entryId === "string" ? b.entryId : "" });
    res.status(201).json({ ok: true, installment });
  }, true));

  return { store };
}

/** JSON view: sponsor gets no logbook; recipient/CFI get only qualifying entries (id, date, solo). */
export function publicView(view) {
  const { relation, award, rules, installments, payee, entries, names } = view;
  const rule = rules.find((r) => r.milestone === "first_solo");
  const inst = rule ? installments.find((i) => i.ruleId === rule.id) || null : null;
  const state = relation === "sponsor" && !inst ? "not_payable" : installmentState({ confirmation: inst, entries, award });
  return {
    relation, award: { ...award }, payee, names,
    rule: rule ? { ...rule, installmentCents: installmentCents(award.amountCents, rule.percentBp) } : null,
    installment: { state, label: STATE_LABELS[state] || "Not payable yet", record: inst },
    qualifyingEntries: relation === "sponsor" ? [] : qualifyingEntries(entries, award).map((e) => ({ id: e.id, date: e.date, solo: e.solo })),
  };
}
