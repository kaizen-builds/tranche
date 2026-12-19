import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clearer, replayTxs, replayChecks, type RecordedRun } from "../src/lib/replay.ts";

const run = JSON.parse(readFileSync(new URL("../../deployments/runs/testnet-zk-latest.json", import.meta.url), "utf8")) as RecordedRun;

test("replay finds every recorded tx and expects only the cheat to fail", () => {
  const txs = replayTxs(run);
  assert.ok(txs.length >= 12);
  const failed = txs.filter((t) => t.expect === "failed");
  assert.equal(failed.length, 1);
  assert.match(failed[0].step, /FAILED/);
  assert.ok(txs.some((t) => /finalized/.test(t.step) && t.expect === "success"));
  assert.ok(txs.some((t) => /settled/.test(t.step) && t.expect === "success"));
});

test("replay checks pass only when the ledger agrees with the record", () => {
  const txs = replayTxs(run);
  const good: Record<string, boolean> = Object.fromEntries(txs.map((t) => [t.hash, t.expect === "success"]));
  const round = { settled: true, clearingPrice: run.clearingPrice, alloc: run.alloc };
  assert.ok(replayChecks(run, good, round).every((c) => c.ok));

  // The cheat succeeding on-chain would be a failed check.
  const cheat = txs.find((t) => t.expect === "failed")!;
  assert.ok(replayChecks(run, { ...good, [cheat.hash]: true }, round).some((c) => !c.ok));
  // A missing transaction is reported.
  const missing = { ...good };
  delete missing[txs[0].hash];
  assert.equal(replayChecks(run, missing, round)[0].ok, false);
  // A different on-chain allocation or an unreadable round is reported.
  assert.ok(replayChecks(run, good, { ...round, alloc: ["1000", "0", "0", "0", "0", "0", "0", "0"] }).some((c) => !c.ok));
  assert.ok(replayChecks(run, good, null).some((c) => !c.ok));
});

test("replay shows the price as USDC, not raw units", () => {
  const txs = replayTxs(run);
  const good = Object.fromEntries(txs.map((t) => [t.hash, t.expect === "success"]));
  const c = replayChecks(run, good, { settled: true, clearingPrice: "9900000", alloc: run.alloc });
  assert.equal(c.find((x) => /clearing price/.test(x.label))!.detail, "0.99 USDC");
});

test("replay says 8 investor bids plus 1 test bid, never 9 bids", () => {
  assert.equal(clearer("all 9 bids sealed and proven in 6.4 s (while the contracts deployed)"),
    "8 investor bids sealed and proven in 6.4 s, plus 1 from an unapproved wallet to test the allowlist (while the contracts deployed)");
  assert.equal(clearer("issuer approved 8 investors (allowlist)"), "issuer approved 8 investors (allowlist)");
});
