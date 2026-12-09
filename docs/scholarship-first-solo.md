# Scholarship sponsor side: first-solo installment (prototype)

**Status: prototype, draft PR only.** Behind `PILOTLOG_ENABLE_SCHOLARSHIP` (off by default, on only for exactly `true` or `1`). It also needs accounts v2 (`PILOTLOG_ACCOUNTS_V2=true` and `DATABASE_URL`). With the flag off, nothing is mounted, every `/scholarship*` and `/api/v2/scholarship*` path returns 404, and the migration doesn't run, so no tables are created. It's not linked from the nav.

Sample data only: fictional accounts, a fictional school and no tail numbers. **Payable is a recorded state.** Nothing pays, schedules, transfers or notifies anyone. There are no FAA-compliance claims and no Midnight code.

## The flow

1. **Sponsor issues an award.** The sponsor names:
   - one assigned CFI, chosen from accounts with the `cfi` role;
   - the award start and end dates;
   - the payee, a fictional school;
   - the amount;
   - the percentage the milestone earns;
   - **which solo counts** (the rule picker, below).

   The sponsor does **not** name the student. Creating the award returns a **single-use invite code** (below).
2. **Student redeems the invite code** while signed in. That links their account to the award as the recipient.
3. **Installment is computed from the terms.** The installment is `amount_cents × percent_bp / 10000` in integer cents, **rounded half up** to the cent. $5,000 × 20% = $1,000.00; $7,250.50 × 12.5% = 906.3125 → $906.31; a half-cent (for example 0.5¢) rounds up to 1¢. It's never hardcoded. The same pure function (`public/js/scholarship/terms.js`) runs on the server and powers the form's live preview.
4. **Student logs a solo flight** in the normal logbook (`/cockpit/logbook`).
5. **Assigned CFI confirms** from their own signed-in session, on one named entry (and, under the default rule, with a separate first-ever attestation). See "Assigned-CFI check".
6. **Sponsor sees the result.** The flow stops at **Payable**. One milestone per award.

## Rule choice (set when the award is issued)

| Rule key | Shown as | What the server requires |
| --- | --- | --- |
| `first_ever_solo` (**default**) | First-ever solo during the award period | The entry is a solo flight dated inside the period, **and** no other solo flight is dated earlier in the student's logbook, **and** the assigned CFI sends an explicit attestation (`attestFirstEver: true`). |
| `any_solo` | A solo flight during the award period | The entry is a solo flight dated inside the period. No first-ever attestation. |

If the request doesn't name a rule, the rule is `first_ever_solo` (the API and the database column default agree). Any other value is a 400.

**The attestation is separate from the flight.** Under `first_ever_solo` the CFI's request must carry `attestFirstEver: true` (the JSON boolean `true`: `"true"`, `1` and `"yes"` don't count). Without it the server answers **422** (`attestation_required`), writes nothing and the installment stays pending. When it passes, the installment row stores `first_solo_attested_by` (always the session CFI, never a body field) and `first_solo_attested_at`. A database CHECK requires both under `first_ever_solo` and forbids them under `any_solo`. In the UI the CFI sees a checkbox ("I attest that this was <student>'s first-ever solo flight"), and the confirm button stays disabled until it's ticked.

**A prior solo beats the attestation.** If the recipient's logbook shows any solo flight dated before the entry being confirmed (a solo with no usable date counts as earlier, since it can't be shown to be later), the first-ever rule can't be met: the server answers **422** (`prior_solo_on_record`) even with the attestation, the CFI's page offers no confirm button, and the award stays **Awaiting solo flight**. The same student qualifies under `any_solo`. This is deliberate: the CFI can't override an incomplete logbook from inside this prototype (open question for Holland).

## Invite codes (no email lookup)

