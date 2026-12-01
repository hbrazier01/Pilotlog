/**
 * Pre-Lesson Brief: weather decoding, crosswind/density-altitude math, TAF trend wording (never a verdict),
 * ACS mapping verified against the FAA-S-ACS-6C excerpt, aviationweather.gov client (mocked fetch: cache,
 * 204, outage, stale fallback), and routes (legacy + signed-out SAMPLE). No network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  ceilingOf, flightCategory, decodeWx, windWords, decodeMetar, densityAltitudeFt, pressureAltitudeFt,
  runwayEnds, windComponents, tafTrend, trendSummary, altimeterInHg, ADVISORY,
} from '../pilotlog-cli/src/lib/brief/weather.mjs';
import { ACS_SKILLS, ACS_TASKS, ACS_OBJECTIVES, LESSONS, matchLesson, ACS_DOC } from '../pilotlog-cli/src/lib/brief/lessons.mjs';
import { fetchBriefWeather, clearBriefCache, AWC_API, WX_CACHE_MS } from '../pilotlog-cli/src/lib/brief/fetch.mjs';
import { buildBrief, lessonWindow, briefAirports, sampleBriefWeather, minimumsCheck, zonedToEpoch } from '../pilotlog-cli/src/lib/brief/brief.mjs';
import { renderBriefPage } from '../pilotlog-cli/src/lib/brief/briefPage.mjs';
import { PPL_ASEL_ACS, acsTaskId } from '../pilotlog-cli/src/lib/checkride/acs.mjs';
import { sanitizeSettings, writeSettings } from '../pilotlog-cli/src/lib/cockpit/settings.mjs';
import { registerCockpitRoutes } from '../pilotlog-cli/src/cockpitRoutes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AWC = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures/awc-kapa-kcfo-2026-11-30.json'), 'utf8'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Verdict-style output the brief must never produce (the student makes the call).
const VERDICT_RE = [/\bNO-GO\b|\bGO\b(?!-)|\bCAUTION\b/, /"decision"|cancel (the|your) (lesson|flight)|don[’']t fly|(?<!not )safe to fly|unsafe to fly|good to go|you should (not )?fly/i];
const VERDICT = { test: (s) => VERDICT_RE.some((r) => r.test(s)) };
const kapaMetar = AWC.metar.find((r) => r.icaoId === 'KAPA');
const kapaApt = AWC.airport.find((r) => r.icaoId === 'KAPA');

/** fetch stub: routes by product, counts calls, records URLs + headers. */
function stubFetch(handlers) {
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url: String(url), ua: opts.headers?.['User-Agent'] });
    const product = /\/api\/data\/(\w+)\?/.exec(String(url))?.[1];
    const h = handlers[product];
    if (!h) throw new Error('unexpected ' + url);
    const r = await h(String(url));
    if (r instanceof Error) throw r;
    const status = r?.status ?? 200;
    return { status, ok: status >= 200 && status < 300, json: async () => (r?.body ?? r) };
  };
  f.calls = calls;
  return f;
}
const goodHandlers = () => ({ metar: () => AWC.metar, taf: () => AWC.taf, airport: () => AWC.airport });

// ── decoding ────────────────────────────────────────────────────────────────
test('flight category follows AWC boundaries (ceiling and visibility)', () => {
  assert.equal(flightCategory(null, 10), 'VFR');
  assert.equal(flightCategory(3100, 6), 'VFR');
  assert.equal(flightCategory(3000, 10), 'MVFR');
  assert.equal(flightCategory(null, 5), 'MVFR');
  assert.equal(flightCategory(1000, 10), 'MVFR');
  assert.equal(flightCategory(999, 10), 'IFR');
  assert.equal(flightCategory(5000, 2.5), 'IFR');
  assert.equal(flightCategory(499, 10), 'LIFR');
  assert.equal(flightCategory(5000, 0.75), 'LIFR');
  assert.equal(flightCategory(null, null), null);
});

