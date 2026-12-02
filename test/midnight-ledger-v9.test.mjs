/**
 * Midnight Ledger v9 upgrade (@midnightntwrk/ledger-v9 1.0.1, was @midnight-ntwrk/ledger-v8 8.0.3).
 * Covers the breaking changes PilotLog depends on: tagged keys/signatures, ECDSA alongside BIP-340 Schnorr,
 * the package scope rename, a single ledger-v9 copy in the tree, and backward compatibility with wallet
 * signatures and addresses made under ledger v8. No network, no Postgres.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPublicKey, verify as nodeVerify } from 'node:crypto';
import * as L from '@midnightntwrk/ledger-v9';
import { UnshieldedAddress, MidnightBech32m } from '@midnightntwrk/wallet-sdk-address-format';
import {
  SIGNATURE_SCHEMES, challengeMessage, decodeUnshieldedAddress, signedMessageBytes, verifyWalletSignature,
} from '../pilotlog-cli/src/lib/accounts/walletVerify.mjs';

const root = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

// Produced once with @midnight-ntwrk/ledger-v8 8.0.3 + wallet-sdk-address-format 3.1.0 from a throwaway
// sampleSigningKey that was discarded. Only public data: an address, a message, a signature and its verifying key.
const V8_FIXTURE = {
  "network": "preprod",
  "address": "mn_addr_preprod1ck38sxma8053l2mzurjetvd6gq2dlyan6fkv549n3zj2uur5wx2sc800gn",
  "message": "PilotLog sign-in\nDomain: pilotlog.test\nIntent: login\nAddress: mn_addr_preprod1ck38sxma8053l2mzurjetvd6gq2dlyan6fkv549n3zj2uur5wx2sc800gn\nNonce: v8-fixture-nonce\nIssued: 2026-12-01T00:00:00.000Z\nSigning proves you control this wallet. It costs nothing and sends no transaction.",
  "signature": {
    "signature": "7019595ca34c49ee3d46a588a169b505f1d5bc46c5b37b567b2b9ddc945de85126e047e420c0602cb6f27735001a6fdc632b650c2d86cbb7c747063e301e49cf",
    "verifyingKey": "992217325fdbe3c601d5643eaf27d0f3e51b20fc6c3a3a2c063b06f7b77cd1c9"
  }
};

function wallet(kind = 'schnorr') {
  const sk = L.sampleSigningKey(kind);
  const vk = L.signatureVerifyingKey(sk);
  const address = UnshieldedAddress.codec.encode('preprod', new UnshieldedAddress(Buffer.from(L.addressFromKey(vk), 'hex'))).asString();
  const scheme = kind === 'ecdsa' ? 'ecdsa_secp256k1_sha256' : 'schnorr_bip340';
  return { sk, vk, address, sign: (m) => ({ scheme, signature: L.signData(sk, signedMessageBytes(m)).value, verifyingKey: vk.value }) };
}
const msg = (address) => challengeMessage({ intent: 'login', address, nonce: 'n', issuedAt: 't', domain: 'd' });

test('deps: ledger-v9 1.0.1 and address-format 4.0.0 pinned; legacy @midnight-ntwrk/ledger-v8 gone', () => {
  const pkg = readJson('package.json');
  assert.equal(pkg.dependencies['@midnightntwrk/ledger-v9'], '1.0.1');
  assert.equal(pkg.dependencies['@midnightntwrk/wallet-sdk-address-format'], '4.0.0');
  assert.equal(pkg.overrides?.['@midnightntwrk/ledger-v9'], '1.0.1');
  assert.equal(pkg.dependencies['@midnight-ntwrk/ledger-v8'], undefined);
  assert.equal(pkg.dependencies['@midnight-ntwrk/wallet-sdk-address-format'], undefined);
  assert.equal(pkg.scripts.test, 'node --test test/*.test.mjs');
});

test('lockfile: exactly one @midnightntwrk/ledger-v9 copy, at 1.0.1 (two copies break instanceof checks)', () => {
  const lock = readJson('package-lock.json');
  const copies = Object.entries(lock.packages).filter(([k]) => k.endsWith('node_modules/@midnightntwrk/ledger-v9'));
  assert.deepEqual(copies.map(([k, v]) => [k, v.version]), [['node_modules/@midnightntwrk/ledger-v9', '1.0.1']]);
  assert.equal(lock.packages['node_modules/@midnight-ntwrk/ledger-v8'], undefined, 'legacy-scope ledger-v8 should be out of the tree');
  assert.equal(readJson('node_modules/@midnightntwrk/ledger-v9/package.json').version, '1.0.1');
});

test('v9 API shape: keys and signatures are { tag, value } objects, not bare hex', () => {
  for (const kind of ['schnorr', 'ecdsa']) {
    const sk = L.sampleSigningKey(kind);
    const vk = L.signatureVerifyingKey(sk);
    const sig = L.signData(sk, Buffer.from('x'));
    for (const o of [sk, vk, sig]) { assert.equal(o.tag, kind); assert.match(o.value, /^[0-9a-f]+$/); }
    assert.equal(vk.value.length, SIGNATURE_SCHEMES[kind === 'ecdsa' ? 'ecdsa_secp256k1_sha256' : 'schnorr_bip340'].vkHex);
    assert.equal(sig.value.length, 128);
    assert.match(L.addressFromKey(vk), /^[0-9a-f]{64}$/);
    assert.equal(L.verifySignature(vk, Buffer.from('x'), sig), true);
  }
  assert.throws(() => L.addressFromKey(L.signatureVerifyingKey(L.sampleSigningKey()).value), 'bare hex keys are rejected in v9');
});

test('backward compat: a wallet signature + address made under ledger v8 still verify under v9', async () => {
  const { network, address, message, signature } = V8_FIXTURE;
  assert.equal(await verifyWalletSignature({ address, message, signature, network }), true);
  await assert.rejects(verifyWalletSignature({ address, message: message + ' ', signature, network }), /does not verify/);
  // Same 32-byte payload, so wallets linked before the upgrade keep matching their stored address.
  assert.equal(await decodeUnshieldedAddress(address, network), L.addressFromKey({ tag: 'schnorr', value: signature.verifyingKey }));
});

test('schnorr_bip340: explicit or omitted scheme verifies; wrong key / tampered / wrong network rejected', async () => {
  const a = wallet(), b = wallet();
  const m = msg(a.address);
  assert.equal(await verifyWalletSignature({ address: a.address, message: m, signature: a.sign(m), network: 'preprod' }), true);
  const { scheme: _omit, ...noScheme } = a.sign(m);
  assert.equal(await verifyWalletSignature({ address: a.address, message: m, signature: noScheme, network: 'preprod' }), true);
  const upper = { ...a.sign(m) }; upper.signature = upper.signature.toUpperCase(); upper.verifyingKey = upper.verifyingKey.toUpperCase();
  assert.equal(await verifyWalletSignature({ address: a.address, message: m, signature: upper, network: 'preprod' }), true);
  await assert.rejects(verifyWalletSignature({ address: a.address, message: m, signature: b.sign(m), network: 'preprod' }), /does not belong/);
  await assert.rejects(verifyWalletSignature({ address: a.address, message: m + 'x', signature: a.sign(m), network: 'preprod' }), /does not verify/);
  await assert.rejects(verifyWalletSignature({ address: a.address, message: m, signature: a.sign(m), network: 'mainnet' }), /mainnet/);
});

test('ecdsa_secp256k1_sha256 (new in v9): verifies and is bound to its own address', async () => {
  const e = wallet('ecdsa'), s = wallet('schnorr');
  const m = msg(e.address);
  assert.equal(await verifyWalletSignature({ address: e.address, message: m, signature: e.sign(m), network: 'preprod' }), true);
  await assert.rejects(verifyWalletSignature({ address: e.address, message: m + 'x', signature: e.sign(m), network: 'preprod' }), /does not verify/);
  await assert.rejects(verifyWalletSignature({ address: s.address, message: m, signature: e.sign(m), network: 'preprod' }), /does not belong/);
  await assert.rejects(verifyWalletSignature({ address: e.address, message: m, signature: wallet('ecdsa').sign(m), network: 'preprod' }), /does not belong/);
});

test('scheme confusion is rejected: lengths are checked per scheme; unknown schemes refused', async () => {
  const e = wallet('ecdsa'), s = wallet('schnorr');
  const me = msg(e.address), ms = msg(s.address);
  await assert.rejects(verifyWalletSignature({ address: e.address, message: me, signature: { ...e.sign(me), scheme: 'schnorr_bip340' }, network: 'preprod' }), /right length/);
  await assert.rejects(verifyWalletSignature({ address: s.address, message: ms, signature: { ...s.sign(ms), scheme: 'ecdsa_secp256k1_sha256' }, network: 'preprod' }), /right length/);
  for (const scheme of ['ecdsa', 'schnorr', '', 'toString', '__proto__', 'hasOwnProperty'])
    await assert.rejects(verifyWalletSignature({ address: s.address, message: ms, signature: { ...s.sign(ms), scheme }, network: 'preprod' }), /scheme/, scheme);
  await assert.rejects(verifyWalletSignature({ address: s.address, message: ms, signature: { ...s.sign(ms), signature: 'zz'.repeat(64) }, network: 'preprod' }), /hex/);
  await assert.rejects(verifyWalletSignature({ address: s.address, message: ms, signature: { ...s.sign(ms), verifyingKey: s.vk.value + '00' }, network: 'preprod' }), /right length/);
  await assert.rejects(verifyWalletSignature({ address: s.address, message: ms, signature: null, network: 'preprod' }), /hex/);
});

test('v9 ECDSA matches the DApp connector spec: SHA-256, 33-byte SEC1 key, 64-byte r||s (checked with node:crypto)', () => {
  const sk = L.sampleSigningKey('ecdsa');
  const vk = L.signatureVerifyingKey(sk);
  const data = signedMessageBytes('PilotLog sign-in');
  const sig = L.signData(sk, data);
  // SubjectPublicKeyInfo prefix for a compressed secp256k1 point.
  const spki = Buffer.concat([Buffer.from('3036301006072a8648ce3d020106052b8104000a032200', 'hex'), Buffer.from(vk.value, 'hex')]);
  const key = createPublicKey({ key: spki, format: 'der', type: 'spki' });
  assert.equal(nodeVerify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig.value, 'hex')), true);
  assert.equal(nodeVerify('sha256', Buffer.concat([data, Buffer.from('x')]), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig.value, 'hex')), false);
});

test('address-format 4.0.0: unshielded round-trip and network prefix unchanged from 3.1.0', async () => {
  const w = wallet();
  assert.match(w.address, /^mn_addr_preprod1/);
  const parsed = MidnightBech32m.parse(w.address);
  assert.equal(Buffer.from(UnshieldedAddress.codec.decode('preprod', parsed).data).toString('hex'), L.addressFromKey(w.vk));
  assert.equal(await decodeUnshieldedAddress(w.address, 'preprod'), L.addressFromKey(w.vk));
});
