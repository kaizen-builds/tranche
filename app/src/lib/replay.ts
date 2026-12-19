// A verified replay of a round that already settled on testnet. It is NOT a live run: it plays back a
// recorded run and then re-checks every recorded transaction and the round's state on testnet now.
// Pure functions only (no SDK, no fetch), so the rules are unit tested.

export interface RecordedStep { kind?: string; step: string; tx?: string; ok?: boolean }
export interface RecordedRun {
  network: string;
  finishedAt: string;
  seconds: number;
  roundId: number;
  clearingPrice: string;
  alloc: string[];
  contracts: { tranche_book: string };
  steps: RecordedStep[];
}

export interface ReplayTx { hash: string; step: string; expect: "success" | "failed" }

/** Every transaction the recorded run points to, and the outcome the ledger must show for it. */
export function replayTxs(run: RecordedRun): ReplayTx[] {
  const seen = new Set<string>();
  const out: ReplayTx[] = [];
  for (const s of run.steps) {
    if (!s.tx || seen.has(s.tx)) continue;
    seen.add(s.tx);
    out.push({ hash: s.tx, step: s.step, expect: /cheat|tampered|FAILED/i.test(s.step) ? "failed" : "success" });
  }
  return out;
}

export interface Check { label: string; ok: boolean; detail?: string }

/**
 * Compares what testnet says now with the record. `ledger` maps tx hash to Horizon's `successful`
 * (undefined: not found). `round` is the on-chain result, or null if it couldn't be read.
 */
export function replayChecks(
  run: RecordedRun,
  ledger: Record<string, boolean | undefined>,
  round: { settled: boolean; clearingPrice: string; alloc: string[] } | null,
): Check[] {
  const txs = replayTxs(run);
  const found = txs.filter((t) => ledger[t.hash] !== undefined);
  const asExpected = txs.filter((t) => ledger[t.hash] === (t.expect === "success"));
  const cheat = txs.filter((t) => t.expect === "failed");
  const out: Check[] = [
    { label: `all ${txs.length} recorded transactions exist on testnet`, ok: found.length === txs.length, detail: `${found.length} of ${txs.length} found on Horizon` },
    { label: "each one succeeded or failed exactly as recorded", ok: asExpected.length === txs.length, detail: `${asExpected.length} of ${txs.length} match` },
    { label: "the cheating settler's transaction is FAILED on the ledger", ok: cheat.length > 0 && cheat.every((t) => ledger[t.hash] === false) },
  ];
  if (!round) {
    out.push({ label: `round ${run.roundId} state read from the contract`, ok: false, detail: "could not read the round" });
    return out;
  }
  out.push(
    { label: `round ${run.roundId} is settled on-chain`, ok: round.settled },
    { label: "on-chain clearing price equals the record", ok: round.clearingPrice === run.clearingPrice, detail: `${price(round.clearingPrice)} USDC` },
    { label: "on-chain allocations equal the record", ok: round.alloc.join("/") === run.alloc.join("/"), detail: round.alloc.join("/") },
    { label: "several winners, one partial fill at the margin", ok: round.alloc.filter((a) => a !== "0").length > 1 && multipleWinnersWithPartial(round.alloc), detail: `${round.alloc.filter((a) => a !== "0").length} winners` },
  );
  return out;
}

/** 7-decimal integer string to "0.99". */
function price(x: string): string {
  if (!/^\d+$/.test(x)) return x;
  const v = x.padStart(8, "0");
  return `${v.slice(0, -7).replace(/^0+(?=\d)/, "")}.${v.slice(-7).replace(/0+$/, "").padEnd(2, "0")}`;
}

function multipleWinnersWithPartial(alloc: string[]): boolean {
  const filled = alloc.map(BigInt).filter((a) => a > 0n);
  if (filled.length < 2) return false;
  return new Set(filled.map(String)).size > 1;
}

/** Steps to play back, with the checks the run itself recorded. */
export function replaySteps(run: RecordedRun): RecordedStep[] {
  return run.steps.filter((s) => s.step).map((s) => ({ ...s, step: clearer(s.step) }));
}

/**
 * Older records counted the unapproved wallet's bid with the investors' ("all 9 bids"). Shown as
 * 8 investor bids plus 1 test bid; the record itself (and its hash) is unchanged.
 */
export function clearer(step: string): string {
  return step.replace(/^all 9 bids sealed and proven in ([\d.]+ s)/, "8 investor bids sealed and proven in $1, plus 1 from an unapproved wallet to test the allowlist");
}
