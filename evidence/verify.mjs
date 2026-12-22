#!/usr/bin/env node
// Re-checks Tranche's claims against the live network. Read-only (simulation only).
//   npm run verify                       (testnet)
//   TRANCHE_NETWORK=local npm run verify
// Inputs: deployments/<network>.json and deployments/runs/<network>-zk-latest.json.
// Prints "N checks passed, M failed, K skipped". The README's numbers come from here.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Address, xdr } from "@stellar/stellar-sdk";
import { Chain, loadNet } from "@tranche/chain";
import { REPO_ROOT, loadDeployment } from "@tranche/chain/node";
import { clear } from "@tranche/clearing";
import { readSealedBids } from "@tranche/settler";
import { HORIZON, sealedBidsFromHorizon } from "../app/src/lib/horizon.ts";

const net = loadNet();
const chain = new Chain(net);
const d = loadDeployment(net.name);
const runPath = join(REPO_ROOT, "deployments", "runs", `${net.name}-zk-latest.json`);
const run = existsSync(runPath) ? JSON.parse(readFileSync(runPath, "utf8")) : null;

let passed = 0, failed = 0, skipped = 0;
const ok = (name, cond, detail = "") => {
  cond ? passed++ : failed++;
  console.log(`${cond ? "✓" : "✗"} ${name}${detail ? `  (${detail})` : ""}`);
};
const skip = (name, why) => {
  skipped++;
  console.log(`- ${name}  [skipped: ${why}]`);
};
const attempt = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    ok(name, false, String(e.message ?? e).slice(0, 160));
  }
};

console.log(`Tranche evidence check on ${net.name} (${net.rpcUrl})\n`);
const latest = (await chain.server.getLatestLedger()).sequence;
// Simulation needs an existing source account; the deployment admin always exists.
const source = d.admin;
const reader = (id) => chain.reader(id, source);

// 1. Contracts exist and are live (not archived)
for (const [name, id] of Object.entries(d.contracts)) {
  await attempt(`contract ${name} exists`, async () => {
    const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: new Address(id).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }));
    const res = await chain.server.getLedgerEntries(key);
    const e = res.entries[0];
    ok(`contract ${name} exists and is live`, !!e && (e.liveUntilLedgerSeq ?? Infinity) > latest, `${id}${e?.liveUntilLedgerSeq ? `, live until ledger ${e.liveUntilLedgerSeq}` : ""}`);
  });
}

// 2. Verifier keys have the expected arity; 3. book is wired to them
await attempt("verifier arity", async () => {
  const vb = await reader(d.contracts.verifier_bid);
  const vc = await reader(d.contracts.verifier_clear);
  ok("verifier_bid expects 20 public inputs (bid + keys + both ciphertexts)", Number((await vb.n_public()).result) === 20);
  ok("verifier_clear expects 28 public inputs", Number((await vc.n_public()).result) === 28);
});
await attempt("book config", async () => {
  const book = await reader(d.contracts.tranche_book);
  const cfg = (await book.get_config()).result;
  ok("tranche_book is wired to the deployed verifiers and USDC",
    cfg.verifier_bid === d.contracts.verifier_bid && cfg.verifier_clear === d.contracts.verifier_clear && cfg.usdc === d.contracts.usdc);
  ok("tranche_book settler/auditor keys match deployments file",
    Buffer.from(cfg.settler_pubkey).toString("hex") === d.settlerPubkey && Buffer.from(cfg.auditor_pubkey).toString("hex") === d.auditorPubkey);
});

// 4. A tampered proof is rejected (simulation against the deployed verifiers)
for (const [which, id] of [["bid", d.contracts.verifier_bid], ["clear", d.contracts.verifier_clear]]) {
  await attempt(`tamper ${which}`, async () => {
    const fx = JSON.parse(readFileSync(join(REPO_ROOT, `circuits/build/fixtures/${which}.json`), "utf8"));
    const v = await reader(id);
    const proof = Buffer.from(fx.proof, "hex");
    const inputs = fx.public_inputs.map(BigInt);
    const good = (await v.verify({ proof, public_inputs: inputs })).result;
    const bad = [...inputs];
    bad[bad.length - 1] += 1n;
    const tampered = (await v.verify({ proof, public_inputs: bad })).result;
    ok(`verifier_${which}: real proof verifies, one flipped public input is rejected`, good === true && tampered === false);
  });
}