test('ceiling = lowest BKN/OVC/OVX or vertical visibility; FEW/SCT never count', () => {
  assert.equal(ceilingOf([{ cover: 'FEW', base: 500 }, { cover: 'SCT', base: 900 }]), null);
  assert.equal(ceilingOf([{ cover: 'SCT', base: 900 }, { cover: 'BKN', base: 4000 }, { cover: 'OVC', base: 2500 }]), 2500);
  assert.equal(ceilingOf([{ cover: 'OVX', base: 0 }]), 0);
  assert.equal(ceilingOf([{ cover: 'BKN', base: 1200 }], 300), 300);
});

test('present weather decodes into plain words; unknown tokens pass through', () => {
  assert.equal(decodeWx('-SHRA BR'), 'light showers of rain; mist');
  assert.equal(decodeWx('+TSRA'), 'heavy thunderstorm with rain');
  assert.equal(decodeWx('VCSH'), 'showers in the vicinity');
  assert.equal(decodeWx('TS'), 'thunderstorm');
  assert.equal(decodeWx('FZFG'), 'freezing fog');
  assert.equal(decodeWx('-SN'), 'light snow');
  assert.equal(decodeWx('ZZZZ'), 'ZZZZ');
  assert.equal(decodeWx(''), '');
});

test('wind words: calm, variable, gusts', () => {
  assert.equal(windWords(0, 0), 'Calm');
  assert.equal(windWords('VRB', 6), 'Variable at 6 kt');
  assert.equal(windWords(20, 3), 'From 020° at 3 kt');
  assert.equal(windWords(270, 15, 25), 'From 270° at 15 kt, gusting 25 kt');
});

test('real KAPA METAR decodes to plain words with category, altimeter and density altitude', () => {
  const m = decodeMetar(kapaMetar, { elevFt: Math.round(kapaApt.elev * 3.28084), runways: kapaApt.runways, now: Date.parse('2026-11-30T19:20:00Z') });
  assert.equal(m.icao, 'KAPA');
  assert.equal(m.category, 'VFR');
  assert.equal(m.altInHg, 29.77); // from the raw "A2977" group
  assert.equal(m.ceilingFt, 22000);
  const by = Object.fromEntries(m.lines.map((l) => [l.k, l.v]));
  assert.equal(by.Wind, 'From 020° at 3 kt');
  assert.equal(by.Visibility, '10 or more statute miles');
  assert.equal(by.Sky, 'Few at 9,000 ft, scattered at 14,000 ft, broken at 22,000 ft');
  assert.equal(by.Ceiling, '22,000 ft AGL');
  assert.match(by['Temp / dew point'], /^15°C \/ -10°C \(spread 25°C\)$/);
  assert.equal(by.Altimeter, '29.77 inHg');
  assert.equal(m.ageMin, 27);
  // DA by hand: elev 5886, PA = 5886 + (29.92 − 29.77)·1000 = 6036, ISA = 15 − 2·6.036 = 2.928, DA = 6036 + 120·12.072 = 7484.6
  assert.equal(m.densityAltitudeFt, 7480);
});

test('altimeter: raw A-group preferred, hPa converted when raw has none', () => {
  assert.equal(altimeterInHg({ rawOb: 'METAR X 02003KT A3012', altim: 1000 }), 30.12);
  assert.equal(altimeterInHg({ rawOb: 'METAR X Q1013', altim: 1013.25 }), 29.92);
  assert.equal(altimeterInHg({}), null);
});

test('density altitude rule of thumb: textbook cases and missing inputs', () => {
  assert.equal(pressureAltitudeFt(5000, 29.92), 5000);
  assert.equal(densityAltitudeFt(5000, 29.92, 30), 8000); // ISA at 5,000 ft = 5 °C → +25 °C × 120
  assert.equal(densityAltitudeFt(0, 29.92, 15), 0);
  assert.equal(Math.round(densityAltitudeFt(0, 30.92, 15)), -1240); // PA −1,000, ISA 17 °C, OAT 15 °C → −1,000 − 240
  assert.equal(densityAltitudeFt(null, 29.92, 15), null);
  assert.equal(densityAltitudeFt(5000, null, 15), null);
});

