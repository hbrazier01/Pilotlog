// outbox.js — Ramp Mode on-device store (IndexedDB). Each flight is saved with a SHA-256 seal of its canonical form,
// written in one transaction under a cross-tab Web Lock. A flight leaves the pending store only after the server answers
// accepted/duplicate (then it moves to a short read-only "synced" history); tampered, rejected or conflicting flights stay put
// and are flagged. Nothing here ever marks a flight signed: the server stores everything it receives as unsigned.
import { rampDigest, validateRampFlight, normalizeRampFlight, RAMP_FORMAT } from "./canonical.js";

export const DB_NAME = "pilotlog-ramp";
export const PENDING = "pending_flights";
export const SYNCED = "synced_flights";
export const SYNC_URL = "/api/v2/ramp/sync";
export const BATCH = 50;
export const SYNCED_KEEP = 25;
const LOCK = "pilotlog-ramp-outbox";
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("pilotlog-ramp") : null;

const req = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const done = (tx) => new Promise((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error); tx.onabort = () => fail(tx.error || new Error("transaction aborted")); });
const withLock = (fn) => (navigator.locks?.request ? navigator.locks.request(LOCK, fn) : fn());

let dbPromise = null;
export function openOutbox() {
  if (!dbPromise) {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = (ev) => {
      const db = r.result;
      if (ev.oldVersion < 1) db.createObjectStore(PENDING, { keyPath: "clientEntryId" }).createIndex("capturedAt", "capturedAt");
      if (ev.oldVersion < 2) db.createObjectStore(SYNCED, { keyPath: "clientEntryId" }).createIndex("syncedAt", "syncedAt");
    };
    dbPromise = req(r);
  }
  return dbPromise;
}

export function onOutboxChange(fn) { channel?.addEventListener("message", fn); }
const announce = () => channel?.postMessage({ type: "changed" });

export async function saveFlight(input) {
  const issues = validateRampFlight(input);
  if (issues.length) return { ok: false, issues };
  const flight = normalizeRampFlight(input);
  const clientEntryId = crypto.randomUUID();
  const record = { clientEntryId, format: RAMP_FORMAT, flight, capturedAt: new Date().toISOString(),
    sha256: await rampDigest(clientEntryId, flight), lastError: null };
  await withLock(async () => {
    const db = await openOutbox();
    const tx = db.transaction(PENDING, "readwrite");
    tx.objectStore(PENDING).add(record);
    await done(tx);
  });
  announce();
  return { ok: true, record };
}

/** All pending records, oldest first, each re-verified: integrity = "ok" | "tampered". */
export async function listPending() {
  const db = await openOutbox();
  const all = await req(db.transaction(PENDING, "readonly").objectStore(PENDING).index("capturedAt").getAll());
  return Promise.all(all.map(async (r) => ({ ...r,
    integrity: r.format === RAMP_FORMAT && (await rampDigest(r.clientEntryId, r.flight)) === r.sha256 ? "ok" : "tampered" })));
}

/** Recently synced flights, newest first (read-only history kept on the device so it can be read offline). */
export async function listSynced() {
  const db = await openOutbox();
  const all = await req(db.transaction(SYNCED, "readonly").objectStore(SYNCED).index("syncedAt").getAll());
  return all.reverse();
}

export async function discardPending(clientEntryId) {
  await withLock(async () => {
    const db = await openOutbox();
    const tx = db.transaction(PENDING, "readwrite");
    tx.objectStore(PENDING).delete(clientEntryId);
    await done(tx);
  });
  announce();
}

export async function clearSynced() {
  const db = await openOutbox();
  const tx = db.transaction(SYNCED, "readwrite");
  tx.objectStore(SYNCED).clear();
  await done(tx);
  announce();
}

/**
 * Send intact pending flights (in batches) and reconcile the answers. Safe to call repeatedly or from two tabs: the server is
 * idempotent per clientEntryId, so a retry after a lost response comes back "duplicate" and is cleared like an accept.
 */
export async function syncPending({ fetchImpl = fetch, now = () => new Date() } = {}) {
  return withLock(async () => {
    const pending = await listPending();
    const sendable = pending.filter((r) => r.integrity === "ok");
    const summary = { sent: sendable.length, accepted: 0, duplicate: 0, kept: pending.length - sendable.length, error: null };
    if (!sendable.length) return summary;
    for (let i = 0; i < sendable.length; i += BATCH) {
      const chunk = sendable.slice(i, i + BATCH);
      let body;
      try {
        const res = await fetchImpl(SYNC_URL, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries: chunk.map(({ clientEntryId, format, sha256, capturedAt, flight }) => ({ clientEntryId, format, sha256, capturedAt, flight })) }) });
        if (!res.ok) throw new Error(res.status === 401 ? "Sign in to sync" : `Server said ${res.status}`);
        body = await res.json();
      } catch (err) { summary.error = err.message || "Network unavailable"; summary.kept = pending.length - summary.accepted - summary.duplicate; break; }
      const db = await openOutbox();
      const tx = db.transaction([PENDING, SYNCED], "readwrite");
      const pend = tx.objectStore(PENDING);
      const synced = tx.objectStore(SYNCED);
      for (const r of body.results ?? []) {
        const rec = chunk.find((c) => c.clientEntryId === r.clientEntryId);
        if (!rec) continue;
        const { integrity, ...clean } = rec;
        if (r.status === "accepted" || r.status === "duplicate") {
          pend.delete(r.clientEntryId);
          synced.put({ ...clean, lastError: null, syncedAt: now().toISOString(), result: r.status });
          summary[r.status] += 1;
        } else {
          pend.put({ ...clean, lastError: `${r.status}: ${r.reason || ""}`.trim() });
          summary.kept += 1;
        }
      }
      await done(tx);
    }
    // keep only the newest SYNCED_KEEP in the read-only history
    const db = await openOutbox();
    const all = await req(db.transaction(SYNCED, "readonly").objectStore(SYNCED).index("syncedAt").getAllKeys());
    if (all.length > SYNCED_KEEP) {
      const tx = db.transaction(SYNCED, "readwrite");
      for (const k of all.slice(0, all.length - SYNCED_KEEP)) tx.objectStore(SYNCED).delete(k);
      await done(tx);
    }
    announce();
    return summary;
  });
}
