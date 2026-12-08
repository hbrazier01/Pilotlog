# Ramp Rush (MoonBit preview) — receipt

Preview route: `/play/ramp-rush-mb` (unlisted, `noindex`). The live `/play/ramp-rush` and every one of its files
(`public/js/ramprush/*`, `pilotlog-cli/src/lib/ramprush/*`, its tests and docs) are unchanged. Arcade game, not
line-service training. Modelled on the receipts in Selûne v0.5.0 (SelûneCraft): say what is **proven**, what is
**tested**, and what is **not covered**, bound to hashes of the exact sources and artifacts.

## Toolchain (pinned)

| tool | version |
|---|---|
| moon | `moon 0.1.20261126 (ccd306a 2026-11-26)` |
| moonc | `moonc v1.0.0-rc1+3c0520448 (2026-11-26)` |
| Z3 (for `moon prove` only) | `4.13.4` |
| target | `--target js --release` (ES module, `link.js.format = "esm"`) |

Build: `moonbit/ramprush-mb/build.sh` (runs `moon test --target js`, `moon build`, copies the artifact byte-for-byte,
runs `moon prove` when Z3 is on PATH, regenerates the hash block below). **The compiled artifact is committed**, so
CI and Railway never need MoonBit; `test/ramp-rush-mb.test.mjs` fails if a recorded hash no longer matches.

## CSP

JS target only: the preview is served with **exactly the same strict CSP as the live game** (asserted equal in
tests): `script-src 'self'`, `style-src 'self'`, no `'unsafe-inline'`, no `'unsafe-eval'`, **no
`'wasm-unsafe-eval'`**. No global CSP change. The compiled module contains no `eval`, `new Function` or
`WebAssembly`. (A wasm-gc build would need `'wasm-unsafe-eval'` on this one route; it was not shipped.)

## Proven (`moon prove`, Z3, no axioms) — 11 goals, 1 of 1 package

`moonbit/ramprush-mb/src/kernel/kernel.mbt` (pure integers, zero imports). The game model routes every one of
these decisions through the kernel, so the contracts hold for the code that actually runs:

| function | contract |
|---|---|
| `fuel_matches` | true **iff** truck grade = placard grade (100LL↔piston, JET-A↔turbine); otherwise MISFUEL stop |
| `clearance_ok` | true **iff** span_a + span_b + 20 ≤ 2·pitch (exactly span/2 + span/2 + 10 ft ≤ pitch) |
| `spot_fits` | true **iff** span ≤ spot limit |
| `release_outcome` | never "released" with the GPU connected or with any readiness item missing; GPU on + ready ⇒ major incident |
| `add_strike` / `strikes_end_shift` | strikes increase by one; shift ends **iff** strikes ≥ 3 |
| `combo_steps` (+ `combo_steps_monotone`) | multiplier steps clamped to [0, 10] (≤ 2×) and monotone in the streak |
| `rank_index` | 0..3 thresholds 2000 / 4500 / 8000; three strikes or a major incident caps at Line Tech |
| `late_points` | late pay is exactly ¼ of base points |
| `adjacent` | spot neighbours **iff** indices differ by one |

Last proof run: `moonbit/ramprush-mb/src/kernel/moon-prove.receipt.txt` (`Succeeded: 11 goals proved`).

## Tested

- **MoonBit tests** (`moon test --target js`, 16 tests): kernel tables (exhaustive fuel matrix, clearance over all
  game spans vs. the floating-point formula); state transitions queued → taxiIn → parked → taxiOut → gone; fuel
  matching (misfuel strikes, unknown truck); bad-ticket catch (+75); three-strike end; GPU drive-off major
  incident; wingtip clearance vs. won't-fit; slot timers (missed slot −60 + combo reset, late pay 25 %, divert after
  +15 s); on-time scoring incl. quick-turn 1.5× and combo multiplier; tug pushback; determinism; geometry and
  hit-testing; draw-call structure via a recording Canvas.
