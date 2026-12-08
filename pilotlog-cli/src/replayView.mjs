/**
 * Flight Replay dashboard — Mission Map + 3D replay + Today's Call + Debrief + ACS strip.
 */
import { chromeCss, renderNav, registerPageCss, pageCssHref, UTILITY_CSS_HREF, DYNSTYLE_SRC } from './lib/cockpit/chrome.mjs';
import { formatEventClock } from './lib/replay/events.mjs';
import { trackStats } from './lib/replay/parse.mjs';
import { FAVICON_LINKS } from './lib/cockpit/favicon.mjs';

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.round(Math.floor(s / 60));
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function miniTrackSvg(points, w = 220, h = 120) {
  if (!points?.length) return '';
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
  }
  const pad = 8;
  const sx = (lon) => pad + ((lon - minLon) / Math.max(1e-9, maxLon - minLon)) * (w - pad * 2);
  const sy = (lat) => h - pad - ((lat - minLat) / Math.max(1e-9, maxLat - minLat)) * (h - pad * 2);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.lon).toFixed(1)} ${sy(p.lat).toFixed(1)}`).join(' ');
  return `<svg class="mini-track" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" aria-hidden="true">
    <rect width="${w}" height="${h}" rx="10" fill="rgba(0,0,0,.35)"/>
    <path d="${d}" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" opacity=".95"/>
  </svg>`;
}

export function replayCss() {
  return `
