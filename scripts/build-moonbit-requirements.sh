#!/usr/bin/env bash
# Rebuild the MoonBit rules kernel (slice 3: solo / cross-country requirements) and its receipt.
# Prototype computation, not an FAA determination.
#
# Needs (free, pinned in docs/moonbit-wb.md): the MoonBit toolchain on PATH (moon/moonc) and Z3 for
# `moon prove` (Z3PATH=/path/to/z3 or z3 on PATH). CI and Railway do NOT need any of this: the
# compiled JS (public/js/rules/requirements-kernel.mbt.js) and the receipt are committed.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOD="$ROOT/moonbit/rules"
OUT="$ROOT/public/js/rules/requirements-kernel.mbt.js"
REPORTS="$(mktemp -d)"
trap 'rm -rf "$REPORTS"' EXIT
export LC_ALL=C TZ=UTC

cd "$MOD"
moon fmt --check
for t in js wasm-gc native; do moon test --target "$t" --deny-warn; done

# Proofs: math-integer prelude (default) and machine-integer prelude (models Int32 overflow).
# moon caches proof results without keying on the prelude, so clear verif/ between runs.
rm -rf _build/verif
env -u MOON_PROVE_PRELUDE_OVERRIDE moon prove || true
cp _build/verif/reqs/reqs.proof.json "$REPORTS/math.json"
# Committed WhyML snapshot (audited in CI) and the precedence audit (scripts/moonbit-mlw-audit.mjs): a finding fails the build.
cp _build/verif/reqs/*.mlw "$MOD/reqs/reqs.proof.mlw"
node "$ROOT/scripts/moonbit-mlw-audit.mjs" --json "$MOD/reqs/reqs.proof.mlw" > "$REPORTS/audit.json"
rm -rf _build/verif
MOON_PROVE_PRELUDE_OVERRIDE="$(dirname "$(command -v moon)")/../lib/prelude_proof_machine_int" moon prove || true
cp _build/verif/reqs/reqs.proof.json "$REPORTS/machine.json"
rm -rf _build/verif

moon build --target js --release
cp _build/js/release/build/jsapi_reqs/jsapi_reqs.js "$OUT"
moon build --target wasm-gc --release   # size comparison only; not shipped (strict CSP)

cd "$ROOT"
node scripts/moonbit-requirements-receipt.mjs --math "$REPORTS/math.json" --machine "$REPORTS/machine.json" --audit "$REPORTS/audit.json" \
  --wasm-gc "$MOD/_build/wasm-gc/release/build/jsapi_reqs/jsapi_reqs.wasm"
echo "OK: $OUT, docs/moonbit-requirements-receipt.json, docs/moonbit-requirements-receipt.md"
