/**
 * Pre-Lesson Brief page: a 2-minute, mobile-first read before leaving for a lesson.
 * Layout: flight-strip header → two station panels (category annunciator, wind/runway rose,
 * density-altitude tape, decoded METAR, TAF trend tape) → ACS kneeboard cards → before-you-leave list.
 * Conditions only: no go/no-go verdict anywhere on the page.
 */
import { shellStart, shellEnd, demoQ } from '../cockpit/chrome.mjs';

const CAT_CLASS = { VFR: 'vfr', MVFR: 'mvfr', IFR: 'ifr', LIFR: 'lifr' };
const CAT_WORD = { VFR: 'Visual flight rules', MVFR: 'Marginal VFR', IFR: 'Instrument conditions', LIFR: 'Low IFR' };
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));

/** Compact route & legs strip (the old Flight Plan page, folded in). Class-only markup: strict-CSP clean. */
export function routeStrip(route, esc, { q = '' } = {}) {
  if (!route?.legs?.length) return '';
  const legs = route.legs.map((l, i) => `<li class="leg"><span class="n mono">${i + 1}</span><span class="r"><b>${esc(l.from)}</b><span class="ar" aria-hidden="true">→</span><b>${esc(l.to)}</b></span><span class="nt">${esc(l.note)}</span></li>`).join('');
  return `<section class="glass routebar" id="route" aria-label="${esc(route.title)}" data-route="${esc(route.kind)}">
    <div class="rb-h"><span class="eyebrow">${esc(route.title)}</span>${route.kind === 'local' ? `<a class="rb-sw" href="${esc(`/cockpit/brief${q}${q ? '&' : '?'}lesson=xc-prep#route`)}">Planning a cross-country? →</a>` : `<a class="rb-sw" href="${esc(`/cockpit/brief${q}#route`)}">Local flight →</a>`}</div>
    <ol class="legs">${legs}</ol>
    <p class="rb-f">${esc(route.frequencies)} ${esc(route.fuel)} ${esc(route.note)}</p>
  </section>`;
}

