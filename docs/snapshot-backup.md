# Tamper-evident logbook backup (ForeFlight snapshots + Midnight anchor)

Status: **prototype, off by default.** Two flags, both default off:

| Flag | Effect when on |
|---|---|
| `PILOTLOG_ENABLE_SNAPSHOT_BACKUP` | After every saved import (and every undo that removes rows) the pilot's whole logbook is snapshotted; the Backups pages and APIs are mounted. Needs accounts v2 + Postgres. |
| `PILOTLOG_ENABLE_MIDNIGHT_ANCHOR` | Also queue each snapshot's fingerprint for anchoring on a Midnight **test** network. Ignored unless the snapshot flag is on. |

With the snapshot flag off nothing is migrated or mounted, every `/backups` and `/api/v2/backups` path is a 404, and the
import / undo responses are byte-for-byte what they were.

**Wording.** This is a *tamper-evident backup*: it shows whether a saved copy of the logbook has changed since it was saved.
It is not an FAA record, does not replace the pilot's signed logbook, and does not make any entry legally valid.

## Where things live (audit)

| What | Where |
|---|---|
| ForeFlight / CSV import (parse, plan, commit) | `pilotlog-cli/src/lib/logbook-import/{parse,plan,service}.mjs`, page `importPage.mjs`, client `public/js/logbook-import/import.js` |
| Import + undo HTTP routes (accounts v2) | `pilotlog-cli/src/lib/accounts/studentRoutes.mjs` (`POST /api/cockpit/entries/import`, `.../import/undo`) |
| Undo logic (removes a batch's unsigned csv-import rows, idempotent) | `pilotlog-cli/src/lib/logbook-import/undo.mjs` |
| Logbook storage | `student_docs` (`student_id`, `kind = 'entries'`, `doc` JSONB array) — `accounts/schemaV2.mjs`, `studentStore.mjs` |
| Hash-anchoring contract reused here | `compact/contracts/airlog/src/airlog.compact` — `anchorEntry(recordHash: Bytes<32>, anchoredAt: Uint<64>)` |
| Older anchoring code (not used) | `src/services/airlog-anchor-*.mjs` (spawns a script from a developer's laptop path; preprod; per-airframe) |
| Midnight Preview runner this adapter is modelled on | PR #28 branch `pilotlog-midnight/preview/lib.mjs` (read only; none of its wallets or secrets used) |

## Canonical serialization (`pilotlog.logbook-snapshot/v1`)

`pilotlog-cli/src/lib/snapshots/canonical.mjs`. The fingerprint is **SHA-256 over the UTF-8 bytes of the canonical JSON
text**, written as 64 lowercase hex characters.

1. Document: `{"entries":[...],"format":"pilotlog.logbook-snapshot/v1"}`. Only logbook content is hashed. Owner, snapshot
   time and anchor are metadata stored next to it, so the same logbook always gives the same hash.
2. Object keys sorted by code point at every depth. `undefined` values are dropped; `null` is kept.
3. Numbers: finite only, rounded to at most 6 decimals, `-0` → `0`, shortest round-trip form (`1.50` → `1.5`, `2.0` → `2`).
4. Strings: Unicode NFC. A full ISO-8601 date-time with a zone is rewritten to UTC with milliseconds
   (`2026-05-01T09:30:00-06:00` → `2026-05-01T15:30:00.000Z`). Date-only strings are kept.
5. Entries ordered by (`date`, `id`, canonical text), so storage order never changes the hash.
6. No whitespace, no trailing newline; JSON.stringify string escaping.

Changing any rule is a new format version, never an edit to v1 (a test pins the empty-logbook vector).

## Schema (migration `snapshot_backup_001`, additive, reversible)

`pilotlog-cli/src/lib/snapshots/schema.mjs` — `migrateSnapshots()` / `rollbackSnapshots()`, idempotent, advisory-locked.

- **`logbook_snapshots`** (append-only): `id`, `owner_account_id` → `students`, `logbook_ref` (`student_docs:entries`),
  `seq` (per owner), `reason` (`import` | `undo`), `import_batch_id`, `canonical_format`, `canonical_json` (TEXT, the exact
  hashed bytes — not JSONB, which would reorder keys), `fingerprint_sha256`, `entry_count`, `entries_from`, `entries_to`,
  `created_at`. Triggers refuse UPDATE, DELETE and TRUNCATE.
- **`logbook_snapshot_anchors`** (anchor status): `pending` → `anchored` | `failed` (retried). `(snapshot_id, fingerprint)` is
  a composite foreign key to the snapshot, so the anchored hash can never differ from the snapshot's. Never deleted; an
  anchored row is final. Network, contract address, tx id, block height/hash, on-chain entry, anchored time.
- **`logbook_snapshot_cfi_signatures`** (append-only, ≤ 1 per snapshot): the nullable CFI signature reference.
- **`snapshot_evidence_refs`** (append-only): generic evidence pointer keyed by `(subject_type, subject_id)`.

Rollback drops exactly these four tables and two functions plus the migration-log row; `students` and `student_docs` are
untouched (tested).

## Import, snapshot, undo

- After a **saved** import the route calls `afterImport`: one transaction takes a per-owner advisory lock, reads the logbook
  **as stored** in `student_docs`, canonicalizes it, inserts the snapshot and (anchoring on) a `pending` anchor row. The
  response gains `snapshot: { id, href, fingerprint, entryCount, anchor }`; the success panel links to it.
- A snapshot failure never fails the import: the import is already saved, the response is still 201 with
  `snapshot: null` and a warning.
- **Undo never deletes snapshots.** When an undo removes rows it adds a new `reason = 'undo'` snapshot (same batch id) of
  the logbook after the undo. The import's snapshot stays, and the list marks it "undone later". An undo that removes
  nothing adds nothing. Undoing back to an earlier state gives that state's hash again.

## Verify and download

- `GET /backups/:id?verify=1` (page) / `GET /api/v2/backups/:id/verify`: recompute SHA-256 of the stored text and compare,
  check the text is still canonical, and when anchored check the anchored fingerprint equals the stored one.
- `GET /api/v2/backups/:id/download`: JSON bundle with the canonical text (`canonical.json`), fingerprint, save date, entry
  coverage, the anchor reference and how to verify. No account id or name.
- `GET /api/v2/backups/:id/canonical`: the exact hashed bytes.

Independent check:

```sh
sha256sum pilotlog-snapshot-<id>.canonical.json               # must equal the fingerprint
jq -j .canonical.json pilotlog-snapshot-<id>.json | sha256sum # same, from the bundle
```

Access: signed out → 401; another pilot's (or an unknown) snapshot → 404 with the same body. The owner is the session's
account only.

## Anchoring on Midnight (test networks only)

- **Adapter interface** (`snapshots/anchor/adapter.mjs`): `{ name, network, anchor(fingerprintHex) → receipt }`. One argument,
  validated as 64 lowercase hex. Implementations: a deterministic **fake** (unit tests) and the **Midnight test-network
  adapter** (`midnightAdapter.mjs`). Both refuse to run with `NODE_ENV=production` or with the anchoring flag off (at creation
  and on every call). `mainnet` is refused.
- **Asynchronous** (`anchorQueue.mjs`): import only inserts `pending`. An in-process worker (interval + kick after each
  snapshot) claims due rows with `FOR UPDATE SKIP LOCKED`, calls the adapter, and records `anchored` or `failed` with
  backoff 30 s, 1 min, 2 min, … ≤ 1 h, up to 6 attempts. The pilot can ask for one more try on a failed row.
- **What goes on chain**: `anchorEntry(recordHash = fingerprint bytes, anchoredAt = Unix seconds)` on the existing AirLog
  contract. The contract also stores the submitting wallet's key (the operator's, not the pilot's). No flight data, no
  names, no account ids.
- **SDK isolation**: the Midnight SDK is not an app dependency. `midnight-anchor/` is its own package (own lockfile, not
  installed by CI or the Docker image) with the AirLog contract recompiled unchanged by compactc 0.36.0 for
  compact-runtime 0.21 / ledger v9.

### Local standalone network (what was run)

```sh
cd midnight-anchor && npm install
npm run stack:up          # midnight-node 2.1.101, indexer-standalone 4.4.101, proof-server 9.0.2 (Docker, host network)
npm run e2e:local         # anchors one sample fingerprint and reads it back from the contract state
# app: PILOTLOG_ACCOUNTS_V2=true PILOTLOG_ENABLE_SNAPSHOT_BACKUP=true PILOTLOG_ENABLE_MIDNIGHT_ANCHOR=true
#      PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER=midnight PILOTLOG_MIDNIGHT_NETWORK=undeployed (default)
npm run stack:down
```

The local chain's wallet is the genesis-funded dev wallet that `@midnight-ntwrk/testkit-js` ships for local networks; it
only exists on that private chain and is never printed or stored. The first run deploys an AirLog instance and saves its
address in `midnight-anchor/state/` (gitignored).

### A public test network (not done)

Preview / Preprod would need: a wallet funded with test tNIGHT from the faucet and registered for DUST, its seed in a file
outside the repo (`PILOTLOG_MIDNIGHT_SEED_FILE`), an AirLog instance deployed with that wallet
(`PILOTLOG_MIDNIGHT_CONTRACT_ADDRESS`), and a proof server. None of that was created; the adapter refuses a public network
without them.

## Scholarship tie-in (design; feature off, no payout logic, no dependency on PR #60)

What a milestone check needs from a snapshot, all on `logbook_snapshots`: which logbook (`owner_account_id` +
`logbook_ref`), when (`created_at`), what it covers (`entries_from`/`entries_to`, `entry_count`), the exact content
(`fingerprint_sha256`, anchor row), and whether a CFI signed it (`logbook_snapshot_cfi_signatures`).

- **CFI signature reference.** Snapshots are immutable, so the signature is not a column that gets filled in later; it is a
  separate append-only row: `cfi_account_id`, `signed_at`, `method`, nullable `signature_ref`, and the fingerprint it signed
  (foreign-keyed to the snapshot's). No row = not signed. Planned flow, consistent with the existing CFI direction (the
  assigned-CFI confirmations in the scholarship prototype, and PR #28's passkey endorsements later):
  1. the pilot shares a snapshot with their assigned CFI (future route);
  2. the CFI, signed in, sees the snapshot's coverage and fingerprint and attests ("I reviewed this logbook as of …");
  3. the server inserts the row with `method = 'session_attestation'`; when PR #28's passkey signing lands, the CFI signs the
     fingerprint with their passkey instead and `signature_ref` points at that endorsement (`method = 'passkey'`).
  This PR adds only the table, the store function and tests; no route writes it.
- **Evidence refs.** `snapshot_evidence_refs(subject_type, subject_id, snapshot_id, fingerprint_sha256, …)`. A future
  scholarship milestone row (PR #60's tables, not on main) points at a specific anchored snapshot with
  `subject_type = 'scholarship_milestone'`, `subject_id = <milestone id>`, without any change to #60's schema. The fingerprint
  is pinned by foreign key, so the evidence can never silently refer to different content.

## Open questions

See the PR description.
