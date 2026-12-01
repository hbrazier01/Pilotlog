/**
 * Club Switch Helper page (GET /cockpit/handoff; /cockpit/transfer redirects here).
 *
 * A student moving to a new school/club (or adding a second club and a new aircraft type) gets a one-page
 * transition packet for the new chief pilot / CFI: hours from their own logbook, an aircraft breakdown,
 * student-checked endorsement/document and transition checklists, and a §61.109(a) snapshot. Export: print
 * (CSS @media print), copy Markdown, download Markdown / JSON / CSV.
 *
 * Checklist ticks are stored on this device only (localStorage), keyed by an opaque hash of the session student,
 * so they never leave the browser unless the student exports the packet. All client code is external
 * (/js/handoff/*.js) so the page runs under a strict CSP with no inline script.
 */
import crypto from 'node:crypto';
import { renderNav, chromeCss, demoQ } from '../cockpit/chrome.mjs';
import { TRANSITION_ITEMS, DOC_ITEMS } from '../../../../public/js/handoff/packet.js';
import { FAVICON_LINKS } from '../cockpit/favicon.mjs';

export const HANDOFF_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

export const HANDOFF_HEADERS = Object.freeze({
  'Content-Security-Policy': HANDOFF_CSP,
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
});

/** Opaque per-student device-storage scope: never the raw id. 'sample' when signed out, 'local' in legacy mode. */
export function storageScope(ctx = {}) {
  const account = ctx.user?.account;
  if (ctx.demo || (account && !account.signedIn)) return 'sample';
  if (account?.studentId) return 's' + crypto.createHash('sha256').update('pilotlog.handoff:' + account.studentId).digest('hex').slice(0, 20);
  return 'local';
}

