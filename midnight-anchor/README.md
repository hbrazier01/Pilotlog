# midnight-anchor

Midnight **test-network** anchoring for PilotLog's tamper-evident backup (see `docs/snapshot-backup.md`).
Separate package: not installed by CI or the app's Docker image. Never used in production (the app adapter refuses
`NODE_ENV=production`).

- `anchor.mjs` — `createAnchorClient(cfg)`: `anchorFingerprint(hex64)` calls `anchorEntry` on the AirLog contract.
- `contract/` — `compact/contracts/airlog/src/airlog.compact`, unchanged, compiled with compactc 0.36.0 (`scripts/compile.sh`).
- `compose.local.yml` + `stack.env` — local standalone stack (node, indexer, proof server), network id `undeployed`.
- `e2e-local.mjs` — anchors a sample fingerprint through the app's adapter and reads it back from contract state.

```sh
npm install && npm run stack:up && npm run e2e:local && npm run stack:down
```
