# Scholarship Phase 1: milestone schedules and manual payouts

**Prototype.** This is behind `PILOTLOG_ENABLE_SCHOLARSHIP` (off in production) and accounts v2. When the flag is off, every route below returns 404. It uses fictional sample data only. No money moves inside PilotLog. "Paid" is a record the sponsor writes after paying the school outside PilotLog. Nothing here is an FAA-compliance claim.

This builds on the PR #59 single first-solo award (see `scholarship-first-solo.md`). That flow is unchanged.

## What a sponsor can award

An award is now either:

- **Single first-solo milestone**: the PR #59 award, one installment for a percentage of the award, or
- **Milestone schedule**: 1 to 12 ordered milestones. Each has its own whole-cent amount, and the amounts must add up to the award exactly.

Milestone kinds:

| kind | confirmed by the assigned CFI when… | sponsor sees (achievement date) |
|---|---|---|
| `onboarding` | the student is onboarded (CFI notes, attestation) | state + the date the student redeemed the invite |
| `cumulative_lessons` (target N) | the CFI selects ≥ N **distinct** recipient logbook entries with dual > 0 inside the award period | the date of the Nth qualifying lesson |
| `progress_review` | the CFI submits written feedback (required, max 4000 chars) | the confirmation date |
| `first_solo` (rule `first_ever_solo` / `any_solo`) | same rules and attestation as PR #59 | the solo entry's date |

Lesson targets must increase strictly across the schedule. Milestones confirm **in order**: a later one returns 409 `earlier_milestone_pending` until the one before it is confirmed.

Sample schedule ($1,000): Onboarding $100 · 2 dual lessons $200 · 5 dual lessons $250 · 8 dual lessons $250 · CFI progress review $200.

## States and running totals

Each milestone moves **Awaiting → Ready for CFI confirmation → Payable → Paid**. A confirmed milestone can also be **Needs CFI re-check** (see below).

Sponsor, CFI and student all see the same totals, and they always add up (awarded = ready to pay + on hold + paid + not yet earned):

- **Total awarded**
- **Ready to pay**: confirmed by the CFI, the evidence still qualifies, and not yet paid. This is what the sponsor can pay now.
- **Paid**: payouts the sponsor recorded. A later correction never removes one.
- **Not yet earned**: milestones that aren't confirmed yet.
- **On hold: needs CFI re-check**: confirmed and unpaid, but the evidence needs a re-check. This tile only appears when it's above $0.

## CFI re-check (when a logbook correction breaks confirmed evidence)

A confirmed milestone's evidence is the set of entries the CFI named, plus the snapshot taken at confirmation. On every read, and inside the payout transaction, a single SQL function (`scholarship_evidence_issue`) re-evaluates the milestone rule against the **current** values of those entries:

| kind | still qualifies while… | reason codes when it doesn't |
|---|---|---|
| `cumulative_lessons` | at least N of the named entries still exist with dual > 0 and a valid date inside the award period | `lessons_below_target` (dual set to 0, date moved outside the period, or an entry deleted) |
| `first_solo` | the named entry exists, solo > 0, a valid date inside the period, and dual is not above the confirmed snapshot (more dual time means an instructor was aboard). `first_ever_solo` also needs no earlier solo and no undated solo | `solo_entry_deleted`, `solo_time_removed`, `solo_date_outside_period`, `instructor_aboard`, `earlier_solo_on_record`, `solo_date_missing` |
| `onboarding`, `progress_review` | always (no logbook evidence) | none |

Only date, dual and solo are read. **Routine edits** (remarks, airports, aircraft and so on) never change eligibility or payout status.

