// Writes circuits/build/fixtures/{bid,clear}.json: one real proof per circuit,
// used by the Rust verifier tests and the on-chain tamper test.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { clear, inputFromJson } from "@tranche/clearing";
import { addrField, commitment, randomSalt, toHex, encryptOpening, keypairFromSeed } from "@tranche/core";
import { bidWitnessInput, clearWitnessInput, prove, shutdownProver } from "@tranche/settler/prover";

mkdirSync("circuits/build/fixtures", { recursive: true });
const who = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 9)).publicKey();
const o = { price: 9_900_000n, qty: 400n, salt: randomSalt() };
const c = await commitment(o, who, 1);
const settler = await keypairFromSeed(new Uint8Array(32).fill(1));
const auditor = await keypairFromSeed(new Uint8Array(32).fill(2));
const encS = await encryptOpening(o, settler.publicKey);
const encA = await encryptOpening(o, auditor.publicKey);
const bid = await prove("bid", bidWitnessInput({
  opening: o, commitment: c, roundId: 1, addrField: addrField(who), escrow: 4_000_000_000n, reserve: 9_500_000n, supply: 1000n,
  settlerPub: settler.publicKey, auditorPub: auditor.publicKey, encSettler: encS.bytes, encAuditor: encA.bytes, rSettler: encS.r, rAuditor: encA.r,
}));
writeFileSync("circuits/build/fixtures/bid.json", JSON.stringify({ proof: toHex(bid.proof), public_inputs: bid.publicSignals, prove_ms: bid.ms }, null, 1));

const story = JSON.parse(readFileSync("vectors/clearing.json", "utf8")).cases[0];
const inp = inputFromJson(story);
const slots = await Promise.all(inp.bids.map(async (b, i) => {
  const bidder = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 60 + i)).publicKey();
  const opening = { ...b!, salt: randomSalt() };
  return { bidder, opening, commitment: await commitment(opening, bidder, 1) };
}));
const r = clear(inp);
const cl = await prove("clear", clearWitnessInput({ roundId: 1, supply: inp.supply, reserve: inp.reserve, slots, clearingPrice: r.clearingPrice, alloc: r.alloc }));
writeFileSync("circuits/build/fixtures/clear.json", JSON.stringify({ proof: toHex(cl.proof), public_inputs: cl.publicSignals, prove_ms: cl.ms }, null, 1));
console.log(`fixtures written (bid ${bid.ms} ms, clear ${cl.ms} ms)`);
await shutdownProver();
