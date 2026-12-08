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
   [moonbit-rules-receipt.md](moonbit-rules-receipt.md), [moonbit-totals-receipt.md](moonbit-totals-receipt.md),
   [moonbit-requirements-receipt.md](moonbit-requirements-receipt.md), [moonbit-acs-receipt.md](moonbit-acs-receipt.md).
   A receipt hashes the slice's own files (kernel, adapter, test, build script, fixtures), never a hot production
   file another PR may edit; production hooks are checked structurally in the tests instead.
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

## Slice 2: logbook totals in tenths of an hour (shipped, PR #50)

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

## Slice 3: solo and cross-country requirements (shipped, PR #51)

A 61.109(a)-style check for the private pilot airplane record: total, dual, solo, dual and solo
cross-country, night training, night takeoffs and full stops, instrument, checkride prep, towered
full stops, plus two event requirements: one night cross-country over the minimum distance and one
long solo cross-country (distance, full-stop points, longest leg). For each requirement: logged
amount, met, deficit and percent. It is arithmetic over what the pilot logged, not an eligibility
decision.

| | |
|---|---|
| Kernel | `moonbit/rules/reqs` (proven), `moonbit/rules/jsapi_reqs` (glue) |
| Artifact | `public/js/rules/requirements-kernel.mbt.js` (13.1 KB raw, 1.9 KB gzipped) |
| JS API | `public/js/rules/requirements.js`: `requirementsSummary(entries, { asOf, testDate, minimums })` |
| Oracle | `evaluate61109a` (`pilotlog-cli/src/lib/checkride/requirements.mjs`). The original body is kept as the exported `evaluate61109aJs`; `evaluate61109a` calls it and, only with the flag on, a shadow compare, then returns the JS result unchanged |
| Flag | same `PILOTLOG_ENABLE_MB_KERNEL`; shadow compare in `pilotlog-cli/src/lib/rules/mbRequirements.mjs` |
| Rebuild | `./scripts/build-moonbit-requirements.sh` |
| Receipt | [moonbit-requirements-receipt.md](moonbit-requirements-receipt.md) |
| Tests | `test/moonbit-requirements.test.mjs` |

**What is proven.** On a 64-entry chunk, in integers (tenths of an hour, tenths of a nautical mile,
counts): every per-entry qualifying amount is exactly what the oracle defines (dual XC is
min(XC, dual), solo XC is min(XC, solo) or the entry's own solo-XC field, night training is
min(night, dual), instrument is actual + simulated capped at the flight's total, night takeoffs and
full stops count only on night + dual entries, tower stops only on solo entries), and each
qualifying sum is at most the amounts it is drawn from. The night XC and the long solo XC are
bounded first-qualifying-flight searches: proven sound, complete and first-index (`-1` means no
entry qualifies; `k` means entry `k` qualifies and no earlier one does). The requirement
arithmetic is proven: met iff actual >= required, deficit is 0 exactly when met and otherwise
required - actual, the percent is the nearest whole percent (halves up, 100 once met), and logging
more never un-meets a requirement or grows a deficit.

**Tested, not proven (JS).** Which flights count (the as-of filter, entries without a valid date),
the checkride-prep window (2 calendar months before the test month), combining chunks, rounding
logged values to tenths, and percent monotonicity (Z3 4.13.4 does not close that nonlinear step;
met and deficit monotonicity are proven).

**Differences from the JS oracle: fixed.** Slice 3 documented two differences found by the tuned
differential tests. Both came from floating point in `evaluate61109a`, and both are fixed in the JS
oracle by the tenths-sum fix (see *Fix: evaluate61109a sums in whole tenths* below):

1. *Float sums decided `met` in JS.* `evaluate61109a` tested `actual >= required` on a floating-point
   running sum, so a logbook that adds up to exactly the minimum could show "3.0 of 3.0, deficit 0" with
   `met: false` (for example 1 + 0.2 + 1.4 + 0.4 = 2.9999999999999996). `evaluate61109a` now sums whole
   tenths like the kernel and says `met: true`.
2. *Exact-half percents.* JS rounded `actual / required * 100` in floating point, so at an exact half (19.9 of
   20 h is 99.5%) it could land one lower than the kernel's exact round-half-up. The JS oracle now uses the
   same integer formula.

