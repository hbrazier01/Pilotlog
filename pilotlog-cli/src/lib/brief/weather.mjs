/**
 * Pre-Lesson Brief — weather decoding (pure functions, no I/O).
 *
 * Works on aviationweather.gov Data API JSON rows (/api/data/metar, /taf, /airport; format=json).
 * Everything here describes conditions. Nothing here makes a fly / don't-fly call: the student and
 * their instructor make the go/no-go decision with an official briefing.
 *
 *   flightCategory()  AWC definitions: LIFR ceil<500 or vis<1; IFR ceil 500–<1000 or vis 1–<3;
 *                     MVFR ceil 1000–3000 or vis 3–5; VFR ceil>3000 and vis>5 (ceiling = lowest BKN/OVC/OVX or VV).
 *   densityAltitude() PHAK rule of thumb: PA = elev + (29.92 − altimeter)·1000; DA = PA + 120·(OAT − ISA),
 *                     ISA = 15 − 2·PA/1000 (°C). Approximate.
 *   windComponents()  Wind and runway alignment are both TRUE (METAR wind is true; the airport feed's
 *                     runway "alignment" is true), so the math needs no magnetic variation.
 */
import { parseVisibilitySm, crosswindKt, headwindKt } from '../weather/kapa.mjs';

export const CATEGORY_ORDER = ['LIFR', 'IFR', 'MVFR', 'VFR'];
export const ADVISORY =
  'Conditions only, not a go/no-go call. You and your instructor make that decision with an official briefing (1800wxbrief.com), NOTAMs and the ATIS.';

const COVER_WORDS = { SKC: 'sky clear', CLR: 'clear below 12,000 ft', CAVOK: 'ceiling and visibility OK', NSC: 'no significant cloud',
  FEW: 'few', SCT: 'scattered', BKN: 'broken', OVC: 'overcast', OVX: 'sky obscured' };

const n0 = (v) => (v == null || v === '' ? null : Number(v));
const fin = (v) => v != null && Number.isFinite(v);
const fmtFt = (ft) => Number(ft).toLocaleString('en-US');

/** Lowest BKN/OVC/OVX layer or vertical visibility, feet AGL. null = no ceiling. */
export function ceilingOf(clouds = [], vertVis = null) {
  let low = null;
  for (const c of clouds || []) {
    const cover = String(c?.cover || '').toUpperCase();
    const base = n0(c?.base);
    if (!['BKN', 'OVC', 'OVX'].includes(cover) || !fin(base)) continue;
    if (low == null || base < low) low = base;
  }
  const vv = n0(vertVis);
  if (fin(vv) && (low == null || vv < low)) low = vv;
  return low;
}

/** AWC flight category. Unknown inputs are treated as unrestricted only when the other is known. */
export function flightCategory(ceilFt, visSm) {
  const c = fin(ceilFt) ? ceilFt : Infinity;
  const v = fin(visSm) ? visSm : Infinity;
  if (!fin(ceilFt) && !fin(visSm)) return null;
  if (c < 500 || v < 1) return 'LIFR';
  if (c < 1000 || v < 3) return 'IFR';
  if (c <= 3000 || v <= 5) return 'MVFR';
  return 'VFR';
}
export const worseCategory = (a, b) => (!a ? b : !b ? a : CATEGORY_ORDER.indexOf(a) <= CATEGORY_ORDER.indexOf(b) ? a : b);

const WX = {
  intensity: { '-': 'light', '+': 'heavy' },
  desc: { MI: 'shallow', PR: 'partial', BC: 'patches of', DR: 'low drifting', BL: 'blowing', SH: 'showers of', TS: 'thunderstorm', FZ: 'freezing' },
  phen: { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail',
    UP: 'unknown precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PY: 'spray',
    PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'duststorm' },
};

