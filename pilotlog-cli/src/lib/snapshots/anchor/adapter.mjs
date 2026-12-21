/**
 * adapter.mjs — the anchor adapter interface, its safety guard and the deterministic fake used by unit tests.
 *
 * An adapter is { name, network, anchor(fingerprintHex) -> Promise<AnchorReceipt> }.
 *   - anchor() receives ONE argument: the snapshot's 64-char lowercase hex SHA-256 fingerprint. Never flight records,
 *     names, account ids or anything else. assertFingerprint() enforces the shape at the boundary.
 *   - AnchorReceipt = { network, contractAddress, txId, blockHeight?, blockHash?, onchainRef?, anchoredAt (ISO) }.
 *   - Any throw is a failed attempt; the queue records it and retries later. Import never waits on it.
 *
 * Every adapter (fake included) refuses to run when NODE_ENV=production or when PILOTLOG_ENABLE_MIDNIGHT_ANCHOR is off.
 */
import { createHash } from "node:crypto";
import { midnightAnchorEnabled } from "../flag.mjs";

export const FINGERPRINT_RE = /^[0-9a-f]{64}$/;

export class AnchorRefusedError extends Error {
  constructor(message) { super(message); this.name = "AnchorRefusedError"; this.code = "anchor_refused"; }
}

export function assertFingerprint(fp) {
  if (typeof fp !== "string" || !FINGERPRINT_RE.test(fp)) throw new TypeError("anchor adapters accept only a 64-char lowercase hex SHA-256 fingerprint");
  return fp;
}

/** Throws unless anchoring may run here: not production, and the anchoring flag (with the snapshot flag) is on. */
export function assertAnchorAllowed(env = process.env) {
  if (String(env.NODE_ENV ?? "").trim().toLowerCase() === "production") throw new AnchorRefusedError("Midnight anchoring is test-network only and refuses to run with NODE_ENV=production");
  if (!midnightAnchorEnabled(env)) throw new AnchorRefusedError("Midnight anchoring is off (PILOTLOG_ENABLE_SNAPSHOT_BACKUP and PILOTLOG_ENABLE_MIDNIGHT_ANCHOR must both be on)");
}

/**
 * Deterministic fake for tests and screenshots. Same fingerprint -> same tx id. `failTimes` makes the first N calls
 * throw (to exercise retry). `calls` records every argument list it was given.
 */
export function createFakeAnchorAdapter({ env = process.env, failTimes = 0, clock = () => new Date(), startHeight = 1000 } = {}) {
  let failures = failTimes;
  let height = startHeight;
  const calls = [];
  return {
    name: "fake", network: "fake-midnight (unit tests, not a blockchain)", calls,
    async anchor(...args) {
      calls.push(args);
      assertAnchorAllowed(env);
      const fp = assertFingerprint(args[0]);
      if (failures > 0) { failures -= 1; throw new Error("fake adapter: simulated network failure"); }
      height += 1;
      return {
        network: this.network,
        contractAddress: "fake-" + createHash("sha256").update("fake-airlog-contract").digest("hex").slice(0, 59),
        txId: createHash("sha256").update("fake-midnight-tx:" + fp).digest("hex"),
        blockHeight: height,
        blockHash: createHash("sha256").update("fake-block:" + height).digest("hex"),
        onchainRef: "entry:" + (height - startHeight - 1),
        anchoredAt: clock().toISOString(),
      };
    },
  };
}

/** Adapter chosen from the environment. Returns null when anchoring is off (nothing anchors). */
export async function adapterFromEnv(env = process.env) {
  if (!midnightAnchorEnabled(env)) return null;
  assertAnchorAllowed(env);
  const kind = String(env.PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER ?? "midnight").trim().toLowerCase();
  if (kind === "fake") return createFakeAnchorAdapter({ env });
  if (kind === "midnight") {
    const { createMidnightTestnetAdapter } = await import("./midnightAdapter.mjs");
    return createMidnightTestnetAdapter({ env });
  }
  throw new AnchorRefusedError("unknown PILOTLOG_MIDNIGHT_ANCHOR_ADAPTER: " + kind);
}
