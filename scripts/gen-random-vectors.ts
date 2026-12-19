// Random books + TS results -> vectors/clearing-random.json.
// The Rust test (clearing::test::random_vectors_match_ts) must reproduce every case,
// and the circuit test proves a sample of them. Deterministic seed for reproducibility.
import { writeFileSync } from "node:fs";
import { clear } from "../packages/clearing/src/index.ts";

let s = 20261219 >>> 0;
const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const cases = [];
for (let i = 0; i < 2000; i++) {
  const supply = BigInt(1 + Math.floor(r() * 1000));
  const reserve = BigInt(9_000_000 + Math.floor(r() * 10) * 100_000);
  const bids = Array.from({ length: 8 }, () =>
    r() < 0.2 ? null : { price: BigInt(8_500_000 + Math.floor(r() * 20) * 100_000), qty: BigInt(Math.floor(r() * 1100)) });
  const res = clear({ supply, reserve, bids });
  cases.push({
    supply: supply.toString(),
    reserve: reserve.toString(),
    bids: bids.map((b) => (b ? { price: b.price.toString(), qty: b.qty.toString() } : null)),
    expected: { clearingPrice: res.clearingPrice.toString(), alloc: res.alloc.map(String), sold: res.sold.toString() },
  });
}
writeFileSync("vectors/clearing-random.json", JSON.stringify({ seed: 20261219, cases }) + "\n");
console.log(`wrote ${cases.length} random cases`);
