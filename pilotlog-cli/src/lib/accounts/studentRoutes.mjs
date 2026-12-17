/**
 * studentRoutes.mjs — per-student scoping for the cockpit, checkride, replay tracks, radio practice and
 * AI-coach usage (PR #11's requireStudent/studentData, rebuilt on accounts v2 sessions).
 *
 * Registered by readApi ONLY when registerAccountsV2() reports enabled (PILOTLOG_ACCOUNTS_V2=true + Postgres),
 * and BEFORE the legacy cockpit/checkride routes, so in v2 mode these handlers answer first. With the flag
 * off nothing here is mounted and the legacy single-user file/wallet behaviour is untouched.
 *
 *   signed in  (req.accountV2)  → reads/writes only that student's student_docs rows.
 *                                 ?demo=1 is ignored so a session is never switched to SAMPLE data.
 *   signed out                  → GETs return SAMPLE (demo) data, writes return 401
 * The student id comes only from the server-side session; no route takes a student id from the client.
 */
import crypto from "node:crypto";
import { createStudentStore } from "./studentStore.mjs";
import { createStudentData, sanitizeRadioAttempt } from "./studentData.mjs";
import { createCountdownStore } from "./countdownStore.mjs";
import { sameOriginWritesV2 } from "./http.mjs";
import { computeCheckride, mergeFlightDetails, ENDORSEMENT_CATALOG, sanitizeEndorsement, ACS_STATUSES, isValidAcsTask } from "../checkride/index.mjs";
import { demoData } from "../checkride/insights.mjs";
import { demoCountdownInput } from "../checkride/demoCountdown.mjs";
import { computeCountdown, applyCountdownPatch, normalizeCountdownDoc, configFromDoc } from "../checkride/countdown.mjs";
import { sanitizeEntry } from "../cockpit/entries.mjs";
import { planImport } from "../logbook-import/plan.mjs";
import { readText, previewPayload, commitImport, IMPORT_PATHS, COMMIT_COOLDOWN_MS } from "../logbook-import/service.mjs";
import { listImportBatches, undoImportBatch, BATCH_ID_RE } from "../logbook-import/undo.mjs";
import { syncRampBatch } from "../ramp/service.mjs";
import { rampModeEnabled, RAMP_PATHS } from "../ramp/routes.mjs";
import { settingsFor, sanitizeSettings } from "../cockpit/settings.mjs";
import { DEMO_USER, formatPilotChip } from "../cockpit/profile.mjs";
import { instructorBriefing } from "../cockpit/briefing.mjs";
import { getStationWeather } from "../weather/fetch.mjs";
import { buildTrack } from "../replay/tracks.mjs";
import { parseTrack } from "../replay/parse.mjs";
import { detectEvents } from "../replay/events.mjs";
import { renderCheckridePage } from "../../checkrideView.mjs";
import { sanitizeFlightDetails } from "../../checkrideRoutes.mjs";
import { SCENARIOS } from "../../../../public/js/atc-engine.js";

export const ENTRY_ID_RE = /^[0-9a-f]{16}$/;
const SCENARIO_IDS = SCENARIOS.map((s) => s.id);
const SIGN_IN_REQUIRED = { error: "sign in required", signIn: "/signin" };

/** Display chip for a signed-in student (name from settings if set, else a neutral label). */
export function studentUser(settings, studentId) {
  const chip = formatPilotChip(settings?.pilotName || "");
  return {
    name: chip?.name || "STUDENT PILOT", initials: chip?.initials || "SP", role: "PRIVATE PILOT STUDENT", sample: false,
    account: { signedIn: true, studentId },
  };
}

