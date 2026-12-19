import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { commitment, fromHex, keypairFromSeed, openSealed } from "@tranche/core";
import { parseSubmitBid } from "../src/lib/horizon.ts";

// A real submit_bid transaction (investor D) from the public demo book, as Horizon serves it.
const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fx = read("./fixtures/submit-bid-tx.json");
const demo = read("../../deployments/runs/testnet-audit-demo.json");
const D = "GBKB26ZKBJUDHR5L4HR7TU6QC3IEOK5T5NRJHPHLUL5THBPHMQPZOMLU";

test("horizon fallback: a submit_bid transaction yields the bid, and the auditor key opens it", async () => {
  const bid = parseSubmitBid(fx.envelope_xdr, demo.book, demo.roundId, D);
  assert.ok(bid);
  assert.equal(bid.escrow, 4_000_000_000n);
  assert.equal(bid.encAuditor.length, 160);
  assert.equal(bid.encSettler.length, 160);
  const opening = await openSealed(bid.encAuditor, await keypairFromSeed(fromHex(demo.auditorSeedHex)));
  assert.equal(opening.price, 9_900_000n); // 0.99 USDC
  assert.equal(opening.qty, 400n);
  assert.equal(await commitment(opening, D, demo.roundId), bid.commitment);
});

test("horizon fallback: ignores the transaction for another book, round or bidder", () => {
  const other = "CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574";
  assert.equal(parseSubmitBid(fx.envelope_xdr, other, demo.roundId, D), null);
  assert.equal(parseSubmitBid(fx.envelope_xdr, demo.book, demo.roundId + 1, D), null);
  assert.equal(parseSubmitBid(fx.envelope_xdr, demo.book, demo.roundId, "GDNAYJFJGIUPHBKZ3NQAHCWDEXTM7GHXXHTRB4DRCUKQ3SSIDYDADN6R"), null);
  assert.equal(parseSubmitBid("not xdr", demo.book, demo.roundId, D), null);
});
