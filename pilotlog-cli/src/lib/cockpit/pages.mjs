/**
 * Secondary cockpit pages: Logbook, Training, ACS, Resources.
 * (Flight Plan is folded into the Pre-Lesson Brief; GET /cockpit/flight-plan redirects there.)
 * Markup in Logbook, Training and ACS uses classes only (no style= attributes, no on*= handlers); the page CSS is appended
 * to the shell stylesheet and the ACS client code is an external module (/js/acs-status.js).
 */
import { shellStart, shellEnd, demoQ } from './chrome.mjs';
import { entryTotals } from './entries.mjs';
import { ACS_STATUSES } from '../checkride/acs.mjs';
import { SYLLABUS, lessonHref } from '../training/syllabus.mjs';

/** Shell start with extra page CSS appended to the shared stylesheet. */
function shellWith(css, opts) {
  return shellStart(opts).replace('</style>', `${css}</style>`);
}

const SP_CSS = `
.sp{padding:20px}.sp h1{font-size:26px;margin:6px 0 8px;letter-spacing:-.01em}.sp .lead{margin-bottom:14px}
.sp .note{margin-top:12px;font-size:12px}
@media(max-width:640px){.sp{padding:14px 12px}.sp h1{font-size:22px}}`;

// ───────────────────────────── Logbook ─────────────────────────────

const LOGBOOK_CSS = `${SP_CSS}
.lb-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}
.lb-tot{display:flex;gap:16px;flex-wrap:wrap;align-items:center}
.lb-wrap{overflow-x:auto;margin-top:12px}
.lb-wrap td:first-child{white-space:nowrap}
.lb-form{padding:16px;margin-top:14px;background:rgba(0,0,0,.22)}
.lb-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:10px}.lb-grid .wide{grid-column:span 3}
.lb-save{margin-top:12px}.lb-msg{margin-left:10px}
/* Phones: the same table markup lays out as one tarmac-friendly flight card per row (nothing hidden off-screen). */
@media(max-width:640px){
 .lb-wrap{overflow:visible}
 table.lb,table.lb tbody{display:block;width:100%}table.lb thead{display:none}
 table.lb tr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-areas:"date date ac ac" "route route route route" "tot dual solo night" "rem rem rem rem" "act act act act";gap:6px;margin-top:10px;padding:12px;border:1px solid var(--line);border-radius:14px;background:rgba(0,0,0,.22)}
 table.lb td{display:block;min-width:0;padding:0;border:0;overflow-wrap:anywhere}
 table.lb td:nth-child(1){grid-area:date;font-weight:700}
 table.lb td:nth-child(2){grid-area:route;font:600 13px var(--mono)}
 table.lb td:nth-child(3){grid-area:ac;text-align:right;color:var(--cy)}
 table.lb td:nth-child(4){grid-area:tot}table.lb td:nth-child(5){grid-area:dual}table.lb td:nth-child(6){grid-area:solo}table.lb td:nth-child(7){grid-area:night}
 table.lb td[data-l]:nth-child(n+4):nth-child(-n+7){margin-top:4px;padding:6px 4px;border:1px solid var(--line);border-radius:10px;text-align:center;font:700 15px var(--mono);background:rgba(0,0,0,.25)}
 table.lb td[data-l]:nth-child(n+4):nth-child(-n+7):before{content:attr(data-l);display:block;font:600 9px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
 table.lb td:nth-child(8){grid-area:rem;margin-top:4px}table.lb td:nth-child(8) .pill{margin:0 4px 4px 0}
 table.lb td:nth-child(9){grid-area:act}table.lb td:empty{display:none}
 table.lb tr.lb-empty{display:block}
 .lb-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.lb-grid .wide{grid-column:1/-1}.lb-tot{gap:6px 14px}}`;

const SOURCE_PILLS = {
  debrief: ['DEBRIEF · UNSIGNED', 'Saved from a Post-Flight Debrief. Student entry, not signed by an instructor.'],
  'ramp-offline': ['RAMP · UNSIGNED', 'Logged offline in Ramp Mode. Student entry, not signed by an instructor.'],
  'csv-import': ['IMPORTED · UNSIGNED', 'Imported from a CSV file. Student entry, not signed by an instructor.'],
};

