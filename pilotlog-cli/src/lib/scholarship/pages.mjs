/**
 * pages.mjs — minimal server-rendered scholarship pages (prototype, behind PILOTLOG_ENABLE_SCHOLARSHIP).
 * Strict CSP: the cockpit shell, one registered page stylesheet (/cockpit/assets/scholarship.css) and one external
 * module (/js/scholarship/scholarship.js). No inline <script>/<style>, no style="" and no on*= handlers.
 * "Payable" is a recorded state; these pages never offer to pay anything.
 */
import { shellStart, shellEnd, registerPageCss } from "../cockpit/chrome.mjs";
import { SOLO_RULES, DEFAULT_SOLO_RULE, STATE_LABELS, formatMoney, formatBp, ruleSentence, parsePercentToBp, installmentCents, qualifyingEntriesForRule, soloTenths,
  MILESTONE_KINDS, MILESTONE_STATE_LABELS, SAMPLE_FIVE_MILESTONE_SCHEDULE, PAYOUT_METHOD_LABELS, milestoneLabel, dualTenths,
  sponsorInstallmentDates, RECHECK_REASONS, UPDATED_AFTER_PAYOUT_LABEL, PAYOUT_TIME_ZONE, zonedDate } from "../../../../public/js/scholarship/terms.js";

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
  ".sc-amtlbl{display:block;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--dim)}",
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
  ".sc-state.conflict{color:#ff9db3;border-color:rgba(255,107,139,.7);background:rgba(255,107,139,.08)}.sc-state.clarify{color:#fdba74;border-color:rgba(251,146,60,.7);background:rgba(251,146,60,.08)}.sc-state.replaced{color:var(--dim);text-decoration:line-through}",
  ".sc-amt.off{color:var(--dim);text-decoration:line-through}.sc-steps.off li{opacity:.45}",
  ".sc-steps li.done{color:var(--gr);border-color:rgba(52,245,160,.35)}",
  ".sc-steps li.now{color:var(--txt);border-color:var(--cy);background:rgba(34,211,238,.07)}",
  ".sc-steps li.now.stop{color:#ffd1dc;border-color:#ff6b8b;background:rgba(255,107,139,.14);border-width:2px}",
  ".sc-steps li.now.clarify{color:#ffe2c2;border-color:#fb923c;background:rgba(251,146,60,.14);border-width:2px}",
  ".sc-tag{display:inline-block;margin-left:8px;padding:1px 9px;border-radius:999px;border:1px solid currentColor;font:700 11px var(--mono);letter-spacing:.04em;white-space:nowrap}",
  ".sc-steps li.now.stop .sc-tag{color:#ff9db3}.sc-steps li.now.clarify .sc-tag{color:#fdba74}",
  ".sc-wrap [hidden]{display:none!important}",
  ".sc-note.clarify{border-color:rgba(251,146,60,.6);background:rgba(251,146,60,.08);color:#fdba74}.sc-note.stop{border-color:rgba(255,107,139,.6);background:rgba(255,107,139,.08);color:#ff9db3}",
  ".sc-attest{display:flex;gap:10px;align-items:flex-start;border:1px solid rgba(251,191,36,.45);background:rgba(251,191,36,.06);border-radius:12px;padding:10px 12px;font-size:13px;margin:10px 0}",
  ".sc-preview{font:700 16px var(--mono);color:var(--gr)}",
  ".sc-msg{min-height:1.2em;font-size:12px}.sc-msg.err{color:#ff6b8b}.sc-msg.ok{color:var(--gr)}",
  ".sc-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}",
  // Phase 1: milestone schedule, running totals, payout form and receipt, schedule builder
  ".sc-totals{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}",
  ".sc-tile{border:1px solid var(--line);border-radius:12px;padding:10px 12px}.sc-tile b{display:block;font:700 22px var(--mono);margin-top:4px}",
  ".sc-tile.payable b{color:var(--am)}.sc-tile.paid b{color:var(--gr)}.sc-tile.hold b{color:#fdba74}.sc-tile.hold{border-color:rgba(251,146,60,.6)}",
  ".sc-state.needs_recheck{color:#fdba74;border-color:rgba(251,146,60,.8);background:rgba(251,146,60,.1)}.sc-state.updated{color:#c4b5fd;border-color:rgba(167,139,250,.7);background:rgba(167,139,250,.08)}",
  ".sc-ms>li.needs_recheck{border-color:rgba(251,146,60,.6);background:rgba(251,146,60,.04)}.sc-ms-head{flex-wrap:wrap}",
  ".sc-bar{width:100%;height:10px;margin-top:12px;accent-color:var(--gr)}",
  ".sc-ms{list-style:none;display:grid;gap:10px}",
  ".sc-ms>li{border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:grid;gap:8px}",
  ".sc-ms>li.payable{border-color:rgba(251,191,36,.55)}.sc-ms>li.paid{border-color:rgba(52,245,160,.45)}.sc-ms>li.ready{border-color:var(--cy);background:rgba(34,211,238,.05)}",
  ".sc-ms>li.conflict{border-color:#ff6b8b}.sc-ms>li.clarify{border-color:#fb923c}",
  ".sc-ms-head{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}",
  ".sc-ms-pos{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;border:1px solid var(--line);font:700 12px var(--mono)}",
  ".sc-ms-name{font:700 14px var(--mono)}.sc-ms-amt{font:700 14px var(--mono);margin-left:auto}",
  ".sc-state.awaiting{color:var(--dim)}.sc-state.ready{color:var(--cy);border-color:rgba(34,211,238,.6)}.sc-state.paid{color:#03060f;background:var(--gr);border-color:var(--gr)}",
  ".sc-ev{font-size:12px;font-family:var(--mono);color:var(--txt);display:grid;gap:4px}",
  ".sc-ev ul{list-style:none;display:flex;flex-wrap:wrap;gap:6px}.sc-ev li{border:1px solid var(--line);border-radius:8px;padding:2px 8px}",
  ".sc-feedback{border-left:3px solid var(--cy);padding:6px 10px;white-space:pre-wrap;font-size:13px}",
  ".sc-receipt{border:1px solid rgba(52,245,160,.45);background:rgba(52,245,160,.06);border-radius:12px;padding:8px 12px;font:12px var(--mono)}",
  ".sc-pick{list-style:none;display:grid;gap:6px}.sc-pick label{display:flex;gap:10px;align-items:center;font:600 12px var(--mono);text-transform:none;letter-spacing:0;color:var(--txt)}",
  ".sc-form .sc-pick input{width:auto;padding:0;margin:0;flex:none}",
  ".sc-form textarea{background:rgba(3,6,15,.6);color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font:13px var(--mono);min-height:90px;resize:vertical;text-transform:none;letter-spacing:0}",
  ".sc-msrows{list-style:none;display:grid;gap:8px}",
  ".sc-msrow{display:grid;grid-template-columns:28px 2fr 1.2fr 1fr auto;gap:8px;align-items:end;border:1px solid var(--line);border-radius:12px;padding:8px 10px}",
  ".sc-msdetail{display:grid;align-items:end;min-height:100%}.sc-msdetail>span{padding-bottom:12px}",
  ".sc-msrow .sc-ms-pos{margin-bottom:8px}",
  ".sc-sum{font:700 13px var(--mono)}.sc-sum.ok{color:var(--gr)}.sc-sum.err{color:#ff6b8b}",
  "@media (max-width:560px){.sc-kv{grid-template-columns:1fr}.sc-row{grid-template-columns:1fr}.sc-card h1{font-size:18px}.sc-totals{grid-template-columns:1fr 1fr}.sc-msrow{grid-template-columns:28px 1fr 1fr}.sc-msrow [data-ms-remove]{grid-column:2/-1}.sc-ms-amt{margin-left:0}}",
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
      '<li><span><b>' + esc(a.title) + '</b>' + (a.status === "replaced" ? ' <span class="sc-state replaced" data-status="replaced">Replaced: not payable</span>' : a.replaces ? ' <span class="sc-state awaiting_cfi" data-status="replacement">Replacement</span>' : "") + '<br><span class="dim mono">' + esc(formatMoney(a.amountCents)) + " · " + esc(a.startsOn) + " to " + esc(a.endsOn) + "</span></span>"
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
  const scheduleMode = defaults.mode === "schedule";
  let initialBp = 2000;
  try { initialBp = parsePercentToBp(String(defaults.percent || '20')); } catch { /* keep the default */ }
  const radio = (key) => '<label><input type="radio" name="soloRule" value="' + key + '"' + (key === chosen ? " checked" : "") + '><span>' + esc(SOLO_RULES[key].label)
    + (key === DEFAULT_SOLO_RULE ? " (default)" : "") + '<span class="dim">' + esc(SOLO_RULES[key].evidence) + "</span></span></label>";
  return head(esc, "New scholarship award", user)
    + '<div class="sc-wrap"><section class="glass sc-card"><div class="eyebrow">Sponsor · New award</div><h1>NEW AWARD</h1>'
    + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div></section>"
    + '<section class="glass sc-card" id="scFormCard"><form class="sc-form" id="scAwardForm" novalidate>'
    + field("Award title", "title", 'value="' + esc(defaults.title || (scheduleMode ? "Milestone scholarship (sample)" : "First-solo scholarship (sample)")) + '" maxlength="120" required')
    + '<label>Assigned CFI<select name="cfiAccountId" required>' + opt(cfis) + "</select></label>"
    + '<div class="sc-row">' + field("Award starts", "startsOn", 'type="date" value="' + esc(defaults.startsOn || "") + '" required')
    + field("Award ends", "endsOn", 'type="date" value="' + esc(defaults.endsOn || "") + '" required') + "</div>"
    + '<label>Payee (school)<select name="payeeId" required>' + opt(payees) + "</select></label>"
    + '<fieldset class="sc-radio" id="scAwardType"><legend>Award type</legend>'
    + '<label><input type="radio" name="awardType" value="single"' + (scheduleMode ? "" : " checked") + '><span>Single first-solo milestone (percentage of the award)<span class="dim">The PR #59 award: one solo milestone pays a percentage.</span></span></label>'
    + '<label><input type="radio" name="awardType" value="schedule"' + (scheduleMode ? " checked" : "") + '><span>Milestone schedule<span class="dim">Ordered milestones (onboarding, dual lessons, progress review, solo), each with its own amount.</span></span></label></fieldset>'
    + '<div class="sc-row">' + field("Award amount (USD)", "amount", 'inputmode="decimal" value="' + esc(defaults.amount || (scheduleMode ? "1000" : "5000")) + '" required')
    + '<span id="scPercentWrap"' + (scheduleMode ? " hidden" : "") + ">" + field("Percent of the award (%)", "percent", 'inputmode="decimal" value="' + esc(defaults.percent || "20") + '" required') + "</span></div>"
    + '<div id="scSingleFields"' + (scheduleMode ? " hidden" : "") + '>'
    + '<fieldset class="sc-radio" id="scRulePicker"><legend>Which solo earns the installment?</legend>' + radio("first_ever_solo") + radio("any_solo") + "</fieldset>"
    + '<input type="hidden" name="milestone" value="first_solo">'
    + '<p id="scRuleSentence" data-rule-sentence>' + esc(ruleSentence(chosen, initialBp)) + '</p>'
    + '<p>Installment from these terms: <span class="sc-preview" id="scPreview">—</span></p></div>'
    + scheduleBuilderHtml(esc, { open: scheduleMode })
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
    + '<div id="scRedeemConflict" hidden><div id="scRedeemConflictBlock" hidden><div class="sc-note stop" role="alert"><b>Code accepted, but your logbook needs review.</b> This award pays for your first-ever solo, and your logbook already has a solo flight dated before the award starts. Review the entry below: if it was logged in error, correct it and the award re-checks itself. If it was a real solo, this award can\'t count a later one; ask your sponsor for a replacement award. Your sponsor sees only that your current record doesn\'t meet the rule, not which flight.</div>'
    + '<ul class="sc-list" id="scRedeemConflictList"></ul></div>'
    + '<div id="scRedeemClarifyBlock" hidden><div class="sc-note clarify" role="alert"><b>Code accepted, but one of your solo entries needs a date.</b> This award pays for your first-ever solo, and the entry below has no date, so it can\'t be told whether it came before the award starts. Confirmation is paused until you add the date, and the award then re-checks itself. Your sponsor sees only that eligibility is pending clarification, not which flight.</div>'
    + '<ul class="sc-list" id="scRedeemClarifyList"></ul></div><div class="sc-actions"><a class="btn" id="scRedeemOpen" href="/scholarship">Open my award</a></div></div></section></div>' + tail();
}