// 5. The recorded ZK story round
if (!run) {
  skip("story round checks", `no ${runPath}; run \`npm run e2e\``);
} else if (run.contracts.tranche_book !== d.contracts.tranche_book) {
  skip("story round checks", "latest run used a different tranche_book (ran with --fresh)");
} else {
  const book = await reader(d.contracts.tranche_book);
  const rid = run.roundId;
  await attempt("round state", async () => {
    const r = (await book.get_round({ round: rid })).result;
    ok(`round ${rid} is settled (Zk mode)`, Number(r.status) === 2 && Number(r.mode) === 0);
    const res = (await book.get_result({ round: rid })).result;
    const story = clear({ supply: 1000n, reserve: 9_500_000n, bids: [[102, 300], [101, 250], [100, 300], [99, 400], [98, 200], [97, 500], [96, 100], [95, 300]].map(([p, q]) => ({ price: BigInt(p) * 100_000n, qty: BigInt(q) })) });
    ok("on-chain result = clearing rule: 0.99 USDC, 300/250/300/150/0/0/0/0",
      BigInt(res.clearing_price) === story.clearingPrice && res.alloc.map(String).join() === story.alloc.map(String).join(),
      `p* ${Number(res.clearing_price) / 1e7}`);
    // Bids in storage; events carry their ciphertexts
    const bids = [];
    for (let s = 0; s < Number(r.slots_used); s++) bids.push((await book.get_bid({ round: rid, slot: s })).result);
    ok("8 sealed bids in storage, each with a commitment and no price", bids.length === 8 && bids.every((b) => b.commitment && BigInt(b.price) === 0n && BigInt(b.qty) === 0n));
    const intruder = run.accounts.intruder;
    const elig = await Promise.all(Object.entries(run.accounts).filter(([k]) => k.startsWith("investor_")).map(async ([, a]) => (await book.is_eligible({ round: rid, who: a })).result));
    ok("8 investors approved, the intruder wallet was not", elig.every(Boolean) && (await book.is_eligible({ round: rid, who: intruder })).result === false);

    const bidTx = run.steps.filter((s) => s.kind === "submit_bid").map((s) => s.tx);
    const txInfo = await chain.server.getTransaction(bidTx[0]);
    const fin = run.steps.find((s) => s.kind === "finalize");
    const sealedOk = (sealed) => {
      const evC = new Set(sealed.map((e) => e.commitment.toString(16)));
      return bids.every((b) => evC.has(BigInt("0x" + Buffer.from(b.commitment).toString("hex")).toString(16))) && sealed.every((e) => e.encSettler.length === 160 && e.encAuditor.length === 160);
    };
    if (net.name === "testnet" && (process.env.VERIFY_ARCHIVE || txInfo.status === "NOT_FOUND")) {
      // RPC drops transactions and events after about 7 days. Horizon keeps them, so read the same facts there.
      ok("every commitment in storage is in its bidder's submit_bid transaction (with both 160-byte verifiable ciphertexts)",
        sealedOk(await sealedBidsFromHorizon(d.contracts.tranche_book, rid, bids.map((b) => b.bidder))), "read from Horizon");
      const res = await fetch(`${HORIZON}/transactions/${fin.tx}`);
      ok("finalize transaction (Groth16 clearing proof) succeeded", res.ok && (await res.json()).successful === true, `${fin.tx}, read from Horizon`);
    } else if (txInfo.status === "NOT_FOUND") {
      skip("every commitment is in a BidSealed event", "transactions older than RPC retention (~7 days); see explorer links in the run record");
      skip("finalize transaction succeeded", "outside RPC retention; the stored result above proves finalize ran");
    } else {
      const events = await readSealedBids(chain.server, d.contracts.tranche_book, rid, txInfo.ledger - 1);
      ok("every commitment in storage is in a BidSealed event (with both 160-byte verifiable ciphertexts)",
        sealedOk(events));
      const ft = await chain.server.getTransaction(fin.tx);
      ok("finalize transaction (Groth16 clearing proof) succeeded", ft.status === "SUCCESS", fin.tx);
    }

    // Balances after settle
    const usdc = await reader(d.contracts.usdc);
    const tbill = await reader(d.contracts.tTBILL);
    const bal = async (c, who) => BigInt((await c.balance({ id: who, account: who })).result);
    ok("issuer received exactly 990 USDC", (await bal(usdc, run.accounts.issuer)) === 990n * 10_000_000n);
    const names = ["A", "B", "C", "D", "E", "F", "G", "H"];
    let exact = true;
    for (const [i, n] of names.entries()) {
      const who = run.accounts[`investor_${n}`];
      const a = story.alloc[i];
      if ((await bal(tbill, who)) !== a * 10_000_000n || (await bal(usdc, who)) !== 1000n * 10_000_000n - a * story.clearingPrice) exact = false;
    }
    ok("each investor holds their allocation and paid exactly 0.99/unit", exact);
  });
}

console.log(`\n${passed} checks passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ""}`);
process.exit(failed ? 1 : 0);
