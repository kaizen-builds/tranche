/**
 * The README story, end to end, against a real network (local or testnet):
 * "Lagoon Treasury Fund" sells 1,000 tTBILL at reserve 0.95 USDC to 8 approved
 * investors; one unapproved wallet is refused; the settler clears at 0.99;
 * settlement moves the money; the auditor checks one bid.
 *
 * Every account and contract is fresh, so the run needs nothing but friendbot.
 */
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { Chain, measureTx, type Deployment, type Net, type TxCost } from "@tranche/chain";
import { clear } from "@tranche/clearing";
import { keypairFromSeed, fromHex, toHex, openSealed, commitment, randomBytes, type BoxKeypair } from "@tranche/core";
import { Settler } from "@tranche/settler";
import { prepareBid, type Prover } from "./bid.ts";

export const UNIT = 10_000_000n; // 7 decimals
export const usd = (x: string) => {
  const [i, f = ""] = x.split(".");
  return BigInt(i) * UNIT + BigInt((f + "0000000").slice(0, 7));
};

export const STORY_SUPPLY = 1000n;
export const STORY_RESERVE = usd("0.95");
export const STORY_BIDS = [
  { name: "A", price: usd("1.02"), qty: 300n },
  { name: "B", price: usd("1.01"), qty: 250n },
  { name: "C", price: usd("1.00"), qty: 300n },
  { name: "D", price: usd("0.99"), qty: 400n },
  { name: "E", price: usd("0.98"), qty: 200n },
  { name: "F", price: usd("0.97"), qty: 500n },
  { name: "G", price: usd("0.96"), qty: 100n },
  { name: "H", price: usd("0.95"), qty: 300n },
];

/** Escrow rounded up to a 50 USDC bucket, so the escrow leaks only a coarse bound. */
export const ESCROW_BUCKET = 50n * UNIT;
export function suggestEscrow(price: bigint, qty: bigint): bigint {
  const exact = price * qty;
  return ((exact + ESCROW_BUCKET - 1n) / ESCROW_BUCKET) * ESCROW_BUCKET;
}

export interface StoryStep {
  step: string;
  /** Contract call this tx performed, for cost reports (create_round, submit_bid, finalize...). */
  kind?: string;
  detail?: string;
  tx?: string;
  link?: string | null;
  ok?: boolean;
  /** Set on the finalize step, so a UI can show fills as soon as they are on-chain. */
  result?: { clearingPrice: string; alloc: string[] };
}

export interface StoryOptions {
  net: Net;
  mode: "zk" | "reveal";
  /** Seconds between round creation and close. Must cover the 8 investor bid transactions. */
  biddingSecs?: number;
  /** Required in zk mode: generates bid and clearing proofs. */
  prover?: Prover;
  /**
   * Contract code for fresh deployments: wasm hashes already uploaded to the
   * network (browser), or a loader whose bytes are uploaded when missing (Node).
   */
  code?: { hashes?: Partial<Record<keyof typeof WASM, string>>; load?: (name: keyof typeof WASM) => Promise<Uint8Array> };
  onStep?: (s: StoryStep) => void;
  /**
   * Run on an existing deployment instead of deploying fresh contracts.
   * Needs the deployment's demo secrets (testnet only): see .env.example.
   */
  use?: {
    deployment: Deployment;
    adminSecret: string;
    usdcIssuerSecret: string;
    settlerAccountSecret: string;
    settlerSeedHex: string;
    auditorSeedHex: string;
  };
  /** Seconds from close to settle_by. Long by default so the evidence round stays in storage through judging. */
  settleWindowSecs?: number;
}

export interface StoryRecord {
  network: string;
  mode: string;
  startedAt: string;
  finishedAt?: string;
  seconds?: number;
  contracts: Record<string, string>;
  roundId: number;
  accounts: Record<string, string>;
  clearingPrice: string;
  settlerProveMs?: number;
  startLedger?: number;
  auditorSeedHex?: string;
  alloc: string[];
  steps: StoryStep[];
  checks: { name: string; ok: boolean; detail?: string }[];
  costs?: Record<string, TxCost[]>;
}

