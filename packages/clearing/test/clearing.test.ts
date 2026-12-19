import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clear, inputFromJson, type Bid, type ClearingInput } from "../src/index.ts";

const vectors = JSON.parse(
  readFileSync(new URL("../../../vectors/clearing.json", import.meta.url), "utf8"),
);

for (const v of vectors.cases) {
  test(`vector: ${v.name}`, () => {
    const r = clear(inputFromJson(v));
    assert.equal(r.clearingPrice.toString(), v.expected.clearingPrice);
    assert.deepEqual(r.alloc.map(String), v.expected.alloc);
    assert.equal(r.sold.toString(), v.expected.sold);
    assert.equal(r.unsold.toString(), v.expected.unsold);
  });
}

/**
 * Independent reference: sort by (price desc, slot asc) and walk down the book.
 * Written differently from src/ on purpose, so the property test compares two
 * implementations rather than one with itself.
 */
function reference(inp: ClearingInput): { p: bigint; alloc: bigint[] } {
  const alloc = inp.bids.map(() => 0n);
  const book = inp.bids
    .map((b, slot) => ({ b, slot }))
    .filter((x): x is { b: Bid; slot: number } =>
      x.b !== null && x.b.price >= inp.reserve && x.b.qty >= 1n && x.b.qty <= inp.supply)
    .sort((x, y) => (x.b.price === y.b.price ? x.slot - y.slot : x.b.price > y.b.price ? -1 : 1));
  if (book.length === 0) return { p: 0n, alloc };
  const total = book.reduce((s, x) => s + x.b.qty, 0n);
  if (total <= inp.supply) {
    for (const x of book) alloc[x.slot] = x.b.qty;
    return { p: book[book.length - 1].b.price, alloc };
  }
  // find the marginal price level
  let cum = 0n;
  let p = 0n;
  for (const x of book) {
    cum += x.b.qty;
    if (cum >= inp.supply) { p = x.b.price; break; }
  }
  let left = inp.supply;
  for (const x of book) {
    if (x.b.price < p) break;
    const take = x.b.qty < left ? x.b.qty : left;
    alloc[x.slot] = take;
    left -= take;
  }
  return { p, alloc };
}

/** Small deterministic PRNG so failures are reproducible. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("property: clear() == independent reference on 5000 random books", () => {
  const r = rng(42);
  for (let iter = 0; iter < 5000; iter++) {
    const supply = BigInt(1 + Math.floor(r() * 1000));
    const reserve = BigInt(90 + Math.floor(r() * 10));
    const bids = Array.from({ length: 8 }, () =>
      r() < 0.2 ? null : {
        // narrow price range so ties are common
        price: BigInt(85 + Math.floor(r() * 20)),
        qty: BigInt(Math.floor(r() * 1100)),
      });
    const inp = { supply, reserve, bids };
    const got = clear(inp);
    const want = reference(inp);
    assert.equal(got.clearingPrice, want.p, JSON.stringify(inp, (_, x) => typeof x === "bigint" ? x.toString() : x));
    assert.deepEqual(got.alloc, want.alloc);
    assert.ok(got.sold <= supply);
  }
});