/** "-SHRA BR" → "light showers of rain; mist". Unknown tokens are passed through verbatim. */
export function decodeWx(wxString) {
  const s = String(wxString || '').trim();
  if (!s) return '';
  return s.split(/\s+/).map((tok) => {
    let t = tok, words = [];
    if (t === 'FC' || t === '+FC') return t === '+FC' ? 'tornado or waterspout' : 'funnel cloud';
    let vc = false;
    if (t[0] === '-' || t[0] === '+') { words.push(WX.intensity[t[0]]); t = t.slice(1); }
    if (t.startsWith('VC')) { vc = true; t = t.slice(2); }
    const parts = t.match(/.{1,2}/g) || [];
    const out = [];
    let ok = true;
    for (const p of parts) {
      if (WX.desc[p]) out.push(WX.desc[p]);
      else if (WX.phen[p]) out.push(WX.phen[p]);
      else ok = false;
    }
    if (!ok || !out.length) return tok;
    if (out[out.length - 1] === 'showers of') out[out.length - 1] = 'showers';
    let phrase = [...words, ...out].join(' ');
    if (out[0] === 'thunderstorm' && out.length > 1) phrase = [...words, 'thunderstorm with', ...out.slice(1)].join(' ');
    return vc ? `${phrase} in the vicinity` : phrase;
  }).join('; ');
}

/** METAR/TAF wind in plain words. */
export function windWords(wdir, wspd, wgst) {
  const spd = n0(wspd);
  if (!fin(spd)) return 'Wind not reported';
  if (spd === 0 && (n0(wdir) === 0 || wdir == null)) return 'Calm';
  const g = fin(n0(wgst)) ? `, gusting ${n0(wgst)} kt` : '';
  if (String(wdir).toUpperCase() === 'VRB') return `Variable at ${spd} kt${g}`;
  return `From ${String(n0(wdir)).padStart(3, '0')}° at ${spd} kt${g}`;
}

export function skyWords(clouds = [], vertVis = null) {
  const vv = n0(vertVis);
  if (fin(vv)) return `Sky obscured, vertical visibility ${fmtFt(vv)} ft`;
  const layers = (clouds || []).filter((c) => c && c.cover);
  if (!layers.length) return 'No clouds reported';
  return layers.map((c) => {
    const w = COVER_WORDS[String(c.cover).toUpperCase()] || String(c.cover);
    const b = n0(c.base);
    const type = c.type === 'CB' ? ' (cumulonimbus)' : c.type === 'TCU' ? ' (towering cumulus)' : '';
    return fin(b) ? `${w} at ${fmtFt(b)} ft${type}` : w;
  }).join(', ').replace(/^./, (m) => m.toUpperCase());
}

export function visWords(visib) {
  const v = parseVisibilitySm(visib);
  if (!fin(v)) return 'Visibility not reported';
  const plus = /\+$/.test(String(visib));
  return `${v}${plus ? ' or more' : ''} statute mile${v === 1 && !plus ? '' : 's'}`;
}

/** Altimeter in inHg: prefer the raw "A2977" group, else convert the JSON hPa value. */
export function altimeterInHg(row) {
  const m = /\bA(\d{4})\b/.exec(String(row?.rawOb || row?.raw || ''));
  if (m) return Number(m[1]) / 100;
  const h = n0(row?.altim);
  if (!fin(h)) return null;
  return h > 100 ? Math.round(h * 0.0295300 * 100) / 100 : h;
}

export function pressureAltitudeFt(elevFt, altInHg) {
  if (!fin(elevFt) || !fin(altInHg)) return null;
  return elevFt + (29.92 - altInHg) * 1000;
}

/** Density altitude (ft), PHAK rule of thumb. Returns null if any input is missing. */
export function densityAltitudeFt(elevFt, altInHg, oatC) {
  const pa = pressureAltitudeFt(elevFt, altInHg);
  if (pa == null || !fin(oatC)) return null;
  const isa = 15 - 2 * (pa / 1000);
  return pa + 120 * (oatC - isa);
}

