import { test } from "node:test";
import assert from "node:assert/strict";
import { readEvents } from "../src/events.ts";

// RPC cursors are "<toid>-<index>", where the ledger is toid >> 32.
const cursorAt = (ledger: number) => `${(BigInt(ledger) << 32n).toString().padStart(19, "0")}-4294967295`;

function fakeServer(pages: { events: any[]; cursor: string }[], health = { oldestLedger: 1000 }, latestLedger = 50_000) {
  const calls: any[] = [];
  return {
    calls,
    getHealth: async () => health,
    getEvents: async (req: any) => {
      calls.push(req);
      const p = pages[calls.length - 1] ?? { events: [], cursor: cursorAt(latestLedger) };
      return { ...p, latestLedger };
    },
  } as any;
}

test("an empty page is not the end: follows the cursor to the latest ledger", async () => {
  const s = fakeServer([
    { events: [], cursor: cursorAt(11_000) },
    { events: [], cursor: cursorAt(21_000) },
    { events: [{ id: "a" }, { id: "b" }], cursor: cursorAt(31_000) },
    { events: [], cursor: cursorAt(50_000) },
  ]);
  const out = await readEvents(s, "C", ["t"], 1);
  assert.deepEqual(out.map((e) => e.id), ["a", "b"]);
  assert.equal(s.calls.length, 4);
});

test("start ledger is clamped to the RPC retention window", async () => {
  const s = fakeServer([{ events: [], cursor: cursorAt(50_000) }], { oldestLedger: 7_777 });
  await readEvents(s, "C", ["t"], 5);
  assert.equal(s.calls[0].startLedger, 7_777);
  assert.equal(s.calls[0].cursor, undefined);
});

test("full pages keep paging even past the latest ledger cursor", async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: i }));
  const s = fakeServer([
    { events: full, cursor: cursorAt(50_000) },
    { events: [{ id: "last" }], cursor: cursorAt(50_001) },
  ]);
  const out = await readEvents(s, "C", ["t"], 2_000);
  assert.equal(out.length, 101);
  assert.equal(s.calls[1].cursor, cursorAt(50_000));
});

test("stops if the cursor does not move", async () => {
  const s = fakeServer([
    { events: [], cursor: cursorAt(9_000) },
    { events: [], cursor: cursorAt(9_000) },
  ]);
  await readEvents(s, "C", ["t"], 2_000);
  assert.equal(s.calls.length, 2);
});
