/**
 * testnet.mjs — one-time operator steps for a PUBLIC Midnight test network (preview by default). TEST TOKENS ONLY.
 *
 *   node testnet.mjs status          unshielded address (public), tNIGHT / tDUST balances, unregistered NIGHT UTXOs
 *   node testnet.mjs register-dust   register the wallet's tNIGHT for tDUST generation (needs faucet tNIGHT first)
 *   node testnet.mjs deploy          deploy the unchanged AirLog contract with this wallet; saves state/deployment-<network>.json
 *   node testnet.mjs anchor <hex64>  anchor one fingerprint and read it back from the contract's ledger
 *
 * Env: PILOTLOG_MIDNIGHT_NETWORK (preview | preprod), PILOTLOG_MIDNIGHT_SEED_FILE (a 0600 file OUTSIDE any repo),
 *      PILOTLOG_MIDNIGHT_PROOF_SERVER_PORT (6300), PILOTLOG_MIDNIGHT_BLOCKFROST_PROJECT_ID (preprod only).
 * This script never creates, prints or logs a seed, never funds a wallet and never runs with NODE_ENV=production.
 * Funding is done by a person on the official faucet (it needs a captcha).
 */
import { WebSocket } from "ws";
globalThis.WebSocket ??= WebSocket;
import { readFileSync, existsSync, statSync } from "node:fs";
import * as Rx from "rxjs";
import { environmentFor, createAnchorClient } from "./anchor.mjs";

if (String(process.env.NODE_ENV ?? "").toLowerCase() === "production") { console.error("refusing: NODE_ENV=production"); process.exit(2); }
const network = String(process.env.PILOTLOG_MIDNIGHT_NETWORK || "preview").toLowerCase();
if (!["preview", "preprod"].includes(network)) { console.error("testnet.mjs is for preview or preprod only"); process.exit(2); }
const cfg = {
  network, seedFile: process.env.PILOTLOG_MIDNIGHT_SEED_FILE, proofServerPort: Number(process.env.PILOTLOG_MIDNIGHT_PROOF_SERVER_PORT || 6300),
  blockfrostProjectId: process.env.PILOTLOG_MIDNIGHT_BLOCKFROST_PROJECT_ID || null, contractAddress: process.env.PILOTLOG_MIDNIGHT_CONTRACT_ADDRESS || null,
  stateDir: process.env.PILOTLOG_MIDNIGHT_STATE_DIR || null, syncTimeoutMs: 1_800_000,
};
if (!cfg.seedFile || !existsSync(cfg.seedFile)) { console.error("set PILOTLOG_MIDNIGHT_SEED_FILE to the wallet's seed file"); process.exit(2); }
if ((statSync(cfg.seedFile).mode & 0o077) !== 0) { console.error("seed file must be chmod 600"); process.exit(2); }

async function openWallet() {
  const env = environmentFor(cfg);
  const { FluentWalletBuilder, WalletFactory, syncWallet } = await import("@midnight-ntwrk/testkit-js");
  let seed = readFileSync(cfg.seedFile, "utf8").trim();
  const { wallet, seeds, keystore } = await FluentWalletBuilder.forEnvironment(env).withSeed(seed).buildWithoutStarting();
  seed = null;
  await WalletFactory.startWalletFacade(wallet, seeds);
  const state = await syncWallet(wallet, 5_000, cfg.syncTimeoutMs);
  return { wallet, keystore, state };
}
async function night() { return (await import("@midnight-ntwrk/midnight-js-protocol/v9")).unshieldedToken().raw; }
function summary(state, raw) {
  const coins = state.unshielded.availableCoins.filter((c) => c.utxo.type === raw);
  return {
    tNIGHT: String(state.unshielded.balances[raw] ?? 0n), tDUST: String(state.dust.balance(new Date())),
    nightUtxos: coins.length, unregisteredNightUtxos: coins.filter((c) => c.meta.registeredForDustGeneration === false).length,
  };
}

const [cmd, arg] = process.argv.slice(2);
const out = (o) => console.log("RESULT " + JSON.stringify(o));
if (cmd === "status") {
  const { wallet, keystore, state } = await openWallet();
  out({ network, unshieldedAddress: keystore.getBech32Address().asString(), ...summary(state, await night()) });
  await wallet.stop();
} else if (cmd === "register-dust") {
  const { wallet, keystore, state } = await openWallet();
  const raw = await night();
  out({ network, phase: "before-registration", unshieldedAddress: keystore.getBech32Address().asString(), ...summary(state, raw) });
  const unregistered = state.unshielded.availableCoins.filter((c) => c.utxo.type === raw && c.meta.registeredForDustGeneration === false);
  if (!unregistered.length) { out({ network, registered: 0, note: "nothing to register (no tNIGHT yet, or already registered)", ...summary(state, raw) }); await wallet.stop(); process.exit(0); }
  const recipe = await wallet.registerNightUtxosForDustGeneration(unregistered, keystore.getPublicKey(), (p) => keystore.signDataAsync(p));
  const txId = await wallet.submitTransaction(await wallet.finalizeRecipe(recipe));
  out({ network, registered: unregistered.length, registrationTxId: String(txId) });
  // Wait (up to 10 min) for tDUST to start accruing.
  const s2 = await Rx.firstValueFrom(wallet.state().pipe(Rx.filter((s) => s.dust.balance(new Date()) > 0n), Rx.timeout(600_000))).catch(() => null);
  out({ network, ...(s2 ? summary(s2, raw) : { note: "registration submitted; tDUST not visible yet" }) });
  await wallet.stop();
} else if (cmd === "deploy") {
  const c = await createAnchorClient({ ...cfg, allowDeploy: true, contractAddress: null });
  out({ network, contractAddress: c.contractAddress, deployment: c.deployment ?? null });
  await c.close();
} else if (cmd === "anchor") {
  if (!/^[0-9a-f]{64}$/.test(arg || "")) { console.error("usage: node testnet.mjs anchor <64 lowercase hex>"); process.exit(2); }
  const c = await createAnchorClient(cfg);
  const receipt = await c.anchorFingerprint(arg);
  const id = /entryStore\[(\d+)\]/.exec(receipt.onchainRef || "")?.[1];
  const back = id !== undefined ? await c.readAnchor(id) : null;
  out({ receipt, readBack: back, matches: back?.recordHash === arg });
  await c.close();
} else { console.error("usage: node testnet.mjs status | register-dust | deploy | anchor <hex64>"); process.exit(2); }
process.exit(0);
