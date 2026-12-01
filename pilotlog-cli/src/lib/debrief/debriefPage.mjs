/**
 * Post-Flight Debrief page (GET /cockpit/debrief).
 *
 * Talk ~60 s after landing (or type/paste) → the browser turns it into a draft logbook entry laid out as a
 * squawk sheet: maneuvers flown (Private Pilot ACS task codes), "work on next time" observations, what went
 * well, and editable remarks. Nothing is saved until the student ticks the review box and presses Save; the
 * entry is saved UNSIGNED through POST /api/cockpit/entries with source 'debrief'. No signature is shown.
 *
 * All client code is external (/js/debrief/*.js) so the page runs under a strict CSP with no inline script.
 */
import { shellStart, demoQ } from '../cockpit/chrome.mjs';
import { lessonHref } from '../training/syllabus.mjs';
import { DEBRIEF_ACS_TASKS, SHORT_LABELS, ACS_DOC, ACS_URL } from '../../../../public/js/debrief/acs-ref.js';

export const DEBRIEF_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "connect-src 'self'", "media-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

/** Who can save: signed-in student (v2) → yes; signed out (v2) → sign in; legacy single-user mode → writes are closed. */
export function saveMode(ctx = {}) {
  const account = ctx.user?.account;
  if (account) return account.signedIn && !ctx.demo ? 'student' : 'signin';
  return 'closed';
}

