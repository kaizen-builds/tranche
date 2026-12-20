import { test } from "node:test";
import assert from "node:assert/strict";
import { forgetEverything } from "../src/lib/forget.ts";

function mem(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() } as Storage;
}

test("forget removes only this site's saved state", () => {
  const ls = mem({ "tranche.lastRun.v1": "{}", "tranche.sandbox.v1": "{}", "tranche.mybids.v1": "[]", "other.app": "x" });
  const ss = mem({ "tranche.auditorKey.CBOOK": "ab" });
  assert.equal(forgetEverything([ls, ss]), 4);
  assert.equal(ls.length, 1);
  assert.equal(ls.getItem("other.app"), "x");
  assert.equal(ss.length, 0);
});