**Not covered.** Only the PPL-ASEL table as the oracle encodes it. Route geometry, airports and
endorsements are not modeled. Distances are what the pilot logged. Other certificates and ratings
come later.

### Wiring the student record

```js
import { requirementsSummary } from '/js/rules/requirements.js';   // server: '../../public/js/rules/requirements.js'
const r = requirementsSummary(studentEntries, { asOf, testDate });
// r.requirements.<key> = { required, actual, unit, met, deficit, pct }; r.metCount / r.totalCount / r.allMet
// r.nightXCEntry / r.longSoloXCEntry: index of the first qualifying flight (or null); r.label: the prototype label
```

Keep `evaluate61109a` as the shadow until the flag flips, with one differential test in the record-summary suite.

### Fix: evaluate61109a sums in whole tenths

`evaluate61109aJs` (the oracle body behind `evaluate61109a`, flag-gated shadow compare unchanged and still
off by default) now works in whole ticks, the way the kernel adapter prepares its input:

- each logged value is rounded per entry before anything is summed or compared: hours and distances to
  tenths with `Math.round(x * 10)`, counts to whole numbers with `Math.round(x)`;
- the qualifying amounts (dual XC, solo XC, night training, instrument, gated counts, prep) are summed as
  integers, and the two event requirements compare distances, points and legs in tenths / whole counts;
- met, deficit and percent are decided on the integer ticks: met iff actual >= required, deficit is
  required - actual (0 when met), and percent is the nearest whole percent, halves up, by the kernel's
  integer formula `(200 * actual + required) / (2 * required)`. So met, deficit and percent always agree
  with the displayed actual and required.

The response shape is unchanged. Because the oracle now rounds per entry, logged values off the tenth
grid can change: two entries of 1.25 h used to show 2.5 h (only the final sum was rounded) and now show
2.6 h, as the kernel does. The cockpit entry form already rounds logged numbers to a tenth. The shadow
compare (`pilotlog-cli/src/lib/rules/mbRequirements.mjs`) no longer has a tolerance for the float-sum
case, for exact-half percents, or off-grid slack: it compares actual, met, deficit and percent of every
requirement, metCount and allMet exactly. Regression tests: `test/requirements-tenths.test.mjs`.

## Slice 4: ACS progress for the decentralized-school student record (shipped, PR #52)

How far a student is through the FAA-S-ACS-6C (Private Pilot, Airplane) task list, from the marks a
student or instructor recorded (not started, introduced, proficient): counts, whole percent, progress per
Area of Operation, which areas are complete, and a disclosure mask so a student shares only what they
tick. It counts recorded marks; it does not say a task was flown to standard (that is the instructor's
judgment) or that anyone is ready for a practical test.

| | |
|---|---|
| Kernel | `moonbit/rules/acs` (proven), `moonbit/rules/jsapi_acs` (glue) |
| Artifact | `public/js/rules/acs-kernel.mbt.js` (9.0 KB raw, 1.5 KB gzipped) |
| Table (data) | `public/js/rules/acs-table.js`: the 45 ASEL tasks in 11 areas, titles verbatim; checked by tests against `test/fixtures/acs6c-task-list.tsv` (the published table of contents of the same PDF the other ACS fixtures pin; regenerate with `scripts/acs-task-list-excerpt.mjs`) |
| JS API | `public/js/rules/acs.js`: `acsSummary(marks, { parts })`, `acsField(marks, parts)`; the field builder is `public/js/rules/acs-field.js` |
| Oracle | `buildAcsChecklist` (`pilotlog-cli/src/lib/checkride/acs.mjs`, counts and overall percent) plus the JS reference in `pilotlog-cli/src/lib/cfi/acsProgress.mjs` (per-area figures; this is what produces the response) |
| Flag | same `PILOTLOG_ENABLE_MB_KERNEL`; shadow compare in `pilotlog-cli/src/lib/rules/mbAcs.mjs`, called by `buildRecordSummary` after the JS field is built |
| Rebuild | `./scripts/build-moonbit-acs.sh` |
| Receipt | [moonbit-acs-receipt.md](moonbit-acs-receipt.md) |
| Tests | `test/moonbit-acs.test.mjs` |

