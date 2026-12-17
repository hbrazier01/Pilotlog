/**
 * canonical.mjs — canonical, deterministic serialization of a pilot's whole logbook for the tamper-evident backup.
 *
 * Format "pilotlog.logbook-snapshot/v1". The fingerprint is SHA-256 over the UTF-8 bytes of the canonical JSON text,
 * written as 64 lowercase hex characters. Anyone can recompute it from the downloaded canonical file with
 * `sha256sum` (see docs/snapshot-backup.md).
 *
 * Rules (v1):
 *   1. Document: {"entries":[...],"format":"pilotlog.logbook-snapshot/v1"}. Only logbook content is hashed; the owner,
 *      the snapshot date and the anchor are metadata next to it, so the same logbook always gives the same hash.
 *   2. Object keys are sorted by Unicode code point (plain `<` comparison of the key strings), at every depth.
 *      Keys whose value is undefined, a function or a symbol are dropped (as JSON does). null is kept.
 *   3. Numbers must be finite. They are rounded to at most 6 decimal places, -0 becomes 0, and they are written in
 *      JavaScript's shortest round-trip form (1.50 -> 1.5, 2.0 -> 2). NaN / Infinity are refused.
 *   4. Strings are Unicode NFC normalized. A string that is a full ISO-8601 date-time with a zone
 *      (e.g. 2026-05-01T09:30:00-06:00) is rewritten to UTC with milliseconds: 2026-05-01T15:30:00.000Z.
 *      Date-only strings (YYYY-MM-DD) and all other strings are kept as they are.
 *   5. Entries are ordered by (date, id, canonical text of the entry), so storage order never changes the hash.
 *   6. No whitespace, no trailing newline. String escaping is JSON.stringify's (well-formed, ES2019).
 */
import { createHash } from "node:crypto";

export const CANONICAL_FORMAT = "pilotlog.logbook-snapshot/v1";
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeNumber(n) {
  if (!Number.isFinite(n)) throw new TypeError("canonical: numbers must be finite");
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

export function normalizeString(s) {
  const t = s.normalize("NFC");
  if (ISO_DATETIME.test(t)) {
    const d = new Date(t);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return t;
}

/** Canonical JSON text of any JSON-like value (rules 2-4, 6). */
export function canonicalJson(value) {
  if (value === null) return "null";
  switch (typeof value) {
    case "number": return JSON.stringify(normalizeNumber(value));
    case "string": return JSON.stringify(normalizeString(value));
    case "boolean": return value ? "true" : "false";
    case "bigint": throw new TypeError("canonical: bigint is not allowed");
    case "object": {
      if (Array.isArray(value)) return "[" + value.map((v) => (v === undefined || typeof v === "function" || typeof v === "symbol" ? "null" : canonicalJson(v))).join(",") + "]";
      if (value instanceof Date) return JSON.stringify(value.toISOString());
      const keys = Object.keys(value).filter((k) => { const v = value[k]; return v !== undefined && typeof v !== "function" && typeof v !== "symbol"; }).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      return "{" + keys.map((k) => JSON.stringify(k.normalize("NFC")) + ":" + canonicalJson(value[k])).join(",") + "}";
    }
    default: throw new TypeError("canonical: unsupported type " + typeof value);
  }
}

const str = (v) => (typeof v === "string" ? v : "");

/** Rule 5: stable entry order. */
export function orderEntries(entries) {
  return entries
    .map((e) => ({ e, c: canonicalJson(e) }))
    .sort((x, y) => {
      const a = [str(x.e?.date), str(x.e?.id), x.c], b = [str(y.e?.date), str(y.e?.id), y.c];
      for (let i = 0; i < 3; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; }
      return 0;
    });
}

export function sha256Hex(text) { return createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"); }

/**
 * The whole snapshot: canonical text, fingerprint and the facts a milestone check needs (count and date range of the
 * entries covered). `entries` is the pilot's stored logbook array exactly as saved.
 */
export function canonicalizeLogbook(entries) {
  const list = Array.isArray(entries) ? entries.filter((e) => e && typeof e === "object" && !Array.isArray(e)) : [];
  const ordered = orderEntries(list);
  const text = '{"entries":[' + ordered.map((x) => x.c).join(",") + '],"format":' + JSON.stringify(CANONICAL_FORMAT) + "}";
  const dates = list.map((e) => str(e.date).slice(0, 10)).filter((d) => ISO_DATE.test(d)).sort();
  return {
    format: CANONICAL_FORMAT, canonicalJson: text, fingerprint: sha256Hex(text), entryCount: list.length,
    entriesFrom: dates[0] || null, entriesTo: dates[dates.length - 1] || null,
  };
}

/** Is `text` already in canonical form? (re-parsing and re-canonicalizing gives the same bytes) */
export function isCanonicalText(text) {
  try {
    const doc = JSON.parse(text);
    if (!doc || doc.format !== CANONICAL_FORMAT || !Array.isArray(doc.entries)) return false;
    return canonicalizeLogbook(doc.entries).canonicalJson === text;
  } catch { return false; }
}
