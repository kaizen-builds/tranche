// Circuit tests: valid witnesses satisfy the constraints and verify; tampered
// witnesses (altered allocation, p* not a bid price, skipped tie order, wrong
// commitment, under-escrowed bid...) cannot be proven.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
// @ts-ignore
import * as snarkjs from "snarkjs";
import { clear, inputFromJson } from "@tranche/clearing";
import { addrField, commitment, randomSalt, encryptOpening, keypairFromSeed, openSealed } from "@tranche/core";
import { ARTIFACTS, bidWitnessInput, clearWitnessInput, prove, shutdownProver } from "@tranche/settler/prover";

after(shutdownProver);

const vk = {
  bid: JSON.parse(readFileSync(new URL("../build/bid_validity.vkey.json", import.meta.url), "utf8")),
  clear: JSON.parse(readFileSync(new URL("../build/clear.vkey.json", import.meta.url), "utf8")),
};

/** Witness generation runs every `===` constraint; it throws when one fails. */
async function satisfiable(which: "bid" | "clear", input: Record<string, unknown>): Promise<boolean> {
  try {
    await snarkjs.wtns.calculate(input, ARTIFACTS[which].wasm, { type: "mem" });
    return true;
  } catch {
    return false;
  }
}

const bidders = Array.from({ length: 8 }, (_, i) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, 40 + i)).publicKey());
const ROUND = 3;

async function slotsFor(bids: ({ price: bigint; qty: bigint } | null)[]) {
  return Promise.all(
    bids.map(async (b, i) => {
      if (!b) return null;
      const opening = { ...b, salt: randomSalt() };
      return { bidder: bidders[i], opening, commitment: await commitment(opening, bidders[i], ROUND) };
    }),
  );
}

async function clearInput(v: any) {
  const inp = inputFromJson(v);
  const slots = await slotsFor(inp.bids);
  const r = clear(inp);
  return clearWitnessInput({ roundId: ROUND, supply: inp.supply, reserve: inp.reserve, slots, clearingPrice: r.clearingPrice, alloc: r.alloc });
}

const vectors = JSON.parse(readFileSync(new URL("../../vectors/clearing.json", import.meta.url), "utf8")).cases;

// ------------------------------------------------------------------ bid validity

const settlerKp = await keypairFromSeed(new Uint8Array(32).fill(1));
const auditorKp = await keypairFromSeed(new Uint8Array(32).fill(2));

async function bidInput(
  over: Partial<{ price: bigint; qty: bigint; escrow: bigint; reserve: bigint; supply: bigint }> = {},
  /** Lets a test encrypt a different opening for one recipient than the one committed. */
  encOpening?: { price: bigint; qty: bigint; salt: bigint },
) {
  const price = over.price ?? 9_900_000n;
  const qty = over.qty ?? 400n;
  const opening = { price, qty, salt: randomSalt() };
  const c = await commitment(opening, bidders[0], ROUND);
  const encS = await encryptOpening(opening, settlerKp.publicKey);
  const encA = await encryptOpening(encOpening ?? opening, auditorKp.publicKey);
  return bidWitnessInput({
    opening, commitment: c, roundId: ROUND, addrField: addrField(bidders[0]), escrow: over.escrow ?? price * qty, reserve: over.reserve ?? 9_500_000n, supply: over.supply ?? 1000n,
    settlerPub: settlerKp.publicKey, auditorPub: auditorKp.publicKey, encSettler: encS.bytes, encAuditor: encA.bytes, rSettler: encS.r, rAuditor: encA.r,
  });
}

test("bid: valid bid proves and verifies with 20 public inputs in contract order", async () => {
  const input = await bidInput();
  const p = await prove("bid", input);
  assert.deepEqual(p.publicSignals, [
    input.commitment, input.round_id, input.addr_field, input.escrow, input.reserve, input.supply,
    ...input.settler_pk, ...input.auditor_pk, ...input.enc_settler, ...input.enc_auditor,
  ]);
  console.log(`    bid proof: ${p.ms} ms`);
  assert.ok(await snarkjs.groth16.verify(vk.bid, p.publicSignals, p.raw));
  const tampered = [...p.publicSignals];
  tampered[3] = (BigInt(tampered[3]) + 1n).toString(); // escrow
  assert.equal(await snarkjs.groth16.verify(vk.bid, tampered, p.raw), false);
});

test("bid: invalid bids cannot be proven", async () => {
  assert.equal(await satisfiable("bid", await bidInput({ price: 9_400_000n })), false, "below reserve");
  assert.equal(await satisfiable("bid", await bidInput({ qty: 0n })), false, "qty 0");
  assert.equal(await satisfiable("bid", await bidInput({ qty: 1001n })), false, "qty > supply");
  assert.equal(await satisfiable("bid", await bidInput({ escrow: 9_900_000n * 400n - 1n })), false, "escrow short by 1");
  const wrongC = await bidInput();
  wrongC.commitment = (BigInt(wrongC.commitment) + 1n).toString();
  assert.equal(await satisfiable("bid", wrongC), false, "wrong commitment");
  const otherAddr = await bidInput();
  otherAddr.addr_field = addrField(bidders[1]).toString();
  assert.equal(await satisfiable("bid", otherAddr), false, "commitment copied by another account");
  assert.equal(await satisfiable("bid", await bidInput({ price: 1n << 40n, escrow: (1n << 40n) * 400n })), false, "price out of range");
});