**Proven (any table of up to 64 tasks in up to 16 non-empty areas).** The three status counts add up to
the tasks; an area is complete exactly when every one of its tasks is proficient (both directions);
proficient + introduced stays within each area; percent is the exact integer ratio (nearest, halves up);
unused area slots are zero. Marking never lowers a figure: the proficient and started counts never fall,
not-started never rises, a complete area stays complete. (Introduced-only can fall when a task is promoted
to proficient, by design.) The disclosure mask: every unticked figure is 0, every ticked one passes through,
and two figure vectors that agree on the ticked positions give identical results, so nothing unticked can
influence what is shared.

**Tested, not proven.** The task table (data) against the published list; turning stored marks into 0 / 1 / 2
(unknown ids ignored, unknown status = not started, exactly like `buildAcsChecklist`); percent
monotonicity (Z3 4.13.4 does not close that nonlinear step; checked exhaustively for every count in the
table's area sizes); the `pickShared()` field selection of #45 (JS).

**Table notes.** Area X (Multiengine Operations) has no ASEL task, so it is not an area. The checkride module
shortens Area V's title; the kernel table keeps the published wording and a test pins that one difference.

**Record integration (additive, sample-only on the demo pages).** `buildRecordSummary` gets an optional
`acsMarks` and an `acs` field; `acs` is a new, unticked option in `SHARE_FIELDS`, so `pickShared()` can
tick it. The field holds aggregates only (counts, percent, per-area progress, with the two parts 'overall' and
'areas' individually shareable): never task ids, task titles, individual marks or timestamps. The marks come
from the checkride store (`ctx.cr.acs`) for a real record. Production responses with the flag off:
every existing response is byte-identical (the /cfi pages are 404 without `?demo=1`, and /api/cfi/record is
gated behind `PILOTLOG_ENABLE_CFI_PREVIEW`); the only visible change is on the demo pages
(`/cfi?demo=1`, `/cfi/<instructor>?demo=1`), which carry the sample student's `acs` figures in their JSON island
and an unticked "ACS progress" checkbox. Those marks are fictional (`SAMPLE_ACS_MARKS`).

**Not done (follow-up).** Feeding the slice 3 requirements check into the record's `milestones` field: it would
change which code produces an existing response (today `computeCheckride` / `evaluate61109a`). The kernel is
ready for it; the switch is a separate, reviewed PR with the same flag.

### Wiring (CFI pipeline and the co-owner partnership view)

```js
import { acsSummary, acsField } from '/js/rules/acs.js';   // server: '../../public/js/rules/acs.js'
const f = acsField(studentMarks, ['overall']);              // what an instructor sees if only "overall" is ticked
const s = acsSummary(studentMarks);                         // s.counts, s.proficientPct, s.areas[i] = { area, title, tasks, proficient, introduced, notStarted, complete, pct }
```

`/cfi/me` (pipeline) and the future co-owner partnership view read the same `fields.acs` of the shared student
record; neither needs to recompute anything. Keep `acsFieldJs` as the shadow until the flag flips.

## Slice 5: checkride readiness, composing the kernels (this PR)

The readiness panel (`pilotlog-cli/src/lib/readiness.mjs`, `/assistant/readiness`) recomputed from the earlier
kernels: the currency kernel's passenger / night status (slice 1), the totals kernel's tenths and day landings
(slice 2), the 61.109(a) kernel's requirements met (slice 3) and the ACS kernel's proficient tasks (slice 4)
feed a fifth, proven composition kernel. It produces the phase guard, the three student training domains
(training progress against 40 h, the dual / solo / cross-country categories, the pre-solo figures), every
domain's status and priority, the summary's count and pick, and a checkride gate summary (minimums met, ACS
tasks proficient, training domains current, ready when all three). It is arithmetic over what was logged and
marked; it does not say anyone may solo, carry passengers or take a practical test.

| | |
|---|---|
| Kernel | `moonbit/rules/ready` (proven), `moonbit/rules/jsapi_ready` (glue) |
| Artifact | `public/js/rules/readiness-kernel.mbt.js` (15.4 KB raw, 2.4 KB gzipped) |
| Phase table (data) | `PHASES` / `PHASE_TABLE` in `public/js/rules/readiness.js`, checked by tests against the production `PILOT_PHASES` |
| JS API | `public/js/rules/readiness.js`: `readinessFigures({ entries, asOf, phase, external, acsMarks, testDate })`, `studentDomainObject(key, fig)`, `summaryText(fig, domains)` |
| Oracle | `readiness.mjs` (`computeReadiness`, the domain functions, `buildReadinessSummary`); `evaluate61109a` and `buildAcsChecklist` for the gates' inputs. The gate summary has no production JS, so tests use an independent naive reference |
| Flag | same `PILOTLOG_ENABLE_MB_KERNEL`; shadow compare in `pilotlog-cli/src/lib/rules/mbReadiness.mjs`, one call inside `computeReadiness`'s existing flag check |
| Rebuild | `./scripts/build-moonbit-readiness.sh` |
| Receipt | [moonbit-readiness-receipt.md](moonbit-readiness-receipt.md) |
| Tests | `test/moonbit-readiness.test.mjs` |

**Proven (any phase table of six rows with 1..5 domains, any inputs in range).** Phase guard; each student
domain's status exactly by its thresholds, exact deficits and percent, the first short category; each
domain's priority (currency: needs attention important, lapsed critical; training: important); pass-through
domains unchanged; the summary pick is a candidate with the smallest priority code and the first such in phase
order (what the panel's stable sort puts first), -1 exactly when nothing needs attention, and the count is the
running count of candidates; the gates and ready exactly as defined. Logging more never lowers a training
domain or a gate and never raises a deficit.

**Tested, not proven.** The adapter (composition, field names, the rebuilt wording); the phase table against
`PILOT_PHASES`; percent monotonicity (nonlinear for Z3).

**Differential.** 3,000 cases on a half-hour grid: 0 mismatches against `readiness.mjs` (phase, domain list,
statuses and priorities, the three student domain objects field by field, the summary sentence). On the tenths
grid, the kernel and `readiness.mjs` now agree exactly too (since the follow-up to #55).

**Found in the existing JS (same class as #53 / #55; fixed in the follow-up to #55).** `computeSoloReadinessDomain` and the
phase guard in `computeReadiness` summed `totalTime` as floats: 0.1 + 13.2 + 1.7 h (15.0 h) read as 14.999...,
so the pre-solo domain said "Need: 0.0h more flight time"; 2.3 + 29.9 + 7.8 h (40.0 h) read as under 40, so a
commercial / CFI profile was shown the student phase. `computeIfrProgressDomain` also summed instrument time as
floats (a pass-through domain here). All three now round each entry to whole tenths and sum integers. `computeRequiredHoursDomain` computes an unused `night` value with an
operator-precedence slip (dead code, no effect on output).

**Not done.** No response is switched to the kernel; the milestones feed is not built. IFR, pilot readiness
(flight review, medical), aircraft readiness and instructor items are passed through, not computed (slice 6 adds
the calendar-month dates).

### Toolchain finding: WhyML parenthesis drop (re-proved, audit in CI)

`moon prove` (moon 0.1.20261126) emits a parenthesized compound RIGHT operand of `&&` without its parentheses:
`A && (B || C)` becomes `A /\ B \/ C`, which Why3 reads as `(A /\ B) \/ C`, and `A && (B → C)` becomes
`(A /\ B) -> C`. A compound left operand keeps its parentheses. The proof then covers a different, usually
weaker, statement than the source. A standalone repro shows unsound acceptance: `res > 0 && (res == 1 || res == -5)`
"proves" for `res = -5`. Writing the parentheses in the source does not help, because they were already there; the
emitter drops them. So the fix is structural: each disjunction or implication that sits as a right operand is now its
own predicate (a call is atomic in WhyML).

What the audit (`scripts/moonbit-mlw-audit.mjs`) found before the spec-only re-prove, and what changed:

| Slice | Where | Before (as emitted) | Now |
|---|---|---|---|
| 1 currency | `is_third_age` | `p.length() == 92` bound only to the first case (harmless: the length is a precondition) | `third_age_cases` = `third_age_none \|\| third_age_found`; re-proved |
| 1 currency | `currency_status` precondition | weaker than written (harmless: a weaker assumption gives a stronger result) | `status_pre_a` / `status_pre_b`; re-proved |
| 3 requirements | `is_pct` | `required > 0` bound only to the first case (harmless: a precondition wherever used) | `pct_cases` = `pct_full \|\| pct_part`; re-proved |
| 4 ACS | `is_pct` | as above (harmless) | as above; re-proved |
| 4 ACS | `figs_ok` (`slot_ok` in `area_slot` / `checked_acs`) | **weaker than written**: an implication chain ending in the percent, so per-slot "counts within the area" and "complete exactly when proficient == tasks" were not proven by `checked_acs` | `comp_means_all` / `all_means_comp`; `checked_acs` needed three `proof_assert` steps (ghost only); re-proved, the per-slot statement now holds as written |

Totals (slice 2), readiness (slice 5) and the W&B spike (`moonbit/wbda`) had no finding. No runtime code changed:
all five compiled kernels (`public/js/rules/*-kernel.mbt.js`) are byte-identical after the re-prove.

Guard against regressions: every proof-enabled package commits the WhyML that `moon prove` produced
(`<pkg>.proof.mlw`, written by its build script, hashed by its receipt). `test/moonbit-whyml-audit.test.mjs`
and a CI step run the audit over them and fail on any finding, and the build scripts fail on a finding too. The
`moonbit/wbda` snapshot is committed and audited but not hashed by the W&B receipt, because `build-moonbit-wb.sh`
is unchanged. Machine-int goal counts moved with the split predicates. In slice 1, `third_recent_age` now times
out under the machine-int prelude as well as `lemma_prefix_monotone`; both are math-int proven. The receipts list
the current figures.

## Status after five slices

| Slice | Proven (`moon prove`, math-int prelude) | Tested, not proven | Not covered | Artifact |
|---|---|---|---|---|
| 1 Currency (61.57-style, 90 days) | 14 functions: window sums, third-landing search, current / days left / expiry, status, monotone | date conversion, window bucketing, logbooks of any length | category / class / type, night definition, simulator credit, time zones | 2.6 KB / 0.8 KB gz |
| 2 Totals (tenths of an hour) | 8 functions: 64-entry chunk sums, entry rules carry into totals | rounding to tenths, chunk fold, order independence | which entries count, other totals code | 7.7 KB / 1.3 KB gz |
| 3 Requirements (61.109(a)-style) | 16 functions: qualifying amounts, night XC and long solo XC searches (first-index), met / deficit / percent, met and deficit monotone | which flights count, 2-calendar-month prep window, chunk combining, percent monotone | route geometry, endorsements, other certificates; two oracle differences (float-sum `met`, exact-half percent) | 13.4 KB / 1.9 KB gz |
| 4 ACS progress | 11 functions: counts, area completion, exact percent, monotone marks, disclosure mask (per-slot `figs_ok` re-proved as written, see the toolchain finding) | task table vs the published list, marks to 0 / 1 / 2, percent monotone, `pickShared` | task-level flown-to-standard judgment, ACS elements below the task, other certificates; milestones feed | 9.0 KB / 1.5 KB gz |
| 5 Checkride readiness | 24 functions: phase guard, training / required / pre-solo domains, priorities, summary pick and count, gates, monotone | adapter composition and wording, phase table vs `PILOT_PHASES`, percent monotone | IFR / pilot / aircraft / instructor domains (pass-through), the panel's exact-time currency window; no response switched | 15.4 KB / 2.4 KB gz |

Common to all five: compiled JS only (no Wasm, no CSP change), off-by-default flag with a shadow compare that
never changes a response, JS stays the oracle, hash-bound receipts that do not pin production files, a
mutation check, and the label "prototype computation, not an FAA determination". Under the machine-integer
prelude some goals time out in every slice (quantified loop invariants); each receipt lists them, and every
value the kernels handle is far below the Int32 limits.

## Not on this track (yet)

IFR currency (61.57(c), six calendar months), flight review (24 calendar months) and medical
duration need calendar-month arithmetic; they can follow the same pattern once a proven
calendar-month window exists. Weight & balance stays the SAMPLE demo from PR #46.
