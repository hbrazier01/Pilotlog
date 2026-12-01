/**
 * Polish Pass #1 regressions: one shared SAMPLE logbook everywhere, weather as conditions + trend (no GO / NO-GO verdict),
 * favicon, wordmark link, copy fixes, PIC/Solo agreement and the Ramp Mode date width. Synthetic data only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serveNav } from './helpers/nav-server.mjs';
import { demoData, projectCheckride } from '../pilotlog-cli/src/lib/checkride/insights.mjs';
import { computeCheckride } from '../pilotlog-cli/src/lib/checkride/index.mjs';
import { demoCountdownInput } from '../pilotlog-cli/src/lib/checkride/demoCountdown.mjs';
import { sampleHandoffEntries, summarizeHours } from '../pilotlog-cli/src/lib/handoff/summary.mjs';
import { renderConditions, conditionsView } from '../pilotlog-cli/src/lib/weather/conditions.mjs';
import { renderNav } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';
import { sampleTrackStartIso } from '../pilotlog-cli/src/cockpitRoutes.mjs';
import { FAVICON_ICO, FAVICON_SVG } from '../pilotlog-cli/src/lib/cockpit/favicon.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SYNTHETIC = new Set(['N123AB', 'N456CD', 'BATD-1']);
const text = (html) => html.replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const monthDay = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).toUpperCase();

const d = demoData();
const total = Math.round(d.entries.reduce((s, e) => s + e.totalTime, 0) * 10) / 10;
const lastDate = d.entries.map((e) => e.date).sort().pop();
const projected = projectCheckride(computeCheckride(d.entries, d.store), d.entries).date;

test('shared sample logbook: synthetic aircraft IDs and a remark on every entry (no empty A/C or Remarks cells)', () => {
  assert.ok(d.entries.length >= 10);
  for (const e of d.entries) {
    assert.ok(SYNTHETIC.has(e.aircraftId), `${e.id}: ${e.aircraftId}`);
    assert.ok(String(e.remarks || '').trim().length >= 8 && e.remarks.length <= 48, `${e.id} remark`);
  }
  assert.ok(sampleHandoffEntries().every((e) => SYNTHETIC.has(e.aircraftId)));
  const src = fs.readFileSync('pilotlog-cli/src/lib/checkride/insights.mjs', 'utf8');
  assert.doesNotMatch(src, /\bN\d{1,3}[A-HJ-NP-Z]{1,2}\b(?<!N123AB)(?<!N456CD)/, 'only the canonical synthetic tails');
});

test('Dashboard, Logbook, Club Switch Packet and Countdown agree on total hours, last flight and target date', async () => {
  const s = await serveNav();
  try {
    const get = async (p) => (await fetch(s.base + p)).text();
    const dash = text(await get('/cockpit?demo=1'));
    assert.ok(dash.includes(`TOTAL TIME ${total} HRS`), 'dashboard total');
    assert.ok(dash.includes(monthDay(projected)), `dashboard projected ${projected}`);

    const log = text(await get('/cockpit/logbook?demo=1'));
    assert.match(log, new RegExp(`TOTAL ${total.toFixed(1)}\\b`));
    assert.ok(log.includes(lastDate), 'logbook last flight');
    const rows = (await get('/cockpit/logbook?demo=1')).match(/<tr>[\s\S]*?<\/tr>/g).filter((r) => r.includes('<td class="mono">20'));
    assert.equal(rows.length, d.entries.length);
    for (const r of rows) {
      const cells = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]).trim());
      assert.ok(SYNTHETIC.has(cells[2]), `A/C cell: ${cells[2]}`);
      assert.ok(cells[7].length >= 8, `Remarks cell: "${cells[7]}"`);
    }

    const h = (await (await fetch(s.base + '/api/cockpit/handoff?demo=1')).json()).handoff;
    assert.equal(h.hours.aircraft.totalTime, total);
    assert.equal(h.hours.lastAircraftFlight, lastDate);

    const cd = (await (await fetch(s.base + '/api/cockpit/countdown?demo=1')).json()).countdown;
    assert.equal(cd.minimums.aircraftHours, total);
    assert.equal(cd.pacing.lastFlight, lastDate);
    assert.equal(cd.deadlines.targetFinish.date, projected);
    const cdPage = text(await get('/cockpit/countdown?demo=1'));
    assert.ok(cdPage.includes(monthDay(projected)), 'countdown page target');
    assert.ok(cdPage.includes(`${total}`) || cdPage.includes(`${Math.round(total)}`), 'countdown total hours');
    assert.doesNotMatch(cdPage, /FEB 28, 2027|\b34 \/ 40|TOTAL 34\b/, 'no separate countdownDemo() numbers');
  } finally { await s.close(); }
});

test('demoCountdownInput is built from demoData (same entries, projected target) and not the old countdownDemo fixture', () => {
  const c = demoCountdownInput();
  assert.deepEqual(c.entries.map((e) => e.id), d.entries.map((e) => e.id));
  assert.equal(c.config.targetFinish, projected);
  const src = fs.readFileSync('pilotlog-cli/src/cockpitRoutes.mjs', 'utf8') + fs.readFileSync('pilotlog-cli/src/lib/accounts/studentRoutes.mjs', 'utf8');
  assert.doesNotMatch(src, /countdownDemo/);
});

test('PIC vs Solo: Dashboard and Club Switch Packet show the same sample hours (solo time is PIC time)', async () => {
  const s = await serveNav();
  try {
    const dashPic = /PIC\s*<b>([\d.]+) HRS/.exec(await (await fetch(s.base + '/cockpit?demo=1')).text())[1];
    const h = (await (await fetch(s.base + '/api/cockpit/handoff?demo=1')).json()).handoff.hours.aircraft;
    assert.equal(Number(dashPic), h.pic);
    assert.equal(h.pic, h.solo);
    assert.ok(h.solo > 0);
  } finally { await s.close(); }
  assert.equal(summarizeHours([{ date: '2026-01-01', totalTime: 1, solo: 1 }]).aircraft.pic, 1);
  assert.equal(summarizeHours([{ date: '2026-01-01', totalTime: 1, solo: 1, pic: 1 }]).aircraft.pic, 1, 'no double count');
  assert.equal(summarizeHours([{ date: '2026-01-01', totalTime: 1, dual: 1 }]).aircraft.pic, 0);
});

test('Replay sample debrief sits on the shared 2026 sample timeline, not May 2024', async () => {
  assert.equal(sampleTrackStartIso(d.entries), `${lastDate}T14:15:00Z`);
  const s = await serveNav();
  try {
    const html = text(await (await fetch(s.base + '/cockpit/replay?demo=1')).text());
    const label = new Date(`${lastDate}T14:15:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    assert.ok(html.includes(`${label} · 14:15Z`), label);
    assert.doesNotMatch(html, /May 18, 2024/);
    const t = await (await fetch(s.base + '/api/cockpit/tracks/sample')).json();
    assert.match(t.dateLabel, new RegExp(`^${label}`));
  } finally { await s.close(); }
});

test('Dashboard and Flight Plan show flight category + conditions, never a GO / NO-GO verdict', async () => {
  const s = await serveNav();
  try {
    for (const p of ['/cockpit?demo=1', '/cockpit/flight-plan?demo=1']) {
      const raw = await (await fetch(s.base + p)).text();
      const t = text(raw);
      assert.match(raw, /class="cat-pill vfr">VFR</, p);
      for (const label of ['FLIGHT CATEGORY', 'Ceiling', 'Visibility', 'Wind', 'Crosswind']) assert.ok(t.includes(label), `${p}: ${label}`);
      assert.match(t, /Conditions only, not a go\/no-go call/, p);
      assert.doesNotMatch(raw, /GO \/ NO-GO|go-dial|go-caption|class="pill go"|class="badge go"/, p);
      assert.doesNotMatch(t, /\bNO-GO\b(?! call)/, p);
      assert.ok(raw.includes('/cockpit/brief?demo=1'), `${p}: trend links to the Pre-Lesson Brief`);
    }
  } finally { await s.close(); }
});

test('conditions strip: category colors, crosswind/gust notes, no-data state, CSP-clean markup', () => {
  const wx = (fltCat, vis, clouds, extra = {}) => ({ metar: { raw: 'METAR TEST', fltCat, visib: vis, clouds, wdir: 270, wspd: 14, wgst: 24, ...extra },
    goNoGo: { decision: 'GO', crosswind: { kt: 13, runway: '31' } } });
  const ifr = renderConditions(esc, wx('IFR', 2, [{ cover: 'OVC', base: 800 }]));
  assert.match(ifr, /cat-pill ifr">IFR</); assert.match(ifr, /800 ft AGL/); assert.match(ifr, /Gusts to 24 kt/); assert.match(ifr, /Crosswind component about 13 kt/);
  assert.doesNotMatch(ifr, /\bGO\b/);
  const computed = conditionsView({ metar: { raw: 'x', visib: 4, clouds: [{ cover: 'BKN', base: 2500 }] } });
  assert.equal(computed.category, 'MVFR');
  const none = renderConditions(esc, { goNoGo: { decision: 'UNKNOWN', reasons: ['Set your home airport in Settings'] } });
  assert.match(none, /NO DATA/); assert.match(none, /Set your home airport/);
  for (const html of [ifr, none, renderConditions(esc, wx('VFR', '10+', []))]) assert.ok(!/<style\b|<script\b|\sstyle=|\son[a-z]+=/i.test(html));
});

test('Replay "Today\'s Call" is labelled advisory / personal-minimums reference, not a verdict', async () => {
  const s = await serveNav();
  try {
    const raw = await (await fetch(s.base + '/cockpit/replay?demo=1')).text();
    const t = text(raw);
    assert.match(t, /Today's Call/);
    assert.match(t, /ADVISORY · PERSONAL-MINIMUMS REFERENCE\. NOT A GO \/ NO-GO VERDICT/);
    assert.match(raw, /class="go-big go"[^>]*>WITHIN MINS</);
    assert.doesNotMatch(raw, /class="go-big[^"]*"[^>]*>(GO|NO-GO|CAUTION)\b/);
  } finally { await s.close(); }
});

test('favicon: /favicon.ico is a real ICO (200), /favicon.svg is the orb badge, pages link both', async () => {
  const s = await serveNav();
  try {
    const ico = await fetch(s.base + '/favicon.ico');
    assert.equal(ico.status, 200);
    assert.match(ico.headers.get('content-type'), /image\/(x-icon|vnd\.microsoft\.icon)/);
    const buf = Buffer.from(await ico.arrayBuffer());
    assert.deepEqual([...buf.subarray(0, 4)], [0, 0, 1, 0]);
    assert.ok(buf.length > 500 && buf.equals(FAVICON_ICO));
    const svg = await fetch(s.base + '/favicon.svg');
    assert.equal(svg.status, 200); assert.match(svg.headers.get('content-type'), /image\/svg\+xml/);
    const body = await svg.text();
    assert.equal(body, FAVICON_SVG); assert.match(body, /linearGradient/); assert.doesNotMatch(body, /<script|on\w+=/);
    for (const p of ['/cockpit?demo=1', '/cockpit/logbook?demo=1', '/cockpit/replay?demo=1', '/cockpit/handoff?demo=1', '/cockpit/import?demo=1', '/play']) {
      const html = await (await fetch(s.base + p)).text();
      assert.match(html, /<link rel="icon" href="\/favicon\.svg" type="image\/svg\+xml">/, p);
      assert.doesNotMatch(html, /rel="icon" href="data:,"/, p);
    }
  } finally { await s.close(); }
});

test('PILOTLOG wordmark is a link home (/cockpit, ?demo=1 only on the sample path)', () => {
  const demo = renderNav(esc, { active: 'logbook', demo: true });
  assert.match(demo, /<a class="brand" href="\/cockpit\?demo=1" aria-label="PilotLog home">PILOTLOG<\/a>/);
  const live = renderNav(esc, { active: 'logbook', demo: true, user: { name: 'S', initials: 'S', role: 'R', account: { signedIn: true } } });
  assert.match(live, /<a class="brand" href="\/cockpit" aria-label="PilotLog home">PILOTLOG<\/a>/);
  assert.doesNotMatch(demo, /<span class="brand">/);
});

test('copy fixes: Logbook sign-in line, "Club Switch Packet" caps, readiness report points at Checkride Countdown', async () => {
  const s = await serveNav();
  try {
    const log = await (await fetch(s.base + '/cockpit/logbook?demo=1')).text();
    assert.match(text(log), /Sign in to add and save your own flights/);
    assert.doesNotMatch(log, /without[\s\S]{0,40}\?demo=1[\s\S]{0,20}to add real flights/);
    assert.match(log, />Club Switch Packet →</); assert.doesNotMatch(log, /Club switch packet/);
    const dash = await (await fetch(s.base + '/cockpit?demo=1')).text();
    assert.match(dash, /href="\/cockpit\/countdown\?demo=1">VIEW READINESS REPORT →/);
  } finally { await s.close(); }
});

test('Ramp Mode date input: wide enough for MM/DD/YYYY + calendar icon at desktop widths (CSS + real Chrome)', async (t) => {
  const css = fs.readFileSync('public/ramp/ramp.css', 'utf8');
  assert.match(css, /\.date-field\{grid-column:span 2\}/);
  assert.match(css, /input\[type=date\]\{min-width:11\.5rem/);
  assert.match(fs.readFileSync('public/ramp/index.html', 'utf8'), /<label class="date-field">DATE<input name="date" type="date"/);
  let puppeteer = null;
  try { puppeteer = (await import('puppeteer')).default; } catch { /* optional */ }
  if (!puppeteer || !fs.existsSync(puppeteer.executablePath())) return t.skip('Chrome unavailable');
  const { startRampApp } = await import('./helpers/ramp-harness.mjs');
  const server = await startRampApp();
  let browser;
  try { browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] }); } catch { await server.stop(); return t.skip('Chrome cannot launch'); }
  try {
    const page = await browser.newPage();
    for (const [w, h] of [[1280, 800], [1440, 900], [390, 844]]) {
      await page.setViewport({ width: w, height: h });
      await page.goto(server.base + '/ramp/', { waitUntil: 'networkidle0' });
      const m = await page.$eval('input[name=date]', (el) => {
        el.value = '2026-12-01';
        const cs = getComputedStyle(el);
        const ctx = document.createElement('canvas').getContext('2d'); ctx.font = cs.font;
        const textW = ctx.measureText('12/01/2026').width;
        return { textW, inner: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), val: el.value };
      });
      assert.equal(m.val, '2026-12-01');
      assert.ok(m.inner - m.textW >= 30, `${w}px: ${m.inner.toFixed(0)}px inner vs ${m.textW.toFixed(0)}px text (+ ~28px calendar icon)`);
    }
  } finally { await browser.close(); await server.stop(); }
});

