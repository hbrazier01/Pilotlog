/**
 * Cockpit Dashboard routes.
 *   GET  /cockpit (+ pages)   glass-cockpit UI (?demo=1 for SAMPLE)
 *   GET  /api/weather         Live METAR+TAF + go/no-go for the user's home airport
 *   GET  /api/weather/kapa    (compat) KAPA weather
 *   GET  /cockpit/radio       Radio Practice (simulated tower; training only)
 *   GET  /cockpit/settings    Settings UI;  GET/PUT /api/cockpit/settings
 *   CRUD /api/cockpit/entries File-backed logbook (no wallet gate)
 *   GET  /play                Arcade hub (Pattern Work + Ramp Rush mini-games)
 *   GET  /cockpit/wb?demo=1  MoonBit W&B + density altitude spike (SAMPLE demo only; 404 without ?demo=1; not in nav)
 *   GET  /play/pattern-work   Pattern Work traffic-pattern game; GET /api/cockpit/pattern/wind = live METAR wind
 *   GET  /play/ramp-rush      Ramp Rush FBO line-service arcade game (browser-only scores)
 *   GET  /cockpit/brief, /api/cockpit/brief  Pre-Lesson Brief (signed out / ?demo=1 → SAMPLE)
 *   GET  /cockpit/debrief     Post-Flight Debrief (talk or type → reviewed, unsigned logbook entry)
 *   GET  /cockpit/import      Logbook Import (ForeFlight / plain CSV → preview → confirm → unsigned entries); POST /api/cockpit/entries/import[/preview|/undo], GET .../batches
 *   GET  /cockpit/handoff     Club Switch Helper (student transition packet); GET /api/cockpit/handoff = its summary JSON
 *   GET  /cfi, /cfi/:id       Find-a-CFI preview (mock instructors, share-my-record, request cards); 404 unless PILOTLOG_ENABLE_CFI_PREVIEW=true
 */
import { renderCockpitPage } from './cockpitView.mjs';
import {
  renderLogbookPage,
  renderTrainingPage,
  renderAcsPage,
  renderResourcesPage,
} from './lib/cockpit/pages.mjs';
import { instructorBriefing } from './lib/cockpit/briefing.mjs';
import {
  readCockpitEntries,
  createEntry,
  updateEntry,
  deleteEntry,
} from './lib/cockpit/entries.mjs';
import { computeCheckride } from './lib/checkride/index.mjs';
import { demoData } from './lib/checkride/insights.mjs';
import { getKapaWeather, getStationWeather } from './lib/weather/fetch.mjs';
import { settingsFor, writeSettings, bookingAction, sanitizeSettings, readSettings } from './lib/cockpit/settings.mjs';
import { renderSettingsPage } from './lib/cockpit/settingsPage.mjs';
import { renderRadioPage } from './lib/cockpit/radioPage.mjs';
import { renderCountdownPage } from './lib/cockpit/countdownPage.mjs';
import { computeCountdown, configFromDoc } from './lib/checkride/countdown.mjs';
import { registerFavicon } from './lib/cockpit/favicon.mjs';
import { demoCountdownInput } from './lib/checkride/demoCountdown.mjs';
import { mergeFlightDetails } from './lib/checkride/index.mjs';
import { getRadioAirportData } from './lib/airport/airportData.mjs';
import { parseTileParams, terrariumUrl } from './lib/weather/terrain.mjs';
import { imageryEnabled, fetchImageryTile, imageryAttribution } from './lib/weather/imagery.mjs';
import { createCheckrideStore } from './checkrideRoutes.mjs';
import { cockpitUser, DEMO_USER } from './lib/cockpit/profile.mjs';
import { renderReplayPage } from './replayView.mjs';
import { buildSampleKapaTrack } from './lib/replay/sampleTrack.mjs';
import { buildMissionMap } from './lib/replay/missionMap.mjs';
import { todaysCall } from './lib/replay/todaysCall.mjs';
import { acsSkillStrip } from './lib/replay/acsStrip.mjs';
import { getTrack, saveTrackForEntry, readTracks } from './lib/replay/tracks.mjs';
import { parseTrack } from './lib/replay/parse.mjs';
import { detectEvents } from './lib/replay/events.mjs';
import { renderPatternPage, PATTERN_HEADERS } from './lib/pattern/patternPage.mjs';
import { renderWbPage, WB_HEADERS } from './lib/wb/wbPage.mjs';
import { patternWindFromWeather, offlineWind, normalizeIcao } from './lib/pattern/wind.mjs';
import { renderRampRushPage, RAMP_RUSH_HEADERS } from './lib/ramprush/rampRushPage.mjs';
import { renderPlayHub, PLAY_HEADERS } from './lib/play/playPage.mjs';
import { chromeCss, COCKPIT_NAV } from './lib/cockpit/chrome.mjs';
import { fetchBriefWeather } from './lib/brief/fetch.mjs';
import { buildBrief, briefAirports, lessonWindow, sampleBriefWeather, DEFAULT_TZ } from './lib/brief/brief.mjs';
import { renderBriefPage } from './lib/brief/briefPage.mjs';
import { lessonBySlug } from './lib/training/syllabus.mjs';
import { renderDebriefPage, DEBRIEF_CSP } from './lib/debrief/debriefPage.mjs';
import { buildHandoff, sampleHandoffEntries } from './lib/handoff/summary.mjs';
import { renderHandoffPage, HANDOFF_HEADERS } from './lib/handoff/handoffPage.mjs';
import { renderImportPage, importStylesheet, IMPORT_HEADERS } from './lib/logbook-import/importPage.mjs';
import { planImport } from './lib/logbook-import/plan.mjs';
import { readText, previewPayload, IMPORT_PATHS } from './lib/logbook-import/service.mjs';
import { registerCfiRoutes } from './lib/cfi/routes.mjs';
import { cockpitCsp } from './lib/cockpit/csp.mjs';
import { pageCssText } from './lib/cockpit/chrome.mjs';