export function renderLogbookPage(esc, { demo = false, entries = [], user = null, settings = null } = {}) {
  const homeIcao = settings?.homeAirport || '';
  const tot = entryTotals(entries);
  const q = demoQ(demo, user);
  const sorted = [...entries].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const h1 = (v) => Number(v || 0).toFixed(1);
  const pill = (e) => {
    const p = SOURCE_PILLS[e.source];
    return p ? `<span class="pill dim" title="${esc(p[1])}">${esc(p[0])}</span> ` : '';
  };
  const delBtn = (e, cls = '') => (demo ? '' : `<button class="btn sm${cls}" type="button" data-del="${esc(e.id)}">Delete</button>`);
  const rows = sorted
    .map(
      (e) => `<tr>
      <td class="mono">${esc(e.date)}</td>
      <td data-l="Route">${esc(e.from || '—')}→${esc(e.to || '—')}</td>
      <td class="mono" data-l="A/C">${esc(e.aircraftId || '—')}</td>
      <td class="mono" data-l="Total">${h1(e.totalTime)}</td>
      <td class="mono" data-l="Dual">${h1(e.dual)}</td>
      <td class="mono" data-l="Solo">${h1(e.solo)}</td>
      <td class="mono" data-l="Night">${h1(e.night)}</td>
      <td class="dim" data-l="Remarks">${pill(e)}${esc((e.remarks || '').slice(0, 48))}</td>
      ${demo ? '<td></td>' : `<td>${delBtn(e)}</td>`}
    </tr>`
    )
    .join('') || `<tr class="lb-empty"><td colspan="9" class="dim">No flights yet. Add your first entry below.</td></tr>`;

  const form = demo
    ? `<p class="dim note">Demo mode is read-only SAMPLE data. <a href="/signin">Sign in</a> to add and save your own flights.</p>`
    : `<form id="addEntry" class="glass lb-form">
  <div class="eyebrow">Add flight</div>
  <div class="lb-grid">
    <label class="dim">Date<input name="date" type="date" required></label>
    <label class="dim">Aircraft<input name="aircraftId" placeholder="N12345"></label>
    <label class="dim">From<input name="from" placeholder="ICAO" value="${esc(homeIcao)}"></label>
    <label class="dim">To<input name="to" placeholder="ICAO" value="${esc(homeIcao)}"></label>
    <label class="dim">Total hrs<input name="totalTime" type="number" step="0.1" min="0" max="24" required></label>
    <label class="dim">Dual<input name="dual" type="number" step="0.1" min="0"></label>
    <label class="dim">Solo<input name="solo" type="number" step="0.1" min="0"></label>
    <label class="dim">Night<input name="night" type="number" step="0.1" min="0"></label>
    <label class="dim">XC<input name="xc" type="number" step="0.1" min="0"></label>
    <label class="dim wide">Remarks<input name="remarks" placeholder="Pattern work with my CFI"></label>
  </div>
  <button class="btn lb-save" type="submit">Save flight</button>
  <span id="saveMsg" class="dim mono lb-msg"></span>
</form>`;

  const script = demo
    ? ''
    : `
document.getElementById('addEntry')?.addEventListener('submit',async(ev)=>{
  ev.preventDefault();
  const fd=new FormData(ev.target); const body=Object.fromEntries(fd.entries());
  ['totalTime','dual','solo','night','xc'].forEach(k=>{if(body[k]==='') delete body[k]; else body[k]=Number(body[k]);});
  const r=await fetch('/api/cockpit/entries',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  const m=document.getElementById('saveMsg');
  if(!r.ok){m.textContent=j.error||'Save failed';return;}
  m.textContent='Saved'; location.reload();
});
document.querySelectorAll('[data-del]').forEach(b=>b.addEventListener('click',async()=>{
  if(!confirm('Delete this flight?'))return;
  const r=await fetch('/api/cockpit/entries/'+encodeURIComponent(b.dataset.del),{method:'DELETE'});
  if(r.ok) location.reload(); else alert('Delete failed');
}));`;

  return (
    shellWith(LOGBOOK_CSS, { title: 'Logbook', active: 'logbook', demo, escapeHtml: esc, user, timeZone: settings?.timeZone }) +
    `<section class="glass sp">
  <div class="lb-head">
    <div><div class="eyebrow">Logbook</div><h1>Flight entries</h1></div>
    <div class="mono dim lb-tot">
      <span>TOTAL <b class="c">${tot.total}</b></span>
      <span>DUAL <b>${tot.dual}</b></span>
      <span>SOLO <b>${tot.solo}</b></span>
      <span>NIGHT <b>${tot.night}</b></span>
      <span>FLIGHTS <b>${tot.count}</b></span>
      <a class="btn sm" href="/cockpit/import${q}" data-import-link title="Import flights from a ForeFlight or spreadsheet CSV (preview first, saved unsigned)">Import CSV →</a>
      <a class="btn sm" href="/ramp/" data-ramp-link title="Log flights with no signal; they sync later as unsigned entries">Ramp Mode →</a>
      <a class="btn sm" href="/cockpit/handoff${q}" data-handoff-link title="Student transition packet for a new school or club">Club Switch Packet →</a>
    </div>
  </div>
  <div class="lb-wrap">
  <table class="grid lb">
    <thead><tr><th>Date</th><th>Route</th><th>A/C</th><th>Total</th><th>Dual</th><th>Solo</th><th>Night</th><th>Remarks</th><th></th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  </div>
  ${form}
  <p class="dim note">Entries feed Dashboard readiness, timeline, and ACS progress. <a href="/cockpit${q}">Back to Dashboard</a></p>
</section>` +
    shellEnd(script)
  );
}

