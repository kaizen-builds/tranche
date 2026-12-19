import { useEffect, useRef, useState } from "react";
import { runStory, type StoryRecord, type StoryStep } from "@tranche/demo";
import { DEPLOYMENT, NET } from "../lib/env.ts";
import { browserProver } from "../lib/prover.ts";
import { Tx, ErrorNote, Badge } from "../ui.tsx";
import { usdc } from "../lib/format.ts";

const NAMES = ["A", "B", "C", "D", "E", "F", "G", "H"];

export function Run() {
  const [steps, setSteps] = useState<StoryStep[]>([]);
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [error, setError] = useState<unknown>(null);
  const [rec, setRec] = useState<StoryRecord | null>(null);
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(Date.now());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state !== "running") return;
    const i = setInterval(() => setNow(Date.now()), 500);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(i);
      window.removeEventListener("beforeunload", warn);
    };
  }, [state]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [steps.length]);

  async function start() {
    setSteps([]);
    setRec(null);
    setError(null);
    setState("running");
    setT0(Date.now());
    try {
      const r = await runStory({
        net: NET,
        mode: "zk",
        prover: browserProver,
        code: { hashes: DEPLOYMENT.wasmHashes as any },
        biddingSecs: 100,
        onStep: (s) => setSteps((prev) => [...prev, s]),
      });
      setRec(r);
      setState(r.checks.every((c) => c.ok) ? "done" : "error");
    } catch (e) {
      setError(e);
      setState("error");
    }
  }

  const sealed = steps.filter((s) => s.kind === "submit_bid");
  const finalized = steps.find((s) => s.kind === "finalize");
  const checks = steps.filter((s) => s.ok !== undefined);
  const elapsed = Math.round(((state === "running" ? now : rec ? Date.parse(rec.finishedAt!) : now) - t0) / 1000);
  const book = rec?.contracts.tranche_book;

  return (
    <>
      <section className="pagehead">
        <p className="eyebrow">Judge mode</p>
        <h1>Run a whole round for me</h1>
        <p className="lede">
          This runs the README story on Stellar testnet from your browser: 12 fresh accounts from friendbot, a fresh
          tTBILL token and tranche_book (from the code already on testnet), 8 sealed bids each with a Groth16 proof made
          here, one unapproved wallet refused, a clearing proof, settlement, and an auditor check.
        </p>
        <p className="fine">
          The keys it uses are generated in this tab and thrown away; nothing is sent to any server but Stellar testnet.
          It takes about two minutes, most of it the 100-second bidding window.
        </p>
        {state !== "running" && (
          <button className="primary big" onClick={start}>{state === "idle" ? "Start the round" : "Run it again"}</button>
        )}
        {state === "running" && <p className="running"><span className="spinner" /> Running… {elapsed}s</p>}
        <ErrorNote error={error} />
      </section>

      {(state !== "idle" || steps.length > 0) && (
        <section className="split runsplit">
          <div>
            <h2>What the public sees</h2>
            <div className="slots">
              {NAMES.map((n, i) => {
                const s = sealed[i];
                const alloc = rec?.alloc[i];
                return (
                  <div key={n} className={`slot ${s ? "taken" : ""} ${alloc && alloc !== "0" ? "won" : ""}`}>
                    <span className="slotn">slot {i}</span>
                    {s ? (
                      <>
                        <span className="lock">sealed bid</span>
                        <span className="mono dim">price hidden · qty hidden</span>
                        {alloc !== undefined && <span className="alloc">{alloc === "0" ? "not filled" : `filled ${alloc}`}</span>}
                        <Tx hash={s.tx} />
                      </>
                    ) : (
                      <span className="dim">empty</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="clearing">
              {rec ? (
                <>
                  <span className="dim">Clearing price</span>
                  <b>{usdc(rec.clearingPrice)} USDC</b>
                  <span className="dim">issuer received {usdc(BigInt(rec.clearingPrice) * rec.alloc.reduce((a, x) => a + BigInt(x), 0n))} USDC</span>
                </>
              ) : finalized ? (
                <span className="dim">finalized, settling…</span>
              ) : (
                <span className="dim">Clearing price appears after the proof is verified on-chain.</span>
              )}
            </div>
          </div>
          <div>
            <h2>Every step, on testnet</h2>
            <ol className="log">
              {steps.map((s, i) => (
                <li key={i} className={s.ok === undefined ? "" : s.ok ? "ok" : "bad"}>
                  <span>{s.ok === undefined ? "•" : s.ok ? "✓" : "✗"}</span>
                  <span>
                    {s.step}
                    {s.detail && <span className="dim"> · {s.detail.length > 60 ? s.detail.slice(0, 56) + "…" : s.detail}</span>}{" "}
                    <Tx hash={s.tx} />
                  </span>
                </li>
              ))}
            </ol>
            <div ref={endRef} />
          </div>
        </section>
      )}

      {rec && (
        <section className="result">
          <h2>
            {checks.filter((c) => c.ok).length} of {checks.length} checks passed in {rec.seconds}s{" "}
            {state === "done" ? <Badge tone="done">round settled</Badge> : <Badge tone="warn">see failures</Badge>}
          </h2>
          <div className="cta">
            <a className="button primary" href={`#/round/${book}/${rec.roundId}`}>Open the public round page</a>
            {rec.auditorSeedHex && (
              <a className="button ghost" href={`#/auditor?book=${book}&round=${rec.roundId}&key=${rec.auditorSeedHex}`}>
                Open every bid as the auditor
              </a>
            )}
          </div>
          <p className="fine">
            The auditor link carries this run's throwaway auditor key so you can try it. In production only the auditor holds it.
          </p>
        </section>
      )}
    </>
  );
}