function stateBadge(esc, state) {
  return '<span class="sc-state ' + esc(state) + '" id="scState" data-state="' + esc(state) + '">' + esc(STATE_LABELS[state]) + "</span>";
}

/**
 * The three-step progress list. Two warning states are visually and textually distinct (no inline styles; classes only):
 *   conflict  -> red (.stop) with the tag "Doesn't meet the rule"  (a confirmed conflict)
 *   clarify   -> orange (.clarify) with the tag "Needs clarification" (an undated solo; confirmation is paused)
 * A replaced award shows all steps as off.
 */
function steps(esc, state) {
  const order = ["pending", "awaiting_cfi", "payable"];
  const flag = state === "conflict" ? { cls: "stop", tag: "Doesn't meet the rule" } : state === "clarify" ? { cls: "clarify", tag: "Needs clarification" } : null;
  const at = flag ? 0 : order.indexOf(state);
  const off = state === "replaced";
  return '<ol class="sc-steps' + (off ? " off" : "") + '" id="scSteps" data-state="' + esc(state) + '">' + order.map((k, i) => {
    const cls = off ? "" : state === "payable" || state === "paid" || i < at ? "done" : i === at ? "now" + (flag ? " " + flag.cls : "") : "";
    return '<li data-step="' + k + '" class="' + cls + '"' + (flag && i === 0 ? ' data-flag="' + flag.cls + '"' : "") + (!off && i === at ? ' aria-current="step"' : "") + ">"
      + esc(STATE_LABELS[k]) + (flag && i === 0 ? ' <span class="sc-tag" data-flag="' + flag.cls + '">' + esc(flag.tag) + "</span>" : "") + "</li>";
  }).join("") + "</ol>";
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

/** Student-facing panel for solo entries that have no date (first-ever rule): which entry, and a link to add the date. */
function undatedPanel(esc, award, undated) {
  return '<div class="sc-note clarify" role="alert" id="scClarify"><b>One of your solo entries needs a date.</b> This award pays for your first-ever solo, and '
    + (undated.length > 1 ? "these solo entries have" : "this solo entry has") + " no date, so it can't be told whether " + (undated.length > 1 ? "they" : "it") + " came before this award starts (" + esc(award.startsOn)
    + "). Confirmation is paused until you add the date. Add it and this award re-checks itself: a date before the award means the award can't count your first-ever solo; a date inside the award period means it can be confirmed.</div>"
    + '<ul class="sc-list" id="scClarifyEntries">' + undated.map((e) => '<li><span class="mono">' + esc(soloLine(e.date, e.soloTenths)) + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span>"
      + '<span><a class="btn sm" href="' + esc(e.reviewHref) + "?award=" + esc(award.id) + '" data-review-entry>Add the date</a> <a class="btn sm ghost" href="' + esc(e.logbookHref) + '">Open in logbook</a></span></li>').join("") + "</ul>";
}

export function renderAward(esc, { user, view }) {
  if (view.schedule) return renderScheduleAward(esc, { user, view });
  const { relation, award, rule, soloRule, installment: inst, state, conflict, undated, corrections, replacedBy, replaces, invite, payee, entries, names } = view;
  const firstEver = soloRule === "first_ever_solo";
  const replaced = state === "replaced";
  const amount = rule ? installmentCents(award.amountCents, rule.percentBp) : 0;
  const recipientName = award.recipientId ? (names[award.recipientId] || "—") : "Invite code not redeemed yet";
  const terms = kv(esc, [
    ["Sponsor", names[award.sponsorId] || "—"], ["Recipient", recipientName], ["Assigned CFI", names[award.cfiId] || "—"],
    ["Award period", award.startsOn + " to " + award.endsOn], ["Award amount", formatMoney(award.amountCents)],
    ["Payee", payee ? payee.name : "—"], ["Rule", rule ? ruleSentence(soloRule, rule.percentBp) : "—"],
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
  let instHtml = '<section class="glass sc-card" id="scInstallment" data-rule="' + esc(rule ? rule.id : "") + '" data-solo-rule="' + esc(soloRule) + '"><h2>First-solo milestone</h2>'
    + (replaced
      ? '<div class="sc-amt off" id="scAmount">' + esc(formatMoney(amount)) + "</div>"
      : inst && view.disbursement
        ? '<div class="sc-amt" id="scAmount" data-amount-kind="paid">' + esc(formatMoney(inst.payableCents) + " paid") + "</div>"
      : inst
        ? '<div class="sc-amt" id="scAmount" data-amount-kind="payable">' + esc(formatMoney(inst.payableCents) + " payable") + "</div>"
        : '<div class="sc-amt" id="scAmount" data-amount-kind="potential"><span class="sc-amtlbl">Potential installment</span>' + esc(formatMoney(amount)) + "</div>")
    + '<p class="dim mono">' + esc(formatMoney(award.amountCents)) + " × " + esc(rule ? formatBp(rule.percentBp) : "—") + " = " + esc(formatMoney(amount)) + "</p>"
    + "<p>" + stateBadge(esc, state) + "</p>" + steps(esc, state) + notes;
  if (inst && relation === "sponsor") {
    // PRIVACY: three dates only (America/Denver); no solo time, entry id, evidence commitment or confirmation timestamps.
    const dates = sponsorInstallmentDates(inst, view.disbursement);
    const dd = (x) => (x ? esc(x) : "—");
    instHtml += '<p class="dim" id="scPrivacy">You see the status and, once the CFI confirms, three dates: when the solo was achieved, when the CFI verified it, and when it was paid. The student\'s logbook stays private.</p>'
      + '<dl class="sc-kv sc-dates" data-sponsor-dates><dt>Achievement date</dt><dd data-date="achievement">' + dd(dates.achievementDate)
      + '</dd><dt>CFI verification date</dt><dd data-date="verification">' + dd(dates.verificationDate)
      + '</dd><dt>Payment date</dt><dd data-date="payment">' + dd(dates.paymentDate) + "</dd></dl>"
      + kv(esc, [["Payable amount", formatMoney(inst.payableCents)], ["Payee", payee ? payee.name : "—"],
        ["Status", view.disbursement ? "Paid (recorded by the sponsor; paid outside PilotLog)" : "Payable (recorded, not paid)"]]);
    if (view.disbursement) instHtml += receiptHtml(esc, relation, view.disbursement, names);
    else if (!replaced) instHtml += payoutForm(esc, { installmentId: inst.id, amountCents: inst.payableCents, startsOn: award.startsOn, confirmedOn: zonedDate(inst.confirmedAt) });
  } else if (inst) {
    const rows = [["Earned by", names[inst.earnedBy] || "—"], ["Evidence: entry id", inst.entryId]];
    rows.push(["Qualifying flight date", inst.entryDate], ["Solo time", hours(inst.entrySoloTenths)], ["Confirmed by (CFI)", names[inst.confirmedBy] || "—"], ["Confirmed at", utc(inst.confirmedAt)]);
    if (inst.soloRule === "first_ever_solo") rows.push(["First-ever solo attested by", (names[inst.attestedBy] || "—") + " at " + utc(inst.attestedAt)]);
    rows.push(["Payable amount", formatMoney(inst.payableCents)], ["Payee", payee ? payee.name : "—"],
      ["Status", view.disbursement ? "Paid (recorded by the sponsor; paid outside PilotLog)" : "Payable (recorded, not paid)"], ["Evidence commitment", inst.evidenceSha256]);
    instHtml += '<div class="sc-wrap">' + kv(esc, rows) + "</div>";
    if (view.disbursement) instHtml += receiptHtml(esc, relation, view.disbursement, names);
  } else if (replaced) {
    instHtml += '<p class="dim">Nothing more can happen on this award: it can\'t be confirmed, and no installment will be recorded for it.</p>';
  } else if (relation === "sponsor") {
    instHtml += '<p class="dim" id="scPrivacy">You see the progress state only. The student\'s logbook stays private; once the CFI confirms, you see three dates: when the solo was achieved, when the CFI verified it, and when it was paid.</p>';
    if (state === "conflict") {
      instHtml += '<div class="sc-note stop" role="note" id="scConflictSponsor"><b>Doesn\'t meet this award\'s rule.</b> The recipient has been asked to review their record. This status updates by itself as soon as the record meets the rule. No flight details are shown here.</div>';
    }
    if (state === "clarify") {
      instHtml += '<div class="sc-note clarify" role="note" id="scClarifySponsor"><b>Eligibility pending clarification.</b> The recipient has been asked to clarify part of their record. Nothing can be confirmed until they do, and this status updates by itself afterwards. No flight details are shown here.</div>';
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
      instHtml += '<div class="sc-note stop" role="alert" id="scConflict"><b>Your logbook needs review for this award.</b> This award pays for your first-ever solo, but your logbook already has a solo flight dated before the award starts ('
        + esc(award.startsOn) + "). Review "
        + (conflict.length > 1 ? "these entries" : "this entry") + ": if it was logged in error, correct it and this award re-checks itself. If it was a real solo, this award can't count a later one; ask your sponsor to issue a replacement award for \"a solo flight during the award period\".</div>"
        + '<ul class="sc-list" id="scConflictEntries">' + conflict.map((e) => '<li><span class="mono">' + esc(soloLine(e.date, e.soloTenths)) + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span>"
          + '<span><a class="btn sm" href="' + esc(e.reviewHref) + "?award=" + esc(award.id) + '" data-review-entry>Review entry</a> <a class="btn sm ghost" href="' + esc(e.logbookHref) + '">Open in logbook</a></span></li>').join("") + "</ul>";
      if (undated.length) instHtml += undatedPanel(esc, award, undated);
    } else if (state === "clarify") {
      instHtml += undatedPanel(esc, award, undated);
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
      } else if (state === "clarify") {
        instHtml += '<div class="sc-note clarify" role="note" id="scClarifyCfi"><b>Eligibility pending clarification.</b> ' + who + '\'s logbook has a solo entry with no date, so it can\'t yet be told whether this is their first-ever solo. Confirmation is paused: there is no confirm button, and the server refuses a confirm with <span class="mono">solo_date_missing</span>. The student has been asked to add the date, and this page re-checks itself afterwards.</div>'
          + '<ul class="sc-list" id="scClarifyEntries">' + undated.map((e) => '<li><span class="mono">' + esc(soloLine(e.date, e.soloTenths)) + '<br><span class="dim small">entry ' + esc(e.id) + "</span></span></li>").join("") + "</ul>"
          + '<p class="dim" id="scNoCandidates">No flight is available to confirm.</p>';
      } else if (state === "conflict") {
        instHtml += '<div class="sc-note stop" role="note" id="scPriorSolo">' + who + '\'s logbook shows a solo flight dated before this award started, so no flight can be attested as their first-ever solo. There is no override: if it was logged in error the student corrects it (see the history below) and this page re-checks itself; if it was genuine, only a separately issued "a solo flight" award can count a later solo.</div>'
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

// ───────────────────────── Phase 1: milestone schedules ─────────────────────────

const todayIso = () => zonedDate(new Date()); // calendar date in PAYOUT_TIME_ZONE (America/Denver)
const day = (iso) => String(iso || "").slice(0, 10);

/** Sponsor-only form: record a payment made OUTSIDE PilotLog (nothing is sent from here). */
function payoutForm(esc, { milestoneId = null, installmentId = null, amountCents, startsOn, confirmedOn = "" }) {
  const min = confirmedOn && confirmedOn > startsOn ? confirmedOn : startsOn;
  const target = milestoneId ? 'data-payout-milestone="' + esc(milestoneId) + '"' : 'data-payout-installment="' + esc(installmentId) + '"';
  const opts = Object.entries(PAYOUT_METHOD_LABELS).map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + "</option>").join("");
  return '<form class="sc-form sc-payout" ' + target + ' novalidate><div class="sc-row"><label>Payment method<select name="method">' + opts + "</select></label>"
    + '<label>Payment date<input type="date" name="paymentDate" value="' + esc(todayIso()) + '" min="' + esc(min) + '" max="' + esc(todayIso()) + '" required></label></div>'
    + '<label>Reference note<input name="reference" maxlength="200" placeholder="e.g. check no. 1042 or ACH trace reference" required></label>'
    + '<p class="dim small">Record a ' + esc(formatMoney(amountCents)) + " payment you made to the school outside PilotLog. PilotLog doesn't move money."
    + (confirmedOn ? " The payment date can't be before the CFI's confirmation on " + esc(confirmedOn) + " (dates in " + esc(PAYOUT_TIME_ZONE) + ")." : "") + "</p>"
    + '<div class="sc-actions"><button class="btn sm" type="submit">Record manual payout</button></div><p class="sc-msg" role="status"></p></form>';
}

/**
 * Sponsor milestone body: at most three calendar dates (America/Denver) plus the sponsor's own payment record
 * (method and reference). No lesson lists, lesson dates, counts, dual/solo times, notes or evidence details.
 */
function sponsorDatesHtml(esc, dates, d) {
  const dd = (x) => (x ? esc(x) : "—");
  let h = '<dl class="sc-kv sc-dates" data-sponsor-dates><dt>Achievement date</dt><dd data-date="achievement">' + dd(dates.achievementDate)
    + "</dd><dt>CFI verification date</dt><dd data-date=\"verification\">" + dd(dates.verificationDate)
    + "</dd><dt>Payment date</dt><dd data-date=\"payment\">" + dd(dates.paymentDate) + "</dd></dl>";
  if (d) h += '<div class="sc-receipt" data-receipt="' + esc(d.id) + '"><b>Paid ' + esc(formatMoney(d.amountCents)) + "</b> by " + esc(PAYOUT_METHOD_LABELS[d.method] || d.method)
    + " · reference: " + esc(d.referenceNote) + ". Recorded by the sponsor; paid to the school outside PilotLog.</div>";
  return h;
}

function receiptHtml(esc, relation, d, names) {
  if (relation === "sponsor") {
    // single-rule awards: the payment date is one of the three dates above; method + reference are the sponsor's own record
    return '<div class="sc-receipt" data-receipt="' + esc(d.id) + '"><b>Paid ' + esc(formatMoney(d.amountCents)) + "</b> by " + esc(PAYOUT_METHOD_LABELS[d.method] || d.method)
      + " · reference: " + esc(d.referenceNote) + ". Recorded by the sponsor; paid to the school outside PilotLog.</div>";
  }
  return '<div class="sc-receipt" data-receipt><b>Paid ' + esc(formatMoney(d.amountCents)) + "</b> on " + esc(d.paymentDate) + " (recorded by the sponsor; paid to the school outside PilotLog).</div>";
}

function evidenceHtml(esc, relation, m, v, names, changedAfter) {
  const cfi = esc(names[v.confirmedBy] || "the assigned CFI");
  const when = esc(zonedDate(v.confirmedAt));
  let h = '<div class="sc-ev" data-evidence="' + esc(m.kind) + '">';
  if (relation !== "sponsor" && v.supersedesId) h += '<span data-rechecked>Re-checked by ' + cfi + " on " + when + " after a logbook correction (the earlier confirmation is kept in the record).</span>";
  if (m.kind === "onboarding") h += "<span>Onboarding confirmed by " + cfi + " on " + when + ".</span>";
  if (m.kind === "cumulative_lessons") {
    const flights = (v.evidence && v.evidence.lessons ? v.evidence.lessons.entries : []);
    h += "<span>" + flights.length + " dual lessons confirmed by " + cfi + " on " + when + ":</span><ul>"
      + flights.map((f) => "<li>" + esc(f.date) + " · dual " + esc(hours(f.dualTenths)) + "</li>").join("") + "</ul>";
  }
  if (m.kind === "progress_review") {
    h += "<span>Progress review submitted by " + cfi + " on " + when + ".</span>";
    h += relation === "sponsor" ? '<span class="dim">The written feedback is shared with the student only.</span>'
      : '<span>CFI feedback:</span><div class="sc-feedback" data-feedback>' + esc(v.reviewNotes || "") + "</div>";
  }
  if (m.kind === "first_solo" && v.evidence && v.evidence.solo) {
    h += "<span>Solo flight " + esc(v.evidence.solo.date) + ", solo " + esc(hours(v.evidence.solo.soloTenths)) + ", confirmed by " + cfi + " on " + when
      + (v.attestedBy ? " (first-ever solo attested)" : "") + ".</span>";
  }
  h += '<span class="dim">Evidence commitment ' + esc(String(v.evidenceSha256).slice(0, 16)) + "…</span>";
  if (relation !== "sponsor" && changedAfter[v.id]) h += '<span class="sc-note clarify" data-changed-after>An entry in this evidence was corrected after the CFI confirmed it. See the correction history below.</span>';
  return h + "</div>";
}

function milestoneHint(esc, relation, m, st, award, names) {
  if (st.state === "replaced") return "This award was replaced; nothing more can happen here.";
  if (st.state === "conflict") return relation === "sponsor" ? "The recipient's current record doesn't meet this milestone's first-solo rule. No flight details are shown here." : "A solo flight dated before the award starts is on record (see below).";
  if (st.state === "clarify") return relation === "sponsor" ? "Eligibility pending clarification. The recipient has been asked to clarify part of their record." : "A solo entry has no date; add it and this re-checks itself.";
  const cfiName = names[award.cfiId] || "the assigned CFI";
  const blocked = st.blockedBy ? " It can be re-checked after milestone " + st.blockedBy + (st.blockedReason === "recheck" ? " is re-checked." : " is confirmed.") : "";
  if (st.state === "needs_recheck") {
    // PRIVACY: the sponsor gets the state only; never the reason or the correction behind it.
    if (relation === "sponsor") return "The assigned CFI needs to re-check this milestone before it can be paid. No details are shown here.";
    return "Needs CFI re-check: " + (RECHECK_REASONS[st.recheckReason] || "the confirmed evidence no longer qualifies.") + " Payout is blocked until "
      + (relation === "cfi" ? "you re-check it" : cfiName + " re-checks it") + "." + blocked;
  }
  if (st.state === "paid") {
    if (relation === "sponsor") return st.updatedAfterPayout ? "Updated after payout. Your payment record is unchanged. No details are shown here." : "";
    if (st.needsRecheck) return "Needs CFI re-check: " + (RECHECK_REASONS[st.recheckReason] || "the confirmed evidence no longer qualifies.") + " The payout already recorded stays as it is." + blocked;
    return st.updatedAfterPayout ? "Re-checked by the CFI after the payout was recorded. The payout stays as it is." : "";
  }
  if (st.state !== "awaiting" && st.state !== "ready") return "";
  if (!award.recipientId) return "Waiting for the student to redeem the invite code.";
  const parts = [];
  if (m.kind === "cumulative_lessons") {
    const logged = st.progress ? st.progress.logged : 0;
    parts.push(relation === "sponsor" ? "Needs " + m.targetCount + " dual lessons inside the award period."
      : logged >= m.targetCount ? logged + " qualifying dual lessons logged in the award period (needs " + m.targetCount + ")."
      : logged + " of " + m.targetCount + " qualifying dual lessons logged in the award period.");
  }
  if (m.kind === "first_solo" && st.state === "awaiting") parts.push("Waiting for a solo flight inside the award period.");
  if (st.blockedBy) parts.push("Unlocks after milestone " + st.blockedBy + (st.blockedReason !== "recheck" ? " is confirmed." : relation === "sponsor" ? " is cleared by the assigned CFI." : " is re-checked by the CFI."));
  if (st.state === "ready") parts.push(relation === "cfi" ? "Ready for you to confirm." : "Ready for " + (names[award.cfiId] || "the assigned CFI") + " to confirm.");
  return parts.join(" ");
}

function cfiActions(esc, m, st, view) {
  const recheck = !!st.needsRecheck && !st.blockedBy && (m.kind === "cumulative_lessons" || m.kind === "first_solo");
  if (st.state !== "ready" && !recheck) return "";
  const who = esc(view.names[view.award.recipientId] || "the student");
  const open = (kind, extra = "") => '<form class="sc-form' + (recheck ? " sc-recheck" : "") + '" data-ms-confirm="' + esc(m.id) + '" data-ms-action="' + (recheck ? "recheck" : "confirm")
    + '" data-ms-kind="' + kind + '"' + extra + " novalidate>"
    + (recheck ? '<p class="sc-note clarify" data-recheck-note><b>Re-check.</b> ' + esc(RECHECK_REASONS[st.recheckReason] || "The confirmed evidence no longer qualifies.")
      + " Name evidence that qualifies now; the earlier confirmation stays in the record.</p>" : "");
  const btn = (label) => '<div class="sc-actions"><button class="btn sm" type="submit">' + esc(label) + '</button></div><p class="sc-msg" role="status"></p>';
  if (m.kind === "onboarding") {
    return open("onboarding") + '<p class="dim small">Confirm that ' + who + " has started training with you under this award.</p>" + btn("Confirm onboarding") + "</form>";
  }
  if (m.kind === "cumulative_lessons") {
    const lessons = view.lessons;
    const prev = new Set(recheck && view.latest && view.latest[m.id] ? view.latest[m.id].entryIds : []);
    // re-check: preselect the previously confirmed entries that still qualify, then fill up to the target
    const order = recheck ? [...lessons.filter((e) => prev.has(e.id)), ...lessons.filter((e) => !prev.has(e.id))] : lessons;
    const pre = new Set(order.slice(0, m.targetCount).map((e) => e.id));
    const short = lessons.length < m.targetCount ? '<p class="sc-note" data-short>Only ' + lessons.length + " qualifying dual lessons are on record now; " + m.targetCount + " are needed. The milestone stays blocked until enough are logged.</p>" : "";
    return open("cumulative_lessons", ' data-target="' + m.targetCount + '"')
      + '<p class="dim small">Select at least ' + m.targetCount + " dual lessons you gave " + who + " inside the award period. Only these flights' dates and dual time are shared with the sponsor.</p>" + short
      + '<ul class="sc-pick">' + lessons.map((e) => '<li><label><input type="checkbox" name="entryIds" value="' + esc(e.id) + '"' + (pre.has(e.id) ? " checked" : "") + "><span>"
        + esc(e.date) + " · dual " + esc(hours(dualTenths(e))) + (e.from ? " · " + esc(e.from) + (e.to && e.to !== e.from ? "→" + esc(e.to) : "") : "")
        + (recheck && prev.has(e.id) ? " · previously confirmed" : "") + "</span></label></li>").join("") + "</ul>"
      + '<p class="dim small" data-pick-count></p>' + btn((recheck ? "Re-check and confirm " : "Confirm ") + m.targetCount + " dual lessons") + "</form>";
  }
  if (m.kind === "progress_review") {
    return open("progress_review") + '<label>Progress review feedback for ' + who
      + '<textarea name="notes" maxlength="4000" required placeholder="What went well, what to work on next, and readiness for the next stage."></textarea></label>'
      + '<p class="dim small">Your feedback is shown to the student. The sponsor sees only that the review was submitted, by whom and when.</p>' + btn("Submit progress review") + "</form>";
  }
  if (m.kind === "first_solo") {
    const firstEver = m.soloRule === "first_ever_solo";
    if (!view.soloCandidates.length) {
      return open("first_solo") + '<p class="sc-note" data-short>No solo flight on record qualifies under this milestone\'s rule right now. It stays blocked until one does.</p></form>';
    }
    return open("first_solo")
      + (firstEver ? '<label class="sc-attest"><input type="checkbox" name="attestFirstEver"><span>I attest that this was ' + who + "'s first-ever solo flight.</span></label>" : "")
      + '<ul class="sc-pick">' + view.soloCandidates.map((e, i) => '<li><label><input type="radio" name="entryId" value="' + esc(e.id) + '"' + (i === 0 ? " checked" : "") + "><span>" + esc(e.date) + " · solo " + esc(hours(soloTenths(e))) + "</span></label></li>").join("") + "</ul>"
      + btn(recheck ? (firstEver ? "Re-attest and confirm first-ever solo" : "Re-check and confirm solo flight") : firstEver ? "Attest and confirm first-ever solo" : "Confirm solo flight") + "</form>";
  }
  return "";
}

function scheduleHistoryHtml(esc, view) {
  const { lessonCorrections = [], corrections = [], names } = view;
  if (!lessonCorrections.length && !corrections.length) return "";
  const line = (date, tenths, what) => (date || "no date") + ", " + what + " " + hours(tenths);
  return '<section class="glass sc-card" id="scHistory"><h2>Logbook correction history</h2>'
    + '<p class="dim">Append-only: every edit or deletion of a lesson (dual) or solo entry since this award was issued, with old and new values, who and when. Progress is re-derived from the current logbook after every change. Confirmed milestones keep the evidence captured when the CFI confirmed them; if a correction means that evidence no longer qualifies, the milestone needs a CFI re-check before it can be paid (a payout already recorded stays as it is).</p>'
    + '<ul class="sc-list">'
    + lessonCorrections.map((c) => '<li data-lesson-correction="' + esc(c.entryId) + '"><span class="mono">' + esc(utc(c.changedAt)) + " · " + esc(names[c.changedBy] || "student") + "<br><b>"
      + esc(c.kind === "delete" ? "Deleted" : "Edited") + "</b> " + esc(line(c.oldDate, c.oldDualTenths, "dual")) + " → " + esc(c.kind === "delete" ? "removed from the logbook" : line(c.newDate, c.newDualTenths, "dual")) + "</span></li>").join("")
    + corrections.map((c) => '<li data-correction="' + esc(c.entryId) + '"><span class="mono">' + esc(utc(c.changedAt)) + " · " + esc(names[c.changedBy] || "student") + "<br><b>"
      + esc(c.kind === "delete" ? "Deleted" : "Edited") + "</b> " + esc(line(c.oldDate, c.oldSoloTenths, "solo")) + " → " + esc(c.kind === "delete" ? "removed from the logbook" : line(c.newDate, c.newSoloTenths, "solo")) + "</span></li>").join("")
    + "</ul></section>";
}

export function renderScheduleAward(esc, { user, view }) {
  const { relation, award, milestones, verifications, disbursements, states, totals, payee, names, invite, replacedBy, replaces } = view;
  const replaced = award.status === "replaced";
  const recipientName = award.recipientId ? (names[award.recipientId] || "—") : "Invite code not redeemed yet";
  const terms = kv(esc, [
    ["Sponsor", names[award.sponsorId] || "—"], ["Recipient", recipientName], ["Assigned CFI", names[award.cfiId] || "—"],
    ["Award period", award.startsOn + " to " + award.endsOn], ["Award amount", formatMoney(award.amountCents)],
    ["Payee", payee ? payee.name : "—"], ["Schedule", milestones.length + " milestones, confirmed in order by the assigned CFI"],
  ]);
  let notes = "";
  if (replaced) notes += '<div class="sc-note" role="note" id="scReplaced"><b>Replaced.</b> This award was replaced on ' + esc(day(award.replacedAt)) + ". It is kept for the record; none of its milestones can be confirmed or paid."
    + (replacedBy && replacedBy.id ? ' <a href="/scholarship/awards/' + esc(replacedBy.id) + '" data-award-link>Open the replacement</a>' : "") + "</div>";
  if (replaces && replaces.id) notes += '<p class="dim" id="scReplaces">Replaces <a href="/scholarship/awards/' + esc(replaces.id) + '" data-award-link>' + esc(replaces.title) + "</a> (replaced, not payable).</p>";
  if (relation === "sponsor" && !award.recipientId && !replaced) {
    notes += '<div class="sc-note" role="note" id="scInviteStatus">The student hasn\'t redeemed the invite code yet.'
      + (invite && invite.state === "live" ? " The code you were shown is still valid until " + esc(day(invite.expiresAt)) + "." : " The last code has expired or was replaced.") + "</div>"
      + '<div class="sc-actions"><button class="btn sm" type="button" id="scReissue">Generate a new invite code</button></div>'
      + '<div id="scInvitePanel" hidden><p class="dim">The old code no longer works. This one is shown once:</p><p class="sc-code" id="scInviteCode"></p></div><p class="sc-msg" id="scMsg" role="status"></p>';
  }
  const tile = (cls, label, cents, id) => '<div class="sc-tile ' + cls + '" id="' + id + '"><span class="sc-amtlbl">' + esc(label) + "</span><b>" + esc(formatMoney(cents)) + "</b></div>";
  const totalsHtml = '<section class="glass sc-card" id="scTotals"><h2>Running totals</h2><div class="sc-totals">'
    + tile("", "Total awarded", totals.awardedCents, "scTotAwarded") + tile("payable", "Ready to pay", totals.readyToPayCents, "scTotReady")
    + tile("paid", "Paid", totals.paidCents, "scTotPaid") + tile("", "Not yet earned", totals.notYetEarnedCents, "scTotNotEarned")
    + (totals.onHoldCents > 0 ? tile("hold", "On hold: needs CFI re-check", totals.onHoldCents, "scTotOnHold") : "") + "</div>"
    + '<progress class="sc-bar" max="' + totals.awardedCents + '" value="' + (totals.paidCents + totals.readyToPayCents) + '" aria-label="Paid or ready to pay">' + esc(formatMoney(totals.paidCents + totals.readyToPayCents)) + "</progress>"
    + '<p class="dim small">Ready to pay: the assigned CFI confirmed the milestone and its evidence still qualifies. Paid: the sponsor recorded a payment made to the school outside PilotLog.'
    + (totals.onHoldCents > 0 ? " On hold: confirmed, but the CFI has to re-check it before it can be paid." : "") + " No money moves inside PilotLog.</p></section>";
  const latest = view.latest || {}, dByM = view.disbursementsByMilestone || {};
  const items = milestones.map((m) => {
    const st = states.find((s) => s.milestoneId === m.id);
    const d = dByM[m.id] || null;
    const v = latest[m.id] || null;
    const hint = milestoneHint(esc, relation, m, st, award, names);
    let body = hint ? '<p class="dim small" data-hint>' + esc(hint) + "</p>" : "";
    if (relation === "sponsor") {
      if (v) body += sponsorDatesHtml(esc, (view.sponsorDates || {})[m.id] || {}, d);
    } else {
      if (v) body += evidenceHtml(esc, relation, m, v, names, view.changedAfter || {});
      if (d) body += receiptHtml(esc, relation, d, names);
    }
    if (!d && v && st.state === "payable" && relation === "sponsor" && !replaced) body += payoutForm(esc, { milestoneId: m.id, amountCents: m.amountCents, startsOn: award.startsOn, confirmedOn: zonedDate(v.confirmedAt) });
    else if (!d && v && st.state === "payable" && relation !== "sponsor") body += '<p class="dim small">Payable to ' + esc(payee ? payee.name : "the school") + ". The sponsor records the payout once it has been paid outside PilotLog.</p>";
    if (relation === "cfi" && !replaced) body += cfiActions(esc, m, st, view);
    if (relation === "recipient" && m.kind === "first_solo" && (st.state === "conflict" || st.state === "clarify")) {
      const rows = st.state === "conflict" ? view.soloConflict : view.soloUndated;
      body += '<ul class="sc-list">' + rows.map((e) => '<li><span class="mono">' + esc((e.date || "no date") + ", solo " + hours(soloTenths(e))) + '</span><a class="btn sm" href="/scholarship/entries/' + esc(e.id) + "?award=" + esc(award.id) + '" data-review-entry>' + (st.state === "conflict" ? "Review entry" : "Add the date") + "</a></li>").join("") + "</ul>";
    }
    return '<li class="' + esc(st.state) + '" data-milestone="' + esc(m.id) + '" data-kind="' + esc(m.kind) + '" data-state="' + esc(st.state) + '">'
      + '<div class="sc-ms-head"><span class="sc-ms-pos">' + m.position + '</span><span class="sc-ms-name">' + esc(milestoneLabel(m)) + "</span>"
      + '<span class="sc-state ' + esc(st.state) + '">' + esc(MILESTONE_STATE_LABELS[st.state]) + "</span>"
      + (st.state === "paid" && st.updatedAfterPayout ? '<span class="sc-state updated" data-updated-after-payout>' + esc(UPDATED_AFTER_PAYOUT_LABEL) + "</span>" : "")
      + (relation !== "sponsor" && st.state === "paid" && st.needsRecheck ? '<span class="sc-state needs_recheck" data-paid-needs-recheck>' + esc(MILESTONE_STATE_LABELS.needs_recheck) + "</span>" : "")
      + '<span class="sc-ms-amt">' + esc(formatMoney(m.amountCents)) + "</span></div>" + body + "</li>";
  }).join("");
  const privacy = relation === "sponsor"
    ? '<p class="dim" id="scPrivacy">You see each milestone\'s status and, once the CFI confirms it, three dates: when it was achieved, when the CFI verified it, and when it was paid. The student\'s logbook, lesson dates, unconfirmed flights and the CFI\'s written feedback stay private.</p>' : "";
  const scheduleHtml = '<section class="glass sc-card" id="scSchedule"><h2>Milestone schedule</h2>' + privacy + '<ol class="sc-ms" id="scMilestones">' + items + "</ol></section>";
  return head(esc, award.title, user)
    + '<div class="sc-wrap" id="scAward" data-award="' + esc(award.id) + '" data-relation="' + esc(relation) + '" data-status="' + esc(award.status) + '" data-scheduled="1">'
    + '<section class="glass sc-card"><div class="eyebrow">' + esc(REL_LABEL[relation]) + " · Scholarship</div><h1>" + esc(award.title.toUpperCase()) + "</h1>"
    + terms + '<div class="sc-note" role="note">' + esc(PROTOTYPE) + "</div>" + notes
    + '<div class="sc-actions"><a class="btn ghost" href="/scholarship">All awards</a></div></section>' + totalsHtml + scheduleHtml
    + (relation === "sponsor" ? "" : scheduleHistoryHtml(esc, view)) + "</div>" + tail();
}

/** One editable schedule row for the new-award builder (also rendered inside a <template> for the browser to clone). */
export function scheduleRowHtml(esc, row = {}, position = 1) {
  const kind = row.kind || "cumulative_lessons";
  const opt = (k, label) => '<option value="' + k + '"' + (k === kind ? " selected" : "") + ">" + esc(label) + "</option>";
  const amount = row.amountCents ? String(row.amountCents / 100) : row.amount || "";
  return '<li class="sc-msrow" data-ms-row><span class="sc-ms-pos" data-ms-pos>' + position + "</span>"
    + '<label>Milestone<select name="msKind">' + opt("onboarding", "Onboarding") + opt("cumulative_lessons", "Dual lessons (cumulative)") + opt("progress_review", "CFI progress review + feedback") + opt("first_solo", "Solo flight") + "</select></label>"
    + '<div class="sc-msdetail"><label data-ms-target' + (kind === "cumulative_lessons" ? "" : " hidden") + '>Lessons<input name="msTarget" inputmode="numeric" value="' + esc(String(row.targetCount || "")) + '"></label>'
    + '<label data-ms-solo' + (kind === "first_solo" ? "" : " hidden") + '>Solo rule<select name="msSolo"><option value="first_ever_solo"' + (row.soloRule === "any_solo" ? "" : " selected") + '>First-ever solo</option><option value="any_solo"' + (row.soloRule === "any_solo" ? " selected" : "") + ">Any solo</option></select></label>"
    + '<span class="dim small" data-ms-none' + (kind === "cumulative_lessons" || kind === "first_solo" ? " hidden" : "") + ">—</span></div>"
    + '<label>Amount (USD)<input name="msAmount" inputmode="decimal" value="' + esc(amount) + '"></label>'
    + '<button type="button" class="btn sm ghost" data-ms-remove>Remove</button></li>';
}

export function scheduleBuilderHtml(esc, { open = false } = {}) {
  return '<div id="scScheduleFields"' + (open ? "" : " hidden") + '><p class="dim small">Each milestone is confirmed in order by the assigned CFI. Amounts are whole cents and must add up to the award amount.</p>'
    + '<div class="sc-actions"><button type="button" class="btn sm" id="scPresetFive">Use the 5-milestone sample ($1,000)</button><button type="button" class="btn sm ghost" id="scAddMilestone">Add milestone</button></div>'
    + '<ol class="sc-msrows" id="scMsRows">' + SAMPLE_FIVE_MILESTONE_SCHEDULE.map((r, i) => scheduleRowHtml(esc, r, i + 1)).join("") + "</ol>"
    + '<template id="scMsRowTpl">' + scheduleRowHtml(esc, { kind: "cumulative_lessons" }, 0) + "</template>"
    + '<p class="sc-sum" id="scScheduleSum" role="status"></p></div>';
}

