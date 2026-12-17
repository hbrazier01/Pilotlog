/**
 * e2e-local.mjs — anchor one fingerprint on the LOCAL Midnight standalone stack through the app's real adapter, then read
 * it back from the contract's public state and check the stored 32 bytes equal the fingerprint.
 *
 *   npm run stack:up && npm run e2e:local      (from midnight-anchor/, after npm install)
 *
 * Prints only public facts (network, contract address, tx id, block, entry). Writes state/e2e-result.json.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { createMidnightTestnetAdapter } from "../pilotlog-cli/src/lib/snapshots/anchor/midnightAdapter.mjs";
import { canonicalizeLogbook } from "../pilotlog-cli/src/lib/snapshots/canonical.mjs";

const env = { ...process.env, PILOTLOG_ENABLE_SNAPSHOT_BACKUP: "true", PILOTLOG_ENABLE_MIDNIGHT_ANCHOR: "true", PILOTLOG_MIDNIGHT_NETWORK: "undeployed" };
if (String(env.NODE_ENV || "").toLowerCase() === "production") throw new Error("refusing: NODE_ENV=production");
const sample = [{ id: "e2e0000000000001", date: "2026-09-02", aircraftId: "N0000X", from: "KXYZ", to: "KXYZ", totalTime: 1.2, dual: 1.2, remarks: "SAMPLE e2e" }];
const { fingerprint } = canonicalizeLogbook(sample);
const t0 = Date.now();
const adapter = createMidnightTestnetAdapter({ env });
const receipt = await adapter.anchor(fingerprint);
const { createAnchorClient } = await import("./anchor.mjs");
const { midnightConfigFromEnv } = await import("../pilotlog-cli/src/lib/snapshots/anchor/midnightAdapter.mjs");
const reader = await createAnchorClient({ ...midnightConfigFromEnv(env), contractAddress: receipt.contractAddress });
const m = /entryStore\[(\d+)\]/.exec(receipt.onchainRef || "");
const onchain = m ? await reader.readAnchor(m[1]) : null;
const result = { fingerprint, receipt, onchain, onchainMatches: onchain?.recordHash === fingerprint, ms: Date.now() - t0 };
mkdirSync(new URL("./state/", import.meta.url), { recursive: true });
writeFileSync(new URL("./state/e2e-result.json", import.meta.url), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await reader.close(); await adapter.close();
process.exit(result.onchainMatches ? 0 : 1);
