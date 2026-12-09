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
  ".sc-state.conflict{color:#ff9db3;border-color:rgba(255,107,139,.55)}.sc-state.replaced{color:var(--dim);text-decoration:line-through}",
  ".sc-amt.off{color:var(--dim);text-decoration:line-through}.sc-steps.off li{opacity:.45}",
  ".sc-steps li.warn{color:#ff9db3;border-color:rgba(255,107,139,.55);background:rgba(255,107,139,.07)}",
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
      '<li><span><b>' + esc(a.title) + '</b>' + (a.status === "replaced" ? ' <span class="sc-state replaced" data-status="replaced">Replaced: not payable</span>' : a.replaces ? ' <span class="sc-state awaiting_cfi" data-status="replacement">Replacement</span>' : "") + '<br><span class="dim mono">' + esc(formatCents(a.amountCents)) + " · " + esc(a.startsOn) + " to " + esc(a.endsOn) + "</span></span>"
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
    + '<p class="sc-msg" id="scMsg" role="status"></p></form>'
    + '<div id="scRedeemConflict" hidden><div class="sc-note" role="alert"><b>Code accepted, but your logbook needs review.</b> This award pays for your first-ever solo, and your logbook already has a solo flight dated before the award starts. Review the entry below: if it was logged in error, correct it and the award re-checks itself. If it was a real solo, this award can\'t count a later one; ask your sponsor for a replacement award. Your sponsor sees only that your current record doesn\'t meet the rule, not which flight.</div>'
    + '<ul class="sc-list" id="scRedeemConflictList"></ul><div class="sc-actions"><a class="btn" id="scRedeemOpen" href="/scholarship">Open my award</a></div></div></section></div>' + tail();
}

function stateBadge(esc, state) {
  return '<span class="sc-state ' + esc(state) + '" id="scState" data-state="' + esc(state) + '">' + esc(STATE_LABELS[state]) + "</span>";
}

/** The three-step progress list. A conflict marks step 1 as blocked; a replaced award shows all steps as off. */
function steps(esc, state) {
  const order = ["pending", "awaiting_cfi", "payable"];
  const at = state === "conflict" ? 0 : order.indexOf(state);
  const off = state === "replaced";
  return '<ol class="sc-steps' + (off ? " off" : "") + '" id="scSteps" data-state="' + esc(state) + '">' + order.map((k, i) =>
    '<li data-step="' + k + '" class="' + (off ? "" : state === "payable" || i < at ? "done" : i === at ? (state === "conflict" ? "now warn" : "now") : "") + '"'
    + (!off && i === at ? ' aria-current="step"' : "") + ">" + esc(STATE_LABELS[k]) + "</li>").join("") + "</ol>";
}

const soloLine = (date, tenths) => (date || "no date") + ", solo " + hours(tenths);
const when = (iso) => utc(iso);

function historyHtml(esc, corrections, names) {
  if (!corrections.length) return "";
  return '<section class="glass sc-card" id="scHistory"><h2>Logbook correction history</h2>'
    + '<p class="dim">Append-only: every edit or deletion of a solo-relevant logbook entry since this award was issued, with the old values, the new values, who changed it and when. Eligibility is re-derived from the current logbook after every change.</p>'
    + '<ul class="sc-list">' + corrections.map((c) => '<li data-correction="' + esc(c.entryId) + '"><span class="mono">' + esc(when(c.changedAt)) + " · " + esc(names[c.changedBy] || "student") + "<br>"
      + "<b>" + esc(c.kind === "delete" ? "Deleted" : "Edited") + "</b> " + esc(soloLine(c.oldDate, c.oldSoloTenths)) + " → "
      + esc(c.kind === "delete" ? "removed from the logbook" : soloLine(c.newDate, c.newSoloTenths)) + "</span></li>").join("") + "</ul></section>";
}

