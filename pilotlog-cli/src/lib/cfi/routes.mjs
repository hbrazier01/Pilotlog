/**
 * Find-a-CFI preview routes. None of them is linked from the cockpit nav.
 *
 * Flag PILOTLOG_ENABLE_CFI_PREVIEW (exactly "true" or "1", default off) unlocks every route, including the non-demo
 * behavior (the real logbook share card). With the flag off, the pattern of /cockpit/wb (PR #46) applies to the three
 * preview pages only: /cfi?demo=1, /cfi/me?demo=1 and /cfi/<instructor>?demo=1 render with the fictional SAMPLE data and
 * never read a logbook; without ?demo=1 every /cfi* route is 404, as before. The demo pages' stylesheet
 * (/cfi/chrome.css?demo=1) follows the same rule. Demo pages send X-Robots-Tag: noindex, nofollow + <meta robots>.
 *
 *   GET /cfi                 directory + filter/match + share-my-record   (?demo=1 or signed out = SAMPLE record)
 *   GET /cfi/me              instructor landing view: student pipeline (first tab) + profile editing (second tab)
 *   GET /cfi/:id             instructor profile + request card + instructor-side inbox (browser tab only)
 *   GET /cfi/chrome.css      the pages' only stylesheet (strict CSP: no inline styles)
 *   GET /api/cfi/instructors the mock directory (JSON)
 *   GET /api/cfi/match       ?airport=&aircraft=&goal=&windows=sat-am,sun-am&maxRate= → scored, ordered matches
 *   GET /api/cfi/record      ?fields=total,dual → the share card for the caller's own record: ONLY the listed fields
 *
 * Read-only: no writes, no storage, nothing sent anywhere. The record is the session student's own logbook (accounts v2),
 * the single-user file logbook (legacy), or the shared SAMPLE logbook (?demo=1 / signed out), via the cockpit loadContext.
 */
import { listCfis, getCfi } from './directory.mjs';
import { buildRecordSummary } from './record.mjs';
import { marksFromChecklist, SAMPLE_ACS_MARKS } from './acsProgress.mjs';
import { CFI_HEADERS, cfiStylesheet, renderCfiListPage, renderCfiProfilePage, renderCfiNotFound, defaultQuery, renderCfiMePage } from './cfiPage.mjs';
import { matchCfis, normalizeQuery } from '../../../../public/js/cfi/match.js';
import { demoData } from '../checkride/insights.mjs';
import { computeCheckride } from '../checkride/index.mjs';
import { settingsFor } from '../cockpit/settings.mjs';
import { DEMO_USER } from '../cockpit/profile.mjs';
import { pickShared } from '../../../../public/js/cfi/share.js';

export function cfiPreviewEnabled(env = process.env) {
  const v = String(env.PILOTLOG_ENABLE_CFI_PREVIEW ?? '').trim().toLowerCase();
  return v === 'true' || v === '1';
}

/** The student's record summary from a cockpit page context (entries are already scoped to one student). */
export function summaryFor(ctx = {}, asOf = new Date()) {
  return buildRecordSummary({
    entries: ctx.entries || [],
    flightDetails: ctx.cr?.flightDetails || {},
    store: ctx.cr?.testDate ? { testDate: ctx.cr.testDate } : null,
    asOf,
    sample: !!ctx.demo,
    timeZone: ctx.settings?.timeZone || '',
    acsMarks: ctx.acsMarks || marksFromChecklist(ctx.cr?.acs),
  });
}

const NOINDEX = Object.freeze({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });

/** Fictional SAMPLE context for the demo-only mode: no logbook, settings or session is read. */
export function sampleContext() {
  const d = demoData();
  return { demo: true, demoOnly: true, entries: d.entries, cr: computeCheckride(d.entries, d.store), settings: settingsFor({ demo: true }), acsMarks: SAMPLE_ACS_MARKS,
    rates: d.store.rates, user: { ...DEMO_USER } };
}

export function registerCfiRoutes(app, { loadContext, escapeHtml, env = process.env } = {}) {
  const isDemo = (req) => req.query.demo === '1';
  /** Flag on → full preview. Flag off → only ?demo=1 on the three pages + their stylesheet (demoOnly). */
  const gate = ({ demoPages = false } = {}) => (req, res, next) => {
    if (cfiPreviewEnabled(env)) return next();
    if (demoPages && isDemo(req)) { res.locals.cfiDemoOnly = true; return next(); }
    res.status(404).set(NOINDEX).type('text').send('Not found');
  };
  const contextFor = async (req, res) => (res.locals.cfiDemoOnly ? sampleContext() : loadContext(req));
  const fail = (res, err, json = false) => {
    console.error('[cfi]', err);
    if (json) return res.status(500).json({ error: 'request failed' });
    res.status(500).type('html').send('<!doctype html><title>Find a CFI error</title><pre>' + escapeHtml(String(err.message || err)) + '</pre>');
  };

  app.get('/cfi/chrome.css', gate({ demoPages: true }), (_req, res) => {
    res.set({ 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).type('text/css').send(cfiStylesheet());
  });
  app.get('/cfi', gate({ demoPages: true }), async (req, res) => {
    try {
      const ctx = await contextFor(req, res);
      res.set(CFI_HEADERS).type('html').send(renderCfiListPage(escapeHtml, { ctx, instructors: listCfis(), summary: summaryFor(ctx), query: defaultQuery(ctx) }));
    } catch (err) { fail(res, err); }
  });
  // Registered before /cfi/:id so "me" is never read as an instructor id. ?as=demo-c previews another fictional instructor.
  app.get('/cfi/me', gate({ demoPages: true }), async (req, res) => {
    try {
      const ctx = await contextFor(req, res);
      const all = listCfis();
      const cfi = (typeof req.query.as === 'string' && getCfi(req.query.as)) || all[0];
      res.set(CFI_HEADERS).type('html').send(renderCfiMePage(escapeHtml, { ctx, cfi, instructors: all }));
    } catch (err) { fail(res, err); }
  });
  app.get('/cfi/:id', gate({ demoPages: true }), async (req, res) => {
    try {
      const ctx = await contextFor(req, res);
      const cfi = getCfi(req.params.id);
      if (!cfi) return res.status(404).set(CFI_HEADERS).type('html').send(renderCfiNotFound(escapeHtml, ctx));
      res.set(CFI_HEADERS).type('html').send(renderCfiProfilePage(escapeHtml, { ctx, cfi, summary: summaryFor(ctx), query: defaultQuery(ctx) }));
    } catch (err) { fail(res, err); }
  });
  app.get('/api/cfi/instructors', gate(), (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ preview: true, sample: true, instructors: listCfis() });
  });
  app.get('/api/cfi/match', gate(), (req, res) => {
    const q = normalizeQuery({
      airport: req.query.airport, aircraft: req.query.aircraft, goal: req.query.goal,
      windows: typeof req.query.windows === 'string' ? req.query.windows : '', maxRate: req.query.maxRate,
    });
    res.set('Cache-Control', 'no-store').json({ preview: true, query: q,
      matches: matchCfis(listCfis(), q).map(({ cfi, match }) => ({ id: cfi.id, name: cfi.name, ...match })) });
  });
  app.get('/api/cfi/record', gate(), async (req, res) => {
    try {
      const ctx = await loadContext(req);
      const fields = typeof req.query.fields === 'string' ? req.query.fields.split(',') : [];
      res.set('Cache-Control', 'no-store').json({ preview: true, demo: !!ctx.demo, card: pickShared(summaryFor(ctx), fields) });
    } catch (err) { fail(res, err, true); }
  });
}
