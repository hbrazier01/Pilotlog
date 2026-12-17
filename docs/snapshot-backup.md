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
  backoff (see *Failure handling* below). The pilot can ask for one more try on a failed row.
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

### A public test network (Preview)

Preview is the live public test network with Midnight-hosted endpoints (`rpc.preview.midnight.network`,
`indexer.preview.midnight.network/api/v4/graphql`, ledger 9 since its 7 Nov 2026 relaunch). Preprod's indexer and RPC moved
to Blockfrost and need a project token (`PILOTLOG_MIDNIGHT_BLOCKFROST_PROJECT_ID`), so Preview was chosen.

- A new, dedicated Preview test wallet was created for this alone. Its seed lives outside every repo in a `0600` file in a
  `0700` directory (`PILOTLOG_MIDNIGHT_SEED_FILE`); it is never printed, logged or committed.
- Both official faucets (faucet.preview.midnight.network, midnight-tmnight-preview.nethermind.dev) require a captcha, so a
  person requests the tNIGHT. Nothing is bought, swapped or paid for: test tokens only.
- Then, from `midnight-anchor/` (proof server on 127.0.0.1:6300: `docker compose -f compose.testnet.yml up -d`):

```sh
export PILOTLOG_MIDNIGHT_NETWORK=preview PILOTLOG_MIDNIGHT_SEED_FILE=<seed file>
node testnet.mjs status          # public address, tNIGHT / tDUST balances
node testnet.mjs register-dust   # register the faucet tNIGHT for tDUST generation
node testnet.mjs deploy          # deploy the unchanged AirLog with this wallet -> state/deployment-preview.json
# app: ... PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER=midnight PILOTLOG_MIDNIGHT_NETWORK=preview
#      PILOTLOG_MIDNIGHT_SEED_FILE=<seed file> PILOTLOG_MIDNIGHT_CONTRACT_ADDRESS=<address>
```

A first wallet sync on Preview replays the whole chain and takes several minutes (the connection keeps syncing across attempts, see
*Failure handling*; the first anchor after a server restart is the slow one). Explorer: https://preview.midnightexplorer.com/.

### Preview run results (Dec 17, 2026)

Live run on Midnight Preview with a new, dedicated test wallet (seed in a 0600 file outside every repo, never printed) funded
only from the official faucet (5,000 tNIGHT, test tokens), then registered for tDUST. Sample data only (tails N0000X/N0001X).

| | |
|---|---|
| Contract (AirLog, unchanged) | `98d97b48f288d3758e82506bf62ee7fa7b5028d6e46fef6db0b1b9f8ffe1380f` (deploy tx `72164963…3237`, block 583262) |
| Snapshot #1 | fingerprint `84b0c307…dab758`; tx hash `d2ff0c8e03500ad73e47fdcb6a04f0c52a0e75a12e0e7742e8d82daee9abfb9f`, block 583730, `entryStore[0]` |
| Snapshot #2 | fingerprint `5dfb9ad1…fc4425`; tx hash `9b053416ef956fdc5a53ce4608e3f10920bd9383d8c5983589a64b448c415cb2`, block 583735, `entryStore[1]` |
| Read back | both recordHash values decoded from the indexer's contract state equal the app's fingerprints |
| Independent check | sha256sum of the downloaded canonical data = the on-chain recordHash; a copy with one field changed (totalTime 1.2 → 2.2) gives a different hash |
| Fee | about 0.40 tDUST per anchor (explorer) |

What is on chain per anchor (decoded from the indexer, see the call transcript too): `entryStore[id] = { owner: 32-byte operator coin public key, recordHash: the 32-byte fingerprint, anchoredAt: Unix seconds }` and `nextEntryId[0] = id + 1`. No flights, names, tails, airports or account ids.

Explorer: https://preview.midnightexplorer.com/transactions/0xd2ff0c8e03500ad73e47fdcb6a04f0c52a0e75a12e0e7742e8d82daee9abfb9f

Found and fixed during the run:
- `midnight-anchor` gave the wallet sync a fixed 15 min deadline; a first Preview sync took longer, so the first attempt failed with "Wallet sync timeout after 900000ms". The deadline now follows `PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS` (default 1 h). The failed attempt was retried by the queue, as designed.
- The proof server needs the public parameters k=0…17 (it fetches them from srs.midnight.network on first use). On a box whose containers can't reach that host, fetch and verify them on the host and mount them at `/var/cache/midnight/zk-params`. Until then `proveTx` fails and the queue retries.
- The RPC "disconnected … API/INIT" message seen at startup is the Polkadot client's own reconnect; it recovered by itself in every run.
- The run used `PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS=2400000` (40 min) so the first, slow sync fit in one attempt. Both snapshots anchored on their 4th attempt (1 sync timeout, 2 missing-parameter prove failures, then success).

## Failure handling

| Situation | What happens | Code |
| --- | --- | --- |
| Midnight down / unreachable | The SDK keeps reconnecting rather than failing, so each attempt is bounded by `PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS` (default 10 min) and recorded as failed on timeout. A connection that is still syncing is kept for the next attempt (a first Preview wallet sync took about 16 min), until it has been connecting for `PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS` (default 1 h); then it is aborted and its wallet stopped, and the next attempt reconnects. A connected client that hangs mid-transaction is closed. One failure ends the current batch, so other rows wait for the next run. Checked against a dead endpoint: the attempt failed after the timeout and no reconnect loop was left running. | `anchor/midnightAdapter.mjs` `anchor()`; `midnight-anchor/anchor.mjs` (`cfg.signal`, wallet stopped on setup failure); `anchorQueue.mjs` (`break` after a failure) |
| Failed attempt | `status = 'failed'`, `attempts + 1`, `last_error` saved, `next_attempt_at = now + min(1 h, 30 s × 2^(attempts−1))`: 30 s, 1 min, 2 min, 4 min, 8 min. At most 6 attempts (`MAX_ANCHOR_ATTEMPTS`), about 15.5 min from first to last try; the 1 h cap is never reached with 6 attempts. | `store.mjs` `MAX_ANCHOR_ATTEMPTS`, `retryDelayMs`, `claimDue`, `markFailed` |
| Retries used up | `next_attempt_at = NULL`; the worker stops trying. The owner (signed in, own snapshot only; others get 404) can press **Retry anchoring now** (`POST /api/v2/backups/:id/anchor/retry`), which grants one more attempt now. There is no admin or automatic re-try after that. | `store.mjs` `retryNow`; `routes.mjs` retry route; `public/js/backups/backups.js` |
| Import / undo | Never blocked or failed by anchoring: the import saves first, the snapshot is taken after, and anchoring is only queued. If the snapshot itself fails, the import still returns 201 with `snapshot: null` and a warning. | `accounts/studentRoutes.mjs`; `service.mjs` (`snap` never throws) |
| Adapter cannot start (bad config, missing seed file) | Logged once; no worker runs; rows stay `pending`. | `service.mjs` `ensureWorker` |

What the pilot sees (Backups list badge / detail page): **Anchor pending**; **Anchor failed · will retry** with attempts,
next try and last error; **Anchor failed · retries used up** with a *Retry anchoring now* button; **Anchored · <network>** with
contract, transaction, block, on-chain entry and anchored hash; or **Not anchored (anchoring off)**. Verify and download
work in every state; the anchor check is simply skipped until a row is anchored.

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
