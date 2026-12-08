#!/usr/bin/env bash
# Reproducible build for the Ramp Rush MoonBit preview.
#
#   ./moonbit/ramprush-mb/build.sh           build + copy the artifact into public/js/ramprush-mb/, refresh the receipt
#   ./moonbit/ramprush-mb/build.sh --check   build into a temp dir and FAIL if the committed artifact differs (used by CI)
#
# Pipeline: moon test --target js  ->  moon build --target js --release  ->  esbuild --minify  ->  ramprush_mb.js.
# The minified artifact is committed, so Railway and the Node test job never need MoonBit; the "MoonBit rebuild"
# CI job installs the pinned toolchain below and runs --check. `moon prove` runs when Z3 is on PATH (local only).
set -euo pipefail
MODE="build"; [[ "${1:-}" == "--check" ]] && MODE="check"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${HERE}/../.." && pwd)"

# ---- pinned toolchain (see docs/ramp-rush-mb-receipt.md) ----
PINNED_MOON="moon 0.1.20261207 (454d7df 2026-12-07)"
PINNED_MOONC="moonc v1.0.0-rc2+ca74ebe6d (2026-12-04)"
PINNED_ESBUILD="0.24.2"

if ! command -v moon >/dev/null 2>&1; then
  if [[ -x "${MOON_HOME:-${HOME}/.moon}/bin/moon" ]]; then export PATH="${MOON_HOME:-${HOME}/.moon}/bin:${PATH}"; else
    echo "ERROR: moon not found. Install the pinned toolchain: see moonbit/ramprush-mb/README.md" >&2; exit 1; fi
fi
GOT_MOON="$(moon version | head -1)"
GOT_MOONC="$(moon version --all | grep '^moonc' | head -1 | sed -E 's/[[:space:]]+[~/].*$//')"
if [[ "${GOT_MOON}" != "${PINNED_MOON}" || "${GOT_MOONC}" != "${PINNED_MOONC}" ]]; then
  echo "TOOLCHAIN MISMATCH: have '${GOT_MOON}' / '${GOT_MOONC}', pinned '${PINNED_MOON}' / '${PINNED_MOONC}'." >&2
  if [[ "${MOONBIT_ALLOW_TOOLCHAIN_DRIFT:-}" != "1" ]]; then
    echo "Install the pinned toolchain, or re-pin deliberately (edit PINNED_* here + docs/ramp-rush-mb-receipt.md, rebuild, commit)." >&2
    exit 3
  fi
  echo "MOONBIT_ALLOW_TOOLCHAIN_DRIFT=1: continuing with the toolchain above." >&2
fi

cd "${HERE}"
moon test --target js
moon build --target js --release --deny-warn src/web
RAW="${HERE}/_build/js/release/build/src/web/web.js"
test -s "${RAW}"
TMP="$(mktemp -d)"; trap 'rm -rf "${TMP}"' EXIT
(cd "${ROOT}" && npx --yes "esbuild@${PINNED_ESBUILD}" "${RAW}" --minify --format=esm --target=es2022 --legal-comments=none --outfile="${TMP}/ramprush_mb.js" --log-level=warning)
node --check "${TMP}/ramprush_mb.js"
DEST="${ROOT}/public/js/ramprush-mb/ramprush_mb.js"
echo "moonc output: $(wc -c <"${RAW}") B raw; minified artifact: $(wc -c <"${TMP}/ramprush_mb.js") B, sha256 $(sha256sum "${TMP}/ramprush_mb.js" | cut -d' ' -f1)"

if [[ "${MODE}" == "check" ]]; then
  if cmp -s "${TMP}/ramprush_mb.js" "${DEST}"; then
    echo "OK: committed public/js/ramprush-mb/ramprush_mb.js is byte-identical to a fresh build from source."
    exit 0
  fi
  echo "FAIL: committed public/js/ramprush-mb/ramprush_mb.js differs from a fresh build of moonbit/ramprush-mb." >&2
  echo "committed sha256: $(sha256sum "${DEST}" | cut -d' ' -f1)" >&2
  echo "rebuilt   sha256: $(sha256sum "${TMP}/ramprush_mb.js" | cut -d' ' -f1)" >&2
  echo "Run ./moonbit/ramprush-mb/build.sh and commit the artifact and docs/ramp-rush-mb-receipt.md." >&2
  exit 1
fi

cp "${TMP}/ramprush_mb.js" "${DEST}"
if command -v z3 >/dev/null 2>&1; then
  moon prove src/kernel | tee "${HERE}/src/kernel/moon-prove.receipt.txt"
else
  echo "z3 not on PATH: skipping moon prove (kernel proofs stay as last recorded in src/kernel/moon-prove.receipt.txt)" >&2
fi
cd "${ROOT}" && node scripts/ramp-rush-mb-receipt.mjs
