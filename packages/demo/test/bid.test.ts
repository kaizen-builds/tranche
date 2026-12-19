import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { commitment, fromBytes, keypairFromSeed, openSealed, randomBytes } from "@tranche/core";
import { prepareBid } from "../src/bid.ts";
import { suggestEscrow, usd, ESCROW_BUCKET, STORY_BIDS } from "../src/story.ts";

test("escrow is rounded up to a 50 USDC bucket and always covers price x qty", () => {
  assert.equal(suggestEscrow(usd("0.99"), 400n), usd("400"));
  assert.equal(suggestEscrow(usd("1.02"), 300n), usd("350"));
  for (let i = 0; i < 500; i++) {
    const p = BigInt(1 + Math.floor(Math.random() * 30_000_000));
    const q = BigInt(1 + Math.floor(Math.random() * 2000));
    const e = suggestEscrow(p, q);
    assert.ok(e >= p * q && e - p * q < ESCROW_BUCKET && e % ESCROW_BUCKET === 0n);
  }
});

test("story bids clear the README's way: total demand above supply", () => {
  assert.ok(STORY_BIDS.reduce((a, b) => a + b.qty, 0n) > 1000n);
});

test("a prepared bid commits to the opening and only the two keys can open it", async () => {
  const settler = await keypairFromSeed(randomBytes(32));
  const auditor = await keypairFromSeed(randomBytes(32));
  const stranger = await keypairFromSeed(randomBytes(32));
  const bidder = Keypair.random().publicKey();
  const price = usd("0.99");
  const qty = 400n;
  const b = await prepareBid({ bidder, roundId: 7, price, qty, escrow: suggestEscrow(price, qty), reserve: usd("0.95"), supply: 1000n, settlerPub: settler.publicKey, auditorPub: auditor.publicKey });

  assert.equal(fromBytes(new Uint8Array(b.args.commitment)), b.commitment);
  assert.equal(b.commitment, await commitment(b.opening, bidder, 7));
  assert.equal(b.args.proof.length, 0); // no prover given (reveal mode)
  assert.equal(b.args.enc_settler.length, 160);

  for (const [ct, kp] of [[b.args.enc_settler, settler], [b.args.enc_auditor, auditor]] as const) {
    const o = await openSealed(new Uint8Array(ct), kp);
    assert.equal(o.price, price);
    assert.equal(o.qty, qty);
    assert.equal(o.salt, b.opening.salt);
  }
  await assert.rejects(openSealed(new Uint8Array(b.args.enc_settler), stranger));
});