// ── crosswind ───────────────────────────────────────────────────────────────
test('runway ends map true alignment to the right end number', () => {
  const ends = runwayEnds(kapaApt.runways);
  const get = (e) => ends.find((x) => x.end === e)?.hdg;
  assert.equal(get('17L'), 178); assert.equal(get('35R'), 358);
  assert.equal(get('10'), 111); assert.equal(get('28'), 291);
  assert.ok(!ends.some((e) => e.runway === 'H1'), 'helipad skipped');
  // Alignment given for the high end still lands on the right numbers
  const r = runwayEnds([{ id: '09/27', alignment: 272 }]);
  assert.deepEqual(r.map((e) => [e.end, e.hdg]), [['09', 92], ['27', 272]]);
});

test('crosswind math: 30° off = half, 90° off = full, picks most headwind, reports gust crosswind', () => {
  const rw = [{ id: '18/36', alignment: 180 }];
  const a = windComponents(210, 20, null, rw);
  assert.equal(a.runway, '18'); assert.equal(a.crosswindKt, 10); assert.equal(a.headwindKt, 17.3); assert.equal(a.from, 'right');
  const b = windComponents(90, 15, 25, rw);
  assert.equal(b.crosswindKt, 15); assert.equal(b.gustCrosswindKt, 25); assert.equal(Math.abs(b.headwindKt), 0);
  const c = windComponents(350, 12, null, rw);
  assert.equal(c.runway, '36'); assert.equal(c.from, 'left'); assert.equal(c.crosswindKt, 2.1);
  // Never prefers a tailwind end
  const d = windComponents(10, 10, null, [{ id: '17/35', alignment: 178 }, { id: '10/28', alignment: 111 }]);
  assert.equal(d.runway, '35'); assert.ok(d.headwindKt > 0);
  assert.equal(windComponents(350, 10, null, kapaApt.runways).runway, '35R/L', 'parallel runways shown together');
});

test('crosswind edge cases: calm, variable, no runway data, no wind', () => {
  const rw = [{ id: '18/36', alignment: 180 }];
  assert.equal(windComponents(0, 0, null, rw).calm, true);
  const v = windComponents('VRB', 6, 14, rw);
  assert.equal(v.variable, true); assert.equal(v.crosswindKt, 14); assert.equal(v.runway, null);
  assert.equal(windComponents(200, 10, null, []).crosswindKt, null);
  assert.equal(windComponents(null, null, null, rw).crosswindKt, null);
});

// ── TAF trend ───────────────────────────────────────────────────────────────
const T0 = 1796061600; // 2026-11-30T18:00Z
const tafRow = (fcsts, from = T0, to = T0 + 24 * 3600) => ({ icaoId: 'KXXX', validTimeFrom: from, validTimeTo: to, rawTAF: 'TAF KXXX', fcsts });
const VFRp = (a, b, extra = {}) => ({ timeFrom: a, timeTo: b, fcstChange: null, wdir: 180, wspd: 8, visib: '6+', clouds: [{ cover: 'FEW', base: 8000 }], ...extra });

test('TAF trend: holding VFR across the window (real KAPA TAF)', () => {
  const t = tafTrend(AWC.taf[0], { startSec: T0 + 3600, endSec: T0 + 3 * 3600 + 1800, timeZone: 'America/Denver' });
  assert.equal(t.available, true);
  assert.ok(t.periods.length >= 2);
  assert.ok(t.periods.every((p) => p.category === 'VFR'));
  assert.match(t.summary, /^Main forecast: conditions holding VFR through the window\./);
  assert.match(t.summary, /No TEMPO or PROB groups/);
});

