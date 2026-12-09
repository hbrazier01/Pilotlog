# Scholarship sponsor side: first-solo installment (prototype)

**Status: prototype, draft PR only.** Behind `PILOTLOG_ENABLE_SCHOLARSHIP` (off by default, on only for exactly `true` or `1`). It also needs accounts v2 (`PILOTLOG_ACCOUNTS_V2=true` and `DATABASE_URL`). With the flag off, nothing is mounted, every `/scholarship*` and `/api/v2/scholarship*` path returns 404, and the migration doesn't run, so no tables are created. It's not linked from the nav.

Sample data only: fictional accounts, a fictional school and no tail numbers. **Payable is a recorded state.** Nothing pays, schedules, transfers or notifies anyone. There are no FAA-compliance claims and no Midnight code.

## The flow

1. **Sponsor creates an award.** The sponsor names:
   - the recipient, by the email on their PilotLog account;
   - one assigned CFI, chosen from accounts with the `cfi` role;
   - the award start and end dates;
   - the payee, a fictional school;
   - the amount;
   - the rule "completed first solo earns N%".
2. **Installment is computed from the terms.** The installment is `amount_cents × percent_bp / 10000` in integer cents, rounded half up. $5,000 × 20% = $1,000.00. It's never hardcoded. The same pure function (`public/js/scholarship/terms.js`) runs on the server and powers the form's live preview.
3. **Student logs a solo flight.** The student adds the flight in the normal logbook (`/cockpit/logbook`). If an entry has solo time above 0 and a date inside the award period, the student's view shows **Awaiting CFI confirmation**. A solo flight dated outside the period leaves it **Pending**.
4. **Assigned CFI confirms.** The CFI confirms from their own signed-in session, on one named entry. See "Assigned-CFI check" below.
5. **Sponsor sees the result.** The sponsor's view shows:
   - who earned the installment;
   - the evidence: entry id, flight date and solo time, captured at confirmation;
   - which CFI confirmed it and when;
   - the payable amount and the payee.

   The flow stops at **Payable**.

## Accounts and roles

Every party is an existing accounts v2 account (a `students` row with an email identity), signed in with the existing magic link or passkey. That covers the sponsor, the student and both CFIs. The minimal addition is `scholarship_roles(account_id, role)`, with role `sponsor` or `cfi`.

- Only a sponsor can create awards.
- Only an account with the `cfi` role can be assigned.
- No public route grants a role. The seed script, or an operator, does.

Display names come from `students.display_name`.

## Assigned-CFI check (server side, `store.mjs` `confirmFirstSolo`)

`POST /api/v2/scholarship/awards/:id/confirm` with `{ entryId, ruleId? }`.

- **Who confirms.** The confirmer is `req.accountV2.studentId` from the HttpOnly session cookie. Nothing else is read. Body fields such as `reviewerMidname`, `reviewerRole`, `confirmedBy`, `payableCents` or `payeeId` are ignored.
- **Request guards.** The request is rejected with 401 when there's no session, and with 403 for a cross-origin write (the same-origin guard used by all `/api/v2` writes).
- **One transaction.** The confirmation runs as one transaction:
  1. `SELECT … FOR UPDATE` on the award. Concurrent confirmations of one award run one at a time.
  2. The session account must equal `scholarship_awards.cfi_account_id`, or the request gets 403. The refusal is logged in `scholarship_events`.
  3. The named entry id must be in the **recipient's** own logbook (`student_docs` kind `entries`), or the request gets 422.
  4. The entry must qualify under the rule: solo above 0 and a date inside `[starts_on, ends_on]`. Otherwise the request gets 422.
  5. The rule must not already have an installment, or the request gets 409.
  6. The server inserts the `payable` installment. The amount is recomputed from the stored terms. The evidence is snapshotted from the server-side entry.
- **Database backstop.** `UNIQUE (rule_id)` on `scholarship_installments` makes a second row impossible even if the code were bypassed. A CHECK keeps the confirming account different from the student who earned it.

### The legacy attestation handler (`readApi.mjs` `PATCH /attestations/:id`, L3591 at cfb2453)

It still copies `reviewerMidname` and `reviewerRole` from the request body. Since commit 616e615 (2026-11-08), though, `closeLegacyWrites` (L1435, mounted before it) answers **410** to every legacy write, `POST/PATCH /attestations*` included, with accounts on and off. So the handler can't be reached in either mode.

This flow routes around it and does not change it. The scholarship confirmation is a separate, session-authenticated route. A test asserts that `PATCH /attestations/:id` is still 410 with scholarship on. If the legacy handler is ever reopened, it needs the same treatment: reviewer = session account, plus an assignment check.

## Data model (migration `scholarship_001_awards`, `pilotlog-cli/src/lib/scholarship/schema.mjs`)

The migration is additive and idempotent, uses advisory-lock key 727006, and is logged in `accounts_migration_log`. `rollbackScholarship()` drops only these six tables and the migration's log row.

