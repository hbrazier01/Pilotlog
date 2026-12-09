// Scholarship award terms (prototype). Pure ES module shared by the server (validation, installment math, state)
// and the browser (live preview on the "new award" form). Money is integer cents only; percentages are basis points.
// "Payable" is a recorded state. Nothing here moves money.

export const MAX_AMOUNT_CENTS = 100000000; // $1,000,000.00 sanity cap for the sample flow
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const ENTRY_ID_RE = /^[0-9a-f]{16}$/;

/** The one milestone rule in this example. Kept separate from Mission Map on purpose (see docs/scholarship-first-solo.md). */
export const MILESTONES = Object.freeze({
  first_solo: Object.freeze({
    key: 'first_solo',
    label: 'Completed first solo',
    evidence: 'One logbook entry with solo time above 0, dated inside the award period, confirmed by the assigned CFI.',
  }),
});

/** "5000", "5,000", "$5,000.00", "7250.5" -> integer cents. Parsed as text, never through a float. */
export function parseDollarsToCents(input) {
  const s = String(input ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error('amount must be dollars, e.g. 5000 or 5000.00');
  const cents = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) throw new Error('amount must be between $0.01 and $1,000,000.00');
  return cents;
}

/** "20", "12.5", "12.25" -> basis points (2000, 1250, 1225). 0 < percent <= 100. */
export function parsePercentToBp(input) {
  const s = String(input ?? '').trim().replace(/%$/, '');
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error('percent must be a number like 20 or 12.5');
  const bp = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
  if (bp <= 0 || bp > 10000) throw new Error('percent must be above 0 and at most 100');
  return bp;
}

/** Installment = amount x percent, in integer cents, rounded half up to the cent. Inputs must be integers. */
export function installmentCents(amountCents, percentBp) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error('amountCents must be a positive integer');
  if (!Number.isSafeInteger(percentBp) || percentBp <= 0 || percentBp > 10000) throw new Error('percentBp must be 1..10000');
  return Math.floor((amountCents * percentBp + 5000) / 10000);
}

export function formatCents(cents) {
  const n = Number(cents);
  if (!Number.isSafeInteger(n)) return '';
  const neg = n < 0, a = Math.abs(n);
  const whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + '$' + whole + '.' + String(a % 100).padStart(2, '0');
}

export function formatBp(bp) {
  const n = Number(bp);
  return (n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2).replace(/0$/, '')) + '%';
}

export function isIsoDate(d) {
  if (!ISO_DATE_RE.test(String(d || ''))) return false;
  const t = new Date(d + 'T00:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

/** Solo hours on an entry, in whole tenths (entries keep one decimal). */
export function soloTenths(entry) {
  const v = Number(entry && entry.solo);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 10) : 0;
}

/**
 * Does this logbook entry qualify for the first-solo rule of this award? Pure; used by the server for the
 * authoritative check and by the pages for display. award: { startsOn, endsOn } as YYYY-MM-DD.
 * Returns { ok, reason }.
 */
export function entryQualifies(entry, award) {
  if (!entry || typeof entry !== 'object') return { ok: false, reason: 'no such entry' };
  if (!ENTRY_ID_RE.test(String(entry.id || ''))) return { ok: false, reason: 'entry has no valid id' };
  if (soloTenths(entry) <= 0) return { ok: false, reason: 'entry has no solo time' };
  const d = String(entry.date || '');
  if (!isIsoDate(d)) return { ok: false, reason: 'entry has no valid date' };
  if (d < award.startsOn) return { ok: false, reason: 'entry is dated before the award period' };
  if (d > award.endsOn) return { ok: false, reason: 'entry is dated after the award period' };
  return { ok: true, reason: '' };
}

export function qualifyingEntries(entries, award) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => entryQualifies(e, award).ok)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * Installment state, derived. Only "payable" is stored (one row per rule, enforced by a UNIQUE constraint).
 *   payable           a confirmation row exists
 *   awaiting_cfi      no confirmation yet, and the recipient's logbook has at least one qualifying entry
 *   pending           no confirmation and no qualifying entry
 */
export function installmentState({ confirmation = null, entries = [], award }) {
  if (confirmation) return 'payable';
  return qualifyingEntries(entries, award).length ? 'awaiting_cfi' : 'pending';
}

export const STATE_LABELS = Object.freeze({
  pending: 'Pending: no qualifying solo flight yet',
  awaiting_cfi: 'Awaiting CFI confirmation',
  payable: 'Payable',
});
