/**
 * canonical.mjs — Ramp Mode (offline flight capture) shared canonical form.
 * Isomorphic: imported by the server (Node) and served to the browser at /ramp/js/canonical.js.
 * No Node or DOM APIs here. The SHA-256 digest is computed by the caller (WebCrypto in both).
 */
export const RAMP_FORMAT = 1;
export const RAMP_FIELDS = Object.freeze(["date", "aircraftIdent", "aircraftType", "from", "to", "total", "dual", "pic", "xc", "night", "dayLandings", "nightLandings", "remarks"]);
const NUM = new Set(["total", "dual", "pic", "xc", "night"]);
const INT = new Set(["dayLandings", "nightLandings"]);
const UPPER = new Set(["aircraftIdent", "aircraftType", "from", "to"]);

/** Normalize user input into the canonical flight fields (sorted keys, fixed 1-decimal hours). */
export function normalizeRampFlight(raw = {}) {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const k of [...RAMP_FIELDS].sort()) {
    const v = input[k];
    if (NUM.has(k)) out[k] = Math.round(Number(v || 0) * 10) / 10;
    else if (INT.has(k)) out[k] = Math.trunc(Number(v || 0));
    else if (UPPER.has(k)) out[k] = String(v ?? "").trim().toUpperCase();
    else out[k] = String(v ?? "").trim();
  }
  return out;
}

/** Exact bytes that get hashed: format, client entry id and the normalized flight, keys sorted. */
export function canonicalRampString(clientEntryId, flight) {
  const f = normalizeRampFlight(flight);
  const body = { clientEntryId: String(clientEntryId), flight: f, format: RAMP_FORMAT };
  return JSON.stringify(body, (key, value) => (value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, value[k]])) : value));
}

/** Returns a list of {field, message}. Empty list = valid. Mirrors on client and server. */
export function validateRampFlight(input, { today = new Date() } = {}) {
  const f = normalizeRampFlight(input);
  const issues = [];
  const bad = (field, message) => issues.push({ field, message });
  for (const k of [...NUM, ...INT]) if (!Number.isFinite(f[k])) bad(k, "Must be a number");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || Number.isNaN(Date.parse(`${f.date}T00:00:00Z`))) bad("date", "Date must be YYYY-MM-DD");
  else {
    const t = new Date(today); t.setUTCDate(t.getUTCDate() + 1);
    if (Date.parse(`${f.date}T00:00:00Z`) > t.getTime()) bad("date", "Date is in the future");
  }
  if (!/^N?[0-9A-Z]{1,6}$/.test(f.aircraftIdent)) bad("aircraftIdent", "Tail number looks wrong");
  for (const k of ["from", "to"]) if (!/^[0-9A-Z]{3,4}$/.test(f[k])) bad(k, "Use a 3–4 character airport ID");
  if (Number.isFinite(f.total) && !(f.total > 0 && f.total <= 24)) bad("total", "Total must be between 0.1 and 24.0");
  for (const k of ["dual", "pic", "xc", "night"]) {
    if (!Number.isFinite(f[k]) || !Number.isFinite(f.total)) continue;
    if (f[k] < 0) bad(k, "Cannot be negative");
    else if (f[k] > f.total) bad(k, "Cannot exceed total time");
  }
  for (const k of ["dayLandings", "nightLandings"]) if (Number.isFinite(f[k]) && (f[k] < 0 || f[k] > 99)) bad(k, "Landings must be 0–99");
  if (f.aircraftType.length > 10) bad("aircraftType", "Aircraft type is limited to 10 characters");
  if (f.remarks.length > 500) bad("remarks", "Remarks are limited to 500 characters");
  return issues;
}

export function hexOf(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** SHA-256 hex of the canonical string via WebCrypto (globalThis.crypto in Node 20+ and browsers). */
export async function rampDigest(clientEntryId, flight, subtle = globalThis.crypto.subtle) {
  const bytes = new TextEncoder().encode(canonicalRampString(clientEntryId, flight));
  return hexOf(await subtle.digest("SHA-256", bytes));
}
