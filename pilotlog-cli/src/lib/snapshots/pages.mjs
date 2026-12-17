/**
 * pages.mjs — the pilot's Backups pages (behind PILOTLOG_ENABLE_SNAPSHOT_BACKUP). Server-rendered under the strict CSP:
 * one registered stylesheet and one external module (/js/backups/backups.js, only for "retry anchoring").
 * Verify is a plain link (?verify=1) that the server answers; downloads are plain links. No inline script or style.
 * Wording: a "tamper-evident backup". It does not make a logbook legally valid and is not an FAA record.
 */
import { shellStart, shellEnd, registerPageCss } from "../cockpit/chrome.mjs";

export const BACKUPS_JS = "/js/backups/backups.js";
export const DISCLAIMER = "A tamper-evident backup shows whether this copy of your logbook has changed since it was saved. It is not an FAA record, does not replace your signed logbook and does not make any entry legally valid.";

registerPageCss("backups", () => [
  ".bk-wrap{display:grid;gap:16px;margin-top:16px}",
  ".bk-card{padding:18px 20px}",
  ".bk-card h1{font:700 22px var(--mono);letter-spacing:.06em;margin:6px 0 4px}",
  ".bk-card h2{font:700 13px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--cy);margin:4px 0 10px}",
  ".bk-note{border:1px solid rgba(251,191,36,.35);background:rgba(251,191,36,.06);color:var(--am);border-radius:12px;padding:10px 12px;font-size:12px;margin-top:10px}",
  ".bk-list{list-style:none;display:grid;gap:10px}",
  ".bk-list li{border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:grid;gap:6px}",
  ".bk-top{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between}",
  ".bk-fp{font:12px var(--mono);color:var(--dim);overflow-wrap:anywhere}",
  ".bk-fp b{color:var(--txt);font-weight:600}",
  ".bk-kv{display:grid;grid-template-columns:minmax(120px,190px) 1fr;gap:6px 14px;font-size:13px}",
  ".bk-kv dt{color:var(--dim);font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;padding-top:2px}",
  ".bk-kv dd{font-family:var(--mono);overflow-wrap:anywhere}",
  ".bk-state{display:inline-block;border-radius:999px;padding:3px 11px;font:700 11px var(--mono);letter-spacing:.06em;border:1px solid var(--line);white-space:nowrap}",
  ".bk-state.anchored{color:var(--gr);border-color:rgba(52,245,160,.5)}.bk-state.pending{color:var(--am);border-color:rgba(251,191,36,.5)}",
  ".bk-state.failed{color:#ff9db3;border-color:rgba(255,107,139,.6)}.bk-state.off{color:var(--dim)}.bk-state.undo{color:var(--cy);border-color:rgba(34,211,238,.45)}",
  ".bk-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}",
  ".bk-verify{border-radius:14px;padding:14px 16px;border:2px solid var(--line)}",
  ".bk-verify.ok{border-color:rgba(52,245,160,.6);background:rgba(52,245,160,.07)}",
  ".bk-verify.bad{border-color:#ff6b8b;background:rgba(255,107,139,.1)}",
  ".bk-verify h2{margin-bottom:6px}.bk-verify.ok h2{color:var(--gr)}.bk-verify.bad h2{color:#ff9db3}",
  ".bk-checks{list-style:none;display:grid;gap:4px;font:13px var(--mono);margin-top:8px}",
  ".bk-pre{font:12px var(--mono);background:rgba(3,6,15,.6);border:1px solid var(--line);border-radius:10px;padding:10px 12px;overflow-x:auto;white-space:pre-wrap;overflow-wrap:anywhere}",
  ".bk-msg{min-height:1.2em;font-size:12px}.bk-msg.err{color:#ff6b8b}.bk-msg.ok{color:var(--gr)}",
  "@media (max-width:560px){.bk-kv{grid-template-columns:1fr}.bk-card h1{font-size:18px}.bk-card{padding:14px}}",
].join("\n"));

export function pilotUser(name, studentId) {
  const n = String(name || "Student pilot");
  const initials = n.split(/\s+/).map((w) => w[0] || "").join("").slice(0, 2).toUpperCase() || "SP";
  return { name: n.toUpperCase(), initials, role: "PRIVATE PILOT STUDENT", sample: false, account: { signedIn: true, studentId } };
}