// ───────────────────────────── Training ─────────────────────────────

const TRAINING_CSS = `${SP_CSS}
.tr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.tr-card{display:flex;flex-direction:column;gap:8px;padding:14px;background:rgba(0,0,0,.22);min-width:0}
.tr-top{display:flex;justify-content:space-between;gap:8px}
.tr-title{font-size:15px;font-weight:600;margin:2px 0 0}
.tr-tags{display:flex;flex-wrap:wrap;gap:4px}
.tr-acts{display:flex;gap:8px;margin-top:auto;padding-top:6px}
.tr-acts .btn{flex:1 1 0;min-width:0}
.tr-card.active{border-color:rgba(251,191,36,.45)}
@media(max-width:640px){.tr-grid{grid-template-columns:minmax(0,1fr)}}`;

const STATUS_LABEL = { done: 'COMPLETE', active: 'THIS WEEK', next: 'UP NEXT', queued: 'QUEUED' };
const STATUS_PILL = { done: 'ok', active: 'warn', next: 'dim', queued: 'dim' };

export function renderTrainingPage(esc, { demo = false, cr = null, briefing = null, user = null, settings = null } = {}) {
  const focus = briefing?.focus || [];
  const q = demoQ(demo, user);
  const cards = SYLLABUS.map((l) => `<article class="glass tr-card ${esc(l.status)}" data-lesson="${esc(l.slug)}">
      <div class="tr-top"><span class="mono c">${esc(l.n)}</span><span class="pill ${STATUS_PILL[l.status] || 'dim'}">${STATUS_LABEL[l.status] || 'QUEUED'}</span></div>
      <h2 class="tr-title">${esc(l.title)}</h2>
      <div class="tr-tags">${l.tags.map((t) => `<span class="pill dim">${esc(t)}</span>`).join('')}</div>
      <div class="tr-acts">
        <a class="btn sm" data-brief href="${esc(lessonHref('brief', l.slug, q))}" aria-label="Brief for lesson ${esc(l.n)}: ${esc(l.title)}">Brief →</a>
        <a class="btn sm ghost" data-debrief href="${esc(lessonHref('debrief', l.slug, q))}" aria-label="Debrief for lesson ${esc(l.n)}: ${esc(l.title)}">Debrief →</a>
      </div>
    </article>`).join('');

  return (
    shellWith(TRAINING_CSS, { title: 'Training', active: 'training', demo, escapeHtml: esc, user, timeZone: settings?.timeZone }) +
    `<section class="glass sp">
  <div class="eyebrow">Training syllabus</div>
  <h1>Lesson plan</h1>
  <p class="dim lead">Suggested sequence for Private ASEL. Brief a lesson before you fly it and debrief it after. Next focus from your ACS: ${
    focus.length ? focus.map((f) => esc(f.text)).join(', ') : 'log flights to personalize'
  }.</p>
  <div class="tr-grid">${cards}</div>
</section>` +
    shellEnd()
  );
}

