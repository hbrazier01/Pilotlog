# MoonBit spike: weight & balance + density altitude

> **SAMPLE - not for flight planning.** This is a prototype spike with a generic, made-up four-seat
> single ("SAMPLE-4S"). It is not FAA-approved, it does not replace the aircraft's POH/AFM or an
> instructor, and it must never be used to load or plan a real flight.

Question being tested: does MoonBit fit PilotLog for small, safety-critical math, the way Selune v0.5.0
uses it (one MoonBit codebase compiled to JS/Wasm, `moon prove` contracts, and hash-bound receipts that
say what is proven, what is tested and what is not covered)?

- Demo page: `/cockpit/wb?demo=1` (404 without `?demo=1`, not linked from the cockpit nav, reads no account data).
- Receipt: [moonbit-wb-receipt.md](moonbit-wb-receipt.md) / [moonbit-wb-receipt.json](moonbit-wb-receipt.json).
- Tests: `test/moonbit-wb.test.mjs` (runs under `npm test`; needs no MoonBit toolchain).

## Layout

| Path | What |
|---|---|
| `moonbit/wbda/kernel/` | Proven kernel (`proof_enabled = true`): `wb.mbt`, `da.mbt`, logic predicates in `kernel_spec.mbtp`, MoonBit tests |
| `moonbit/wbda/jsapi/` | JS-facing glue (range checks, Int → Int64, packs results). Not proven; tested |
| `public/js/wb/wbda-kernel.mbt.js` | **Committed** output of `moon build --target js --release` (ES module) |
| `public/js/wb/wbda.js` | Adapter: rounds user input onto the kernel grid, formats results, station-limit warnings |
| `public/js/wb/sample-aircraft.js` | Generic SAMPLE aircraft (stations, arms, envelope, edge reasons) |
| `public/js/wb/wb-page.js`, `wb.css` | Page wiring (external module + stylesheet; no inline code) |
| `pilotlog-cli/src/lib/wb/wbPage.mjs` | Page markup + strict CSP headers; route in `cockpitRoutes.mjs` |
| `scripts/build-moonbit-wb.sh` | fmt check → tests on js/wasm-gc/native → `moon prove` (both preludes) → JS build → receipt |
| `scripts/moonbit-wb-receipt.mjs` | Writes the receipt (sha256 of sources + artifact, proof verdicts, tested / not covered) |

## Math and units

The proven kernel uses exact integers only (the `moon prove` prelude has no floating point):
weight in 0.1 lb, arm in 0.01 in, moment = weight × arm, fuel in 0.1 US gal at 6.0 lb/gal,
altimeter in 0.01 inHg, OAT in 0.1 °C.

**Weight & balance.** Six fixed stations (basic empty, front seats, rear seats, baggage A, baggage B,
fuel). Total weight W = Σ wᵢ, total moment M = Σ wᵢ·armᵢ, CG = M / W. The envelope is a polygon of
(arm, weight) vertices listed counter-clockwise. The loaded point (M/W, W) is checked against every
edge k → k+1 with the 2-D cross product multiplied by W > 0, which keeps its sign and removes the division:

    cross_k · W = (x_j − x_k)(W − y_k)·W − (y_j − y_k)(M − x_k·W)   ≥ 0  ⇔ inner side of edge k

PASS means the point is on the inner side of (or on) every edge; for a convex counter-clockwise envelope
that is exactly "inside or on the boundary". FAIL reports the first violated edge, which the SAMPLE data
maps to a reason (aft limit, forward limit, sloped forward limit, max gross, minimum weight). Seat,
baggage and fuel-capacity maximums are adapter-side warnings (tested, not proven).

**Density altitude** (standard rule-of-thumb approximation):

    PA  = field elevation + (29.92 − altimeter inHg) × 1000 ft
    ISA = 15 °C − 2 °C per 1000 ft of PA          (= 15 − PA/500)
    DA  ≈ PA + 120 ft × (OAT − ISA)

In kernel units this is exact: DA × 100 = 124·PA + 1200·OAT₀.₁ − 180000. The approximation ignores
humidity; over 0–8,000 ft, 29.42–30.42 inHg and −10…40 °C it stays within ~550 ft of the NWS
density-altitude formula (largest at 8,000 ft / 40 °C), which the tests check (< 600 ft). POH
performance charts govern.

## What is proven vs. tested