test('TAF trend: lowering, BECMG carry-forward, TEMPO and PROB as odds', () => {
  const row = tafRow([
    VFRp(T0, T0 + 2 * 3600),
    { timeFrom: T0 + 2 * 3600, timeTo: T0 + 6 * 3600, fcstChange: 'FM', wdir: 300, wspd: 16, wgst: 26, visib: 4, clouds: [{ cover: 'BKN', base: 2500 }] },
    { timeFrom: T0 + 3 * 3600, timeTo: T0 + 5 * 3600, fcstChange: 'TEMPO', visib: 2, wxString: '-SN', clouds: [{ cover: 'OVC', base: 800 }] },
    { timeFrom: T0 + 1 * 3600, timeTo: T0 + 2 * 3600, fcstChange: 'PROB', probability: 30, wxString: 'TSRA', clouds: [{ cover: 'BKN', base: 4000, type: 'CB' }] },
  ]);
  const t = tafTrend(row, { startSec: T0, endSec: T0 + 4 * 3600, timeZone: 'UTC' });
  assert.deepEqual(t.periods.map((p) => p.category), ['VFR', 'MVFR']);
  assert.match(t.summary, /Main forecast: VFR lowering to MVFR around 20:00 UTC\./);
  assert.match(t.summary, /Wind forecast up to 26 kt\./);
  assert.match(t.summary, /TEMPO 21:00 UTC–23:00 UTC: temporary changes expected for less than half of that period of IFR, light snow\./);
  const prob = t.possibilities.find((p) => p.kind === 'PROB30');
  assert.equal(prob.odds, '30% chance');
  assert.ok(!VERDICT.test(t.summary));

  const becmg = tafRow([VFRp(T0, T0 + 6 * 3600), { timeFrom: T0 + 3600, timeTo: T0 + 6 * 3600, fcstChange: 'BECMG', wdir: 250, wspd: 12, visib: null, clouds: [] }]);
  const tb = tafTrend(becmg, { startSec: T0, endSec: T0 + 3 * 3600 });
  assert.equal(tb.periods[1].category, 'VFR', 'BECMG keeps earlier visibility/clouds it does not restate');
  assert.equal(tb.periods[1].wind, 'From 250° at 12 kt');
});

test('TAF trend: improving, no TAF, window outside validity', () => {
  const up = tafRow([VFRp(T0, T0 + 2 * 3600, { visib: 2, clouds: [{ cover: 'OVC', base: 700 }] }), { ...VFRp(T0 + 2 * 3600, T0 + 8 * 3600), fcstChange: 'FM' }]);
  assert.match(tafTrend(up, { startSec: T0, endSec: T0 + 4 * 3600 }).summary, /IFR improving to VFR around/);
  assert.match(tafTrend(null, { startSec: T0, endSec: T0 + 3600 }).summary, /No TAF is issued/);
  const out = tafTrend(tafRow([VFRp(T0, T0 + 3600)], T0, T0 + 3600), { startSec: T0 + 7200, endSec: T0 + 9000 });
  assert.equal(out.outside, true);
  assert.equal(trendSummary([], []), 'The TAF has no main forecast for your lesson window.');
});

// ── ACS mapping ─────────────────────────────────────────────────────────────
test('every ACS code, title and standard is verbatim FAA-S-ACS-6C (checked against the PDF excerpt)', () => {
  const rows = fs.readFileSync(path.join(HERE, 'fixtures/acs6c-skills-excerpt.tsv'), 'utf8').split('\n')
    .filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  const ref = { skill: {}, task: {}, objective: {} };
  for (const [k, c, t] of rows) ref[k][c] = t;
  assert.equal(ACS_DOC, 'FAA-S-ACS-6C');
  for (const [c, t] of Object.entries(ACS_SKILLS)) assert.equal(t, ref.skill[c], `skill ${c} drifted from ACS-6C`);
  for (const [c, t] of Object.entries(ACS_TASKS)) assert.equal(t, ref.task[c], `task ${c} title drifted from ACS-6C`);
  for (const [c, t] of Object.entries(ACS_OBJECTIVES)) assert.equal(t, ref.objective[c], `objective ${c} drifted`);
  assert.equal(Object.keys(ref.skill).length, Object.keys(ACS_SKILLS).length);
});

