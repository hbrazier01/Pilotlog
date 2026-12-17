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
  needs_recheck: 'Needs CFI re-check',
  paid: 'Paid',
  conflict: "Doesn't meet this award's rule",
  clarify: 'Eligibility pending clarification',
  replaced: "Replaced: can't become payable",
});

// ───────────────────────── Phase 1: multi-milestone schedules (all amounts integer cents) ─────────────────────────

/**
 * Milestone kinds a sponsor can put in an award's schedule. The schedule is ordered (position 1..n) and confirmed in
 * order: a milestone becomes "Ready for CFI confirmation" only when its own condition is met AND every earlier milestone
 * is already verified.
 *   onboarding          the student has redeemed the invite code; the assigned CFI confirms onboarding.
 *   cumulative_lessons  at least targetCount qualifying dual-instruction flights (dual > 0, dated inside the award period)
 *                       on the recipient's logbook; the CFI confirms once at the threshold, naming the entries.
 *   progress_review     the assigned CFI submits a progress review with written feedback (required).
 *   first_solo          the PR #59 solo milestone (soloRule first_ever_solo | any_solo), inside a schedule.
 */
export const MILESTONE_KINDS = Object.freeze({
  onboarding: Object.freeze({ key: 'onboarding', label: 'Onboarding', evidence: 'The student redeems the invite code and the assigned CFI confirms onboarding.' }),
  cumulative_lessons: Object.freeze({ key: 'cumulative_lessons', label: 'Dual lessons', evidence: 'Qualifying dual-instruction flights (dual time above 0, dated inside the award period), named by the assigned CFI at the threshold.' }),
  progress_review: Object.freeze({ key: 'progress_review', label: 'CFI progress review + feedback', evidence: 'The assigned CFI submits a progress review with written feedback for the student.' }),
  first_solo: Object.freeze({ key: 'first_solo', label: 'First solo', evidence: 'One solo flight inside the award period, confirmed by the assigned CFI under the rule the sponsor chose.' }),
});
export const MAX_SCHEDULE_MILESTONES = 12;
export const MAX_LESSON_TARGET = 200;

/** The fictional $1,000 five-milestone sample (Holland's Phase 1 walkthrough). */
export const SAMPLE_FIVE_MILESTONE_SCHEDULE = Object.freeze([
  Object.freeze({ kind: 'onboarding', amountCents: 10000 }),
  Object.freeze({ kind: 'cumulative_lessons', targetCount: 2, amountCents: 20000 }),
  Object.freeze({ kind: 'cumulative_lessons', targetCount: 5, amountCents: 25000 }),
  Object.freeze({ kind: 'cumulative_lessons', targetCount: 8, amountCents: 25000 }),
  Object.freeze({ kind: 'progress_review', amountCents: 20000 }),
]);
export const SAMPLE_FIVE_MILESTONE_TOTAL_CENTS = 100000;

export function milestoneLabel(m) {
  if (!m) return '';
  if (m.kind === 'cumulative_lessons') return m.targetCount + ' dual lesson' + (m.targetCount === 1 ? '' : 's');
  if (m.kind === 'first_solo') return m.soloRule === 'any_solo' ? 'A solo flight' : 'First-ever solo';
  return (MILESTONE_KINDS[m.kind] || { label: m.kind }).label;
}

/**
 * Validate and normalise a schedule against the award total. Each item: { kind, amountCents (integer) | amount
 * (dollars text), targetCount? (cumulative_lessons), soloRule? (first_solo) }. Returns
 * [{ position, kind, amountCents, targetCount, soloRule }]. Throws Error with a readable message (and .code).
 * Rules: 1..12 milestones; amounts are positive integer cents; they sum EXACTLY to the award total; at most one
 * onboarding, one progress_review and one first_solo; cumulative targets are whole numbers 1..200, strictly increasing
 * in schedule order.
 */
