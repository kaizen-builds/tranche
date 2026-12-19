import { test } from "node:test";
import assert from "node:assert/strict";
import { stripSecrets, navActive, biddingStatus } from "../src/lib/urlsafety.ts";

const KEY = "ab".repeat(32);
const SEED = "S" + "A".repeat(55);
const BOOK = "CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574";

test("auditor key is stripped from every URL form", () => {
  const cases: [string, string, string, string][] = [
    // [search, hash, expected search, expected hash]
    ["", `#/auditor?book=${BOOK}&round=5&key=${KEY}`, "", `#/auditor?book=${BOOK}&round=5`],
    ["", `#/auditor?key=${KEY}`, "", "#/auditor"],
    ["", `#/auditor?auditorKey=${KEY}&round=2`, "", "#/auditor?round=2"],
    ["", `#/auditor?k=${KEY}`, "", "#/auditor"],
    ["", `#/auditor?seed=whatever`, "", "#/auditor"],
    ["", `#/auditor?secret=${SEED}`, "", "#/auditor"],
    ["", `#/auditor?x=0x${KEY}`, "", "#/auditor"],
    ["", `#/auditor/${KEY}`, "", "#/auditor"],
    ["", `#/auditor&key=${KEY}`, "", "#/auditor"],
    [`?key=${KEY}`, "#/auditor", "", "#/auditor"],
    [`?utm=x&auditor_key=${KEY}`, "#/", "?utm=x", "#/"],
    ["", `#key=${KEY}`, "", ""],
    ["", `#/invest/${BOOK}/3?private_key=${SEED}`, "", `#/invest/${BOOK}/3`],
  ];
  for (const [s, h, es, eh] of cases) {
    const r = stripSecrets(s, h);
    assert.equal(r.search, es, `search of ${s} ${h}`);
    assert.equal(r.hash, eh, `hash of ${s} ${h}`);
    assert.equal(r.removed, true, `removed flag for ${s} ${h}`);
  }
});

test("ordinary links are left alone", () => {
  for (const h of ["#/", "#/run", `#/round/${BOOK}/5`, `#/auditor?book=${BOOK}&round=5`, "#/market", `#/invest/${BOOK}/2`]) {
    const r = stripSecrets("", h);
    assert.equal(r.hash, h);
    assert.equal(r.removed, false, h);
  }
  assert.deepEqual(stripSecrets("?ref=x", "#/run"), { search: "?ref=x", hash: "#/run", removed: false });
});

test("nav: showcase is underlined only for the showcase book", () => {
  const books = { main: BOOK, run: "CRUN", desk: "CDESK" };
  assert.equal(navActive(["round"], books), "round");
  assert.equal(navActive(["round", BOOK, "5"], books), "round");
  assert.equal(navActive(["round", "CRUN", "1"], books), "run");
  assert.equal(navActive(["round", "CDESK", "1"], books), "issuer");
  assert.equal(navActive(["round", "COTHER", "1"], books), null);
  assert.equal(navActive(["auditor"], books), "auditor");
  assert.equal(navActive([], books), null);
});

test("bidding status counts down and then says closed", () => {
  assert.deepEqual(biddingStatus(1000, 935, false), { open: true, label: "Bidding open · closes in 1m 05s" });
  assert.deepEqual(biddingStatus(1000, 1000, false), { open: false, label: "Bidding closed" });
  assert.deepEqual(biddingStatus(1000, 2000, true), { open: false, label: "Settled" });
  assert.equal(biddingStatus(100000, 0, false).label, "Bidding open · closes in 1d 3h");
});