// snapshots: the tamper-evident backup service (lib/snapshots/service.mjs), passed only when
// PILOTLOG_ENABLE_SNAPSHOT_BACKUP is on. null (the default) leaves import and undo exactly as before.
export function registerStudentRoutes(app, { pool, escapeHtml, env = process.env, data: injected = null, countdown: injectedCountdown = null, snapshots = null }) {
  const data = injected ?? createStudentData(createStudentStore({ pool, env }));
  const countdownStore = injectedCountdown ?? (pool ? createCountdownStore({ pool }) : null);
  const st = (req) => (req.accountV2?.studentId ? { id: req.accountV2.studentId } : null);
  const guard = sameOriginWritesV2({ env });
  const wrap = (fn) => async (req, res, next) => {
    try { await fn(req, res, next); } catch (err) {
      console.error(`[student] ${req.method} ${req.path}: ${err.message}`);
      if (!res.headersSent) res.status(500).json({ error: "request failed" });
    }
  };
  /** Writes: same-origin + signed-in, else 401. */
  const write = (fn) => [guard, wrap(async (req, res, next) => {
    const s = st(req);
    if (!s) return res.status(401).json(SIGN_IN_REQUIRED);
    res.set("Cache-Control", "no-store");
    return fn(req, res, s, next);
  })];
  // Sample data only when there is no session. ?demo=1 must not replace a signed-in logbook.
  const isDemo = (req) => !st(req);

  async function studentState(s, asOf) {
    const [entries, store] = await Promise.all([data.entries(s), data.checkride(s)]);
    return { entries, store, cr: computeCheckride(entries, store, { asOf }) };
  }

  /** Page context for cockpit HTML pages (passed to registerCockpitRoutes as accounts.loadContext). */
  async function loadContext(req) {
    const s = st(req);
    if (!s) {
      const d = demoData();
      const cr = computeCheckride(d.entries, d.store);
      const weather = await getStationWeather({ demo: true });
      const settings = settingsFor({ demo: true });
      const briefing = instructorBriefing(cr, { instructorName: settings.instructorName });
      return { demo: true, entries: d.entries, cr, weather, briefing, settings, rates: d.store.rates,
        user: { ...DEMO_USER, account: { signedIn: !!s } }, getTrack: async () => null };
    }
    const settings = await data.settings(s);
    const { entries, store, cr } = await studentState(s);
    const weather = await getStationWeather({ icao: settings.homeAirport, force: req.query.refresh === "1" });
    const briefing = instructorBriefing(cr, { instructorName: settings.instructorName });
    return { demo: false, entries, cr, weather, briefing, settings, rates: store.rates, user: studentUser(settings, s.id),
      getTrack: async (entryId) => (ENTRY_ID_RE.test(entryId) ? (await data.tracks(s))[entryId] || null : null) };
  }

  // Global switching of the single-user wallet cache would let one visitor change what another sees.
  // In v2 mode wallets are identities (/api/v2/auth/wallet/*), so the legacy connect endpoint is closed.
  app.post("/wallet/connect", (_req, res) => res.status(410).json({ error: "Wallet connect moved to sign-in. Use /signin, then link your wallet from Account.", signIn: "/signin" }));

  // ── settings + weather ──
  app.get("/api/weather", wrap(async (req, res) => {
    const demo = isDemo(req);
    const icao = demo ? "" : (await data.settings(st(req))).homeAirport;
    res.json(await getStationWeather({ icao, demo, force: req.query.refresh === "1" }));
  }));
  app.get("/api/cockpit/settings", wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (isDemo(req)) return res.json({ demo: true, signedIn: !!st(req), settings: settingsFor({ demo: true }), rates: demoData().store.rates });
    const s = st(req);
    res.json({ demo: false, signedIn: true, settings: await data.settings(s), rates: (await data.checkride(s)).rates });
  }));
  app.put("/api/cockpit/settings", ...write(async (req, res, s) => {
    const body = req.body || {};
    let next, rates = null;
    try {
      next = sanitizeSettings(body, await data.settings(s));
      if (body.rates && (body.rates.aircraftRate !== undefined || body.rates.instructorRate !== undefined)) {
        const cur = await data.checkride(s);
        const a = body.rates.aircraftRate ?? cur.rates?.aircraftRate, i = body.rates.instructorRate ?? cur.rates?.instructorRate;
        if (!(Number(a) >= 0 && Number(a) < 10000) || !(Number(i) >= 0 && Number(i) < 10000)) throw new Error("rates must be numbers between 0 and 10000");
        rates = { aircraftRate: Number(a), instructorRate: Number(i), aircraftLabel: next.aircraftLabel || cur.rates?.aircraftLabel || "" };
        cur.rates = rates;
        await data.saveCheckride(s, cur);
      }
    } catch (err) { return res.status(400).json({ ok: false, error: String(err.message || err) }); }
    res.json({ ok: true, settings: await data.saveSettings(s, next), rates });
  }));

  // ── logbook entries ──
  app.get("/api/cockpit/entries", wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (isDemo(req)) return res.json({ demo: true, signedIn: !!st(req), entries: demoData().entries });
    res.json({ demo: false, signedIn: true, entries: await data.entries(st(req)) });
  }));
  app.post("/api/cockpit/entries", ...write(async (req, res, s) => {
    let body;
    try { body = sanitizeEntry(req.body || {}); } catch (err) { return res.status(400).json({ error: err.message }); }
    const entries = await data.entries(s);
    if (entries.length >= 5000) return res.status(400).json({ error: "logbook is full" });
    const entry = { id: crypto.randomBytes(8).toString("hex"), ...body, dual: body.dual ?? (body.solo ? 0 : body.totalTime),
      solo: body.solo ?? 0, from: body.from || "", to: body.to || body.from || "", createdAt: new Date().toISOString() };
    entries.push(entry);
    await data.saveEntries(s, entries);
    res.status(201).json(entry);
  }));
  // ── logbook CSV import (ForeFlight + plain CSV): preview writes nothing; commit saves UNSIGNED entries only ──
  // Preview works signed out (stateless, no duplicate check) and signed in (duplicates checked against that student's
  // own logbook). Commit needs a session, re-parses the submitted text server-side, and is limited to one per cooldown.
  // Undo lists and removes only this student's unsigned csv-import rows for a given batch id (idempotent).
  const cooldownEnv = Number(env.PILOTLOG_IMPORT_COOLDOWN_MS);
  const importCooldownMs = env.PILOTLOG_IMPORT_COOLDOWN_MS !== undefined && Number.isFinite(cooldownEnv) && cooldownEnv >= 0 ? cooldownEnv : COMMIT_COOLDOWN_MS;
  const lastImportAt = new Map();
  app.post(IMPORT_PATHS.preview, guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const t = readText(req.body);
    if (t.error) return res.status(400).json({ ok: false, error: t.error, errors: [t.error] });
    const s = st(req);
    const existing = s ? await data.entries(s) : [];
    const plan = planImport(t.text, existing);
    res.status(plan.ok ? 200 : 400).json(previewPayload(plan, { signedIn: !!s, demo: !s, existingCount: existing.length }));
  }));
  app.post(IMPORT_PATHS.commit, ...write(async (req, res, s) => {
    const now = Date.now();
    const last = lastImportAt.get(s.id);
    if (last !== undefined && now - last < importCooldownMs) {
      const wait = Math.max(1, Math.ceil((importCooldownMs - (now - last)) / 1000));
      res.set("Retry-After", String(wait));
      return res.status(429).json({ error: `Wait ${wait} second${wait === 1 ? "" : "s"} before importing again.`, retryAfterSeconds: wait });
    }
    lastImportAt.set(s.id, now); // stamped before any await so a double-click cannot import twice
    for (const [k, v] of lastImportAt) if (now - v > importCooldownMs) lastImportAt.delete(k);
    let result;
    try {
      const existing = await data.entries(s);
      result = commitImport(req.body, existing);
      if (result.status === 201) await data.saveEntries(s, result.entries);
    } catch (err) { lastImportAt.delete(s.id); throw err; }
    if (result.status !== 201) lastImportAt.delete(s.id);
    // After a saved import: an append-only snapshot of the whole logbook. afterImport never throws, so a snapshot
    // problem cannot turn a saved import into an error; anchoring is queued, never awaited.
    if (result.status === 201 && snapshots) {
      const snap = await snapshots.afterImport(s.id, result.body.batchId);
      result.body = snap ? { ...result.body, snapshot: snap } : { ...result.body, snapshot: null, snapshotWarning: "Imported, but the backup snapshot could not be saved." };
    }
    res.status(result.status).json(result.body);
  }));
  app.get(IMPORT_PATHS.batches, guard, wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const s = st(req);
    if (!s) return res.status(401).json(SIGN_IN_REQUIRED);
    res.json({ ok: true, signedIn: true, demo: false, batches: listImportBatches(await data.entries(s)) });
  }));
  app.post(IMPORT_PATHS.undo, ...write(async (req, res, s) => {
    if (req.body?.confirm !== true) return res.status(400).json({ error: "Confirm before undoing this import." });
    const batchId = typeof req.body?.batchId === "string" ? req.body.batchId.trim() : "";
    if (!BATCH_ID_RE.test(batchId)) return res.status(400).json({ error: "That import could not be found." });
    const result = undoImportBatch(await data.entries(s), batchId);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    if (result.removed) await data.saveEntries(s, result.entries);
    // Undo never deletes snapshots: when rows were removed it adds a new "after undo" snapshot (earlier ones stay).
    const snapshot = result.removed && snapshots ? await snapshots.afterUndo(s.id, result.batchId) : undefined;
    res.json({ ok: true, batchId: result.batchId, removed: result.removed, kept: result.kept, unsigned: true, batches: result.batches, ...(snapshot !== undefined ? { snapshot } : {}) });
  }));
  // ── Ramp Mode offline sync: verified flights from the device outbox become UNSIGNED logbook entries (idempotent per entry id) ──
  if (rampModeEnabled(env)) {
    app.post(RAMP_PATHS.sync, ...write(async (req, res, s) => {
      try { res.json(await syncRampBatch(data, s, req.body?.entries)); }
      catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); throw err; }
    }));
  }
  app.put("/api/cockpit/entries/:id", ...write(async (req, res, s) => {
    const entries = await data.entries(s);
    const i = ENTRY_ID_RE.test(req.params.id) ? entries.findIndex((e) => e.id === req.params.id) : -1;
    if (i < 0) return res.status(404).json({ error: "unknown entry" });
    let patch;
    try { patch = sanitizeEntry(req.body || {}, { partial: true }); } catch (err) { return res.status(400).json({ error: err.message }); }
    entries[i] = { ...entries[i], ...patch, updatedAt: new Date().toISOString() };
    await data.saveEntries(s, entries);
    res.json(entries[i]);
  }));
  app.delete("/api/cockpit/entries/:id", ...write(async (req, res, s) => {
    const entries = await data.entries(s);
    const next = entries.filter((e) => e.id !== req.params.id);
    if (next.length === entries.length) return res.status(404).json({ error: "unknown entry" });
    await data.saveEntries(s, next);
    res.json({ ok: true });
  }));

  // ── replay tracks (sample + parse stay on the legacy handlers: they hold no student data) ──
  app.post("/api/cockpit/tracks/parse", (req, res) => { // stateless preview; registered first so it never hits :entryId
    try {
      const parsed = parseTrack(req.body?.text || "", req.body?.filename || "");
      res.json({ format: parsed.format, pointCount: parsed.points.length, events: detectEvents(parsed.points), points: parsed.points.slice(0, 5) });
    } catch (err) { res.status(400).json({ error: String(err.message || err) }); }
  });
  app.get("/api/cockpit/tracks/:entryId", wrap(async (req, res, next) => {
    if (req.params.entryId === "sample") return next();
    const s = st(req);
    if (!s) return res.status(401).json(SIGN_IN_REQUIRED);
    const t = ENTRY_ID_RE.test(req.params.entryId) ? (await data.tracks(s))[req.params.entryId] : null;
    if (!t) return res.status(404).json({ error: "no track" });
    res.set("Cache-Control", "no-store").json(t);
  }));
  app.post("/api/cockpit/tracks/:entryId", ...write(async (req, res, s) => {
    if (!ENTRY_ID_RE.test(req.params.entryId)) return res.status(400).json({ error: "invalid entry id" });
    if (!(await data.entries(s)).some((e) => e.id === req.params.entryId)) return res.status(404).json({ error: "unknown entry" });
    const body = req.body || {};
    const text = body.text || body.gpx || body.csv || "";
    if (!text) return res.status(400).json({ error: "missing track text" });
    let track;
    try { track = buildTrack(req.params.entryId, text, body.filename || body.name || ""); } catch (err) { return res.status(400).json({ error: String(err.message || err) }); }
    const all = await data.tracks(s);
    all[req.params.entryId] = track;
    await data.saveTracks(s, all);
    res.status(201).json({ id: track.id, entryId: track.entryId, stats: track.stats, events: track.events, format: track.format });
  }));

  // ── radio practice history ──
  app.get("/api/cockpit/radio/attempts", wrap(async (req, res) => {
    const s = st(req);
    if (!s) return res.status(401).json(SIGN_IN_REQUIRED);
    res.set("Cache-Control", "no-store").json({ attempts: await data.radio(s) });
  }));
  app.post("/api/cockpit/radio/attempts", ...write(async (req, res, s) => {
    let a;
    try { a = sanitizeRadioAttempt(req.body || {}, SCENARIO_IDS); } catch (err) { return res.status(400).json({ error: err.message }); }
    res.status(201).json(await data.addRadioAttempt(s, a));
  }));

  // ── AI-coach usage (read-only; recordUsage is server-side only) ──
  app.get("/api/cockpit/usage", wrap(async (req, res) => {
    const s = st(req);
    if (!s) return res.status(401).json(SIGN_IN_REQUIRED);
    res.set("Cache-Control", "no-store").json(await data.store.usage(s.id));
  }));

  // ── checkride ──
  const crUpdate = (fn) => write(async (req, res, s) => {
    const store = await data.checkride(s);
    try { await fn(req, store, s); } catch (err) { return res.status(400).json({ ok: false, error: err.message }); }
    await data.saveCheckride(s, store);
    res.json({ ok: true });
  });
  app.get("/api/checkride", wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const asOf = req.query.asOf ? String(req.query.asOf) : undefined;
    if (isDemo(req)) { const d = demoData(); return res.json({ ...computeCheckride(d.entries, d.store, { asOf }), demo: true }); }
    res.json((await studentState(st(req), asOf)).cr);
  }));
  app.put("/api/checkride/rates", ...crUpdate((req, s) => {
    const a = Number(req.body?.aircraftRate), i = Number(req.body?.instructorRate);
    if (!(a >= 0 && a < 10000) || !(i >= 0 && i < 10000)) throw new Error("rates must be numbers between 0 and 10000");
    s.rates = { aircraftRate: a, instructorRate: i, aircraftLabel: String(req.body?.aircraftLabel ?? s.rates?.aircraftLabel ?? "").slice(0, 40) };
  }));
  app.put("/api/checkride/test-date", ...crUpdate((req, s) => {
    const d = req.body?.testDate;
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(String(d))) throw new Error("testDate must be YYYY-MM-DD");
    s.testDate = d || null;
  }));
  app.put("/api/checkride/endorsements/:key", ...crUpdate((req, s) => {
    if (!ENDORSEMENT_CATALOG.some((c) => c.key === req.params.key)) throw new Error("unknown endorsement");
    s.endorsements[req.params.key] = sanitizeEndorsement(req.body);
  }));
  app.put("/api/checkride/acs/:taskId", ...crUpdate((req, s) => {
    if (!isValidAcsTask(req.params.taskId)) throw new Error("unknown ACS task");
    if (!ACS_STATUSES.includes(req.body?.status)) throw new Error("invalid status");
    s.acs[req.params.taskId] = { status: req.body.status, updatedAt: new Date().toISOString() };
  }));
  app.put("/api/checkride/flights/:entryId", ...crUpdate(async (req, s, student) => {
    if (!(await data.entries(student)).some((e) => e.id === req.params.entryId)) throw new Error("unknown flight");
    s.flights[req.params.entryId] = sanitizeFlightDetails(req.body);
  }));
  app.get("/checkride", wrap(async (req, res) => {
    if (isDemo(req)) {
      const d = demoData();
      return res.type("html").send(renderCheckridePage(computeCheckride(d.entries, d.store), escapeHtml, { entries: d.entries, demo: true }));
    }
    const { entries, cr } = await studentState(st(req));
    res.set("Cache-Control", "no-store").type("html").send(renderCheckridePage(cr, escapeHtml, { entries }));
  }));

  // ── checkride countdown (per-student ticks, check-offs and dates; student id only from the session) ──
  /** Saved countdown doc for the session student; null when signed out. Missing table (migration not run) → defaults. */
  async function countdownDoc(req) {
    const s = st(req);
    if (!s || !countdownStore) return null;
    try { return normalizeCountdownDoc(await countdownStore.get(s.id)); } catch (err) {
      if (/student_countdown/.test(String(err.message))) { console.error("[student] countdown table missing; run migrations"); return normalizeCountdownDoc(null); }
      throw err;
    }
  }
  async function countdownState(s, doc) {
    const { entries, store } = await studentState(s);
    return computeCountdown(mergeFlightDetails(entries, store.flights), configFromDoc(doc));
  }
  app.get("/api/cockpit/countdown", wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (isDemo(req)) { const d = demoCountdownInput(); return res.json({ demo: true, signedIn: false, countdown: computeCountdown(d.entries, d.config) }); }
    const doc = await countdownDoc(req);
    res.json({ demo: false, signedIn: true, doc, countdown: await countdownState(st(req), doc) });
  }));
  app.put("/api/cockpit/countdown", ...write(async (req, res, s) => {
    if (!countdownStore) return res.status(503).json({ error: "countdown storage unavailable" });
    let next;
    const current = await countdownStore.get(s.id); // DB errors → 500 via wrap, never echoed
    try { next = applyCountdownPatch(current, req.body); } catch (err) { return res.status(400).json({ ok: false, error: String(err.message || err) }); }
    await countdownStore.put(s.id, next);
    res.json({ ok: true, doc: next });
  }));


  /** Pre-Lesson Brief context: the session student's own settings only; signed out → SAMPLE. */
  async function briefContext(req) {
    const s = st(req);
    if (!s) return { demo: true, settings: settingsFor({ demo: true }), user: { ...DEMO_USER, account: { signedIn: false } } };
    const settings = await data.settings(s);
    return { demo: false, settings, user: studentUser(settings, s.id) };
  }

  return { loadContext, data, countdownDoc, briefContext };
}