test('hygiene: Polish Pass #1 files carry no personal/club names and only canonical synthetic tail numbers', () => {
  const files = ['pilotlog-cli/src/lib/checkride/insights.mjs', 'pilotlog-cli/src/lib/checkride/demoCountdown.mjs', 'pilotlog-cli/src/lib/weather/conditions.mjs',
    'pilotlog-cli/src/lib/cockpit/favicon.mjs', 'pilotlog-cli/src/lib/handoff/summary.mjs', 'test/polish-pass-1.test.mjs', 'public/ramp/ramp.css', 'public/ramp/index.html'];
  // Built from fragments so this file does not trip its own scan.
  const forbidden = [['As', 'pen'], ['Centen', 'nial Fl', 'yers'], ['Hol', 'land'], ['Bra', 'zier'], ['hbra', 'zier'], ['gmail', '.com'], ['/work', 'space/'], ['/ho', 'me/']]
    .map((p) => new RegExp(p.join(''), 'i'));
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const re of forbidden) assert.doesNotMatch(src, re, `${f} matches ${re}`);
    for (const [tail] of src.matchAll(/\bN\d{1,5}[A-HJ-NP-Z]{0,2}\b/g)) assert.ok(['N123AB', 'N456CD'].includes(tail) || /^N\d$/.test(tail), `${f}: ${tail}`);
  }
});
