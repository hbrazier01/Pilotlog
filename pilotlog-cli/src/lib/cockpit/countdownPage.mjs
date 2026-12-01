/**
 * Checkride Countdown page (spike): instrument-panel layout.
 *   - T-minus clock + deadline tape (target finish → written expiry "bingo")
 *   - steam-gauge panel for §61.109(a) hour minimums (needle, green arc at requirement)
 *   - annunciator panel for event/count items (green = met, amber = needs details, dark = open)
 *   - magenta-line route for club stage checks → checkride
 *   - pace VSI: required vs. recent hr/wk + EICAS-style status line
 */
import { shellStart, shellEnd } from './chrome.mjs';

const SWEEP = 270, START = -135;
const polar = (cx, cy, r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

/** Round gauge: requirement sits at 80% of the sweep, green arc beyond it. */
export function gaugeSvg(item, esc) {
  const max = item.required * 1.25;
  const ang = (v) => START + (Math.min(v, max) / max) * SWEEP;
  const reqA = ang(item.required);
  const needle = ang(item.actual);
  const ticks = [];
  const step = item.required >= 20 ? 5 : item.required >= 10 ? 2 : 0.5;
  for (let v = 0; v <= max + 1e-9; v += step) {
    const major = Math.abs(v / (step * 2) - Math.round(v / (step * 2))) < 1e-9;
    const [x0, y0] = polar(60, 60, 50, ang(v)), [x1, y1] = polar(60, 60, major ? 41 : 45, ang(v));
    ticks.push(`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="#cfd8e6" stroke-width="${major ? 1.6 : 0.8}" opacity="${major ? 0.9 : 0.5}"/>`);
  }
  const [nx, ny] = polar(60, 60, 40, needle);
  const met = item.met;
  return `<svg viewBox="0 0 120 120" class="gsvg" role="img" aria-label="${esc(item.label)}: ${item.actual} of ${item.required} hours">
  <circle cx="60" cy="60" r="57" fill="url(#bezel)" stroke="#1d2a44" stroke-width="2"/>
  <circle cx="60" cy="60" r="52" fill="#050912"/>
  <path d="${arc(60, 60, 50, START, reqA)}" stroke="#fbbf24" stroke-opacity=".35" stroke-width="4" fill="none"/>
  <path d="${arc(60, 60, 50, reqA, START + SWEEP)}" stroke="#34f5a0" stroke-width="4" fill="none"/>
  ${ticks.join('')}
  <line x1="${polar(60, 60, 53, reqA)[0].toFixed(1)}" y1="${polar(60, 60, 53, reqA)[1].toFixed(1)}" x2="${polar(60, 60, 38, reqA)[0].toFixed(1)}" y2="${polar(60, 60, 38, reqA)[1].toFixed(1)}" stroke="#f472d0" stroke-width="2.4"/>
  <line x1="60" y1="60" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${met ? '#34f5a0' : '#f8fafc'}" stroke-width="2.6" stroke-linecap="round" class="needle"/>
  <circle cx="60" cy="60" r="5" fill="#0b1324" stroke="#7d8aa5"/>
  <text x="60" y="44" text-anchor="middle" class="gl">${esc(item.short)}</text>
  <text x="60" y="84" text-anchor="middle" class="gv ${met ? 'met' : ''}">${item.actual}</text>
  <text x="60" y="96" text-anchor="middle" class="gr">/ ${item.required} HRS</text>
</svg>`;
}

const SHORT = {
  totalTime: 'TOTAL', dualReceived: 'DUAL', soloTime: 'SOLO', dualXC: 'DUAL XC', nightTraining: 'NIGHT',
  instrument: 'INSTR', checkridePrep: 'PREP', soloXC: 'SOLO XC',
};
const ANN = {
  nightXC: 'NIGHT XC >100NM', nightTakeoffs: 'NIGHT T/O', nightFullStops: 'NIGHT LDG', longSoloXC: 'LONG SOLO XC', soloTowerOps: 'TWR SOLO OPS',
};

function vsiSvg(required, recent) {
  const max = Math.max(4, Math.ceil(Math.max(required, recent) + 1));
  const ang = (v) => -120 + (Math.min(v, max) / max) * 240;
  const ticks = [];
  for (let v = 0; v <= max; v++) {
    const [x0, y0] = polar(80, 80, 66, ang(v)), [x1, y1] = polar(80, 80, 56, ang(v));
    const [tx, ty] = polar(80, 80, 46, ang(v));
    ticks.push(`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="#cfd8e6" stroke-width="1.4"/><text x="${tx.toFixed(1)}" y="${(ty + 3).toFixed(1)}" text-anchor="middle" class="vt">${v}</text>`);
  }
  const bug = polar(80, 80, 70, ang(required));
  const [nx, ny] = polar(80, 80, 58, ang(recent));
  return `<svg viewBox="0 0 160 160" class="vsi" role="img" aria-label="Required ${required} hr/wk, recent ${recent} hr/wk">
  <circle cx="80" cy="80" r="77" fill="url(#bezel)" stroke="#1d2a44" stroke-width="2"/><circle cx="80" cy="80" r="72" fill="#050912"/>
  <path d="${arc(80, 80, 66, ang(required), 120)}" stroke="#34f5a0" stroke-width="5" fill="none" opacity=".8"/>
  <path d="${arc(80, 80, 66, -120, ang(required))}" stroke="#fbbf24" stroke-width="5" fill="none" opacity=".35"/>
  ${ticks.join('')}
  <path d="M${bug[0].toFixed(1)} ${bug[1].toFixed(1)} l-6 -6 h12 z" fill="#f472d0" transform="rotate(${ang(required) + 180} ${bug[0].toFixed(1)} ${bug[1].toFixed(1)})"/>
  <text x="80" y="112" text-anchor="middle" class="gl">HR / WEEK</text>
  <text x="80" y="128" text-anchor="middle" class="vt" style="fill:#f472d0">◆ NEED ${required}</text>
  <line x1="80" y1="80" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#f8fafc" stroke-width="3" stroke-linecap="round" class="needle"/>
  <circle cx="80" cy="80" r="6" fill="#0b1324" stroke="#7d8aa5"/>
</svg>`;
}

function fmtDate(iso) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).toUpperCase();
}