- **Sticky.** A trigger on `student_docs` runs in the same transaction as the logbook write. The first time an edit makes a milestone's latest verification stop qualifying, it records one `scholarship_mv_invalidations` row (append-only). From then on the milestone stays **Needs CFI re-check** even if the student reverts the edit. Only the assigned CFI clears it.
- **Re-check.** `POST …/milestones/:mid/recheck` is for the assigned CFI only; anyone else gets 403. It takes the same body as confirm. It writes a **new** append-only verification with `supersedes_id` pointing at the previous one; nothing is updated or deleted. It's accepted only if the evidence named now meets the rule (for example, a replacement qualifying lesson), and first-ever solos need the attestation again. Otherwise the request gets 422 (`not_qualifying`, `attestation_required`, `prior_solo_on_record`, `not_recipient_entry` and so on) and the milestone stays blocked. A re-check with nothing to fix gets 409 `recheck_not_needed`. Confirm on a milestone that needs a re-check gets 409 `needs_cfi_recheck`.
- **Strict order.** A milestone can't be confirmed or re-checked while an earlier one is unconfirmed or needs a re-check (409 `earlier_milestone_pending` / `earlier_milestone_needs_recheck`).
- **Decision: later milestones that are already confirmed keep their own state.** Each milestone is judged only on its own evidence. A later milestone that is already Payable stays Payable and payable unless the same correction also breaks its own evidence. Cumulative milestones often share entries, so one deleted lesson usually flags both. Reasons: the sponsor already accepted each milestone's evidence on its own, and re-blocking unaffected milestones would hold up money for evidence that is still valid. New confirmations wait for the earlier re-check.
- **The CFI and the student** see the reason, the correction history and (CFI only) the re-check form. **The sponsor** sees only the state "Needs CFI re-check" and "No details are shown here."

## Payouts

- **Atomic check.** `recordPayout` locks the award, then the milestone's latest verification (FOR UPDATE), then the recipient's logbook row (FOR SHARE), and re-evaluates the evidence before it inserts, all in one transaction. The database guard (`scholarship_ds_guard`) does the same check again on insert. It refuses a superseded verification (`scholarship_ds_stale_verification`) or evidence that no longer qualifies (`scholarship_ds_needs_recheck`). A logbook edit and a payout therefore serialise on the logbook row. A stale sponsor screen gets 409 `needs_cfi_recheck`. If the payout commits first, the edit lands after it and the milestone is flagged.
- **One payout per milestone.** `milestone_id` is UNIQUE on disbursements. A retry or double-click produces exactly one row, and the others get 409 `already_paid`.
- **Payouts are kept.** If a later correction breaks the evidence behind a **paid** milestone, the payout record stays exactly as it was. The sponsor sees **Paid · Updated after payout** with no details. The student and CFI see **Needs CFI re-check**, and the CFI can re-check. After a re-check the sponsor still sees "Updated after payout".
- **Payment date** must be on or after the CFI's confirmation date (from the latest valid confirmation), and not in the future. Same-day payment is allowed. Earlier dates get 422 `payment_before_confirmation` with `confirmedOn`. **Time zone: America/Denver.** "Today" and the confirmation date are both taken as calendar dates in America/Denver: in the browser and server (`zonedDate` in `terms.js`) and in the database guard (`confirmed_at AT TIME ZONE 'America/Denver'`). For example, a confirmation at 2026-12-02 06:30 UTC is 2026-12-01 in Denver, so 2026-12-01 is accepted. The same rule applies to PR #59 installment payouts.

## Schema (migration `scholarship_002_milestones_payouts`, additive)

`scholarship_001` is untouched. 002 needs 001 and takes advisory lock 727006.