See the receipt for the authoritative, hash-bound list. In short, under the default (math-integer)
prelude **all 13 kernel functions/lemmas are machine-proven** (`moon prove` → Why3 → Z3): total weight
is exactly the station sum; total moment is exactly Σ w·arm; PASS ⇔ the loaded point is on the inner
side of every envelope edge (and the reported edge really is the first failing one); PA, ISA deviation
and DA match their formulas; DA is strictly increasing in OAT (exactly 12 ft per 0.1 °C) and in PA;
PA is strictly decreasing in altimeter setting; standard day gives DA = field elevation.

Under the machine-integer prelude (Int64 overflow modeled) the DA functions, the lemmas and the
weight sums prove too, but Z3 times out on the overflow bounds of the multiplications in
`station_moment` and `first_violation` (nonlinear arithmetic). Those are covered by input-range
checks in the glue (inputs are capped far below Int64 limits) and by tests, not by proof.

A mutation check was done by hand: flipping the monotonicity lemma (`d1 > d2`) or adding a false
postcondition (`res == -1`) to `first_violation` makes `moon prove` fail.

## Toolchain (pinned, free)

| Tool | Version | Notes |
|---|---|---|
| moon | 0.1.20261126 (ccd306a) | official installer: `curl -fsSL https://cli.moonbitlang.com/install/unix.sh \| bash` (installs the current release; check with `moon version --all`) |
| moonc | v1.0.0-rc1+3c0520448 (2026-11-26) | ships `moonc-prove` and the Why3-based proof preludes in `~/.moon/lib/prelude_proof*` |
| Z3 | 4.13.4 (x64-glibc-2.35 release zip, sha256 `93f91f9c6f4a00a041c19fc7a74adc1f441c8244ce70d486e19abcd89c6a014b`) | `moon prove` needs one of Z3 / CVC5 / Alt-Ergo on PATH or via `Z3PATH` |
| Node | 20 in CI / Docker | runs only the compiled JS |

**CI / Railway choice:** the compiled JS (`public/js/wb/wbda-kernel.mbt.js`) is committed, so CI and
the Docker image need no MoonBit or Z3. The receipt test fails if a source or the artifact changes
without re-running `scripts/build-moonbit-wb.sh`.

Rebuild:

    export PATH="$HOME/.moon/bin:$PATH" Z3PATH=/path/to/z3
    ./scripts/build-moonbit-wb.sh
    npm test

## CSP impact

None. The page uses the same strict policy as other PilotLog pages (`script-src 'self'`,
`style-src 'self'`, no `unsafe-inline`, `unsafe-eval` or `wasm-unsafe-eval`). The JS target is plain
ES-module JavaScript (Int64 is emulated with `BigInt`), so nothing is evaluated at runtime. The Wasm-GC
build is smaller (≈1.7 KB vs ≈8.3 KB raw) but is **not shipped**: instantiating Wasm would need
`wasm-unsafe-eval` on this route plus JS glue for array arguments.

## Sizes (release build)

| Target | Raw | gzip -9 | Shipped |
|---|---|---|---|
| JS (`wbda-kernel.mbt.js`) | 8,338 B | 1,694 B | yes |
| Wasm-GC (`jsapi.wasm`) | 1,731 B | 1,017 B | no (CSP) |

## Rough edges found

- `moon prove` caches results without keying on `MOON_PROVE_PRELUDE_OVERRIDE`; clear `_build/verif`
  between math-int and machine-int runs (the build script does).
- In contracts `→` binds looser than `&&`: `a && (b → c) && d → e` silently became one big implication
  until each implication was split into its own `proof_ensure` (the weak version still "proved").
- Contract-free `#proof_pure` helpers are opaque to Z3 (their bodies use program-level Int64 ops),
  and recursive spec functions can't carry `proof_decrease` + contracts yet, so "sum of N stations" over
  an array couldn't be stated; the kernel uses six fixed stations instead. Specs live in `.mbtp`
  `predicate`s, which are transparent.
- No floating point in the proof prelude, so everything proven is fixed-point integer math.
- `moon.mod.json` / `moon.pkg.json` are rejected by this toolchain (new `moon.mod` / `moon.pkg` DSL),
  `link.js.exports` is deprecated in favor of `#export_name`, which requires
  `pkgtype(kind: "foreign_library")`. `moon fmt` rewrites `Int` to `Int32` in contracts.
