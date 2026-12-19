import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeProof, bidWitnessInput, clearWitnessInput } from "../src/prover-core.ts";
import { fromBytes } from "@tranche/core";
import { Keypair } from "@stellar/stellar-sdk";

const word = (b: Uint8Array, i: number) => fromBytes(b.slice(i * 32, (i + 1) * 32));

test("proof encoding is A || B (c1 before c0) || C, 256 bytes", () => {
  const p = { pi_a: ["1", "2", "1"], pi_b: [["3", "4"], ["5", "6"], ["1", "0"]], pi_c: ["7", "8", "1"] };
  const b = encodeProof(p);
  assert.equal(b.length, 256);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((i) => word(b, i)), [1n, 2n, 4n, 3n, 6n, 5n, 7n, 8n]);
});

test("bid witness carries every signal as a decimal string", () => {
  const fields = (...xs: number[]) => {
    const b = new Uint8Array(32 * xs.length);
    xs.forEach((x, i) => (b[32 * i + 31] = x));
    return b;
  };
  const w = bidWitnessInput({
    opening: { price: 9_900_000n, qty: 400n, salt: 42n }, commitment: 5n, roundId: 3, addrField: 6n, escrow: 7n, reserve: 8n, supply: 1000n,
    settlerPub: fields(10, 11), auditorPub: fields(12, 13), encSettler: fields(20, 21, 22, 23, 24), encAuditor: fields(30, 31, 32, 33, 34), rSettler: 99n, rAuditor: 98n,
  });
  assert.deepEqual(w, {
    commitment: "5", round_id: "3", addr_field: "6", escrow: "7", reserve: "8", supply: "1000", price: "9900000", qty: "400", salt: "42",
    settler_pk: ["10", "11"], auditor_pk: ["12", "13"],
    enc_settler: ["20", "21", "22", "23", "24"], enc_auditor: ["30", "31", "32", "33", "34"],
    r_settler: "99", r_auditor: "98",
  });
});

test("clear witness zeroes inactive slots and rejects the wrong slot count", () => {
  const slot = { bidder: Keypair.random().publicKey(), commitment: 11n, opening: { price: 2n, qty: 3n, salt: 4n } };
  const slots = [slot, null, null, null, null, null, null, null];
  const alloc = [3n, 0n, 0n, 0n, 0n, 0n, 0n, 0n];
  const w: any = clearWitnessInput({ roundId: 1, supply: 10n, reserve: 1n, slots, clearingPrice: 2n, alloc });
  assert.deepEqual(w.active, ["1", "0", "0", "0", "0", "0", "0", "0"]);
  assert.equal(w.C[0], "11");
  assert.equal(w.price[1], "0");
  assert.equal(w.p_star, "2");
  assert.throws(() => clearWitnessInput({ roundId: 1, supply: 10n, reserve: 1n, slots: slots.slice(0, 7), clearingPrice: 2n, alloc }));
});
