/**
 * anchor.mjs — the Midnight side of PilotLog's tamper-evident backup. TEST NETWORKS ONLY.
 *
 * createAnchorClient(cfg) -> { anchorFingerprint(hex64) -> receipt, readAnchor(onchainRef), close() }
 *
 * Calls anchorEntry(recordHash: Bytes<32>, anchoredAt: Uint<64>) on the existing AirLog contract
 * (compact/contracts/airlog/src/airlog.compact, recompiled unchanged with compactc 0.36.0 into contract/managed).
 * On chain: the 32-byte fingerprint, a Unix time, and the submitting (operator) wallet's key. Nothing else.
 *
 * Wallet:
 *   undeployed (local standalone stack): the stack's genesis-funded dev wallet that @midnight-ntwrk/testkit-js ships for
 *     local networks (LocalTestEnvironment.genesisMintWalletSeed[0]). It only exists on a local dev chain, is public in
 *     that package, and is never printed or stored by this code.
 *   preview / preprod: cfg.seedFile must point at a wallet the operator funded. This code never creates or funds one.
 * Contract: reuses cfg.contractAddress, else the address saved in <stateDir>/deployment-<network>.json, else deploys
 * a fresh AirLog instance (local only; on a public testnet a deploy must be configured explicitly).
 *
 * Adapted from the Preview runner on PR #28's branch (pilotlog-midnight/preview/lib.mjs); none of its wallets,
 * seeds or secrets are used.
 */
import { WebSocket } from "ws";
globalThis.WebSocket ??= WebSocket;
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as Rx from "rxjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FP_RE = /^[0-9a-f]{64}$/;
const PUBLIC = {
  preview: { indexer: "https://indexer.preview.midnight.network/api/v4/graphql", indexerWS: "wss://indexer.preview.midnight.network/api/v4/graphql/ws", node: "https://rpc.preview.midnight.network", nodeWS: "wss://rpc.preview.midnight.network" },
  // The Midnight-hosted preprod endpoints were retired (Oct 2026); Blockfrost serves preprod and needs a project token.
  preprod: { indexer: "https://midnight-preprod.blockfrost.io/api/v0", indexerWS: "wss://midnight-preprod.blockfrost.io/api/v0/ws", node: "https://rpc.midnight-preprod.blockfrost.io", nodeWS: "wss://rpc.midnight-preprod.blockfrost.io", needsBlockfrost: true },
};

function refuseUnsafe() {
  if (String(process.env.NODE_ENV ?? "").toLowerCase() === "production") throw new Error("midnight-anchor refuses to run with NODE_ENV=production");
}

export function environmentFor(cfg) {
  if (cfg.network === "undeployed") {
    return {
      walletNetworkId: "undeployed", networkId: "undeployed",
      indexer: "http://127.0.0.1:" + cfg.indexerPort + "/api/v4/graphql", indexerWS: "ws://127.0.0.1:" + cfg.indexerPort + "/api/v4/graphql/ws",
      node: "http://127.0.0.1:" + cfg.nodePort, nodeWS: "ws://127.0.0.1:" + cfg.nodePort,
      proofServer: "http://127.0.0.1:" + cfg.proofServerPort, faucet: undefined,
    };
  }
  if (!PUBLIC[cfg.network]) throw new Error("midnight-anchor: test networks only (undeployed, preview, preprod)");
  const { needsBlockfrost, ...ep } = PUBLIC[cfg.network];
  if (needsBlockfrost) {
    if (!cfg.blockfrostProjectId) throw new Error("midnight-anchor: preprod needs PILOTLOG_MIDNIGHT_BLOCKFROST_PROJECT_ID (Blockfrost serves its indexer and RPC)");
    const q = "?project_id=" + encodeURIComponent(cfg.blockfrostProjectId);
    for (const k of Object.keys(ep)) ep[k] += q;
  }
  return { walletNetworkId: cfg.network, networkId: cfg.network, ...ep, proofServer: "http://127.0.0.1:" + cfg.proofServerPort, faucet: undefined };
}

const silent = { info() {}, debug() {}, warn() {}, error: console.error, trace() {}, fatal: console.error, child() { return silent; } };

