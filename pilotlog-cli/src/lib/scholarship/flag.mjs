/** PILOTLOG_ENABLE_SCHOLARSHIP: on only for exactly "true" or "1". Default off; the routes and the migration also need accounts v2 + Postgres. */
export function scholarshipEnabled(env = process.env) {
  const v = String(env.PILOTLOG_ENABLE_SCHOLARSHIP ?? "").trim().toLowerCase();
  return v === "true" || v === "1";
}