export function debriefCss() {
  return `
.db-lesson{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:10px 14px;margin-bottom:14px;border-radius:14px}
.db-lesson b{font:700 14px var(--mono);letter-spacing:.04em}
.db-lesson .tags{display:flex;gap:4px;flex-wrap:wrap}
.db-lesson .go{margin-left:auto;display:flex;gap:12px;font:600 10px var(--mono);letter-spacing:.1em;text-transform:uppercase}
@media(max-width:520px){.db-lesson .go{margin-left:0;width:100%}}
.db-hero{display:grid;grid-template-columns:minmax(280px,380px) 1fr;gap:18px;align-items:stretch}
.db-panel{padding:18px 18px 16px;position:relative;overflow:hidden}
.db-title{font:800 26px/1 var(--mono);letter-spacing:.14em;margin:6px 0 4px}
.db-title b{color:var(--am)}
.db-sub{color:var(--dim);font-size:12px;max-width:52ch}
.ptt-wrap{display:grid;place-items:center;padding:18px 0 8px;position:relative}
.ptt{--ring:var(--am);position:relative;width:min(230px,62vw);aspect-ratio:1;border-radius:50%;border:0;cursor:pointer;
  background:radial-gradient(circle at 50% 38%,#3a2a06 0,#1d1503 55%,#0b0801 100%);
  box-shadow:0 0 0 6px #0b0f1a,0 0 0 8px #2a3348,0 0 0 14px #0b0f1a,0 0 0 15px rgba(251,191,36,.35),0 18px 40px -10px #000,inset 0 2px 0 rgba(255,255,255,.08),inset 0 -12px 30px rgba(0,0,0,.6);
  color:var(--am);display:grid;place-items:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .08s}
.ptt:active{transform:scale(.985)}
.ptt:focus-visible{outline:3px solid var(--cy);outline-offset:10px}
.ptt .lbl{display:block;font:900 30px/1 var(--mono);letter-spacing:.2em;text-shadow:0 0 14px rgba(251,191,36,.75);padding-left:.2em}
.ptt .hint{display:block;font:700 9px var(--mono);letter-spacing:.24em;color:#c79a2b;margin-top:8px;text-align:center}
.ptt svg.ring{position:absolute;inset:-2px;width:calc(100% + 4px);height:calc(100% + 4px);transform:rotate(-90deg);pointer-events:none}
.ptt svg.ring circle{fill:none;stroke-width:5}
.ptt svg.ring .trk{stroke:rgba(251,191,36,.12)}
.ptt svg.ring .prg{opacity:0;stroke:var(--ring);stroke-linecap:round;stroke-dasharray:100 100;stroke-dashoffset:100;transition:stroke-dashoffset .25s linear;filter:drop-shadow(0 0 6px var(--ring))}
.ptt.rec .prg{opacity:1}
.ptt.rec{--ring:#fb7185;color:#ffd1d8;background:radial-gradient(circle at 50% 38%,#4a0d18 0,#2a0710 55%,#110205 100%);box-shadow:0 0 0 6px #0b0f1a,0 0 0 8px #2a3348,0 0 0 14px #0b0f1a,0 0 0 15px rgba(251,113,133,.6),0 0 60px rgba(251,113,133,.35),inset 0 -12px 30px rgba(0,0,0,.6)}
.ptt.rec .lbl{text-shadow:0 0 16px rgba(251,113,133,.9)}
.ptt.typed{--ring:var(--cy);color:var(--cy);background:radial-gradient(circle at 50% 38%,#08303a 0,#061d24 55%,#02090c 100%);box-shadow:0 0 0 6px #0b0f1a,0 0 0 8px #2a3348,0 0 0 14px #0b0f1a,0 0 0 15px rgba(34,211,238,.4),inset 0 -12px 30px rgba(0,0,0,.6)}
.ptt.typed .lbl{font-size:22px;text-shadow:0 0 14px rgba(34,211,238,.7)}
.annun{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-top:12px}
.annun span{font:800 9px var(--mono);letter-spacing:.16em;padding:5px 8px;border-radius:4px;border:1px solid #2a3348;color:#4b5671;background:#060a14}
.annun span.on{color:#1a0505;background:#fb7185;border-color:#fb7185;box-shadow:0 0 12px rgba(251,113,133,.6)}
.annun span.on.g{background:var(--gr);border-color:var(--gr);color:#06281c;box-shadow:0 0 12px rgba(52,245,160,.5)}
.annun span.on.c{background:var(--cy);border-color:var(--cy);color:#03161b;box-shadow:0 0 12px rgba(34,211,238,.5)}
.timer{font:700 13px var(--mono);color:var(--dim);text-align:center;margin-top:8px;letter-spacing:.14em}
.scope{position:relative;height:96px;border-radius:12px;background:#020806;border:1px solid #12352a;box-shadow:inset 0 0 30px rgba(52,245,160,.08);overflow:hidden;margin:4px 0 12px}
.scope canvas{width:100%;height:100%;display:block}
.scope .tag{position:absolute;left:10px;top:7px;font:700 9px var(--mono);letter-spacing:.2em;color:#2f8f68}
.scope .tag.r{left:auto;right:10px}
.cvr label{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.cvr textarea{min-height:150px;font:13px/1.55 var(--mono);resize:vertical;background:#030712}
.fallback{display:none;margin:0 0 10px;padding:9px 12px;border-radius:10px;border:1px dashed rgba(34,211,238,.45);color:var(--cy);font:600 12px/1.4 var(--mono)}
.fallback.show{display:block}
.row-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}
.btn.amber{color:#1a1200;background:linear-gradient(180deg,#fcd34d,#f59e0b);border-color:#fbbf24;font-weight:800;letter-spacing:.12em}
.btn.amber:hover{box-shadow:0 0 22px rgba(251,191,36,.45)}
/* squawk sheet */
.sheet-wrap{margin-top:18px;display:none}
.sheet-wrap.show{display:block}
.sheet{--ink:#14181f;--red:#b4232a;--rule:#cbbf9f;position:relative;background:linear-gradient(180deg,#f6efdc,#efe5cb);color:var(--ink);border-radius:6px;box-shadow:0 30px 60px -30px #000,0 0 0 1px #d8cba6 inset;padding:0 0 18px;overflow:hidden;font:13px/1.45 var(--mono)}
.sheet:before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(180deg,transparent 0 27px,rgba(140,120,80,.12) 27px 28px);mix-blend-mode:multiply}
.sheet-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;background:var(--red);color:#fff6e6;padding:10px 16px;font:900 15px var(--mono);letter-spacing:.22em}
.sheet-hd small{font:700 9px var(--mono);letter-spacing:.18em;opacity:.85}
.sheet .grid6{display:grid;grid-template-columns:repeat(7,1fr);border-bottom:2px solid var(--ink)}
.sheet .cell{padding:6px 10px 8px;border-right:1px solid var(--rule);min-width:0}
.sheet .cell:last-child{border-right:0}
.sheet .cell .k{font:800 8px var(--mono);letter-spacing:.2em;color:var(--red)}
.sheet .cell input{background:transparent;border:0;border-bottom:1px dashed #a8987a;border-radius:0;padding:3px 0;color:var(--ink);font:700 14px var(--mono);width:100%}
.sheet .cell input:focus{box-shadow:none;border-bottom-color:var(--red)}
.sheet .cell input[type=checkbox]{width:18px;height:18px;accent-color:var(--red);margin-top:6px}
.sec{position:relative;padding:12px 16px 4px}
.sec h3{font:900 11px var(--mono);letter-spacing:.2em;color:var(--red);display:flex;align-items:center;gap:8px;margin-bottom:8px}
.sec h3 .n{display:inline-grid;place-items:center;width:18px;height:18px;border:2px solid var(--red);border-radius:50%;font-size:10px}
.sec h3 .aside{margin-left:auto;color:#6d6450;font-weight:700;letter-spacing:.1em;font-size:9px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:6px;border:1.5px solid var(--ink);border-radius:4px;padding:4px 4px 4px 8px;background:#fffaf0;font:700 11px var(--mono)}
.chip code{font:800 10px var(--mono);color:var(--red)}
.chip button{border:0;background:transparent;color:#6d6450;font:900 13px var(--mono);cursor:pointer;padding:0 4px;line-height:1}
.chip button:hover{color:var(--red)}
.addsel{display:inline-flex;gap:6px;align-items:center;margin-top:8px}
.addsel select{background:#fffaf0;color:var(--ink);border:1.5px dashed #a8987a;font:700 11px var(--mono);padding:5px 6px;width:auto;max-width:260px}
table.sq{width:100%;border-collapse:collapse}
table.sq th{font:800 8px var(--mono);letter-spacing:.18em;color:#6d6450;text-align:left;border-bottom:1.5px solid var(--ink);padding:4px 6px}
table.sq td{border-bottom:1px solid var(--rule);padding:6px;vertical-align:top}
table.sq td.no{font:900 14px var(--mono);color:var(--red);width:28px}
table.sq td textarea.obs{display:block;background:transparent;border:0;border-bottom:1px dashed transparent;border-radius:0;color:var(--ink);font:700 13px/1.4 var(--mono);padding:2px 0;min-height:0;resize:none;field-sizing:content;overflow:hidden}
table.sq td textarea.obs:focus{border-bottom-color:var(--red);box-shadow:none}
table.sq .ref-m{display:none;font:800 10px var(--mono);color:var(--red);margin-top:2px}
table.sq .ref{font:800 10px var(--mono);color:var(--red);white-space:nowrap}
table.sq .std{font:11px/1.35 Georgia,'Times New Roman',serif;color:#4a4334;margin-top:3px;font-style:italic}
table.sq .ev{font:10px var(--mono);color:#7b725d;margin-top:2px}
table.sq td.keep{width:44px;text-align:center}
table.sq td.keep input{accent-color:var(--red);width:18px;height:18px}
tr.dropped td{opacity:.38;text-decoration:line-through}
.none{color:#7b725d;font-style:italic;font-size:12px}
.sheet textarea{background:#fffaf0;color:var(--ink);border:1.5px solid #a8987a;border-radius:4px;font:13px/1.5 var(--mono);min-height:96px}
.sheet textarea:focus{border-color:var(--red);box-shadow:0 0 0 3px rgba(180,35,42,.12)}
.cnt{font:700 10px var(--mono);color:#7b725d}
.sheet .mini{font:800 10px var(--mono);letter-spacing:.12em;background:#fffaf0;color:var(--ink);border:1.5px solid var(--ink);border-radius:4px;padding:5px 9px;cursor:pointer}
.sheet .mini:hover{background:var(--ink);color:#f6efdc}
.foot{display:grid;grid-template-columns:1fr auto auto;gap:18px;align-items:center;padding:12px 16px 0}
.confirm{display:flex;gap:10px;align-items:flex-start;font:700 12px/1.4 var(--mono)}
.confirm input{width:20px;height:20px;accent-color:var(--red);flex:none;margin-top:1px}
.savebtn{font:900 13px var(--mono);letter-spacing:.18em;padding:13px 18px;border-radius:6px;border:2px solid var(--ink);background:var(--ink);color:#f6efdc;cursor:pointer}
.savebtn:disabled{opacity:.35;cursor:not-allowed}
.savebtn:not(:disabled):hover{background:var(--red);border-color:var(--red)}
.stamp{transform:rotate(-7deg);justify-self:end;border:3px solid rgba(180,35,42,.75);color:rgba(180,35,42,.8);font:900 15px/1.05 var(--mono);letter-spacing:.16em;padding:6px 10px;text-align:center;border-radius:6px;pointer-events:none;mix-blend-mode:multiply}
.stamp small{display:block;font:800 8px var(--mono);letter-spacing:.2em}
.savemsg{font:700 12px var(--mono);margin-top:8px;min-height:1.2em}
.savemsg.ok{color:#11633f}.savemsg.err{color:var(--red)}
.notgrades{font:11px/1.45 var(--mono);color:#6d6450;padding:10px 16px 0}
.side-steps{display:grid;gap:8px;margin-top:12px}
.side-steps div{display:flex;gap:10px;align-items:flex-start;font-size:12px;color:var(--dim)}
.side-steps b{font:900 10px var(--mono);color:var(--am);border:1px solid rgba(251,191,36,.4);border-radius:4px;padding:2px 6px;flex:none}
@media(max-width:900px){.db-hero{grid-template-columns:1fr}.sheet .grid6{grid-template-columns:repeat(4,1fr)}.sheet .grid6 .cell:nth-child(4){border-right:0}.sheet .grid6 .cell:nth-child(n+5){border-top:1px solid var(--rule)}.foot{grid-template-columns:1fr auto}.foot .confirm{grid-column:1/-1}.stamp{justify-self:start;font-size:13px}}
@media(max-width:520px){.db-title{font-size:21px}.sheet .grid6{grid-template-columns:repeat(2,1fr)}.sheet .grid6 .cell{border-right:1px solid var(--rule)!important;border-top:1px solid var(--rule)}.sheet .grid6 .cell:nth-child(2n){border-right:0!important}table.sq td.no{width:20px}table.sq th:nth-child(3),table.sq td.ref{display:none}table.sq .ref-m{display:block}.sheet-hd{font-size:13px;letter-spacing:.16em}}
@supports not (field-sizing:content){@media(max-width:520px){table.sq td textarea.obs{min-height:2.8em}}}
@media(prefers-reduced-motion:reduce){.ptt{transition:none}}`;
}

