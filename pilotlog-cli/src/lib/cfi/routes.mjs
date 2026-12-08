/**
 * Find-a-CFI preview routes. All of them 404 unless PILOTLOG_ENABLE_CFI_PREVIEW is exactly "true" or "1" (default off),
 * and none of them is linked from the cockpit nav.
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
import { CFI_HEADERS, cfiStylesheet, renderCfiListPage, renderCfiProfilePage, renderCfiNotFound, defaultQuery, renderCfiMePage } from './cfiPage.mjs';
import { matchCfis, normalizeQuery } from '../../../../public/js/cfi/match.js';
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
  });
}

export function registerCfiRoutes(app, { loadContext, escapeHtml, env = process.env } = {}) {
  const gate = (req, res, next) => {
    if (cfiPreviewEnabled(env)) return next();
    res.status(404).type('text').send('Not found');
  };
  const fail = (res, err, json = false) => {
    console.error('[cfi]', err);
    if (json) return res.status(500).json({ error: 'request failed' });
    res.status(500).type('html').send('<!doctype html><title>Find a CFI error</title><pre>' + escapeHtml(String(err.message || err)) + '</pre>');
  };

  app.get('/cfi/chrome.css', gate, (_req, res) => {
    res.set({ 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' }).type('text/css').send(cfiStylesheet());
  });
  app.get('/cfi', gate, async (req, res) => {
    try {
      const ctx = await loadContext(req);
      res.set(CFI_HEADERS).type('html').send(renderCfiListPage(escapeHtml, { ctx, instructors: listCfis(), summary: summaryFor(ctx), query: defaultQuery(ctx) }));
    } catch (err) { fail(res, err); }
  });
  // Registered before /cfi/:id so "me" is never read as an instructor id. ?as=demo-c previews another fictional instructor.
  app.get('/cfi/me', gate, async (req, res) => {
    try {
      const ctx = await loadContext(req);
      const all = listCfis();
      const cfi = (typeof req.query.as === 'string' && getCfi(req.query.as)) || all[0];
      res.set(CFI_HEADERS).type('html').send(renderCfiMePage(escapeHtml, { ctx, cfi, instructors: all }));
    } catch (err) { fail(res, err); }
  });
  app.get('/cfi/:id', gate, async (req, res) => {
    try {
      const ctx = await loadContext(req);
      const cfi = getCfi(req.params.id);
      if (!cfi) return res.status(404).set(CFI_HEADERS).type('html').send(renderCfiNotFound(escapeHtml, ctx));
      res.set(CFI_HEADERS).type('html').send(renderCfiProfilePage(escapeHtml, { ctx, cfi, summary: summaryFor(ctx), query: defaultQuery(ctx) }));
    } catch (err) { fail(res, err); }
  });
  app.get('/api/cfi/instructors', gate, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ preview: true, sample: true, instructors: listCfis() });
  });
  app.get('/api/cfi/match', gate, (req, res) => {
    const q = normalizeQuery({
      airport: req.query.airport, aircraft: req.query.aircraft, goal: req.query.goal,
      windows: typeof req.query.windows === 'string' ? req.query.windows : '', maxRate: req.query.maxRate,
    });
    res.set('Cache-Control', 'no-store').json({ preview: true, query: q,
      matches: matchCfis(listCfis(), q).map(({ cfi, match }) => ({ id: cfi.id, name: cfi.name, ...match })) });
  });
  app.get('/api/cfi/record', gate, async (req, res) => {
    try {
      const ctx = await loadContext(req);
      const fields = typeof req.query.fields === 'string' ? req.query.fields.split(',') : [];
      res.set('Cache-Control', 'no-store').json({ preview: true, demo: !!ctx.demo, card: pickShared(summaryFor(ctx), fields) });
    } catch (err) { fail(res, err, true); }
  });
}