// ───────────────────────────── ACS ─────────────────────────────

const ACS_CSS = `${SP_CSS}
.ax-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:4px 0 12px}
.ax-stat{border:1px solid var(--line);border-radius:12px;padding:8px 10px;background:rgba(0,0,0,.22)}
.ax-stat b{display:block;font:800 22px/1.1 var(--mono)}.ax-stat b+span{font:600 9px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}
.ax-stat.p b{color:var(--gr)}.ax-stat.i b{color:var(--am)}.ax-stat.s b{color:var(--cy)}
.ax-legend{margin-bottom:14px;padding:10px 12px;border:1px dashed var(--line);border-radius:12px;font-size:12px;line-height:1.55}
.ax-legend b{color:var(--txt)}
.ax-msg{min-height:1.3em;margin-bottom:6px;font:600 12px var(--mono);color:var(--am)}
.ax-area{padding:14px;margin-bottom:12px;background:rgba(0,0,0,.2)}
.ax-ah{display:flex;justify-content:space-between;align-items:baseline;gap:8px 12px;flex-wrap:wrap;margin-bottom:6px}
.ax-an{font:600 11px var(--mono);color:var(--dim);white-space:nowrap}.ax-an b{color:var(--gr)}
.ax-row{display:grid;grid-template-columns:76px minmax(0,1fr) auto;align-items:center;gap:6px 12px;padding:8px 0;border-top:1px solid rgba(255,255,255,.05)}
.ax-id{white-space:nowrap}
.ax-t{min-width:0;overflow-wrap:anywhere}
.ax-seg{display:inline-grid;grid-template-columns:repeat(3,auto);border:1px solid #26314a;border-radius:999px;overflow:hidden;background:rgba(3,6,15,.7)}
.ax-opt{appearance:none;border:0;background:transparent;color:var(--dim);font:700 9px var(--mono);letter-spacing:.1em;text-transform:uppercase;padding:7px 12px;cursor:pointer;white-space:nowrap;border-left:1px solid #26314a}
.ax-opt:first-child{border-left:0}
.ax-opt:hover:not(:disabled){color:var(--txt);background:rgba(255,255,255,.05)}
.ax-opt:focus-visible{outline:2px solid var(--cy);outline-offset:-2px}
.ax-opt:disabled{cursor:default}
.ax-opt.on{color:#031018}
.ax-opt.on.s-not_started{background:#64748b;color:#f1f5f9}.ax-opt.on.s-introduced{background:var(--am)}.ax-opt.on.s-proficient{background:var(--gr)}
@media(max-width:640px){.ax-sum{grid-template-columns:repeat(2,minmax(0,1fr))}.ax-area{padding:12px 10px}
 .ax-row{grid-template-columns:auto minmax(0,1fr);gap:4px 10px;padding:10px 0}.ax-seg{grid-column:1/-1;display:grid;width:100%}.ax-opt{padding:9px 4px;text-align:center}}`;

const ACS_LABEL = { not_started: 'Not started', introduced: 'Introduced', proficient: 'Proficient' };