test('every lesson preset maps only to real ASEL tasks/elements, and agrees with the checklist codes', () => {
  const asel = new Set(PPL_ASEL_ACS.flatMap((a) => a.tasks.map(([l]) => acsTaskId(a.area, l))));
  for (const l of LESSONS) {
    const m = matchLesson(l.id);
    assert.deepEqual(m.matched.map((x) => x.id), [l.id]);
    assert.ok(m.tasks.length > 0, l.id);
    for (const t of m.tasks) {
      assert.ok(asel.has(t.code), `${l.id}: ${t.code} not an ASEL task`);
      for (const s of t.standards) assert.ok(s.id.startsWith(t.code + '.S'), s.id);
      if (!t.standards.length) assert.ok(t.objective, `${t.code} needs an objective`);
    }
  }
});

test('lesson text matching: typed lessons, combos, nothing invented for unknown text', () => {
  const st = matchLesson('stalls and steep turns');
  assert.deepEqual(st.matched.map((m) => m.id), ['stalls', 'steep-turns']);
  assert.deepEqual(st.tasks.map((t) => t.code), ['PA.V.A', 'PA.VII.B', 'PA.VII.C', 'PA.VII.D']);
  const steep = st.tasks.find((t) => t.code === 'PA.V.A');
  assert.ok(steep.standards.some((s) => s.text === 'Maintain the entry altitude ±100 feet, airspeed ±10 knots, bank ±5°, and roll out on the entry heading ±10°.'));
  assert.deepEqual(matchLesson('Pattern work').matched.map((m) => m.id), ['pattern']);
  assert.deepEqual(matchLesson('touch-and-goes at the home field').matched.map((m) => m.id), ['pattern']);
  assert.deepEqual(matchLesson('XC prep').matched.map((m) => m.id), ['xc-prep']);
  assert.deepEqual(matchLesson('short field landings').matched.map((m) => m.id), ['short-soft']);
  assert.deepEqual(matchLesson('crosswind landings').matched.map((m) => m.id), ['landings']);
  assert.equal(matchLesson('exactly').matched.length, 0, '"xc" must not match inside a word');
  const none = matchLesson('basket weaving');
  assert.deepEqual(none.tasks, []);
  const pattern = matchLesson('pattern').tasks.find((t) => t.code === 'PA.III.B');
  assert.ok(pattern.standards.some((s) => s.text.includes('±100 feet') && s.text.includes('±10 knots')));
  assert.equal(matchLesson('night').tasks[0].standards.length, 0);
});

// ── client: caching, 204, outage ────────────────────────────────────────────
test('fetch: one combined request per product, User-Agent set, 5-min cache, force refresh', async () => {
  clearBriefCache();
  const f = stubFetch(goodHandlers());
  const now = Date.parse('2026-11-30T19:20:00Z');
  const a = await fetchBriefWeather({ ids: ['kapa', 'KCFO'], fetchImpl: f, now });
  assert.equal(a.ok, true); assert.equal(a.cached, false);
  assert.deepEqual(f.calls.map((c) => c.url).sort(), [
    `${AWC_API}/airport?ids=KAPA,KCFO&format=json`, `${AWC_API}/metar?ids=KAPA,KCFO&format=json`, `${AWC_API}/taf?ids=KAPA,KCFO&format=json`]);
  assert.ok(f.calls.every((c) => /^PilotLog\//.test(c.ua)));
  assert.equal(a.stations.KAPA.metar.icaoId, 'KAPA');
  assert.equal(a.stations.KCFO.taf, null, 'KCFO had no TAF in the capture');
  const b = await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now: now + WX_CACHE_MS - 1000 });
  assert.equal(b.cached, true); assert.equal(f.calls.length, 3);
  await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now: now + WX_CACHE_MS + 1000 });
  assert.equal(f.calls.length, 5, 'expired → metar + taf again; airport data still cached (24 h)');
  await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now: now + WX_CACHE_MS + 2000, force: true });
  assert.equal(f.calls.length, 7);
});

