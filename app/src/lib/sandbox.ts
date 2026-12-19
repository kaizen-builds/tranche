/**
 * "Your own desk": a private set of contracts this browser deploys on testnet so
 * the issuer and investor views work end to end with no server:
 *   - a fresh issuer account with its own tTBILL (OpenZeppelin token, issuer is admin)
 *   - its own demo USDC (classic asset + SAC), with a faucet for investors
 *   - its own tranche_book, wired to the shared Groth16 verifier contracts
 * The settler and auditor keys for this book are also generated here (labelled as
 * demo roles in the UI). Everything lives in localStorage and is testnet only.
 */
import { Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { keypairFromSeed, fromHex, randomBytes, toHex } from "@tranche/core";
import { Settler } from "@tranche/settler";
import { DEPLOYMENT, NET } from "./env.ts";
import { chain } from "./rpc.ts";
import { proveClear } from "./prover.ts";
import { InputError, loadConfig } from "./book.ts";
import type { Signer } from "./wallet.ts";

export { ASSET_UNIT, loadSandbox, saveSandbox, resetSandbox, type Sandbox, type SandboxRound } from "./sandbox-data.ts";
import { ASSET_UNIT, saveSandbox, type Sandbox } from "./sandbox-data.ts";

export type Progress = (msg: string) => void;

export async function setupSandbox(progress: Progress): Promise<Sandbox> {
  const issuer = Keypair.random();
  const usdcIssuer = Keypair.random();
  const settlerAcct = Keypair.random();
  progress("creating issuer, USDC issuer and settler accounts (friendbot)");
  await chain.fundMany(issuer, [usdcIssuer, settlerAcct], "500");

  progress("deploying your tTBILL token (OpenZeppelin fungible, you are the admin)");
  const tbill = await chain.deploy(issuer, DEPLOYMENT.wasmHashes.mock_rwa, { admin: issuer.publicKey(), name: "Lagoon T-Bill", symbol: "tTBILL" });
  const tb = await chain.client(tbill.contractId, issuer);
  await (await (tb as any).mint({ to: issuer.publicKey(), amount: 1_000_000n * ASSET_UNIT })).signAndSend();

  progress("issuing demo USDC (classic asset + Stellar Asset Contract)");
  const asset = new Asset("USDC", usdcIssuer.publicKey());
  const usdc = await chain.deploySac(usdcIssuer, asset);
  await chain.classic(issuer, [Operation.changeTrust({ asset })]);

  progress("deploying your tranche_book (shared Groth16 verifiers)");
  const settlerSeed = randomBytes(32);
  const auditorSeed = randomBytes(32);
  const settlerBox = await keypairFromSeed(settlerSeed);
  const auditorBox = await keypairFromSeed(auditorSeed);
  const book = await chain.deploy(issuer, DEPLOYMENT.wasmHashes.tranche_book, {
    admin: issuer.publicKey(),
    verifier_bid: DEPLOYMENT.contracts.verifier_bid,
    verifier_clear: DEPLOYMENT.contracts.verifier_clear,
    usdc,
    settler_pubkey: Buffer.from(settlerBox.publicKey),
    auditor_pubkey: Buffer.from(auditorBox.publicKey),
  });

  const s: Sandbox = {
    createdAt: new Date().toISOString(),
    issuerSecret: issuer.secret(),
    usdcIssuerSecret: usdcIssuer.secret(),
    settlerAccountSecret: settlerAcct.secret(),
    settlerSeedHex: toHex(settlerSeed),
    auditorSeedHex: toHex(auditorSeed),
    book: book.contractId,
    tbill: tbill.contractId,
    usdc,
    rounds: [],
    investors: [],
    verifierBid: DEPLOYMENT.contracts.verifier_bid ?? undefined,
  };
  saveSandbox(s);
  progress("done");
  return s;
}

export function usdcAsset(s: Sandbox) {
  return new Asset("USDC", Keypair.fromSecret(s.usdcIssuerSecret).publicKey());
}

/** Faucet: trustline (signed by the investor) + 1,000 demo USDC (signed by this desk's USDC issuer). */
export async function fundInvestor(s: Sandbox, who: Signer, amount = "1000"): Promise<void> {
  const asset = usdcAsset(s);
  const issuer = Keypair.fromSecret(s.usdcIssuerSecret);
  if (who.keypair) {
    await chain.fund(who.publicKey);
    await chain.trustAndPay(issuer, who.keypair, asset, amount);
    return;
  }
  // Real wallet: the wallet signs the trustline; the desk pays.
  const account = await chain.server.getAccount(who.publicKey);
  const tx = new TransactionBuilder(account, { fee: "1000", networkPassphrase: NET.passphrase })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(120)
    .build();
  const { signedTxXdr } = await who.signTransaction(tx.toXDR());
  await chain.submit(TransactionBuilder.fromXDR(signedTxXdr, NET.passphrase) as any);
  await chain.classic(issuer, [Operation.payment({ destination: who.publicKey, asset, amount })]);
}

export async function addDemoInvestors(s: Sandbox, n: number, progress: Progress): Promise<Sandbox> {
  const issuer = Keypair.fromSecret(s.issuerSecret);
  const fresh = Array.from({ length: n }, () => Keypair.random());
  progress(`creating ${n} demo investor accounts`);
  await chain.fundMany(issuer, fresh, "50");
  progress("paying each 1,000 demo USDC");
  await Promise.all(fresh.map((k) => chain.trustAndPay(Keypair.fromSecret(s.usdcIssuerSecret), k, usdcAsset(s), "1000")));
  const start = s.investors.length;
  const next = { ...s, investors: [...s.investors, ...fresh.map((k, i) => ({ name: `Investor ${String.fromCharCode(65 + start + i)}`, secret: k.secret() }))] };
  saveSandbox(next);
  return next;
}

export async function sandboxSettler(s: Sandbox, log: (m: string) => void) {
  return new Settler(chain, s.book, await keypairFromSeed(fromHex(s.settlerSeedHex)), Keypair.fromSecret(s.settlerAccountSecret), log, proveClear);
}

/**
 * Checks a saved desk against its book on-chain. A desk saved by an older version of the site can
 * point at old verifiers or hold keys in an old format, and then every action fails with a raw
 * error. Returns a reason if the desk can't work, or null if it can (or if testnet couldn't be
 * reached: a flaky RPC is no reason to throw a desk away).
 */
export async function checkDesk(s: Sandbox): Promise<string | null> {
  try {
    if (!s.book || !s.settlerSeedHex || !s.auditorSeedHex || !s.issuerSecret) return "it is missing keys";
    let cfg;
    try {
      cfg = await loadConfig(s.book);
    } catch (e) {
      if (e instanceof InputError) return "its book contract is gone from testnet";
      return null;
    }
    if (cfg.verifier_bid !== DEPLOYMENT.contracts.verifier_bid) return "its book uses an older proof verifier";
    const [settler, auditor] = await Promise.all([keypairFromSeed(fromHex(s.settlerSeedHex)), keypairFromSeed(fromHex(s.auditorSeedHex))]);
    if (toHex(new Uint8Array(cfg.settler_pubkey)) !== toHex(settler.publicKey)) return "its settler key doesn't match its book";
    if (toHex(new Uint8Array(cfg.auditor_pubkey)) !== toHex(auditor.publicKey)) return "its auditor key doesn't match its book";
    return null;
  } catch {
    return "its saved keys can't be read";
  }
}