export function renderAward(esc, { user, view }) {
  const { relation, award, rule, soloRule, installment: inst, state, conflict, corrections, replacedBy, replaces, invite, payee, entries, names } = view;
  const firstEver = soloRule === "first_ever_solo";
  const replaced = state === "replaced";
  const amount = rule ? installmentCents(award.amountCents, rule.percentBp) : 0;
  const recipientName = award.recipientId ? (names[award.recipientId] || "—") : "Invite code not redeemed yet";
  const terms = kv(esc, [
    ["Sponsor", names[award.sponsorId] || "—"], ["Recipient", recipientName], ["Assigned CFI", names[award.cfiId] || "—"],
    ["Award period", award.startsOn + " to " + award.endsOn], ["Award amount", formatCents(award.amountCents)],
    ["Payee", payee ? payee.name : "—"], ["Rule", rule ? MILESTONES.first_solo.label + " earns " + formatBp(rule.percentBp) : "—"],
    ["Which solo counts", SOLO_RULES[soloRule].label],
  ]);
  const pair = (o, label) => (o && o.id ? ' <a href="/scholarship/awards/' + esc(o.id) + '" data-award-link>' + esc(label) + "</a>" : "");
  let notes = "";
  if (replaced) {
    notes += '<div class="sc-note" role="note" id="scReplaced"><b>Replaced.</b> This award was replaced on ' + esc(String(award.replacedAt || "").slice(0, 10))
      + ". The rule is fixed when an award is issued, so changing it means issuing a replacement. This original is kept for the record and can never become payable."
      + pair(replacedBy, "Open the replacement") + "</div>";
  }
  if (replaces && replaces.id) {
    notes += '<p class="dim" id="scReplaces">Replaces <a href="/scholarship/awards/' + esc(replaces.id) + '" data-award-link>' + esc(replaces.title) + "</a> (replaced, not payable)."
      + (relation === "sponsor" ? (award.recipientId ? " The recipient carried over from that award, so no new invite code was needed." : " The recipient hadn't redeemed that award's code, so a new invite code was issued and the old one stopped working.") : "") + "</p>";
  }
  let instHtml = '<section class="glass sc-card" id="scInstallment" data-rule="' + esc(rule ? rule.id : "") + '" data-solo-rule="' + esc(soloRule) + '"><h2>Progress · ' + esc(MILESTONES.first_solo.label) + "</h2>"
    + '<div class="sc-amt' + (replaced ? " off" : "") + '" id="scAmount">' + esc(formatCents(amount)) + "</div>"
    + '<p class="dim mono">' + esc(formatCents(award.amountCents)) + " × " + esc(rule ? formatBp(rule.percentBp) : "—") + " = " + esc(formatCents(amount)) + "</p>"
    + "<p>" + stateBadge(esc, state) + "</p>" + steps(esc, state) + notes;
  if (inst) {
    const rows = [["Earned by", names[inst.earnedBy] || "—"]];
    if (relation !== "sponsor") rows.push(["Evidence: entry id", inst.entryId]);
    rows.push(["Qualifying flight date", inst.entryDate], ["Solo time", hours(inst.entrySoloTenths)], ["Confirmed by (CFI)", names[inst.confirmedBy] || "—"], ["Confirmed at", utc(inst.confirmedAt)]);
    if (inst.soloRule === "first_ever_solo") rows.push(["First-ever solo attested by", (names[inst.attestedBy] || "—") + " at " + utc(inst.attestedAt)]);
    rows.push(["Payable amount", formatCents(inst.payableCents)], ["Payee", payee ? payee.name : "—"], ["Status", "Payable (recorded, not paid)"], ["Evidence commitment", inst.evidenceSha256]);
    instHtml += '<div class="sc-wrap">' + kv(esc, rows) + "</div>";
  } else if (replaced) {
    instHtml += '<p class="dim">Nothing more can happen on this award: it can\'t be confirmed, and no installment will be recorded for it.</p>';
  } else if (relation === "sponsor") {
    instHtml += '<p class="dim" id="scPrivacy">You see the progress state only. The student\'s logbook stays private; once the CFI confirms, you see the one qualifying flight\'s date and solo time.</p>';
    if (state === "conflict") {
      instHtml += '<div class="sc-note" role="note" id="scConflictSponsor">The recipient has been asked to review their record. This status updates by itself as soon as the record meets the rule. No flight details are shown here.</div>';
    }
    if (!award.recipientId) {
      instHtml += '<div class="sc-note" role="note" id="scInviteStatus">The student hasn\'t redeemed the invite code yet.'
        + (invite && invite.state === "live" ? " The code you were shown is still valid until " + esc(String(invite.expiresAt).slice(0, 10)) + "." : " The last code has expired or was replaced.") + "</div>"
        + '<div class="sc-actions"><button class="btn sm" type="button" id="scReissue">Generate a new invite code</button></div>'
        + '<div id="scInvitePanel" hidden><p class="dim">The old code no longer works. This one is shown once:</p><p class="sc-code" id="scInviteCode"></p></div><p class="sc-msg" id="scMsg" role="status"></p>';
    }
  } else if (relation === "recipient") {
    const q = qualifyingEntriesForRule(entries, award, soloRule);
    if (state === "conflict") {
      instHtml += '<div class="sc-note" role="alert" id="scConflict"><b>Your logbook needs review for this award.</b> This award pays for your first-ever solo, but your logbook already has a solo flight dated before the award starts ('
        + esc(award.startsOn) + "). Review "
        + (conflict.length > 1 ? "these entries" : "this entry") + ": if it was logged in error, correct it and this award re-checks itself. If it was a real solo, this award can't count a later one; ask your sponsor to issue a replacement award for \"a solo flight during the award period\".</div>"
        + '<ul class="sc-list" id="scConflictEntries">' + conflict.map((e) => '<li><span class="mono">' + esc(soloLine(e.date, e.soloTenths)) + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span>"
          + '<span><a class="btn sm" href="' + esc(e.reviewHref) + "?award=" + esc(award.id) + '" data-review-entry>Review entry</a> <a class="btn sm ghost" href="' + esc(e.logbookHref) + '">Open in logbook</a></span></li>').join("") + "</ul>";
    } else {
      instHtml += q.length
        ? '<p class="dim">Your logbook has a solo flight that fits this award. ' + esc(names[award.cfiId] || "Your CFI") + " confirms it" + (firstEver ? ", including that it was your first-ever solo" : "") + ".</p>"
        : '<p class="dim">Log a flight with solo time dated ' + esc(award.startsOn) + " to " + esc(award.endsOn) + '. <a href="/cockpit/logbook">Open your logbook</a>.</p>';
    }
    const outside = entries.filter((e) => soloTenths(e) > 0 && !(e.date >= award.startsOn && e.date <= award.endsOn) && !conflict.some((c) => c.id === e.id)).length;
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
      } else if (state === "conflict") {
        instHtml += '<div class="sc-note" role="note" id="scPriorSolo">' + who + '\'s logbook shows a solo flight dated before this award started, so no flight can be attested as their first-ever solo. There is no override: if it was logged in error the student corrects it (see the history below) and this page re-checks itself; if it was genuine, only a separately issued "a solo flight" award can count a later solo.</div>'
          + '<ul class="sc-list" id="scConflictEntries">' + conflict.map((e) => '<li><span class="mono">' + esc(soloLine(e.date, e.soloTenths)) + "</span></li>").join("") + "</ul>"
          + '<p class="dim" id="scNoCandidates">No flight is available to confirm.</p>';
      } else {
        instHtml += '<p class="dim" id="scNoCandidates">No solo flight inside the award period yet.</p>';
      }
      instHtml += '<p class="sc-msg" id="scMsg" role="status"></p>';
    }
  }
  instHtml += "</section>";
  let replaceHtml = "";
  if (relation === "sponsor" && !replaced && !inst) {
    const other = soloRule === "first_ever_solo" ? "any_solo" : "first_ever_solo";
    const radio = (key) => '<label><input type="radio" name="replaceRule" value="' + key + '"' + (key === other ? " checked" : "") + "><span>" + esc(SOLO_RULES[key].label) + (key === soloRule ? " (current rule)" : "") + "</span></label>";
    replaceHtml = '<section class="glass sc-card" id="scReplaceSection"><h2>Replace this award</h2>'
      + '<p class="dim">The rule is locked when an award is issued. To change it, issue a replacement: this award is kept, marked replaced and linked to the new one, and can never become payable. Only the replacement can. Other terms are copied. '
      + (award.recipientId ? "The recipient carries over, so no new code is needed." : "The recipient hasn't redeemed yet, so you get a new invite code and this award's code stops working.") + "</p>"
      + '<form class="sc-form" id="scReplaceForm" novalidate><fieldset class="sc-radio"><legend>Rule for the replacement</legend>' + radio("first_ever_solo") + radio("any_solo") + "</fieldset>"
      + '<div class="sc-actions"><button class="btn" type="submit" id="scReplace">Replace this award</button></div><p class="sc-msg" id="scReplaceMsg" role="status"></p></form>'
      + '<div id="scReplaceResult" hidden><p id="scReplaceText"></p><p class="sc-code" id="scReplaceCode" hidden></p><div class="sc-actions"><a class="btn" id="scReplaceOpen" href="/scholarship">Open the replacement</a></div></div></section>';
  }
  return head(esc, award.title, user)
    + '<div class="sc-wrap" id="scAward" data-award="' + esc(award.id) + '" data-relation="' + esc(relation) + '" data-status="' + esc(award.status) + '">'
    + '<section class="glass sc-card"><div class="eyebrow">' + esc(REL_LABEL[relation]) + " · Scholarship</div><h1>" + esc(award.title.toUpperCase()) + "</h1>"
    + terms + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div>"
    + '<div class="sc-actions"><a class="btn ghost" href="/scholarship">All awards</a></div></section>' + instHtml
    + (relation === "sponsor" ? "" : historyHtml(esc, corrections, names)) + replaceHtml + "</div>" + tail();
}

