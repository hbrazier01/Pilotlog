# Club Switch Helper (student transition packet) — draft

`GET /cockpit/handoff` (alias `/cockpit/transfer`), linked from **Logbook → Club switch packet**. The top nav is unchanged.

When a student moves to a new school or club, or adds a second club and a new aircraft type, this page builds a
handoff packet for the new chief pilot / CFI:

1. **Hours & experience**: total, dual, solo, PIC, night, XC, simulated instrument, day/night landings, flights, first/last
   flight, all computed from the student's own logbook entries. Training-device time is detected only from a device prefix
   in the aircraft column (`SIM`, `FFS`, `FTD`, `AATD`, `BATD`, `PCATD`, `ATD`, `REDBIRD`) or an explicit device flag, is shown
   separately, and is left out of the aircraft totals. Every entry that isn't explicitly CFI-signed is counted as unverified
   (student-entered or imported).
2. **Aircraft & avionics**: hours, dual, solo, landings, flights and last flown, grouped by aircraft ID. The type comes from
   the entry or from the student's own Settings tail number and is never guessed from the ID. Below the table is a
   student-checked transition checklist covering aircraft ground checkout, avionics quiz, flight checkout, club paperwork,
   citizenship/TSA proof, medical and student certificate copies, and club rules.
3. **Endorsements & docs**: a manual check-off list (student certificate, medical class + date, TSA/citizenship, pre-solo
   written, solo, solo XC, and the knowledge test with its 24-calendar-month expiry per §61.39(a)(1)). These items are never
   filled in from logbook entries and are labelled *student-checked · CFI to verify* everywhere, including exports.
4. **§61.109(a) minimums**: the existing `evaluate61109a` calculator, run on aircraft-only entries merged with the checkride
   flight details. It lists what a logbook row can't prove.
5. **Export**: print (`@media print`, letter, 2 pages), **Copy summary** (Markdown to the clipboard, or a download if the
   clipboard is blocked), and **Markdown / JSON / CSV** downloads. The CSV is guarded against spreadsheet formulas.

## Data & privacy
- Signed in (accounts v2): reads only the session student's entries via the existing per-student `loadContext`. `?demo=1` is ignored.
- Signed out: SAMPLE logbook with fake IDs (`SMPL-A`, `SMPL-B`, `SIM-AATD`).
- Checklist ticks, dates, the new club/type and notes are stored **on the device only** (localStorage), keyed by an opaque
  SHA-256 of the student id (never the raw id). There's no DB table or migration, and nothing is sent to the server. They
  don't sync across devices.
- Strict CSP (`script-src 'self'`, no inline script, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: same-origin`, `Cache-Control: no-store`. Logbook data is embedded as a JSON island with `<`, `>` and `&` escaped.
- `GET /api/cockpit/handoff` returns the same summary JSON, with the same scoping.

## Screenshots
Signed-in captures use a synthetic logbook with fake IDs (`scripts/handoff-shots.mjs`, local only).

| Desktop | Mobile | Sample (signed out) |
|---|---|---|
| ![](handoff-desktop.png) | ![](handoff-mobile.png) | ![](handoff-sample-desktop.png) |

Print: ![](handoff-print-page1.png) ![](handoff-print-page2.png)
