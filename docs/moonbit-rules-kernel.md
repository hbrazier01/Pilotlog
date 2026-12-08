# MoonBit rules kernel track

> **Prototype computation, not an FAA determination.** Every rule in this track is PilotLog's
> prototype reading of the regulations, computed from what the pilot logged. It is not FAA-approved,
> does not replace required endorsements, an instructor's judgment or the regulations themselves,
> and never decides on its own whether someone may fly or carry passengers.

Holland's call (Dec 2026): MoonBit is the strategic foundation for PilotLog's rules kernel. The
weight & balance spike ([moonbit-wb.md](moonbit-wb.md), PR #46) showed the toolchain works under
PilotLog's strict CSP. This track moves the logbook rules into small, machine-checked MoonBit
kernels, one slice at a time.

## Ground rules for every slice

1. **JS stays the reference oracle.** Each slice ships next to the existing JS code, never instead of
   it. Randomized differential tests (thousands of seeded logbooks) compare the compiled kernel with
   the production JS on every `npm test`. Any disagreement is either a kernel bug or a documented,
   tested divergence.
2. **Off by default.** The kernel runs only behind `PILOTLOG_ENABLE_MB_KERNEL=true`, and today that flag
   only turns on a shadow compare: the user always sees the JS result, and mismatches are logged
   outside production only. Switching a panel to the kernel's answer is a separate, reviewed PR.
3. **Hash-bound receipt.** Each kernel lists, per function, what `moon prove` machine-checked, what is
   only tested, and what is not covered, with sha256 of every source and the shipped artifact. The
   receipt test in CI fails on drift. Receipts: [moonbit-wb-receipt.md](moonbit-wb-receipt.md),
   [moonbit-rules-receipt.md](moonbit-rules-receipt.md).
4. **Integers and bounded windows.** The `moon prove` prelude has no floating point, and recursive spec
   functions can't yet carry `proof_decrease` plus contracts. So kernels use integer units (tenths of
   an hour, integer day numbers) and fixed-size windows whose sums are stated by their defining
   recurrence (`p[0] = 0, p[i+1] = p[i] + a[i]`) rather than a recursive `sum`. Variable-length work
   (an unbounded logbook, date parsing, choosing which entries qualify) lives in a thin JS adapter
   and is covered by tests, and the receipt says so.
5. **Ship the JS target.** The compiled JS is committed, so CI and Railway need no MoonBit or Z3. No
   `wasm-unsafe-eval`: the Wasm build is measured but not shipped.
6. **Generic data only.** No real names, tail numbers or clubs in fixtures, docs or demo pages.

Toolchain (pinned in [moonbit-wb.md](moonbit-wb.md)): moon 0.1.20261126, moonc v1.0.0-rc1, Z3 4.13.4.

## Slice 1: 90-day day/night passenger currency (this PR)

14 CFR 61.57(a) / (b)-style logic: at least three takeoffs and landings in the preceding 90 days for
day, and three to a full stop at night for night.

| | |
|---|---|
| Kernel | `moonbit/rules/currency` (proven), `moonbit/rules/jsapi` (glue) |
| Artifact | `public/js/rules/currency-kernel.mbt.js` (2.6 KB raw, under 1 KB gzipped) |
| JS API | `public/js/rules/currency.js`: `currencySummary(entries, today)` |
| Oracle | `pilotlog-cli/src/lib/readiness.mjs` `computePassengerCurrencyDomain` / `computeNightCurrencyDomain` |
| Flag | `PILOTLOG_ENABLE_MB_KERNEL` (shadow compare in `computeReadiness`, `pilotlog-cli/src/lib/rules/mbKernel.mjs`) |
| Rebuild | `./scripts/build-moonbit-rules.sh` |
| Tests | `test/moonbit-currency.test.mjs` |

**Window.** The adapter turns the logbook into 91 per-day buckets: `bucket[age]` = qualifying landings
on day `today - age`, for the calendar days `today - 90 .. today` (UTC day numbers). The kernel never sees
dates, only integers.

**Proof strategy.** The running sums are stated by their recurrence (the inductive definition of the
window sum), so "the count is the sum over the window" is a postcondition. The third most recent
landing is the smallest age whose running sum reaches 3. From there: current iff count >= 3; days
left = 90 - age; expiry = that landing's day + 90; status thresholds; and monotonicity (more landings
on any day never lowers a running sum, never ages the third landing, never lowers status), including
one end-to-end lemma over the whole pipeline. See the receipt for the exact list.