- `scholarship_milestones`: the schedule, written once when the award is issued. Updates and deletes are blocked. It is unique on (award, position). A deferred trigger checks that the amounts sum to the award. An award can never have both a rule and a schedule.
- `scholarship_milestone_verifications`: append-only. Each milestone has one first confirmation (a partial unique index) and then a chain of re-checks (`supersedes_id`, UNIQUE). A milestone's latest row is the one nothing supersedes. A trigger checks that the award is active, that the actor is the assigned CFI, the recipient and payee, that the amount and kind match, and that there are ≥ target distinct entries. Evidence is a v3 snapshot with a salted sha256 commitment.
- `scholarship_disbursements`: append-only. Each row points to **either** a milestone verification **or** a PR #59 installment (never both), and each of those is UNIQUE. A milestone payout also carries `milestone_id` (UNIQUE), so there is one payout per milestone across re-checks. Fields are `status 'paid'`, `funding_source 'usd_manual'`, method (ach/check/wire/other), reference note, payment date, recorded_by (the owning sponsor, enforced by trigger) and paid_at.
- `scholarship_mv_invalidations`: append-only, one row per verification, written by a `student_docs` trigger the first time a correction breaks its evidence (the sticky re-check flag). It stores reason codes only.
- `scholarship_lesson_corrections`: append-only. A trigger on student_docs records an edit or delete of an entry, with old and new values. The student and CFI see the correction; the sponsor does not. A confirmed verification keeps its snapshot, and the student and CFI see "changed after confirmation".
- `scholarship_events` is now append-only too. Verifying and paying write audit events.
- A verified award can't be replaced. A replaced award can never be confirmed or paid, including when a confirm races the replace.

Rollback (`rollbackScholarshipMilestones`) drops only what 002 created. `rollbackScholarship` calls it first. A test covers idempotent up → rollback → re-apply with 001 data intact.

## Routes (all 404 when the flag is off)

- `GET /scholarship/new?schedule=1`: the builder in schedule mode, with a 5-milestone sample preset
- `POST /api/v2/scholarship/awards` with `schedule: [...]`
- `POST /api/v2/scholarship/awards/:id/milestones/:mid/confirm`: assigned CFI only
- `POST /api/v2/scholarship/awards/:id/milestones/:mid/recheck`: assigned CFI only (see CFI re-check)
- `POST /api/v2/scholarship/awards/:id/milestones/:mid/payout`: owning sponsor only
- `POST /api/v2/scholarship/awards/:id/installments/:iid/payout`: PR #59 installment, owning sponsor only

## Privacy

### Sponsor: three dates per milestone, nothing more

For each confirmed milestone, the sponsor's API (\`schedule[].dates\`) and page show **at most three calendar dates**, all in America/Denver (\`sponsorMilestoneDates\` in \`terms.js\`):

