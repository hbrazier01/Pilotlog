# Find a CFI: profiles and matching (preview)

**Status: prototype.** The full preview is behind `PILOTLOG_ENABLE_CFI_PREVIEW`, which is off by default (on only when set to exactly `true` or `1`). With the flag off, the three preview pages are still viewable with `?demo=1`, using the same pattern as `/cockpit/wb` (PR #46). See [Demo access](#demo-access-with-the-flag-off). Nothing links to it from the cockpit nav.

## Demo access (with the flag off)

| Request | Flag off | Flag on |
| --- | --- | --- |
| `/cfi?demo=1`, `/cfi/demo-c?demo=1`, `/cfi/me?demo=1` | **200**, fictional SAMPLE data only | 200 |
| `/cfi/chrome.css?demo=1` (stylesheet for those pages) | **200** | 200 |
| The same `/cfi*` URLs without `?demo=1` (or with `demo=0`, `demo=true`, ...) | 404 | 200 |
| `/api/cfi/*`, even with `?demo=1` | 404 | 200 |

- **Sample data only.** In demo-only mode the routes build a synthetic context from the shared SAMPLE logbook (`sampleContext()`). They never call `loadContext`, so no logbook, settings or session is read. A signed-in accounts-v2 student who opens a demo URL sees SAMPLE, not their own record. The SAMPLE banner says "(demo only). Everything on this page is fictional sample data."
- **Not indexed.** Demo pages send `X-Robots-Tag: noindex, nofollow` and include `<meta name="robots" content="noindex,nofollow">`, the same as `/cockpit/wb`. The 404 responses carry the same `X-Robots-Tag`.
- **Stylesheet.** When the flag is off the pages link `/cfi/chrome.css?demo=1`. With the flag on, the link is unchanged (`/cfi/chrome.css`).
- **Links.** Internal `/cfi` links keep `?demo=1`. The cockpit nav has no CFI link.
- **Requests** stay in the browser tab's `sessionStorage`, as before.
- The non-demo behavior (the real logbook share card and the JSON APIs) stays behind the flag, which stays off in production.

Live demo URLs: `https://pilotlog.digitalaviationpool.com/cfi?demo=1`, `https://pilotlog.digitalaviationpool.com/cfi/demo-c?demo=1`, `https://pilotlog.digitalaviationpool.com/cfi/me?demo=1`.

PilotLog is heading toward an unbundled network. A student finds an independent CFI and an aircraft separately, owners rent directly, and Midnight provides verifiable trust. PilotLog is the software in between and doesn't run a school or club. This preview covers the student → CFI side.

## Routes

| Route | What it does |
| --- | --- |
| `GET /cfi` | Directory with filter and match (airport, aircraft type, goal, max rate, weekly availability), plus **Share my record** |
| `GET /cfi/me` | **Instructor landing view.** The **Student pipeline** tab comes first; **Profile** (local editing) is second. `?as=demo-c` previews another fictional instructor; `?demo=1` adds the fictional SAMPLE students |
| `GET /cfi/:id` | Instructor profile: ratings, aircraft, airports, availability grid, rate, and teaching focus. Also shows why it matched, a request card, and the instructor-side request inbox |
| `GET /cfi/chrome.css` | The pages' only stylesheet (cockpit chrome plus CFI styles) |
| `GET /api/cfi/instructors` | Mock directory (JSON) |
| `GET /api/cfi/match` | `?airport=&aircraft=&goal=&windows=sat-am,sun-pm&maxRate=` returns scored, ordered matches with reasons |
| `GET /api/cfi/record` | `?fields=total,dual` returns a share card from the caller's own record with **only** the listed fields |

`?demo=1`, or being signed out with accounts v2, uses the shared SAMPLE logbook, labelled SAMPLE. When signed in, the card is built from that student's own entries, and `?demo=1` is ignored, the same as other cockpit pages. In legacy single-user mode it reads the file logbook.

## Instructor view: student pipeline (`/cfi/me`)

Holland frames PilotLog as a decentralized flight school: CFIs join schools to get a student funnel. So the instructor's landing view, **`/cfi/me`**, leads with a **student pipeline**, and profile editing is the second tab. It has its own route rather than a tab on `/cfi/:id`, so the student-facing profile and request flow stay unchanged. `/cfi/me` is registered before `/cfi/:id`. The instructor-side inbox on `/cfi/:id` links to it ("Open student pipeline"). Like the other preview pages, it is served without the flag only as `/cfi/me?demo=1` (SAMPLE only).

**Pipeline** (`public/js/cfi/pipeline.js`, pure and shared by the page and the tests):

- **Requests:** the request cards a student created in this browser tab (session storage, only those addressed to this instructor), followed by five fictional **Demo Student 1–5** in demo mode (`?demo=1`). Each request card now also stores the student's goal id and the student's own availability windows.
- **Each request shows:**
  - the student's **shared record**: hours, 90-day takeoffs and landings, and next milestones, but only the fields that student chose to share
  - **goal and schedule**: a weekly grid where ✓ marks windows shared with the instructor and ○ marks student-only windows
  - **why this match**: the same transparent scoring, worded from the instructor's side
  - the per-student hours estimate
- **Accept / Decline:** these change the status locally in session storage. "Back to pending" undoes either one. The **Pending / Accepted / Declined / All** tabs show counts. Nothing is sent.
- **Projected monthly hours** is labeled **ESTIMATE** and has two groups: *Pending + accepted* or *Accepted only*. Declined requests are never counted. The assumption is printed on the page:
  - Lessons per week = the number of availability windows the student shares with the instructor, capped at 3.
  - Each lesson = 2 h (private pilot, instrument, checkride prep, multi-engine) or 1.5 h (flight review).
  - Monthly hours = lessons/week × hours/lesson × 4.3 weeks/month.
  - A flight-review student counts as one 1.5 h lesson a year (÷ 12 per month), and as 0 if there are no shared windows.

**Profile tab:** edits the rate, home and secondary airports, blurb, ratings, aircraft, teaching focus and availability windows. The edits are validated by `sanitizeProfileEdit()` and kept in this tab's session storage. They feed the pipeline's match reasons and estimates for that tab only, and the shared directory never changes.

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
- **Room to extend (not built).** The shared student record and the request card built from it are plain JSON objects. Later additions can go in as optional fields without changing what existing cards show: policy-clause booking gating, co-owner seats, and a progress view for the student's chosen CFI. None of these is built in this preview.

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
PORT=8788 node pilotlog-cli/src/readApi.mjs      # flag off: demo access only
open 'http://localhost:8788/cfi?demo=1'
open 'http://localhost:8788/cfi/demo-c?demo=1'
open 'http://localhost:8788/cfi/me?demo=1'
# full preview: PILOTLOG_ENABLE_CFI_PREVIEW=true PORT=8788 node pilotlog-cli/src/readApi.mjs
```

Tests: `node --test test/cfi-match-preview.test.mjs test/cfi-pipeline.test.mjs test/cfi-demo-gating.test.mjs`. `test/cfi-demo-gating.test.mjs` covers: the three demo pages return 200 with the flag off (unset, `false`, `0`), with the noindex header and meta and the `?demo=1` stylesheet; every `/cfi*` route without `?demo=1` is 404 with the flag off, and the APIs stay closed even with `?demo=1`; a file-logbook entry doesn't appear in demo mode; no CFI link in the nav; and with accounts v2, a signed-in student on a demo URL sees only SAMPLE. The accounts-v2 isolation test runs when `PILOTLOG_TEST_DATABASE_URL` is set.

## Owner-side aircraft listing: what's needed next

1. **Data model:** aircraft listing (type and generic equipment, home airport, owner as an account role or identity, rental terms, minimum pilot requirements, photos), kept separate from the student logbook's aircraft IDs.
2. **Availability and booking:** an owner calendar with blocks and maintenance holds, holds and confirmations, and conflict rules. This also needs a CFI + aircraft + student three-way slot match, which reuses the window model here.
3. **Insurance and checkout documents:** the owner's policy requirements (named-pilot or open-pilot, hours minimums), renter's insurance proof, checkout and sign-off records, and annual/100-hour/AD status, shown as owner-entered and not verified.
4. **Trust and verification:** selective-disclosure proofs: the pilot meets the policy minimums, the CFI rating is current, and the aircraft inspections are current. The prototype stub here is the hook.
5. **Payments (open questions):** who's the merchant of record, owner payouts, deposits and damage holds, cancellation policy, and tax/1099 handling. These need Holland's decision before any code.