/** "17L/35R" + true alignment 178 → [{ end:'17L', hdg:178 }, { end:'35R', hdg:358 }]. */
export function runwayEnds(runways = []) {
  const ends = [];
  for (const rw of runways || []) {
    const id = String(rw?.id || '');
    if (!/\//.test(id)) continue;
    let a = rw.alignment != null ? Number(rw.alignment) : Array.isArray(rw.headings) ? Number(rw.headings[0]) : NaN;
    if (!Number.isFinite(a)) continue;
    a = ((a % 360) + 360) % 360;
    const [e1, e2] = id.split('/');
    const num1 = parseInt(e1, 10) * 10;
    const d = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
    // Assign the alignment to whichever end number it is closer to (labels are magnetic, alignment true).
    const h1 = d(a, num1) <= d((a + 180) % 360, num1) ? a : (a + 180) % 360;
    ends.push({ runway: id, end: e1, hdg: h1 }, { runway: id, end: e2, hdg: (h1 + 180) % 360 });
  }
  return ends;
}

const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

/**
 * Wind components for the likely runway (most headwind). Tower/ATIS assigns the real runway.
 * Variable wind: crosswind could be the full speed. Calm: no favored runway.
 */
export function windComponents(wdir, wspd, wgst, runways = []) {
  const ends = runwayEnds(runways);
  const spd = n0(wspd), gst = n0(wgst);
  if (!ends.length) return { runway: null, note: 'Runway data unavailable', crosswindKt: null, headwindKt: null, gustCrosswindKt: null };
  if (!fin(spd)) return { runway: null, note: 'Wind not reported', crosswindKt: null, headwindKt: null, gustCrosswindKt: null };
  if (spd === 0) return { runway: null, calm: true, note: 'Calm wind: no favored runway; use the ATIS', crosswindKt: 0, headwindKt: 0, gustCrosswindKt: null };
  if (String(wdir).toUpperCase() === 'VRB') {
    const worst = fin(gst) ? gst : spd;
    return { runway: null, variable: true, note: `Variable wind: up to ${worst} kt could be crosswind on any runway`,
      crosswindKt: worst, headwindKt: null, gustCrosswindKt: fin(gst) ? gst : null };
  }
  let best = null;
  for (const e of ends) {
    const hw = headwindKt(wdir, spd, e.hdg);
    if (hw == null) continue;
    if (!best || hw > best.hw + 1e-9) best = { ...e, hw };
  }
  if (!best) return { runway: null, note: 'Wind direction not reported', crosswindKt: null, headwindKt: null, gustCrosswindKt: null };
  const x = crosswindKt(wdir, spd, best.hdg);
  const gx = fin(gst) ? crosswindKt(wdir, gst, best.hdg) : null;
  const diff = ((Number(wdir) - best.hdg + 540) % 360) - 180;
  // Parallel runways share a heading: "17L" + "17R" → "17L/R".
  const same = ends.filter((e) => e.hdg === best.hdg).map((e) => e.end);
  const num = same[0].replace(/[LRC]$/, '');
  const label = same.length > 1 && same.every((e) => e.replace(/[LRC]$/, '') === num)
    ? `${num}${same.map((e) => e.slice(num.length)).filter(Boolean).join('/')}` : best.end;
  return {
    runway: label, runwayHdgTrue: best.hdg,
    crosswindKt: r1(x), headwindKt: r1(best.hw), gustCrosswindKt: r1(gx),
    from: diff === 0 ? 'aligned' : diff > 0 ? 'right' : 'left',
    note: 'Likely runway = most headwind. ATIS/tower assigns the actual runway.',
  };
}

/** Decode one METAR JSON row into the brief's plain-words view. */
export function decodeMetar(row, { elevFt = null, runways = [], now = Date.now() } = {}) {
  if (!row) return null;
  const visSm = parseVisibilitySm(row.visib);
  const ceil = ceilingOf(row.clouds, row.vertVis);
  const computed = flightCategory(ceil, visSm);
  const cat = row.fltCat && CATEGORY_ORDER.includes(row.fltCat) ? row.fltCat : computed;
  const alt = altimeterInHg(row);
  const tempC = n0(row.temp), dewpC = n0(row.dewp);
  const elev = fin(elevFt) ? elevFt : fin(n0(row.elev)) ? Math.round(n0(row.elev) * 3.28084) : null;
  const da = densityAltitudeFt(elev, alt, tempC);
  const obsMs = row.obsTime ? Number(row.obsTime) * 1000 : row.reportTime ? Date.parse(row.reportTime) : null;
  const ageMin = fin(obsMs) ? Math.max(0, Math.round((now - obsMs) / 60000)) : null;
  const spread = fin(tempC) && fin(dewpC) ? Math.round((tempC - dewpC) * 10) / 10 : null;
  const lines = [
    { k: 'Wind', v: windWords(row.wdir, row.wspd, row.wgst) },
    { k: 'Visibility', v: visWords(row.visib) },
    ...(row.wxString ? [{ k: 'Weather', v: decodeWx(row.wxString) }] : []),
    { k: 'Sky', v: skyWords(row.clouds, row.vertVis) },
    { k: 'Ceiling', v: ceil == null ? 'None (no broken or overcast layer)' : `${fmtFt(ceil)} ft AGL` },
    { k: 'Temp / dew point', v: fin(tempC) ? `${tempC}°C / ${fin(dewpC) ? dewpC + '°C' : '—'}${spread != null ? ` (spread ${spread}°C${spread <= 3 ? ', small spread: fog or low cloud can form' : ''})` : ''}` : 'Not reported' },
    { k: 'Altimeter', v: alt != null ? `${alt.toFixed(2)} inHg` : 'Not reported' },
  ];
  return {
    icao: row.icaoId || '', raw: row.rawOb || row.raw || '', name: row.name || '',
    obsTime: fin(obsMs) ? new Date(obsMs).toISOString() : null, ageMin, old: ageMin != null && ageMin > 90,
    category: cat, categoryComputed: computed, ceilingFt: ceil, visSm,
    wdir: row.wdir ?? null, wspd: n0(row.wspd), wgst: n0(row.wgst), tempC, dewpC, altInHg: alt,
    elevFt: elev, densityAltitudeFt: da == null ? null : Math.round(da / 10) * 10,
    densityAboveFieldFt: da == null || elev == null ? null : Math.round((da - elev) / 10) * 10,
    wind: windComponents(row.wdir, row.wspd, row.wgst, runways),
    lines,
  };
}

function periodCategory(p) {
  return flightCategory(ceilingOf(p.clouds, p.vertVis), parseVisibilitySm(p.visib));
}
const PREVAILING = new Set([null, undefined, '', 'FM', 'BECMG']);

/**
 * TAF trend over the lesson window [startSec, endSec] (unix seconds).
 * Prevailing groups (base, FM, BECMG) carry forward any element they don't restate.
 * TEMPO / PROB groups are reported as possibilities, never folded into the main line.
 */
export function tafTrend(tafRow, { startSec, endSec, timeZone = 'UTC' } = {}) {
  if (!tafRow) return { available: false, summary: 'No TAF is issued for this airport. Use a nearby TAF and the GFA for the trend.', periods: [], possibilities: [] };
  const fcsts = Array.isArray(tafRow.fcsts) ? tafRow.fcsts : [];
  const from = Number(tafRow.validTimeFrom), to = Number(tafRow.validTimeTo);
  if (fin(from) && fin(to) && (endSec <= from || startSec >= to)) {
    return { available: true, outside: true, raw: tafRow.rawTAF || '', summary: 'Your lesson window is outside this TAF’s valid period. Check again closer to the lesson.', periods: [], possibilities: [] };
  }
  const prevailing = [];
  let carry = {};
  for (const f of fcsts) {
    if (!PREVAILING.has(f.fcstChange)) continue;
    const merged = f.fcstChange === 'BECMG'
      ? { ...carry, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length))) }
      : { ...f };
    if (f.fcstChange === 'BECMG' && (!f.clouds || !f.clouds.length)) merged.clouds = carry.clouds || [];
    carry = merged;
    prevailing.push(merged);
  }
  const overlaps = (f) => Number(f.timeFrom) < endSec && Number(f.timeTo) > startSec;
  const fmtT = (sec) => hhmm(sec, timeZone);
  const periods = prevailing.filter(overlaps).map((p) => ({
    from: Number(p.timeFrom), to: Number(p.timeTo), fromLabel: fmtT(Math.max(Number(p.timeFrom), startSec)),
    category: periodCategory(p), wind: windWords(p.wdir, p.wspd, p.wgst), wspd: n0(p.wspd), wgst: n0(p.wgst),
    wx: p.wxString ? decodeWx(p.wxString) : '', ceilingFt: ceilingOf(p.clouds, p.vertVis), visSm: parseVisibilitySm(p.visib),
    llws: p.wshearHgt != null ? 'Low-level wind shear' : '',
  }));
  const possibilities = fcsts.filter((f) => !PREVAILING.has(f.fcstChange) && overlaps(f)).map((f) => {
    const kind = f.fcstChange === 'TEMPO' ? 'TEMPO' : f.probability ? `PROB${f.probability}` : String(f.fcstChange || 'PROB');
    return {
      kind, from: Number(f.timeFrom), to: Number(f.timeTo), window: `${fmtT(Number(f.timeFrom))}–${fmtT(Number(f.timeTo))}`,
      category: periodCategory(f), wind: f.wspd != null ? windWords(f.wdir, f.wspd, f.wgst) : '', wx: f.wxString ? decodeWx(f.wxString) : '',
      odds: kind === 'TEMPO' ? 'temporary changes expected for less than half of that period'
        : kind.startsWith('PROB') ? `${f.probability}% chance` : 'possible',
    };
  });
  return { available: true, raw: tafRow.rawTAF || '', issueTime: tafRow.issueTime || null, periods, possibilities, summary: trendSummary(periods, possibilities) };
}