test('fetch: concurrent callers share one in-flight request', async () => {
  clearBriefCache();
  let release;
  const gate = new Promise((r) => { release = r; });
  const f = stubFetch({ metar: async () => { await gate; return AWC.metar; }, taf: () => AWC.taf, airport: () => AWC.airport });
  const p1 = fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f });
  const p2 = fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f });
  release();
  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(a.ok && b.ok, true);
  assert.equal(f.calls.filter((c) => c.url.includes('/metar?')).length, 1);
});

test('fetch outage: 5xx / timeout / network error → ok:false, never throws; brief says feed unavailable, no verdict', async () => {
  for (const failure of [{ status: 503, body: {} }, new Error('aviationweather.gov timed out'), new TypeError('fetch failed')]) {
    clearBriefCache();
    const f = stubFetch({ metar: () => failure, taf: () => failure, airport: () => failure });
    const r = await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f });
    assert.equal(r.ok, false); assert.ok(r.error);
    const b = buildBrief({ raw: r, home: 'KAPA', alt: 'KCFO', lessonInput: 'pattern', window: lessonWindow({ timeZone: 'UTC' }) });
    assert.equal(b.feed.ok, false);
    assert.match(b.feed.message, /Live weather is unavailable/);
    assert.equal(b.airports[0].available, false);
    assert.ok(b.lesson.tasks.length > 0, 'lesson focus still works without weather');
    assert.ok(!VERDICT.test(JSON.stringify({ a: b.airports, f: b.feed }))); 
    const html = renderBriefPage(esc, { brief: b, user: null });
    assert.match(html, /Live weather is unavailable/);
    assert.match(html, /NO DATA/);
  }
});

test('fetch outage after a good fetch → last good copy, marked stale; 204 = valid empty', async () => {
  clearBriefCache();
  const now = Date.parse('2026-11-30T19:20:00Z');
  let down = false;
  const f = stubFetch({ metar: () => (down ? { status: 502, body: {} } : AWC.metar), taf: () => AWC.taf, airport: () => AWC.airport });
  await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now });
  down = true;
  const s = await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now: now + 20 * 60000 });
  assert.equal(s.ok, true); assert.equal(s.stale, true); assert.equal(s.staleMin, 20);
  const b = buildBrief({ raw: s, home: 'KAPA', alt: 'KCFO', window: lessonWindow({ timeZone: 'UTC', now: now + 20 * 60000 }) });
  assert.match(b.feed.message, /last good weather from 20 min ago/);
  const old = await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f, now: now + 4 * 3600000 });
  assert.equal(old.ok, false, 'older than 3 h is not served');

  clearBriefCache();
  const empty = stubFetch({ metar: () => ({ status: 204, body: null }), taf: () => ({ status: 204, body: null }), airport: () => AWC.airport });
  const e = await fetchBriefWeather({ ids: ['KZZZ'], fetchImpl: empty });
  assert.equal(e.ok, true); assert.equal(e.stations.KZZZ.metar, null);
});

test('fetch: TAF failure alone keeps METAR and explains the missing trend', async () => {
  clearBriefCache();
  const f = stubFetch({ metar: () => AWC.metar, taf: () => ({ status: 500, body: {} }), airport: () => ({ status: 500, body: {} }) });
  const r = await fetchBriefWeather({ ids: ['KAPA', 'KCFO'], fetchImpl: f });
  assert.equal(r.ok, true);
  const b = buildBrief({ raw: r, home: 'KAPA', alt: 'KCFO', window: lessonWindow({ timeZone: 'UTC' }) });
  assert.equal(b.airports[0].available, true);
  assert.match(b.airports[0].trend.summary, /TAF feed unavailable/);
  assert.equal(b.airports[0].metar.wind.crosswindKt, null, 'no runway data → no crosswind number invented');
});