- The code is 20 characters from a 32-letter alphabet (100 bits), shown as `SCH-XXXXX-XXXXX-XXXXX-XXXXX`. Case, spaces and hyphens are forgiven on input.
- It's **shown once**, in the create response and on the new-award page. Only `sha256("pilotlog-scholarship-invite-v1:" + code)` is stored (`scholarship_invites.code_sha256`). The code never appears in the database, logs or audit events.
- **Single use**, and it expires after 14 days. Redemption locks the invite and award rows, so two students redeeming at once get exactly one winner.
- **One answer for every failure.** Unknown, malformed, already-used, replaced and expired codes all return the same 400 and message, so nothing says whether a code (or an email) belongs to anyone. An account that submits 10 bad codes in an hour gets 429 for the rest of the hour.
- A sponsor or CFI of the award redeeming its code gets 409 and doesn't consume it.
- The sponsor can replace an unredeemed code (`POST /api/v2/scholarship/awards/:id/invite`); the old code stops working. Only one live code per award exists (partial unique index).
- **No endpoint looks an account up by email.** A `recipientEmail` in a request is never read, and a test checks the scholarship code for email lookups. (The operator script below does look up by email, because it runs in an operator's shell, not in a request.)
- Before redemption the recipient is unknown (`recipient_account_id` is NULL), the student can't see the award, and a CFI confirmation gets 409 (`no_recipient`).

## Roles: granted by an operator script (no web UI)

A role is a row in `scholarship_roles(account_id, role)` with role `sponsor` or `cfi`. There is no HTTP route and no admin page for it. An operator runs:

```sh
# dry run (default): says what it would do, writes nothing
DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --email person@example.test --role sponsor
# grant
DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --email person@example.test --role sponsor --apply
# by account id, and revoke
DATABASE_URL=postgres://... node scripts/scholarship-grant-role.mjs --account-id st_<24 hex> --role cfi --revoke --apply
```

- The account must already exist (the person signed in once). It's matched by its verified email identity, or by account id.
- The scholarship tables must exist: start the app once with `PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SCHOLARSHIP=true` so the migration runs.
- Each grant or revoke is recorded in `scholarship_events` (`role_granted` / `role_revoked`), and `scholarship_roles.granted_by` is `operator-script`.
- Exit codes: 0 ok, 1 refused (message printed to stderr: unknown role, unknown email, malformed id, both targets given), 2 usage or no `DATABASE_URL`. Run it against the right database deliberately. It doesn't ask for confirmation beyond `--apply`.
- Display names come from `students.display_name`.

## Sponsor progress view (and what stays private)

The sponsor's award page shows the recipient's display name and three steps:

1. **Awaiting solo flight**
2. **Flight logged, awaiting CFI confirmation**
3. **Payable**

Before the code is redeemed the recipient shows as "Invite code not redeemed yet", still at step 1. The state is computed on the server from the recipient's logbook under the award's rule. For the sponsor it is the **only** logbook-derived fact until confirmation: the sponsor's API and page never contain logbook entries, other flights, airports, remarks or entry ids (a test seeds a logbook with distinctive private content and checks the JSON and HTML at every stage). Under the first-ever rule a student with a prior solo shows to the sponsor as "Awaiting solo flight" (the sponsor isn't told why).

Once confirmed, the sponsor sees only: the qualifying flight's **date and solo time**, which CFI confirmed it and when, whether the first-ever attestation was given (by whom, when), the **amount**, and the **payee**. Not the entry id, and not any other flight.

The student sees the same three steps plus notes (for example, "your logbook already has a solo flight before this award started, so the first-ever rule can't be met"). The assigned CFI sees the flights that satisfy the rule.

## Assigned-CFI check (server side, `store.mjs` `confirmFirstSolo`)

`POST /api/v2/scholarship/awards/:id/confirm` with `{ entryId, ruleId?, attestFirstEver? }`.

- **Who confirms.** The confirmer is `req.accountV2.studentId` from the HttpOnly session cookie. Nothing else is read. Body fields such as `reviewerMidname`, `reviewerRole`, `confirmedBy`, `attestedBy`, `payableCents` or `payeeId` are ignored.
- **Request guards.** 401 when there's no session; 403 for a cross-origin write (the same-origin guard used by all `/api/v2` writes).
- **One transaction:**
  1. `SELECT … FOR UPDATE` on the award. Concurrent confirmations of one award run one at a time.
  2. The session account must equal `scholarship_awards.cfi_account_id`, or 403. The refusal is logged in `scholarship_events`.
  3. The rule must not already have an installment, or 409. The recipient must have redeemed the invite, or 409 (`no_recipient`).
  4. The named entry id must be in the **recipient's** own logbook, or 422.
  5. The entry must be a solo flight inside the period, or 422.
  6. Under `first_ever_solo`: the attestation must be present (422 `attestation_required`) and no earlier solo may be on record (422 `prior_solo_on_record`). Both refusals are logged and write nothing.
  7. The server inserts the `payable` installment. The amount is recomputed from the stored terms. The evidence (including the rule and the attestation) is snapshotted from the server-side entry.