const head = (esc, title, user) => shellStart({ title, active: "logbook-group", demo: false, escapeHtml: esc, user, css: ["backups"] });
const tail = () => shellEnd({ scripts: [BACKUPS_JS] });
const kv = (esc, rows) => '<dl class="bk-kv">' + rows.map(([k, v]) => "<dt>" + esc(k) + "</dt><dd>" + v + "</dd>").join("") + "</dl>";
const when = (isoStr) => (isoStr ? isoStr.replace("T", " ").slice(0, 16) + " UTC" : "—");
const range = (s) => (s.entriesFrom ? (s.entriesFrom === s.entriesTo ? s.entriesFrom : s.entriesFrom + " → " + s.entriesTo) : "no dated entries");

/** "midnight-undeployed" is a private local dev chain; say so. */
export function networkLabel(n) { return /undeployed$/.test(String(n || "")) ? n + " (local test network)" : String(n || ""); }

export function anchorLabel(a) {
  if (!a) return { cls: "off", text: "Not anchored (anchoring off)" };
  if (a.status === "anchored") return { cls: "anchored", text: "Anchored · " + (a.network || "") };
  if (a.status === "failed") return { cls: "failed", text: a.nextAttemptAt ? "Anchor failed · will retry" : "Anchor failed · retries used up" };
  return { cls: "pending", text: "Anchor pending" };
}
const reasonLabel = (s) => (s.reason === "undo" ? "After undo" : "After import") + (s.importBatchId ? " · batch " + s.importBatchId : "");

export function renderSignInNeeded(esc) {
  return shellStart({ title: "Backups", active: "logbook-group", demo: false, escapeHtml: esc, user: null, css: ["backups"] })
    + '<div class="bk-wrap"><section class="glass bk-card"><div class="eyebrow">Logbook · Backups</div><h1>SIGN IN REQUIRED</h1>'
    + '<p class="dim">Backups are private to the pilot who owns the logbook. <a href="/signin">Sign in</a> first.</p></section></div>' + tail();
}

export function renderNotFound(esc, user) {
  return head(esc, "Backup not found", user)
    + '<div class="bk-wrap"><section class="glass bk-card"><h1>NOT FOUND</h1><p class="dim">No backup here that this account can see.</p>'
    + '<a class="btn ghost" href="/backups">All backups</a></section></div>' + tail();
}

export function renderList(esc, { user, snapshots }) {
  const items = snapshots.map((s) => {
    const a = anchorLabel(s.anchor);
    return '<li data-snapshot="' + esc(s.id) + '"><div class="bk-top"><a href="/backups/' + esc(s.id) + '"><b>#' + s.seq + " · " + esc(when(s.createdAt)) + '</b></a>'
      + '<span><span class="bk-state ' + (s.reason === "undo" ? "undo" : "off") + '">' + esc(reasonLabel(s)) + (s.undoneLater ? " · undone later" : "") + '</span> '
      + '<span class="bk-state ' + a.cls + '">' + esc(a.text) + "</span></span></div>"
      + '<div class="dim">' + s.entryCount + " entr" + (s.entryCount === 1 ? "y" : "ies") + " · " + esc(range(s)) + "</div>"
      + '<div class="bk-fp">SHA-256 <b>' + esc(s.fingerprint) + "</b></div>"
      + '<div class="bk-actions"><a class="btn sm" href="/backups/' + esc(s.id) + '?verify=1">Verify</a>'
      + '<a class="btn sm ghost" href="/api/v2/backups/' + esc(s.id) + '/download" download>Download JSON</a>'
      + '<a class="btn sm ghost" href="/backups/' + esc(s.id) + '">Details</a></div></li>';
  }).join("");
  return head(esc, "Backups", user)
    + '<div class="bk-wrap"><section class="glass bk-card"><div class="eyebrow">Logbook · Tamper-evident backups</div><h1>BACKUPS</h1>'
    + '<p class="dim">Every ForeFlight / CSV import (and every undo) saves a snapshot of your whole logbook with a SHA-256 fingerprint. Snapshots are never changed or deleted.</p>'
    + '<p class="bk-note">' + esc(DISCLAIMER) + "</p></section>"
    + '<section class="glass bk-card"><h2>Snapshots (' + snapshots.length + ")</h2>"
    + (snapshots.length ? '<ul class="bk-list">' + items + "</ul>" : '<p class="dim">No backups yet. <a href="/cockpit/import">Import a ForeFlight CSV</a> to create the first one.</p>')
    + "</section></div>" + tail();
}

