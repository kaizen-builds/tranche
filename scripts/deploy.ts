// Canonical deployment: verifiers, tTBILL, demo USDC (classic + SAC), tranche_book.
//   TRANCHE_NETWORK=testnet node scripts/deploy.ts
// Secrets are generated once into .env.<network> (gitignored); public facts go to
// deployments/<network>.json, which the app, settler and evidence script read.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { Chain, loadNet, type Deployment } from "@tranche/chain";
import { REPO_ROOT, appendEnvFile, loadEnvFile, saveDeployment } from "@tranche/chain/node";
import { keypairFromSeed, fromHex, toHex } from "@tranche/core";
import { WASM } from "@tranche/demo";

const net = loadNet();
loadEnvFile(net.name);
const fresh: Record<string, string> = {};
const secret = (name: string, make: () => string) => (process.env[name] ??= fresh[name] = make());
const admin = Keypair.fromSecret(secret("ADMIN_SECRET", () => Keypair.random().secret()));
const usdcIssuer = Keypair.fromSecret(secret("USDC_ISSUER_SECRET", () => Keypair.random().secret()));
const settlerAcct = Keypair.fromSecret(secret("SETTLER_ACCOUNT_SECRET", () => Keypair.random().secret()));
const settlerBox = await keypairFromSeed(fromHex(secret("SETTLER_SECRET", () => toHex(randomBytes(32)))));
const auditorBox = await keypairFromSeed(fromHex(secret("AUDITOR_SECRET", () => toHex(randomBytes(32)))));
if (Object.keys(fresh).length) appendEnvFile(net.name, fresh);

const chain = new Chain(net);
const log = (m: string) => console.log(`• ${m}`);
log(`network ${net.name} (${net.rpcUrl})`);
await chain.fundMany(admin, []);
await chain.fund(usdcIssuer.publicKey());
await chain.fund(settlerAcct.publicKey());
log(`admin ${admin.publicKey()}`);

const hashes: Record<string, string> = {};
for (const [k, p] of Object.entries(WASM)) {
  hashes[k] = await chain.uploadWasm(admin, readFileSync(join(REPO_ROOT, p)));
  log(`uploaded ${k} wasm ${hashes[k].slice(0, 12)}…`);
}
const txs: Record<string, string> = {};
const vbid = await chain.deploy(admin, hashes.verifier_bid, null);
const vclear = await chain.deploy(admin, hashes.verifier_clear, null);
txs.deploy_verifier_bid = vbid.hash;
txs.deploy_verifier_clear = vclear.hash;
log(`verifier_bid ${vbid.contractId}`);
log(`verifier_clear ${vclear.contractId}`);

const tbill = await chain.deploy(admin, hashes.mock_rwa, { admin: admin.publicKey(), name: "Lagoon T-Bill", symbol: "tTBILL" });
txs.deploy_tTBILL = tbill.hash;
log(`tTBILL ${tbill.contractId}`);

const usdcAsset = new Asset("USDC", usdcIssuer.publicKey());
const usdc = await chain.deploySac(usdcIssuer, usdcAsset);
log(`demo USDC SAC ${usdc} (USDC:${usdcIssuer.publicKey()})`);

const book = await chain.deploy(admin, hashes.tranche_book, {
  admin: admin.publicKey(),
  verifier_bid: vbid.contractId,
  verifier_clear: vclear.contractId,
  usdc,
  settler_pubkey: Buffer.from(settlerBox.publicKey),
  auditor_pubkey: Buffer.from(auditorBox.publicKey),
});
txs.deploy_tranche_book = book.hash;
log(`tranche_book ${book.contractId}`);

const d: Deployment = {
  network: net.name,
  passphrase: net.passphrase,
  rpcUrl: net.rpcUrl,
  deployedAt: new Date().toISOString(),
  admin: admin.publicKey(),
  contracts: { tranche_book: book.contractId, verifier_bid: vbid.contractId, verifier_clear: vclear.contractId, usdc, tTBILL: tbill.contractId },
  usdcAsset: { code: "USDC", issuer: usdcIssuer.publicKey() },
  wasmHashes: hashes,
  settlerPubkey: toHex(settlerBox.publicKey),
  auditorPubkey: toHex(auditorBox.publicKey),
  txs,
  rounds: {},
};
saveDeployment(d);
log(`wrote deployments/${net.name}.json`);

// ~75 days of ledgers (5 s each): code and instances stay live through judging.
const TTL_LEDGERS = 75 * 17_280;
const ids = [vbid.contractId, vclear.contractId, tbill.contractId, book.contractId, usdc];
const ext = await chain.extendContractTtl(admin, ids, Object.values(hashes), TTL_LEDGERS);
d.txs.extend_ttl = ext[ext.length - 1];
saveDeployment(d);
log(`extended code + instance TTLs by ${TTL_LEDGERS} ledgers (${ext.length} txs)`);
void Operation;
