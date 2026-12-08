# Ramp Rush (MoonBit preview) — real-device test plan

Short checklist for **iOS Safari** and **Android Chrome**. Everything so far (parity tests, headless Chrome, emulated
phone + CPU throttling) is *not* a real device; this is the gap. Arcade game, not line-service training.

**Preview URL:** `/play/ramp-rush-mb` (unlisted). **Live game for comparison:** `/play/ramp-rush`. Until the branch is
merged and deployed, serve it from the PR branch: `npm ci && npm start`, then open `http://<computer LAN IP>:<PORT>/play/ramp-rush-mb`
on the phone (same Wi‑Fi). Add `?demo=1` if the page asks for sign-in. `?autoplay=1` is the demo shift.

Tester: ______  Date: ______  Build under test (commit SHA from the PR): ______

| | iOS Safari | Android Chrome |
|---|---|---|
| Device model | | |
| OS version | | |
| Browser version | | |
| Screen / pixel ratio | | |
| Battery saver / low-power mode on? | | |

Mark each row **PASS / FAIL / N/A** and write what you saw. Run the same row on the live game when a comparison is asked for.

## 1. Load and CSP

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 1.1 | Page loads; "PREVIEW · MoonBit" label visible; canvas draws the ramp (not blank) | | | |
| 1.2 | No error banner. (If you can attach an inspector — Safari Web Inspector from a Mac, `chrome://inspect` — console shows no errors or CSP violations; `__rampRushMb.errors()` returns `[]`) | | | |

## 2. Touch

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 2.1 | Start a shift with a tap on **Start**; clock runs | | | |
| 2.2 | Tap an arriving aircraft, then a spot on the canvas: it taxis to that spot | | | |
| 2.3 | Tap a parked aircraft: it is selected; tap the panel buttons (fuel truck, chocks, GPU, release): each responds on the first tap, no double-trigger | | | |
| 2.4 | Buttons and spot targets are comfortably tappable with a thumb (no mis-taps on neighbours) | | | |
| 2.5 | Dragging / scrolling the page around the canvas does not trigger actions; page does not zoom on double-tap of the canvas | | | |
| 2.6 | A misfuel attempt (wrong truck) shows the safety stop and a strike | | | |

## 3. Frame rate

Method: demo shift (`?autoplay=1`, press Start; wait ~20 s for the busy wave). If you have an inspector, paste:
`let n=0,t0=performance.now();(function f(){n++;performance.now()-t0<10000?requestAnimationFrame(f):console.log((n/10).toFixed(1)+' fps')})()`
Otherwise judge by eye (smooth / occasional hitch / choppy). Compare with the live game on the same device.

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 3.1 | Preview, busy wave: fps (or smooth / hitchy / choppy) | | | |
| 3.2 | Live game, same moment: fps (or impression) | | | |
| 3.3 | Aircraft and trucks move without visible stutter at 1× and 2× speed | | | |
| 3.4 | Device does not get noticeably hot after 5 minutes | | | |

## 4. Audio

The game has **no audio** (and no vibration) in either version.

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 4.1 | Silent, as expected; no audio-permission prompt appears | | | |

## 5. Rotation and resize

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 5.1 | Rotate portrait → landscape mid-shift: canvas re-fits, nothing is cut off, game keeps running | | | |
| 5.2 | Rotate back: same | | | |
| 5.3 | After rotating, taps still land on the thing under the finger (hit-testing matches the drawing) | | | |
| 5.4 | Browser toolbar showing/hiding while scrolling does not break layout | | | |
| 5.5 | Switch to another app for ~10 s and back: game is paused or resumes without a time jump or crash | | | |

## 6. Best-score carry-over

Do this on a device/browser profile where the **live** game has been played (a best score is saved in that browser). Browser
storage is per origin, so use the same host for both pages.

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 6.1 | Open `/play/ramp-rush`, note the Best score shown (score, rank, "on time") | | | |
| 6.2 | Open `/play/ramp-rush-mb` for the first time: Best shows the **same** score, with "carried over from the live game" | | | |
| 6.3 | Go back to `/play/ramp-rush`: its Best is unchanged | | | |
| 6.4 | Play a shift in the preview and beat the best: preview Best updates; live Best does **not** change | | | |
| 6.5 | Fresh browser profile / private tab with no live score: preview Best shows "Work a shift to set one" and nothing breaks | | | |

## 7. Debrief

| # | Check | iOS | Android | Notes |
|---|---|---|---|---|
| 7.1 | Finish a shift (demo `?autoplay=1` and, if you can, a real one): debrief appears with score, rank and stats | | | |
| 7.2 | End a shift by a **third strike** (misfuel three times): the debrief appears immediately | | | |
| 7.3 | End a shift by a **GPU drive-off** (release with GPU connected): major-incident debrief appears immediately | | | |
| 7.4 | Debrief controls respond to touch (first tap); "Best:" line is correct afterward | | | |

## Result

Overall: **PASS / FAIL / BLOCKED** — iOS: ______  Android: ______

Issues found (what, device, steps, screenshot link): 

1. 
2. 

Decision on promoting from preview (owner): ______