/** Client: PUT /api/cockpit/countdown (same-origin, session cookie), then reload. Student id never sent. */
export function countdownScript() {
  return `(function(){var root=document.getElementById('cd');if(!root||root.dataset.editable!=='1')return;
var msg=document.getElementById('cd-msg');
function save(patch){msg.textContent='Saving…';fetch('/api/cockpit/countdown',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(patch)})
.then(function(r){return r.json().catch(function(){return{};}).then(function(j){if(!r.ok)throw new Error(j.error||('HTTP '+r.status));location.reload();});})
.catch(function(e){msg.textContent='Not saved: '+e.message;});}
function today(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
root.querySelectorAll('[data-stage]').forEach(function(b){b.addEventListener('click',function(){var done=b.dataset.done!=='true';var p={};p[b.dataset.stage]={done:done,date:done?today():null};save({stageChecks:p});});});
root.querySelectorAll('[data-manual]').forEach(function(c){c.addEventListener('change',function(){var p={};p[c.dataset.manual]=c.checked;save({manual:p});});});
var f=document.getElementById('cd-dates');if(f)f.addEventListener('submit',function(e){e.preventDefault();save({targetFinish:f.targetFinish.value||null,writtenExpires:f.writtenExpires.value||null,writtenExpiresExact:f.writtenExpiresExact.checked});});})();`;
}