function briefCss() {
  return `
.brief{--vfr:#34f5a0;--mvfr:#60a5fa;--ifr:#fb7185;--lifr:#f472d0;display:grid;gap:14px}
.strip{position:relative;overflow:hidden;border-radius:22px;padding:18px 18px 16px;background:linear-gradient(135deg,rgba(8,30,52,.95),rgba(20,10,40,.9));border:1px solid rgba(34,211,238,.35);box-shadow:0 0 0 1px rgba(244,114,208,.08) inset,0 30px 80px -40px #22d3ee55}
.strip:before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 22px,rgba(34,211,238,.05) 22px 23px);pointer-events:none}
.strip:after{content:"";position:absolute;left:-30%;top:0;bottom:0;width:30%;background:linear-gradient(90deg,transparent,rgba(34,211,238,.12),transparent);animation:sweep 5s linear infinite}
@keyframes sweep{to{left:130%}}
.strip .top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;position:relative}
.strip h1{font:800 30px/1.05 -apple-system,BlinkMacSystemFont,'Inter',sans-serif;letter-spacing:-.02em;margin:6px 0 4px;background:linear-gradient(90deg,#fff,#a5f3fc 60%,#f9a8d4);-webkit-background-clip:text;background-clip:text;color:transparent}
.strip .win{font:600 13px var(--mono);color:var(--cy)}.strip .win b{color:#fff}
.strip .route{display:flex;align-items:center;gap:8px;margin-top:12px;font:700 13px var(--mono);letter-spacing:.12em;position:relative}
.strip .route .ln{flex:1;height:2px;background:linear-gradient(90deg,var(--mg),transparent 50%,var(--mg));background-size:12px 2px;background-image:repeating-linear-gradient(90deg,var(--mg) 0 6px,transparent 6px 12px);opacity:.8}
.strip .route .ap{padding:4px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(3,6,15,.5)}
.ring{flex:none;width:64px;height:64px;position:relative}.ring svg{width:64px;height:64px;transform:rotate(-90deg)}
.ring .rt{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font:800 17px/1 var(--mono);color:#fff}.ring .rt small{font:700 6px var(--mono);letter-spacing:.12em;color:var(--dim);margin-top:3px}
.ticker{display:grid;gap:4px;margin-top:12px;position:relative}
.tk{display:flex;flex-wrap:wrap;gap:4px 12px;font:600 11px var(--mono);color:#cbd5e1}
.tk b{font-weight:800;letter-spacing:.06em}.tk b.vfr{color:var(--vfr)}.tk b.mvfr{color:var(--mvfr)}.tk b.ifr{color:var(--ifr)}.tk b.lifr{color:var(--lifr)}
.routebar{padding:12px 14px 10px;border-radius:16px}
.rb-h{display:flex;justify-content:space-between;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-bottom:8px}
.rb-sw{font:600 10px var(--mono);letter-spacing:.1em;text-transform:uppercase;white-space:nowrap}
.legs{list-style:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.leg{display:grid;grid-template-columns:22px minmax(0,1fr);gap:2px 8px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:rgba(0,0,0,.22);min-width:0}
.leg .n{grid-row:1/3;display:grid;place-items:center;width:22px;height:22px;border-radius:6px;background:rgba(244,114,208,.12);border:1px solid rgba(244,114,208,.4);color:var(--mg);font-size:11px;font-weight:700}
.leg .r{font:700 12px var(--mono);display:flex;flex-wrap:wrap;gap:2px 6px;align-items:baseline;min-width:0}.leg .r .ar{color:var(--mg)}
.leg .nt{font-size:11px;color:var(--dim);line-height:1.35;overflow-wrap:anywhere}
.rb-f{margin-top:8px;font-size:11px;line-height:1.5;color:var(--dim)}
@media(max-width:720px){.legs{grid-template-columns:minmax(0,1fr)}}
.banner{border-radius:14px;padding:11px 14px;font-size:13px;border:1px solid}
.banner.warn{background:rgba(251,191,36,.08);border-color:rgba(251,191,36,.45);color:#fde68a}
.banner.sample{background:rgba(244,114,208,.08);border-color:rgba(244,114,208,.45);color:#fbcfe8}
details.tune{border-radius:16px;padding:0}
details.tune summary{list-style:none;cursor:pointer;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;font:600 11px var(--mono);letter-spacing:.14em;color:var(--dim);text-transform:uppercase}
details.tune summary::-webkit-details-marker{display:none}
details.tune summary:after{content:"▾";color:var(--cy)}details.tune[open] summary:after{content:"▴"}
details.tune form{padding:0 16px 16px;display:grid;gap:12px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{font:600 11px var(--mono);padding:7px 11px;border-radius:999px;border:1px solid #26314a;color:var(--txt);background:rgba(3,6,15,.5)}
.chip.on{border-color:var(--cy);color:var(--cy);background:rgba(34,211,238,.12);box-shadow:0 0 14px rgba(34,211,238,.2)}
.row3{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.row3 label{font:600 9px var(--mono);letter-spacing:.14em;color:var(--dim);display:grid;gap:4px}
.sec-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:6px 2px 0}
.sec-h h2{font:700 11px var(--mono);letter-spacing:.24em;text-transform:uppercase;color:var(--txt)}.sec-h h2 i{font-style:normal;color:var(--cy);margin-right:6px}
.stations{display:grid;gap:14px}
.stn{padding:16px;position:relative;overflow:hidden}
.stn .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.stn .id{font:800 26px/1 var(--mono);letter-spacing:.06em}.stn .nm{font-size:11px;color:var(--dim);margin-top:4px;text-transform:uppercase;letter-spacing:.06em}
.stn .tag{font:700 9px var(--mono);letter-spacing:.16em;color:var(--mg);margin-bottom:4px}
.ann{min-width:86px;text-align:center;padding:8px 10px;border-radius:10px;font:800 16px var(--mono);letter-spacing:.1em;color:#04110b;position:relative}
.ann small{display:block;font:700 7px var(--mono);letter-spacing:.12em;opacity:.75;margin-top:2px}
.ann.vfr{background:var(--vfr);box-shadow:0 0 22px #34f5a088}.ann.mvfr{background:var(--mvfr);box-shadow:0 0 22px #60a5fa88}
.ann.ifr{background:var(--ifr);box-shadow:0 0 22px #fb718588}.ann.lifr{background:var(--lifr);box-shadow:0 0 22px #f472d088}.ann.unk{background:#1f2937;color:var(--dim)}
.stn:before{content:"";position:absolute;right:-60px;top:-60px;width:180px;height:180px;border-radius:50%;opacity:.16;filter:blur(30px);background:var(--c,#334155)}
.stn.vfr{--c:var(--vfr)}.stn.mvfr{--c:var(--mvfr)}.stn.ifr{--c:var(--ifr)}.stn.lifr{--c:var(--lifr)}
.instr{display:grid;grid-template-columns:150px 1fr;gap:12px;margin-top:14px;align-items:center}
.rose{width:150px;height:150px}
.nums{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.num{background:rgba(3,6,15,.55);border:1px solid #1d2a44;border-radius:12px;padding:8px 10px}
.num .l{font:700 8px var(--mono);letter-spacing:.16em;color:var(--dim)}.num .v{font:800 20px/1.1 var(--mono);color:#fff;margin-top:3px}.num .v small{font-size:10px;color:var(--dim);font-weight:600}
.num.wide{grid-column:1/-1}.num .s{font-size:10px;color:var(--dim);margin-top:2px}
.num.da .bar{height:6px;border-radius:3px;margin-top:6px;background:linear-gradient(90deg,var(--gr),var(--am) 60%,#fb7185);position:relative}
.num.da .bar i{position:absolute;top:-4px;width:3px;height:14px;background:#fff;border-radius:2px;box-shadow:0 0 8px #fff}
dl.dec{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin-top:14px;font-size:13px}
dl.dec dt{font:700 9px var(--mono);letter-spacing:.14em;color:var(--dim);text-transform:uppercase;padding-top:3px}
.raw{margin-top:10px;font:11px/1.4 var(--mono);color:#94a3b8;background:rgba(3,6,15,.6);border-radius:8px;padding:8px 10px;word-break:break-word}
.trend{margin-top:14px}
.tape{position:relative;height:26px;border-radius:8px;overflow:hidden;display:flex;border:1px solid #1d2a44;margin-top:6px}
.tape .seg{height:100%;display:grid;place-items:center;font:800 9px var(--mono);letter-spacing:.12em;color:#04110b}
.tape .seg.vfr{background:var(--vfr)}.tape .seg.mvfr{background:var(--mvfr)}.tape .seg.ifr{background:var(--ifr)}.tape .seg.lifr{background:var(--lifr)}.tape .seg.unk{background:#334155;color:var(--dim)}
.tape .poss{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(135deg,rgba(3,6,15,.55) 0 4px,transparent 4px 8px);border-left:1px dashed #fff8;border-right:1px dashed #fff8}
.tape-l{display:flex;justify-content:space-between;font:600 9px var(--mono);color:var(--dim);margin-top:3px}
.say{margin-top:8px;font-size:13px;line-height:1.5;color:#dbeafe;border-left:3px solid var(--cy);padding:2px 0 2px 10px}
.mins{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.min{font:600 10px var(--mono);padding:5px 9px;border-radius:999px;border:1px solid #26314a;color:var(--dim)}.min b{color:var(--txt)}
.min.beyond{border-color:rgba(251,191,36,.6);color:#fde68a;background:rgba(251,191,36,.08)}
.down{margin-top:12px;color:#fde68a;font-size:13px}
.acs{display:grid;gap:10px}
.kb{padding:14px 14px 12px;border-radius:16px;background:linear-gradient(180deg,rgba(14,22,40,.85),rgba(8,12,24,.85));border:1px solid var(--line);position:relative}
.kb:before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:3px;background:linear-gradient(var(--cy),var(--mg))}
.kb .code{font:800 11px var(--mono);letter-spacing:.1em;color:var(--cy)}.kb h3{font-size:15px;margin:2px 0 8px}
.kb ol{list-style:none;display:grid;gap:6px}.kb li{font-size:13px;line-height:1.45;display:grid;grid-template-columns:auto 1fr;gap:8px}
.kb li .el{font:700 9px var(--mono);color:var(--dim);padding-top:3px}
.tol{color:#fff;font-weight:700;background:rgba(34,211,238,.14);border-radius:4px;padding:0 3px;font-family:var(--mono);font-size:12px}
.kb .ko{font-size:12px;color:var(--dim)}
.prompt{padding:16px;text-align:center;color:var(--dim)}
.bring{padding:14px}
.bring ul{list-style:none;display:grid;gap:8px}
.bring label{display:grid;grid-template-columns:28px 1fr;gap:10px;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(3,6,15,.5);border:1px solid #1d2a44;cursor:pointer}
.bring input{appearance:none;-webkit-appearance:none;width:24px;height:24px;border-radius:7px;border:2px solid #334155;padding:0;display:grid;place-items:center}
.bring input:checked{background:var(--gr);border-color:var(--gr);box-shadow:0 0 12px #34f5a077}
.bring input:checked:after{content:"✓";color:#04110b;font:900 14px var(--mono)}
.bring .t{font-weight:600}.bring .n{display:block;font-size:11px;color:var(--dim);font-weight:400}
.prog{font:700 10px var(--mono);color:var(--gr);letter-spacing:.14em}
.next{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 16px;border-radius:16px;background:linear-gradient(90deg,rgba(244,114,208,.14),rgba(34,211,238,.1));border:1px solid rgba(244,114,208,.4);color:var(--txt)}
.next b{display:block;font-size:15px}.next span{font-size:12px;color:var(--dim)}.next .go{font:800 20px var(--mono);color:var(--mg)}
.foot{font-size:11px;color:var(--dim);text-align:center;padding:6px 10px;line-height:1.5}
.cols{display:grid;gap:14px}
@media(min-width:900px){
  .strip{padding:24px 28px}.strip h1{font-size:44px}
  .stations{grid-template-columns:1fr 1fr}
  .cols{grid-template-columns:1.35fr 1fr;align-items:start}
  .acs{grid-template-columns:1fr}
  .row3{grid-template-columns:repeat(4,1fr)}
}
@media(max-width:380px){.instr{grid-template-columns:1fr}.rose{margin:0 auto}}`;
}