export function renderAcsPage(esc, { demo = false, cr = null, user = null, settings = null } = {}) {
  const areas = (cr?.acs?.areas || []).filter((a) => a.tasks.length);
  const counts = cr?.acs?.counts || {};
  const prof = counts.proficient || 0, intro = counts.introduced || 0, none = counts.not_started || 0;
  const total = cr?.acs?.total ?? prof + intro + none;
  const dis = demo ? ' disabled' : '';
  const html = areas
    .map((a) => {
      const pr = a.tasks.filter((t) => t.status === 'proficient').length;
      const inn = a.tasks.filter((t) => t.status === 'introduced').length;
      const tasks = a.tasks
        .map(
          (t) => `<div class="ax-row">
        <span class="ax-id mono dim">${esc(t.id)}</span>
        <span class="ax-t">${esc(t.title)}</span>
        <div class="ax-seg" role="group" aria-label="Status for ${esc(t.id)} ${esc(t.title)}" data-task="${esc(t.id)}">${ACS_STATUSES.map(
            (s) => `<button type="button" class="ax-opt s-${s}${s === t.status ? ' on' : ''}" data-status="${s}" aria-pressed="${s === t.status}"${dis}>${ACS_LABEL[s]}</button>`
          ).join('')}</div>
      </div>`
        )
        .join('');
      return `<div class="glass ax-area" data-area="${esc(a.area)}">
      <div class="ax-ah">
        <div><span class="mono c">Area ${esc(a.area)}</span> · ${esc(a.title)}</div>
        <span class="ax-an"><b data-pr>${pr}</b>/${a.tasks.length} proficient · <span data-in>${inn}</span> introduced</span>
      </div>${tasks}</div>`;
    })
    .join('');

  const started = prof + intro;
  return (
    shellWith(ACS_CSS, { title: 'ACS', active: 'acs', demo, escapeHtml: esc, user, timeZone: settings?.timeZone }) +
    `<section class="glass sp" id="acsPage" data-total="${total}">
  <div class="eyebrow">${esc(cr?.acs?.standard || 'FAA-S-ACS-6C')}${demo ? ' · SAMPLE (read-only)' : ''}</div>
  <h1>Airman Certification Standards</h1>
  <div class="ax-sum" aria-label="ACS task counts">
    <div class="ax-stat p"><b data-sum="proficient">${prof}</b><span>Proficient</span></div>
    <div class="ax-stat i"><b data-sum="introduced">${intro}</b><span>Introduced</span></div>
    <div class="ax-stat"><b data-sum="not_started">${none}</b><span>Not started</span></div>
    <div class="ax-stat s"><b><span data-sum="started">${started}</span>/${total}</b><span>Started</span></div>
  </div>
  <p class="ax-legend dim"><b>Proficient</b> means you and your CFI agree you meet the ACS standard for the task. <b>Introduced</b> means you have started it but are not there yet. Each area shows <b>proficient / tasks in that area</b> (for example 0/8 means none of its 8 tasks are proficient yet). The Dashboard’s “ACS Tasks” bar counts every task you have <b>started</b> (proficient + introduced) out of all ${total}, so it reads ${started}/${total} here.</p>
  <div class="ax-msg" id="axMsg" role="status" aria-live="polite"></div>
  ${html || '<p class="dim">No ACS data.</p>'}
</section>
<script type="module" src="/js/acs-status.js"></script>` +
    shellEnd()
  );
}

export function renderResourcesPage(esc, { demo = false, user = null, settings = null } = {}) {
  const links = [
    { title: 'Private Pilot ACS (FAA-S-ACS-6C)', href: 'https://www.faa.gov/training_testing/testing/acs', note: 'Airman Certification Standards' },
    { title: 'Pilot’s Handbook of Aeronautical Knowledge (PHAK)', href: 'https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/phak', note: 'FAA-H-8083-25' },
    { title: 'Airplane Flying Handbook (AFH)', href: 'https://www.faa.gov/regulations_policies/handbooks_manuals/aviation/airplane_handbook', note: 'FAA-H-8083-3' },
    { title: 'Aeronautical Information Manual (AIM)', href: 'https://www.faa.gov/air_traffic/publications/atpubs/aim_html/', note: 'Procedures & phraseology' },
    { title: '14 CFR Part 61 — Certification', href: 'https://www.ecfr.gov/current/title-14/chapter-I/subchapter-D/part-61', note: '§61.109 aeronautical experience' },
    { title: 'aviationweather.gov', href: 'https://aviationweather.gov/', note: 'METAR / TAF / GFA' },
    { title: 'Chart Supplement (your airport)', href: 'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dafd/', note: 'Airport remarks, frequencies & procedures' },
  ];
  const cards = links
    .map(
      (l) => `<a class="glass" href="${esc(l.href)}" target="_blank" rel="noopener" style="display:block;padding:16px;background:rgba(0,0,0,.22)">
      <div style="font-weight:650;color:var(--txt)">${esc(l.title)} ↗</div>
      <div class="dim" style="margin-top:4px;font-size:12px">${esc(l.note)}</div>
    </a>`
    )
    .join('');
  return (
    shellStart({ title: 'Resources', active: 'resources', demo, escapeHtml: esc, user, timeZone: settings?.timeZone }) +
    `<section class="glass" style="padding:20px">
  <div class="eyebrow">Resources</div>
  <h1 style="font-size:26px;margin:6px 0 14px">FAA references</h1>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${cards}</div>
</section>` +
    shellEnd()
  );
}
