#!/usr/bin/env node
// Settler CLI: finalize (with a Groth16 clearing proof in Zk mode, or on-chain
// reveals in Reveal mode) and settle a round of the deployed tranche_book.
//   npm run settle -- --round 3 [--from-ledger N] [--dry-run]
// Env: SETTLER_SECRET (32-byte seed, hex; derives the Baby Jubjub key), SETTLER_ACCOUNT_SECRET (pays fees).
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { Chain, loadNet } from "@tranche/chain";
import { loadDeployment, loadEnvFile, requireEnv } from "@tranche/chain/node";
import { fromHex, keypairFromSeed } from "@tranche/core";
import { Settler } from "./settler.ts";
import { nodeClearProver, shutdownProver } from "./prover.ts";

const { values } = parseArgs({
  options: {
    round: { type: "string" },
    "from-ledger": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});
if (!values.round) {
  console.error("usage: npm run settle -- --round <id> [--from-ledger <ledger>] [--dry-run]");
  process.exit(2);
}
const net = loadNet();
loadEnvFile(net.name);
const d = loadDeployment(net.name);
const chain = new Chain(net);
const settler = new Settler(
  chain,
  d.contracts.tranche_book,
  await keypairFromSeed(fromHex(requireEnv("SETTLER_SECRET"))),
  Keypair.fromSecret(requireEnv("SETTLER_ACCOUNT_SECRET")),
  (m) => console.log(`• ${m}`),
  nodeClearProver,
);
const roundId = Number(values.round);
// BidSealed events are read from this ledger on (default: the oldest the RPC keeps, ~7 days).
const fromLedger = values["from-ledger"] ? Number(values["from-ledger"]) : 1;

const { round, bids } = await settler.collect(roundId, fromLedger);
console.log(`round ${roundId}: ${round.mode} mode, ${round.status}, supply ${round.supply}, ${bids.filter((b) => b.active).length} live bids`);
for (const b of bids) console.log(`  slot ${b.slot} ${b.bidder.slice(0, 8)}… ${b.active ? (b.opening ? "opened ✓" : `PROBLEM: ${b.problem}`) : "withdrawn"}`);
const res = settler.computeClearing(round, bids);
console.log(`clearing price ${Number(res.clearingPrice) / 1e7} USDC, alloc [${res.alloc.join(", ")}], sold ${res.sold}/${round.supply}`);
if (values["dry-run"]) process.exit(0);

if (round.status === "Open") {
  if (Date.now() / 1000 < round.closeAt) throw new Error(`round closes at ${new Date(round.closeAt * 1000).toISOString()}`);
  const fin = round.mode === "Zk" ? await settler.finalizeZk(roundId, fromLedger) : await settler.finalizeReveal(roundId, fromLedger);
  console.log(`finalized: ${fin.txs.at(-1)}${net.explorer("tx", fin.txs.at(-1)!) ? `\n  ${net.explorer("tx", fin.txs.at(-1)!)}` : ""}`);
}
if ((await settler.round(roundId)).status === "Finalized") {
  const s = await settler.settle(roundId);
  console.log(`settled: issuer received ${Number(s.proceeds) / 1e7} USDC, tx ${s.tx}`);
}
await shutdownProver();