/** Plain odds-style sentence. Describes the forecast; never says go or cancel. */
export function trendSummary(periods = [], possibilities = []) {
  if (!periods.length) return 'The TAF has no main forecast for your lesson window.';
  const cats = periods.map((p) => p.category).filter(Boolean);
  const first = cats[0], last = cats[cats.length - 1];
  const worst = cats.reduce(worseCategory, null);
  let s;
  if (cats.every((c) => c === first)) s = `Main forecast: conditions holding ${first} through the window.`;
  else {
    const idx = (c) => CATEGORY_ORDER.indexOf(c);
    const change = periods.find((p, i) => i > 0 && p.category !== periods[i - 1].category);
    const dir = idx(last) > idx(first) ? 'improving' : idx(last) < idx(first) ? 'lowering' : 'changing';
    s = `Main forecast: ${first} ${dir} to ${last} around ${change?.fromLabel || 'mid-window'}${worst !== first && worst !== last ? ` (dips to ${worst} in between)` : ''}.`;
  }
  const maxWind = Math.max(...periods.map((p) => Math.max(p.wspd || 0, p.wgst || 0)));
  if (maxWind >= 15) s += ` Wind forecast up to ${maxWind} kt.`;
  const shear = periods.find((p) => p.llws);
  if (shear) s += ` ${shear.llws} forecast.`;
  const worse = possibilities.filter((p) => p.category && CATEGORY_ORDER.indexOf(p.category) < CATEGORY_ORDER.indexOf(worst || 'VFR'));
  const notable = worse.length ? worse : possibilities.filter((p) => p.wx || p.wind);
  for (const p of notable.slice(0, 2)) {
    s += ` ${p.kind} ${p.window}: ${p.odds} of ${[p.category, p.wx, p.wind].filter(Boolean).join(', ')}.`;
  }
  if (!possibilities.length) s += ' No TEMPO or PROB groups in the window.';
  return s;
}

/** "14:05 MST" in the given IANA zone (falls back to UTC). */
export function hhmm(sec, timeZone = 'UTC') {
  const d = new Date(sec * 1000);
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC', hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short' }).format(d);
  } catch {
    return d.toISOString().slice(11, 16) + ' UTC';
  }
}