export function parseSchedule(input, awardAmountCents) {
  const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
  if (!Array.isArray(input) || input.length < 1) fail('bad_schedule', 'the schedule needs at least one milestone');
  if (input.length > MAX_SCHEDULE_MILESTONES) fail('bad_schedule', 'a schedule has at most ' + MAX_SCHEDULE_MILESTONES + ' milestones');
  if (!Number.isSafeInteger(awardAmountCents) || awardAmountCents <= 0) fail('bad_terms', 'award amount must be positive integer cents');
  const seen = { onboarding: 0, progress_review: 0, first_solo: 0 };
  let lastTarget = 0, total = 0;
  const out = input.map((raw, i) => {
    const n = i + 1;
    const m = raw && typeof raw === 'object' ? raw : {};
    const kind = String(m.kind ?? '');
    if (!Object.hasOwn(MILESTONE_KINDS, kind)) fail('bad_milestone', 'milestone ' + n + ': unknown kind');
    let amountCents;
    if (m.amountCents !== undefined && m.amountCents !== null && m.amountCents !== '') {
      if (typeof m.amountCents !== 'number' || !Number.isSafeInteger(m.amountCents)) fail('bad_amount', 'milestone ' + n + ': amountCents must be an integer number of cents');
      amountCents = m.amountCents;
    } else {
      try { amountCents = parseDollarsToCents(m.amount); } catch (err) { fail('bad_amount', 'milestone ' + n + ': ' + err.message); }
    }
    if (amountCents <= 0 || amountCents > MAX_AMOUNT_CENTS) fail('bad_amount', 'milestone ' + n + ': amount must be above $0');
    total += amountCents;
    let targetCount = null, soloRule = null;
    if (kind === 'cumulative_lessons') {
      const t = typeof m.targetCount === 'string' && /^\d{1,3}$/.test(m.targetCount.trim()) ? Number(m.targetCount.trim()) : m.targetCount;
      if (!Number.isSafeInteger(t) || t < 1 || t > MAX_LESSON_TARGET) fail('bad_target', 'milestone ' + n + ': lesson target must be a whole number from 1 to ' + MAX_LESSON_TARGET);
      if (t <= lastTarget) fail('bad_target', 'milestone ' + n + ': lesson targets must increase through the schedule');
      lastTarget = t; targetCount = t;
    } else {
      seen[kind] += 1;
      if (seen[kind] > 1) fail('bad_schedule', 'a schedule can have only one ' + MILESTONE_KINDS[kind].label.toLowerCase() + ' milestone');
      if (kind === 'first_solo') {
        const r = m.soloRule === undefined || m.soloRule === null || m.soloRule === '' ? DEFAULT_SOLO_RULE : m.soloRule;
        if (typeof r !== 'string' || !Object.hasOwn(SOLO_RULES, r)) fail('bad_solo_rule', 'milestone ' + n + ': choose one of the solo rules offered');
        soloRule = r;
      }
    }
    return { position: n, kind, amountCents, targetCount, soloRule };
  });
  if (total !== awardAmountCents) fail('schedule_sum', 'milestone amounts add up to ' + formatMoney(total) + ' but the award is ' + formatMoney(awardAmountCents) + '; they must match');
  return out;
}

/** Dual hours on an entry, in whole tenths. */
export function dualTenths(entry) {
  const v = Number(entry && entry.dual);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 10) : 0;
}

/** A qualifying dual lesson: valid id, dual time above 0, dated inside the award period. Pure. Returns { ok, reason }. */
export function lessonEntryQualifies(entry, award) {
  if (!entry || typeof entry !== 'object') return { ok: false, reason: 'no such entry' };
  if (!ENTRY_ID_RE.test(String(entry.id || ''))) return { ok: false, reason: 'entry has no valid id' };
  if (dualTenths(entry) <= 0) return { ok: false, reason: 'entry has no dual instruction time' };
  const d = String(entry.date || '');
  if (!isIsoDate(d)) return { ok: false, reason: 'entry has no valid date' };
  if (d < award.startsOn) return { ok: false, reason: 'entry is dated before the award period' };
  if (d > award.endsOn) return { ok: false, reason: 'entry is dated after the award period' };
  return { ok: true, reason: '' };
}

export function qualifyingLessons(entries, award) {
  const seen = new Set();
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => lessonEntryQualifies(e, award).ok && !seen.has(e.id) && seen.add(e.id))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
}

export const MILESTONE_STATE_LABELS = Object.freeze({
  awaiting: 'Awaiting',
  ready: 'Ready for CFI confirmation',
  payable: 'Payable',
  needs_recheck: 'Needs CFI re-check',
  paid: 'Paid',
  conflict: "Doesn't meet this award's rule",
  clarify: 'Eligibility pending clarification',
  replaced: "Replaced: can't become payable",
});