- **Node tests against the compiled output** (`test/ramp-rush-mb.test.mjs`, 9 tests, part of `npm test`):
  - *Differential parity*: 22 full demo shifts (11 seeds × standard/short) and 5 mid-shift snapshots end in a state
    **deep-equal** to the live `model.js` + `autoplay.js` — every aircraft field, timer, equipment slot, score,
    stat and log message. The MoonBit Mulberry32 PRNG is bit-identical to the JS one.
  - *Render parity*: the full canvas draw-call stream (every method call, argument and style assignment, > 2,000
    calls across 7 frames) equals the live `render.js` output for the same state.
  - API rules (misfuel, catch, full turn, slot miss, GPU drive-off), input mapping (pointer → hit-test → marshal,
    keyboard 1–8/C/F/J/G/R/Space/P/X), frame loop (dt clamp to 0.1 s, pause, 2× speed, debrief flag).
  - Route + headers: 200 with the strict CSP (equal to the live one), `X-Robots-Tag: noindex`, no inline
    script/style/handlers, assets served with JS/CSS MIME; live `/play/ramp-rush` unchanged; neither the top nav
    nor the `/play` hub links the preview.
  - Receipt: every hash in the block below is recomputed and must match.
- **Headless browser smoke** (`test/ramp-rush-mb-browser.test.mjs`, skipped in CI like the live one because CI
  sets `PUPPETEER_SKIP_DOWNLOAD`; passed locally with Chrome 156): full turn by clicks + keyboard, misfuel strike,
  canvas click marshal, debrief + best score, demo shift, mobile layout, **touch taps on the canvas** (marshal +
  select), zero console errors, CSP violations or off-origin requests.

## Not covered

- Not proven: anything with floating point (the clock, slot timers, time bonus, poses, rendering), the PRNG, the
  traffic mix, the autoplay policy, the DOM shell (`shell.js`), browser behaviour. These are tested (above) or not
  at all.
- Raster output is not compared pixel-for-pixel; parity is at the canvas-API call level.
- No real-device testing. Frame rates in the PR are Chrome device emulation with CDP CPU throttling.
- The receipt binds sources ↔ hashes and artifact ↔ hash, but CI cannot rebuild the artifact from source (no
  MoonBit in CI); a matching artifact hash proves "this is the committed build", the rebuild is a local step.
- The MoonBit runtime seeds its internal hash-table hasher once at load (`crypto.getRandomValues`, `Math.random`
  fallback); it never reaches game state.
- Known intended difference from live: when a player action ends the shift (third strike, GPU drive-off) the
  preview shows the debrief immediately; the live build only raises it from the clock tick, which skips finished
  shifts. Best shifts use a separate `localStorage` key (`pilotlog.ramprush-mb.v1.*`).

## Hashes

<!-- receipt:begin (generated by scripts/ramp-rush-mb-receipt.mjs; do not edit by hand) -->

### Source tree

Source-tree digest (sha256 over the lines below): `e392cc0d2b4cf578daff7cf95aca0b922de44c8f16a3b8f65b67a932a5a0232e`

