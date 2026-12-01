/**
 * conditions.mjs — "conditions + trend" weather display shared by Dashboard and Flight Plan.
 *
 * Describes what the weather IS (flight category, ceiling, visibility, wind, crosswind) and points at the TAF for
 * the trend. It never renders a GO / NO-GO verdict: the student and their CFI make that call with an official
 * briefing (same philosophy as the Pre-Lesson Brief). Pure functions; the markup carries no inline script/style.
 */
import { CATEGORY_ORDER, ceilingOf, flightCategory, windWords } from '../brief/weather.mjs';
import { parseVisibilitySm } from './kapa.mjs';

export const CONDITIONS_ADVISORY =
  'Conditions only, not a go/no-go call. You and your CFI make that decision with an official briefing and NOTAMs.';

const fin = (v) => v != null && Number.isFinite(Number(v));
const fmtFt = (ft) => Number(ft).toLocaleString('en-US');

/** Normalise the cockpit weather payload into display facts. `category` is null when there is no observation. */
export function conditionsView(wx = {}) {
  const m = wx?.metar || null;
  const go = wx?.goNoGo || {};
  const has = !!(m && (m.raw || m.visib != null || m.wdir != null || (m.clouds || []).length));
  if (!has) {
    return { available: false, category: null, reason: (go.reasons && go.reasons[0]) || 'No observation available' };
  }
  const visSm = fin(go.visSm) ? Number(go.visSm) : parseVisibilitySm(m.visib);
  const ceilingFt = go.ceilingFt === undefined ? ceilingOf(m.clouds, m.vertVis) : go.ceilingFt;
  const computed = flightCategory(ceilingFt, visSm);
  const category = CATEGORY_ORDER.includes(m.fltCat) ? m.fltCat : computed;
  const gust = fin(m.wgst) ? Number(m.wgst) : null;
  const xw = go.crosswind && fin(go.crosswind.kt) ? { kt: Math.round(go.crosswind.kt), runway: go.crosswind.runway || null } : null;
  const notes = [];
  if (gust != null && gust >= 20) notes.push(`Gusts to ${gust} kt`);
  if (xw && xw.kt >= 12) notes.push(`Crosswind component about ${xw.kt} kt: compare with your personal limits`);
  return {
    available: true, category, ceilingFt, visSm,
    ceiling: ceilingFt == null ? 'No BKN/OVC ceiling' : `${fmtFt(ceilingFt)} ft AGL`,
    visibility: visSm == null ? '—' : visSm >= 10 ? '10+ SM' : `${visSm} SM`,
    wind: windWords(m.wdir, m.wspd, m.wgst) || '—',
    crosswind: xw ? `~${xw.kt} kt${xw.runway ? ` · Rwy ${xw.runway}` : ''}` : '—',
    notes,
  };
}

export function conditionsCss() {
  return `.cond{margin-top:10px}
.cond-cat{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cat-pill{display:inline-block;font:800 20px/1 var(--mono);letter-spacing:.06em;padding:8px 14px;border-radius:12px;color:#04110b;background:#64748b}
.cat-pill.vfr{background:#34f5a0}.cat-pill.mvfr{background:#60a5fa}.cat-pill.ifr{background:#fb7185}.cat-pill.lifr{background:#e879f9}
.cat-pill.unk{background:rgba(100,116,139,.35);color:var(--dim)}
.cat-lab{font:700 9px var(--mono);letter-spacing:.2em;color:var(--dim)}
dl.cond-grid{display:grid;grid-template-columns:auto 1fr;gap:5px 14px;margin-top:12px;font-size:13px}
dl.cond-grid dt{font:700 9px var(--mono);letter-spacing:.14em;color:var(--dim);text-transform:uppercase;padding-top:3px}
dl.cond-grid dd{font-family:var(--mono);font-size:12px}
.cond-note{margin-top:8px;font-size:12px;color:#fde68a}
.cond-trend{margin-top:10px;font-size:11px;color:var(--dim)}`;
}

/** @param opts.briefHref link to the Pre-Lesson Brief (carries ?demo=1 on the sample path). */
export function renderConditions(esc, wx = {}, { briefHref = '/cockpit/brief' } = {}) {
  const c = conditionsView(wx);
  if (!c.available) {
    return `<div class="cond" data-conditions="none"><div class="cond-cat"><span class="cat-pill unk">NO DATA</span><span class="cat-lab">FLIGHT CATEGORY</span></div>
<div class="cond-note">${esc(c.reason)}</div></div>`;
  }
  const cls = c.category ? c.category.toLowerCase() : 'unk';
  return `<div class="cond" data-conditions="${esc(c.category || 'unknown')}"><div class="cond-cat"><span class="cat-pill ${cls}">${esc(c.category || '—')}</span><span class="cat-lab">FLIGHT CATEGORY</span></div>
<dl class="cond-grid"><dt>Ceiling</dt><dd>${esc(c.ceiling)}</dd><dt>Visibility</dt><dd>${esc(c.visibility)}</dd><dt>Wind</dt><dd>${esc(c.wind)}</dd><dt>Crosswind</dt><dd>${esc(c.crosswind)}</dd></dl>
${c.notes.map((n) => `<div class="cond-note">${esc(n)}</div>`).join('')}
<div class="cond-trend">Trend: read the TAF below, or see the lesson-window trend in the <a href="${esc(briefHref)}">Pre-Lesson Brief</a>.</div></div>`;
}
