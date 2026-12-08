#!/usr/bin/env bash
# Rebuild the MoonBit W&B + density altitude spike and its receipt.
# SAMPLE - not for flight planning.
#
# Needs (free, pinned in docs/moonbit-wb.md): the MoonBit toolchain on PATH (moon/moonc) and Z3 for
# `moon prove` (Z3PATH=/path/to/z3 or z3 on PATH). CI and Railway do NOT need any of this: the
# compiled JS (public/js/wb/wbda-kernel.mbt.js) and the receipt are committed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOD="$ROOT/moonbit/wbda"
OUT="$ROOT/public/js/wb/wbda-kernel.mbt.js"
REPORTS="$(mktemp -d)"
trap 'rm -rf "$REPORTS"' EXIT
export LC_ALL=C TZ=UTC

cd "$MOD"
moon fmt --check
for t in js wasm-gc native; do moon test --target "$t" --deny-warn; done

# Proofs: math-integer prelude (default) and machine-integer prelude (models Int64 overflow).
# moon caches proof results without keying on the prelude, so clear verif/ between runs.
rm -rf _build/verif
env -u MOON_PROVE_PRELUDE_OVERRIDE moon prove || true
cp _build/verif/kernel/kernel.proof.json "$REPORTS/math.json"
rm -rf _build/verif
MOON_PROVE_PRELUDE_OVERRIDE="$(dirname "$(command -v moon)")/../lib/prelude_proof_machine_int" moon prove || true
cp _build/verif/kernel/kernel.proof.json "$REPORTS/machine.json"
rm -rf _build/verif

moon build --target js --release
cp _build/js/release/build/jsapi/jsapi.js "$OUT"
moon build --target wasm-gc --release   # size comparison only; not shipped (see docs/moonbit-wb.md)

cd "$ROOT"
node scripts/moonbit-wb-receipt.mjs --math "$REPORTS/math.json" --machine "$REPORTS/machine.json" \
  --wasm-gc "$MOD/_build/wasm-gc/release/build/jsapi/jsapi.wasm"
echo "OK: $OUT, docs/moonbit-wb-receipt.json, docs/moonbit-wb-receipt.md"
