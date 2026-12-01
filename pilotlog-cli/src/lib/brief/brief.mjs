/**
 * Pre-Lesson Brief — view model. Combines the weather feed, the lesson's ACS focus and the
 * before-you-leave checklist into one object the page (and /api/cockpit/brief) renders.
 * No go/no-go output anywhere: conditions, trend and the student's own minimums only.
 */
import { normalizeIcao } from '../weather/fetch.mjs';
import { decodeMetar, tafTrend, hhmm, ADVISORY } from './weather.mjs';
import { matchLesson, LESSONS, ACS_DOC, ACS_URL } from './lessons.mjs';
import { DEFAULT_LIMITS } from '../replay/todaysCall.mjs';

export const DEFAULT_HOME = 'KAPA';
export const DEFAULT_ALT = 'KCFO';
export const DEFAULT_TZ = 'America/Denver';

export const BRING = [
  { id: 'logbook', label: 'Logbook', note: 'Your instructor signs it today' },
  { id: 'medical', label: 'Medical certificate', note: 'Must be on you when you fly solo (14 CFR 61.3)' },
  { id: 'cert', label: 'Student pilot certificate', note: 'Must be on you when you fly solo (14 CFR 61.3)' },
  { id: 'id', label: 'Government photo ID', note: 'Must be on you when you fly solo (14 CFR 61.3)' },
  { id: 'headset', label: 'Headset', note: 'Spare batteries if it has ANR' },
];

function tzOk(tz) { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } }

function zonedParts(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ms)).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return p;
}
/** Local wall time (y, m, d, hh, mm in tz) → epoch ms. */
export function zonedToEpoch(y, mo, d, hh, mm, tz) {
  let guess = Date.UTC(y, mo - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(guess, tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess -= asUtc - Date.UTC(y, mo - 1, d, hh, mm);
  }
  return guess;
}

/**
 * Lesson window from ?at=HH:MM (local to tz) and ?dur=hours. A time more than 30 min in the past means tomorrow.
 * Default: the next half hour, 2 hours long.
 */
export function lessonWindow({ at = '', dur = '', timeZone = DEFAULT_TZ, now = Date.now() } = {}) {
  const tz = tzOk(timeZone) ? timeZone : 'UTC';
  let hours = Number(dur);
  if (!Number.isFinite(hours) || hours < 0.5 || hours > 6) hours = 2;
  hours = Math.round(hours * 2) / 2;
  let startMs;
  const m = /^([01]?\d|2[0-3]):?([0-5]\d)$/.exec(String(at || '').trim());
  if (m) {
    const p = zonedParts(now, tz);
    startMs = zonedToEpoch(p.year, p.month, p.day, Number(m[1]), Number(m[2]), tz);
    if (startMs < now - 30 * 60000) {
      const t = zonedParts(now + 24 * 3600000, tz);
      startMs = zonedToEpoch(t.year, t.month, t.day, Number(m[1]), Number(m[2]), tz);
    }
  } else {
    startMs = Math.ceil(now / 1800000) * 1800000;
  }
  const startSec = Math.floor(startMs / 1000), endSec = startSec + Math.round(hours * 3600);
  const p = zonedParts(startMs, tz);
  return {
    startSec, endSec, hours, timeZone: tz,
    at: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
    label: `${hhmm(startSec, tz)} → ${hhmm(endSec, tz)}`,
    day: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(startMs)),
    leadMin: Math.round((startMs - now) / 60000),
  };
}

/** Resolve the two airports: query override (validated) → saved settings → KAPA / KCFO. */
export function briefAirports(settings = {}, query = {}, { allowOverride = true } = {}) {
  const pick = (q, s, d) => (allowOverride && normalizeIcao(q)) || normalizeIcao(s) || d;
  const home = pick(query.home, settings.homeAirport, DEFAULT_HOME);
  let alt = pick(query.alt, settings.alternateAirport, DEFAULT_ALT);
  if (alt === home) alt = home === DEFAULT_ALT ? DEFAULT_HOME : DEFAULT_ALT;
  return { home, alt };
}

