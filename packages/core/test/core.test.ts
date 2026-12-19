import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { commitment, addrField, poseidonHash, randomSalt, keypairFromSeed, sealOpening, openSealed, FIELD_R } from "../src/index.ts";

test("poseidon matches circomlib reference value for [1,2]", async () => {
  // Published circomlib test vector (poseidon.js test, t=3)
  assert.equal(
    await poseidonHash([1n, 2n]),
    0x115cc0f5e7d690413df64c6b9662e9cf2a3617f2743245519e19607a4417189an,
  );
});

test("addr_field fits in 248 bits and is address-specific", () => {
  const a = Keypair.random().publicKey();
  const b = Keypair.random().publicKey();
  assert.ok(addrField(a) < 1n << 248n);
  assert.notEqual(addrField(a), addrField(b));
});

test("commitment is bound to bidder and round", async () => {
  const o = { price: 9_900_000n, qty: 400n, salt: randomSalt() };
  const a = Keypair.random().publicKey();
  const c1 = await commitment(o, a, 1);
  assert.ok(c1 < FIELD_R);
  assert.notEqual(c1, await commitment(o, a, 2));
  assert.notEqual(c1, await commitment(o, Keypair.random().publicKey(), 1));
});

test("sealed opening round-trips and fails with the wrong key", async () => {
  const kp = await keypairFromSeed(randomBytes(32));
  const other = await keypairFromSeed(randomBytes(32));
  const o = { price: 10_200_000n, qty: 300n, salt: randomSalt() };
  const ct = await sealOpening(o, kp.publicKey);
  assert.equal(ct.length, 96);
  assert.deepEqual(await openSealed(ct, kp), o);
  await assert.rejects(openSealed(ct, other));
});