test('invalid ids never reach the API', async () => {
  clearBriefCache();
  const f = stubFetch(goodHandlers());
  const r = await fetchBriefWeather({ ids: ['<script>', 'K A P A', ''], fetchImpl: f });
  assert.equal(r.ok, false); assert.equal(f.calls.length, 0);
});

// ── brief model ─────────────────────────────────────────────────────────────
test('lesson window: local start time in the student zone, tomorrow if already past, duration clamp', () => {
  const now = Date.parse('2026-11-30T19:20:00Z'); // 12:20 MST
  const w = lessonWindow({ at: '14:00', dur: '1.5', timeZone: 'America/Denver', now });
  assert.equal(new Date(w.startSec * 1000).toISOString(), '2026-11-30T21:00:00.000Z');
  assert.equal(w.endSec - w.startSec, 5400);
  assert.equal(w.leadMin, 100);
  const t = lessonWindow({ at: '08:00', timeZone: 'America/Denver', now });
  assert.equal(new Date(t.startSec * 1000).toISOString(), '2026-12-01T15:00:00.000Z');
  assert.equal(lessonWindow({ dur: '99', now }).hours, 2);
  assert.equal(lessonWindow({ at: 'garbage', now }).startSec, Date.parse('2026-11-30T19:30:00Z') / 1000);
  assert.equal(zonedToEpoch(2026, 7, 1, 12, 0, 'America/Denver'), Date.parse('2026-07-01T18:00:00Z'), 'DST offset');
});

test('airports: query → settings → KAPA/KCFO defaults; bad ids ignored; alternate never equals home', () => {
  assert.deepEqual(briefAirports({}, {}), { home: 'KAPA', alt: 'KCFO' });
  assert.deepEqual(briefAirports({ homeAirport: 'KBJC', alternateAirport: 'KFNL' }, {}), { home: 'KBJC', alt: 'KFNL' });
  assert.deepEqual(briefAirports({ homeAirport: 'KBJC' }, { home: '<x>', alt: 'ksql' }), { home: 'KBJC', alt: 'KSQL' });
  assert.deepEqual(briefAirports({ homeAirport: 'KCFO' }, {}), { home: 'KCFO', alt: 'KAPA' });
});

test('settings: alternateAirport validated and saved', () => {
  assert.equal(sanitizeSettings({ alternateAirport: 'kcfo' }).alternateAirport, 'KCFO');
  assert.throws(() => sanitizeSettings({ alternateAirport: 'K-1' }), /alternate airport/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-brief-set-'));
  assert.equal(writeSettings(dir, { alternateAirport: 'KBJC' }).alternateAirport, 'KBJC');
});

test('personal minimums are shown as facts against the student’s own numbers', () => {
  const rows = minimumsCheck({ wind: { crosswindKt: 14 }, wspd: 12, wgst: null, ceilingFt: 1200, visSm: 10 }, { maxCrosswindKt: 12, minCeilingFt: 1500 });
  const by = Object.fromEntries(rows.map((r) => [r.label, r]));
  assert.equal(by.Crosswind.beyond, true); assert.equal(by.Ceiling.beyond, true); assert.equal(by.Visibility.beyond, false);
  assert.equal(by.Gust.beyond, null);
});

test('sample brief renders every section, escapes input, and contains no go/no-go verdict', () => {
  const now = Date.now();
  const b = buildBrief({ raw: sampleBriefWeather(now), home: 'KAPA', alt: 'KCFO', lessonInput: 'pattern <img src=x onerror=alert(1)>',
    window: lessonWindow({ timeZone: 'America/Denver', now }), demo: true, hasCountdown: true });
  assert.equal(b.airports[0].metar.category, 'VFR');
  assert.equal(b.next.href, '/cockpit/countdown');
  const html = renderBriefPage(esc, { brief: b, user: { name: 'J', initials: 'J', role: 'R', account: { signedIn: false } } });
  for (const s of ['Pre-lesson brief', 'Weather', 'Lesson focus', 'Before you leave', 'PA.III.B', 'Traffic Patterns', 'Student pilot certificate', 'Headset', 'SAMPLE brief', 'TAF trend']) assert.ok(html.includes(s), s);
  assert.ok(!html.includes('<img src=x'), 'lesson text escaped');
  const text = html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, '').replace(/Go-Around/g, '');
  assert.ok(!VERDICT.test(text), 'no verdict words in the page');
  assert.ok(html.includes(ADVISORY.slice(0, 40)));
  const noCd = buildBrief({ raw: sampleBriefWeather(now), home: 'KAPA', alt: 'KCFO', window: lessonWindow({ now }), hasCountdown: false });
  assert.equal(noCd.next.href, '/cockpit/training');
});