/** Wind / runway rose. Headings are TRUE (wind and runway alignment from the feed are both true). */
function roseSvg(m, esc) {
  const w = m?.wind || {};
  const hdg = w.runwayHdgTrue;
  const dir = Number(m?.wdir);
  const ticks = [];
  for (let a = 0; a < 360; a += 10) {
    const major = a % 30 === 0;
    ticks.push(`<line x1="75" y1="${major ? 9 : 11}" x2="75" y2="16" transform="rotate(${a} 75 75)" stroke="#cfd8e6" stroke-width="${major ? 1.4 : 0.7}" opacity="${major ? 0.8 : 0.4}"/>`);
  }
  const card = [['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([t, a]) => {
    const r = (a - 90) * Math.PI / 180;
    return `<text x="${(75 + 50 * Math.cos(r)).toFixed(1)}" y="${(78 + 50 * Math.sin(r)).toFixed(1)}" text-anchor="middle" class="rc">${t}</text>`;
  }).join('');
  const rwy = Number.isFinite(hdg)
    ? `<g transform="rotate(${hdg} 75 75)"><rect x="68" y="30" width="14" height="90" rx="2" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>
       <line x1="75" y1="36" x2="75" y2="114" stroke="#e2e8f0" stroke-dasharray="5 5" stroke-width="1.2"/>
       <text x="75" y="128" text-anchor="middle" class="rn" transform="rotate(180 75 125)">${esc(w.runway || '')}</text></g>` : '';
  const arrow = Number.isFinite(dir) && !w.calm && !w.variable
    ? `<g transform="rotate(${dir} 75 75)"><line x1="75" y1="4" x2="75" y2="58" stroke="#22d3ee" stroke-width="3.2" stroke-linecap="round"/>
       <path d="M75 64 l-7 -12 h14 z" fill="#22d3ee"/><circle cx="75" cy="4" r="3" fill="#22d3ee"/></g>` : '';
  const center = w.calm ? '<text x="75" y="79" text-anchor="middle" class="rn">CALM</text>' : w.variable ? '<text x="75" y="79" text-anchor="middle" class="rn">VRB</text>' : '';
  return `<svg viewBox="0 0 150 150" class="rose" role="img" aria-label="Wind ${esc(m?.lines?.[0]?.v || '')}; likely runway ${esc(w.runway || 'unknown')}">
  <defs><radialGradient id="rz" cx="50%" cy="45%"><stop offset="0" stop-color="#0b1730"/><stop offset="1" stop-color="#03060f"/></radialGradient></defs>
  <style>.rc{font:700 9px ui-monospace,monospace;fill:#7d8aa5}.rn{font:800 10px ui-monospace,monospace;fill:#f8fafc}</style>
  <circle cx="75" cy="75" r="72" fill="url(#rz)" stroke="#1d2a44" stroke-width="2"/>${ticks.join('')}${card}${rwy}${arrow}${center}
</svg>`;
}