| date | definition |
|---|---|
| **Achievement date** | \`cumulative_lessons\`: the date of the **Nth qualifying lesson** in the confirmed evidence (the confirmed entries ordered by date, then id; N = target). \`first_solo\`: the confirmed solo entry's date. \`onboarding\`: the date the student **redeemed the invite**, which is the natural onboarding event (the confirmation date if that isn't recorded). \`progress_review\`: the **confirmation date**, because the review is the CFI's written submission and has no separate event. |
| **CFI verification date** | the date of the **first** CFI confirmation of the milestone. A re-check doesn't change it. |
| **Payment date** | the payment date the sponsor recorded, or "—" until then. |

The achievement date comes from the **latest** verification, so **a CFI re-check can change the achievement date**. That is the most a re-check reveals to the sponsor. It closes the earlier leak where the sponsor could compare the old and new lesson lists.

The sponsor does not get:
- the verification record
- the list of confirmed lessons, or any other lesson dates
- dual or solo times
- lesson counts (live or confirmed)
- the evidence commitment
- CFI or review notes
- corrections or correction history
- entry ids, routes, aircraft or remarks
- re-check reasons or history
- award timestamps such as created or replaced

The sponsor still sees the milestone status (including "Needs CFI re-check" and "Updated after payout", with no details), the amounts and totals, and their own payment record (method and reference). Unconfirmed milestones show no dates.

The sponsor's award JSON leaves out \`createdAt\` and \`replacedAt\`.

**PR #59 single-rule (first-solo) awards follow the same rule.** The sponsor's API (`installment.dates`) and page show the same three dates:
- **Achievement date**: the confirmed solo entry's date.
- **CFI verification date**: the date of the CFI confirmation.
- **Payment date**: the date recorded, or "—" until paid.

The sponsor no longer gets the installment record, the solo time, the entry id, the evidence commitment, attestation details or confirmation timestamps. Status, amounts and the sponsor's own payment record (method and reference) stay. Single-rule awards have no re-check, so their dates don't change. Student and CFI views of single-rule awards are unchanged.

### Paid milestones keep the dates they were paid against

Once a milestone is paid, its disbursement is linked to the verification it was paid against. The sponsor's achievement date and CFI verification date for a paid milestone come from that verification, not from a later re-check. So if a later logbook edit invalidates a paid milestone's evidence, and the assigned CFI re-checks it with a replacement lesson on a different date, the completed payout keeps its **original achievement date, original CFI verification date and original payment date**. The sponsor still sees "Updated after payout".

Internally the append-only verification history keeps both the original confirmation and the re-check. The student and CFI see the latest evidence.

An **unpaid** milestone's achievement date can still change when the assigned CFI re-checks it with different qualifying evidence.

- **Student and CFI**: unchanged. They see everything about the student's own progress, the confirmed lesson list, the CFI feedback and corrections, and the payout status and date only. They don't see the method or reference.

## Walkthrough

```
node scripts/scholarship-walkthrough-sample.mjs --through all_paid   # needs DATABASE_URL to a scratch DB; refuses NODE_ENV=production
```

The steps are: issued, redeemed, onboarding_confirmed, lessons_logged_3, lessons_2_confirmed, onboarding_paid, lessons_logged_9, lessons_5_confirmed, lessons_2_paid, lessons_8_confirmed, review_submitted, all_paid.

## Tests

`test/scholarship-milestones.test.mjs` has 23 tests: 4 pure tests plus 19 against Postgres via `PILOTLOG_TEST_DATABASE_URL`. They cover parsing and validation, ordering, distinct and qualifying lessons, authz (401/403/404), duplicate and concurrent confirms and payouts, payout-before-verify (API and DB), sponsor privacy in the API and HTML, corrections, solo kinds, replacement races, PR #59 installment payout, the walkthrough and migration rollback. The payout fixes add tests for:

- CFI re-check of lessons and of first solo (each invalidation case, sticky after revert, authz, strict order, refused re-checks)
- payouts kept after a correction, routine edits, and a double-click
- the edit-vs-payout race in both orders
- payment-date edges in America/Denver: the day before, the same day and the day after
- paid milestones keep their original three dates after a later edit and a re-check with a replacement lesson on a different date (JSON and HTML), while the append-only history keeps both confirmations; an unpaid milestone's achievement date changes after a re-check
- single-rule awards: the sponsor sees the three dates only, with no solo time, aircraft, airports, remarks, corrections or other logbook details, before and after payout
- sponsor privacy: the three dates are present and correct at every walkthrough step, and unrelated lesson dates (including a seeded non-qualifying lesson with a distinctive date), notes, corrections, entry details and counts are absent from the sponsor JSON and HTML, including while a re-check is needed, after a re-check and on "Updated after payout"

## Open questions

- Strict ordering vs. allowing milestones out of order. It is still strict for Phase 1.
- Later confirmed milestones keep their own state when an earlier one needs a re-check (see above). An alternative is to also hold their payouts.
- "On hold: needs CFI re-check" is its own total, not part of "Not yet earned".
- The re-check flag is sticky. Reverting an edit doesn't restore Payable; only the CFI does.
- After a paid milestone is re-checked, the sponsor keeps seeing "Updated after payout" with no details.
- "Instructor aboard" on a solo entry means more dual time than the CFI confirmed. The logbook has no separate instructor-aboard field.
- PR #59 single-rule installments get the payment-date rule but not the re-check flow (their own correction history from PR #59 is unchanged).
- Account deletion and record retention are still open, as in PR #59.

## Follow-ups (not built)

- **Schedule replacement**: API only, and allowed only before the first confirmation. Today a verified award can't be replaced at all; there is no UI.
- **Student withdrawal**: what happens to unconfirmed milestones, payable-but-unpaid amounts and the invite when a student leaves the program.
