/**
 * service.mjs — glue between the import / undo routes and the snapshot store + anchor worker.
 *
 * afterImport / afterUndo are called by studentRoutes AFTER the logbook has been saved. They never throw: a snapshot
 * problem is logged and reported as { snapshot: null, warning }, and the import response is still the 201 it was.
 * Anchoring is never awaited here; the worker is only kicked.
 */
import { createSnapshotStore } from "./store.mjs";
import { snapshotBackupEnabled, midnightAnchorEnabled } from "./flag.mjs";
import { adapterFromEnv } from "./anchor/adapter.mjs";
import { startAnchorWorker } from "./anchorQueue.mjs";

export const BACKUPS_PATH = "/backups";
export const snapshotHref = (id) => BACKUPS_PATH + "/" + id;

export function createSnapshotService({ pool, env = process.env, adapter: injectedAdapter, startWorker = true, log = (m) => console.log("[snapshots] " + m) }) {
  if (!snapshotBackupEnabled(env)) return null;
  const store = createSnapshotStore({ pool });
  const anchoring = midnightAnchorEnabled(env);
  let worker = null;
  let adapter = injectedAdapter ?? null;
  async function ensureWorker() {
    if (!anchoring || worker || !startWorker) return worker;
    if (!adapter) {
      try { adapter = await adapterFromEnv(env); } catch (err) { log("anchor adapter unavailable: " + err.message); return null; }
    }
    if (adapter) worker = startAnchorWorker({ pool, store, adapter });
    return worker;
  }
  async function snap(studentId, reason, batchId) {
    try {
      const s = await store.createSnapshot(studentId, { reason, batchId, queueAnchor: anchoring });
      if (anchoring) (await ensureWorker())?.kick();
      return { id: s.id, href: snapshotHref(s.id), fingerprint: s.fingerprint, entryCount: s.entryCount, anchor: anchoring ? "pending" : "off" };
    } catch (err) {
      log(reason + " snapshot failed for an account: " + err.message);
      return null;
    }
  }
  return {
    store, anchoring,
    get adapter() { return adapter; },
    ensureWorker,
    afterImport: (studentId, batchId) => snap(studentId, "import", batchId),
    afterUndo: (studentId, batchId) => snap(studentId, "undo", batchId),
    async stop() { await worker?.stop(); worker = null; },
  };
}
