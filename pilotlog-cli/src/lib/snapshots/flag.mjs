/**
 * Feature flags for the tamper-evident logbook backup (snapshots) and its Midnight anchoring. Both default OFF.
 *
 *   PILOTLOG_ENABLE_SNAPSHOT_BACKUP   snapshots + the Backups page. Also needs accounts v2 + Postgres. Off: nothing is
 *                                     migrated or mounted, every /backups and /api/v2/backups path 404s, imports behave
 *                                     exactly as before.
 *   PILOTLOG_ENABLE_MIDNIGHT_ANCHOR   queue each snapshot's fingerprint for anchoring on a Midnight TEST network. Only
 *                                     read when the snapshot flag is also on. Off: no anchor rows, no adapter calls.
 *
 * On only for exactly "true" or "1" (same rule as the other PilotLog flags).
 */
const on = (v) => { const s = String(v ?? "").trim().toLowerCase(); return s === "true" || s === "1"; };

export function snapshotBackupEnabled(env = process.env) { return on(env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP); }

/** Anchoring is only meaningful with snapshots on, so it requires both. */
export function midnightAnchorEnabled(env = process.env) { return snapshotBackupEnabled(env) && on(env.PILOTLOG_ENABLE_MIDNIGHT_ANCHOR); }