| Table | Purpose |
| --- | --- |
| `scholarship_roles` | `(account_id → students, role sponsor/cfi)`, PK both |
| `scholarship_payees` | Fictional school payees (`py_…`) |
| `scholarship_awards` | Sponsor, recipient and CFI account ids; payee; title; `amount_cents`; `starts_on`/`ends_on` DATEs. CHECKs: positive amount, end ≥ start, three distinct parties |
| `scholarship_rules` | `(award_id, milestone_key='first_solo', percent_bp 1..10000)`, UNIQUE per award + milestone |
| `scholarship_installments` | Created only on confirmation. Fields: `status='payable'`, `payable_cents`, `payee_id`, `earned_by`, `confirmed_by`, `confirmed_at`, `entry_id`/`entry_date`/`entry_solo_tenths`, `evidence` JSONB, `evidence_salt`, `evidence_sha256`, `proof_json` (reserved, always NULL). **UNIQUE (rule_id)** |
| `scholarship_events` | Append-only audit: `award_created`, `confirm_refused`, `installment_payable` |

**Installment states.** Only `payable` is stored. `pending` and `awaiting_cfi` are derived from the recipient's logbook on read, so editing a logbook can't corrupt a stored state.

**Proof-ready shape (no proof code).** The evidence is a canonical JSON document. `evidence_sha256 = sha256(salt ‖ canonical JSON)` is a salted commitment that a later privacy-preserving proof could bind to without revealing the flight. `proof_json` is reserved for that, and nothing writes it.

## Kept separate from Mission Map

Mission Map (`lib/replay/missionMap.mjs`) still marks First Solo complete on any entry with solo > 0. That's deliberately unchanged. The scholarship rule is its own pure function: `entryQualifies` checks the date window and needs a CFI confirmation. Tests pin Mission Map's source hash at cfb2453 and its First Solo behavior, and check that no scholarship module imports it.

## Local setup

Postgres 16 on localhost. Use `localhost` in the URL: `db.mjs` only disables TLS when it sees `localhost`.

```sh
export DATABASE_URL=postgres://postgres@localhost:5432/pilotlog_dev
export PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SCHOLARSHIP=true
export PILOTLOG_COOKIE_SECURE=false       # plain-http localhost: cookie "pl_sid" instead of "__Host-pl_sid"
node scripts/seed-scholarship-sample.mjs  # migrations + 4 fictional accounts + 1 payee (idempotent; refuses NODE_ENV=production)
PORT=8788 node pilotlog-cli/src/readApi.mjs
```

Sample accounts (all fictional, `.test` addresses):

| Who | Email | Display name | Role |
| --- | --- | --- | --- |
| Sponsor | `sponsor.sample@pilotlog.test` | Sample Sponsor Fund | sponsor |
| Student (recipient) | `student.sample@pilotlog.test` | Demo Student One | none |
| Assigned CFI | `cfi.assigned@pilotlog.test` | Demo CFI A | cfi |
| Non-assigned CFI | `cfi.other@pilotlog.test` | Demo CFI B | cfi |

Payee: **Sample Flight School (fictional)**.

**Sign in as each one.** Open `http://localhost:8788/signin`, enter the email and press the email button. With no Postmark token outside production, the console email provider prints the magic link in the server log as `[email:console] … /api/v2/auth/email/verify?token=…`. Open that link and press **Sign in**. To switch accounts, sign out (nav chip) or use a separate browser profile or private window per account.

## Click-through

1. **Sponsor.** Open `/scholarship` → **New award**.
   - Recipient: `student.sample@pilotlog.test`
   - CFI: Demo CFI A
   - Dates: 2026-11-01 to 2027-04-30
   - Payee: Sample Flight School (fictional)
   - Amount: 5000, percent: 20. The preview shows **$1,000.00**.

   Press **Create award**. The award page shows "Not payable yet: awaiting the assigned CFI".
2. **Student.** Open `/scholarship` and the award. It shows **Pending**.
   - Go to `/cockpit/logbook` and add a flight dated inside the period with Solo = 1.2.
   - Back on the award, it shows **Awaiting CFI confirmation**.
   - Optional: a solo flight dated before 2026-11-01 keeps it Pending.
3. **Non-assigned CFI (Demo CFI B).** The award doesn't appear on `/scholarship`, and its URL returns 404. A direct POST to the confirm API returns 403.
4. **Assigned CFI (Demo CFI A).** Open `/scholarship` and the award. The qualifying flight is listed with its date, solo time and entry id. Press **Confirm first solo**. The state becomes **Payable**, with the evidence.
5. **Sponsor.** Reopen the award. It shows:
   - Earned by: Demo Student One
   - Entry id, date and solo time
   - Confirmed by: Demo CFI A, with the time
   - Payable amount: $1,000.00
   - Payee: Sample Flight School (fictional)
   - Status: "Payable (recorded, not paid)"

## Out of scope

Paying, ACH, payout scheduling, invoices or any money movement. Sponsor onboarding and KYC. Role self-service or admin UI. More than one milestone per award, or other milestones. Editing or cancelling an award. Revoking a confirmation. Emails or notifications. Nav entry points. Midnight or any proof generation. FAA-compliance claims of any kind. Changes to Mission Map or to the legacy attestation handler.