| sha256 | source |
|---|---|
| `90212bc7a376004ade87b98f2d5fd58dca8e83de93ccdb7f6197a3bbaae6a71d` | `moonbit/ramprush-mb/build.sh` |
| `5c8e22449eaa22ad2c7581b08cd5db687780a9eacc54ea20db60878192a2391a` | `moonbit/ramprush-mb/moon.mod` |
| `63a2acecc3f161aeab5136a18bad5b49266aeb5fdf6adfe4a2e88f344ffc262c` | `moonbit/ramprush-mb/src/kernel/kernel.mbt` |
| `aada6d48fdc330e463f3a177f677f2664dd5430338a8e428c12561d885b593a5` | `moonbit/ramprush-mb/src/kernel/kernel_wbtest.mbt` |
| `d8188ab7f1d78564246f46e226967c4eef574d679deb401e2f401ee58c0896d8` | `moonbit/ramprush-mb/src/kernel/moon.pkg` |
| `a400573cf2aa3cc1d62c712aa6ce2a301d1f946953a514d32fb4867e45aa5210` | `moonbit/ramprush-mb/src/model/autoplay.mbt` |
| `685ff20b5bc06dee95cfded8eb2e26791ab693c7b9b3db3be0a9cd1a4f199eb2` | `moonbit/ramprush-mb/src/model/json.mbt` |
| `1c9da3bfdf447811237b386b6be9b21233af72ae5dd46bf230563c4e5e8ccd32` | `moonbit/ramprush-mb/src/model/model.mbt` |
| `97200b6172a0114f38d0358a70cd8fecd26324b11e094c92575843d8f0c58b57` | `moonbit/ramprush-mb/src/model/model_wbtest.mbt` |
| `e5137a0f6fa3530703ae6736fa8fe3513ec3663b80cee2a3a83abcc08d52f2e4` | `moonbit/ramprush-mb/src/model/moon.pkg` |
| `817c4abda2e7a0e2bbb8506e1d24a36bcde001d19d28c826ce2ba8d24b39b625` | `moonbit/ramprush-mb/src/render/moon.pkg` |
| `c6f4c8fd5f5eb9a60210f3ce9f40dbd025760bf8f229da86da70bfd26e520b17` | `moonbit/ramprush-mb/src/render/render.mbt` |
| `2ed462964a7e001682afd6f4b69c7f32fc52e4ed69e025e2036e0825cc9b8e5e` | `moonbit/ramprush-mb/src/render/render_wbtest.mbt` |
| `fdb5bd2427753814851a72241aa5056c61a4f94ecb3c0402f5b7a7ce8b97c62b` | `moonbit/ramprush-mb/src/web/canvas_js.mbt` |
| `5feff44a1d54310fd0e3371d936862f54e23dcba2e1df11849f51ba9d5ad6299` | `moonbit/ramprush-mb/src/web/game.mbt` |
| `fa95d9f3559dabeaf5b56b969693e1942981bae845af06df7ffcc092f95094b0` | `moonbit/ramprush-mb/src/web/moon.pkg` |

### Artifacts

| sha256 | artifact | raw bytes | gzip -9 bytes |
|---|---|---:|---:|
| `25a42094fcbc80f5990d85a676fa91b808389f83ba59de4edef41869359733c3` | `public/js/ramprush-mb/ramprush_mb.js` | 199698 | 30453 |
| `248ec79b79dec51ab9c2b80c5a51ea9f4d40243646a107a054c3930af0017c86` | `public/js/ramprush-mb/shell.js` | 14352 | 5462 |
| `511e2c3f9fd34daf0255e227cfb64495750d8dd547bbc5ceac9ff7c308b69348` | `public/js/ramprush-mb/preview.css` | 508 | 358 |
| `c58db957d344ec8562e56ceac7794629c0d54a307ce5f55c8bb59130791ba886` | `pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs` | 7270 | 2987 |

### Live JS version (for size comparison; unchanged by this preview)

| sha256 | file | raw bytes | gzip -9 bytes |
|---|---|---:|---:|
| `440c251aa8bd0f063bd4c21bc98480205ab2f588772a9241ff25f842a85b8181` | `public/js/ramprush/model.js` | 21602 | 6950 |
| `c4d51f1c42d9eb4196e842e656044b1b2760c80e627120054c3462e0bebed7fb` | `public/js/ramprush/autoplay.js` | 1864 | 868 |
| `6f95e3d4ea4a22d6ae471cde62a46a821cd84a0af975429775060376d957bbd3` | `public/js/ramprush/render.js` | 13819 | 4513 |
| `45d05bd0e7cbbd8095224b93cbe250480b4f6ef4b03e2289e6480d1304e494b5` | `public/js/ramprush/game.js` | 17674 | 6350 |

Game JavaScript shipped: MoonBit preview 214050 B raw / 35915 B gzip (ramprush_mb.js + shell.js) vs live 54959 B raw / 18681 B gzip (4 modules, gzip summed per file). Both unminified, as served.
<!-- receipt:end -->
