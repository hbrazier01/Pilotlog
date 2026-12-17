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
    // preprod's public indexer/RPC are served by Blockfrost and need a (free) project token; preview needs none.
    blockfrostProjectId: env.PILOTLOG_MIDNIGHT_BLOCKFROST_PROJECT_ID || null,
    // One anchoring attempt (wallet connect + sync + prove + submit) may take this long before it counts as failed.
    attemptTimeoutMs: Math.max(1_000, Number(env.PILOTLOG_MIDNIGHT_ATTEMPT_TIMEOUT_MS || 600_000)),
    // A first wallet sync on Preview replays the chain (~16 min observed). A connection still syncing when an attempt
    // times out keeps going in the background for the next attempt, until it has been connecting this long.
    connectTimeoutMs: Math.max(1_000, Number(env.PILOTLOG_MIDNIGHT_CONNECT_TIMEOUT_MS || 3_600_000)),
    // The SDK's own wallet-sync deadline. It used to be a fixed 15 min inside midnight-anchor, which a first Preview sync
    // (~16-20 min) overran, failing every attempt. It now follows the connect timeout.
    get syncTimeoutMs() { return this.connectTimeoutMs; },
  };
}

export function createMidnightTestnetAdapter({ env = process.env, loader = null } = {}) {
  assertAnchorAllowed(env);
  const cfg = midnightConfigFromEnv(env);
  let clientP = null;
  let ready = false;
  let startedAt = 0;
  let ctrl = null;
  const drop = () => {
    const p = clientP, c = ctrl;
    clientP = null; ready = false; ctrl = null;
    c?.abort();
    p?.then((x) => x?.close?.()).catch(() => {});
  };
  const client = () => {
    if (!clientP) {
      const mine = (ctrl = new AbortController());
      startedAt = Date.now();
      clientP = (async () => {
        const mod = loader ? await loader(cfg) : await import(pathToFileURL(path.join(cfg.dir, "anchor.mjs")).href);
        const c = await mod.createAnchorClient({ ...cfg, signal: mine.signal });
        if (ctrl === mine) ready = true;
        return c;
      })();
      clientP.catch(() => { if (ctrl === mine) { clientP = null; ready = false; ctrl = null; } });
    }
    return clientP;
  };
  return {
    name: "midnight", network: "midnight-" + cfg.network,
    async anchor(fingerprint) {
      assertAnchorAllowed(env);
      const fp = assertFingerprint(fingerprint);
      // If Midnight is down the SDK keeps reconnecting instead of failing, so every attempt is bounded. On timeout the
      // attempt fails (the queue backs off and retries). A connected client that hung mid-transaction is dropped; a
      // connection that is still syncing is kept for the next attempt unless it has exceeded connectTimeoutMs.
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const wasReady = ready;
          const giveUp = wasReady || Date.now() - startedAt >= cfg.connectTimeoutMs;
          if (giveUp) drop();
          reject(new Error(wasReady
            ? "Midnight did not answer within " + Math.round(cfg.attemptTimeoutMs / 1000) + " s (attempt timed out)"
            : "Midnight did not answer within " + Math.round(cfg.attemptTimeoutMs / 1000) + " s (attempt timed out while connecting" + (giveUp ? "; connection reset" : "; still syncing for the next attempt") + ")"));
        }, cfg.attemptTimeoutMs);
        timer.unref?.();
      });
      try {
        return await Promise.race([(async () => (await client()).anchorFingerprint(fp))(), timeout]);
      } finally { clearTimeout(timer); }
    },
    async close() { if (clientP) { const c = await clientP.catch(() => null); await c?.close?.(); } },
  };
}
