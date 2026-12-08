# Find a CFI: profiles and matching (preview)

**Status: prototype.** It's behind `PILOTLOG_ENABLE_CFI_PREVIEW`, which is off by default; every route returns 404 until it's set to `true` or `1`. Nothing links to it from the cockpit nav.

PilotLog is heading toward an unbundled network. A student finds an independent CFI and an aircraft separately, owners rent directly, and Midnight provides verifiable trust. PilotLog is the software in between and doesn't run a school or club. This preview covers the student → CFI side.

## Routes

| Route | What it does |
| --- | --- |
| `GET /cfi` | Directory with filter and match (airport, aircraft type, goal, max rate, weekly availability), plus **Share my record** |
| `GET /cfi/:id` | Instructor profile: ratings, aircraft, airports, availability grid, rate, and teaching focus. Also shows why it matched, a request card, and the instructor-side request inbox |
| `GET /cfi/chrome.css` | The pages' only stylesheet (cockpit chrome plus CFI styles) |
| `GET /api/cfi/instructors` | Mock directory (JSON) |
| `GET /api/cfi/match` | `?airport=&aircraft=&goal=&windows=sat-am,sun-pm&maxRate=` returns scored, ordered matches with reasons |
| `GET /api/cfi/record` | `?fields=total,dual` returns a share card from the caller's own record with **only** the listed fields |

`?demo=1`, or being signed out with accounts v2, uses the shared SAMPLE logbook, labelled SAMPLE. When signed in, the card is built from that student's own entries, and `?demo=1` is ignored, the same as other cockpit pages. In legacy single-user mode it reads the file logbook.

## Matching (public/js/cfi/match.js)

The scoring is a pure module shared by the server, the browser, and the tests. Each criterion the student sets adds points with a plain-language reason. Criteria the student leaves unset don't count either way. The score is points earned divided by points possible.

| Criterion | Points |
| --- | --- |
| Airport | 35 for home airport, 25 for "also teaches at" |
| Aircraft type | 25 |
| Schedule | 5 per shared window, max 25 |
| Goal | 15 if it's a listed focus, 8 if the instructor holds the needed rating but it isn't a listed focus |

Two things rule a match out:

- The goal needs a rating the profile doesn't list. Instrument needs CFII and multi-engine needs MEI.
- The listed rate is over the student's max.

## Share my record (selective disclosure)

`lib/cfi/record.mjs` builds the student's summary by reusing the Club Switch Helper totals and the §61.109(a) calculator:

- total, dual, solo, XC and night (aircraft only; training-device time is reported separately)
- takeoffs and landings in the last 90 days
- the next three experience items
- last flight
- how entries were recorded

`pickShared()` in `public/js/cfi/share.js` deep-copies only the fields the student ticks. Tests check that unticked values never appear in the card, the request card, or `/api/cfi/record`.

## Stubbed or not real

- **Instructors are fictional** ("Demo Instructor A–F"). Ratings, rates and availability are sample values and **not verified**.
- **Requests** live in the browser tab's `sessionStorage`, under an opaque per-student scope. Nothing is sent to an instructor or a server. There's no messaging, no payments and no new account types.
- **Midnight proof:** a labeled **PROTOTYPE stub**. The request carries a SHA-256 commitment over the shared fields, computed in the browser. It isn't a zero-knowledge proof, isn't on chain, and isn't verified by anyone.
- **No FAA-compliance claims.** Endorsements and signatures aren't part of this preview. The record card is the student's own logbook data as entered.

## Security

The strict CSP matches Logbook Import:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
```

- No inline `<script>` or `<style>`, no `style=""` and no `on*=` handlers.
- Data reaches the page through a JSON island (`type="application/json"`).
- The browser renders with DOM nodes and `textContent` only, and makes no network calls.

## Run it locally

```
PILOTLOG_ENABLE_CFI_PREVIEW=true PORT=8788 node pilotlog-cli/src/readApi.mjs
open http://localhost:8788/cfi?demo=1
```

Tests: `node --test test/cfi-match-preview.test.mjs`. The accounts-v2 isolation test runs when `PILOTLOG_TEST_DATABASE_URL` is set.

## Owner-side aircraft listing: what's needed next

1. **Data model:** aircraft listing (type and generic equipment, home airport, owner as an account role or identity, rental terms, minimum pilot requirements, photos), kept separate from the student logbook's aircraft IDs.
2. **Availability and booking:** an owner calendar with blocks and maintenance holds, holds and confirmations, and conflict rules. This also needs a CFI + aircraft + student three-way slot match, which reuses the window model here.
3. **Insurance and checkout documents:** the owner's policy requirements (named-pilot or open-pilot, hours minimums), renter's insurance proof, checkout and sign-off records, and annual/100-hour/AD status, shown as owner-entered and not verified.
4. **Trust and verification:** selective-disclosure proofs: the pilot meets the policy minimums, the CFI rating is current, and the aircraft inspections are current. The prototype stub here is the hook.
5. **Payments (open questions):** who's the merchant of record, owner payouts, deposits and damage holds, cancellation policy, and tax/1099 handling. These need Holland's decision before any code.
