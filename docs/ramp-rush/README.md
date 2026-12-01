# Ramp Rush — FBO line-service arcade game (draft)

Route: `/cockpit/ramp-rush` (linked from a small "RAMP RUSH · LINE-SERVICE GAME" pill under the Dashboard's
Logbook Timeline; the top nav is unchanged). Playable signed in or signed out; best shifts are kept in this
browser's `localStorage` only (opaque per-student key, nothing sent to the server, no DB migration).

## How a shift works

A **Ramp Shift** is 3 minutes (or a 2-minute Short Shift) of simulated time in three traffic waves:
**Quiet Morning → Quick-Turn Rush → Peak Push**. Aircraft call inbound and hold on the taxiway; each has a
departure slot countdown (quick-turns are tighter and pay 1.5×).

| Type | Span | Fuel | Extra services |
|---|---|---|---|
| Piston Single | 36 ft | 100LL | — |
| Piston Twin | 38 ft | 100LL | — |
| Turboprop | 54 ft | Jet-A | — |
| Light Jet | 50 ft | Jet-A | GPU |
| Midsize Jet | 63 ft | Jet-A | GPU + tow/pushback |

Per aircraft: **marshal** to a spot (GA spots ≤ 45 ft span; jet spots ≤ 70 ft on 72 ft centres) → **chocks &
cones** → **fuel with the right truck** → **GPU** if requested (and stow it again) → **release / pushback** before
the slot closes.

Safety rules (line-service discipline):

- **MISFUEL PREVENTED — SAFETY STOP**: Jet-A into a piston or 100LL into a turbine is stopped before fueling and
  costs a strike. Some fuel tickets carry the wrong grade — fuel to the aircraft's placard, not the ticket, for a
  "misfuel catch" bonus.
- **WINGTIP CLEARANCE**: parking a jet where it leaves < 10 ft to its neighbour's wingtip (e.g. two midsize jets
  side by side) is a strike. A jet in a GA spot simply "won't fit" (small penalty, no strike).
- **Major incident**: releasing with the GPU still plugged in (cable drive-off) ends the shift at once.
- Three strikes end the shift.

Scoring: type base points (+50% quick-turn) + 2 pts per second left on the slot, × combo multiplier
(+10% per consecutive on-time turn, max 2×). Missed slot −60 and the combo resets; a late release still pays 25%.
Ranks: Ramp Rookie → Line Tech (2,000) → Lead Line (4,500) → Ramp Boss (8,000). A shift ended by strikes or a
major incident can't rank above Line Tech.

## Controls

- Tap/click an aircraft (or its row in the list) to select it; tap a spot (or a spot button) to marshal.
- Keyboard: `Tab`/`N` next aircraft · `1–8` spot (when holding) · `C` chocks · `F` 100LL · `J` Jet-A ·
  `G` GPU on/off · `R` release · `Space`/`P` pause · `X` 1×/2× speed.
- **Demo shift** runs a deterministic "lead line tech" autoplay (also `?autoplay=1`).

## Files

- `public/js/ramprush/model.js` — pure deterministic rules (seeded PRNG; no DOM, clock or randomness).
- `public/js/ramprush/autoplay.js` — demo policy. `render.js` — canvas drawing + geometry/hit-testing.
- `public/js/ramprush/game.js` — DOM, input, loop, localStorage; `window.__rampRush` test hook.
- `pilotlog-cli/src/lib/ramprush/rampRushPage.mjs` — page markup + strict CSP headers.
- Tests: `test/ramp-rush.test.mjs` (unit + route/CSP), `test/ramp-rush-browser.test.mjs` (headless Chrome smoke,
  skipped when Chrome isn't installed, e.g. CI with `PUPPETEER_SKIP_DOWNLOAD`).
- Screenshots: `node scripts/ramp-rush-shots.mjs` regenerates the PNGs in this folder.

## Limitations

- Arcade simplification, not line-service training or certification: one truck per grade, one GPU, one tug,
  fixed service times, no fuel quantities, sumping, bonding/grounding, wing-walkers or hand signals.
- Wingtip clearance is a simple 1-D span check between adjacent spots.
- No sound; keyboard play has no on-canvas spot picker (use `1–8`).
- Scores are per-browser only (no leaderboard, no sync).