export const WASM = {
  tranche_book: "target/wasm32v1-none/release/tranche_book.wasm",
  verifier_bid: "target/wasm32v1-none/release/verifier_bid.wasm",
  verifier_clear: "target/wasm32v1-none/release/verifier_clear.wasm",
  mock_rwa: "contracts/mock_rwa/target/wasm32v1-none/release/mock_rwa.wasm",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runStory(opts: StoryOptions): Promise<StoryRecord> {
  const t0 = Date.now();
  const chain = new Chain(opts.net);
  const steps: StoryStep[] = [];
  const checks: StoryRecord["checks"] = [];
  const link = (tx?: string) => (tx ? opts.net.explorer("tx", tx) : null);
  const step = (s: StoryStep) => {
    s.link ??= link(s.tx);
    steps.push(s);
    opts.onStep?.(s);
  };
  const check = (name: string, ok: boolean, detail?: string) => {
    checks.push({ name, ok, detail });
    step({ step: `check: ${name}`, detail, ok });
  };

  // ---------------------------------------------------------------- actors
  const u = opts.use;
  const issuer = Keypair.random(); // Lagoon Treasury Fund: a fresh account every run
  const admin = u ? Keypair.fromSecret(u.adminSecret) : issuer; // tTBILL admin
  const usdcIssuer = u ? Keypair.fromSecret(u.usdcIssuerSecret) : Keypair.random();
  const settlerAcct = u ? Keypair.fromSecret(u.settlerAccountSecret) : Keypair.random();
  const bidders = STORY_BIDS.map(() => Keypair.random());
  const intruder = Keypair.random();
  const auditorSeed = u ? fromHex(u.auditorSeedHex) : randomBytes(32);
  const settlerBox: BoxKeypair = await keypairFromSeed(u ? fromHex(u.settlerSeedHex) : randomBytes(32));
  const auditorBox: BoxKeypair = await keypairFromSeed(auditorSeed);

  const newAccounts = u ? [intruder, ...bidders] : [usdcIssuer, settlerAcct, intruder, ...bidders];
  const funded = await chain.fundMany(issuer, newAccounts, "100");
  step({ step: `created ${newAccounts.length + 1} fresh accounts (one friendbot call + one createAccount transaction)`, tx: funded ?? undefined });

  // ---------------------------------------------------------------- seal bids (off-chain, in the background)
  // A sealed bid needs only the bidder's address, the round id and the book's two public keys, so all
  // the 8 investor bids, plus one from an unapproved wallet (to show it is refused), are encrypted
  // and proven while the contracts deploy.
  let roundId = 1; // a fresh book's first round
  if (u) roundId = Number((await ((await chain.reader(u.deployment.contracts.tranche_book, issuer.publicKey())) as any).next_round()).result);
  const bidOf = (kp: Keypair, price: bigint, qty: bigint, rid: number) =>
    prepareBid({ bidder: kp.publicKey(), roundId: rid, price, qty, escrow: suggestEscrow(price, qty), reserve: STORY_RESERVE, supply: STORY_SUPPLY, settlerPub: settlerBox.publicKey, auditorPub: auditorBox.publicKey, prover: opts.mode === "zk" ? opts.prover : undefined });
  const sealAll = (rid: number) => {
    const ts = Date.now();
    return Promise.all([...STORY_BIDS.map((b, i) => bidOf(bidders[i], b.price, b.qty, rid)), bidOf(intruder, usd("1.05"), 100n, rid)]).then((all) => ({ all, ms: Date.now() - ts }));
  };
  step({ step: opts.mode === "zk" ? "8 investors seal their bids: encrypt to settler + auditor, Groth16 proof that each bid is valid and its encryption is honest" : "8 investors seal their bids (encrypt to settler + auditor)" });
  let sealing = sealAll(roundId);
  sealing.catch(() => {}); // awaited below; avoid an unhandled rejection while setup runs

  // ---------------------------------------------------------------- assets and contracts (in parallel)
  const usdcAsset = new Asset("USDC", usdcIssuer.publicKey());
  const usdcP = (async () => {
    const id = u ? u.deployment.contracts.usdc : await chain.deploySac(usdcIssuer, usdcAsset);
    // Each investor is the source of its own trustline tx, so these run in parallel.
    await Promise.all([...bidders, intruder].map((b) => chain.trustAndPay(usdcIssuer, b, usdcAsset, "1000")));
    step({ step: "issued demo USDC (classic asset + SAC) and paid 1,000 USDC to each investor", detail: id });
    return id;
  })();

  let tbillId: string;
  let vbid: string;
  let vclear: string;
  let bookId: string;
  let usdcId: string;
  if (u) {
    ({ tTBILL: tbillId, tranche_book: bookId } = u.deployment.contracts);
    vbid = u.deployment.contracts.verifier_bid!;
    vclear = u.deployment.contracts.verifier_clear!;
    step({ step: "using the deployed contracts", detail: `tranche_book ${bookId}` });
    const tbillAdmin = await chain.client(tbillId, admin);
    const [minted] = await Promise.all([
      (async () => (await (await (tbillAdmin as any).mint({ to: issuer.publicKey(), amount: STORY_SUPPLY * UNIT })).signAndSend()).sendTransactionResponse.hash as string)(),
      // The issuer needs a USDC trustline to receive the proceeds at settlement.
      chain.classic(issuer, [Operation.changeTrust({ asset: usdcAsset })]),
    ]);
    step({ step: "minted 1,000 tTBILL to the issuer, Lagoon Treasury Fund", tx: minted });
    usdcId = await usdcP;
  } else {
    const hashes: Record<string, string> = {};
    for (const k of Object.keys(WASM) as (keyof typeof WASM)[]) {
      if (opts.mode === "reveal" && k.startsWith("verifier")) continue;
      const known = opts.code?.hashes?.[k];
      if (known) hashes[k] = known;
      else if (opts.code?.load) hashes[k] = await chain.uploadWasm(issuer, await opts.code.load(k));
      else throw new Error(`no wasm hash or loader for ${k}`);
    }
    // The settler account deploys the verifiers while the issuer deploys and mints tTBILL.
    const verifiersP = (async () => {
      if (opts.mode !== "zk") return [issuer.publicKey(), issuer.publicKey()];
      const b = (await chain.deploy(settlerAcct, hashes.verifier_bid, null)).contractId;
      const c = (await chain.deploy(settlerAcct, hashes.verifier_clear, null)).contractId;
      step({ step: "deployed Groth16 verifiers (bid validity, clearing)", detail: `${b} / ${c}` });
      return [b, c];
    })();
    const tbill = await chain.deploy(issuer, hashes.mock_rwa, { admin: issuer.publicKey(), name: "Lagoon T-Bill", symbol: "tTBILL" });
    tbillId = tbill.contractId;
    step({ step: "deployed tTBILL (OpenZeppelin fungible token)", detail: tbillId, tx: tbill.hash });
    const tbillAdmin = await chain.client(tbillId, admin);
    const minted = await (await (tbillAdmin as any).mint({ to: issuer.publicKey(), amount: STORY_SUPPLY * UNIT })).signAndSend();
    step({ step: "minted 1,000 tTBILL to the issuer, Lagoon Treasury Fund", tx: minted.sendTransactionResponse.hash });
    [vbid, vclear] = await verifiersP;
    usdcId = await usdcP;
    const [book] = await Promise.all([
      chain.deploy(issuer, hashes.tranche_book, {
        admin: issuer.publicKey(),
        verifier_bid: vbid,
        verifier_clear: vclear,
        usdc: usdcId,
        settler_pubkey: Buffer.from(settlerBox.publicKey),
        auditor_pubkey: Buffer.from(auditorBox.publicKey),
      }),
    ]);
    bookId = book.contractId;
    step({ step: "deployed tranche_book", detail: bookId, tx: book.hash });
    await chain.classic(issuer, [Operation.changeTrust({ asset: usdcAsset })]);
  }

  // ---------------------------------------------------------------- round
  // Open the round only once the bids are sealed, so the bidding window just has to cover the
  // allowlist and the 8 bid transactions below (about 5 s each on testnet), not the proving.
  const sealed = await sealing;
  step({ step: `8 investor bids sealed and proven in ${(sealed.ms / 1000).toFixed(1)} s, plus 1 from an unapproved wallet to test the allowlist (while the contracts deployed)` });
  const asIssuer = await chain.client(bookId, issuer);
  const startLedger = (await chain.server.getLatestLedger()).sequence;
  const now = Math.floor(Date.now() / 1000);
  const closeAt = now + (opts.biddingSecs ?? 75);
  const revealUntil = closeAt + 600;
  const settleBy = closeAt + (opts.settleWindowSecs ?? 40 * 86_400);
  const created = await (
    await (asIssuer as any).create_round({
      issuer: issuer.publicKey(),
      asset: tbillId,
      supply: STORY_SUPPLY,
      reserve: STORY_RESERVE,
      close_at: BigInt(closeAt),
      reveal_until: BigInt(revealUntil),
      settle_by: BigInt(settleBy),
      mode: opts.mode === "zk" ? 0 : 1,
    })
  ).signAndSend();
  const gotRound = Number(created.result);
  step({ step: `issuer opened round ${gotRound}: 1,000 tTBILL, reserve 0.95 USDC, ${opts.mode} mode; supply escrowed`, tx: created.sendTransactionResponse.hash, kind: "create_round" });
  let bids = sealed.all;
  if (gotRound !== roundId) {
    // Someone else opened a round on this book in the meantime: the commitments bind the round id.
    roundId = gotRound;
    bids = (await sealAll(roundId)).all;
  }

  const elig = await (await (asIssuer as any).set_eligible({ round: roundId, addrs: bidders.map((b) => b.publicKey()), ok: true })).signAndSend();
  step({ step: "issuer approved 8 investors (allowlist)", tx: elig.sendTransactionResponse.hash, kind: "set_eligible" });

  // ---------------------------------------------------------------- bids
  const contractErr = (e: unknown) => {
    const m = /Error\(Contract, #(\d+)\)/.exec(String((e as Error)?.message ?? e));
    return m ? Number(m[1]) : null;
  };
  /** Simulates a bid; resolves to the contract error code, or null if it would be accepted. */
  const tryBid = async (kp: Keypair, args: any) => {
    try {
      const c = await chain.client(bookId, kp);
      void (await (c as any).submit_bid({ round: roundId, bidder: kp.publicKey(), ...args })).simulationData;
      return null;
    } catch (e) {
      return contractErr(e);
    }
  };

  // The unapproved wallet is refused (NotEligible = #1).
  const intruderCode = await tryBid(intruder, bids[8].args);
  check("unapproved wallet is refused", intruderCode === 1, intruderCode === 1 ? "NotEligible (#1)" : `got ${intruderCode}`);

  // Submission is sequential because each bid takes the next slot (parallel simulations would
  // predict the same footprint).
  const placed: (typeof bids[number] & { slot: number; tx: string })[] = [];
  for (let i = 0; i < 8; i++) {
    const p = bids[i];
    const c = await chain.client(bookId, bidders[i]);
    const sent = await (await (c as any).submit_bid({ round: roundId, bidder: bidders[i].publicKey(), ...p.args })).signAndSend();
    const pl = { ...p, slot: Number(sent.result), tx: sent.sendTransactionResponse.hash as string };
    placed.push(pl);
    step({ step: `investor ${STORY_BIDS[i].name} placed a sealed bid (slot ${pl.slot}); escrow ${Number(pl.escrow) / 1e7} USDC`, tx: pl.tx, kind: "submit_bid" });
  }

  // A second bid from the same investor is refused (DuplicateBid = #5).
  const dupCode = await tryBid(bidders[0], bids[0].args);
  check("a second bid from the same investor is refused", dupCode === 5, dupCode === 5 ? "DuplicateBid (#5)" : `got ${dupCode}`);

  // ---------------------------------------------------------------- close
  const waitS = closeAt - Math.floor(Date.now() / 1000) + 6;
  if (waitS > 0) {
    step({ step: `waiting ${waitS}s for the round to close` });
    await sleep(waitS * 1000);
  }
  // After close, even an approved investor can't bid (RoundClosed = #2).
  const lateCode = await tryBid(bidders[1], bids[1].args);
  check("a bid after close is refused", lateCode === 2, lateCode === 2 ? "RoundClosed (#2)" : `got ${lateCode}`);

  // ---------------------------------------------------------------- settle
  const settler = new Settler(chain, bookId, settlerBox, settlerAcct, (m) => step({ step: `settler: ${m}` }), opts.prover?.proveClear);
  let fin;
  let proveMs: number | undefined;
  if (opts.mode === "zk") {
    const proven = await settler.proveZk(roundId, startLedger);
    proveMs = proven.proveMs;
    // Cheat on purpose: the real proof with one unit moved from D to E, sent as a real transaction.
    // The contract rejects it on the ledger (BadProof = #6) and nothing moves.
    const forged = [...proven.result.alloc];
    forged[3] -= 1n;
    forged[4] += 1n;
    const simCode = await settler.simulateFinalize(roundId, proven.result.clearingPrice, forged, proven.proof);
    const t = await settler.submitTampered(roundId, proven.result, forged, proven.proof);
    const after = await settler.round(roundId);
    const refused = t.status === "FAILED" && after.status === "Open" && simCode === 6;
    check("the real proof sent with a tampered allocation is refused on the ledger", refused, `tx ${t.status}, BadProof (#${simCode}), round still open`);
    step({ step: "the cheat transaction is on testnet as FAILED", tx: t.hash });
    fin = await settler.submitZk(roundId, proven.result, proven.proof);
  } else {
    fin = await settler.finalizeReveal(roundId, startLedger);
  }
  step({
    step: `settler finalized: clearing price ${Number(fin.result.clearing_price) / 1e7} USDC`,
    tx: fin.txs[fin.txs.length - 1],
    kind: opts.mode === "zk" ? "finalize" : "finalize_reveal",
    result: { clearingPrice: String(fin.result.clearing_price), alloc: fin.result.alloc.map(String) },
  });
  const settled = await settler.settle(roundId);
  step({ step: `settled: issuer received ${Number(settled.proceeds) / 1e7} USDC`, tx: settled.tx, kind: "settle" });

  // ---------------------------------------------------------------- checks
  const expected = clear({ supply: STORY_SUPPLY, reserve: STORY_RESERVE, bids: STORY_BIDS.map((b) => ({ price: b.price, qty: b.qty })) });
  const res = fin.result;
  check("clearing price is 0.99", BigInt(res.clearing_price) === expected.clearingPrice && expected.clearingPrice === usd("0.99"));
  check("allocations are 300/250/300/150/0/0/0/0", res.alloc.map(String).join() === expected.alloc.map(String).join());

  const usdcR = await chain.reader(usdcId, settlerAcct.publicKey());
  const tbillR = await chain.reader(tbillId, settlerAcct.publicKey());
  const bal = async (c: any, who: string) => BigInt((await c.balance({ id: who, account: who })).result);
  check("issuer received exactly 990 USDC", (await bal(usdcR, issuer.publicKey())) === 990n * UNIT);
  const held = await Promise.all(bidders.map(async (b) => [await bal(tbillR, b.publicKey()), await bal(usdcR, b.publicKey())]));
  const exact = held.every(([gotT, gotU], i) => gotT === expected.alloc[i] * UNIT && gotU === 1000n * UNIT - expected.alloc[i] * expected.clearingPrice);
  check("every investor holds their allocation and paid exactly 0.99/unit (escrow change refunded)", exact);
  check("book holds no leftover USDC or tTBILL", (await bal(usdcR, bookId)) === 0n && (await bal(tbillR, bookId)) === 0n);

  // Auditor: decrypt one bid with the auditor key and check it against chain.
  const { bids: collected } = await settler.collect(roundId, startLedger);
  const d = collected.find((b) => b.slot === placed[3].slot)!;
  const opened = await openSealed(d.event!.encAuditor, auditorBox);
  const recomputed = await commitment(opened, d.bidder, roundId);
  check("auditor opened bid D and it matches its on-chain commitment", recomputed === d.commitment, `price ${Number(opened.price) / 1e7}, qty ${opened.qty}`);

  // On-chain cost of each contract call kind (from the submitted transactions).
  const costs: StoryRecord["costs"] = {};
  const measured = await Promise.all(steps.filter((s) => s.kind && s.tx).map(async (s) => [s.kind!, await measureTx(chain.server, opts.net.passphrase, s.tx!)] as const));
  for (const [k, c] of measured) (costs[k] ??= []).push(c);

  const rec: StoryRecord = {
    network: opts.net.name,
    mode: opts.mode,
    startedAt: new Date(t0).toISOString(),
    finishedAt: new Date().toISOString(),
    seconds: Math.round((Date.now() - t0) / 1000),
    contracts: { tranche_book: bookId, tTBILL: tbillId, usdc: usdcId, verifier_bid: vbid, verifier_clear: vclear },
    roundId,
    accounts: { issuer: issuer.publicKey(), settler: settlerAcct.publicKey(), intruder: intruder.publicKey(), ...Object.fromEntries(bidders.map((b, i) => [`investor_${STORY_BIDS[i].name}`, b.publicKey()])) },
    clearingPrice: String(res.clearing_price),
    settlerProveMs: proveMs,
    startLedger,
    // Only for fresh runs: this throwaway testnet key lets a judge try the auditor view.
    auditorSeedHex: u ? undefined : toHex(auditorSeed),
    alloc: res.alloc.map(String),
    steps,
    checks,
    costs,
  };
  return rec;
}
