# Ramp Rush — MoonBit preview core

MoonBit rebuild of the Ramp Rush game (`/play/ramp-rush`) served as a preview at `/play/ramp-rush-mb`.
Structure follows SelûneCraft in Selûne v0.5.0: a pure, proof-enabled kernel; a game core; a renderer behind an
abstract canvas trait; a thin browser package exporting an ES-module API to a small JS page shell.

| package | what |
|---|---|
| `src/kernel` | pure-integer safety/scoring rules with `proof_ensure` contracts (`moon prove`, Z3) |
| `src/model` | deterministic game model + demo autoplay (port of `public/js/ramprush/model.js` / `autoplay.js`) |
| `src/render` | ramp geometry, hit-testing and the frame renderer over a `Canvas` trait (port of `render.js`) |
| `src/web` | JS-only: binds `Canvas` to `CanvasRenderingContext2D` via `extern "js"`, owns the frame loop, input mapping and view state, `#export_name` API |

The page shell is `public/js/ramprush-mb/shell.js` (DOM only); the page + headers are
`pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs`.

## Build

Pinned toolchain: `moon 0.1.20261126` / `moonc v1.0.0-rc1` (official free installer:
`curl -fsSL https://cli.moonbitlang.com/install/unix.sh | bash`). From the repo root:

```sh
./moonbit/ramprush-mb/build.sh          # tests, release build, copy artifact, prove (if z3 on PATH), refresh receipt
```

The compiled `public/js/ramprush-mb/ramprush_mb.js` is committed; CI and Railway don't need MoonBit.
After changing any `.mbt` file, run the build script and commit the artifact and `docs/ramp-rush-mb-receipt.md`,
otherwise `npm test` fails on the receipt hashes.

## Run locally

```sh
npm ci && npm start          # then open http://localhost:<PORT>/play/ramp-rush-mb  (?autoplay=1 for the demo shift)
```

FPS comparison (emulated mobile): `PUPPETEER_EXECUTABLE_PATH=/path/to/chrome node scripts/ramp-rush-mb-fps.mjs 4`.
