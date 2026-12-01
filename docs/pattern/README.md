# Pattern Work — traffic-pattern mini-game

`/play/pattern-work` (from the **Play** arcade hub) is a browser game for practicing a full
closed traffic pattern: **Upwind → Crosswind → Downwind → Base → Final → Touchdown / Go-Around**, under a preset
or live METAR wind. It works signed in or signed out; best scores stay in this browser's `localStorage`.
This is an aviation mini-game, not flight training or a substitute for instruction.

| Desktop, in flight | Radio call prompt |
|---|---|
| ![desktop](pattern-desktop-flight.png) | ![radio](pattern-radio-prompt.png) |

| Mobile | Post-lap debrief |
|---|---|
| ![mobile](pattern-mobile.png) | ![debrief](pattern-debrief.png) |

Screenshots were flown by the built-in demo autopilot with sample (signed-out) data and preset winds
(`OUT_DIR=docs/pattern node scripts/pattern-shots.mjs`, local only, no network).

## How to fly

| Key | Touch | Action |
|---|---|---|
| ← → / A D | ◀ ▶ | bank (wings auto-level when released) |
| ↑ ↓ / W S | ▲ ▼ | pitch up / down (holds when released) |
| Q / E, 1–4 | PWR− PWR+ | power down/up; presets full · cruise 75% · descent 45% · idle |
| F / R | FLAP▼ FLAP▲ | flaps 0 / 10° / 25° / 40° (refused above Vfe 102 KT) |
| Z / X | RUD◀ RUD▶ | rudder: yaw the nose up to 15° off the track to de-crab in the flare |
| G | G/A | go around (ends the lap, graded as a go-around) |
| P / Space | ❚❚ | pause |

Setup: runway pair (default 17/35, active end into the wind or forced), left/right traffic, pattern altitude
800 / 1,000 / 1,200 ft AGL, non-towered (CTAF) or towered phraseology, preset wind or **Live wind (METAR)** for
any ICAO code, takeoff roll or airborne start, sim speed 1× / 2× / 4×. Live wind goes through
`GET /api/cockpit/pattern/wind?icao=XXXX` (server-side aviationweather.gov fetch with the existing 5-minute cache);
any failure falls back to a labeled offline preset, so the game works with zero network. Live wind is off by
default and the tests never touch the network.

## What is scored (0–100)

| Category | Weight | Graded on |
|---|---|---|
| Altitude | 20 | downwind at TPA ±100 ft (PA.III.B.S5); crosswind turn no lower than TPA − 300 ft |
| Spacing / Track | 25 | upwind centerline; downwind 0.5–0.7 NM from the runway; established final ±100 ft, overshoot of the turn to final |
| Airspeed / Approach | 20 | Vy 76 +10/−5 on climb (PA.IV.A.S11); 90 ±10 KT downwind; 66 +10/−5 on final (PA.IV.B.S7); stabilized by 300 ft; power reduced abeam the numbers; stall warnings |
| Radio Calls | 15 | midfield-downwind and turning-base calls (CTAF) or position report + landing-clearance readback (towered) |
| Touchdown | 20 | on the aim point to 400 ft beyond (PA.IV.B.S10), sink rate, centerline, nose aligned / no drift, speed |

Categories with nothing to grade show N/A and the remaining weights are renormalized. The debrief lists every
weak area with its FAA-S-ACS-6C skill element and the verbatim standard (checked against
`test/fixtures/acs6c-pattern-excerpt.tsv`, extracted from the FAA PDF).

## Files

- `public/js/pattern/sim.js` — flight + wind model, runway geometry, leg state machine (pure, deterministic)
- `public/js/pattern/scoring.js`, `acs.js` — scoring and ACS weak-spot mapping
- `public/js/pattern/radio.js` — radio prompts, grading, validation
- `public/js/pattern/autopilot.js` — demo-lap autopilot (also used by tests)
- `public/js/pattern/game.js`, `pattern.css` — canvas view, HUD, input, debrief
- `pilotlog-cli/src/lib/pattern/` — page renderer (strict CSP headers) and live-wind shaping
- `test/pattern-work.test.mjs`, `test/pattern-work-browser.test.mjs` — unit + headless browser smoke tests

## Limitations

- Simplified point-mass model (pitch = flight path, no P-factor, ground effect, weight, density altitude or
  turbulence beyond deterministic gusts). Numbers are tuned to feel like a fixed-gear four-seat trainer; it
  is practice, not a certified simulator, and scores are not logged or instructor-endorsed.
- Rudder de-crab is abstracted: it yaws the nose without changing the track (no explicit wing-low side slip).
- No other traffic, no 45° pattern entry, no taxi or run-up; only two radio prompts per lap.
- The view is a top-down chart; runway width is exaggerated so it stays visible.
- The headless smoke test needs a local Chrome and is skipped in CI (`PUPPETEER_SKIP_DOWNLOAD`).