const hilite = (escaped) => escaped.replace(/(±\s?[\d,]+(?:°|\s(?:feet|knots))?|\+\d+\/-\d+\s(?:knots)|within (?:[\d,]+ feet|three nautical miles|five minutes)|no lower than [\d,]+ feet|between 30° and 45°|no less than 65 percent|not to exceed 20°|approximately a 45° bank)/g, '<span class="tol">$1</span>');

function stationCard(st, i, esc, { feedOk, demo }) {
  const m = st.metar;
  const cat = m?.category || null;
  const cls = CAT_CLASS[cat] || 'unk';
  const w = m?.wind || {};
  const tag = i === 0 ? 'HOME' : 'ALTERNATE';
  if (!m) {
    return `<article class="glass stn"><div class="hd"><div><div class="tag">${tag}</div><div class="id">${esc(st.icao)}</div><div class="nm">${esc(st.name || '')}</div></div>
      <div class="ann unk">— —<small>NO DATA</small></div></div>
      <p class="down">${feedOk ? `No current METAR for ${esc(st.icao)}. Check the ATIS/AWOS or a nearby station.` : 'Live weather unavailable. Use 1800wxbrief.com, ForeFlight or the ATIS.'}</p>
      ${st.trend?.summary && feedOk ? `<div class="say">${esc(st.trend.summary)}</div>` : ''}</article>`;
  }
  const xw = w.crosswindKt;
  const daPct = m.densityAboveFieldFt == null ? 0 : Math.max(0, Math.min(100, (m.densityAboveFieldFt + 1000) / 5000 * 100));
  const nums = `
    <div class="num"><div class="l">XWIND${w.runway ? ' · RWY ' + esc(w.runway) : ''}</div><div class="v">${xw == null ? '—' : esc(xw)}<small> kt${w.gustCrosswindKt != null ? ' · gust ' + esc(w.gustCrosswindKt) : ''}</small></div><div class="s">${w.from && w.from !== 'aligned' ? 'from the ' + esc(w.from) : w.calm ? 'calm' : w.variable ? 'variable' : '&nbsp;'}</div></div>
    <div class="num"><div class="l">${w.headwindKt != null && w.headwindKt < 0 ? 'TAILWIND' : 'HEADWIND'}</div><div class="v">${w.headwindKt == null ? '—' : esc(Math.abs(w.headwindKt))}<small> kt</small></div><div class="s">likely runway</div></div>
    <div class="num wide da"><div class="l">DENSITY ALTITUDE</div><div class="v">${fmt(m.densityAltitudeFt)}<small> ft</small></div>
      <div class="s">${m.densityAboveFieldFt == null ? 'needs temp + altimeter' : `${m.densityAboveFieldFt >= 0 ? '+' : ''}${fmt(m.densityAboveFieldFt)} ft vs field ${fmt(st.elevFt)} ft · expect ${m.densityAboveFieldFt > 1000 ? 'noticeably ' : ''}${m.densityAboveFieldFt > 0 ? 'longer rolls, slower climbs' : 'normal performance'}`}</div>
      <div class="bar"><i style="left:${daPct.toFixed(0)}%"></i></div></div>`;
  const t = st.trend || {};
  const span = Math.max(1, (t.window?.endSec || 0) - (t.window?.startSec || 0));
  return `<article class="glass stn ${cls}" data-station="${esc(st.icao)}">
  <div class="hd"><div><div class="tag">${tag}${demo ? ' · SAMPLE' : ''}</div><div class="id">${esc(st.icao)}</div><div class="nm">${esc(st.name || '')}</div></div>
    <div class="ann ${cls}" title="${esc(CAT_WORD[cat] || '')}">${esc(cat || '—')}<small>${m.ageMin != null ? esc(m.ageMin) + ' MIN AGO' : 'NOW'}</small></div></div>
  <div class="instr">${roseSvg(m, esc)}<div class="nums">${nums}</div></div>
  <p class="dim" style="font-size:10px;margin-top:6px">${esc(w.note || '')}</p>
  <dl class="dec">${m.lines.map((l) => `<dt>${esc(l.k)}</dt><dd>${esc(l.v)}</dd>`).join('')}</dl>
  ${m.old ? `<p class="down">This METAR is ${esc(m.ageMin)} min old. Check the ATIS/AWOS for current conditions.</p>` : ''}
  <div class="raw">${esc(m.raw)}</div>
  <div class="trend"><div class="eyebrow">TAF trend · your window</div>
    ${t.periods?.length ? `<div class="tape" aria-hidden="true">${t.periods.map((p) => {
      const ws = Math.max(p.from, t._startSec ?? p.from), we = Math.min(p.to, t._endSec ?? p.to);
      return `<div class="seg ${CAT_CLASS[p.category] || 'unk'}" style="flex:${Math.max(1, we - ws)}">${esc(p.category || '?')}</div>`;
    }).join('')}${(t.possibilities || []).map((p) => {
      const l = Math.max(0, (p.from - t._startSec) / span * 100), r = Math.min(100, (p.to - t._startSec) / span * 100);
      return r > l ? `<div class="poss" style="left:${l.toFixed(1)}%;width:${(r - l).toFixed(1)}%" title="${esc(p.kind)}"></div>` : '';
    }).join('')}</div><div class="tape-l"><span>${esc(t._startLabel || '')}</span><span>${(t.possibilities || []).length ? '▨ = TEMPO/PROB possibility' : ''}</span><span>${esc(t._endLabel || '')}</span></div>` : ''}
    <div class="say">${esc(t.summary || 'No forecast available.')}</div></div>
  <div class="mins" aria-label="Your personal minimums">${(st.minimums || []).map((r) => `<span class="min ${r.beyond ? 'beyond' : ''}">${esc(r.label)} <b>${esc(typeof r.value === 'number' ? fmt(r.value) : r.value ?? '—')}</b> / ${r.label === 'Ceiling' || r.label === 'Visibility' ? 'min' : 'max'} ${esc(fmt(r.limit))} ${esc(r.unit)}${r.beyond ? ' · beyond your minimum' : ''}</span>`).join('')}</div>
</article>`;
}

