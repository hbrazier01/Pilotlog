/**
 * service.mjs — Ramp Mode server side: verify offline-captured flights and turn them into logbook entries.
 *
 * Every accepted entry is stored UNSIGNED: source "ramp-offline", unsigned true, and no instructor, signature or
 * endorsement field of any kind (the entry is built from an allow-list; nothing from the client payload is spread in).
 * Idempotent per (student, clientEntryId): the same seal again = "duplicate" (safe retry), different contents under the
 * same id = "conflict". Entries live in the student's own logbook document, so ids are scoped to one student.
 */
import crypto from "node:crypto";
import { sanitizeEntry } from "../cockpit/entries.mjs";
import { rampDigest, validateRampFlight, normalizeRampFlight, RAMP_FORMAT } from "./canonical.mjs";

export const RAMP_SOURCE = "ramp-offline";
export const RAMP_MAX_BATCH = 50;
export const LOGBOOK_MAX_ENTRIES = 5000;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** The logbook entry for one verified Ramp Mode flight. Allow-list only: nothing here can carry a signature. */
export function buildRampEntry({ clientEntryId, sha256, capturedAt, flight }, { now = new Date(), newId = () => crypto.randomBytes(8).toString("hex") } = {}) {
  const f = normalizeRampFlight(flight);
  const body = sanitizeEntry({
    date: f.date, totalTime: f.total, dual: f.dual, solo: 0, pic: f.pic, xc: f.xc, night: f.night,
    dayLandings: f.dayLandings, nightLandings: f.nightLandings, from: f.from, to: f.to, aircraftId: f.aircraftIdent, remarks: f.remarks,
  });
  return {
    id: newId(), ...body, dual: body.dual ?? 0, solo: 0, from: body.from || "", to: body.to || body.from || "", createdAt: now.toISOString(),
    source: RAMP_SOURCE, unsigned: true,
    ramp: {
      clientEntryId, sha256, aircraftType: f.aircraftType,
      capturedAt: ISO_RE.test(String(capturedAt ?? "")) ? String(capturedAt) : "", receivedAt: now.toISOString(),
    },
  };
}

/**
 * Pure planner. Given the student's current logbook and an incoming batch, returns
 *   { results: [{clientEntryId, status, reason?}], additions: [entry…] }
 * status ∈ accepted | duplicate | conflict | rejected. Nothing is written here; the caller saves `additions`.
 */
export async function planRampBatch(existing, entries, { now = () => new Date(), newId } = {}) {
  if (!Array.isArray(entries)) throw Object.assign(new Error("entries must be an array"), { status: 400 });
  if (entries.length > RAMP_MAX_BATCH) throw Object.assign(new Error(`at most ${RAMP_MAX_BATCH} entries per sync`), { status: 413 });
  const known = new Map();
  for (const e of existing) if (e?.source === RAMP_SOURCE && e.ramp?.clientEntryId) known.set(e.ramp.clientEntryId, e.ramp.sha256);
  let room = LOGBOOK_MAX_ENTRIES - existing.length;
  const results = [];
  const additions = [];
  for (const e of entries) {
    const clientEntryId = String(e?.clientEntryId ?? "");
    const r = (status, reason) => results.push(reason ? { clientEntryId, status, reason } : { clientEntryId, status });
    if (!ID_RE.test(clientEntryId)) { r("rejected", "bad clientEntryId"); continue; }
    if (e.format !== RAMP_FORMAT) { r("rejected", "unsupported format"); continue; }
    const issues = validateRampFlight(e.flight ?? {}, { today: now() });
    if (issues.length) { r("rejected", `invalid: ${issues.map((i) => i.field).join(",")}`); continue; }
    const digest = await rampDigest(clientEntryId, e.flight);
    if (digest !== String(e.sha256 ?? "").toLowerCase()) { r("rejected", "integrity check failed (sha256 mismatch)"); continue; }
    if (known.has(clientEntryId)) {
      if (known.get(clientEntryId) === digest) r("duplicate"); else r("conflict", "same entry id, different contents");
      continue;
    }
    if (room <= 0) { r("rejected", "logbook is full"); continue; }
    room -= 1;
    known.set(clientEntryId, digest); // the same id twice in one batch is a duplicate, not two entries
    additions.push(buildRampEntry({ clientEntryId, sha256: digest, capturedAt: e.capturedAt, flight: e.flight }, { now: now(), newId }));
    r("accepted");
  }
  return { results, additions };
}

// One in-flight sync per student at a time (process-local). Logbook writes are read-modify-write on one document, so two
// overlapping syncs could otherwise drop each other's additions and the device would delete entries that never landed.
const chains = new Map();
export function withStudentLock(studentId, fn) {
  const prev = chains.get(studentId) || Promise.resolve();
  const run = prev.catch(() => {}).then(fn);
  const tail = run.catch(() => {});
  chains.set(studentId, tail);
  tail.then(() => { if (chains.get(studentId) === tail) chains.delete(studentId); });
  return run;
}

/** Accept a batch for a signed-in student: lock, read the logbook, plan, save additions once, answer per entry. */
export async function syncRampBatch(data, student, entries, opts = {}) {
  if (!student?.id) throw Object.assign(new Error("no student"), { status: 401 });
  return withStudentLock(student.id, async () => {
    const existing = await data.entries(student);
    const { results, additions } = await planRampBatch(existing, entries, opts);
    if (additions.length) await data.saveEntries(student, [...existing, ...additions]);
    return { ok: true, unsigned: true, results };
  });
}
