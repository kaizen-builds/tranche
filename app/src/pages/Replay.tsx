import { useEffect, useState } from "react";
import { LATEST_RUN } from "../lib/env.ts";
import { HORIZON } from "../lib/horizon.ts";
import { loadRound } from "../lib/book.ts";
import { replayChecks, replaySteps, replayTxs, type Check, type RecordedRun } from "../lib/replay.ts";
import { hex, usdc } from "../lib/format.ts";
import { Tx } from "../ui.tsx";
import { Check as CheckIcon, Cross } from "../icons.tsx";

const RUN = LATEST_RUN as RecordedRun;
const expectFail = (step: string) => /cheat|tampered|FAILED/i.test(step);
const STEP_MS = 260;

/** Horizon's view of one transaction: true succeeded, false failed, undefined not found or unreadable. */
async function ledgerOutcome(hash: string): Promise<boolean | undefined> {
  try {
    const res = await fetch(`${HORIZON}/transactions/${hash}`);
    if (!res.ok) return undefined;
    return Boolean((await res.json()).successful);
  } catch {
    return undefined;
  }
}

/**
 * A replay of the latest settled showcase round, for when testnet's faucet or RPC is too slow for a
 * live run. It plays back the recorded steps, then re-checks every recorded transaction on Horizon and
 * the round's result in the contract, now. It never says it is live.
 */
export function Replay({ onExit }: { onExit: () => void }) {
  const steps = replaySteps(RUN);
  const [shown, setShown] = useState(0);
  const [digest, setDigest] = useState("");
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [ledger, setLedger] = useState<Record<string, boolean | undefined>>({});

  useEffect(() => {
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(JSON.stringify(RUN)))
      .then((b) => setDigest(hex(new Uint8Array(b))), () => setDigest(""));
  }, []);

  useEffect(() => {
    if (shown >= steps.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [shown]);

  useEffect(() => {
    let live = true;
    (async () => {
      const txs = replayTxs(RUN);
      const outcomes = Object.fromEntries(await Promise.all(txs.map(async (t) => [t.hash, await ledgerOutcome(t.hash)] as const)));
      if (!live) return;
      setLedger(outcomes);
      let round = null;
      try {
        const s = await loadRound(RUN.contracts.tranche_book, RUN.roundId);
        round = { settled: Number(s.round.status) === 2, clearingPrice: String(s.result?.clearing_price ?? ""), alloc: (s.result?.alloc ?? []).map(String) };
      } catch {
        round = null;
      }
      if (live) setChecks(replayChecks(RUN, outcomes, round));
    })();
    return () => { live = false; };
  }, []);

  const played = steps.slice(0, shown);
  const done = shown >= steps.length;
  const passed = checks?.filter((c) => c.ok).length ?? 0;
  return (
    <section className="replay" aria-live="polite">
      <div className="replay-banner" role="note">
        <b>Replay, not live.</b>
        <span>
          This plays back round {RUN.roundId}, which settled on testnet on {new Date(RUN.finishedAt).toUTCString().slice(5, 22)} UTC
          in {RUN.seconds} s. No transaction is sent now. Each recorded transaction and the round's result are re-read from testnet below.
        </span>
        <button className="ghost small" onClick={onExit}>Back to a live run</button>
      </div>
      <div className="split runsplit">
        <div>
          <p className="eyebrow"><span>Recorded</span> what happened, step by step</p>
          <ol className="log">
            {played.map((s, i) => (
              <li key={i} className={s.ok === undefined ? "" : s.ok ? "ok" : "bad"}>
                <span>{s.ok === undefined ? "•" : s.ok ? <CheckIcon size={14} /> : <Cross size={14} />}</span>
                <span>
                  {s.step}{" "}
                  {s.tx && <Tx hash={s.tx} />}
                  {s.tx && ledger[s.tx] !== undefined && (
                    expectFail(s.step)
                      ? <span className={`pill ${ledger[s.tx] ? "bad" : "ok"}`}>{ledger[s.tx] ? "on ledger: success (should have failed)" : "on ledger: failed, as it should"}</span>
                      : <span className={`pill ${ledger[s.tx] ? "ok" : "bad"}`}>{ledger[s.tx] ? "on ledger: success" : "on ledger: failed"}</span>
                  )}
                </span>
              </li>
            ))}
            {!done && <li className="working"><span className="spinner" /><span className="dim">replaying</span></li>}
          </ol>
        </div>
        <div>
          <p className="eyebrow"><span>Re-checked now</span> against testnet</p>
          <div className="pricecard set">
            <span>Clearing price (recorded)</span>
            <b>{usdc(RUN.clearingPrice)} USDC</b>
            <small>fills {RUN.alloc.filter((a) => a !== "0").join(" · ")}, everyone pays the same price</small>
          </div>
          {checks ? (
            <>
              <h3 className="replay-score">{passed} of {checks.length} checks match testnet now</h3>
              <p className="fine">
                One recorded transaction is meant to fail: the cheating settler's. A check passes when the ledger shows it failed.
              </p>
              <ul className="checks">
                {checks.map((c) => (
                  <li key={c.label} className={c.ok ? "ok" : "bad"}>
                    <i>{c.ok ? <CheckIcon size={14} /> : <Cross size={14} />}</i>
                    <span>{c.label}{c.detail ? <span className="dim"> · {c.detail}</span> : null}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="dim"><span className="spinner" /> Reading {replayTxs(RUN).length} transactions from Horizon and round {RUN.roundId} from the contract…</p>
          )}
          <p className="fine mono replay-hash">record SHA-256 {digest ? `${digest.slice(0, 16)}…${digest.slice(-8)}` : "…"} · deployments/runs/testnet-zk-latest.json</p>
          <div className="cta">
            <a className="button primary" href={`#/round/${RUN.contracts.tranche_book}/${RUN.roundId}`}>Open round {RUN.roundId}'s public view</a>
            <a className="button ghost" href="#/auditor">Try the auditor on the public demo book</a>
          </div>
        </div>
      </div>
    </section>
  );
}