export async function createAnchorClient(cfg) {
  refuseUnsafe();
  const env = environmentFor(cfg);
  const stateDir = path.resolve(cfg.stateDir || path.join(HERE, "state"));
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const testkit = await import("@midnight-ntwrk/testkit-js");
  const { FluentWalletBuilder, WalletFactory, syncWallet, MidnightWalletProvider, initializeMidnightProviders, inMemoryPrivateStateProvider, LocalTestEnvironment } = testkit;
  const { deployContract, findDeployedContract } = await import("@midnight-ntwrk/midnight-js-contracts");
  const { CompiledContract } = await import("@midnight-ntwrk/compact-js");
  const { ContractState } = await import("@midnight-ntwrk/compact-runtime");

  let seed;
  if (cfg.network === "undeployed") seed = new LocalTestEnvironment(silent).genesisMintWalletSeed[0];
  else {
    if (!cfg.seedFile || !existsSync(cfg.seedFile)) throw new Error("midnight-anchor: a public test network needs a funded wallet seed file (none configured)");
    seed = readFileSync(cfg.seedFile, "utf8").trim();
  }
  // testkit's build() logs the seed; buildWithoutStarting + startWalletFacade does not.
  const { wallet, seeds, keystore } = await FluentWalletBuilder.forEnvironment(env).withSeed(seed).buildWithoutStarting();
  seed = null;
  await WalletFactory.startWalletFacade(wallet, seeds);
  // cfg.signal (optional AbortSignal): the app adapter aborts a connection that has been syncing for too long.
  const aborted = new Promise((_, reject) => {
    if (cfg.signal?.aborted) reject(new Error("midnight-anchor: connect aborted"));
    cfg.signal?.addEventListener("abort", () => reject(new Error("midnight-anchor: connect aborted")), { once: true });
  });
  aborted.catch(() => {});
  try {
    return await Promise.race([connect(), aborted]);
  } catch (err) {
    // Stop the wallet's reconnect loops if setup fails (e.g. Midnight is down), so nothing keeps running in the background.
    await wallet.stop().catch(() => {});
    throw err;
  }

  async function connect() {
  await syncWallet(wallet, 5_000, cfg.syncTimeoutMs ?? 900_000);

  // AirLog has no private state, so an in-memory private-state store is enough: nothing is written to disk but the
  // deployment address (stateDir), and the server's working directory is never changed.
  {
    const { Contract, ledger } = await import(pathToFileURL(path.join(HERE, "contract/managed/contract/index.js")).href);
    const wp = await MidnightWalletProvider.withWallet(silent, env, wallet, seeds, keystore);
    const zkConfigPath = path.join(HERE, "contract/managed");
    const providers = initializeMidnightProviders(wp, env, { privateStateStoreName: "pilotlog-snapshot-anchor-ps", zkConfigPath });
    providers.privateStateProvider = inMemoryPrivateStateProvider();
    const compiled = CompiledContract.withCompiledFileAssets(CompiledContract.withWitnesses(CompiledContract.make("airlog", Contract), {}), zkConfigPath);

    const depFile = path.join(stateDir, "deployment-" + cfg.network + ".json");
    let address = cfg.contractAddress || (existsSync(depFile) ? JSON.parse(readFileSync(depFile, "utf8")).contractAddress : null);
    let deployed;
    if (address) deployed = await findDeployedContract(providers, { compiledContract: compiled, contractAddress: address });
    else {
      if (cfg.network !== "undeployed" && !cfg.allowDeploy) throw new Error("midnight-anchor: set PILOTLOG_MIDNIGHT_CONTRACT_ADDRESS for a public test network (deploy it once with: node testnet.mjs deploy)");
      deployed = await deployContract(providers, { compiledContract: compiled, args: [] });
      address = deployed.deployTxData.public.contractAddress;
      writeFileSync(depFile, JSON.stringify({ network: cfg.network, contractAddress: address, deployTxId: deployed.deployTxData.public.txId, deployedAt: new Date().toISOString() }, null, 2));
    }
    const readLedger = async () => {
      const st = await providers.publicDataProvider.queryContractState(address);
      return ledger(st.contractState.deserialize ? st.contractState.deserialize({ v9: ContractState }).data : st.data);
    };
    let queue = Promise.resolve();
    return {
      network: "midnight-" + cfg.network, contractAddress: address,
      /** Submit one anchor. Serialised: one transaction at a time from this wallet. */
      anchorFingerprint(fp) {
        refuseUnsafe();
        if (typeof fp !== "string" || !FP_RE.test(fp)) return Promise.reject(new TypeError("midnight-anchor: fingerprint must be 64 lowercase hex"));
        const run = async () => {
          const before = await readLedger().catch(() => null);
          const anchoredAtSec = BigInt(Math.floor(Date.now() / 1000));
          const tx = await deployed.callTx.anchorEntry(Uint8Array.from(Buffer.from(fp, "hex")), anchoredAtSec);
          const p = tx.public;
          const entryId = tx.private?.result ?? null;
          return {
            network: "midnight-" + cfg.network, contractAddress: address, txId: String(p.txId), txHash: p.txHash ? String(p.txHash) : null,
            blockHeight: p.blockHeight !== undefined ? Number(p.blockHeight) : null, blockHash: p.blockHash ? String(p.blockHash) : null,
            onchainRef: entryId !== null ? "entryStore[" + String(entryId) + "]" : (before ? "entryStore[" + String(before.nextEntryId?.lookup?.(0n) ?? "?") + "]" : null),
            anchoredAt: new Date(Number(anchoredAtSec) * 1000).toISOString(),
          };
        };
        const out = queue.then(run, run);
        queue = out.catch(() => {});
        return out;
      },
      /** Read an anchored entry back from the contract's public ledger state: { recordHash (hex), anchoredAt (sec) }. */
      async readAnchor(entryId) {
        const L = await readLedger();
        const k = BigInt(entryId);
        if (!L.entryStore.member(k)) return null;
        const e = L.entryStore.lookup(k);
        return { recordHash: Buffer.from(e.recordHash).toString("hex"), anchoredAt: Number(e.anchoredAt) };
      },
      async dust() { const s = await Rx.firstValueFrom(wallet.state()); return s.dust.balance(new Date()); },
      async close() { await wallet.stop(); },
    };
  }
  }
}
