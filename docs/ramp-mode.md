# Ramp Mode — offline-first flight capture

`/ramp/` lets a student log flights with no signal (ramp, hangar, cockpit) and sync them later. Linked from the Logbook page
("Ramp Mode →"). Dashboard, Training, Play and every other route are untouched and do not link to it.

## What it does

- **Capture offline.** Plain-JS page (no framework, no build step). Each flight is saved to IndexedDB (`pilotlog-ramp` /
  `pending_flights`) in one transaction under a Web Lock, with a SHA-256 seal of its canonical form
  (`pilotlog-cli/src/lib/ramp/canonical.mjs`, the same file the server verifies with, served at `/ramp/js/canonical.js`).
  Seals are re-checked on every load: a broken seal is shown red and is never sent.
- **Opens with no signal.** A service worker (`/ramp/sw.js`, scope `/ramp/`) caches only the Ramp Mode shell
  (page, CSS, JS, manifest, icon). It never touches `/api`, other pages or cross-origin requests. Network-first, cache fallback.
  `manifest.webmanifest` makes it installable to the home screen.
- **Read mode.** Pending flights plus the last 25 synced flights are kept on the device and readable offline.
- **Explicit status.** Annunciator lamps: LINK (online/offline), ACCOUNT (signed in / local only), OUTBOX (pending count, red when
  something needs attention), SYNC (standby / transfer / done / hold / retry / local).
- **Sync.** Runs on load, on the `online` event, and on SYNC NOW, in batches of 50 to `POST /api/v2/ramp/sync`. A flight is removed
  from the outbox only after the server answers `accepted` or `duplicate`; `rejected` and `conflict` stay with the reason shown and
  can be discarded (two taps). Discarding or clearing history never touches the server.

## Signed in vs signed out

| | signed in (accounts v2 session) | signed out, `?demo=1`, or accounts off |
|---|---|---|
| Capture and read | yes | yes |
| Sync | yes, into that student's own logbook | **never attempted**: flights stay on the device |
| `GET /api/v2/ramp/status` | `{ signedIn: true }` | `{ signedIn: false }` (`?demo=1` never changes it) |
| `POST /api/v2/ramp/sync` | 200 per-entry results | 401 `sign in required` |

The student id always comes from the server-side session, never from the request body.

## Server rules (`pilotlog-cli/src/lib/ramp/service.mjs`)

- Every entry is re-validated and re-hashed server-side; a mismatch is `rejected`.
- Idempotent per `(student, clientEntryId)`: same seal again = `duplicate`, different contents = `conflict`. Safe to retry after a lost response.
- Entries are written to the student's logbook as `source: "ramp-offline"`, `unsigned: true`, built from an allow-list. Signature,
  endorsement, instructor or source fields in the payload are ignored. The Logbook shows a "RAMP · UNSIGNED" pill. A CFI signs later through the normal flow;
  Ramp Mode never signs, endorses or claims FAA approval.
- Syncs for one student are serialized in-process so overlapping requests cannot drop each other's flights.
- Limits: 50 entries per request, 5000 logbook entries.

## Security

Strict CSP on every `/ramp/*` response: `default-src 'none'; script-src 'self'; style-src 'self'; worker-src 'self'; manifest-src 'self'; ...`.
No inline script, style or event handlers. Sync is same-origin only (the existing `/api/v2` origin check applies).

## Kill switch

`PILOTLOG_RAMP_MODE=false` (or `0`, `off`) removes the page and API. `/ramp/sw.js` then serves a worker that deletes its caches and
unregisters itself, so installed devices stop serving a stale shell.

## Tests

`test/ramp-mode.test.mjs` (canonical form, reconciliation, idempotency, concurrency), `test/ramp-mode-http.test.mjs` (routes, headers, CSP,
auth boundary, unsigned invariant, kill switch, Postgres with `PILOTLOG_TEST_DATABASE_URL`), `test/ramp-mode-browser.test.mjs`
(headless Chrome: offline reload, tamper, lost response, second tab; `RAMP_SHOTS_DIR=…` saves screenshots; skips without Chrome),
`test/ramp-mode-hygiene.test.mjs`.

## Not covered / follow-ups

- Real-device check (iPhone Safari airplane mode, add to home screen). iOS may evict site data under storage pressure; the page asks for persistent storage and warns while flights are pending.
- Offline debrief drafts (voice notes) are not part of this slice; remarks are captured with the flight.
- The per-student sync lock is process-local (fine for one instance; use an advisory lock if the app ever runs several).
- Entries synced from one device are not de-duplicated against flights typed manually in the logbook.