/** One glanceable line per airport inside the strip: category · wind · crosswind · DA. */
function ticker(air, esc) {
  const rows = air.filter((st) => st.metar).map((st) => {
    const m = st.metar, w = m.wind || {};
    const wind = m.wspd == null ? '' : m.wspd === 0 ? 'CALM'
      : `${String(m.wdir).toUpperCase() === 'VRB' ? 'VRB' : String(m.wdir).padStart(3, '0') + '°'} ${m.wspd}${m.wgst != null ? 'G' + m.wgst : ''} kt`;
    return `<div class="tk"><b class="${CAT_CLASS[m.category] || 'unk'}">${esc(st.icao)} ${esc(m.category || '—')}</b><span>${esc(wind)}</span>` +
      `${w.crosswindKt != null && w.runway ? `<span>XW ${esc(w.crosswindKt)} kt ${esc(w.runway)}</span>` : ''}${m.densityAltitudeFt != null ? `<span>DA ${fmt(m.densityAltitudeFt)}</span>` : ''}</div>`;
  });
  return rows.length ? `<div class="ticker">${rows.join('')}</div>` : '';
}

export function renderBriefPage(esc, ctx) {
  const b = ctx.brief;
  const demo = !!b.demo;
  const q = demoQ(demo, ctx.user);
  const href = (params) => `/cockpit/brief${q}${Object.keys(params).length ? (q ? '&' : '?') + new URLSearchParams(params).toString() : ''}`;
  const L = b.lesson;
  const lessonTitle = L.syllabus ? L.syllabus.title : L.matched.length ? L.matched.map((m) => m.label).join(' + ') : (L.input || 'Pick today’s lesson');
  const totalStd = L.tasks.reduce((n, t) => n + t.standards.length, 0);
  const pct = Math.max(4, Math.min(100, 100 - (b.window.leadMin ?? 0) / 1.2));
  const air = b.airports;
  const win = b.window;
  for (const st of air) Object.assign(st.trend || (st.trend = {}), { _startSec: win.startSec, _endSec: win.endSec, _startLabel: win.label.split(' → ')[0], _endLabel: win.label.split(' → ')[1], window: win });
  const lead = win.leadMin > 90 ? `in ${Math.round(win.leadMin / 60)} h` : win.leadMin > 0 ? `T-${win.leadMin} min` : 'NOW';

  const body = `
<main class="brief" id="brief" data-demo="${demo ? '1' : '0'}">
  <section class="strip" aria-label="Lesson">
    <div class="top"><div>
      <div class="eyebrow" style="color:#a5f3fc">✈ Pre-lesson brief${L.syllabus ? ` · Lesson ${esc(L.syllabus.n)}` : ''}${demo ? ' · <span class="mg">SAMPLE</span>' : ''}</div>
      <h1>${esc(lessonTitle)}</h1>
      <div class="win"><b>${esc(win.label)}</b> · ${esc(win.day)} · ${esc(lead)}</div></div>
      <div class="ring" title="About a 2-minute read"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" fill="none" stroke="#1d2a44" stroke-width="3"/>
        <circle cx="18" cy="18" r="15.5" fill="none" stroke="url(#rg)" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(pct * 0.974).toFixed(1)} 100"/>
        <defs><linearGradient id="rg"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#f472d0"/></linearGradient></defs></svg>
        <span class="rt">2:00<small>READ</small></span></div></div>
    ${ticker(air, esc)}
    <div class="route"><span class="ap">${esc(air[0].icao)}</span><span class="ln"></span><span class="dim" style="font-size:10px">ALT</span><span class="ln"></span><span class="ap">${esc(air[1].icao)}</span></div>
  </section>
  ${demo ? `<div class="banner sample"><b>SAMPLE brief.</b> Weather, times and airports here are made up. <a href="/signin">Sign in</a> to get live weather for your airports.</div>` : ''}
  ${b.feed.message ? `<div class="banner warn" role="status">${esc(b.feed.message)}</div>` : ''}

  <details class="glass tune"${L.matched.length ? '' : ' open'}>
    <summary>Change lesson · time · airports</summary>
    <form method="get" action="/cockpit/brief" id="tuneForm">
      ${demo && !ctx.user?.account?.signedIn ? '<input type="hidden" name="demo" value="1">' : ''}
      <div class="chips" role="list">${L.presets.map((p) => `<a role="listitem" class="chip ${L.matched.some((m) => m.id === p.id) ? 'on' : ''}" href="${esc(href({ lesson: p.id, at: win.at, dur: String(win.hours) }))}">${esc(p.label)}</a>`).join('')}</div>
      <input name="lesson" maxlength="80" placeholder="…or type it: “stalls and steep turns”" value="${esc(L.input)}" aria-label="Planned lesson">
      <div class="row3">
        <label>START<input type="time" name="at" value="${esc(win.at)}"></label>
        <label>HOURS<select name="dur">${[1, 1.5, 2, 2.5, 3, 4].map((h) => `<option${h === win.hours ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
        <label>HOME<input name="home" maxlength="4" value="${esc(air[0].icao)}" style="text-transform:uppercase"${demo ? ' disabled' : ''}></label>
        <label>ALTERNATE<input name="alt" maxlength="4" value="${esc(air[1].icao)}" style="text-transform:uppercase"${demo ? ' disabled' : ''}></label>
      </div>
      <button class="btn" type="submit">Update brief</button>
      ${demo ? '' : '<p class="dim" style="font-size:11px">Save default airports in <a href="/cockpit/settings#airport">Settings</a>.</p>'}
    </form>
  </details>

  ${routeStrip(b.route, esc, { q })}

  <div class="sec-h"><h2><i>01</i>Weather</h2><span class="eyebrow">${esc(b.feed.source)}</span></div>
  <section class="stations">${air.map((st, i) => stationCard(st, i, esc, { feedOk: b.feed.ok, demo })).join('')}</section>

  <div class="cols">
    <div>
      <div class="sec-h"><h2><i>02</i>Lesson focus</h2><span class="eyebrow">${esc(L.doc)} · ${totalStd} standards</span></div>
      <section class="acs">${L.tasks.length ? L.tasks.map((t) => `<article class="kb"><div class="code">${esc(t.code)}</div><h3>${esc(t.title)}</h3>
        ${t.standards.length ? `<ol>${t.standards.map((s) => `<li><span class="el">${esc(s.id.split('.').pop())}</span><span>${hilite(esc(s.text))}</span></li>`).join('')}</ol>`
          : `<p class="ko">Knowledge and risk management only (no skill standards in the ACS). ${esc(t.objective || '')}</p>`}</article>`).join('')
        : `<div class="glass prompt">${L.input ? `No ACS match for “${esc(L.input)}”. Pick a lesson above.` : 'Pick today’s lesson above to see the ACS tasks and standards you’ll be judged on.'}</div>`}
        <p class="foot">Selected skill standards quoted from the <a href="${esc(L.docUrl)}" rel="noopener">${esc(L.doc)} Private Pilot ACS</a>. Your instructor and the POH set the speeds for your airplane.</p>
      </section>
    </div>
    <div>
      <div class="sec-h"><h2><i>03</i>Before you leave</h2><span class="prog" id="bringProg"></span></div>
      <section class="glass bring"><ul>${b.bring.map((x) => `<li><label><input type="checkbox" data-bring="${esc(x.id)}"><span class="t">${esc(x.label)}<span class="n">${esc(x.note)}</span></span></label></li>`).join('')}</ul></section>
      <a class="next" href="${esc(b.next.href + q)}" style="margin-top:14px"><span><b>${esc(b.next.label)}</b><span>${esc(b.next.note)}</span></span><span class="go">→</span></a>
    </div>
  </div>
  <p class="foot">${esc(b.advisory)}</p>
</main>`;

  const script = `
(function(){var day=new Date().toISOString().slice(0,10),K='pl.brief.bring.'+day,prog=document.getElementById('bringProg');
var s={};try{s=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
var boxes=[].slice.call(document.querySelectorAll('[data-bring]'));
function upd(){var n=boxes.filter(function(b){return b.checked}).length;prog.textContent=n+'/'+boxes.length+' PACKED';}
boxes.forEach(function(b){b.checked=!!s[b.dataset.bring];b.addEventListener('change',function(){s[b.dataset.bring]=b.checked;try{localStorage.setItem(K,JSON.stringify(s))}catch(e){}upd();});});upd();
var f=document.getElementById('tuneForm');if(f)f.addEventListener('submit',function(){try{localStorage.setItem('pl.brief.lesson',f.lesson.value)}catch(e){}});
})();`;
  return shellStart({ title: 'Pre-Lesson Brief', active: 'brief', demo, escapeHtml: esc, user: ctx.user, timeZone: win.timeZone })
    .replace('</style>', `${briefCss()}</style>`) + body + shellEnd(script);
}
