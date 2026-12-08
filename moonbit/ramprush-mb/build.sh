#!/usr/bin/env bash
# Reproducible build for the Ramp Rush MoonBit preview.
#   moon build --target js --release  ->  public/js/ramprush-mb/ramprush_mb.js (committed, byte-identical copy)
# Also runs the MoonBit tests (JS target) and, when Z3 is on PATH, `moon prove` on the integer kernel.
# CI and Railway never run this: the compiled artifact is committed and test/ramp-rush-mb.test.mjs checks its
# SHA-256 against docs/ramp-rush-mb-receipt.md, so a stale artifact fails `npm test`.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${HERE}/../.." && pwd)"
if ! command -v moon >/dev/null 2>&1; then
  if [[ -x "${HOME}/.moon/bin/moon" ]]; then export PATH="${HOME}/.moon/bin:${PATH}"; else
    echo "ERROR: moon not found (install: https://www.moonbitlang.com/download — see moonbit/ramprush-mb/README.md)" >&2; exit 1; fi
fi
PINNED="moon 0.1.20261126"
GOT="$(moon version | head -1)"
if [[ "${GOT}" != "${PINNED}"* ]]; then echo "WARNING: built with '${GOT}', receipt pinned to '${PINNED}'" >&2; fi
cd "${HERE}"
moon fmt --check >/dev/null 2>&1 || echo "note: moon fmt would reformat some files" >&2
moon test --target js
moon build --target js --release --deny-warn src/web
OUT="${HERE}/_build/js/release/build/src/web/web.js"
test -s "${OUT}"
cp "${OUT}" "${ROOT}/public/js/ramprush-mb/ramprush_mb.js"
node --check "${ROOT}/public/js/ramprush-mb/ramprush_mb.js"
if command -v z3 >/dev/null 2>&1; then
  moon prove src/kernel | tee "${HERE}/src/kernel/moon-prove.receipt.txt"
else
  echo "z3 not on PATH: skipping moon prove (kernel proofs stay as last recorded in src/kernel/moon-prove.receipt.txt)" >&2
fi
cd "${ROOT}" && node scripts/ramp-rush-mb-receipt.mjs
