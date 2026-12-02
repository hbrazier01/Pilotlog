# Midnight Ledger v9 upgrade

Status: phase 1 (server runtime). Matches the `@midnightntwrk/ledger-v9` **1.0.1** stack proven in the CFI passkey spike on Preview.

## Phase 1: what this upgrade changes

Everything the deployed server installs (root `package.json`, which the Dockerfile and CI use):

| Package | Before | After |
|---|---|---|
| Ledger | `@midnight-ntwrk/ledger-v8` 8.0.3 | `@midnightntwrk/ledger-v9` **1.0.1** (exact pin, plus an `overrides` entry) |
| Address format | `@midnight-ntwrk/wallet-sdk-address-format` 3.1.0 | `@midnightntwrk/wallet-sdk-address-format` **4.0.0** |
| Midnames | `@midnames/sdk` ^2.0.0 (resolved 2.0.0, ledger v8 / midnight-js 4) | `@midnames/sdk` **2.1.0** (ledger v9 / midnight-js 5 / compact-runtime 0.21) |

The `overrides` entry keeps a single `ledger-v9` copy in the tree. `midnight-js-protocol` 5.0.0 pins 1.0.0 by itself. Two copies break WASM `instanceof` checks (`expected instance of LedgerParameters`), which the spike hit. A test checks the lockfile for this.

### Breaking changes and how they were handled

1. **The scope was renamed** from `@midnight-ntwrk/*` to `@midnightntwrk/*` for the ledger and wallet-sdk packages. Imports were updated in `walletVerify.mjs`, `readApi.mjs` (midname shielded/unshielded checks) and the tests.
2. **Keys and signatures are tagged objects.** In v9, `sampleSigningKey`, `signatureVerifyingKey`, `signData`, `verifySignature` and `addressFromKey` take or return `{ tag: 'schnorr' | 'ecdsa', value: hex }`, not bare hex strings. Passing bare hex now throws. `verifyWalletSignature` maps the DApp connector `scheme` to the ledger tag.
3. **ECDSA (secp256k1, SHA-256) is new** alongside BIP-340 Schnorr. The DApp connector v4 `Signature.scheme` can be `ecdsa_secp256k1_sha256`. Wallet sign-in and linking now accept it.
   - The verifying key is still bound to the claimed `mn_addr_…` through `addressFromKey`.
   - Lengths are checked per scheme: Schnorr has a 32-byte key, ECDSA a 33-byte SEC1 key, and both have a 64-byte `r||s` signature.
   - Unknown schemes are refused. An omitted scheme still means `schnorr_bip340`.
4. **Wallets linked before the upgrade keep working.** A Schnorr key's hex and address are identical under v8 and v9. A fixture signed with ledger-v8 8.0.3 is verified under v9 in `test/midnight-ledger-v9.test.mjs`.

No HTML, client JS or CSP changes. The browser still sends the connector `Signature` object unchanged.

## Phase 2: not in this upgrade (needs a decision)

The CLI/deploy package and the browser anchoring bundle still use ledger v8 / midnight-js 4:

- `pilotlog-cli/package.json` (its own lockfile; not installed by CI or the Docker image): `@midnight-ntwrk/ledger-v8` 8.0.3, midnight-js 4.0.4, compact-js 2.5.0, compact-runtime 0.15.0, and wallet-sdk 2.x/3.x.
- `public/js/midnight-sdk.js`, built from `pilotlog-cli/src/midnight-browser-sdk.mjs` by `npm run build:midnight-sdk`.
- The AirLog contract in `compact/contracts/airlog`, compiled for compact-runtime 0.15.0 and deployed on preprod (`deployment.json`).

Moving these to midnight-js 5 / compact-runtime 0.21 / ledger v9 takes four steps:

1. Recompile AirLog with a ledger-9 compactc (the spike used 0.36.0). This gives new verifier keys.
2. **Deploy a new contract.** That costs testnet DUST and changes the live contract address.
3. Rebuild the browser bundle.
4. Port `wallet-connect.ts` / `deployed.ts` to wallet-sdk 5 (`@midnightntwrk/wallet-sdk`).

Because step 2 changes what production points at, it is a separate PR that needs the repo owner's approval.

`@midnightntwrk/ledger-v8` 8.1.3 also remains in the tree transitively. `compact-js` 3 / `midnight-js-protocol` 5 ship multi-ledger support. PilotLog code no longer imports it.

## Known pre-existing issue (not caused by this upgrade)

Midname lookups against preprod already fail on `main`. The indexer answers HTTP 410 with both `@midnames/sdk` 2.0.0 and 2.1.0. The server catches the error and falls back. This needs a follow-up to point midnames at a live indexer (`configureNetwork`).
