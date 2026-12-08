# Ramp Rush (MoonBit preview) — receipt

Preview route: `/play/ramp-rush-mb` (unlisted, `noindex`). The live `/play/ramp-rush` and every one of its files
(`public/js/ramprush/*`, `pilotlog-cli/src/lib/ramprush/*`, its tests and docs) are unchanged. Arcade game, not
line-service training. Modelled on the receipts in Selûne v0.5.0 (SelûneCraft): say what is **proven**, what is
**tested**, and what is **not covered**, bound to hashes of the exact sources and artifacts.

## Toolchain (pinned)

| tool | version |
|---|---|
| moon | `moon 0.1.20261207 (454d7df 2026-12-07)` |
| moonc | `moonc v1.0.0-rc2+ca74ebe6d (2026-12-04)` |
| esbuild (minifier) | `0.24.2` (exact, via `npx esbuild@0.24.2`) |
| Z3 (for `moon prove` only) | `4.13.4` |
| target | `--target js --release` (ES module, `link.js.format = "esm"`) → `esbuild --minify --format=esm --target=es2022 --legal-comments=none` |

Build: `moonbit/ramprush-mb/build.sh` runs `moon test --target js`, `moon build`, minifies with esbuild, writes the
artifact, runs `moon prove` when Z3 is on PATH and regenerates the hash block below. The script **refuses to run on any
other moon/moonc version** (exit 3; `MOONBIT_ALLOW_TOOLCHAIN_DRIFT=1` overrides for deliberate re-pinning).
**The minified artifact is committed**, so Railway and the Node test job never need MoonBit; `test/ramp-rush-mb.test.mjs`
fails if a recorded hash no longer matches.

**Rebuild check in CI** (`MoonBit rebuild check` job in `.github/workflows/ci.yml`): installs the official MoonBit
release, asserts the exact versions above, runs `build.sh --check` (rebuild → minify → `cmp` with the committed
artifact) and fails if they differ. *How the pin works:* MoonBit's CDN only serves `latest` (older versions return 403),
so the version cannot be requested, only **asserted**. If upstream moves on, the job fails loudly with a
"TOOLCHAIN MISMATCH" message instead of silently building with something else; re-pin deliberately (edit the
`PINNED_*` lines in `build.sh`, rebuild, commit). The job only runs when a MoonBit-related path changed, so unrelated PRs
are not broken by an upstream release. The receipt hash test remains the always-on fallback.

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
- **Best-score carry-over** (`test/ramp-rush-mb-migrate.test.mjs`, 8 tests, part of `npm test`): copies `best` + `recent` from
  the live key into an empty preview key, sanitises them, is idempotent, never overwrites an existing preview store,
  ignores missing/malformed records, swallows storage errors, and a recording storage double proves the **live key is
  never written, rewritten or removed** (the only mutation is one `setItem` on the preview key).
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
  select), zero console errors, CSP violations or off-origin requests; plus a real-page carry-over test (seed the live
  key, load the preview, see the best score, reload, visit the live page: live key byte-identical throughout).

## Not covered

- Not proven: anything with floating point (the clock, slot timers, time bonus, poses, rendering), the PRNG, the
  traffic mix, the autoplay policy, the DOM shell (`shell.js`), browser behaviour. These are tested (above) or not
  at all.
- Raster output is not compared pixel-for-pixel; parity is at the canvas-API call level.
- No real-device testing yet. Frame rates in the PR are Chrome device emulation with CDP CPU throttling. The
  checklist for iOS Safari and Android Chrome is `docs/ramp-rush-mb-device-test-plan.md` (results still empty).
- The receipt binds sources ↔ hashes ↔ artifacts; reproducibility from source is checked by the CI rebuild job, whose
  strength is bounded by the version *assertion* (see above), not a download pin.
- The MoonBit runtime seeds its internal hash-table hasher once at load (`crypto.getRandomValues`, `Math.random`
  fallback); it never reaches game state.
- Debrief on a shift-ending action (third strike, GPU drive-off): the live game had a bug where the debrief only appeared
  from the clock tick; it was fixed on main (PR #48) and the preview already showed it immediately, so the two now
  behave the same (the MoonBit model sets the end flag in the action; the shell takes the debrief the same frame).
  Best shifts use a separate `localStorage` key (`pilotlog.ramprush-mb.v1.*`), seeded once from the live key (above).

## Hashes

<!-- receipt:begin (generated by scripts/ramp-rush-mb-receipt.mjs; do not edit by hand) -->

### Source tree

Source-tree digest (sha256 over the lines below): `68029f9f27a6e6aae7e8cf81aeec40b89efcc6a74c9ea9e7bcd4bc4c8f7e7b9e`

| sha256 | source |
|---|---|
| `415bfb7b91d0debd4c6ade0ce2df33a468139db1244ed8f29266bdfa99fd6b70` | `moonbit/ramprush-mb/build.sh` |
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
| `c8f6e3d60e764b6bbfed94a2b5d9aa42823ec7931d07bac4b897965c6d670aad` | `public/js/ramprush-mb/ramprush_mb.js` | 56928 | 19461 |
| `b88eef078ce7b585c3ada35fa7278c4c01d16b9131833821c052865b18343f62` | `public/js/ramprush-mb/shell.js` | 14741 | 5606 |
| `b6a2d30c8d6ef56853802a5c2a98d565a96d4f42858fadfa6d4f5cdc35dc49f7` | `public/js/ramprush-mb/migrate.js` | 2354 | 1001 |
| `511e2c3f9fd34daf0255e227cfb64495750d8dd547bbc5ceac9ff7c308b69348` | `public/js/ramprush-mb/preview.css` | 508 | 358 |
| `c58db957d344ec8562e56ceac7794629c0d54a307ce5f55c8bb59130791ba886` | `pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs` | 7270 | 2987 |

### Live JS version (for size comparison; unchanged by this preview)

| sha256 | file | raw bytes | gzip -9 bytes |
|---|---|---:|---:|
| `440c251aa8bd0f063bd4c21bc98480205ab2f588772a9241ff25f842a85b8181` | `public/js/ramprush/model.js` | 21602 | 6950 |
| `c4d51f1c42d9eb4196e842e656044b1b2760c80e627120054c3462e0bebed7fb` | `public/js/ramprush/autoplay.js` | 1864 | 868 |
| `6f95e3d4ea4a22d6ae471cde62a46a821cd84a0af975429775060376d957bbd3` | `public/js/ramprush/render.js` | 13819 | 4513 |
| `85a7042e0de3e5692ba96005a78735bcdee26fdf6ace1cc84ca9b7fc031a80a1` | `public/js/ramprush/game.js` | 17833 | 6417 |

Game JavaScript shipped: MoonBit preview 74023 B raw / 26068 B gzip (ramprush_mb.js minified by esbuild + shell.js + migrate.js, both as served; gzip summed per file) vs live 55118 B raw / 18748 B gzip (4 modules, unminified, as served).
<!-- receipt:end -->
