import { test } from "node:test";
import assert from "node:assert/strict";
import { fillLabel, parseUsd, usdc, short, timeLeft, hex, roundInputProblem } from "../src/lib/format.ts";

test("parseUsd reads up to 7 decimals and rejects junk", () => {
  assert.equal(parseUsd("0.99"), 9_900_000n);
  assert.equal(parseUsd(" 12 "), 120_000_000n);
  assert.equal(parseUsd("1.0000001"), 10_000_001n);
  for (const bad of ["", "-1", "1.00000001", "1,5", "abc"]) assert.throws(() => parseUsd(bad));
});

test("usdc formats 7-decimal amounts", () => {
  assert.equal(usdc(9_900_000n, 2).replace(/,/g, ""), "0.99");
  assert.equal(usdc(9_900_000_000n, 2).replace(/,/g, ""), "990.00");
});

test("short, hex and timeLeft", () => {
  assert.equal(short("GABCDEFGHIJKLMNOP", 3), "GAB…NOP");
  assert.equal(short("GABC", 3), "GABC");
  assert.equal(hex([0, 15, 255]), "000fff");
  const now = Date.now() / 1000;
  assert.match(timeLeft(now + 95), /^1m 3\ds$/); // 95 s, not 90: a few ms of delay must not round down to 1m 29s
  assert.match(timeLeft(now + 2 * 86400 + 3 * 3600 + 5), /^2d 3h$/);
  assert.equal(timeLeft(now - 10), "0m 00s");
});

test("round form: bad supply, reserve or window is refused with a reason", () => {
  assert.equal(roundInputProblem("1000", "0.95", "5"), null);
  assert.match(roundInputProblem("-5", "0.95", "5")!, /Units/);
  assert.match(roundInputProblem("0", "0.95", "5")!, /Units/);
  assert.match(roundInputProblem("1.5", "0.95", "5")!, /Units/);
  assert.match(roundInputProblem("2000000", "0.95", "5")!, /1,000,000/);
  assert.match(roundInputProblem("1000", "0", "5")!, /above 0/);
  assert.match(roundInputProblem("1000", "abc", "5")!, /Reserve/);
  assert.match(roundInputProblem("1000", "-1", "5")!, /Reserve/);
  assert.match(roundInputProblem("1000", "0.95", "0")!, /window/);
  assert.match(roundInputProblem("1000", "0.95", "")!, /window/);
  assert.match(roundInputProblem("1000", "0.95", "99999")!, /7 days/);
});

test("fill labels say how much of the bid was filled, in tTBILL", () => {
  assert.equal(fillLabel(0n, 200n), "not filled");
  assert.equal(fillLabel(300n, 300n), "300 of 300 tTBILL, full");
  assert.equal(fillLabel(150n, 400n), "150 of 400 tTBILL, partial");
  assert.equal(fillLabel(150n), "150 tTBILL filled");
  assert.equal(fillLabel("0"), "not filled");
  assert.equal(fillLabel(undefined), "not settled yet");
});