export function renderEntryReview(esc, { user, entry, awards = [], back = "/scholarship" }) {
  return head(esc, "Review a logbook entry", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Student · Logbook review</div><h1>REVIEW THIS ENTRY</h1>'
    + '<p class="dim">If this flight was logged in error, correct it here. Every change to a solo-relevant entry is saved in an append-only history (old values, new values, who, when), and your scholarship awards re-check themselves right away. If it was a real flight, leave it alone.</p>'
    + kv(esc, [["Entry", entry.id], ["Date", entry.date || "(none)"], ["Solo time", hours(entry.soloTenths)], ["Dual time", (entry.dual || 0).toFixed(1) + " h"]])
    + (awards.length ? '<p class="dim">Active awards that re-check after a change: ' + esc(awards.map((a) => a.title).join(", ")) + ".</p>" : "")
    + "</section>"
    + '<section class="glass sc-card"><form class="sc-form" id="scEntryForm" data-entry="' + esc(entry.id) + '" data-back="' + esc(back) + '" novalidate>'
    + '<div class="sc-row"><label>Flight date<input name="date" type="date" value="' + esc(entry.date) + '" required></label>'
    + '<label>Solo hours<input name="solo" type="number" step="0.1" min="0" max="24" value="' + esc(String(entry.solo)) + '"></label></div>'
    + '<label>Dual hours<input name="dual" type="number" step="0.1" min="0" max="24" value="' + esc(String(entry.dual)) + '"></label>'
    + '<div class="sc-actions"><button class="btn" type="submit" id="scEntrySave">Save correction</button><a class="btn ghost" href="' + esc(back) + '">Back</a>'
    + '<a class="btn ghost" href="/cockpit/logbook#entry-' + esc(entry.id) + '">Open in logbook</a></div>'
    + '<p class="sc-msg" id="scMsg" role="status"></p></form></section></div>' + tail();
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