/**
 * Per-milestone state, derived on every read (only verifications and disbursements are stored).
 *   milestones     [{ id, position, kind, amountCents, targetCount, soloRule }]
 *   verifications  { [milestoneId]: the milestone's LATEST verification } (with evidenceIssue: null while the confirmed
 *                  evidence still qualifies against the current logbook, else a reason code; computed in SQL)
 *   disbursements  { [milestoneId]: disbursement }
 * States: awaiting | ready | payable | needs_recheck | paid | conflict | clarify | replaced.
 *   needs_recheck  confirmed, not paid, and the evidence no longer qualifies: payout blocked until the assigned CFI re-checks.
 *   paid           a payout is recorded. It is never undone: if the evidence behind it later stops qualifying, the state stays
 *                  'paid' with needsRecheck (student + CFI) and updatedAfterPayout (sponsor, no details).
 * Strict order: a milestone is blocked (blockedBy = position) while an earlier one is unconfirmed or needs a re-check
 * (blockedReason 'unconfirmed' | 'recheck'). A later milestone that is already confirmed keeps its own state: it is judged
 * only on its own evidence.
 * progress: { count, logged, target } for cumulative_lessons (qualifying lessons now on the logbook), else null.
 */
export function scheduleStates({ milestones = [], verifications = {}, disbursements = {}, award, entries = [], replaced = false }) {
  const ordered = [...milestones].sort((a, b) => a.position - b.position);
  const lessons = qualifyingLessons(entries, award).length;
  let blocker = null;
  return ordered.map((m) => {
    const v = verifications[m.id] || null;
    const d = disbursements[m.id] || null;
    const issue = v && v.evidenceIssue ? String(v.evidenceIssue) : null;
    const progress = m.kind === 'cumulative_lessons' ? { count: Math.min(lessons, m.targetCount), logged: lessons, target: m.targetCount } : null;
    const blockedBy = blocker ? blocker.position : null;
    const blockedReason = blocker ? blocker.reason : null;
    let state;
    let updatedAfterPayout = false;
    if (d) { state = 'paid'; updatedAfterPayout = !!issue || (!!v && d.verificationId !== v.id); }
    else if (v) state = issue ? 'needs_recheck' : 'payable';
    else if (replaced) state = 'replaced';
    else if (m.kind === 'first_solo' && conflictEntries(entries, award, m.soloRule).length) state = 'conflict';
    else if (m.kind === 'first_solo' && undatedSoloEntries(entries, m.soloRule).length) state = 'clarify';
    else {
      const met = m.kind === 'onboarding' ? !!award.recipientId
        : m.kind === 'cumulative_lessons' ? !!award.recipientId && lessons >= m.targetCount
        : m.kind === 'progress_review' ? !!award.recipientId
        : !!award.recipientId && qualifyingEntriesForRule(entries, award, m.soloRule).length > 0;
      state = met && blockedBy === null ? 'ready' : 'awaiting';
    }
    const open = !v || !!issue;
    if (blocker === null && open) blocker = { position: m.position, reason: v ? 'recheck' : 'unconfirmed' };
    return { milestoneId: m.id, state, blockedBy: open ? blockedBy : null, blockedReason: open ? blockedReason : null, progress,
      needsRecheck: !!issue, recheckReason: issue, updatedAfterPayout };
  });
}

/**
 * Running totals in cents. They always add up: awarded = readyToPay + onHold + paid + notYetEarned.
 *   readyToPay    confirmed by the CFI, evidence still qualifies, not yet paid (what the sponsor can pay now)
 *   onHold        confirmed, not yet paid, but the evidence needs a CFI re-check (not payable)
 *   paid          payouts recorded by the sponsor (kept even if later corrections need a re-check)
 *   notYetEarned  everything else (milestones not confirmed yet)
 */
export function scheduleTotals(awardAmountCents, milestones = [], states = []) {
  const byId = Object.fromEntries(milestones.map((m) => [m.id, m]));
  let ready = 0, hold = 0, paid = 0;
  for (const s of states) {
    const amt = byId[s.milestoneId] ? byId[s.milestoneId].amountCents : 0;
    if (s.state === 'payable') ready += amt;
    if (s.state === 'needs_recheck') hold += amt;
    if (s.state === 'paid') paid += amt;
  }
  return { awardedCents: awardAmountCents, readyToPayCents: ready, onHoldCents: hold, paidCents: paid, notYetEarnedCents: awardAmountCents - ready - hold - paid };
}

