import { test } from "node:test";
import assert from "node:assert/strict";
import { auditCsv, auditJson } from "../src/lib/auditreport.ts";

const rows = [
  { slot: 0, bidder: "GA", tx: "t0", price: 10_200_000n, qty: 300n, escrow: 3_500_000_000n, match: true, alloc: 300n },
  { slot: 3, bidder: "GD", tx: "t3", price: 9_900_000n, qty: 400n, escrow: 4_000_000_000n, match: true, alloc: 150n },
  { slot: 4, bidder: "GE", tx: "t4", price: 9_800_000n, qty: 200n, escrow: 2_000_000_000n, match: false, alloc: 0n },
];
const meta = { book: "CBOOK", round: "5", clearingPrice: 9_900_000n, source: "rpc", at: "2026-12-20T00:00:00Z" };

test("audit JSON has every bid, its fill and the match result, and no key", () => {
  const j = JSON.parse(auditJson(meta, rows));
  assert.equal(j.round, 5);
  assert.equal(j.bids.length, 3);
  assert.equal(j.bids[1].fill, "150 of 400 tTBILL, partial");
  assert.equal(j.allMatch, false);
  assert.ok(!/seed|key/i.test(Object.keys(j).join(" ")));
});

test("audit CSV has a header and one line per bid", () => {
  const lines = auditCsv(rows).trim().split("\n");
  assert.equal(lines.length, 4);
  assert.match(lines[0], /^slot,bidder,price_usdc/);
  assert.match(lines[2], /"150 of 400 tTBILL, partial"/);
  assert.match(lines[3], /,no,t4$/);
});
