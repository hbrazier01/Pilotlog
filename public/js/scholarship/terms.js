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
    label: 'First-solo milestone',
    evidence: 'One logbook entry with solo time above 0, dated inside the award period, confirmed by the assigned CFI. Which solo counts depends on the rule the sponsor chose.',
  }),
});

/**
 * How the first-solo milestone is judged. The sponsor picks one when the award is issued.
 *   first_ever_solo  (default) the flight must be the student's first-ever solo: no solo on record before it, AND the
 *                    assigned CFI gives a separate, explicit first-ever attestation.
 *   any_solo         any solo flight inside the award period, confirmed by the assigned CFI (no first-ever attestation).
 */
export const SOLO_RULES = Object.freeze({
  first_ever_solo: Object.freeze({
    key: 'first_ever_solo',
    label: 'First-ever solo during the award period',
    evidence: 'The student’s first-ever solo (no earlier solo on record), dated inside the award period, with an explicit first-ever attestation from the assigned CFI.',
  }),
  any_solo: Object.freeze({
    key: 'any_solo',
    label: 'A solo flight during the award period',
    evidence: 'Any logbook entry with solo time above 0 dated inside the award period, confirmed by the assigned CFI.',
  }),
});
export const DEFAULT_SOLO_RULE = 'first_ever_solo';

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

/**
 * Money for display. Whole dollars drop the cents ($1,000.00 -> $1,000); any other amount keeps them ($906.31 stays
 * $906.31). Used for every displayed dollar figure in the scholarship pages, so the two cases stay consistent.
 * formatCents() (always two decimals) is unchanged.
 */
export function formatMoney(cents) {
  return formatCents(cents).replace(/\.00$/, '');
}

/**
 * The award's rule as one sentence, matching the option the sponsor picked and using the configured percentage
 * (never a hardcoded 20): "The student's first-ever solo during the award period earns 20%." / "A solo flight during
 * the award period earns 12.5%." Pure; shared by the server pages and the new-award form preview.
 */
export function ruleSentence(soloRule, percentBp) {
  const subject = soloRule === 'any_solo' ? 'A solo flight during the award period' : "The student's first-ever solo during the award period";
  return subject + ' earns ' + formatBp(percentBp) + '.';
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

/**
 * Is there a solo entry (other than 'entry') that is dated before 'entry'? Used by the first-ever rule.
 * A solo entry with no valid date is NOT treated as earlier: it is "pending clarification" instead (see undatedSoloEntries),
 * and the student is asked to add the date.
 */
export function hasEarlierSolo(entries, entry) {
  const d = String(entry && entry.date || '');
  return (Array.isArray(entries) ? entries : []).some((e) => {
    if (!e || e === entry || (entry && e.id === entry.id)) return false;
    if (soloTenths(e) <= 0) return false;
    const ed = String(e.date || '');
    return isIsoDate(ed) && ed < d;
  });
}

/** Is any solo flight on record that is dated before the award starts? (undated solos are not counted; see undatedSoloEntries) */
export function hasSoloBeforePeriod(entries, award) {
  return (Array.isArray(entries) ? entries : []).some((e) => {
    if (!e || soloTenths(e) <= 0) return false;
    const ed = String(e.date || '');
    return isIsoDate(ed) && ed < award.startsOn;
  });
}

/**
 * The solo entries that make the first-ever rule impossible to meet: solo flights dated before the award starts. Empty under
 * any_solo. A confirmed conflict only: an entry with no usable date is not here (see undatedSoloEntries). Pure.
 */
export function conflictEntries(entries, award, soloRule = DEFAULT_SOLO_RULE) {
  if (soloRule !== 'first_ever_solo') return [];
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && soloTenths(e) > 0 && isIsoDate(String(e.date || '')) && String(e.date) < award.startsOn)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.id).localeCompare(String(b.id)));
}

/**
 * Solo entries with no usable date. Under the first-ever rule they can't be placed before or after the award start, so
 * eligibility is pending clarification until the student adds the date. Empty under any_solo (a dated flight is all it needs). Pure.
 */
export function undatedSoloEntries(entries, soloRule = DEFAULT_SOLO_RULE) {
  if (soloRule !== 'first_ever_solo') return [];
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && soloTenths(e) > 0 && !isIsoDate(String(e.date || '')))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/** Does this entry satisfy the chosen rule's flight test? (the CFI attestation is checked separately, on the server) */
export function entryQualifiesForRule(entry, entries, award, soloRule = DEFAULT_SOLO_RULE) {
  const q = entryQualifies(entry, award);
  if (!q.ok) return { ...q, code: 'not_qualifying' };
  if (soloRule === 'first_ever_solo' && hasEarlierSolo(entries, entry)) {
    return { ok: false, code: 'prior_solo_on_record', reason: 'an earlier solo flight is already on record, so this cannot be the first-ever solo' };
  }
  if (soloRule === 'first_ever_solo' && undatedSoloEntries(entries, soloRule).length) {
    return { ok: false, code: 'solo_date_missing', reason: 'a solo entry in the logbook has no date, so eligibility is pending clarification until the student adds it' };
  }
  return { ok: true, code: '', reason: '' };
}

export function qualifyingEntriesForRule(entries, award, soloRule = DEFAULT_SOLO_RULE) {
  return qualifyingEntries(entries, award).filter((e) => entryQualifiesForRule(e, entries, award, soloRule).ok);
}

export function qualifyingEntries(entries, award) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => entryQualifies(e, award).ok)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * Progress state, derived on every read (never stored, so it can't go stale when a logbook entry is corrected).
 * Only the "payable" installment row is stored (one row per rule, enforced by a UNIQUE constraint).
 *   replaced          the award was replaced by another one; it can never become payable
 *   payable           a confirmation row exists
 *   conflict          first-ever rule, no confirmation yet, and the logbook shows a dated solo before the award starts (confirmed)
 *   clarify           first-ever rule, no confirmed conflict, but a solo entry has no date: pending clarification, confirmation paused
 *   awaiting_cfi      no confirmation yet, and the recipient's logbook has a flight that satisfies the chosen rule
 *   pending           none of the above (the label is "Awaiting solo flight")
 */
export function installmentState({ confirmation = null, entries = [], award, soloRule = DEFAULT_SOLO_RULE, replaced = false }) {
  if (confirmation) return 'payable';
  if (replaced) return 'replaced';
  if (conflictEntries(entries, award, soloRule).length) return 'conflict';
  if (undatedSoloEntries(entries, soloRule).length) return 'clarify';
  return qualifyingEntriesForRule(entries, award, soloRule).length ? 'awaiting_cfi' : 'pending';
}

export const STATE_LABELS = Object.freeze({
  pending: 'Awaiting solo flight',
  awaiting_cfi: 'Flight logged, awaiting CFI confirmation',
  payable: 'Payable',
  conflict: "Doesn't meet this award's rule",
  clarify: 'Eligibility pending clarification',
  replaced: "Replaced: can't become payable",
});
