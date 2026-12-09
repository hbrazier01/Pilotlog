/**
 * pages.mjs — minimal server-rendered scholarship pages (prototype, behind PILOTLOG_ENABLE_SCHOLARSHIP).
 * Strict CSP: the cockpit shell, one registered page stylesheet (/cockpit/assets/scholarship.css) and one external
 * module (/js/scholarship/scholarship.js). No inline <script>/<style>, no style="" and no on*= handlers.
 * "Payable" is a recorded state; these pages never offer to pay anything.
 */
import { shellStart, shellEnd, registerPageCss } from "../cockpit/chrome.mjs";
import { MILESTONES, STATE_LABELS, formatCents, formatBp, installmentCents, installmentState, qualifyingEntries, soloTenths, entryQualifies } from "../../../../public/js/scholarship/terms.js";

export const SCHOLARSHIP_JS = "/js/scholarship/scholarship.js";

registerPageCss("scholarship", () => [
  ".sc-wrap{display:grid;gap:16px;margin-top:16px}",
  ".sc-card{padding:18px 20px}",
  ".sc-card h1{font:700 22px var(--mono);letter-spacing:.06em;margin:6px 0 4px}",
  ".sc-card h2{font:700 13px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--cy);margin-bottom:10px}",
  ".sc-note{border:1px solid rgba(251,191,36,.35);background:rgba(251,191,36,.06);color:var(--am);border-radius:12px;padding:10px 12px;font-size:12px;margin-top:10px}",
  ".sc-kv{display:grid;grid-template-columns:minmax(120px,200px) 1fr;gap:6px 14px;font-size:13px}",
  ".sc-kv dt{color:var(--dim);font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;padding-top:2px}",
  ".sc-kv dd{font-family:var(--mono);overflow-wrap:anywhere}",
  ".sc-state{display:inline-block;border-radius:999px;padding:4px 12px;font:700 12px var(--mono);letter-spacing:.06em;border:1px solid var(--line)}",
  ".sc-state.pending{color:var(--dim)}.sc-state.awaiting_cfi{color:var(--am);border-color:rgba(251,191,36,.5)}.sc-state.payable{color:var(--gr);border-color:rgba(52,245,160,.5)}",
  ".sc-amt{font:700 28px var(--mono);color:var(--txt);margin:6px 0}",
  ".sc-list{list-style:none;display:grid;gap:8px}",
  ".sc-list li{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between}",
  ".sc-form{display:grid;gap:12px;max-width:560px}",
  ".sc-form label{display:grid;gap:4px;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}",
  ".sc-form input,.sc-form select{background:rgba(3,6,15,.6);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font:14px var(--mono);text-transform:none;letter-spacing:0}",
  ".sc-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
  ".sc-preview{font:700 16px var(--mono);color:var(--gr)}",
  ".sc-msg{min-height:1.2em;font-size:12px}.sc-msg.err{color:#ff6b8b}.sc-msg.ok{color:var(--gr)}",
  ".sc-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}",
  "@media (max-width:560px){.sc-kv{grid-template-columns:1fr}.sc-row{grid-template-columns:1fr}.sc-card h1{font-size:18px}}",
].join("\n"));

const ROLE_LABEL = { sponsor: "SPONSOR", cfi: "CFI", recipient: "STUDENT" };
const REL_LABEL = { sponsor: "Sponsor view", recipient: "Student view", cfi: "Assigned CFI view" };

export function viewerUser(name, roles = [], studentId = "") {
  const n = String(name || "PilotLog account");
  const initials = n.split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase() || "PL";
  const role = roles.includes("sponsor") ? "SPONSOR" : roles.includes("cfi") ? "CFI" : "STUDENT";
  return { name: n.toUpperCase(), initials, role, sample: false, account: { signedIn: true, studentId } };
}

const head = (esc, title, user) => shellStart({ title, active: "scholarship", demo: false, escapeHtml: esc, user, css: ["scholarship"] });
const tail = () => shellEnd({ scripts: [SCHOLARSHIP_JS] });
const PROTOTYPE = "PROTOTYPE. Sample data only. Payable is a recorded state: no money moves, nothing is scheduled or sent to the payee.";
const kv = (esc, rows) => '<dl class="sc-kv">' + rows.map(([k, v]) => "<dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd>").join("") + "</dl>";
const hours = (tenths) => (tenths / 10).toFixed(1) + " h";
const utc = (iso) => String(iso || "").replace("T", " ").slice(0, 16) + " UTC";

export function renderSignInNeeded(esc) {
  return shellStart({ title: "Scholarships", active: "scholarship", demo: false, escapeHtml: esc, user: null, css: ["scholarship"] })
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Scholarships · Prototype</div><h1>SIGN IN REQUIRED</h1>'
    + '<p class="dim">Scholarship awards are only shown to their sponsor, recipient and assigned CFI. <a href="/signin">Sign in</a> first.</p></section></div>' + tail();
}