test("bid: ciphertexts must encrypt the committed opening (verifiable encryption)", async () => {
  // The honest ciphertexts decrypt to the committed bid.
  const ok = await bidInput();
  assert.ok(await satisfiable("bid", ok));
  // Encrypting a different price to the auditor than the one committed: no proof.
  assert.equal(await satisfiable("bid", await bidInput({}, { price: 9_800_000n, qty: 400n, salt: 5n })), false, "auditor sees a different price");
  // Swapping in garbage for one ciphertext element: no proof.
  const garbled = await bidInput();
  garbled.enc_settler[2] = (BigInt(garbled.enc_settler[2]) + 1n).toString();
  assert.equal(await satisfiable("bid", garbled), false, "settler ciphertext altered");
  // Encrypting to a key other than the book's: no proof.
  const otherKey = await bidInput();
  otherKey.auditor_pk = otherKey.settler_pk;
  assert.equal(await satisfiable("bid", otherKey), false, "encrypted to the wrong key");
  // A public key that is not a curve point is rejected.
  const offCurve = await bidInput();
  offCurve.settler_pk = ["1", "2"];
  assert.equal(await satisfiable("bid", offCurve), false, "off-curve key");
});

test("bid: what the proof accepts, the settler and auditor can decrypt", async () => {
  const opening = { price: 10_200_000n, qty: 300n, salt: randomSalt() };
  const encS = await encryptOpening(opening, settlerKp.publicKey);
  const encA = await encryptOpening(opening, auditorKp.publicKey);
  const input = bidWitnessInput({
    opening, commitment: await commitment(opening, bidders[0], ROUND), roundId: ROUND, addrField: addrField(bidders[0]), escrow: 10_200_000n * 300n, reserve: 9_500_000n, supply: 1000n,
    settlerPub: settlerKp.publicKey, auditorPub: auditorKp.publicKey, encSettler: encS.bytes, encAuditor: encA.bytes, rSettler: encS.r, rAuditor: encA.r,
  });
  assert.ok(await satisfiable("bid", input));
  assert.deepEqual(await openSealed(encS.bytes, settlerKp), opening);
  assert.deepEqual(await openSealed(encA.bytes, auditorKp), opening);
});

// ------------------------------------------------------------------ clearing

test("clear: every shared vector is satisfiable (TS rule == circuit)", async () => {
  for (const v of vectors) assert.ok(await satisfiable("clear", await clearInput(v)), v.name);
});

test("clear: 200 random books cleared by TS are satisfiable", async () => {
  const rnd = JSON.parse(readFileSync(new URL("../../vectors/clearing-random.json", import.meta.url), "utf8")).cases.slice(0, 200);
  for (const [i, v] of rnd.entries()) assert.ok(await satisfiable("clear", await clearInput(v)), `random #${i}`);
});

test("clear: story proves and verifies with 28 public inputs", async () => {
  const story = vectors.find((v: any) => v.name === "story_lagoon_treasury");
  const input = await clearInput(story);
  const p = await prove("clear", input);
  assert.equal(p.publicSignals.length, 28);
  assert.deepEqual(p.publicSignals, [input.round_id, input.supply, input.reserve, ...input.active, ...input.C, input.p_star, ...input.alloc]);
  assert.ok(await snarkjs.groth16.verify(vk.clear, p.publicSignals, p.raw));
  const t = [...p.publicSignals];
  t[23] = "151"; // D's partial fill
  assert.equal(await snarkjs.groth16.verify(vk.clear, t, p.raw), false);
  console.log(`    clear proof: ${p.ms} ms`);
});

test("clear: tampered results cannot be proven", async () => {
  const story = vectors.find((v: any) => v.name === "story_lagoon_treasury");
  const base = await clearInput(story);
  const mut = (f: (x: any) => void) => {
    const x = structuredClone(base);
    f(x);
    return x;
  };
  // altered allocation (same total)
  assert.equal(await satisfiable("clear", mut((x) => { x.alloc[3] = "149"; x.alloc[4] = "1"; })), false, "altered alloc");
  // p* not equal to any bid price
  assert.equal(await satisfiable("clear", mut((x) => { x.p_star = "9950000"; })), false, "p* between bids");
  // p* lower than the rule's (more for the issuer to give away)
  assert.equal(await satisfiable("clear", mut((x) => { x.p_star = "9800000"; x.alloc = ["300", "250", "300", "150", "0", "0", "0", "0"]; })), false, "p* too low");
  // wrong commitment for an active slot
  assert.equal(await satisfiable("clear", mut((x) => { x.C[2] = (BigInt(x.C[2]) + 1n).toString(); })), false, "wrong commitment");
  // hiding an active bid by marking it inactive changes the public inputs the contract builds,
  // but also check the circuit rejects a winner's price swap
  assert.equal(await satisfiable("clear", mut((x) => { x.price[0] = "10300000"; })), false, "opening changed");
});

test("clear: skipped tie order cannot be proven", async () => {
  const tie = vectors.find((v: any) => v.name === "tie_order_is_slot_order"); // 80 then 20
  const base = await clearInput(tie);
  assert.ok(await satisfiable("clear", base));
  const swapped = structuredClone(base);
  swapped.alloc[0] = "20";
  swapped.alloc[1] = "80";
  assert.equal(await satisfiable("clear", swapped), false);
});

test("clear: inactive slots are forced to zero allocation", async () => {
  const v = vectors.find((v: any) => v.name === "empty_slots_interleaved");
  const base = await clearInput(v);
  const x = structuredClone(base);
  x.alloc[0] = "5";
  x.alloc[3] = "195";
  assert.equal(await satisfiable("clear", x), false);
});
