#!/bin/sh
# Recompile the existing AirLog contract (compact/contracts/airlog/src/airlog.compact, unchanged) for compact-runtime 0.21
# / ledger v9. Needs compactc 0.36.0 on PATH (or COMPACTC=/path/to/compactc). Output: contract/managed (committed).
set -eu
cd "$(dirname "$0")/.."
mkdir -p contract
cp ../compact/contracts/airlog/src/airlog.compact contract/airlog.compact
"${COMPACTC:-compactc}" contract/airlog.compact contract/managed