${chromeCss()}
.hero-empty{min-height:420px;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:40px 32px}
.hero-empty h1{font-size:28px;letter-spacing:-.02em;margin:0;font-weight:800}
.hero-empty p{max-width:36rem;font-size:14px;line-height:1.5}
.replay-grid{display:grid;grid-template-columns:minmax(220px,260px) minmax(0,1fr) minmax(240px,300px);gap:14px;align-items:stretch}
.col{display:flex;flex-direction:column;gap:14px;min-width:0}
.mission{padding:16px 14px}
.mission h2{font-size:13px;letter-spacing:.16em;text-transform:uppercase;color:var(--dim);margin:0 0 12px;font-family:var(--mono)}
.ms{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.05);align-items:flex-start}
.ms-dot{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;flex:none;border:1px solid var(--line);background:rgba(0,0,0,.3)}
.ms.complete .ms-dot{background:var(--mg);color:#1a0514;border-color:transparent;box-shadow:0 0 12px rgba(244,114,208,.45)}
.ms.in_progress .ms-dot{color:var(--am);border-color:var(--am);box-shadow:0 0 10px rgba(251,191,36,.35)}
.ms.locked .ms-dot{opacity:.55}
.ms-lab{font-weight:650;font-size:13px}.ms-d{font-size:11px;margin-top:2px}
.ready-row{display:flex;gap:12px;align-items:center;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
.ring{width:72px;height:72px;border-radius:50%;background:conic-gradient(var(--cy) calc(var(--p)*1%),rgba(255,255,255,.08) 0);display:grid;place-items:center;flex:none}
.ring>i{width:56px;height:56px;border-radius:50%;background:rgba(3,6,15,.92);display:grid;place-items:center;font:700 14px var(--mono);font-style:normal}
.next b{display:block;font-size:13px;margin-top:2px}
.hero{position:relative;min-height:540px;overflow:hidden;flex:1;padding:0}
.hero-stage{position:absolute;inset:0;background:#05070f}
.replay3d{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .5s;z-index:2}
.replay3d.on{opacity:1}
.hero-vignette{position:absolute;inset:0;z-index:2;pointer-events:none;background:radial-gradient(ellipse 85% 75% at 50% 52%,transparent 55%,rgba(3,4,12,.62) 100%),linear-gradient(180deg,rgba(3,4,12,.35),transparent 18%,transparent 78%,rgba(3,4,12,.5))}
.replay2d{position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:80px 40px 130px;background:radial-gradient(ellipse at 50% 60%,#14203a,#05070f)}
.replay2d svg{width:100%;max-width:640px;height:auto;flex:1;min-height:0}
.replay2d svg path{stroke:#4fe3ff;stroke-width:2.5;fill:none;filter:drop-shadow(0 0 6px #4fe3ff)}
.r3d-status{order:-1;font:600 11px/1.4 ui-monospace,monospace;letter-spacing:.12em;color:#8fa3c8;text-transform:uppercase}
.r3d-status.err{color:#ffb35c}
.replay2d.gone{display:none}
.hero-hud{position:absolute;inset:0;z-index:3;pointer-events:none;font-family:var(--mono)}
.hero-hud .chip{position:absolute;background:rgba(3,6,15,.55);border:1px solid rgba(34,211,238,.25);border-radius:8px;padding:8px 10px;font-size:10px;color:#a8b4cc;backdrop-filter:blur(6px)}
.hero-hud .chip b{color:var(--cy);display:block;font-size:11px;margin-bottom:2px}
.hero-hud .chip .mg{color:var(--mg)}
.chip-tl{top:14px;left:14px}.chip-tr{top:14px;right:14px;text-align:right}
.chip-bl{bottom:86px;left:14px;display:flex;gap:8px;align-items:center}
.view-btn{pointer-events:auto;cursor:pointer;font:700 10px var(--mono);letter-spacing:.08em;color:var(--cy);background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.45);border-radius:999px;padding:6px 10px}
.compass{width:44px;height:44px;border-radius:50%;border:1px solid rgba(34,211,238,.45);display:grid;place-items:center;color:var(--cy);font:700 12px var(--mono)}
.playbar{position:absolute;left:12px;right:12px;bottom:12px;z-index:4;pointer-events:auto;padding:10px 12px;display:grid;gap:8px}
.play-row{display:flex;align-items:center;gap:10px}
.play-btn{width:36px;height:36px;border-radius:50%;border:1px solid rgba(34,211,238,.45);background:linear-gradient(180deg,#14324a,#0c2234);color:var(--cy);cursor:pointer;display:grid;place-items:center}
.scrub{position:relative;flex:1;height:28px;display:flex;align-items:center}
.scrub input[type=range]{width:100%;accent-color:var(--cy);cursor:pointer}
.ev{position:absolute;top:-2px;transform:translateX(-50%);background:none;border:0;padding:0;cursor:pointer;pointer-events:auto}
.ev-pip{display:block;width:8px;height:8px;border-radius:50%;background:var(--mg);box-shadow:0 0 8px var(--mg);margin:0 auto}
.ev-lab{display:block;font:600 8px var(--mono);letter-spacing:.04em;color:#f5b8e6;white-space:nowrap;margin-top:2px;opacity:0;transition:opacity .15s}
.ev:hover .ev-lab,.scrub:hover .ev-lab{opacity:1}
.speed{font:600 10px var(--mono);color:var(--dim)}
.speed select{width:auto;padding:4px 6px}
.call,.debrief{padding:14px}
.call-h{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}
.go-big{font:800 20px/1 var(--mono);letter-spacing:-.01em;text-align:right}
.call-adv{font:700 9px/1.4 var(--mono);letter-spacing:.12em;color:var(--dim);margin:-2px 0 6px}
.go-big.go{color:var(--gr);text-shadow:0 0 18px rgba(52,245,160,.4)}
.go-big.caut{color:var(--am)}.go-big.nogo{color:#fb7185}
.suggest{font-size:14px;font-weight:600;margin:8px 0 12px;line-height:1.35}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.chipx{font:600 10px var(--mono);letter-spacing:.04em;padding:5px 8px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid var(--line);color:#c4cee0}
.chipx b{color:var(--cy);display:block;font-size:9px;letter-spacing:.12em;margin-bottom:2px}
.adv{font:10px/1.35 var(--mono);color:#56627c;margin-top:8px}
.debrief-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:8px}
.share-tag{font:700 8px var(--mono);letter-spacing:.14em;color:var(--mg);border:1px solid rgba(244,114,208,.45);padding:2px 6px;border-radius:999px}
.skills{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.skill{font:600 10px var(--mono);padding:4px 8px;border-radius:999px;background:rgba(34,211,238,.1);border:1px solid rgba(34,211,238,.35);color:var(--cy)}
.acs-strip{margin-top:14px;padding:14px;display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
.acs-card{padding:12px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid var(--line)}
.acs-pct{font-size:22px;font-weight:700}.acs-lab{font-size:11px;font-weight:600;margin:4px 0;min-height:2.4em;color:#c4cee0}
.acs-lvl{font:700 9px var(--mono);letter-spacing:.1em}.acs-bar{height:4px;background:rgba(255,255,255,.06);border-radius:9px;margin-top:8px;overflow:hidden}
.acs-bar b{display:block;height:100%;background:linear-gradient(90deg,#0891b2,var(--cy))}
.sample-banner{display:inline-flex;align-items:center;gap:6px;font:700 9px var(--mono);letter-spacing:.14em;color:var(--mg);border:1px solid rgba(244,114,208,.45);padding:3px 8px;border-radius:999px;margin-left:8px}
.terrain-note{font:9px/1.3 var(--mono);color:#56627c;margin-top:6px}
.img-attrib{position:absolute;right:10px;bottom:6px;z-index:4;font:8px var(--mono);color:rgba(255,255,255,.55);text-shadow:0 1px 2px #000;pointer-events:none}
@media(max-width:720px){.img-attrib{bottom:auto;top:auto;right:8px;bottom:4px}}
@media(max-width:1100px){.replay-grid{grid-template-columns:1fr 1fr}.hero{grid-column:1/-1;order:-1;min-height:420px}.acs-strip{grid-template-columns:repeat(3,1fr)}}
@media(max-width:1100px){.col-hero{grid-column:1/-1;order:-1}}
@media(max-width:720px){.replay-grid{grid-template-columns:1fr}.col-hero{order:-1}.acs-strip{grid-template-columns:1fr 1fr}.hero{min-height:0;display:flex;flex-direction:column;flex:none}.hero-stage{position:relative;inset:auto;height:62vh;min-height:440px;max-height:600px}.playbar{position:static;padding:10px 12px 12px;border-radius:0;border-left:0;border-right:0;border-bottom:0}.chip-bl{bottom:14px}.terrain-note{display:none}.ev-lab{display:none}.hero-hud .chip{padding:6px 8px;font-size:9px}.chip-tl{max-width:56%}.chip-tl>.mg:first-of-type{display:none}.chip-tr{max-width:38%}.play-row{flex-wrap:wrap}.scrub{order:5;flex-basis:100%}}
`;
}
registerPageCss('replay', () => replayCss());

export function renderReplayPage(esc, {
  demo = false,
  user = null,
  track = null,
  mission = null,
  call = null,
  acsStrip = [],
  cr = null,
  settings = null,
  station = null,
} = {}) {
  const tz = settings?.timeZone || '';
  const callStation = station?.icao || '';
  const booking = call?.booking || { kind: 'setup', label: 'Set up scheduling', href: '/cockpit/settings#scheduling' };
  const hasTrack = Array.isArray(track?.points) && track.points.length > 0;
  // Signed-in empty state is not a sample track. Sample labeling is only for the explicit demo path.
  const t = hasTrack ? track : { points: [], events: [], label: 'No replay available', sample: false };
  const points = t.points || [];
  const t0 = points[0]?.t || 0;
  const t1 = points[points.length - 1]?.t || t0;
  const dur = (t1 - t0) / 1000;
  const stats = trackStats(points);
  const events = t.events || [];
  const missionItems = (mission?.items || [])
    .map((it) => {
      const icon =
        it.status === 'complete' ? '✓' : it.status === 'in_progress' ? '●' : '🔒';
      return `<div class="ms ${esc(it.status)}">
        <div class="ms-dot">${icon}</div>
        <div><div class="ms-lab">${esc(it.label)}</div><div class="ms-d dim">${esc(it.detail)}</div></div>
      </div>`;
    })
    .join('');

  const callDec = call?.decision || 'UNKNOWN';
  const callCls = callDec === 'GO' ? 'go' : callDec === 'CAUTION' ? 'caut' : callDec === 'NO-GO' ? 'nogo' : 'unk';
  // Today's Call is an advisory comparison against the student's personal minimums, never a go/no-go verdict.
  const callWord = { GO: 'WITHIN MINS', CAUTION: 'NEAR MINS', 'NO-GO': 'OUTSIDE MINS' }[callDec] || 'NO DATA';
  const chips = call?.chips || {};
  const eventMarks = events
    .map((e) => {
      const u = dur > 0 ? (e.t - t0) / (t1 - t0) : 0;
      const clock = formatEventClock(t0, e.t);
      return `<button type="button" class="ev" data-st="left:${(u * 100).toFixed(2)}%" data-u="${u.toFixed(4)}" title="${esc(e.label)} ${clock}">
        <span class="ev-pip"></span><span class="ev-lab">${esc(e.label)} ${clock}</span>
      </button>`;
    })
    .join('');

  const skills = (t.skills || events.map((e) => e.label))
    .slice(0, 4)
    .map((s) => `<span class="skill">${esc(s)}</span>`)
    .join('');

  const acsHtml = acsStrip
    .map(
      (a) => `<div class="acs-card">
      <div class="acs-pct mono">${a.pct}%</div>
      <div class="acs-lab">${esc(a.label)}</div>
      <div class="acs-lvl ${a.pct >= 80 ? 'ok' : a.pct >= 40 ? 'am' : 'dim'}">${esc(a.level)}</div>
      <div class="acs-bar"><b data-st="width:${a.pct}%"></b></div>
    </div>`
    )
    .join('');

  const trackJson = JSON.stringify({
    points: points.map((p) => ({ t: p.t, lat: p.lat, lon: p.lon, altFt: p.altFt, gsKt: p.gsKt, hdgDeg: p.hdgDeg })),
    events,
    sample: !!t.sample,
    label: t.label,
    aircraftType: settings?.aircraftType || '',
  }).replace(/</g, '\\u003c');


  const next = mission?.nextMilestone;
  const ringP = mission?.readinessPct ?? 0;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#03060f">
<title>Flight Replay — PilotLog</title>
${FAVICON_LINKS}
<link rel="stylesheet" href="${pageCssHref('replay')}">
<link rel="stylesheet" href="${UTILITY_CSS_HREF}">
</head><body>
<div class="page">
${renderNav(esc, { active: 'replay', demo, user, timeZone: tz })}
<div class="replay-grid">
  <div class="col">
    <section class="mission glass">
      <h2>Mission Map · §61.109(a)</h2>
      ${missionItems || '<p class="dim">No requirements data.</p>'}
      <div class="ready-row">
        <div class="ring" data-st="--p:${ringP}"><i>${ringP}%</i></div>
        <div class="next dim">
          <span class="eyebrow">${mission?.onTrack ? 'On Track' : 'Building'}</span>
          <b>${esc(next?.label || '—')}</b>
          <div class="u-font-size-11px-margin-top-4px mono">${
            next?.actual != null
              ? `${esc(String(next.actual))} of ${esc(String(next.required))} ${esc(next.unit || '')}`
              : esc(next?.detail || '')
          }</div>
        </div>
      </div>
    </section>
  </div>

  <div class="col col-hero">
    <section class="hero glass" id="hero">
      ${!hasTrack && !demo ? `<div class="hero-empty" role="status">
        <div class="eyebrow">Replay</div>
        <h1>No replay available</h1>
        <p class="dim">This flight has no GPS track, so there's nothing to play. Your logbook is unchanged. Add a track to a flight to watch it here.</p>
        <p><a class="btn" href="/cockpit/logbook">Back to Logbook</a></p>
      </div>` : `<div class="hero-stage">
        <div class="replay2d" id="replay2d">${miniTrackSvg(points, 640, 360)}<div class="r3d-status" id="r3dStatus" role="status">Loading 3D replay…</div></div>
        <canvas class="replay3d" id="replay3d" aria-label="3D flight replay"></canvas>
        <div class="hero-vignette" aria-hidden="true"></div>
        <div class="img-attrib" id="imgAttrib" hidden></div>
        <div class="hero-hud">
          <div class="chip chip-tl">
            <b>REPLAY MODE${t.sample ? ' <span class="sample-banner">SAMPLE</span>' : ''}</b>
            <span class="mg">${esc(t.label || 'Flight track')}</span>
            <div id="hudClock" class="u-margin-top-4px mg">—</div>
          </div>
          <div class="chip chip-tr">
            <b id="hudAlt">ALT — FT</b>
            <span id="hudGs">GS — KT · HDG —°</span>
            <div class="u-margin-top-4px">GPS 3D</div>
          </div>
          <div class="chip chip-bl"><div class="compass">N</div><button type="button" class="view-btn" id="viewBtn" aria-label="Toggle camera view">ORBIT</button></div>
        </div>
      </div>
        <div class="playbar glass">
          <div class="play-row">
            <button type="button" class="play-btn" id="playBtn" aria-label="Play/Pause">▶</button>
            <span class="mono dim" id="timeLabel">00:00 / ${fmtClock(dur)}</span>
            <div class="scrub">
              <input type="range" id="scrub" min="0" max="1000" value="0" aria-label="Scrub timeline"/>
              ${eventMarks}
            </div>
            <label class="speed">SPD
              <select id="speed">
                <option value="0.5">0.5×</option>
                <option value="1" selected>1×</option>
                <option value="2">2×</option>
                <option value="4">4×</option>
              </select>
            </label>
          </div>
          <div class="terrain-note"><span class="tn-long" id="tnLong">Terrain: stylized Terrarium elevation (no imagery key configured). Set CESIUM_ION_TOKEN on the server for satellite ground.</span></div>
        </div>`}
    </section>
  </div>

  <div class="col">
    <section class="call glass">
      <div class="call-h">
        <span class="eyebrow">Today's Call${callStation ? ' · ' + esc(callStation) : ''}</span>
        <span class="go-big ${callCls}" title="Advisory: today's weather compared with your personal minimums">${esc(callWord)}</span>
      </div>
      <div class="call-adv mono">ADVISORY · PERSONAL-MINIMUMS REFERENCE. NOT A GO / NO-GO VERDICT.</div>
      <div class="suggest">${esc(call?.suggested || '—')}</div>
      <div class="chips">
        <div class="chipx"><b>WIND</b>${esc(chips.wind || '—')}</div>
        <div class="chipx"><b>XWIND</b>${esc(chips.crosswind || '—')}</div>
        <div class="chipx"><b>CEILING</b>${esc(chips.ceiling || '—')}</div>
        <div class="chipx"><b>VIS</b>${esc(chips.visibility || '—')}</div>
      </div>
      ${booking.kind === 'book'
        ? `<a class="btn" id="bookBtn" data-provider="${esc(booking.provider)}" href="${esc(booking.href)}" target="_blank" rel="noopener noreferrer">📅 ${esc(booking.label)}</a>`
        : `<a class="btn ghost" id="bookBtn" data-provider="none" href="${esc(booking.href)}">⚙ ${esc(booking.label)}</a>`}
      <div class="adv">${esc(call?.advisory || 'Advisory only.')}${demo || t.sample ? ' · SAMPLE weather/track.' : ''}</div>
    </section>

    <section class="debrief glass" id="debriefCard">
      <div class="debrief-h">
        <span class="eyebrow">Lesson Debrief</span>
        <span class="share-tag">SHAREABLE</span>
      </div>
      ${!hasTrack && !demo ? '<p class="u-margin-top-8px dim">No track to debrief yet.</p>' : `${miniTrackSvg(points)}
      <div class="u-margin-top-8px-font-weight-650">${esc(t.dateLabel || '—')}</div>
      <div class="u-font-size-12px-margin-top-4px mono dim">${esc(String(t.hours ?? stats.durationSec / 3600))} hrs · ${esc(String(t.takeoffs ?? 1))} Takeoffs · ${esc(t.airport || callStation || '')}</div>
      <div class="u-margin-top-10px eyebrow">Skills nailed</div>
      <div class="skills">${skills || '<span class="dim">—</span>'}</div>
      <div class="u-font-size-11px-margin-8px-0 mono dim">+${esc(String(t.hours ?? 1.4))} hrs toward certificate</div>
      <button type="button" class="btn" id="shareBtn">↩ Share PNG</button>`}
    </section>
  </div>
</div>

<section class="acs-strip glass">
  ${acsHtml}
</section>
</div>
<script type="application/json" id="replayBoot">${JSON.stringify({ TRACK: JSON.parse(trackJson), DUR: dur, SHARE: { title: String(t.dateLabel || 'Flight'), sub: `${t.hours ?? '—'} hrs · ${t.airport || callStation || ''}`, sampleTag: t.sample ? ' · SAMPLE' : '', skills: (t.skills || events.map((e) => e.label)).slice(0, 3).join(' · ') || '—', foot: t.sample ? 'SAMPLE TRACK — NOT A REAL FLIGHT' : 'PilotLog' } }).replace(/</g, '\\u003c')}</script>
<script src="${DYNSTYLE_SRC}"></script>
<script type="module" src="/js/play/clock.js"></script>${hasTrack || demo ? '\n<script type="module" src="/js/cockpit/replay.js"></script>' : ''}
</body></html>`;
}