/** Why a confirmed milestone needs a CFI re-check. Student and assigned CFI only; the sponsor never gets the reason. */
export const RECHECK_REASONS = Object.freeze({
  lessons_below_target: 'Fewer of the confirmed lessons still qualify than this milestone needs: one was edited (dual time removed or date moved outside the award period) or deleted.',
  solo_entry_deleted: 'The confirmed solo entry was deleted from the logbook.',
  solo_time_removed: 'The confirmed entry no longer has solo time.',
  solo_date_outside_period: 'The confirmed solo entry is now dated outside the award period, or has no valid date.',
  instructor_aboard: 'The confirmed solo entry now shows dual instruction time, so an instructor was aboard.',
  solo_date_missing: 'Another solo entry in the logbook has no date, so the first-ever rule has to be checked again.',
  earlier_solo_on_record: 'An earlier solo flight is now on record, so this may not be the first-ever solo.',
});
export const UPDATED_AFTER_PAYOUT_LABEL = 'Updated after payout';

/**
 * Payout dates are calendar dates in ONE fixed time zone, America/Denver: "today" (the latest allowed payment date) and the
 * CFI's confirmation date (the earliest allowed payment date; same day is fine) are both taken in this zone, in the browser,
 * on the server and in the database guard (confirmed_at AT TIME ZONE 'America/Denver').
 */
export const PAYOUT_TIME_ZONE = 'America/Denver';
export function zonedDate(value, timeZone = PAYOUT_TIME_ZONE) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map((p) => [p.type, p.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

/**
 * Sponsor view of one milestone: at most three calendar dates (America/Denver), nothing else from the evidence.
 *   achievementDate   the date the milestone was achieved, from the LATEST verification (so a CFI re-check can change it):
 *     cumulative_lessons  the date of the Nth qualifying lesson in the confirmed evidence (entries ordered by date, then id)
 *     first_solo          the confirmed solo entry's date
 *     onboarding          the date the student redeemed the invite (the onboarding event); the confirmation date if unknown
 *     progress_review     the confirmation date (the review is written when the CFI submits it; no separate event)
 *   verificationDate  the date of the FIRST CFI confirmation (a re-check doesn't change it)
 *   paymentDate       the payment date the sponsor recorded, or null
 * v: latest verification; first: first verification; d: disbursement (any may be null).
 * PAID milestones are anchored: when d is set, pass the verification the disbursement was paid against (d.verificationId)
 * as v, so a later edit or re-check never changes the completed payout's achievement or verification date.
 */
export function sponsorMilestoneDates(m, v, first, d) {
  if (!v) return { achievementDate: null, verificationDate: null, paymentDate: d ? d.paymentDate : null };
  const ev = v.evidence || {};
  let achieved = null;
  if (m.kind === 'cumulative_lessons' && ev.lessons && Array.isArray(ev.lessons.entries)) {
    const list = [...ev.lessons.entries].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id || '').localeCompare(String(b.id || '')));
    const nth = list[Math.max(1, Number(m.targetCount) || 1) - 1];
    achieved = nth ? String(nth.date) : null;
  } else if (m.kind === 'first_solo' && ev.solo) {
    achieved = ev.solo.date ? String(ev.solo.date) : null;
  } else if (m.kind === 'onboarding') {
    achieved = ev.onboarding && ev.onboarding.redeemedAt ? zonedDate(ev.onboarding.redeemedAt) : null;
  }
  const confirmed = zonedDate(v.confirmedAt) || null;
  return { achievementDate: achieved || confirmed, verificationDate: zonedDate((first || v).confirmedAt) || null, paymentDate: d ? d.paymentDate : null };
}

/**
 * Sponsor view of a PR #59 single-rule (first-solo) award: the same three dates, America/Denver calendar dates.
 *   achievementDate   the confirmed solo entry's date; verificationDate the CFI confirmation date; paymentDate or null.
 * Single-rule awards have no re-check, so the installment is the only confirmation.
 */
export function sponsorInstallmentDates(inst, d) {
  if (!inst) return { achievementDate: null, verificationDate: null, paymentDate: d ? d.paymentDate : null };
  return { achievementDate: inst.entryDate || zonedDate(inst.confirmedAt) || null, verificationDate: zonedDate(inst.confirmedAt) || null, paymentDate: d ? d.paymentDate : null };
}

export const PAYOUT_METHOD_LABELS = Object.freeze({ ach: 'ACH transfer', check: 'Check', wire: 'Wire transfer', other: 'Other' });
