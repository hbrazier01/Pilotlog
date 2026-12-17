/**
 * midnightAdapter.mjs — real Midnight TEST-network adapter. Anchors a snapshot fingerprint by calling
 * `anchorEntry(recordHash: Bytes<32>, anchoredAt: Uint<64>)` on the existing AirLog contract
 * (compact/contracts/airlog/src/airlog.compact), which stores only the 32-byte hash, a Unix time and the submitting
 * wallet's key. No flight data, names or account ids go on chain.
 *
 * The Midnight SDK is NOT a dependency of the app (root package.json / Docker image). It lives in the separate
 * midnight-anchor/ package (own package.json + lockfile, installed by hand for local work). This adapter imports it
 * lazily from PILOTLOG_MIDNIGHT_ANCHOR_DIR (default: <repo>/midnight-anchor).
 *
 * Networks: "undeployed" (a local standalone node + indexer + proof server in Docker; the default), "preview" or
 * "preprod". mainnet is refused. A public test network also needs PILOTLOG_MIDNIGHT_SEED_FILE pointing at a funded
 * wallet; nothing here creates, funds or stores one.
 *
 * Refuses to run with NODE_ENV=production or with the anchoring flag off (checked at creation AND on every call).
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertAnchorAllowed, assertFingerprint, AnchorRefusedError } from "./adapter.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
export const TEST_NETWORKS = Object.freeze(["undeployed", "preview", "preprod"]);

export function midnightConfigFromEnv(env = process.env) {
  const network = String(env.PILOTLOG_MIDNIGHT_NETWORK ?? "undeployed").trim().toLowerCase();
  if (!TEST_NETWORKS.includes(network)) throw new AnchorRefusedError("Midnight anchoring runs on test networks only (" + TEST_NETWORKS.join(", ") + "), not " + network);
  if (network !== "undeployed" && !env.PILOTLOG_MIDNIGHT_SEED_FILE) throw new AnchorRefusedError("a public test network needs PILOTLOG_MIDNIGHT_SEED_FILE (a funded test wallet); none is configured");
  return {
    network,
    dir: path.resolve(env.PILOTLOG_MIDNIGHT_ANCHOR_DIR || path.join(REPO_ROOT, "midnight-anchor")),
    indexerPort: Number(env.PILOTLOG_MIDNIGHT_INDEXER_PORT || 8088),
    nodePort: Number(env.PILOTLOG_MIDNIGHT_NODE_PORT || 9944),
    proofServerPort: Number(env.PILOTLOG_MIDNIGHT_PROOF_SERVER_PORT || 6300),
    stateDir: env.PILOTLOG_MIDNIGHT_STATE_DIR || null,
    contractAddress: env.PILOTLOG_MIDNIGHT_CONTRACT_ADDRESS || null,
    seedFile: env.PILOTLOG_MIDNIGHT_SEED_FILE || null,
  };
}

export function createMidnightTestnetAdapter({ env = process.env, loader = null } = {}) {
  assertAnchorAllowed(env);
  const cfg = midnightConfigFromEnv(env);
  let clientP = null;
  const client = () => (clientP ??= (async () => {
    const mod = loader ? await loader(cfg) : await import(pathToFileURL(path.join(cfg.dir, "anchor.mjs")).href);
    return mod.createAnchorClient(cfg);
  })().catch((err) => { clientP = null; throw err; }));
  return {
    name: "midnight", network: "midnight-" + cfg.network,
    async anchor(fingerprint) {
      assertAnchorAllowed(env);
      const fp = assertFingerprint(fingerprint);
      const c = await client();
      return c.anchorFingerprint(fp);
    },
    async close() { if (clientP) { const c = await clientP.catch(() => null); await c?.close?.(); } },
  };
}
