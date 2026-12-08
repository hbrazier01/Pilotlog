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

The page shell is `public/js/ramprush-mb/shell.js` (DOM only, plus `migrate.js`, the read-only one-time carry-over of the live
game's saved best scores into the preview's own storage key); the page + headers are
`pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs`.

## Build

Pinned toolchain: `moon 0.1.20261207 (454d7df 2026-12-07)` / `moonc v1.0.0-rc2+ca74ebe6d (2026-12-04)` / esbuild `0.24.2`
(official free installer: `curl -fsSL https://cli.moonbitlang.com/install/unix.sh | bash`; Z3 4.13.4 only for `moon prove`).
MoonBit's CDN only serves `latest` and `nightly` (older versions return 403), so the version cannot be requested, only
**asserted**: `build.sh` exits 3 with `TOOLCHAIN MISMATCH` on anything else. To re-pin deliberately, edit the `PINNED_*`
lines in `build.sh` and the table in `docs/ramp-rush-mb-receipt.md`, rebuild and commit. From the repo root:

```sh
./moonbit/ramprush-mb/build.sh           # tests, release build, esbuild minify, write artifact, prove (if z3 on PATH), refresh receipt
./moonbit/ramprush-mb/build.sh --check   # same build into a temp dir; fails if the committed artifact differs (what CI runs)
```

The minified `public/js/ramprush-mb/ramprush_mb.js` is committed; Railway and the Node test job don't need MoonBit.
CI job **MoonBit rebuild check** installs the toolchain, runs `build.sh --check` and re-runs `moon prove`
(only when MoonBit-related paths changed). After changing any `.mbt` file, run the build script and commit the artifact
and `docs/ramp-rush-mb-receipt.md`, otherwise `npm test` fails on the receipt hashes and CI fails on the rebuild.

## Run locally

```sh
npm ci && npm start          # then open http://localhost:<PORT>/play/ramp-rush-mb  (?autoplay=1 for the demo shift)
```

FPS comparison (emulated mobile): `PUPPETEER_EXECUTABLE_PATH=/path/to/chrome node scripts/ramp-rush-mb-fps.mjs 4`.