test('public repo hygiene: brief code has no tail numbers or club/school names', () => {
  const dir = path.join(HERE, '../pilotlog-cli/src/lib/brief');
  const src = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /flying club|flight school|flyers\b/i, 'no club or school names');
  assert.doesNotMatch(src, /\bN\d{2,5}[A-Z]{0,2}\b/, 'no tail numbers');
});

// ── routes (no DB) ──────────────────────────────────────────────────────────
async function serve({ briefFetch, dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-brief-')) } = {}) {
  const app = express(); app.use(express.json());
  registerCockpitRoutes(app, { dataDir, readEntries: () => [], escapeHtml: esc, briefFetch });
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  return { base, dataDir, close: () => new Promise((r) => srv.close(r)) };
}

test('routes: ?demo=1 is SAMPLE with no upstream call; live path uses saved airports; outage still renders', async () => {
  clearBriefCache();
  const f = stubFetch(goodHandlers());
  const s = await serve({ briefFetch: f });
  try {
    const d = await (await fetch(`${s.base}/api/cockpit/brief?demo=1&home=KDEN`)).json();
    assert.equal(d.demo, true); assert.deepEqual(d.airports.map((a) => a.icao), ['KAPA', 'KCFO']);
    assert.equal(f.calls.length, 0, 'sample never calls aviationweather.gov');
    assert.equal(d.lesson.matched[0].id, 'pattern');

    writeSettings(s.dataDir, { homeAirport: 'KAPA', alternateAirport: 'KCFO', timeZone: 'America/Denver' });
    const r = await fetch(`${s.base}/api/cockpit/brief?lesson=steep%20turns&at=14:00&dur=2`);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const live = await r.json();
    assert.equal(live.demo, false); assert.equal(live.feed.ok, true);
    assert.equal(live.airports[0].metar.icao, 'KAPA');
    assert.equal(live.lesson.tasks[0].code, 'PA.V.A');
    assert.ok(f.calls.some((c) => c.url.includes('ids=KAPA,KCFO')));

    const page = await fetch(`${s.base}/cockpit/brief?lesson=pattern`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<title>Pre-Lesson Brief — PilotLog<\/title>/);
    assert.match(html, /class="on" href="\/cockpit\/brief"/);
  } finally { await s.close(); }

  clearBriefCache();
  const down = stubFetch({ metar: () => new Error('fetch failed'), taf: () => new Error('fetch failed'), airport: () => new Error('fetch failed') });
  const s2 = await serve({ briefFetch: down });
  try {
    const r = await fetch(`${s2.base}/cockpit/brief?lesson=stalls`);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /Live weather is unavailable/);
    assert.match(html, /Power-Off Stalls/);
  } finally { await s2.close(); }
});
