/**
 * anchorQueue.mjs — asynchronous anchoring. Import inserts a 'pending' row; this worker later hands the fingerprint
 * (and only the fingerprint) to the adapter and records anchored / failed. Failures back off and retry up to
 * MAX_ANCHOR_ATTEMPTS. Nothing here is on the import's request path: an adapter error can never fail an import.
 */
export async function processAnchorQueue({ pool, store, adapter, limit = 5, now = () => new Date(), log = () => {} }) {
  if (!adapter) return { processed: 0, anchored: 0, failed: 0 };
  const out = { processed: 0, anchored: 0, failed: 0 };
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const due = await store.claimDue(c, { limit, now: now() });
    await c.query("COMMIT");
    // Rows are re-locked one at a time while the adapter runs, so a slow network call never holds a long transaction
    // over the whole batch; SKIP LOCKED keeps two workers from anchoring the same row.
    for (const row of due) {
      await c.query("BEGIN");
      const lock = await c.query(
        "SELECT attempts, status FROM logbook_snapshot_anchors WHERE snapshot_id = $1 AND status IN ('pending','failed') FOR UPDATE SKIP LOCKED", [row.snapshot_id]);
      if (!lock.rows[0]) { await c.query("ROLLBACK"); continue; }
      out.processed += 1;
      try {
        const receipt = await adapter.anchor(row.fingerprint_sha256);
        await store.markAnchored(c, row.snapshot_id, adapter.name, receipt);
        out.anchored += 1;
        log("anchored " + row.snapshot_id);
      } catch (err) {
        await store.markFailed(c, row.snapshot_id, adapter.name, Number(lock.rows[0].attempts), err?.message, now());
        out.failed += 1;
        log("anchor failed " + row.snapshot_id + ": " + (err?.message || err));
        await c.query("COMMIT");
        // The network is probably down: leave the rest of this batch for the next run instead of waiting on each row.
        break;
      }
      await c.query("COMMIT");
    }
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally { c.release(); }
  return out;
}

/** In-process worker: runs on an interval (unref'd) and when kicked after a snapshot. One run at a time. */
export function startAnchorWorker({ pool, store, adapter, intervalMs = 30_000, log = (m) => console.log("[snapshot-anchor] " + m) }) {
  let running = null;
  let stopped = false;
  const run = () => {
    if (stopped || running) return running;
    running = processAnchorQueue({ pool, store, adapter, log }).catch((err) => log("worker error: " + err.message)).finally(() => { running = null; });
    return running;
  };
  const t = setInterval(run, intervalMs);
  t.unref?.();
  return { kick: () => { setImmediate(run); }, run, stop: async () => { stopped = true; clearInterval(t); await running; await adapter?.close?.(); } };
}