export function renderHub(esc, { user, roles = [], awards = [] }) {
  const group = (rel, heading) => {
    const list = awards.filter((a) => a.relation === rel);
    if (!list.length) return "";
    return '<section class="glass sc-card"><h2>' + esc(heading) + '</h2><ul class="sc-list">' + list.map((a) =>
      '<li><span><b>' + esc(a.title) + '</b><br><span class="dim mono">' + esc(formatCents(a.amountCents)) + " · " + esc(a.startsOn) + " to " + esc(a.endsOn) + "</span></span>"
      + '<a class="btn sm" href="/scholarship/awards/' + esc(a.id) + '" data-award-link>Open</a></li>').join("") + "</ul></section>";
  };
  const body = group("sponsor", "Awards you sponsor") + group("recipient", "Your scholarship") + group("cfi", "Awards you confirm as CFI");
  return head(esc, "Scholarships", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Scholarships · Prototype</div><h1>SCHOLARSHIPS</h1>'
    + '<p class="dim">Milestone-based scholarship awards. A sponsor funds an award, the assigned CFI confirms a milestone from their own account, and the installment becomes payable to the school.</p>'
    + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div>"
    + (roles.includes("sponsor") ? '<div class="sc-actions"><a class="btn" href="/scholarship/new" id="scNew">New award</a></div>' : "")
    + "</section>" + (body || '<section class="glass sc-card"><p class="dim">No awards yet.</p></section>') + "</div>" + tail();
}

export function renderNewAward(esc, { user, cfis = [], payees = [], defaults = {} }) {
  const opt = (rows) => rows.map((r) => '<option value="' + esc(r.id) + '">' + esc(r.name) + "</option>").join("");
  const field = (label, name, attrs = "") => "<label>" + esc(label) + '<input name="' + name + '" ' + attrs + "></label>";
  return head(esc, "New scholarship award", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Sponsor · New award</div><h1>NEW AWARD</h1>'
    + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div></section>"
    + '<section class="glass sc-card"><form class="sc-form" id="scAwardForm" novalidate>'
    + field("Award title", "title", 'value="' + esc(defaults.title || "First-solo scholarship (sample)") + '" maxlength="120" required')
    + field("Recipient (student account email)", "recipientEmail", 'type="email" autocomplete="off" value="' + esc(defaults.recipientEmail || "") + '" required')
    + '<label>Assigned CFI<select name="cfiAccountId" required>' + opt(cfis) + "</select></label>"
    + '<div class="sc-row">' + field("Award starts", "startsOn", 'type="date" value="' + esc(defaults.startsOn || "") + '" required')
    + field("Award ends", "endsOn", 'type="date" value="' + esc(defaults.endsOn || "") + '" required') + "</div>"
    + '<label>Payee (school)<select name="payeeId" required>' + opt(payees) + "</select></label>"
    + '<div class="sc-row">' + field("Award amount (USD)", "amount", 'inputmode="decimal" value="' + esc(defaults.amount || "5000") + '" required')
    + field("Completed first solo earns (%)", "percent", 'inputmode="decimal" value="' + esc(defaults.percent || "20") + '" required') + "</div>"
    + '<input type="hidden" name="milestone" value="first_solo">'
    + '<p>Rule: <b>' + esc(MILESTONES.first_solo.label) + '</b> earns the percentage above. <span class="dim">' + esc(MILESTONES.first_solo.evidence) + "</span></p>"
    + '<p>Installment from these terms: <span class="sc-preview" id="scPreview">—</span></p>'
    + '<div class="sc-actions"><button class="btn" type="submit" id="scCreate">Create award</button><a class="btn ghost" href="/scholarship">Cancel</a></div>'
    + '<p class="sc-msg" id="scMsg" role="status"></p></form></section></div>' + tail();
}

function stateBadge(esc, state) {
  return '<span class="sc-state ' + esc(state) + '" id="scState" data-state="' + esc(state) + '">' + esc(STATE_LABELS[state]) + "</span>";
}

export function renderAward(esc, { user, view }) {
  const { relation, award, rules, installments, payee, entries, names } = view;
  const rule = rules.find((r) => r.milestone === "first_solo");
  const inst = rule ? installments.find((i) => i.ruleId === rule.id) || null : null;
  const amount = rule ? installmentCents(award.amountCents, rule.percentBp) : 0;
  const state = installmentState({ confirmation: inst, entries: relation === "sponsor" ? [] : entries, award });
  // The sponsor does not see the logbook, so before confirmation the sponsor sees "Awaiting CFI confirmation" as the
  // open state (the student has not necessarily flown yet; the sponsor is told it is not payable yet).
  const shownState = relation === "sponsor" && !inst ? "awaiting_cfi" : state;
  const terms = kv(esc, [
    ["Sponsor", names[award.sponsorId] || "—"], ["Recipient", names[award.recipientId] || "—"], ["Assigned CFI", names[award.cfiId] || "—"],
    ["Award period", award.startsOn + " to " + award.endsOn], ["Award amount", formatCents(award.amountCents)],
    ["Payee", payee ? payee.name : "—"], ["Rule", rule ? MILESTONES.first_solo.label + " earns " + formatBp(rule.percentBp) : "—"],
  ]);
  let instHtml = '<section class="glass sc-card" id="scInstallment" data-rule="' + esc(rule ? rule.id : "") + '"><h2>Installment · ' + esc(MILESTONES.first_solo.label) + "</h2>"
    + '<div class="sc-amt" id="scAmount">' + esc(formatCents(amount)) + "</div>"
    + '<p class="dim mono">' + esc(formatCents(award.amountCents)) + " × " + esc(rule ? formatBp(rule.percentBp) : "—") + " = " + esc(formatCents(amount)) + "</p>"
    + "<p>" + (relation === "sponsor" && !inst ? '<span class="sc-state awaiting_cfi" id="scState" data-state="not_payable">Not payable yet: awaiting the assigned CFI</span>' : stateBadge(esc, shownState)) + "</p>";
  if (inst) {
    instHtml += '<div class="sc-wrap">' + kv(esc, [
      ["Earned by", names[inst.earnedBy] || "—"], ["Evidence: entry id", inst.entryId], ["Evidence: flight date", inst.entryDate],
      ["Evidence: solo time", hours(inst.entrySoloTenths)], ["Confirmed by (CFI)", names[inst.confirmedBy] || "—"],
      ["Confirmed at", utc(inst.confirmedAt)], ["Payable amount", formatCents(inst.payableCents)], ["Payee", payee ? payee.name : "—"],
      ["Status", "Payable (recorded, not paid)"], ["Evidence commitment", inst.evidenceSha256],
    ]) + "</div>";
  } else if (relation === "recipient") {
    const q = qualifyingEntries(entries, award);
    instHtml += q.length
      ? '<p class="dim">Your logbook has ' + q.length + " solo flight" + (q.length > 1 ? "s" : "") + " inside the award period. " + esc(names[award.cfiId] || "Your CFI") + " confirms which flight was your first solo.</p>"
      : '<p class="dim">Log a flight with solo time dated ' + esc(award.startsOn) + " to " + esc(award.endsOn) + '. <a href="/cockpit/logbook">Open your logbook</a>.</p>';
    const outside = entries.filter((e) => soloTenths(e) > 0 && !entryQualifies(e, award).ok).length;
    if (outside) instHtml += '<p class="dim small" id="scOutside">' + outside + " solo flight" + (outside > 1 ? "s are" : " is") + " outside the award period and do" + (outside > 1 ? "" : "es") + " not count.</p>";
  } else if (relation === "cfi") {
    const q = qualifyingEntries(entries, award);
    instHtml += "<p>Confirm the flight that was " + esc(names[award.recipientId] || "the student") + "'s first solo. You confirm as the CFI signed in on this account; the flight's id, date and solo time are recorded with your confirmation.</p>";
    instHtml += q.length
      ? '<ul class="sc-list" id="scCandidates">' + q.map((e) => "<li><span class=\"mono\">" + esc(e.date) + " · solo " + esc(hours(soloTenths(e))) + (e.from ? " · " + esc(e.from) + (e.to && e.to !== e.from ? "→" + esc(e.to) : "") : "")
        + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span>"
        + '<button class="btn sm" type="button" data-confirm-entry="' + esc(e.id) + '">Confirm first solo</button></li>').join("") + "</ul>"
      : '<p class="dim" id="scNoCandidates">No solo flight inside the award period yet.</p>';
    instHtml += '<p class="sc-msg" id="scMsg" role="status"></p>';
  }
  instHtml += "</section>";
  return head(esc, award.title, user)
    + '<div class="sc-wrap" id="scAward" data-award="' + esc(award.id) + '" data-relation="' + esc(relation) + '">'
    + '<section class="glass sc-card"><div class="eyebrow">' + esc(REL_LABEL[relation]) + " · Scholarship</div><h1>" + esc(award.title.toUpperCase()) + "</h1>"
    + terms + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div>"
    + '<div class="sc-actions"><a class="btn ghost" href="/scholarship">All awards</a></div></section>' + instHtml + "</div>" + tail();
}

export function renderNotFound(esc, user) {
  return head(esc, "Award not found", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><h1>NOT FOUND</h1><p class="dim">No award here that this account can see.</p>'
    + '<a class="btn ghost" href="/scholarship">All awards</a></section></div>' + tail();
}

export function renderForbidden(esc, user, message) {
  return head(esc, "Not allowed", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><h1>NOT ALLOWED</h1><p class="dim">' + esc(message) + '</p><a class="btn ghost" href="/scholarship">All awards</a></section></div>' + tail();
}

export { ROLE_LABEL };