export function countdownCss() {
  return `
.cd-mode{margin:-4px 0 10px}
.wp-btn{background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:4px 0;border-radius:10px}
.wp-btn:hover .dia,.wp-btn:focus-visible .dia{box-shadow:0 0 16px rgba(244,114,208,.7)}
.wp-btn:focus-visible{outline:2px solid var(--cy);outline-offset:2px}
.chk .cbx{flex:none;width:16px;height:16px;margin-top:2px;accent-color:#34f5a0;padding:0}
label.chk{cursor:pointer}
.cd-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:14px}
.cd-form label{display:flex;flex-direction:column;gap:4px;font:600 9px var(--mono);letter-spacing:.1em;color:var(--dim);text-transform:uppercase;flex:1 1 140px}
.cd-form label.inl{flex-direction:row;align-items:center;gap:6px;flex:1 1 100%;text-transform:none;letter-spacing:.02em;font-size:11px}
.cd-form label.inl input{width:auto}
.cd-head{display:flex;flex-wrap:wrap;gap:16px;align-items:stretch;margin-bottom:16px}
.tminus{flex:1 1 340px;padding:18px 20px;position:relative;overflow:hidden}
.tminus:after{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;border:1px dashed rgba(244,114,208,.25)}
.tminus h1{font:700 13px var(--mono);letter-spacing:.28em;color:var(--cy);margin:6px 0 10px}
.seg{font:700 64px/1 var(--mono);letter-spacing:.04em;color:#ff9f43;text-shadow:0 0 18px rgba(255,159,67,.45);font-variant-numeric:tabular-nums}
.seg small{font-size:14px;letter-spacing:.2em;color:var(--dim);margin-left:8px;text-shadow:none}
.tminus .sub{font:600 11px var(--mono);letter-spacing:.12em;color:var(--dim);margin-top:8px}
.eicas{flex:1 1 380px;padding:16px 18px;display:flex;gap:14px;align-items:center}
.eicas .msgs{flex:1;min-width:0}
.msg{font:700 15px var(--mono);letter-spacing:.1em;padding:6px 10px;border-radius:6px;margin-bottom:8px;display:inline-block}
.msg.behind{color:#fbbf24;background:rgba(251,191,36,.1);box-shadow:inset 0 0 0 1px rgba(251,191,36,.5)}
.msg.on-pace,.msg.done{color:#34f5a0;background:rgba(52,245,160,.1);box-shadow:inset 0 0 0 1px rgba(52,245,160,.5)}
.msg.overdue{color:#fb7185;background:rgba(251,113,133,.1);box-shadow:inset 0 0 0 1px rgba(251,113,133,.5)}
.eicas p{font-size:13px;color:#c7d2e4;max-width:52ch}
.split{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.split span{font:600 10px var(--mono);letter-spacing:.1em;padding:4px 8px;border-radius:6px;background:rgba(255,255,255,.04);border:1px solid var(--line)}
.vsi{width:150px;height:150px;flex:none}
.panel{padding:16px 18px 18px;margin-bottom:16px;background:linear-gradient(180deg,rgba(20,28,46,.85),rgba(8,12,22,.85));position:relative}
.panel .screw{position:absolute;width:8px;height:8px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#6b7a96,#1b2335);box-shadow:0 0 0 1px #0a0f1a}
.panel .s1{left:8px;top:8px}.panel .s2{right:8px;top:8px}.panel .s3{left:8px;bottom:8px}.panel .s4{right:8px;bottom:8px}
.ph{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:12px;flex-wrap:wrap}
.ph b{font:700 11px var(--mono);letter-spacing:.24em;color:var(--txt)}
.gauges{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.gauge{text-align:center}
.gsvg{width:100%;max-width:170px;filter:drop-shadow(0 8px 14px rgba(0,0,0,.6))}
.gl{font:700 8px var(--mono);letter-spacing:.16em;fill:#7d8aa5;paint-order:stroke;stroke:#050912;stroke-width:3px}
.gv{font:700 20px var(--mono);fill:#f8fafc;paint-order:stroke;stroke:#050912;stroke-width:5px;stroke-linejoin:round}.gv.met{fill:#34f5a0}
.gr{font:600 7px var(--mono);letter-spacing:.1em;fill:#7d8aa5;paint-order:stroke;stroke:#050912;stroke-width:3px}
.vt{font:600 8px var(--mono);fill:#cfd8e6}
.gnote{font:600 9px var(--mono);letter-spacing:.06em;color:var(--dim);margin-top:2px;min-height:12px}
.gnote.left{color:var(--am)}
.ann{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.lamp{border-radius:6px;padding:10px 8px;text-align:center;font:700 10px/1.2 var(--mono);letter-spacing:.1em;border:1px solid #1f2a40;background:#070b14;color:#3a4660;min-height:62px;display:flex;flex-direction:column;justify-content:center;gap:4px}
.lamp .v{font-size:12px;letter-spacing:.04em}
.lamp.met{color:#062a1c;background:linear-gradient(180deg,#5dfbb8,#21c97f);border-color:#34f5a0;box-shadow:0 0 18px rgba(52,245,160,.35)}
.lamp.needs-details{color:#1a1200;background:linear-gradient(180deg,#fcd34d,#f59e0b);border-color:#fbbf24;box-shadow:0 0 18px rgba(251,191,36,.35)}
.lamp.open{color:#9aa7c0;box-shadow:inset 0 0 0 1px rgba(255,255,255,.04)}
.lamp.manual{border-style:dashed;border-color:#3a4660;color:#9aa7c0}.lamp.manual.done{color:#062a1c;background:linear-gradient(180deg,#5dfbb8,#21c97f);border-style:solid}
.ann-legend{display:flex;gap:12px;flex-wrap:wrap;font:600 9px var(--mono);letter-spacing:.1em;color:var(--dim);margin-top:10px}
.ann-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.route{display:flex;align-items:center;gap:0;margin:8px 0 4px;padding-bottom:4px}
.wp{flex:0 1 104px;min-width:56px;text-align:center}
.wp .dia{width:22px;height:22px;margin:0 auto 6px;transform:rotate(45deg);border:2px solid #f472d0;background:#0b0f1a}
.wp.done .dia{background:#f472d0;box-shadow:0 0 14px rgba(244,114,208,.6)}
.wp.goal .dia{border-color:#22d3ee;border-radius:50%;transform:none;width:26px;height:26px}
.wp b{font:700 10px var(--mono);letter-spacing:.14em;display:block}
.wp span{font:600 9px var(--mono);color:var(--dim)}
.leg{flex:1 1 14px;height:0;border-top:3px solid #f472d0;opacity:.85;margin-bottom:28px;min-width:8px}
.leg.dash{border-top-style:dashed;opacity:.5}
.tape{position:relative;height:100px;margin:10px 6px 4px}
.tape .bar{position:absolute;left:0;right:0;top:30px;height:10px;border-radius:5px;background:linear-gradient(90deg,#22d3ee 0,#34f5a0 var(--tgt),#fbbf24 var(--tgt),#fb7185 100%);opacity:.75}
.tape .mk{position:absolute;top:0;transform:translateX(-50%);text-align:center;font:700 9px/1.25 var(--mono);letter-spacing:.08em;white-space:nowrap}
.tape .mk:after{content:"";display:block;width:2px;height:22px;background:currentColor;margin:4px auto 0}
.tape .mk.now{color:#e6edf7}.tape .mk.tgt{color:#34f5a0}.tape .mk.bingo{color:#fb7185;transform:translateX(-100%);text-align:right;top:46px}.tape .mk.bingo:after{display:none}
.tape .cap{position:absolute;top:82px;font:600 9px var(--mono);color:var(--dim);letter-spacing:.06em}
.two{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:16px;align-items:start}.two>*{min-width:0}.cd-head>*{min-width:0}
.notes{font-size:12px;color:#aab6cc;line-height:1.55}
.notes li{margin:0 0 6px 16px}
.chk{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:12px}
.chk .box{flex:none;width:16px;height:16px;border:1.5px dashed #7d8aa5;border-radius:3px;margin-top:2px}
.chk.done .box{background:var(--gr);border:0}
.chk small{display:block;color:var(--dim);font:600 9px var(--mono);letter-spacing:.06em;margin-top:2px}
@media(max-width:900px){.gauges{grid-template-columns:repeat(2,minmax(0,1fr))}.ann{grid-template-columns:repeat(2,minmax(0,1fr))}.ann .lamp:last-child{grid-column:1/-1}.two{grid-template-columns:minmax(0,1fr)}}
@media(max-width:520px){.seg{font-size:52px}.eicas{flex-direction:column-reverse;align-items:flex-start}.vsi{width:130px;height:130px;align-self:center}.wp{min-width:50px}.wp b{font-size:8px;letter-spacing:.08em}.wp span{font-size:8px}.leg{flex:1 1 8px;min-width:8px}}
@media(prefers-reduced-motion:no-preference){.needle{transform-origin:center;animation:sweep 1.1s cubic-bezier(.2,.8,.2,1)}@keyframes sweep{from{opacity:.2}}}`;
}