**Limits.** Tested, not proven: date conversion, window selection and bucketing, unbounded logbooks.
Not covered: category/class/type, tailwheel full stops, takeoffs, the night definition, simulator
credit, local time zones. Two documented divergences from the oracle: future-dated entries (ignored by
the kernel, counted by the oracle) and a landing exactly 90 calendar days ago when the as-of time is
past midnight UTC (the oracle uses a rolling 90 x 24 h cutoff).

**Found while building it:** `readiness.mjs` formats the expiry date with the server's local time zone,
so on a host west of UTC its "expires ... (date)" text is one day early. Railway runs in UTC, so
production is unaffected. Worth fixing in the JS when the panel moves to the kernel.

### Wiring the shared student record (CFI pipeline)

The CFI pipeline's "share my record" summary (PR #45, `feat/cfi-profiles-match-preview`) includes
90-day currency. Once both are on `main`, it can switch to this kernel:

```js
import { currencySummary } from '/js/rules/currency.js';      // browser, strict CSP: same-origin ES module
// or, server side: import { currencySummary } from '../../public/js/rules/currency.js';
const c = currencySummary(entries, todayIso);                  // entries: the student's own logbook rows
// c.day / c.night: { status, current, count, needed, daysLeft, expiresOn, thirdMostRecentOn }
// c.label: 'Prototype computation, not an FAA determination.'
```

Map `status` to the card ('current' / 'needs_attention' / 'not_current'), show `count`, `expiresOn` and
`label`, and keep the record summary's current JS path as the shadow until the flag flips. Add one
differential test in the record-summary suite that runs both on the same fixtures.

## Slice 2: totals

Total, dual, solo, PIC, night, cross-country, instrument and landing totals for the record summary
and readiness bars.

- **Proof strategy.** Integer tenths of an hour. Per-entry fields are bounded; the kernel sums a
  fixed-size chunk (for example 64 entries) with the recurrence-style running sum, proven equal to
  the chunk sum and non-negative, with category invariants per entry (solo + dual <= total, night <=
  total, XC <= total) proven to carry over to the totals. The JS adapter folds an unbounded logbook as
  a sequence of chunks; that fold is tested.
- **Limits.** Arbitrary-length logbooks are only tested (the chunk fold is not proven). Rounding from
  decimal hours to tenths is adapter-side and tested. Totals across aircraft categories are not split.

## Slice 3: solo and cross-country requirements

61.109-style aeronautical experience for the private pilot record: solo time, solo cross-country,
the long solo cross-country (distance, full-stop points, longest leg), night and tower operations.

- **Proof strategy.** Builds on slice 2 totals. Each requirement is a predicate over the totals plus a
  bounded "best qualifying flight" search (like `first_violation` in the W&B kernel: proven to return a
  flight that meets the predicate, or none). Deficits are proven non-negative and zero exactly when
  the requirement is met; monotonicity (more qualifying flights never increase a deficit).
- **Limits.** Distances, airports and full-stop points are what the pilot logged; route geometry is
  not modeled. Endorsement validity and instructor sign-off stay outside the kernel. Calendar windows
  (for example 2 calendar months before the practical test) use integer day numbers converted in JS.

## Slice 4: ACS progress for the decentralized-school student record

ACS task progress the student shares with an independent CFI (selective disclosure; Midnight proofs
later).

- **Proof strategy.** ACS areas and tasks are a fixed table, so progress is a fixed-size array of
  task states. Proven: percentages are integer ratios of completed to total, an area is complete iff
  all of its tasks are, marking a task complete never lowers any progress figure, and the shared
  summary is a pure function of the student's own marks (nothing is inferred).
- **Limits.** The ACS table itself is data, checked by tests against the published task list, not
  proven. Whether a task was actually flown to standard is the CFI's judgment; the record only
  reflects marks. Any Midnight proof of the shared summary is a separate, later step.

## Not on this track (yet)

IFR currency (61.57(c), six calendar months), flight review (24 calendar months) and medical
duration need calendar-month arithmetic; they can follow the same pattern once a proven
calendar-month window exists. Weight & balance stays the SAMPLE demo from PR #46.
