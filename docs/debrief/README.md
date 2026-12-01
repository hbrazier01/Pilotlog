# Post-Flight Debrief (draft)

Right after landing, the student taps **DEBRIEF** and talks for about a minute. PilotLog turns that into a draft
logbook entry laid out as a squawk sheet, the student reviews and edits it, and only then saves it.

Page: `GET /cockpit/debrief` (nav: Logbook → **Debrief**).

## What it produces
1. **Logbook remarks**: deterministic text: `Flew: … Went well: … Work on next time: … ACS …` (≤ 500 chars, editable).
2. **Maneuvers flown**: tagged with Private Pilot ACS task codes (FAA-S-ACS-6C, ASEL), e.g. `PA.V.A Steep Turns`.
3. **Work on next time**: observations ("Floated in the flare", "Altitude drifted during steep turns"), each with
   the matching ACS skill standard quoted verbatim and the words that triggered it. Observations, never grades.
4. **Draft entry**: date, aircraft, from/to, total time, landings, solo; all editable before saving.

## How it works
| Piece | Where |
|---|---|
| Speech capture (browser Web Speech API, typed/paste fallback) | `public/js/debrief/speech.js` |
| Rule extractor + extractor interface + normalization | `public/js/debrief/extractor.js` |
| ACS reference (verbatim titles/standards) | `public/js/debrief/acs-ref.js` |
| Page controller (push-to-talk, waveform, squawk sheet, confirm/save) | `public/js/debrief/debrief.js` |
| Server page + CSP | `pilotlog-cli/src/lib/debrief/debriefPage.mjs` |
| Server entry rules (confirm required, metadata validation) | `pilotlog-cli/src/lib/debrief/entryMeta.mjs` |

- **No paid services, no keys.** Speech uses the browser's built-in recognition when present. Where it is missing
  (e.g. Firefox), on a non-HTTPS page, or when the mic is blocked, the page switches to typing/pasting.
- **The transcript stays on the device.** Extraction runs in the browser. Only the reviewed entry is POSTed.
- **Deterministic.** Rule-based phrase matching (`rules-v1`) with negation handling ("didn't balloon") and context
  resolution ("lost 150 feet" → the maneuver being flown in that sentence, else the previous one; "floated" on a
  short-field landing → `PA.IV.F`). Same transcript, same draft.
- **Swappable extractor.** Any object `{ id, extract(transcript, ctx) }` can replace the rules
  (`extractDebrief(text, { extractor })`). Its output always passes through `normalizeDraft()`, which drops unknown
  ACS codes, standards from another task, grade-like wording, and caps sizes. No model is wired in.
- **Confirm before save.** The Save button is disabled until the student ticks "I reviewed this draft", and any edit
  after ticking clears it. The server independently rejects a `source: 'debrief'` entry unless `confirmed === true`.
- **Saved through the existing entry path** (`POST /api/cockpit/entries`) with `source: 'debrief'` and a `debrief`
  block (`acsTasks`, `observations`, `strengths`, `extractor`, `reviewedByStudent: true`, `unsigned: true`).
  Accounts v2: per-student, session-scoped, same-origin, like every other entry. Legacy mode: writes stay closed (410).
- **Unsigned.** No instructor, signature or endorsement field is accepted or shown. The Logbook marks these rows
  `DEBRIEF · UNSIGNED`. Source and debrief metadata can't be changed by later edits.
- **Strict CSP** on the page: no inline script (`script-src 'self'`), `Permissions-Policy: microphone=(self)`.

## ACS text
`test/fixtures/acs6c-debrief-excerpt.tsv` is extracted from the FAA PDF
(sha256 `46ed6625…ea824`) by `scripts/debrief-acs-excerpt.mjs`; the tests fail if any title or standard drifts.

## Screenshots
`node scripts/debrief-shots.mjs` (stub signed-in student, faked speech engine, no DB/network).

| | |
|---|---|
| Desktop, squawk sheet | ![](debrief-desktop-sheet.png) |
| Mobile, recording | ![](debrief-mobile-recording.png) |
| Mobile, no Speech API (typed fallback) | ![](debrief-mobile-typed-fallback.png) |
| Mobile, squawk sheet | ![](debrief-mobile-sheet.png) |

## Limitations
- Rule coverage is a phrase list, not language understanding. Unusual wording is missed (the student adds it on
  the sheet), and a phrase can occasionally be tagged to the wrong maneuver when a sentence mixes several.
- Web Speech availability and accuracy vary by browser; iOS Safari support is limited and untested on device here.
  Chrome sends audio to its own speech service. That is the browser's behaviour, not PilotLog's.
- Landings are put in the day column unless "night" is mentioned; dual/solo comes from the word "solo".
- Debrief metadata is stored on the entry; it does not yet update the ACS checklist or the Pre-Lesson Brief.
