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
   [moonbit-rules-receipt.md](moonbit-rules-receipt.md), [moonbit-totals-receipt.md](moonbit-totals-receipt.md).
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

## Slice 1: 90-day day/night passenger currency (shipped, PR #49)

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

## Slice 2: logbook totals in tenths of an hour (this PR)

Total, dual, solo, PIC, night, cross-country, actual and simulated instrument time, plus day and
night landings, approaches, holds and intercepts: the totals the readiness bars and the student
record summary show. It is arithmetic over what the pilot logged; a total never says that a
requirement is met.

| | |
|---|---|
| Kernel | `moonbit/rules/totals` (proven), `moonbit/rules/jsapi_totals` (glue) |
| Artifact | `public/js/rules/totals-kernel.mbt.js` (7.7 KB raw, 1.3 KB gzipped) |
| JS API | `public/js/rules/totals.js`: `totalsSummary(entries, { profile })` |
| Oracles | `computeTotals` (`pilotlog-cli/src/readApi.mjs`, profile `api`) and `entryTotals` (`pilotlog-cli/src/lib/cockpit/entries.mjs`, profile `cockpit`) |
| Flag | same `PILOTLOG_ENABLE_MB_KERNEL`; shadow compare in `pilotlog-cli/src/lib/rules/mbTotals.mjs`, called after the JS totals are computed |
| Rebuild | `./scripts/build-moonbit-totals.sh` |
| Receipt | [moonbit-totals-receipt.md](moonbit-totals-receipt.md) |
| Tests | `test/moonbit-totals.test.mjs` |

**Chunks.** A chunk is 64 entries; every column is a fixed-size array of integers (hours in tenths,
counts as-is, each 0..1,000,000). The JS adapter splits any logbook into chunks (the last one padded with
all-zero entries), runs the kernel on each and adds the results. The chunk fold and the rounding of
logged hours to tenths are tested, not proven.

**Proof strategy.** Same recurrence-style sum as slice 1 (`p[0] = 0, p[i+1] = p[i] + a[i]`) over 64
entries, so "the chunk total is the sum of the entries" is a postcondition. Entry rules are a
predicate `entry_ok` (0 <= total <= 24 h, no negative field, dual + solo <= total, PIC <= total,
night <= total, XC <= total, actual + simulated instrument <= total). `first_invalid` is proven to
return -1 only when every entry satisfies it and otherwise the first entry that does not. Small
lemmas prove that per-entry inequalities sum up (`sum(a) <= sum(c)`, `sum(a) + sum(b) <= sum(c)`),
and `checked_chunk` proves end to end that for a chunk of rule-abiding entries the eight totals
obey the same rules and stay under 64 x 24 h. Totals are monotone in every entry.

**What the existing JS enforces.** Less than expected: `computeTotals` and `entryTotals` add whatever
is logged. The only guards are in the cockpit entry form (`sanitizeEntry`: total time 0-24 h, every
number 0-100,000, rounded to a tenth). The kernel takes those as its bounds and adds the category rules
above as a report (`rulesOk`, `firstInvalid`), but never changes a sum because of them, so the
differential test against the oracles stays exact. Whether to enforce the category rules at entry
time is a product decision for later.

**Limits.** Tested, not proven: rounding to tenths (off-grid hours such as 1.25 can differ from the
oracles, which round only the final sum, by up to 0.05 h per such entry; the shadow compare allows
exactly that), the chunk fold, order independence, logbooks of any length. Refused: negative values
and values above 100,000 h (the kernel returns `invalid`; the oracles would add them). Not covered:
which entries count (training-device time, dates, superseded entries), per-aircraft or per-period
totals, and the other totals code (handoff `summarizeHours`, `evaluate61109a`, the progression engine).
Under the machine-integer prelude four of the eight functions time out (the proofs through the
quantified entry predicate), so overflow is covered by the input caps and tests there; see the receipt.

### Wiring the student record

```js
import { totalsSummary } from '/js/rules/totals.js';   // server: '../../public/js/rules/totals.js'
const t = totalsSummary(studentEntries, { profile: 'api' });
// t.hours: { total, dual, solo, pic, night, xc, actualInstrument, simulatedInstrument }
// t.counts: { dayLandings, nightLandings, approaches, holds, intercepts }
// t.rulesOk / t.firstInvalid: entry-rule report; t.label: 'Prototype computation, not an FAA determination.'
```

Use profile `cockpit` to match the cockpit's `entryTotals` (PIC falls back to solo). Keep the current JS
totals as the shadow until the flag flips, with one differential test in the record-summary suite.

## Slice 3: solo and cross-country requirements

61.109-style aeronautical experience for the private pilot record: solo time, solo cross-country,
the long solo cross-country (distance, full-stop points, longest leg), night and tower operations.

- **Proof strategy.** Builds on the slice 2 totals (same 64-entry chunks and recurrence sums). Each requirement is a predicate over the totals plus a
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
