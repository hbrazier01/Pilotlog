import { isWindowKey } from './match.js';
// "Share my record" (preview): selective disclosure over the student's own record summary. Pure ES module shared by the
// server page, the browser and the tests. Only fields the student ticks are copied into a share card; nothing else of the
// summary is carried along. The "proof" is a PROTOTYPE stub: a SHA-256 commitment over the shared fields, not a Midnight
// zero-knowledge proof, not on any chain, and not verified by anyone.

export const SHARE_FIELDS = Object.freeze([
  { id: 'total', label: 'Total time', def: true },
  { id: 'dual', label: 'Dual received', def: true },
  { id: 'solo', label: 'Solo', def: true },
  { id: 'xc', label: 'Cross-country', def: true },
  { id: 'night', label: 'Night', def: true },
  { id: 'currency90', label: 'Takeoffs & landings, last 90 days', def: true },
  { id: 'milestones', label: 'Next milestones', def: true },
  { id: 'acs', label: 'ACS progress (counts and per-area totals only)', def: false },
  { id: 'lastFlight', label: 'Last flight date', def: false },
  { id: 'provenance', label: 'How entries were recorded', def: false },
]);
const FIELD_IDS = new Set(SHARE_FIELDS.map((f) => f.id));
export const DEFAULT_SHARE = Object.freeze(SHARE_FIELDS.filter((f) => f.def).map((f) => f.id));
export const PROOF_STUB_LABEL = 'PROTOTYPE · Midnight proof not generated (stub)';

/** Valid, de-duplicated field ids in canonical order. */
export function normalizeSelection(sel) {
  const want = new Set((Array.isArray(sel) ? sel : []).map(String));
  return SHARE_FIELDS.map((f) => f.id).filter((id) => want.has(id) && FIELD_IDS.has(id));
}

const clone = (v) => JSON.parse(JSON.stringify(v));

/**
 * Build the share card body from a full record summary and the student's selection. Only selected fields are deep-copied;
 * the summary's other fields are never referenced by the result.
 */
export function pickShared(summary, selection) {
  const ids = normalizeSelection(selection);
  const fields = {};
  for (const id of ids) if (summary && summary.fields && summary.fields[id] !== undefined) fields[id] = clone(summary.fields[id]);
  return { sample: !!(summary && summary.sample), asOf: String((summary && summary.asOf) || ''), shared: Object.keys(fields), fields };
}

/** Text a card shows for one field. */
export function fieldText(f) {
  if (!f || typeof f !== 'object') return '';
  if (Array.isArray(f.items)) return f.items.length ? f.items.map((i) => i.text).join(' · ') : (f.none || '—');
  if (f.text) return String(f.text);
  if (typeof f.value === 'number') return f.value.toFixed(1) + (f.unit ? ' ' + f.unit : '');
  return String(f.value ?? '—');
}

/** Stable JSON (sorted keys) so the same shared fields always give the same commitment. */
export function canonicalJson(v) {
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}

/** Request card the instructor side sees. Built in the browser and kept in this tab's sessionStorage only. */
const goalIdOf = (v) => (/^[a-z-]{1,20}$/.test(String(v || '')) ? String(v) : '');

export function buildRequestCard({ cfi, card, query = {}, overlap = [], goalText = '', note = '', commitment = '', now = new Date() } = {}) {
  return {
    id: 'req-' + now.getTime().toString(36),
    cfiId: String((cfi && cfi.id) || ''),
    cfiName: String((cfi && cfi.name) || ''),
    createdAt: now.toISOString(),
    from: card && card.sample ? 'Sample student (SAMPLE data)' : 'PilotLog student (name not shared)',
    goal: goalText,
    airport: String(query.airport || ''),
    aircraft: String(query.aircraft || ''),
    windows: overlap.slice(0, 21),
    query: { goal: goalIdOf(query.goal), airport: String(query.airport || ''), aircraft: String(query.aircraft || ''),
      windows: (Array.isArray(query.windows) ? query.windows : []).filter(isWindowKey).slice(0, 21) },
    note: String(note || '').slice(0, 280),
    record: card,
    proof: { status: 'prototype-stub', label: PROOF_STUB_LABEL, commitment: String(commitment || '') },
    delivery: 'Preview only: kept in this browser tab. Nothing was sent to the instructor or any server.',
  };
}
