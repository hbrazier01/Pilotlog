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
3. **Installment is computed from the terms.** The installment is `amount_cents × percent_bp / 10000` in integer cents, **rounded half up** to the cent. $5,000 × 20% = $1,000 (shown without the cents; see "Display copy"); $7,250.50 × 12.5% = 906.3125 → $906.31; a half-cent (for example 0.5¢) rounds up to 1¢. It's never hardcoded. The same pure function (`public/js/scholarship/terms.js`) runs on the server and powers the form's live preview.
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

The sponsor's award page shows the recipient's display name and a progress state: three steps, plus three exceptional states:

1. **Awaiting solo flight**
2. **Flight logged, awaiting CFI confirmation**
3. **Payable**

- **Doesn't meet this award's rule** (first-ever rule only, a confirmed conflict; see "Conflict at redemption")
- **Eligibility pending clarification** (first-ever rule only, a solo entry has no date; see "Undated solo entries")
- **Replaced: can't become payable** (see "Replacing an award")

Before the code is redeemed the recipient shows as "Invite code not redeemed yet", still at step 1. The state is computed on the server from the recipient's logbook under the award's rule. For the sponsor it is the **only** logbook-derived fact until confirmation: the sponsor's API and page never contain logbook entries, other flights, airports, remarks or entry ids (a test seeds a logbook with distinctive private content and checks the JSON and HTML at every stage). Under the first-ever rule a student with a solo before the award shows to the sponsor as "Doesn't meet this award's rule" and nothing more: no date, no entry id, no time. When the student corrects the record, the status updates by itself.

Once confirmed, the sponsor sees only: the qualifying flight's **date and solo time**, which CFI confirmed it and when, whether the first-ever attestation was given (by whom, when), the **amount**, and the **payee**. Not the entry id, and not any other flight.

The student sees the same steps plus the conflict panel and correction history when they apply. The assigned CFI sees the flights that satisfy the rule, and the conflict and history when they apply.

## Conflict at redemption, and correcting a record (no CFI override)

Under the **first-ever** rule, a student whose logbook already has a solo flight dated before the award starts can't have that award become payable on a later solo. There is deliberately **no CFI override**:

- If the earlier solo was **logged in error**, the student corrects (or deletes) that entry. Eligibility re-checks itself on every read, so nothing is stored that could go stale.
- If it was **genuine**, only a separately issued "a solo flight during the award period" award can count a later solo. The sponsor does that by replacing the award (next section).

**What each person sees**