export function renderDetail(esc, { user, snapshot: s, verify = null }) {
  const a = anchorLabel(s.anchor);
  let verifyHtml = "";
  if (verify) {
    const c = verify.checks;
    const line = (ok, yes, no) => "<li>" + (ok === null ? "– " + esc(yes) : ok ? "✓ " + esc(yes) : "✗ " + esc(no)) + "</li>";
    verifyHtml = '<section class="glass bk-card bk-verify ' + (verify.ok ? "ok" : "bad") + '" id="bkVerify" role="status">'
      + "<h2>" + (verify.ok ? "Verified: fingerprint matches" : "Verification FAILED: this snapshot does not match its fingerprint") + "</h2>"
      + '<div class="bk-fp">stored&nbsp;&nbsp;&nbsp;&nbsp; <b>' + esc(verify.storedFingerprint) + '</b></div><div class="bk-fp">recomputed <b>' + esc(verify.recomputedFingerprint) + "</b></div>"
      + '<ul class="bk-checks">' + line(c.hashMatches, "SHA-256 of the stored snapshot equals its saved fingerprint", "SHA-256 of the stored snapshot does NOT equal its saved fingerprint: the data changed after it was saved")
      + line(c.canonical, "Stored snapshot is still in canonical form", "Stored snapshot is no longer in canonical form")
      + line(c.anchorMatches, c.anchorMatches === null ? "Anchor check skipped (not anchored yet)" : "Anchored fingerprint equals the saved fingerprint", "Anchored fingerprint does NOT equal the saved fingerprint") + "</ul>"
      + '<p class="dim">Checked ' + esc(when(verify.checkedAt)) + ".</p></section>";
  }
  const an = s.anchor;
  const anchorRows = an && an.status === "anchored" ? [
    ["Network", esc(networkLabel(an.network))], ["Contract", esc(an.contractAddress || "—")], ["Transaction", esc(an.txId)],
    ["Block", esc(an.blockHeight !== null ? String(an.blockHeight) : "—") + (an.blockHash ? '<div class="bk-fp">' + esc(an.blockHash) + "</div>" : "")],
    ["On-chain entry", esc(an.onchainRef || "—")], ["Anchored", esc(when(an.anchoredAt))], ["Anchored hash", esc(an.fingerprint)],
  ] : an ? [["Status", esc(a.text)], ["Attempts", String(an.attempts)], ["Next try", esc(when(an.nextAttemptAt))], ["Last error", esc(an.lastError || "—")]]
    : [["Status", "Anchoring is off on this server. The fingerprint and download still let you check the snapshot yourself."]];
  return head(esc, "Backup #" + s.seq, user)
    + '<div class="bk-wrap">' + verifyHtml
    + '<section class="glass bk-card"><div class="eyebrow">Logbook · Tamper-evident backup</div><h1>SNAPSHOT #' + s.seq + "</h1>"
    + kv(esc, [["Saved", esc(when(s.createdAt))], ["Reason", esc(reasonLabel(s)) + (s.undoneLater ? " (this import was undone later; a newer snapshot shows the result)" : "")],
      ["Entries", String(s.entryCount)], ["Covers", esc(range(s))], ["Fingerprint", '<span class="bk-fp"><b>' + esc(s.fingerprint) + "</b></span>"],
      ["Format", esc(s.format)], ["CFI signature", s.cfiSignature ? "Signed " + esc(when(s.cfiSignature.signedAt)) : "Not signed"]])
    + '<div class="bk-actions"><a class="btn" href="/backups/' + esc(s.id) + '?verify=1">Verify now</a>'
    + '<a class="btn ghost" href="/api/v2/backups/' + esc(s.id) + '/download" download>Download JSON</a>'
    + '<a class="btn ghost" href="/api/v2/backups/' + esc(s.id) + '/canonical" download>Download canonical file</a>'
    + '<a class="btn ghost" href="/backups">All backups</a></div></section>'
    + '<section class="glass bk-card" id="bkAnchor"><h2>Midnight anchor <span class="bk-state ' + a.cls + '">' + esc(a.text) + "</span></h2>"
    + kv(esc, anchorRows)
    + (an && an.status === "failed" ? '<div class="bk-actions"><button class="btn sm" type="button" data-retry-anchor="' + esc(s.id) + '">Retry anchoring now</button><span class="bk-msg" id="bkMsg"></span></div>' : "")
    + '<p class="dim">Only the 64-character fingerprint is written on chain, never your flights or your name. Test network only.</p></section>'
    + '<section class="glass bk-card"><h2>Check it yourself</h2>'
    + '<p class="dim">Download the canonical file and hash it. The result must equal the fingerprint above.</p>'
    + '<pre class="bk-pre">sha256sum pilotlog-snapshot-' + esc(s.id) + '.canonical.json\n# or, from the JSON download:\njq -j .canonical.json pilotlog-snapshot-' + esc(s.id) + '.json | sha256sum</pre>'
    + '<p class="bk-note">' + esc(DISCLAIMER) + "</p></section></div>" + tail();
}