export function renderCountdownPage(esc, { cd, demo = false, user = null, settings = null, editable = false } = {}) {
  const p = cd.pacing, d = cd.deadlines, mins = cd.minimums;
  const gaugeKeys = ['totalTime', 'dualReceived', 'soloTime', 'dualXC', 'nightTraining', 'instrument', 'checkridePrep', 'soloXC'];
  const gauges = gaugeKeys.map((k) => {
    const it = { ...mins.byKey[k], short: SHORT[k] };
    const note = it.met ? 'MET' : `${it.deficit} HR TO GO`;
    return `<div class="gauge">${gaugeSvg(it, esc)}<div class="gnote ${it.met ? 'ok' : 'left'}">${esc(note)}</div></div>`;
  }).join('');
  const lamps = Object.keys(ANN).map((k) => {
    const it = mins.byKey[k];
    const v = it.kind === 'event' ? (it.met ? 'DONE' : it.status === 'needs-details' ? 'LOG DETAILS' : 'NOT FLOWN') : `${it.actual}/${it.required}`;
    return `<div class="lamp ${it.status}" title="${esc(it.regulation + (it.note ? ' — ' + it.note : ''))}">${esc(ANN[k])}<span class="v">${esc(v)}</span></div>`;
  }).join('');
  const manualLamps = cd.manual.map((m) => editable
    ? `<label class="chk ${m.done ? 'done' : ''}"><input type="checkbox" class="cbx" data-manual="${esc(m.key)}"${m.done ? ' checked' : ''}><div>${esc(m.label)}<small>${esc(m.regulation)} · ${esc(m.why)}</small></div></label>`
    : `<div class="chk ${m.done ? 'done' : ''}"><span class="box"></span><div>${esc(m.label)}<small>${esc(m.regulation)} · ${esc(m.why)}</small></div></div>`).join('');

  const stages = cd.stageChecks.items;
  const route = [
    `<div class="wp done"><div class="dia"></div><b>NOW</b><span>${esc(String(mins.loggedHours))} HRS</span></div>`,
    ...stages.map((s) => {
      const inner = `<div class="dia"></div><b>${esc(s.label.replace(/ check$/i, '').toUpperCase())}</b><span>${s.done ? esc(s.date || 'DONE') : editable ? 'TAP IF PASSED' : 'PENDING'}</span>`;
      return `<div class="leg ${s.done ? '' : 'dash'}"></div>` + (editable
        ? `<button type="button" class="wp wp-btn ${s.done ? 'done' : ''}" data-stage="${esc(s.key)}" data-done="${s.done ? 'true' : 'false'}" aria-pressed="${s.done}" title="${s.done ? 'Mark not passed' : 'Mark passed today'}">${inner}</button>`
        : `<div class="wp ${s.done ? 'done' : ''}">${inner}</div>`);
    }),
    `<div class="leg dash"></div><div class="wp goal"><div class="dia"></div><b>CHECKRIDE</b><span>${esc(fmtDate(d.targetFinish.date))}</span></div>`,
  ].join('');

  // Deadline tape: today → written expiry, target marked.
  const span = Math.max(1, d.writtenExpires.days);
  const tgtPct = Math.max(0, Math.min(100, (d.targetFinish.days / span) * 100));

  const simNote = mins.sim.logged
    ? `${mins.sim.logged} hr of sim logged; ${mins.sim.credited} hr credited toward total and dual (cap ${mins.sim.cap} hr, §61.109(k)(1)).${mins.sim.uncredited ? ` ${mins.sim.uncredited} hr is logged but not creditable.` : ''} Sim time never counts toward the cross-country, night, instrument, prep or solo items — those say “in a single-engine airplane.”`
    : 'No sim time logged.';

  const mode = editable ? '<span class="ok">Saved to your account</span>' : demo ? '<span class="mg">SAMPLE data</span> · sign in to save stage checks and dates' : 'Read-only · sign in to save stage checks and dates';
  const body = `<div id="cd" data-editable="${editable ? '1' : '0'}">
<div class="cd-mode eyebrow">${mode} <span id="cd-msg" class="am" role="status" aria-live="polite"></span></div>
<svg width="0" height="0" style="position:absolute"><defs><radialGradient id="bezel" cx="40%" cy="30%"><stop offset="0" stop-color="#3a4762"/><stop offset="1" stop-color="#0c1220"/></radialGradient></defs></svg>
<section class="cd-head">
  <div class="glass tminus">
    <div class="eyebrow">${cd.club ? esc(cd.club) + " · " : ""}PPL ASEL · 14 CFR §61.109(a)</div>
    <h1>CHECKRIDE COUNTDOWN</h1>
    <div class="seg">T−${esc(String(d.targetFinish.days))}<small>DAYS</small></div>
    <div class="sub">TARGET ${esc(fmtDate(d.targetFinish.date))} · ${esc(String(p.weeksLeft))} WKS · ${mins.metCount}/${mins.totalCount} MINIMUMS MET</div>
    <div class="sub">LAST FLIGHT ${p.lastFlight ? esc(fmtDate(p.lastFlight)) + ` · ${p.daysSinceLast} DAYS AGO` : '—'}</div>
  </div>
  <div class="glass eicas">
    <div class="msgs">
      <div class="eyebrow" style="margin-bottom:8px">Pace advisory</div>
      <div class="msg ${esc(p.status)}">${esc(p.headline)}</div>
      <p>${esc(p.message)}</p>
      <div class="split"><span class="c">DUAL ${esc(String(p.dualPerWeek))}/WK</span><span class="mg">SOLO ${esc(String(p.soloPerWeek))}/WK</span><span>${esc(String(cd.remaining.total))} HRS LEFT</span></div>
    </div>
    ${vsiSvg(p.perWeek, p.recentPerWeek)}
  </div>
</section>

<section class="glass panel" aria-label="Hour minimums">
  <i class="screw s1"></i><i class="screw s2"></i><i class="screw s3"></i><i class="screw s4"></i>
  <div class="ph"><b>HOUR MINIMUMS</b><span class="eyebrow">Needle = logged · <span class="mg">magenta</span> = FAA minimum</span></div>
  <div class="gauges">${gauges}</div>
</section>

<section class="glass panel" aria-label="Annunciators">
  <i class="screw s1"></i><i class="screw s2"></i><i class="screw s3"></i><i class="screw s4"></i>
  <div class="ph"><b>ANNUNCIATOR PANEL</b><span class="eyebrow">Required flights &amp; landings</span></div>
  <div class="ann">${lamps}</div>
  <div class="ann-legend"><span><i style="background:#34f5a0"></i>MET</span><span><i style="background:#fbbf24"></i>LOG DETAILS (distance / stops missing)</span><span><i style="background:#1f2a40"></i>NOT YET</span></div>
</section>

<div class="two">
  <section class="glass panel" aria-label="Stage checks">
    <i class="screw s1"></i><i class="screw s2"></i><i class="screw s3"></i><i class="screw s4"></i>
    <div class="ph"><b>FLIGHT PLAN TO CHECKRIDE</b><span class="eyebrow">${cd.stageChecks.done}/${cd.stageChecks.total} stage checks · manual</span></div>
    <div class="route">${route}</div>
    <div class="ph" style="margin-top:14px"><b>DEADLINES</b><span class="eyebrow">${d.warning ? `<span class="am">${esc(d.warning)}</span>` : `${d.bufferDays}-day buffer`}</span></div>
    <div class="tape" style="--tgt:${tgtPct.toFixed(1)}%">
      <div class="bar"></div>
      <div class="mk now" style="left:0;transform:none;text-align:left">TODAY<br>${esc(fmtDate(cd.asOf))}</div>
      <div class="mk tgt" style="left:${tgtPct.toFixed(1)}%">TARGET<br>T−${d.targetFinish.days}</div>
      <div class="mk bingo" style="left:100%">WRITTEN EXPIRES<br>T−${d.writtenExpires.days}</div>
      <div class="cap" style="left:0">Written test: ${esc(d.writtenExpires.label)}</div>
    </div>
    ${editable ? `<form id="cd-dates" class="cd-form">
      <label>Target finish<input type="date" name="targetFinish" value="${esc(d.targetFinish.date)}" min="2020-01-01" max="2040-12-31"></label>
      <label>Written test expires<input type="date" name="writtenExpires" value="${esc(d.writtenExpires.date)}" min="2020-01-01" max="2040-12-31"></label>
      <label class="inl"><input type="checkbox" name="writtenExpiresExact"${d.writtenExpires.exact ? ' checked' : ''}> Exact day (from my test report)</label>
      <button class="btn sm" type="submit">Save dates</button>
    </form>` : ''}
  </section>
  <section class="glass panel" aria-label="CFI confirmations">
    <i class="screw s1"></i><i class="screw s2"></i><i class="screw s3"></i><i class="screw s4"></i>
    <div class="ph"><b>CFI CONFIRM</b><span class="eyebrow">Not provable from logbook fields</span></div>
    ${manualLamps}
    <ul class="notes" style="margin-top:12px">
      <li>${esc(simNote)}</li>
      <li>${esc(mins.byKey.checkridePrep.note)}.</li>
      <li>Pace counts aircraft hours from the last 4 weeks. Dual need sums XC + night + instrument + prep gaps; one night XC can cover two of them.</li>
      <li>These are FAA minimums, not a prediction — most students need more. Source: <a href="${esc(cd.source)}">eCFR 14 CFR 61.109</a>.</li>
    </ul>
  </section>
</div>
</div>`;

  return shellStart({ title: 'Checkride Countdown', active: 'countdown', demo, escapeHtml: esc, user, timeZone: settings?.timeZone })
    .replace('</style>', countdownCss() + '</style>') + body + shellEnd(editable ? countdownScript() : '');
}