- **Database backstop.** `UNIQUE (rule_id)` makes a second installment impossible even if the code were bypassed. CHECKs keep the confirmer different from the earner, and tie the attestation columns to the rule.

### The legacy attestation handler (`readApi.mjs` `PATCH /attestations/:id`, L3591 at cfb2453)

It still copies `reviewerMidname` and `reviewerRole` from the request body. Since commit 616e615 (2026-11-08), though, `closeLegacyWrites` (L1435, mounted before it) answers **410** to every legacy write, `POST/PATCH /attestations*` included, with accounts on and off. So the handler can't be reached in either mode.

This flow routes around it and does not change it. A test asserts that `PATCH /attestations/:id` is still 410 with scholarship on. If the legacy handler is ever reopened, it needs the same treatment: reviewer = session account, plus an assignment check.

## Data model (migration `scholarship_001_awards`, `pilotlog-cli/src/lib/scholarship/schema.mjs`)

The migration is additive and idempotent, uses advisory-lock key 727006, and is logged in `accounts_migration_log`. It isn't on main, so it was edited in place. `rollbackScholarship()` drops only these seven tables and the migration's log row.

| Table | Purpose |
| --- | --- |
| `scholarship_roles` | `(account_id → students, role sponsor/cfi)`, PK both. Granted by the operator script |
| `scholarship_payees` | Fictional school payees (`py_…`) |
| `scholarship_awards` | Sponsor and CFI account ids; **recipient (NULL until the invite is redeemed)**; payee; title; `amount_cents`; `starts_on`/`ends_on`. CHECKs: positive amount, end ≥ start, distinct parties |
| `scholarship_rules` | `(award_id, milestone_key='first_solo', percent_bp 1..10000, solo_rule)`, UNIQUE per award + milestone. `solo_rule` is `first_ever_solo` (default) or `any_solo` |
| `scholarship_invites` | `code_sha256` (unique), `expires_at`, `revoked_at`, `redeemed_by_account_id`/`redeemed_at`. Partial unique indexes: one live code per award, one redemption per award |
| `scholarship_installments` | Created only on confirmation: `status='payable'`, `payable_cents`, `payee_id`, earner, confirmer, `confirmed_at`, entry id/date/solo tenths, `solo_rule`, `first_solo_attested_by/at`, `evidence` JSONB, `evidence_salt`, `evidence_sha256`, `proof_json` (reserved, always NULL). **UNIQUE (rule_id)** |
| `scholarship_events` | Append-only audit: `award_created`, `invite_redeemed`, `invite_reissued`, `redeem_failed`, `confirm_refused`, `installment_payable`, `role_granted`, `role_revoked` |

**States.** Only `payable` is stored. The other two steps are derived from the recipient's logbook on read, so editing a logbook can't corrupt a stored state.

**Proof-ready shape (no proof code).** The evidence is a canonical JSON document. `evidence_sha256 = sha256(salt ‖ canonical JSON)` is a salted commitment that a later privacy-preserving proof could bind to without revealing the flight. `proof_json` is reserved for that, and nothing writes it.

## Kept separate from Mission Map

Mission Map (`lib/replay/missionMap.mjs`) still marks First Solo complete on any entry with solo > 0. That's deliberately unchanged. The scholarship rules are their own pure functions in `terms.js`. Tests pin Mission Map's source hash at cfb2453 and its First Solo behavior, and check that no scholarship module imports it.

## Local setup

Postgres 16 on localhost. Use `localhost` in the URL: `db.mjs` only disables TLS when it sees `localhost`.

