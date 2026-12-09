/**
 * pages.mjs — minimal server-rendered scholarship pages (prototype, behind PILOTLOG_ENABLE_SCHOLARSHIP).
 * Strict CSP: the cockpit shell, one registered page stylesheet (/cockpit/assets/scholarship.css) and one external
 * module (/js/scholarship/scholarship.js). No inline <script>/<style>, no style="" and no on*= handlers.
 * "Payable" is a recorded state; these pages never offer to pay anything.
 */
import { shellStart, shellEnd, registerPageCss } from "../cockpit/chrome.mjs";
import { MILESTONES, SOLO_RULES, DEFAULT_SOLO_RULE, STATE_LABELS, formatCents, formatBp, installmentCents, qualifyingEntriesForRule, soloTenths } from "../../../../public/js/scholarship/terms.js";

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
  ".sc-radio{display:grid;gap:8px;border:1px solid var(--line);border-radius:12px;padding:10px 12px}",
  ".sc-radio legend{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim);padding:0 6px}",
  ".sc-radio label{display:flex;gap:10px;align-items:flex-start;font:600 13px var(--mono);letter-spacing:0;text-transform:none;color:var(--txt)}",
  ".sc-form .sc-radio input,.sc-attest input{width:auto;padding:0;margin:3px 0 0;flex:none}",
  ".sc-radio .dim{display:block;font:400 12px var(--mono);margin-top:2px}",
  ".sc-code{font:700 22px var(--mono);letter-spacing:.08em;color:var(--gr);border:1px dashed rgba(52,245,160,.5);border-radius:12px;padding:12px 14px;overflow-wrap:anywhere;user-select:all}",
  ".sc-steps{list-style:none;display:grid;gap:8px;counter-reset:step;margin:12px 0}",
  ".sc-card>p,.sc-card>.sc-attest{margin-top:10px}",
  ".sc-steps li{counter-increment:step;border:1px solid var(--line);border-radius:12px;padding:10px 12px;color:var(--dim);font:600 13px var(--mono)}",
  ".sc-steps li::before{content:counter(step) '. ';}",
  ".sc-steps li.done{color:var(--gr);border-color:rgba(52,245,160,.35)}",
  ".sc-steps li.now{color:var(--txt);border-color:var(--cy);background:rgba(34,211,238,.07)}",
  ".sc-attest{display:flex;gap:10px;align-items:flex-start;border:1px solid rgba(251,191,36,.45);background:rgba(251,191,36,.06);border-radius:12px;padding:10px 12px;font-size:13px;margin:10px 0}",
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
    + '<p class="dim">Milestone-based scholarship awards. A sponsor issues an award and gives the student a single-use invite code. The student redeems it, the assigned CFI confirms the milestone from their own account, and the installment becomes payable to the school.</p>'
    + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div>"
    + '<div class="sc-actions">' + (roles.includes("sponsor") ? '<a class="btn" href="/scholarship/new" id="scNew">New award</a>' : "")
    + '<a class="btn ghost" href="/scholarship/redeem" id="scRedeemLink">Redeem an invite code</a></div>'
    + "</section>" + (body || '<section class="glass sc-card"><p class="dim">No awards yet.</p></section>') + "</div>" + tail();
}

