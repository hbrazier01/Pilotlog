/**
 * Logbook Import page (GET /cockpit/import): ForeFlight CSV (and plain header-first CSV) → preview → explicit confirm → save.
 *
 * Reached from the Logbook page. Strict CSP: all markup is static, the stylesheet and script are external
 * (/cockpit/import/chrome.css, /js/logbook-import/import.js), there is no inline <script>, <style>, style="" or on*= handler,
 * and the browser renders file contents only through textContent (never innerHTML).
 *
 * Signed in (accounts v2): preview checks duplicates against the student's own logbook; confirmed rows are saved as
 * UNSIGNED entries. Signed out / sample mode: preview works, nothing can be saved, and the page points to sign-in.
 */
import { renderNav, chromeCss, demoQ } from '../cockpit/chrome.mjs';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const IMPORT_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const IMPORT_HEADERS = Object.freeze({
  'Content-Security-Policy': IMPORT_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
});

export function importCss() {
  return `
.im-head{padding:20px 22px;margin-bottom:14px;position:relative;overflow:hidden}
.im-head:after{content:"";position:absolute;right:-40px;top:-40px;width:220px;height:220px;border-radius:50%;border:1px dashed rgba(34,211,238,.25);box-shadow:0 0 0 30px rgba(34,211,238,.03),0 0 0 60px rgba(34,211,238,.02);pointer-events:none}
.im-title{font:800 28px/1.05 var(--mono);letter-spacing:.12em;margin:6px 0 6px}
.im-lead{max-width:72ch;color:var(--dim);font-size:13px}
.im-back{display:inline-block;margin-top:10px;font:600 11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.im-back:hover{color:var(--cy)}
.im-flag{display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:9px 11px;border-radius:10px;font:600 11px/1.45 var(--mono)}
.im-flag.mg{background:rgba(244,114,208,.07);border:1px solid rgba(244,114,208,.35);color:#fbcfe8}
.im-flag.am{background:rgba(251,191,36,.08);border:1px solid rgba(251,191,36,.4);color:#fde68a}
.im-flag.gr{background:rgba(52,245,160,.07);border:1px solid rgba(52,245,160,.4);color:#bbf7d0}
.im-flag.er{background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.45);color:#fecaca}
.im-flag i{font-style:normal;font-weight:900}
.im-sec{padding:18px 18px 16px;margin-bottom:14px}
.im-sec h2{font:800 13px var(--mono);letter-spacing:.18em;text-transform:uppercase;margin:4px 0 12px;display:flex;align-items:center;gap:10px}
.im-sec h2 .num{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:rgba(34,211,238,.12);border:1px solid rgba(34,211,238,.45);color:var(--cy);font-size:11px}
.im-pick{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.im-pick label{display:block;font:600 9px var(--mono);letter-spacing:.16em;color:var(--dim);text-transform:uppercase;margin-bottom:6px}
.im-pick textarea{min-height:130px;resize:vertical}
.im-pick input[type=file]{padding:10px}
.im-hint{font-size:12px;color:var(--dim);margin-top:8px;max-width:60ch}
.im-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}
.im-msg{font:700 11px var(--mono);color:var(--dim);min-height:1.2em}
.im-msg.err{color:#fca5a5}.im-msg.ok{color:var(--gr)}
.im-gauges{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.im-g{border:1px solid var(--line);border-radius:12px;padding:10px 8px;background:rgba(0,0,0,.28);text-align:center}
.im-g b{display:block;font:800 22px/1.1 var(--mono);color:var(--txt);font-variant-numeric:tabular-nums}
.im-g span{font:600 9px var(--mono);letter-spacing:.14em;color:var(--dim);text-transform:uppercase}
.im-g.hi b{color:var(--cy);text-shadow:0 0 14px rgba(34,211,238,.45)}
.im-g.warn b{color:var(--am)}
.im-meta{display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;font:600 11px var(--mono);color:var(--dim)}
.im-meta b{color:var(--txt)}
.im-notes{margin-top:10px;font-size:12px;color:var(--dim)}.im-notes li{margin:3px 0 3px 18px}
.im-scroll{overflow-x:auto;margin-top:12px;max-height:520px;overflow-y:auto}
table.im-grid{width:100%;border-collapse:collapse;font-size:12px}
table.im-grid th{position:sticky;top:0;background:#0a1226;text-align:left;font:600 10px var(--mono);letter-spacing:.12em;color:var(--dim);padding:8px 6px;border-bottom:1px solid var(--line);white-space:nowrap}
table.im-grid td{padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.05);vertical-align:top}
table.im-grid td.n,table.im-grid th.n{text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums}
table.im-grid input[type=checkbox]{width:16px;height:16px;accent-color:var(--gr)}
table.im-grid tr.dup td{color:var(--dim)}
table.im-grid tr.skip td{color:#fca5a5;background:rgba(248,113,113,.04)}
table.im-grid .why{display:block;font:600 10px/1.4 var(--mono);color:var(--am);margin-top:3px}
table.im-grid tr.skip .why{color:#fca5a5}
.im-st{font:800 9px var(--mono);letter-spacing:.12em;padding:2px 7px;border-radius:999px;white-space:nowrap;display:inline-block}
.im-st.ok{background:var(--gr);color:#06281c}
.im-st.warn{background:rgba(251,191,36,.15);color:var(--am);border:1px solid rgba(251,191,36,.45)}
.im-st.dup{background:rgba(255,255,255,.08);color:var(--dim);border:1px solid var(--line)}
.im-st.skip{background:rgba(248,113,113,.12);color:#fca5a5;border:1px solid rgba(248,113,113,.45)}
.im-confirm{margin-top:14px;padding:14px 16px;border:1px solid rgba(34,211,238,.45);border-radius:14px;background:rgba(34,211,238,.06)}
.im-confirm p{margin-bottom:8px;font-size:13px}
.im-batch{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06)}
.im-batch:last-child{border-bottom:0}
.im-batch-meta{font:600 12px/1.45 var(--mono);color:var(--dim)}
.im-batch-meta b{color:var(--txt)}
.im-batch .btn{flex:0 0 auto}
.im-cols{font:600 11px/1.6 var(--mono);color:var(--dim);margin-top:10px}
.im-cols b{color:var(--txt)}
.im-cols details{margin-top:6px}.im-cols summary{cursor:pointer;color:var(--cy)}
[hidden]{display:none!important}
@media(max-width:900px){.im-pick{grid-template-columns:1fr}.im-gauges{grid-template-columns:repeat(3,1fr)}}
@media(max-width:480px){.im-gauges{grid-template-columns:repeat(2,1fr)}.im-title{font-size:22px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

/** The single stylesheet for the page: shared cockpit chrome + import styles (served from /cockpit/import/chrome.css). */
export const importStylesheet = () => chromeCss() + importCss();

export function renderImportPage(esc, ctx = {}) {
  const { demo = false, user = null, settings = null } = ctx;
  const signedIn = !!user?.account?.signedIn;
  const q = demoQ(demo, user);
  const saveNote = signedIn
    ? '<div class="im-flag gr" role="note"><i>✓</i><span>Signed in: after you review the preview and confirm, selected flights are added to your own logbook. Flights already in your logbook are flagged as duplicates and left unticked.</span></div>'
    : `<div class="im-flag am" role="note"><i>!</i><span>You can preview any file here, but saving needs a student account. <a href="/signin">Sign in</a> with email or a passkey to import into your own logbook. Nothing is saved or stored while you are signed out.</span></div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Logbook Import — PilotLog</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="/cockpit/import/chrome.css">
</head><body>
<div class="page">
${renderNav(esc, { active: 'import', demo, user, timeZone: settings?.timeZone || '' })}
<header class="glass im-head">
  <div class="eyebrow">Logbook · Import</div>
  <h1 class="im-title">IMPORT FLIGHTS</h1>
  <p class="im-lead">Bring your past flights into PilotLog from a ForeFlight logbook export (CSV) or any spreadsheet CSV whose first row has column names like Date, AircraftID, From, To and TotalTime. You review every row before anything is saved.</p>
  <div class="im-flag mg" role="note"><i>!</i><span>Imported flights are saved as <b>unsigned</b> student entries. PilotLog never adds a CFI signature, endorsement or FAA verification to imported rows. Keep your signed logbook as your legal record.</span></div>
  ${saveNote}
  <a class="im-back" href="/cockpit/logbook${q}" data-back-logbook>← Back to Logbook</a>
</header>

<main id="imp" data-can-import="${signedIn ? '1' : '0'}" data-demo="${demo ? '1' : '0'}" data-signed-in="${signedIn ? '1' : '0'}" data-logbook-href="/cockpit/logbook${q}">
<section class="glass im-sec" aria-labelledby="im-h1">
  <h2 id="im-h1"><span class="num">1</span>Choose your file</h2>
  <div class="im-pick">
    <div>
      <label for="imFile">CSV or TSV file (up to 1 MB, 2,000 rows)</label>
      <input id="imFile" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain">
      <p class="im-hint">ForeFlight: export your logbook as CSV from the ForeFlight Logbook. The file has an Aircraft Table and a Flights Table; PilotLog reads both and ignores the header notice rows.</p>
    </div>
    <div>
      <label for="imText">…or paste CSV text</label>
      <textarea id="imText" spellcheck="false" placeholder="Date,AircraftID,From,To,TotalTime,..."></textarea>
    </div>
  </div>
  <div class="im-act">
    <button class="btn" id="imPreview" type="button">Preview import</button>
    <button class="btn ghost" id="imClear" type="button">Clear</button>
    <span class="im-msg" id="imMsg" role="status" aria-live="polite"></span>
  </div>
</section>

<section class="glass im-sec" id="imResult" hidden aria-labelledby="im-h2">
  <h2 id="im-h2"><span class="num">2</span>Review the preview</h2>
  <div class="im-gauges" id="imGauges"></div>
  <div class="im-meta" id="imMeta"></div>
  <ul class="im-notes" id="imNotes"></ul>
  <div class="im-cols" id="imCols"></div>
  <div class="im-scroll">
    <table class="grid im-grid">
      <thead><tr><th><input type="checkbox" id="imAll" aria-label="Select all importable rows"></th><th>Line</th><th>Status</th><th>Date</th><th>Route</th><th>A/C</th><th class="n">Total</th><th class="n">Dual</th><th class="n">Solo</th><th class="n">Night</th><th>Notes</th></tr></thead>
      <tbody id="imRows"></tbody>
    </table>
  </div>
  <div class="im-act">
    <button class="btn" id="imReview" type="button">Review &amp; import</button>
    <span class="im-msg" id="imSel"></span>
  </div>
  <div class="im-confirm" id="imConfirm" hidden role="alertdialog" aria-labelledby="imConfirmText">
    <p id="imConfirmText"></p>
    <p class="dim">Imported flights are saved as unsigned entries with no instructor signature. You can undo a recent import below, or delete any flight from the Logbook page.</p>
    <div class="im-act">
      <button class="btn" id="imConfirmYes" type="button">Confirm import</button>
      <button class="btn ghost" id="imConfirmNo" type="button">Back to preview</button>
    </div>
  </div>
</section>

<section class="glass im-sec" id="imDone" hidden aria-live="polite">
  <div class="im-flag gr" role="status"><i>✓</i><span id="imDoneText"></span></div>
  <div class="im-act">
    <a class="btn" id="imDoneLink" href="/cockpit/logbook${q}">Open Logbook →</a>
    <a class="btn ghost" id="imSnapLink" href="/backups" hidden>View tamper-evident backup →</a>
    <button class="btn ghost" id="imUndoLast" type="button">Undo this import</button>
    <button class="btn ghost" id="imAgain" type="button">Import another file</button>
  </div>
</section>

<section class="glass im-sec" id="imBatches" hidden aria-labelledby="im-h3">
  <h2 id="im-h3"><span class="num">3</span>Recent imports</h2>
  <p class="im-hint">Undo removes only unsigned imported flights from that batch. Manually logged flights, Ramp Mode flights, and anything later signed are left alone.</p>
  <div id="imBatchList"></div>
  <div class="im-confirm" id="imUndoConfirm" hidden role="alertdialog" aria-labelledby="imUndoText">
    <p id="imUndoText"></p>
    <div class="im-act">
      <button class="btn" id="imUndoYes" type="button">Confirm undo</button>
      <button class="btn ghost" id="imUndoNo" type="button">Keep these flights</button>
    </div>
  </div>
  <span class="im-msg" id="imUndoMsg" role="status" aria-live="polite"></span>
</section>
</main>
</div>
<script type="module" src="/js/play/clock.js"></script>
<script type="module" src="/js/logbook-import/import.js"></script>
</body></html>`;
}