function airportRunways(apt) {
  return (apt?.runways || []).filter((r) => r && /\//.test(String(r.id)) && Number.isFinite(Number(r.alignment)))
    .map((r) => ({ id: String(r.id), alignment: Number(r.alignment), length: r.dimension || '' }));
}

/** The student's own minimums vs. current numbers. Facts only (no verdict). */
export function minimumsCheck(m, limits = {}) {
  if (!m) return [];
  const L = { ...DEFAULT_LIMITS, ...(limits || {}) };
  const rows = [];
  const add = (label, value, limit, beyond, unit) => rows.push({ label, value, limit, unit, beyond: value == null ? null : beyond });
  add('Crosswind', m.wind?.crosswindKt ?? null, L.maxCrosswindKt, (m.wind?.crosswindKt ?? 0) > L.maxCrosswindKt, 'kt');
  add('Gust', m.wgst ?? null, L.maxGustKt, (m.wgst ?? 0) > L.maxGustKt, 'kt');
  add('Wind', m.wspd ?? null, L.maxWindKt, (m.wspd ?? 0) > L.maxWindKt, 'kt');
  add('Ceiling', m.ceilingFt, L.minCeilingFt, m.ceilingFt != null && m.ceilingFt < L.minCeilingFt, 'ft');
  add('Visibility', m.visSm, L.minVisibilitySm, m.visSm != null && m.visSm < L.minVisibilitySm, 'SM');
  if (m.ceilingFt == null) rows[3].value = 'none';
  return rows;
}

function stationBrief(id, raw, window, limits, now) {
  const st = raw?.stations?.[id] || null;
  const apt = st?.airport || null;
  const runways = airportRunways(apt);
  const elevFt = Number.isFinite(Number(apt?.elev)) ? Math.round(Number(apt.elev) * 3.28084) : null;
  const metar = st?.metar ? decodeMetar(st.metar, { elevFt, runways, now }) : null;
  const trend = st?.tafError
    ? { available: false, summary: 'TAF feed unavailable right now. Check the TAF on aviationweather.gov or 1800wxbrief.com.', periods: [], possibilities: [] }
    : tafTrend(st?.taf || null, window);
  const name = String(apt?.name || st?.metar?.name || '').trim().replace(/\s+/g, ' ');
  return {
    icao: id, name, elevFt: elevFt ?? metar?.elevFt ?? null, runways: runways.map((r) => r.id),
    available: !!metar, metar, trend, minimums: minimumsCheck(metar, limits),
  };
}

/**
 * @param {{ raw, home, alt, lessonInput, window, settings, demo, signedIn, hasCountdown, now }} p
 */
export function buildBrief({ raw, home, alt, lessonInput = '', syllabus = null, window, settings = {}, demo = false, signedIn = false, hasCountdown = false, now = Date.now() }) {
  const lesson = matchLesson(lessonInput || '');
  const feedDown = !raw || raw.ok === false;
  return {
    demo, signedIn,
    generatedAt: new Date(now).toISOString(),
    advisory: ADVISORY,
    feed: {
      source: demo ? 'SAMPLE data (not real weather)' : 'aviationweather.gov Data API',
      ok: !feedDown, stale: !!raw?.stale, staleMin: raw?.staleMin ?? null, error: raw?.error || null,
      fetchedAt: raw?.fetchedAt || null,
      message: feedDown
        ? 'Live weather is unavailable right now (aviationweather.gov did not answer). Get your weather from 1800wxbrief.com, ForeFlight or the ATIS before you go.'
        : raw?.stale ? `Showing the last good weather from ${raw.staleMin ?? '?'} min ago; the live feed is not answering.` : null,
    },
    window,
    airports: [stationBrief(home, raw, window, settings.limits, now), stationBrief(alt, raw, window, settings.limits, now)],
    lesson: {
      ...lesson, presets: LESSONS.map((l) => ({ id: l.id, label: l.label })), doc: ACS_DOC, docUrl: ACS_URL,
      // Set when the brief was opened from a Training syllabus card (?lesson=<slug>): the page shows its number and title.
      syllabus: syllabus ? { slug: syllabus.slug, n: syllabus.n, title: syllabus.title, tags: [...syllabus.tags] } : null,
    },
    route: routeLegs({ home, alt, lesson, settings }),
    bring: BRING,
    next: hasCountdown
      ? { href: '/cockpit/countdown', label: 'Checkride countdown', note: 'See what’s left before your checkride' }
      : { href: '/cockpit/training', label: 'Training progress', note: 'Hours and endorsements toward your checkride' },
  };
}

/**
 * Route & leg summary for the brief (what the old Flight Plan page showed, folded in). Local practice-area flight by
 * default; an XC lesson (cross-country / navigation presets) gets a navigation-leg version. Facts and prompts only.
 */
export function routeLegs({ home, alt, lesson, settings = {} }) {
  const xc = (lesson?.matched || []).some((m) => m.id === 'xc-prep');
  const focus = (lesson?.matched || []).map((m) => m.label).join(' + ');
  const legs = xc
    ? [
        { from: home, to: 'First checkpoint', note: 'Depart per local procedures; fly pilotage and dead reckoning as planned' },
        { from: 'First checkpoint', to: 'Destination', note: 'Check ETE and fuel against the plan at each checkpoint' },
        { from: 'Destination', to: home, note: `Plan the return and a diversion option (alternate ${alt})` },
      ]
    : [
        { from: home, to: 'Practice area', note: 'Depart per local procedures; remain clear of overlying airspace' },
        { from: 'Practice area', to: 'Practice area', note: focus ? `${focus}, as briefed` : 'Maneuvers as briefed' },
        { from: 'Practice area', to: home, note: 'Return via a published VFR landmark; get ATIS/AWOS early' },
      ];
  const ac = typeof settings?.aircraftLabel === 'string' ? settings.aircraftLabel.trim() : '';
  return {
    kind: xc ? 'xc' : 'local',
    title: xc ? 'Cross-country route & legs' : 'Local route & legs',
    legs,
    frequencies: `Frequencies: use the current Chart Supplement for ${home}.`,
    fuel: `Plan at least 30 min day / 45 min night VFR fuel reserve (14 CFR 91.151)${ac ? ` and confirm ${ac} fuel burn in the POH` : ' and confirm fuel burn in your POH'}.`,
    note: 'Planning aid for you and your CFI. Check the sectional for airspace; this is not a flight plan filing.',
  };
}

/** Synthetic weather in the exact shape fetchBriefWeather returns. Clearly labeled SAMPLE. */
export function sampleBriefWeather(now = Date.now()) {
  const t0 = Math.floor(now / 3600000) * 3600; // top of the hour (sec)
  const obs = t0 - 7 * 60;
  return {
    ok: true, stale: false, sample: true, fetchedAt: new Date(now).toISOString(),
    stations: {
      KAPA: {
        airport: { icaoId: 'KAPA', name: 'DENVER/CENTENNIAL', elev: 1794, runways: [
          { id: '10/28', alignment: 111, dimension: '4800x75' }, { id: '17L/35R', alignment: 178, dimension: '10001x100' }, { id: '17R/35L', alignment: 178, dimension: '7001x75' }] },
        metar: { icaoId: 'KAPA', name: 'SAMPLE', obsTime: obs, temp: 14, dewp: -3, wdir: 210, wspd: 11, wgst: 18, visib: '10+', altim: 1013.2,
          clouds: [{ cover: 'FEW', base: 8000 }, { cover: 'BKN', base: 14000 }], fltCat: 'VFR',
          rawOb: 'METAR KAPA 000000Z 21011G18KT 10SM FEW080 BKN140 14/M03 A2992 RMK SAMPLE DATA' },
        taf: { icaoId: 'KAPA', validTimeFrom: t0 - 3600, validTimeTo: t0 + 23 * 3600, rawTAF: 'TAF KAPA SAMPLE 21010G18KT P6SM FEW080 BKN140 FM+3H 25014G24KT P6SM BKN060 PROB30 SHRA BKN025 (SAMPLE DATA)',
          fcsts: [
            { timeFrom: t0 - 3600, timeTo: t0 + 3 * 3600, fcstChange: null, wdir: 210, wspd: 10, wgst: 18, visib: '6+', clouds: [{ cover: 'FEW', base: 8000 }, { cover: 'BKN', base: 14000 }] },
            { timeFrom: t0 + 3 * 3600, timeTo: t0 + 23 * 3600, fcstChange: 'FM', wdir: 250, wspd: 14, wgst: 24, visib: '6+', clouds: [{ cover: 'BKN', base: 6000 }] },
            { timeFrom: t0 + 2 * 3600, timeTo: t0 + 5 * 3600, fcstChange: 'PROB', probability: 30, visib: 5, wxString: '-SHRA', clouds: [{ cover: 'BKN', base: 2500 }] },
          ] },
        tafError: null,
      },
      KCFO: {
        airport: { icaoId: 'KCFO', name: 'DENVER/COLORADO AIR AND SPACE PORT', elev: 1681, runways: [
          { id: '08/26', alignment: 91, dimension: '8002x100' }, { id: '17/35', alignment: 180, dimension: '8000x100' }] },
        metar: { icaoId: 'KCFO', name: 'SAMPLE', obsTime: obs + 120, temp: 13, dewp: -4, wdir: 230, wspd: 9, wgst: null, visib: '10+', altim: 1013.5,
          clouds: [{ cover: 'SCT', base: 9000 }], fltCat: 'VFR', rawOb: 'METAR KCFO 000000Z 23009KT 10SM SCT090 13/M04 A2993 SAMPLE DATA' },
        taf: { icaoId: 'KCFO', validTimeFrom: t0 - 3600, validTimeTo: t0 + 23 * 3600, rawTAF: 'TAF KCFO SAMPLE 23009KT P6SM SCT090 (SAMPLE DATA)',
          fcsts: [{ timeFrom: t0 - 3600, timeTo: t0 + 23 * 3600, fcstChange: null, wdir: 230, wspd: 9, visib: '6+', clouds: [{ cover: 'SCT', base: 9000 }] }] },
        tafError: null,
      },
    },
  };
}