| Who | When | What |
| --- | --- | --- |
| Student | At redemption (the redeem response carries `conflict[]`, and the page shows it instead of redirecting) | Which entry needs review: its **date and solo time**, a **Review entry** link (`/scholarship/entries/:id`, the student's own entry only) and an **Open in logbook** link (`/cockpit/logbook#entry-:id`) |
| Student | On the award page, while it lasts | The same panel, with the status "Doesn't meet this award's rule" |
| Sponsor | Always | The recipient's name and the status **"Doesn't meet this award's rule"**. No flight, no date, no entry id, no correction history. The page says the recipient has been asked to review their record |
| Assigned CFI | On the award page | The conflicting entries (date and solo time), the correction history, no confirm button, and an explicit "there is no override" note. A direct confirm POST gets 422 `prior_solo_on_record` |

**Correcting.** The review page has a small form (date, solo, dual) that PUTs the existing `/api/cockpit/entries/:id` route, so the correction goes through the normal logbook write path. When it resolves the conflict, the sponsor's status moves to "Flight logged, awaiting CFI confirmation" (or "Awaiting solo flight") on the next read, and the CFI attests through the normal flow (first-ever attestation still required). Moving a prior solo's date inside the award period also resolves it (it is then the qualifying flight, not an earlier one).

**Append-only correction history** (`scholarship_entry_corrections`). A trigger on `student_docs` (the table every logbook write lands in: edit, delete, import undo) writes one row per changed solo-relevant entry, in the same transaction: entry id, **old date and solo time, new date and solo time** (or `delete`), **who** (the student account that owns the logbook, since only the owner writes it) and **when**. Only id, date and solo time are copied, never remarks, airports or aircraft. Edits that don't touch date or solo time, and brand-new entries, aren't corrections. `UPDATE`, `DELETE` and `TRUNCATE` on the table are refused by trigger. The student and the assigned CFI see the history for entries changed since the award was issued; the sponsor never does.

**Who sees the old and new values.** The assigned CFI does (they are attesting "first-ever", so they need to know the record was changed, and from what to what), and so does the student. The sponsor never does: not in the API, the award page or the hub (tests assert both sides).

**Once confirmed, the confirmation is the record.** A payable award doesn't flip back when the logbook changes later.

## Undated solo entries: pending clarification (first-ever rule)

An undated solo is **not** treated as "earlier" any more (that was v3's conservative guess). If a solo entry has no usable date, the first-ever rule can't tell whether it came before the award starts, so eligibility is **pending clarification** until the student adds the date. It never blocks an any-solo award, which only needs a dated flight in the period.

| Who | What they see |
| --- | --- |
| Student | At redemption (`undated[]` in the redeem response, shown instead of a redirect) and on the award page: which entry has no date (solo time, entry id) with an **Add the date** link to the review page, and a note that confirmation is paused |
| Assigned CFI | `Eligibility pending clarification`, a note and the entry (solo time, no date). **No confirm button.** A direct confirm POST gets **422 `solo_date_missing`**, a different code from `prior_solo_on_record` |
| Sponsor | **"Eligibility pending clarification"**, with the recipient's name and nothing else: no entry, no id, no solo time, no history |

**When the student adds the date** (the same review page, same `PUT /api/cockpit/entries/:id`, same append-only history row: old date none, new date), the state is re-derived on the next read:
- a date **before** the award starts is now a **confirmed conflict** ("Doesn't meet this award's rule", the sponsor line from now on), handled as in the previous section;
- a date **inside the award period**, when it is the only solo, is **eligible**: the CFI attests as usual (first-ever attestation required) and the award reaches Payable.

**Precedence.** A confirmed dated conflict outranks an undated entry (the award can't be met whatever the undated entry turns out to be). The student is still shown both lists. Once the conflict is corrected, the state falls back to "pending clarification" until the date is added.

**Where undated entries come from.** The logbook API requires a date on create, so undated solos come from imports or old records. Tests write one straight into the logbook document.

**Progress bar: two distinct warning states, no inline styles.** Step 1 carries a class and a text tag:
- `Needs clarification`: orange (`li.now.clarify`, `data-flag="clarify"`), with the sponsor line "Eligibility pending clarification";
- `Doesn't meet the rule`: red (`li.now.stop`, `data-flag="stop"`), with the sponsor line "Doesn't meet this award's rule".

The badge and the notes use the same two colours. All of it is classes in the registered external stylesheet (`/cockpit/assets/scholarship.css`); the pages have no inline script, style or handlers. (This also fixes v3's step 1 not showing in red: the old rule lost to `li.now` on source order, and the new ones are more specific.) Also fixed: `hidden` panels (e.g. the redeem form after a conflict) were overridden by `display:grid`, so the form and the typed code stayed visible; `.sc-wrap [hidden]` now wins, and the redeem page also clears the code field.

## Replacing an award (the rule is locked at issuance)

A sponsor can't edit an award's rule (or any term). To change it, the sponsor **replaces** the award (`POST /api/v2/scholarship/awards/:id/replace`, or the **Replace this award** panel on the award page). In one transaction, under a row lock on the original:

1. A **replacement award** is created with the original's terms and rule (the sponsor may override the rule in the request).
2. The **original is kept, never deleted**: `status = 'replaced'`, `replaced_by_award_id`, `replaced_at`; the replacement carries `replaces_award_id`. Both ends are shown as links.
3. Events are recorded on both: `award_replaced` and `award_issued_as_replacement`.
4. The original's live invite code, if any, is revoked.

**Only the replacement can ever become payable.** A replaced award shows "Replaced: can't become payable", with no confirm button; a confirm on it returns **409 `award_replaced`** ("this award was replaced by another award and can no longer be confirmed") plus the replacement's id. Replacing an award that is already replaced (409 `already_replaced`) or already payable (409 `already_payable`) is refused. **Replacing a Payable award stays refused** (decision confirmed): a recorded payable state is never undone.

**Enforced in the database, not just app code**
- Confirm and replace both take `SELECT … FOR UPDATE` on the award row, so they run one at a time.
- A `BEFORE INSERT` trigger on `scholarship_installments` takes `FOR SHARE` on the award row and refuses (check_violation, `scholarship_award_not_active`) unless it is `active`. A raw insert that bypasses the app can't make a replaced award payable, and a concurrent replace waits for an in-flight insert (and the reverse).
- A `BEFORE UPDATE` trigger on `scholarship_awards` refuses un-replacing, and refuses replacing an award that already has an installment.
- Awards can't be deleted (trigger). A CHECK ties `status`, `replaced_by_award_id` and `replaced_at` together; partial unique indexes allow one replacement per award and one original per replacement.
- Tests cover all of it, including concurrent confirms racing a replace through the app and two raw database connections in both orders.

**Carry-over (decision).**
- **Recipient already redeemed:** the replacement keeps the **same recipient**, no new code. (They already proved they hold the account; making them redeem again would add a step and a failure mode.) The CFI, payee and period are copied too.
- **Not redeemed yet:** the original's code is revoked and the replacement gets a **fresh single-use 14-day code**, shown once to the sponsor.
- The replacement's conflict check runs against the replacement's rule. So a student with a genuine prior solo who was in conflict on a first-ever award is not in conflict on its any-solo replacement.

## Display copy: the "First-solo milestone" card and its amount

On the award page, in the student, assigned-CFI and sponsor views alike:

- The card that used to be headed "Progress · Completed first solo" is now headed **First-solo milestone**. (The page stylesheet shows card headings in capitals, so it appears as "FIRST-SOLO MILESTONE".)
- **Before the CFI confirms** (any state: awaiting solo flight, awaiting CFI confirmation, conflict, pending clarification) the big amount is labelled **Potential installment**.
- **After the CFI confirms** the big amount reads **"<amount> payable"**, for example **$1,000 payable**. The amount is the installment computed from the award's terms, formatted from integer cents.
- A **replaced** award shows the amount struck through, with neither label, because it can never become payable.

**Money format (decision).** Whole-dollar amounts are shown without the cents ($1,000, $5,000, $875); any amount with cents keeps them ($906.31). One formatter, `formatMoney` in `public/js/scholarship/terms.js`, is used for every displayed dollar figure in the scholarship pages (award amount, installment, hub list, new-award preview, evidence rows), so the two cases are consistent. The two-decimal `formatCents` is unchanged for anything else.

## Rule wording

The award page's **Rule** line (in the student, assigned-CFI and sponsor views) and the new-award form show the rule as one full sentence that matches the option the sponsor picked and uses the sponsor's configured percentage, never a hardcoded 20:

- First-ever solo: "The student's first-ever solo during the award period earns {pct}%."
- Any solo: "A solo flight during the award period earns {pct}%."

The percentage is formatted naturally (20, 12.5, 12.25; no trailing ".0"). On the new-award form the percent field is labelled "Percent of the award (%)" (it no longer names one rule), and the sentence under the rule picker follows the selected option and the typed percentage (updated by the external script; the server renders the default sentence). One pure function, `ruleSentence` in `public/js/scholarship/terms.js`, builds it for both places.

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

The migration is additive and idempotent, uses advisory-lock key 727006, and is logged in `accounts_migration_log`. It isn't on main, so it was edited in place. `rollbackScholarship()` drops only these eight tables, the trigger it adds on `student_docs`, the migration's functions and the migration's log row; `student_docs` itself is untouched.

| Table | Purpose |
| --- | --- |
| `scholarship_roles` | `(account_id → students, role sponsor/cfi)`, PK both. Granted by the operator script |
| `scholarship_payees` | Fictional school payees (`py_…`) |
| `scholarship_awards` | Sponsor and CFI account ids; **recipient (NULL until the invite is redeemed)**; payee; title; `amount_cents`; `starts_on`/`ends_on`; `status` (`active`/`replaced`), `replaced_by_award_id`, `replaced_at`, `replaces_award_id`. CHECKs: positive amount, end ≥ start, distinct parties, replaced columns agree. Never deleted (trigger) |
| `scholarship_rules` | `(award_id, milestone_key='first_solo', percent_bp 1..10000, solo_rule)`, UNIQUE per award + milestone. `solo_rule` is `first_ever_solo` (default) or `any_solo` |
| `scholarship_invites` | `code_sha256` (unique), `expires_at`, `revoked_at`, `redeemed_by_account_id`/`redeemed_at`. Partial unique indexes: one live code per award, one redemption per award |
| `scholarship_installments` | Created only on confirmation: `status='payable'`, `payable_cents`, `payee_id`, earner, confirmer, `confirmed_at`, entry id/date/solo tenths, `solo_rule`, `first_solo_attested_by/at`, `evidence` JSONB, `evidence_salt`, `evidence_sha256`, `proof_json` (reserved, always NULL). **UNIQUE (rule_id)** |
| `scholarship_entry_corrections` | Append-only history of edits and deletions of solo-relevant logbook entries (old and new date and solo tenths, who, when). Written by a trigger on `student_docs` |
| `scholarship_events` | Append-only audit: `award_created`, `award_replaced`, `award_issued_as_replacement`, `invite_redeemed`, `invite_reissued`, `redeem_failed`, `confirm_refused`, `installment_payable`, `role_granted`, `role_revoked` |

**States.** Only `payable` (an installment row) and `replaced` (an award status) are stored. The other states, including the conflict, are derived from the recipient's logbook on every read, so editing a logbook can't leave a stale state behind.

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

1. **Sponsor.** `/scholarship` → **New award**. CFI Demo CFI A, dates 2026-11-01 to 2027-04-30, payee Sample Flight School (fictional), amount 5000, percent 20 (preview **$1,000**). Leave the rule on **First-ever solo during the award period** (the default). Press **Create award and invite code**. The page shows the code once. Copy it.
2. **Student (Demo Student One).** `/scholarship` → **Redeem an invite code**. Paste the code. The award opens at **Awaiting solo flight**.
3. **Sponsor.** Open the award: recipient "Demo Student One", step 1 of 3 highlighted.
4. **Student.** In `/cockpit/logbook` add a flight dated 2026-12-03 with Solo 1.2. The sponsor's award page now shows **Flight logged, awaiting CFI confirmation** (and nothing else from the logbook).
5. **Non-assigned CFI (Demo CFI B).** The award isn't listed and its URL is 404. A direct confirm POST gets 403.
6. **Assigned CFI (Demo CFI A).** Open the award. The flight is listed, but its button is disabled. Tick **I attest that this was Demo Student One's first-ever solo flight**, then press **Attest and confirm first-ever solo**. The state becomes **Payable**.
7. **Sponsor.** Reopen the award. It shows the flight's date and solo time, Demo CFI A and when, the attestation, **$1,000 payable**, and the payee. Status "Payable (recorded, not paid)".

**B. Prior solo (Demo Student Two): conflict under first-ever, qualifies under "a solo flight"**

1. Sign in as `student2.sample@pilotlog.test`. Log a solo flight dated 2026-09-15 (before the award) and another dated 2026-12-05.
2. As the sponsor, create an award with the **default** rule; as Demo Student Two redeem the code. Redemption stops on a panel naming the 2026-09-15 entry (date and solo time, with **Review entry**); the award page shows the same, and the sponsor sees only **Doesn't meet this award's rule**. As Demo CFI A, the page offers no confirm button, and a direct POST gets 422 with or without the attestation.
3. As the sponsor, create a second award with **A solo flight during the award period**; Demo Student Two redeems it. The state is **Flight logged, awaiting CFI confirmation**. Demo CFI A confirms the 2026-12-05 flight with no attestation box. It becomes **Payable**.

**C. Conflict, then correction (Demo Student Two)**

1. Continue from B step 2 (before creating the second award). As Demo Student Two, press **Review entry** next to the 2026-09-15 solo. Change **Solo hours** to 0 and **Dual hours** to 1.0 (it was a dual flight logged in error) and press **Save correction**.
2. The award page now shows **Flight logged, awaiting CFI confirmation**, and a **Logbook correction history** panel (2026-09-15, solo 1.0 h → 2026-09-15, solo 0.0 h, who, when). The sponsor's status has moved too and shows none of it.
3. As Demo CFI A: the history is visible, the flight is listed, and attesting and confirming works as in A. The award becomes **Payable**.
4. If the 2026-09-15 solo had been genuine, there is no override: the sponsor replaces the award (D).

**D. Replace an award**

1. As the sponsor, open an award (redeemed or not) that isn't payable and use **Replace this award**, pick the other rule, press **Replace this award**. If the recipient had redeemed, the replacement already has them; otherwise the new code is shown once.
2. Open the original: it shows **Replaced: can't become payable**, links to the replacement and has no confirm button. As the assigned CFI, a direct confirm POST on it gets 409 `award_replaced`.
3. Open the replacement: it says what it replaces, and works through the normal flow to **Payable**.

**E. Undated solo entry (Demo Student Two; the entry is written straight into the logbook, since the UI requires a date)**

1. Give Demo Student Two a solo entry with no date (the test helper does this; an import or old record can too) and a dated flight on 2026-12-05. Redeem a first-ever award. Redemption stops on a panel naming the undated entry, with **Add the date**.
2. The award page shows **Eligibility pending clarification** and the orange **Needs clarification** tag on step 1. Demo CFI A sees the note and no confirm button (a direct POST gets 422 `solo_date_missing`). The sponsor sees only **Eligibility pending clarification**.
3. **Add a date before the award** (2026-09-15): the status becomes **Doesn't meet this award's rule** (red tag), the correction history shows no date → 2026-09-15 to the student and CFI only, and the CFI is refused with `prior_solo_on_record`.
4. **Or add a date inside the award period** (when it's the only solo): the state becomes **Flight logged, awaiting CFI confirmation**, the CFI attests and confirms, and it reaches **Payable**.

## Follow-up (not built): account deletion and record retention

**Must be decided before any real recipient data is used.** Awards (never deleted, by trigger), their events, installments, invites and the correction history all reference accounts by foreign key, so deleting a student or sponsor account that has scholarship rows is blocked today. Open questions: what a recipient's deletion request does to awards, installments and the append-only history (anonymise, retain for a period, or refuse while an award is open); how long audit and correction rows are kept; and what a sponsor still sees about a deleted recipient. Nothing here is decided, and the prototype runs on fictional data only.

## Out of scope

Paying, ACH, payout scheduling, invoices or any money movement. Sponsor onboarding and KYC. A role admin UI. More than one milestone per award, or other milestones. Editing an award in place (replace it instead), cancelling an award, revoking a confirmation, or a CFI override of the first-ever rule (deliberately not offered). Emails or notifications (the invite code is handed over by the sponsor, out of band). Nav entry points. Midnight or any proof generation. FAA-compliance claims of any kind. Changes to Mission Map or to the legacy attestation handler.