/** JSON for a <script type="application/json"> island: '<' escaped so no data can close the tag. */
export function jsonIsland(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const h1 = (v) => (Number(v) || 0).toFixed(1);

export function handoffCss() {
  return `
.ho-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-end;flex-wrap:wrap;padding:20px 22px;margin-bottom:14px;position:relative;overflow:hidden}
.ho-head:after{content:"";position:absolute;right:-40px;top:-40px;width:220px;height:220px;border-radius:50%;border:1px dashed rgba(34,211,238,.25);box-shadow:0 0 0 30px rgba(34,211,238,.03),0 0 0 60px rgba(34,211,238,.02);pointer-events:none}
.ho-title{font:800 28px/1.05 var(--mono);letter-spacing:.12em;margin:6px 0 4px}
.ho-sub{max-width:68ch;color:var(--dim);font-size:13px}
.ho-to{display:grid;grid-template-columns:1fr 1fr;gap:10px;min-width:min(100%,420px)}
.ho-to label{font:600 9px var(--mono);letter-spacing:.16em;color:var(--dim);text-transform:uppercase}
.ho-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.ho-msg{font:700 11px var(--mono);color:var(--gr);min-height:1.2em;margin-top:6px}
.ho-grid{display:grid;grid-template-columns:1.1fr .9fr;gap:14px}
.ho-sec{padding:18px 18px 16px}
.ho-sec{min-width:0}
.ho-sec h2{font:800 13px var(--mono);letter-spacing:.18em;text-transform:uppercase;margin:4px 0 12px;display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}
.ho-sec h2 .num{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:rgba(34,211,238,.12);border:1px solid rgba(34,211,238,.45);color:var(--cy);font-size:11px}
.gauges{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.g{border:1px solid var(--line);border-radius:12px;padding:10px 8px;background:rgba(0,0,0,.28);text-align:center}
.g b{display:block;font:800 22px/1.1 var(--mono);color:var(--txt);font-variant-numeric:tabular-nums}
.g span{font:600 9px var(--mono);letter-spacing:.14em;color:var(--dim);text-transform:uppercase}
.g.hi b{color:var(--cy);text-shadow:0 0 14px rgba(34,211,238,.45)}
.flag{display:flex;gap:10px;align-items:flex-start;margin-top:10px;padding:9px 11px;border-radius:10px;font:600 11px/1.45 var(--mono)}
.flag.am{background:rgba(251,191,36,.08);border:1px solid rgba(251,191,36,.4);color:#fde68a}
.flag.mg{background:rgba(244,114,208,.07);border:1px solid rgba(244,114,208,.35);color:#fbcfe8}
.flag i{font-style:normal;font-weight:900}
.meta{display:flex;gap:16px;flex-wrap:wrap;margin-top:10px;font:600 11px var(--mono);color:var(--dim)}
.meta b{color:var(--txt)}
ul.chk{list-style:none;display:grid;gap:6px}
ul.chk li{display:grid;grid-template-columns:22px 1fr auto;gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.22)}
ul.chk li.on{border-color:rgba(52,245,160,.45);background:rgba(52,245,160,.06)}
ul.chk input[type=checkbox]{width:18px;height:18px;accent-color:var(--gr)}
ul.chk .lab{font-size:13px}
ul.chk .ref{display:block;font:600 9px var(--mono);letter-spacing:.08em;color:var(--dim);margin-top:2px}
ul.chk .side{display:flex;gap:6px;align-items:center}
ul.chk input[type=date],ul.chk select{width:auto;padding:5px 6px;font-size:11px}
.exp{font:700 10px var(--mono);color:var(--am);white-space:nowrap}
.verify{font:800 9px var(--mono);letter-spacing:.14em;color:var(--mg);border:1px dashed rgba(244,114,208,.5);border-radius:999px;padding:3px 8px;white-space:nowrap}
table.grid td.n,table.grid th.n{text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums}
tr.dev td{color:var(--am)}
.bar{height:6px;border-radius:3px;background:rgba(255,255,255,.07);overflow:hidden;margin-top:4px;min-width:60px}
.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--cy),var(--gr))}
tr.met td{color:var(--dim)}
.st{font:800 9px var(--mono);letter-spacing:.12em;padding:2px 7px;border-radius:999px}
.st.ok{background:var(--gr);color:#06281c}.st.need{background:rgba(251,191,36,.15);color:var(--am);border:1px solid rgba(251,191,36,.45)}
.cant{margin-top:12px;font-size:12px;color:var(--dim)}.cant li{margin:3px 0 3px 18px}
.print-only{display:none}
@media(max-width:900px){.ho-grid{grid-template-columns:minmax(0,1fr)}.gauges{grid-template-columns:repeat(3,minmax(0,1fr))}.ho-to{grid-template-columns:minmax(0,1fr)}}
@media(max-width:480px){.gauges{grid-template-columns:repeat(2,minmax(0,1fr))}.ho-title{font-size:22px}ul.chk li{grid-template-columns:22px 1fr}ul.chk .side{grid-column:2}}
@media print{
  @page{size:letter;margin:12mm}
  :root{--txt:#000;--dim:#444;--line:#999;--cy:#000;--gr:#000;--am:#000;--mg:#000}
  body{background:#fff!important;color:#000;font-size:10.5pt}
  body:before,nav.top,.signin-banner,.ho-act,.ho-msg,.no-print,.ho-head:after{display:none!important}
  .page{max-width:none;padding:0}
  .glass{background:#fff!important;border:1px solid #000;border-radius:6px;box-shadow:none;backdrop-filter:none}
  .ho-grid{grid-template-columns:1fr 1fr;gap:8px}
  .ho-sec,.ho-head{padding:10px;margin-bottom:8px;break-inside:avoid}
  .ho-title{font-size:18pt;letter-spacing:.06em}
  .g{border:1px solid #000;background:#fff}.g b{font-size:14pt;text-shadow:none}
  table.grid{font-size:9pt}table.grid td,table.grid th{padding:3px 4px;border-bottom:1px solid #bbb}
  ul.chk li{background:#fff!important;border:1px solid #999;padding:4px 6px}
  ul.chk input,ul.chk select,.ho-to input,textarea{display:none!important}
  .ho-grid,.ho-to{grid-template-columns:1fr 1fr!important}.gauges{grid-template-columns:repeat(5,1fr)!important}
  ul.chk li{grid-template-columns:18px 1fr auto!important}ul.chk .side{grid-column:auto!important}
  .print-only{display:inline!important}
  .ho-to .print-only{display:block!important;font-size:11pt;color:#000;letter-spacing:0;text-transform:none;margin-top:2px}
  #minimums,#aircraft{break-inside:auto}tr,ul.chk li{break-inside:avoid}
  ul.chk{gap:3px}ul.chk li{padding:2px 6px}ul.chk .lab{font-size:9.5pt}
  .flag{border:1px solid #000!important;background:#fff!important;color:#000!important}
  .st.ok,.st.need,.verify{background:#fff;color:#000;border:1px solid #000}
  .bar{display:none}
  a{color:#000}
}`;
}

function checklist(esc, items, { name }) {
  return `<ul class="chk" data-list="${esc(name)}">${items.map((i) => `
    <li data-item="${esc(i.id)}">
      <input type="checkbox" id="ck-${esc(i.id)}" data-check="${esc(i.id)}" aria-label="${esc(i.label)}"><span class="print-only" data-print="${esc(i.id)}">☐</span>
      <label class="lab" for="ck-${esc(i.id)}">${esc(i.label)}${i.ref ? `<span class="ref">${esc(i.ref)}</span>` : ''}</label>
      <span class="side">${i.medicalClass ? `<select data-medclass aria-label="Medical class"><option value="">Class</option><option>1st</option><option>2nd</option><option>3rd</option><option>BasicMed</option></select><span class="print-only" data-print-medclass></span>` : ''}${i.date ? `<input type="date" data-date="${esc(i.id)}" aria-label="${esc(i.date)}" title="${esc(i.date)}"><span class="print-only" data-print-date="${esc(i.id)}"></span>` : ''}${i.expires ? '<span class="exp" data-expiry></span>' : ''}</span>
    </li>`).join('')}
  </ul>`;
}

export function renderHandoffPage(esc, ctx = {}, summary) {
  const { demo = false, user = null, settings = null } = ctx;
  const signedIn = !!user?.account?.signedIn;
  const H = summary.hours, A = H.aircraft, D = H.device, M = summary.minimums;
  const q = demoQ(demo, user);
  const gauges = [
    ['Total', A.totalTime, true], ['Dual', A.dual], ['Solo', A.solo], ['PIC', A.pic], ['Night', A.night],
    ['XC', A.xc], ['Sim instr', A.simulatedInstrument], ['Day ldg', A.dayLandings, false, true], ['Night ldg', A.nightLandings, false, true], ['Flights', A.flights, false, true],
  ].map(([l, v, hi, int]) => `<div class="g${hi ? ' hi' : ''}"><b>${int ? esc(String(v)) : h1(v)}</b><span>${esc(l)}</span></div>`).join('');

  const acRows = summary.aircraft.map((a) => `<tr class="${a.device ? 'dev' : ''}">
      <td class="mono">${esc(a.aircraftId)}${a.device ? ' <span class="st need">DEVICE</span>' : ''}</td><td>${esc(a.type || '—')}</td>
      <td class="n">${h1(a.hours)}</td><td class="n">${h1(a.dual)}</td><td class="n">${h1(a.solo)}</td><td class="n">${a.landings}</td><td class="n">${a.flights}</td><td class="mono">${esc(a.lastFlown || '—')}</td></tr>`).join('')
    || '<tr><td colspan="8" class="dim">No flights logged yet.</td></tr>';

  const minRows = M.items.map((r) => {
    const ev = r.unit === 'event', u = r.unit === 'hours' ? ' hr' : '';
    const pct = ev ? (r.met ? 100 : 0) : Math.min(100, Math.round((r.logged / (r.required || 1)) * 100));
    return `<tr class="${r.met ? 'met' : ''}"><td>${esc(r.label)}<span class="ref dim mono" style="display:block;font-size:9px">${esc(r.regulation)}</span></td>
      <td class="n">${ev ? '1 flight' : esc(String(r.required)) + u}</td>
      <td class="n">${ev ? (r.met ? 'logged' : '—') : esc(String(r.logged)) + u}<div class="bar"><i style="width:${pct}%"></i></div></td>
      <td class="n">${r.met ? '<span class="st ok">MET</span>' : `<span class="st need">${ev ? 'NEEDED' : esc(String(r.remaining)) + u}</span>`}</td></tr>`;
  }).join('');

  const flags = [
    H.simDetected ? `<div class="flag am"><i>SIM</i><span>${h1(D.totalTime)} hr in ${D.flights} training-device session(s) detected by the device/SIM prefix in the aircraft column. Shown separately and left out of the aircraft totals and the §61.109(a) snapshot; your CFI decides any §61.109(k) credit.</span></div>` : '',
    `<div class="flag mg"><i>!</i><span>${esc(summary.provenance.summary)} PilotLog entries are typed in by the student (or imported) and do not carry a CFI signature. Bring the signed paper logbook.</span></div>`,
  ].join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Club Switch Helper — PilotLog</title>
${FAVICON_LINKS}
<style>${chromeCss()}${handoffCss()}</style></head><body>
<div class="page">
${renderNav(esc, { active: 'handoff', demo, user, timeZone: settings?.timeZone })}
<header class="glass ho-head">
  <div>
    <div class="eyebrow">Logbook · Club switch helper${demo ? ' · SAMPLE DATA' : ''}</div>
    <h1 class="ho-title">STUDENT TRANSITION PACKET</h1>
    <p class="ho-sub">Moving to a new school or club, or adding a second one and a new aircraft type? Hand this to your new chief pilot or CFI so nothing gets lost. Generated <span class="mono">${esc(summary.generatedDate || summary.generatedAt.slice(0, 10))}</span>${summary.homeAirport ? ` · home <span class="mono">${esc(summary.homeAirport)}</span>` : ''}.</p>
    <div class="ho-act no-print">
      <button class="btn" type="button" data-act="copy">Copy summary</button>
      <button class="btn" type="button" data-act="print">Print</button>
      <button class="btn sm ghost" type="button" data-act="md">Markdown</button>
      <button class="btn sm ghost" type="button" data-act="json">JSON</button>
      <button class="btn sm ghost" type="button" data-act="csv">CSV</button>
    </div>
    <div class="ho-msg" id="hoMsg" role="status" aria-live="polite"></div>
  </div>
  <div class="ho-to">
    <label>New club / school<input id="newClub" maxlength="80" placeholder="e.g. your new flight club"><span class="print-only mono" data-print-field="newClub"></span></label>
    <label>New aircraft type<input id="newAircraftType" maxlength="40" placeholder="e.g. PA-28-181"><span class="print-only mono" data-print-field="newAircraftType"></span></label>
  </div>
</header>

<div class="ho-grid">
<section class="glass ho-sec" id="hours">
  <h2><span class="num">1</span>Hours &amp; experience</h2>
  <div class="gauges">${gauges}</div>
  <div class="meta"><span>LAST FLIGHT <b>${esc(H.lastAircraftFlight || H.lastFlight || '—')}</b></span><span>FIRST <b>${esc(H.firstFlight || '—')}</b></span><span>ENTRIES <b>${H.flightCount}</b></span><span>UNVERIFIED <b>${H.unverifiedCount}</b></span></div>
  ${flags}
</section>

<section class="glass ho-sec" id="docs">
  <h2><span class="num">3</span>Endorsements &amp; docs <span class="verify">STUDENT-CHECKED · CFI TO VERIFY</span></h2>
  ${checklist(esc, DOC_ITEMS, { name: 'docs' })}
  <p class="dim" style="font-size:11px;margin-top:8px">Never filled in from logbook hours. Tick only what you hold; your new CFI checks the actual endorsements and certificates.</p>
</section>
</div>

<section class="glass ho-sec" id="aircraft" style="margin-top:14px">
  <h2><span class="num">2</span>Aircraft &amp; avionics</h2>
  <div style="overflow-x:auto"><table class="grid">
    <thead><tr><th>Aircraft</th><th>Type</th><th class="n">Hours</th><th class="n">Dual</th><th class="n">Solo</th><th class="n">Ldg</th><th class="n">Flts</th><th>Last flown</th></tr></thead>
    <tbody>${acRows}</tbody></table></div>
  <p class="dim" style="font-size:11px;margin:8px 0 12px">Type comes from the entry or your Settings tail number; it is never guessed from the ID.</p>
  <div class="eyebrow" style="margin-bottom:8px">Transition checklist <span class="verify">STUDENT-CHECKED</span></div>
  ${checklist(esc, TRANSITION_ITEMS, { name: 'transition' })}
</section>

<section class="glass ho-sec" id="minimums" style="margin-top:14px">
  <h2><span class="num">4</span>${esc(M.regulation)} minimums <span class="dim mono" style="font-size:11px;letter-spacing:.08em">${M.metCount}/${M.totalCount} MET · ${esc(M.basis)}</span></h2>
  <div style="overflow-x:auto"><table class="grid">
    <thead><tr><th>Requirement</th><th class="n">Required</th><th class="n">Logged</th><th class="n">Remaining</th></tr></thead>
    <tbody>${minRows}</tbody></table></div>
  <div class="cant"><b>What a logbook row can't prove</b> (CFI confirms from the signed record):<ul>${M.cannotProve.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
  <p class="dim" style="font-size:11px;margin-top:8px">Source: <a href="${esc(M.source)}" rel="noopener">eCFR 14 CFR 61.109</a>. Advisory only.</p>
</section>

<section class="glass ho-sec" id="cfi-notes" style="margin-top:14px">
  <h2><span class="num">5</span>Notes for the new CFI</h2>
  <textarea id="notes" maxlength="600" rows="3" placeholder="Anything the new CFI should know: last lesson covered, weak spots, scheduling limits."></textarea>
  <div class="print-only" data-print-field="notes" style="white-space:pre-wrap"></div>
  <p class="dim no-print" style="font-size:11px;margin-top:8px">Checklist ticks, dates and notes are saved <b>on this device only</b>${signedIn ? ' for your account' : ''} and leave it only when you copy, print or download the packet.${demo ? ' This is SAMPLE data — <a href="/signin">sign in</a> to build your own packet.' : ''} <a href="/cockpit/logbook${esc(q)}">Back to Logbook</a></p>
</section>
</div>
<script type="application/json" id="handoffData">${jsonIsland({ scope: storageScope(ctx), summary })}</script>
<script type="module" src="/js/handoff/handoff.js"></script>
</body></html>`;
}