export function renderNewAward(esc, { user, cfis = [], payees = [], defaults = {} }) {
  const opt = (rows) => rows.map((r) => '<option value="' + esc(r.id) + '">' + esc(r.name) + "</option>").join("");
  const field = (label, name, attrs = "") => "<label>" + esc(label) + '<input name="' + name + '" ' + attrs + "></label>";
  const chosen = defaults.soloRule && SOLO_RULES[defaults.soloRule] ? defaults.soloRule : DEFAULT_SOLO_RULE;
  const radio = (key) => '<label><input type="radio" name="soloRule" value="' + key + '"' + (key === chosen ? " checked" : "") + '><span>' + esc(SOLO_RULES[key].label)
    + (key === DEFAULT_SOLO_RULE ? " (default)" : "") + '<span class="dim">' + esc(SOLO_RULES[key].evidence) + "</span></span></label>";
  return head(esc, "New scholarship award", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Sponsor · New award</div><h1>NEW AWARD</h1>'
    + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div></section>"
    + '<section class="glass sc-card" id="scFormCard"><form class="sc-form" id="scAwardForm" novalidate>'
    + field("Award title", "title", 'value="' + esc(defaults.title || "First-solo scholarship (sample)") + '" maxlength="120" required')
    + '<label>Assigned CFI<select name="cfiAccountId" required>' + opt(cfis) + "</select></label>"
    + '<div class="sc-row">' + field("Award starts", "startsOn", 'type="date" value="' + esc(defaults.startsOn || "") + '" required')
    + field("Award ends", "endsOn", 'type="date" value="' + esc(defaults.endsOn || "") + '" required') + "</div>"
    + '<label>Payee (school)<select name="payeeId" required>' + opt(payees) + "</select></label>"
    + '<div class="sc-row">' + field("Award amount (USD)", "amount", 'inputmode="decimal" value="' + esc(defaults.amount || "5000") + '" required')
    + field("Completed first solo earns (%)", "percent", 'inputmode="decimal" value="' + esc(defaults.percent || "20") + '" required') + "</div>"
    + '<fieldset class="sc-radio" id="scRulePicker"><legend>Which solo earns the installment?</legend>' + radio("first_ever_solo") + radio("any_solo") + "</fieldset>"
    + '<input type="hidden" name="milestone" value="first_solo">'
    + '<p>Installment from these terms: <span class="sc-preview" id="scPreview">—</span></p>'
    + '<p class="dim">You don\'t pick the student by email. After you create the award you get a single-use invite code to give to the student, who redeems it while signed in.</p>'
    + '<div class="sc-actions"><button class="btn" type="submit" id="scCreate">Create award and invite code</button><a class="btn ghost" href="/scholarship">Cancel</a></div>'
    + '<p class="sc-msg" id="scMsg" role="status"></p></form>'
    + '<div id="scInvitePanel" hidden><h2>Invite code</h2><p class="dim">Give this code to the student. It is shown once, works once, and expires in 14 days. PilotLog keeps only a hash of it.</p>'
    + '<p class="sc-code" id="scInviteCode"></p><div class="sc-actions"><a class="btn" id="scOpenAward" href="/scholarship">Open the award</a></div></div>'
    + "</section></div>" + tail();
}

export function renderRedeem(esc, { user }) {
  return head(esc, "Redeem an invite code", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Student · Invite</div><h1>REDEEM AN INVITE CODE</h1>'
    + '<p class="dim">Your sponsor gave you a single-use code that looks like <span class="mono">SCH-XXXXX-XXXXX-XXXXX-XXXXX</span>. Redeeming it links this signed-in account to the award as the recipient. The sponsor never sees your logbook.</p>'
    + '<form class="sc-form" id="scRedeemForm" novalidate><label>Invite code<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required></label>'
    + '<div class="sc-actions"><button class="btn" type="submit" id="scRedeem">Redeem code</button><a class="btn ghost" href="/scholarship">Cancel</a></div>'
    + '<p class="sc-msg" id="scMsg" role="status"></p></form></section></div>' + tail();
}

function stateBadge(esc, state) {
  return '<span class="sc-state ' + esc(state) + '" id="scState" data-state="' + esc(state) + '">' + esc(STATE_LABELS[state]) + "</span>";
}

/** The three-step progress list the sponsor (and everyone else) sees. */
function steps(esc, state) {
  const order = ["pending", "awaiting_cfi", "payable"];
  const at = order.indexOf(state);
  return '<ol class="sc-steps" id="scSteps" data-state="' + esc(state) + '">' + order.map((k, i) =>
    '<li data-step="' + k + '" class="' + (state === "payable" || i < at ? "done" : i === at ? "now" : "") + '"' + (i === at ? ' aria-current="step"' : "") + ">" + esc(STATE_LABELS[k]) + "</li>").join("") + "</ol>";
}

export function renderAward(esc, { user, view }) {
  const { relation, award, rule, soloRule, installment: inst, state, priorSolo, invite, payee, entries, names } = view;
  const firstEver = soloRule === "first_ever_solo";
  const amount = rule ? installmentCents(award.amountCents, rule.percentBp) : 0;
  const recipientName = award.recipientId ? (names[award.recipientId] || "—") : "Invite code not redeemed yet";
  const terms = kv(esc, [
    ["Sponsor", names[award.sponsorId] || "—"], ["Recipient", recipientName], ["Assigned CFI", names[award.cfiId] || "—"],
    ["Award period", award.startsOn + " to " + award.endsOn], ["Award amount", formatCents(award.amountCents)],
    ["Payee", payee ? payee.name : "—"], ["Rule", rule ? MILESTONES.first_solo.label + " earns " + formatBp(rule.percentBp) : "—"],
    ["Which solo counts", SOLO_RULES[soloRule].label],
  ]);
  let instHtml = '<section class="glass sc-card" id="scInstallment" data-rule="' + esc(rule ? rule.id : "") + '" data-solo-rule="' + esc(soloRule) + '"><h2>Progress · ' + esc(MILESTONES.first_solo.label) + "</h2>"
    + '<div class="sc-amt" id="scAmount">' + esc(formatCents(amount)) + "</div>"
    + '<p class="dim mono">' + esc(formatCents(award.amountCents)) + " × " + esc(rule ? formatBp(rule.percentBp) : "—") + " = " + esc(formatCents(amount)) + "</p>"
    + "<p>" + stateBadge(esc, state) + "</p>" + steps(esc, state);
  if (inst) {
    const rows = [["Earned by", names[inst.earnedBy] || "—"]];
    if (relation !== "sponsor") rows.push(["Evidence: entry id", inst.entryId]);
    rows.push(["Qualifying flight date", inst.entryDate], ["Solo time", hours(inst.entrySoloTenths)], ["Confirmed by (CFI)", names[inst.confirmedBy] || "—"], ["Confirmed at", utc(inst.confirmedAt)]);
    if (inst.soloRule === "first_ever_solo") rows.push(["First-ever solo attested by", (names[inst.attestedBy] || "—") + " at " + utc(inst.attestedAt)]);
    rows.push(["Payable amount", formatCents(inst.payableCents)], ["Payee", payee ? payee.name : "—"], ["Status", "Payable (recorded, not paid)"], ["Evidence commitment", inst.evidenceSha256]);
    instHtml += '<div class="sc-wrap">' + kv(esc, rows) + "</div>";
  } else if (relation === "sponsor") {
    instHtml += '<p class="dim" id="scPrivacy">You see the progress state only. The student\'s logbook stays private; once the CFI confirms, you see the one qualifying flight\'s date and solo time.</p>';
    if (!award.recipientId) {
      instHtml += '<div class="sc-note" role="note" id="scInviteStatus">The student hasn\'t redeemed the invite code yet.'
        + (invite && invite.state === "live" ? " The code you were shown is still valid until " + esc(String(invite.expiresAt).slice(0, 10)) + "." : " The last code has expired or was replaced.") + "</div>"
        + '<div class="sc-actions"><button class="btn sm" type="button" id="scReissue">Generate a new invite code</button></div>'
        + '<div id="scInvitePanel" hidden><p class="dim">The old code no longer works. This one is shown once:</p><p class="sc-code" id="scInviteCode"></p></div><p class="sc-msg" id="scMsg" role="status"></p>';
    }
  } else if (relation === "recipient") {
    const q = qualifyingEntriesForRule(entries, award, soloRule);
    instHtml += q.length
      ? '<p class="dim">Your logbook has a solo flight that fits this award. ' + esc(names[award.cfiId] || "Your CFI") + " confirms it" + (firstEver ? ", including that it was your first-ever solo" : "") + ".</p>"
      : '<p class="dim">Log a flight with solo time dated ' + esc(award.startsOn) + " to " + esc(award.endsOn) + '. <a href="/cockpit/logbook">Open your logbook</a>.</p>';
    if (priorSolo) instHtml += '<div class="sc-note" role="note" id="scPriorSolo">Your logbook already has a solo flight dated before this award started, so this award\'s first-ever rule can\'t be met. It stays at "' + esc(STATE_LABELS.pending) + '". The sponsor chooses the rule when the award is issued.</div>';
    const outside = entries.filter((e) => soloTenths(e) > 0 && !(e.date >= award.startsOn && e.date <= award.endsOn)).length;
    if (outside) instHtml += '<p class="dim small" id="scOutside">' + outside + " solo flight" + (outside > 1 ? "s are" : " is") + " outside the award period and do" + (outside > 1 ? "" : "es") + " not count.</p>";
  } else if (relation === "cfi") {
    const q = qualifyingEntriesForRule(entries, award, soloRule);
    const who = esc(names[award.recipientId] || "the student");
    if (!award.recipientId) {
      instHtml += '<p class="dim" id="scNoCandidates">The student hasn\'t redeemed the invite code yet.</p>';
    } else {
      instHtml += firstEver
        ? "<p>This award pays for " + who + "'s <b>first-ever solo</b>. Confirming is a separate, explicit attestation from you as the signed-in CFI, on top of the flight itself.</p>"
        : "<p>This award pays for <b>a solo flight</b> during the award period. Confirm the flight you are signing off. No first-ever attestation is needed.</p>";
      if (q.length) {
        if (firstEver) instHtml += '<label class="sc-attest"><input type="checkbox" id="scAttest"><span>I attest that this was ' + who + "'s first-ever solo flight.</span></label>";
        instHtml += '<ul class="sc-list" id="scCandidates">' + q.map((e) => "<li><span class=\"mono\">" + esc(e.date) + " · solo " + esc(hours(soloTenths(e))) + (e.from ? " · " + esc(e.from) + (e.to && e.to !== e.from ? "→" + esc(e.to) : "") : "")
          + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span>"
          + '<button class="btn sm" type="button" data-confirm-entry="' + esc(e.id) + '"' + (firstEver ? " disabled" : "") + ">" + (firstEver ? "Attest and confirm first-ever solo" : "Confirm solo flight") + "</button></li>").join("") + "</ul>";
      } else if (priorSolo) {
        instHtml += '<div class="sc-note" role="note" id="scPriorSolo">' + who + '\'s logbook shows a solo flight dated before this award started, so no flight can be attested as their first-ever solo. Nothing can be confirmed under this rule, and the award stays at "' + esc(STATE_LABELS.pending) + '".</div>'
          + '<p class="dim" id="scNoCandidates">No flight is available to confirm.</p>';
      } else {
        instHtml += '<p class="dim" id="scNoCandidates">No solo flight inside the award period yet.</p>';
      }
      instHtml += '<p class="sc-msg" id="scMsg" role="status"></p>';
    }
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
