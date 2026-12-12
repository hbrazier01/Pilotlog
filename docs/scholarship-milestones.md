# Scholarship Phase 1: milestone schedules and manual payouts

**Prototype.** This is behind `PILOTLOG_ENABLE_SCHOLARSHIP` (off in production) and accounts v2. When the flag is off, every route below returns 404. It uses fictional sample data only. No money moves inside PilotLog. "Paid" is a record the sponsor writes after paying the school outside PilotLog. Nothing here is an FAA-compliance claim.

This builds on the PR #59 single first-solo award (see `scholarship-first-solo.md`). That flow is unchanged.

## What a sponsor can award

An award is now either:

- **Single first-solo milestone**: the PR #59 award, one installment for a percentage of the award, or
- **Milestone schedule**: 1 to 12 ordered milestones. Each has its own whole-cent amount, and the amounts must add up to the award exactly.

Milestone kinds:

| kind | confirmed by the assigned CFI when… | evidence shared with the sponsor |
|---|---|---|
| `onboarding` | the student is onboarded (CFI notes, attestation) | state + confirmation date |
| `cumulative_lessons` (target N) | the CFI selects ≥ N **distinct** recipient logbook entries with dual > 0 inside the award period | the selected entries' dates and dual time only |
| `progress_review` | the CFI submits written feedback (required, max 2000 chars) | state + date; **the feedback goes to the student only** |
| `first_solo` (rule `first_ever_solo` / `any_solo`) | same rules and attestation as PR #59 | date + solo time |

Lesson targets must increase strictly across the schedule. Milestones confirm **in order**: a later one returns 409 `earlier_milestone_pending` until the one before it is confirmed.

Sample schedule ($1,000): Onboarding $100 · 2 dual lessons $200 · 5 dual lessons $250 · 8 dual lessons $250 · CFI progress review $200.

## States and running totals

Each milestone moves **Awaiting → Ready for CFI confirmation → Payable → Paid**. Sponsor, CFI and student all see four totals:

- **Total awarded**
- **Payable (awaiting payout)**: verified and not yet paid
- **Paid**
- **Remaining (not yet earned)**: awarded − payable − paid

## Schema (migration `scholarship_002_milestones_payouts`, additive)

`scholarship_001` is untouched. 002 needs 001 and takes advisory lock 727006.

- `scholarship_milestones`: the schedule, written once when the award is issued. Updates and deletes are blocked. It is unique on (award, position). A deferred trigger checks that the amounts sum to the award. An award can never have both a rule and a schedule.
- `scholarship_milestone_verifications`: append-only, with UNIQUE milestone_id. A trigger checks that the award is active, that the actor is the assigned CFI, the recipient and payee, that the amount and kind match, and that there are ≥ target distinct entries. Evidence is a v3 snapshot with a salted sha256 commitment.
- `scholarship_disbursements`: append-only. Each row points to **either** a milestone verification **or** a PR #59 installment (never both), and each of those is UNIQUE. Fields are `status 'paid'`, `funding_source 'usd_manual'`, method (ach/check/wire/other), reference note, payment date, recorded_by (the owning sponsor, enforced by trigger) and paid_at.
- `scholarship_lesson_corrections`: append-only. A trigger on student_docs records an edit or delete of an entry, with old and new values. The student and CFI see the correction; the sponsor does not. A confirmed verification keeps its snapshot, and the student and CFI see "changed after confirmation".
- `scholarship_events` is now append-only too. Verifying and paying write audit events.
- A verified award can't be replaced. A replaced award can never be confirmed or paid, including when a confirm races the replace.

Rollback (`rollbackScholarshipMilestones`) drops only what 002 created. `rollbackScholarship` calls it first. A test covers idempotent up → rollback → re-apply with 001 data intact.

## Routes (all 404 when the flag is off)

- `GET /scholarship/new?schedule=1`: the builder in schedule mode, with a 5-milestone sample preset
- `POST /api/v2/scholarship/awards` with `schedule: [...]`
- `POST /api/v2/scholarship/awards/:id/milestones/:mid/confirm`: assigned CFI only
- `POST /api/v2/scholarship/awards/:id/milestones/:mid/payout`: owning sponsor only
- `POST /api/v2/scholarship/awards/:id/installments/:iid/payout`: PR #59 installment, owning sponsor only

## Privacy

- **Sponsor**: per-milestone state, confirmation dates and amounts, the confirmed entries' date and dual time, plus their own payout records (method and reference). They never see live lesson counts, entry ids, airports, aircraft, remarks, unconfirmed flights, review feedback or correction history.
- **Student and CFI**: everything about the student's own progress, the CFI feedback and corrections, and the payout status and date only. They don't see the method or reference.

## Walkthrough

```
node scripts/scholarship-walkthrough-sample.mjs --through all_paid   # needs DATABASE_URL to a scratch DB; refuses NODE_ENV=production
```

The steps are: issued, redeemed, onboarding_confirmed, lessons_logged_3, lessons_2_confirmed, onboarding_paid, lessons_logged_9, lessons_5_confirmed, lessons_2_paid, lessons_8_confirmed, review_submitted, all_paid.

## Tests

`test/scholarship-milestones.test.mjs` has 16 tests: 3 pure tests plus 13 against Postgres via `PILOTLOG_TEST_DATABASE_URL`. They cover parsing and validation, ordering, distinct and qualifying lessons, authz (401/403/404), duplicate and concurrent confirms and payouts, payout-before-verify (API and DB), sponsor privacy in the API and HTML, corrections, solo kinds, replacement races, PR #59 installment payout, the walkthrough, and migration rollback.

## Open questions

- Strict ordering vs. allowing milestones out of order.
- Whether a payment date earlier than the verification date should be refused (it is currently allowed).
- A correction after confirmation flags the milestone but doesn't revoke it.
- Schedule awards can be replaced through the API only (no UI yet).
- Account deletion and record retention are still open, as in PR #59.