/** Shown when the page is opened from a Training card (?lesson=<slug>); empty otherwise. Class-only markup. */
function lessonBanner(esc, lesson, q) {
  if (!lesson) return '';
  return `<aside class="glass db-lesson" data-lesson="${esc(lesson.slug)}" aria-label="Lesson being debriefed">
  <span class="eyebrow">Debriefing lesson ${esc(lesson.n)}</span><b>${esc(lesson.title)}</b>
  <span class="tags">${lesson.tags.map((t) => `<span class="pill dim">${esc(t)}</span>`).join('')}</span>
  <span class="go"><a href="${esc(lessonHref('brief', lesson.slug, q))}">Brief</a><a href="${esc(`/cockpit/training${q}`)}">Training</a></span>
</aside>`;
}

export function renderDebriefPage(esc, ctx = {}) {
  const { demo = false, user = null, settings = null } = ctx;
  const mode = saveMode(ctx);
  const home = settings?.homeAirport || '';
  const options = Object.entries(DEBRIEF_ACS_TASKS)
    .map(([code, title]) => `<option value="${esc(code)}">${esc(code.replace(/^PA\./, ''))} · ${esc(SHORT_LABELS[code] || title)}</option>`).join('');
  const saveNote = mode === 'student'
    ? 'Saves to your logbook as an <b>unsigned</b> student entry. Edit or delete it any time from Logbook.'
    : mode === 'signin'
      ? 'You can try the debrief signed out. <a href="/signin">Sign in</a> to save it to your logbook.'
      : 'Saving is disabled until student accounts launch. You can still run a debrief and copy the remarks.';
  const head = shellStart({ title: 'Post-Flight Debrief', active: 'debrief', demo, escapeHtml: esc, user, timeZone: settings?.timeZone || '' })
    .replace('</style>', `${debriefCss()}</style>`);
  return `${head}
<main id="debrief" data-save="${esc(mode)}" data-home="${esc(home)}">
${lessonBanner(esc, ctx.lesson, demoQ(demo, user))}
<section class="db-hero">
  <div class="glass db-panel">
    <div class="eyebrow">After landing · ~60 seconds</div>
    <h1 class="db-title">POST-FLIGHT <b>DEBRIEF</b></h1>
    <p class="db-sub">Tap and talk through the flight while it's fresh: what you flew, what felt off, what went well. PilotLog drafts the logbook entry. You review it before anything is saved.</p>
    <div class="ptt-wrap">
      <button type="button" class="ptt" id="ptt" aria-pressed="false" aria-describedby="pttHint">
        <svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="47" pathLength="100"/><circle class="prg" id="pttRing" cx="50" cy="50" r="47" pathLength="100"/></svg>
        <span><span class="lbl" id="pttLabel">DEBRIEF</span><span class="hint" id="pttHint">TAP TO TALK</span></span>
      </button>
    </div>
    <div class="annun" aria-live="polite"><span id="lampMic">MIC</span><span id="lampRec">REC</span><span id="lampType">TYPE</span><span id="lampSheet">SHEET</span></div>
    <div class="timer mono" id="timer">0:00 / 1:00</div>
  </div>
  <div class="glass db-panel cvr">
    <div class="scope" aria-hidden="true"><canvas id="scope" width="900" height="192"></canvas><span class="tag">CVR · LIVE AUDIO</span><span class="tag r" id="scopeTag">STBY</span></div>
    <div class="fallback" id="fallback" role="status"></div>
    <label for="transcript"><span class="eyebrow">Transcript</span><span class="dim mono" style="font-size:10px">stays on this device · <span id="tcount">0</span>/4000</span></label>
    <textarea id="transcript" maxlength="4000" placeholder="e.g. 1.3 hours, pattern work, 5 touch and goes. Floated the first landing, crosswind got tricky on the third. Steep turns were solid, lost about 150 feet on the left one."></textarea>
    <div class="row-btns">
      <button type="button" class="btn amber" id="process">BUILD SQUAWK SHEET</button>
      <button type="button" class="btn ghost sm" id="sample">Load a sample debrief</button>
      <button type="button" class="btn ghost sm" id="clear">Clear</button>
    </div>
    <div class="side-steps">
      <div><b>1</b><span>Talk, type or paste. Speech uses your browser's built-in recognition; nothing is sent anywhere while you talk.</span></div>
      <div><b>2</b><span>Review the squawk sheet: maneuvers are tagged with Private Pilot ACS (${esc(ACS_DOC)}) task codes. Fix anything that's off.</span></div>
      <div><b>3</b><span>Tick the review box and save. It goes in as an unsigned entry for your CFI to look over.</span></div>
    </div>
  </div>
</section>

<section class="sheet-wrap" id="sheetWrap" aria-live="polite">
  <div class="sheet" id="sheet">
    <div class="sheet-hd"><span>POST-FLIGHT SQUAWK SHEET</span><small id="extractorTag">DRAFT · RULES-V1</small></div>
    <div class="grid6">
      <div class="cell"><div class="k">DATE</div><input id="fDate" type="date" required></div>
      <div class="cell"><div class="k">AIRCRAFT</div><input id="fAircraft" maxlength="40" placeholder="ident"></div>
      <div class="cell"><div class="k">FROM</div><input id="fFrom" maxlength="4" placeholder="ICAO" value="${esc(home)}"></div>
      <div class="cell"><div class="k">TO</div><input id="fTo" maxlength="4" placeholder="ICAO" value="${esc(home)}"></div>
      <div class="cell"><div class="k">TOTAL HRS</div><input id="fTotal" type="number" step="0.1" min="0" max="24" required placeholder="0.0"></div>
      <div class="cell"><div class="k">LANDINGS</div><input id="fLandings" type="number" step="1" min="0" max="100" placeholder="0"></div>
      <div class="cell"><div class="k">SOLO</div><input id="fSolo" type="checkbox" aria-label="Solo flight"></div>
    </div>
    <div class="sec">
      <h3><span class="n">1</span>MANEUVERS FLOWN<span class="aside">PRIVATE PILOT ACS · ${esc(ACS_DOC)}</span></h3>
      <div class="chips" id="maneuvers"></div>
      <div class="addsel"><select id="addTask" aria-label="Add a maneuver"><option value="">+ add a maneuver…</option>${options}</select></div>
    </div>
    <div class="sec">
      <h3><span class="n">2</span>SQUAWKS · WORK ON NEXT TIME<span class="aside">OBSERVATIONS, NOT GRADES</span></h3>
      <table class="sq"><thead><tr><th>#</th><th>OBSERVATION</th><th>ACS REF</th><th>KEEP</th></tr></thead><tbody id="squawks"></tbody></table>
      <div class="row-btns"><button type="button" class="mini" id="addSquawk">+ ADD SQUAWK</button></div>
    </div>
    <div class="sec">
      <h3><span class="n">3</span>WENT WELL</h3>
      <div class="chips" id="strengths"></div>
    </div>
    <div class="sec">
      <h3><span class="n">4</span>LOGBOOK REMARKS<span class="aside"><span class="cnt" id="rcount">0</span>/500</span></h3>
      <textarea id="remarks" maxlength="500"></textarea>
      <div class="row-btns"><button type="button" class="mini" id="rebuild">REBUILD FROM SHEET</button><button type="button" class="mini" id="copy">COPY</button></div>
    </div>
    <p class="notgrades">These are notes from your own words, not an instructor's assessment or an endorsement. Only your CFI's sign-off counts. ACS text quoted from the <a href="${esc(ACS_URL)}" style="color:#b4232a">FAA ${esc(ACS_DOC)}</a>.</p>
    <div class="foot">
      <label class="confirm" for="confirm"><input type="checkbox" id="confirm"${mode === 'student' ? '' : ' disabled'}><span>I reviewed this draft. Save it to my logbook as an unsigned entry.</span></label>
      <div class="stamp" aria-label="Unsigned student entry">UNSIGNED<small>STUDENT ENTRY</small></div>
      <button type="button" class="savebtn" id="save" disabled>SAVE TO LOGBOOK</button>
    </div>
    <div style="padding:0 16px"><div class="savemsg" id="saveMsg" role="status"></div><p class="notgrades" style="padding:4px 0 0">${saveNote}</p></div>
  </div>
</section>
</main>
</div>
<script type="module" src="/js/debrief/debrief.js"></script>
</body></html>`;
}