/** Sample replay starts on the shared sample logbook's most recent flight date (14:15Z), so it sits on the same timeline. */
export function sampleTrackStartIso(entries = []) {
  const last = entries.map((e) => String(e.date || '')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop();
  return `${last || new Date().toISOString().slice(0, 10)}T14:15:00Z`;
}

export function registerCockpitRoutes(app, { dataDir, readEntries, escapeHtml, pg = null, accounts = null, briefFetch = null, env = process.env }) {
  const store = createCheckrideStore(dataDir, pg);
  registerFavicon(app); // /favicon.ico + /favicon.svg (cockpit orb)
  // Strict CSP on /cockpit and every sub-page (see lib/cockpit/csp.mjs); pages with their own policy overwrite it.
  app.use('/cockpit', cockpitCsp);
  // Page + shell stylesheets (strict CSP: no inline <style>). Built from the page modules; content-hashed ?v= in the links.
  app.get('/cockpit/assets/:name.css', (req, res) => {
    const css = pageCssText(req.params.name);
    if (css === null) return res.status(404).type('text').send('Not found');
    res.set({ 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).type('text/css').send(css);
  });

  /** Prefer file-backed cockpit entries so readiness works without a wallet. */
  function cockpitEntries() {
    const file = readCockpitEntries(dataDir);
    if (file.length) return file;
    try {
      const gated = typeof readEntries === 'function' ? readEntries() : [];
      return Array.isArray(gated) ? gated : [];
    } catch {
      return [];
    }
  }

  function state(asOf, entries) {
    return computeCheckride(entries ?? cockpitEntries(), store.read(), { asOf });
  }

  // Accounts v2 (flag on): per-student page context from studentRoutes. null = legacy single-user (unchanged).
  const loadContext = accounts?.loadContext ? (req) => accounts.loadContext(req) : legacyLoadContext;

  async function legacyLoadContext(req) {
    const demo = req.query.demo === '1';
    if (demo) {
      const d = demoData();
      const cr = computeCheckride(d.entries, d.store);
      const weather = await getStationWeather({ demo: true });
      const settings = settingsFor({ demo: true });
      const briefing = instructorBriefing(cr, { instructorName: settings.instructorName });
      return { demo: true, entries: d.entries, cr, weather, briefing, user: DEMO_USER, settings };
    }
    const entries = cockpitEntries();
    const cr = state(undefined, entries);
    const settings = settingsFor({ demo: false, dataDir });
    const weather = await getStationWeather({ icao: settings.homeAirport, force: req.query.refresh === '1' });
    const briefing = instructorBriefing(cr, { instructorName: settings.instructorName });
    return { demo: false, entries, cr, weather, briefing, user: cockpitUser({ demo: false, dataDir }), settings };
  }

  app.get('/api/weather', async (req, res) => {
    const demo = req.query.demo === '1';
    const icao = demo ? '' : settingsFor({ dataDir }).homeAirport;
    res.json(await getStationWeather({ icao, demo, force: req.query.refresh === '1' }));
  });

  app.get('/api/cockpit/settings', (req, res) => {
    const demo = req.query.demo === '1';
    res.json({ demo, settings: settingsFor({ demo, dataDir }), rates: demo ? demoData().store.rates : store.read().rates });
  });

  app.put('/api/cockpit/settings', (req, res) => {
    try {
      const body = req.body || {};
      // Validate everything first so a bad field never half-saves.
      const next = sanitizeSettings(body, readSettings(dataDir));
      let rates = null;
      if (body.rates && (body.rates.aircraftRate !== undefined || body.rates.instructorRate !== undefined)) {
        const cur = store.read();
        const a = body.rates.aircraftRate ?? cur.rates?.aircraftRate;
        const i = body.rates.instructorRate ?? cur.rates?.instructorRate;
        if (!(Number(a) >= 0 && Number(a) < 10000) || !(Number(i) >= 0 && Number(i) < 10000)) throw new Error('rates must be numbers between 0 and 10000');
        rates = { aircraftRate: Number(a), instructorRate: Number(i), aircraftLabel: next.aircraftLabel || cur.rates?.aircraftLabel || '' };
        cur.rates = rates;
        store.write(cur);
      }
      const saved = writeSettings(dataDir, next);
      res.json({ ok: true, settings: saved, rates });
    } catch (err) {
      res.status(400).json({ ok: false, error: String(err.message || err) });
    }
  });

  app.get('/api/weather/kapa', async (req, res) => {
    const demo = req.query.demo === '1';
    const force = req.query.refresh === '1';
    try {
      const wx = await getKapaWeather({ demo, force });
      res.json(wx);
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: String(err.message || err),
        goNoGo: {
          decision: 'UNKNOWN',
          reasons: ['Weather fetch failed'],
          advisory: 'Get an official briefing before flight.',
        },
      });
    }
  });

  // Proxy AWS Terrarium elevation tiles (no CORS on S3). Short memory cache.
  const tileCache = new Map();
  const TILE_CACHE_MAX = 64;
  app.get('/api/terrain/:z/:x/:y.png', async (req, res) => {
    const t = parseTileParams(req.params.z, req.params.x, req.params.y);
    if (!t) return res.status(400).send('bad tile');
    const key = `${t.z}/${t.x}/${t.y}`;
    try {
      if (tileCache.has(key)) {
        const buf = tileCache.get(key);
        res.set('Cache-Control', 'public, max-age=86400');
        res.type('png').send(buf);
        return;
      }
      const url = terrariumUrl(t);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'PilotLog/1.0' } });
      clearTimeout(timer);
      if (!r.ok) return res.status(502).send('tile upstream ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (tileCache.size >= TILE_CACHE_MAX) tileCache.delete(tileCache.keys().next().value);
      tileCache.set(key, buf);
      res.set('Cache-Control', 'public, max-age=86400');
      res.type('png').send(buf);
    } catch {
      res.status(502).send('tile error');
    }
  });

  // Photoreal imagery through Cesium ion (token stays server-side; see imagery.mjs)
  app.get('/api/imagery/status', (req, res) => {
    res.json({ enabled: imageryEnabled(), attribution: imageryAttribution(), note: 'Cesium ion free tier: non-commercial use' });
  });
  app.get('/api/imagery/:z/:x/:y.jpg', async (req, res) => {
    const t = parseTileParams(req.params.z, req.params.x, req.params.y);
    if (!t || t.z > 17) return res.status(400).send('bad tile');
    if (!imageryEnabled()) return res.status(404).send('imagery disabled');
    try {
      const v = await fetchImageryTile(t);
      if (!v) return res.status(404).send('imagery disabled');
      res.set('Cache-Control', 'public, max-age=86400');
      res.type(v.type).send(v.buf);
    } catch {
      res.status(502).send('imagery error');
    }
  });

  app.get('/api/cockpit/entries', (req, res) => {
    if (req.query.demo === '1') {
      return res.json({ demo: true, entries: demoData().entries });
    }
    res.json({ demo: false, entries: cockpitEntries() });
  });

  app.post('/api/cockpit/entries', (req, res) => {
    try {
      const entry = createEntry(dataDir, req.body || {});
      res.status(201).json(entry);
    } catch (err) {
      res.status(400).json({ error: String(err.message || err) });
    }
  });

  app.put('/api/cockpit/entries/:id', (req, res) => {
    try {
      const entry = updateEntry(dataDir, req.params.id, req.body || {});
      res.json(entry);
    } catch (err) {
      res.status(err.message === 'unknown entry' ? 404 : 400).json({ error: String(err.message || err) });
    }
  });

  app.delete('/api/cockpit/entries/:id', (req, res) => {
    try {
      res.json(deleteEntry(dataDir, req.params.id));
    } catch (err) {
      res.status(err.message === 'unknown entry' ? 404 : 400).json({ error: String(err.message || err) });
    }
  });

  const htmlPage = (handler) => async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.type('html').send(handler(escapeHtml, ctx));
    } catch (err) {
      console.error('[cockpit]', err);
      res
        .status(500)
        .type('html')
        .send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  };

  app.get('/cockpit', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.type('html').send(
        renderCockpitPage(ctx.cr, escapeHtml, {
          entries: ctx.entries,
          demo: ctx.demo,
          weather: ctx.weather,
          briefing: ctx.briefing,
          user: ctx.user,
          settings: ctx.settings,
        })
      );
    } catch (err) {
      console.error('[cockpit]', err);
      res
        .status(500)
        .type('html')
        .send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });

  // ── Pre-Lesson Brief ──
  // Accounts v2: accounts.briefContext reads ONLY the session student's settings (signed out → SAMPLE).
  // Legacy (flag off): single-user settings file, ?demo=1 → SAMPLE. Neither path reads any logbook.
  const briefContext = accounts?.briefContext ? (req) => accounts.briefContext(req) : async (req) => {
    const demo = req.query.demo === '1';
    return { demo, settings: settingsFor({ demo, dataDir }), user: demo ? DEMO_USER : cockpitUser({ demo: false, dataDir }) };
  };
  async function briefFor(req) {
    const ctx = await briefContext(req);
    const s = ctx.settings || {};
    const str = (v) => (typeof v === 'string' ? v : '');
    const { home, alt } = ctx.demo ? { home: 'KAPA', alt: 'KCFO' } : briefAirports(s, { home: str(req.query.home), alt: str(req.query.alt) });
    const window = lessonWindow({ at: str(req.query.at), dur: str(req.query.dur), timeZone: s.timeZone || DEFAULT_TZ });
    const raw = ctx.demo
      ? sampleBriefWeather()
      : await fetchBriefWeather({ ids: [home, alt], force: req.query.refresh === '1', ...(briefFetch ? { fetchImpl: briefFetch } : {}) });
    // ?lesson=<syllabus slug> (from Training) resolves to that lesson's ACS focus; any other ?lesson= is matched as before.
    const syllabus = lessonBySlug(str(req.query.lesson));
    const brief = buildBrief({
      raw, home, alt, window, settings: s, demo: !!ctx.demo, signedIn: !!ctx.user?.account?.signedIn,
      lessonInput: syllabus ? syllabus.briefInput : (str(req.query.lesson) || (ctx.demo ? 'pattern' : '')),
      syllabus,
      hasCountdown: COCKPIT_NAV.some((n) => n.id === 'countdown'),
    });
    return { ...ctx, brief };
  }
  app.get('/api/cockpit/brief', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.json((await briefFor(req)).brief); } catch (err) {
      console.error('[brief]', err.message);
      res.status(500).json({ error: 'brief failed' });
    }
  });
  app.get('/cockpit/brief', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.type('html').send(renderBriefPage(escapeHtml, await briefFor(req))); } catch (err) {
      console.error('[brief]', err);
      res.status(500).type('html').send(`<!doctype html><title>Brief error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });

  // Flight Plan was folded into the Pre-Lesson Brief (route & legs strip). Old links keep working: 302 with the query intact.
  app.get('/cockpit/flight-plan', (req, res) => {
    const search = new URL(req.originalUrl, 'http://local').search;
    res.redirect(302, '/cockpit/brief' + search);
  });
  app.get('/cockpit/logbook', htmlPage((esc, ctx) => renderLogbookPage(esc, ctx)));
  app.get('/cockpit/debrief', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.set('Cache-Control', 'no-store').set('Content-Security-Policy', DEBRIEF_CSP).set('Permissions-Policy', 'microphone=(self)')
        .type('html').send(renderDebriefPage(escapeHtml, { ...ctx, lesson: lessonBySlug(typeof req.query.lesson === 'string' ? req.query.lesson : '') }));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });
  // Club Switch Helper. Signed out (v2) / ?demo=1 (legacy) = sample logbook. Signed in = only the session student's
  // own entries + checkride flight details (loadContext is per-student; ?demo=1 is ignored when signed in).
  function handoffSummary(ctx) {
    if (ctx.demo) return buildHandoff({ entries: sampleHandoffEntries(), settings: ctx.settings, demo: true });
    return buildHandoff({ entries: ctx.entries || [], flightDetails: ctx.cr?.flightDetails || {}, settings: ctx.settings, testDate: ctx.cr?.testDate });
  }
  app.get('/cockpit/handoff', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.set(HANDOFF_HEADERS).type('html').send(renderHandoffPage(escapeHtml, ctx, handoffSummary(ctx)));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });
  app.get('/cockpit/transfer', (req, res) => res.redirect(302, '/cockpit/handoff' + (req.query.demo === '1' ? '?demo=1' : '')));
  app.get('/api/cockpit/handoff', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.set('Cache-Control', 'no-store').json({ demo: !!ctx.demo, signedIn: !!ctx.user?.account?.signedIn, handoff: handoffSummary(ctx) });
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).json({ error: 'request failed' });
    }
  });
  // Logbook Import. Page: signed in = can save (accounts v2), signed out / legacy = preview only. Uses the light page context
  // (settings + user, no logbook read). The v2 preview/commit/undo/batches handlers live in studentRoutes and answer first when
  // accounts are on; below are the accounts-off fallbacks: a stateless preview (no storage, no duplicate check) and closed writes.
  app.get('/cockpit/import', async (req, res) => {
    try {
      const ctx = await briefContext(req);
      res.set(IMPORT_HEADERS).type('html').send(renderImportPage(escapeHtml, ctx));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });
  app.get('/cockpit/import/chrome.css', (_req, res) => {
    res.set({ 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).type('text/css').send(importStylesheet());
  });
  app.post(IMPORT_PATHS.preview, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const t = readText(req.body);
    if (t.error) return res.status(400).json({ ok: false, error: t.error, errors: [t.error] });
    const plan = planImport(t.text, []);
    res.status(plan.ok ? 200 : 400).json(previewPayload(plan, { signedIn: false, demo: true }));
  });
  app.post(IMPORT_PATHS.commit, (_req, res) => {
    res.status(410).json({ error: 'Saving is disabled until you sign in. Preview only.', readOnly: true, signIn: '/signin' });
  });
  app.get(IMPORT_PATHS.batches, (_req, res) => {
    res.status(410).json({ error: 'Saving is disabled until you sign in. Preview only.', readOnly: true, signIn: '/signin' });
  });
  app.post(IMPORT_PATHS.undo, (_req, res) => {
    res.status(410).json({ error: 'Saving is disabled until you sign in. Preview only.', readOnly: true, signIn: '/signin' });
  });
  app.get('/cockpit/training', htmlPage((esc, ctx) => renderTrainingPage(esc, ctx)));
  // Play hub + games: playable signed in or out (scores stay in the browser). Strict CSP: no inline script/style.
  const playCssHeaders = { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' };
  const sendPlayCss = (_req, res) => { res.set(playCssHeaders).type('text/css').send(chromeCss()); };
  const redirectToPlay = (dest) => (req, res) => {
    const q = new URL(req.originalUrl, 'http://local').search;
    res.redirect(302, dest + q);
  };
  const sendPlayHtml = (render, headers) => async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.set(headers).type('html').send(render(escapeHtml, ctx));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  };
  app.get('/play', sendPlayHtml(renderPlayHub, PLAY_HEADERS));
  app.get('/play/pattern-work', sendPlayHtml(renderPatternPage, PATTERN_HEADERS));
  app.get('/play/ramp-rush', sendPlayHtml(renderRampRushPage, RAMP_RUSH_HEADERS));
  app.get('/play/chrome.css', sendPlayCss);
  // MoonBit W&B + DA spike: SAMPLE prototype, only with ?demo=1 (no account data read, not linked from nav).
  app.get('/cockpit/wb', (req, res) => {
    if (req.query.demo !== '1') {
      return res.status(404).set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }).type('text').send('Not found');
    }
    res.set(WB_HEADERS).type('html').send(renderWbPage());
  });
  app.get('/cockpit/pattern/chrome.css', sendPlayCss);
  app.get('/cockpit/ramp-rush/chrome.css', sendPlayCss);
  app.get('/cockpit/pattern', redirectToPlay('/play/pattern-work'));
  app.get('/cockpit/pattern-work', redirectToPlay('/play/pattern-work'));
  app.get('/cockpit/ramp-rush', redirectToPlay('/play/ramp-rush'));
  // Live wind for Pattern Work: public METAR via the shared 5-minute cache; any failure → labeled offline preset (200).
  app.get('/api/cockpit/pattern/wind', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const icao = normalizeIcao(req.query.icao);
    if (!icao) return res.status(400).json(offlineWind('', 'ICAO must be 3–4 letters/digits'));
    try {
      res.json(patternWindFromWeather(await getStationWeather({ icao }), icao));
    } catch (err) {
      res.json(offlineWind(icao, String(err.message || err)));
    }
  });
  app.get('/cockpit/acs', htmlPage((esc, ctx) => renderAcsPage(esc, ctx)));
  app.get('/cockpit/resources', htmlPage((esc, ctx) => renderResourcesPage(esc, ctx)));
  // Checkride Countdown. Signed out / ?demo=1 (legacy) = synthetic logbook. Signed in (accounts v2) = that student's
  // own entries (+ checkride flight details) and saved ticks/dates via accounts.countdownDoc. Legacy single-user = read-only defaults.
  app.get('/cockpit/countdown', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      if (ctx.demo) {
        const d = demoCountdownInput();
        return res.type('html').send(renderCountdownPage(escapeHtml, { ...ctx, cd: computeCountdown(d.entries, d.config) }));
      }
      const doc = accounts?.countdownDoc ? await accounts.countdownDoc(req) : null;
      const editable = !!(accounts?.countdownDoc && ctx.user?.account?.signedIn);
      const entries = mergeFlightDetails(ctx.entries || [], ctx.cr?.flightDetails || {});
      res.set('Cache-Control', 'no-store').type('html')
        .send(renderCountdownPage(escapeHtml, { ...ctx, editable, cd: computeCountdown(entries, configFromDoc(doc)) }));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });
  app.get('/cockpit/radio', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      const station = ctx.weather?.station?.lat != null ? ctx.weather.station : null;
      // Open data is cached server-side; never hold the page more than ~4 s for a cold fetch
      // (the fetch keeps running and fills the cache for the next load).
      const pending = getRadioAirportData(station, null, { dataDir }).catch(() => null);
      const airportData = await Promise.race([pending, new Promise((r) => setTimeout(() => r(null), 4000))]);
      res.type('html').send(renderRadioPage(escapeHtml, { ...ctx, airportData }));
    } catch (err) {
      console.error('[cockpit]', err);
      res.status(500).type('html').send(`<!doctype html><title>Cockpit error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });
  app.get('/cockpit/settings', htmlPage((esc, ctx) =>
    renderSettingsPage(esc, { ...ctx, rates: ctx.rates ?? (ctx.demo ? demoData().store.rates : store.read().rates) })));

  app.get('/cockpit/replay', async (req, res) => {
    try {
      const ctx = await loadContext(req);
      // Sample replay is only for the signed-out / Explore-with-sample-data path (ctx.demo).
      // A signed-in view never falls back to a sample track and never marks the page as demo.
      const stored = !ctx.demo && req.query.entry
        ? (ctx.getTrack ? await ctx.getTrack(String(req.query.entry)) : getTrack(dataDir, String(req.query.entry)))
        : null;
      const track = ctx.demo ? buildSampleKapaTrack({ startIso: sampleTrackStartIso(ctx.entries) }) : (stored || null);
      const mission = buildMissionMap(ctx.entries, { testDate: ctx.cr?.testDate, cr: ctx.cr });
      const wxForCall = ctx.demo
        ? {
            ...ctx.weather,
            goNoGo: { decision: 'GO', reasons: ['SAMPLE: VFR mins met'], advisory: ctx.weather?.goNoGo?.advisory },
            metar: {
              ...(ctx.weather?.metar || {}),
              windDir: 70,
              windSpeed: 12,
              visibilitySm: 10,
              ceilingFt: 7500,
            },
            bestCrosswind: { runway: '17L', crosswindKt: 10 },
          }
        : ctx.weather;
      const call = todaysCall(wxForCall, ctx.cr, ctx.settings?.limits);
      call.booking = bookingAction(ctx.settings, { demo: ctx.demo });
      const strip = acsSkillStrip(ctx.cr?.acs);
      res.type('html').send(
        renderReplayPage(escapeHtml, {
          demo: !!ctx.demo,
          user: ctx.user,
          track,
          mission,
          call,
          acsStrip: strip,
          cr: ctx.cr,
          settings: ctx.settings,
          station: ctx.weather?.station || null,
        })
      );
    } catch (err) {
      console.error('[replay]', err);
      res.status(500).type('html').send(`<!doctype html><title>Replay error</title><pre>${escapeHtml(String(err.message || err))}</pre>`);
    }
  });

  // Find-a-CFI preview (flag-gated, off by default; not in the nav). Same per-student page context as the cockpit pages.
  registerCfiRoutes(app, { loadContext, escapeHtml, env });

  app.get('/api/cockpit/tracks/sample', (_req, res) => {
    res.json(buildSampleKapaTrack({ startIso: sampleTrackStartIso(demoData().entries) }));
  });

  app.get('/api/cockpit/tracks/:entryId', (req, res) => {
    const track = getTrack(dataDir, req.params.entryId);
    if (!track) return res.status(404).json({ error: 'no track' });
    res.json(track);
  });

  app.post('/api/cockpit/tracks/:entryId', (req, res) => {
    try {
      const body = req.body || {};
      const text = body.text || body.gpx || body.csv || '';
      const filename = body.filename || body.name || '';
      if (!text) return res.status(400).json({ error: 'missing track text' });
      const track = saveTrackForEntry(dataDir, req.params.entryId, text, filename);
      res.status(201).json({ id: track.id, entryId: track.entryId, stats: track.stats, events: track.events, format: track.format });
    } catch (err) {
      res.status(400).json({ error: String(err.message || err) });
    }
  });

  app.post('/api/cockpit/tracks/parse', (req, res) => {
    try {
      const text = req.body?.text || '';
      const filename = req.body?.filename || '';
      const parsed = parseTrack(text, filename);
      const events = detectEvents(parsed.points);
      res.json({ format: parsed.format, pointCount: parsed.points.length, events, points: parsed.points.slice(0, 5) });
    } catch (err) {
      res.status(400).json({ error: String(err.message || err) });
    }
  });
}