```sh
export DATABASE_URL=postgres://postgres@localhost:5432/pilotlog_dev
export PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SCHOLARSHIP=true
export PILOTLOG_COOKIE_SECURE=false       # plain-http localhost: cookie "pl_sid" instead of "__Host-pl_sid"
node scripts/seed-scholarship-sample.mjs  # migrations + 5 fictional accounts (roles included) + 1 payee; idempotent; refuses NODE_ENV=production
PORT=8788 node pilotlog-cli/src/readApi.mjs
```

The seed script grants the sample sponsor and CFI roles directly (it's a local/dev seed). Real accounts get roles from the operator script above.

| Who | Email (sign in with this) | Display name | Role |
| --- | --- | --- | --- |
| Sponsor | `sponsor.sample@pilotlog.test` | Sample Sponsor Fund | sponsor |
| Student | `student.sample@pilotlog.test` | Demo Student One | none |
| Student with a prior solo (for the rule demo) | `student2.sample@pilotlog.test` | Demo Student Two | none |
| Assigned CFI | `cfi.assigned@pilotlog.test` | Demo CFI A | cfi |
| Non-assigned CFI | `cfi.other@pilotlog.test` | Demo CFI B | cfi |

Payee: **Sample Flight School (fictional)**.

**Sign in as each one.** Open `http://localhost:8788/signin`, enter the email and press the email button. With no Postmark token outside production, the console email provider prints the magic link in the server log as `[email:console] … /api/v2/auth/email/verify?token=…`. Open that link and press **Sign in**. To switch accounts, sign out (nav chip) or use a separate browser profile or private window per account.

## Click-through

**A. Default rule (first-ever solo), Demo Student One**

1. **Sponsor.** `/scholarship` → **New award**. CFI Demo CFI A, dates 2026-11-01 to 2027-04-30, payee Sample Flight School (fictional), amount 5000, percent 20 (preview **$1,000.00**). Leave the rule on **First-ever solo during the award period** (the default). Press **Create award and invite code**. The page shows the code once. Copy it.
2. **Student (Demo Student One).** `/scholarship` → **Redeem an invite code**. Paste the code. The award opens at **Awaiting solo flight**.
3. **Sponsor.** Open the award: recipient "Demo Student One", step 1 of 3 highlighted.
4. **Student.** In `/cockpit/logbook` add a flight dated 2026-12-03 with Solo 1.2. The sponsor's award page now shows **Flight logged, awaiting CFI confirmation** (and nothing else from the logbook).
5. **Non-assigned CFI (Demo CFI B).** The award isn't listed and its URL is 404. A direct confirm POST gets 403.
6. **Assigned CFI (Demo CFI A).** Open the award. The flight is listed, but its button is disabled. Tick **I attest that this was Demo Student One's first-ever solo flight**, then press **Attest and confirm first-ever solo**. The state becomes **Payable**.
7. **Sponsor.** Reopen the award. It shows the flight's date and solo time, Demo CFI A and when, the attestation, **$1,000.00**, and the payee. Status "Payable (recorded, not paid)".

**B. Prior solo (Demo Student Two): pending under first-ever, qualifies under "a solo flight"**

1. Sign in as `student2.sample@pilotlog.test`. Log a solo flight dated 2026-09-15 (before the award) and another dated 2026-12-05.
2. As the sponsor, create an award with the **default** rule; as Demo Student Two redeem the code. The student's page explains that the first-ever rule can't be met and stays **Awaiting solo flight**; the sponsor sees **Awaiting solo flight**. As Demo CFI A, the page offers no confirm button, and a direct POST gets 422 with or without the attestation.
3. As the sponsor, create a second award with **A solo flight during the award period**; Demo Student Two redeems it. The state is **Flight logged, awaiting CFI confirmation**. Demo CFI A confirms the 2026-12-05 flight with no attestation box. It becomes **Payable**.

## Out of scope

Paying, ACH, payout scheduling, invoices or any money movement. Sponsor onboarding and KYC. A role admin UI. More than one milestone per award, or other milestones. Editing or cancelling an award, or revoking a confirmation. Emails or notifications (the invite code is handed over by the sponsor, out of band). Nav entry points. Midnight or any proof generation. FAA-compliance claims of any kind. Changes to Mission Map or to the legacy attestation handler.
