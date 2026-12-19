import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUsd, usdc, short, timeLeft, hex } from "../src/lib/format.ts";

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
  assert.match(timeLeft(now + 90), /^1m 3\ds$/);
  assert.match(timeLeft(now + 2 * 86400 + 3 * 3600 + 5), /^2d 3h$/);
  assert.equal(timeLeft(now - 10), "0m 00s");
});
