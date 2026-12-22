import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { runStory, type StoryRecord, type StoryStep } from "@tranche/demo";
import { DEPLOYMENT, NET } from "../lib/env.ts";
import { ago, loadLastRun, saveLastRun } from "../lib/lastRun.ts";
import { browserProver } from "../lib/prover.ts";
import { Tx, ErrorNote, PageHead } from "../ui.tsx";
import { usdc, fillLabel } from "../lib/format.ts";
import { forgetEverything } from "../lib/forget.ts";
import { Arrow, Check, Clock, Cross, Eye, Lock, Shield } from "../icons.tsx";

const Replay = lazy(() => import("./Replay.tsx").then((m) => ({ default: m.Replay })));
const BIDDING_SECS = 80;
/** With no account created after this long, the faucet is slow: offer the verified replay. */
const SLOW_SETUP_SECS = 45;
const NAMES = ["A", "B", "C", "D", "E", "F", "G", "H"];
type Step = StoryStep & { at: number };

const STAGES: { label: string; hint: string; done: (s: Step[], rec: StoryRecord | null) => boolean }[] = [
  { label: "Accounts", hint: "Fresh testnet accounts from friendbot", done: (s) => s.some((x) => /^created/.test(x.step)) },
  { label: "Contracts", hint: "tTBILL, two verifiers, the book", done: (s) => s.some((x) => /deployed tranche_book/.test(x.step)) },
  { label: "Round opens", hint: "1,000 tTBILL escrowed, 8 approved", done: (s) => s.some((x) => x.kind === "set_eligible") },
  { label: "Sealed bids", hint: "Proven in this tab while contracts deploy", done: (s) => s.filter((x) => x.kind === "submit_bid").length === 8 },
  { label: "Bidding closes", hint: "80-second window", done: (s) => s.some((x) => /^settler:/.test(x.step)) },
  { label: "Clearing proof", hint: "A cheat fails on-chain, then the real proof", done: (s) => s.some((x) => x.kind === "finalize") },
  { label: "Settlement", hint: "Tokens and USDC move", done: (s) => s.some((x) => x.kind === "settle") },
  { label: "Checks", hint: "10 checks, transactions linked", done: (_s, r) => !!r },
];

export function Run({ query }: { query: URLSearchParams }) {
  // A finished run is kept in this browser, so leaving the page or reloading doesn't lose it.
  const [saved] = useState(loadLastRun);
  const [steps, setSteps] = useState<Step[]>(saved?.steps ?? []);
  const [state, setState] = useState<"idle" | "running" | "done" | "error">(saved ? (saved.rec.checks.every((c) => c.ok) ? "done" : "error") : "idle");
  const [error, setError] = useState<unknown>(null);
  const [rec, setRec] = useState<StoryRecord | null>(saved?.rec ?? null);
  const [restored, setRestored] = useState(!!saved);
  const [t0, setT0] = useState(saved?.t0 ?? 0);
  const [now, setNow] = useState(Date.now());
  const logEnd = useRef<HTMLLIElement>(null);
  // The replay lives in the address (#/run?replay=1), so it can be linked to and Back leaves it.
  const replay = query.get("replay") === "1";
  const setReplay = (on: boolean) => { window.location.hash = on ? "#/run?replay=1" : "#/run"; };
  useEffect(() => { window.scrollTo(0, 0); }, [replay]);

  useEffect(() => {
    if (state !== "running") return;
    const i = setInterval(() => setNow(Date.now()), 250);
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(i);
      window.removeEventListener("beforeunload", warn);
    };
  }, [state]);
  useEffect(() => {
    // Follow the newest step inside the log box only; never move the page itself.
    const box = logEnd.current?.closest(".log") as HTMLElement | null;
    if (box) box.scrollTop = box.scrollHeight;
  }, [steps.length]);

  async function start() {
    setSteps([]);
    setRec(null);
    setError(null);
    setState("running");
    setRestored(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    const started = Date.now();
    setT0(started);
    const log: Step[] = [];
    try {
      const r = await runStory({
        net: NET,
        mode: "zk",
        prover: browserProver,
        code: { hashes: DEPLOYMENT.wasmHashes as any },
        biddingSecs: BIDDING_SECS,
        onStep: (s) => {
          const st = { ...s, at: Date.now() };
          log.push(st);
          setSteps((prev) => [...prev, st]);
        },
      });
      saveLastRun({ rec: r, steps: log, t0: started });
      setRec(r);
      setState(r.checks.every((c) => c.ok) ? "done" : "error");
    } catch (e) {
      setError(e);
      setState("error");
    }
  }

  const sealed = steps.filter((s) => s.kind === "submit_bid");
  const checks = steps.filter((s) => s.ok !== undefined);
  const elapsed = Math.max(0, Math.round(((rec?.finishedAt ? Date.parse(rec.finishedAt) : now) - t0) / 1000));
  const book = rec?.contracts.tranche_book;
  const activeIdx = state === "running" ? STAGES.findIndex((g) => !g.done(steps, rec)) : -1;
  const wait = steps.find((s) => /^waiting \d+s/.test(s.step));
  const closeLeft = wait ? Math.max(0, Math.ceil((wait.at + Number(/(\d+)s/.exec(wait.step)![1]) * 1000 - now) / 1000)) : null;
  // Fills and price appear as soon as finalize lands, not only when the whole run ends.
  const finalized = steps.find((s) => s.result)?.result ?? (rec ? { clearingPrice: rec.clearingPrice, alloc: rec.alloc } : null);
  const raised = finalized ? BigInt(finalized.clearingPrice) * finalized.alloc.reduce((a, x) => a + BigInt(x), 0n) : null;
  const settledNow = steps.some((s) => s.kind === "settle");
  // Time left, from the round's own clock once it exists: the round closes BIDDING_SECS after it
  // opens, and finalize + settle + checks take about 30 s after that. Before the round opens, the
  // setup (accounts, contracts, proofs) usually takes 40 to 90 s depending on the network.
  const opened = steps.find((s) => s.kind === "create_round");
  const left =
    state !== "running" ? null
      : finalized ? 10
        : opened ? Math.max(5, Math.round((opened.at + (BIDDING_SECS + 6) * 1000 - now) / 1000) + 30)
          : null; // before the round opens, setup time depends on testnet and the machine: no fake countdown

  const slowFaucet = state === "running" && elapsed > SLOW_SETUP_SECS && !steps.some((s) => /^created/.test(s.step));
  // Any stop before the round settles (faucet, RPC, timeout) offers the replay; a live run is never faked.
  const netError = state === "error" && !steps.some((s) => s.kind === "settle");

  if (replay) {
    return (
      <>
        <PageHead n="Judge mode" label="Replay of a settled round" title={<>A verified <em>replay.</em></>}>
          Testnet's faucet or RPC can be slow. This replays the latest showcase round, which really settled on testnet, and
          re-checks every one of its transactions on the ledger now. It is labelled as a replay because it is not a live run.
        </PageHead>
        <Suspense fallback={<div className="page-loading" aria-busy="true"><span />Loading…</div>}>
          <Replay onExit={() => setReplay(false)} />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <PageHead n="Judge mode" label="2 min 20 s to 4 min, no wallet" title={<>Run a whole round <em>for me.</em></>}>
        Your browser runs the full story on Stellar testnet. Eight investors seal their bids with zero-knowledge proofs
        made right here. The contract refuses an outsider, a second bid, a late bid and a cheating settler. Then a
        proof sets one uniform price that every winner pays, and everything settles on-chain, with 10 checks and a link to every transaction.
      </PageHead>

      {state === "idle" && (
        <section className="launch" data-reveal>
          <ol className="plan">
            {STAGES.map((g, i) => (
              <li key={g.label} style={{ "--d": i } as React.CSSProperties}>
                <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                <b>{g.label}</b>
                <small>{g.hint}</small>
              </li>
            ))}
          </ol>
          <div className="launch-go">
            <button className="primary big" onClick={start}>Start the round <span className="arrow">→</span></button>
            <button className="ghost" onClick={() => setReplay(true)}>Testnet slow? Watch a verified replay (not live)</button>
            <p className="fine">
              Keys are made in this tab. Only the throwaway auditor key is kept, in this browser with the run. Nothing is sent anywhere except Stellar testnet. Keep the
              tab open for 2 min 20 s to 4 min (six measured runs took 140 to 219 s; it depends on testnet and your machine).
            </p>
          </div>
        </section>
      )}

      {restored && rec && (
        <p className="restored" data-reveal>
          <span>{`Your last run, saved in this browser: finished ${ago(rec.finishedAt ?? new Date().toISOString())}, round ${rec.roundId}, ${rec.checks.filter((c) => c.ok).length} of ${rec.checks.length} checks passed.`}</span>
          <span className="actions">
            <button className="ghost small" onClick={start}>Run a new one</button>
            <button className="ghost small" onClick={() => { forgetEverything(); window.location.reload(); }}>Forget it</button>
          </span>
        </p>
      )}

      {state !== "idle" && (
        <>
          <section className="runbar" aria-live="polite">
            <div className="runbar-head">
              <span className={`pulse ${state}`} />
              <b>{state === "running" ? STAGES[Math.max(0, activeIdx)].label + "…" : state === "done" ? "Round settled" : "Stopped"}</b>
              <span className="mono dim"><Clock size={15} /> {elapsed} s</span>
              {state === "running" && (left !== null ? <span className="mono dim">about {left} s left</span> : <span className="mono dim">setting up; about {BIDDING_SECS + 36} s more once the round opens</span>)}
              {closeLeft !== null && closeLeft > 0 && state === "running" && (
                <span className="countdown mono">bidding closes in {closeLeft} s</span>
              )}
            </div>
            <ol className="stepper">
              {STAGES.map((g, i) => {
                const done = g.done(steps, rec);
                const st = done ? "done" : i === activeIdx ? "active" : "todo";
                return (
                  <li key={g.label} className={st}>
                    <i>{done ? <Check size={13} /> : i + 1}</i>
                    <span>{g.label}</span>
                  </li>
                );
              })}
            </ol>
            <ErrorNote error={error} />
            {(slowFaucet || netError) && (
              <p className="blocked replay-offer">
                {slowFaucet ? `Testnet's faucet hasn't answered in ${elapsed} s.` : "This live run stopped before settling."} You can keep waiting, or{" "}
                <button className="ghost small" onClick={() => setReplay(true)}>watch a verified replay of the last settled round</button>{" "}
                (clearly labelled, not live).
              </p>
            )}
          </section>

          <section className="split runsplit">
            <div>
              <p className="eyebrow"><span><Eye size={14} /></span> What the public sees</p>
              <div className="slots">
                {NAMES.map((n, i) => {
                  const s = sealed[i];
                  const alloc = finalized?.alloc[i];
                  const won = alloc !== undefined && alloc !== "0";
                  return (
                    <div key={n} className={`slot ${s ? "taken" : ""} ${won ? "won" : ""}`}>
                      <div className="slot-top">
                        <span className="slotn">slot {i}</span>
                        {s && <Lock size={14} />}
                      </div>
                      {s ? (
                        <>
                          <span className="sealedline"><i /><i /><i /><i /> price</span>
                          <span className="sealedline"><i /><i /><i /> qty</span>
                          <span className="slot-foot">
                            {alloc !== undefined ? <b className="alloc">{fillLabel(alloc)}</b> : <span className="dim">sealed</span>}
                            <Tx hash={s.tx} />
                          </span>
                        </>
                      ) : (
                        <span className="dim">waiting</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className={`pricecard ${finalized ? "set" : ""}`}>
                <span>Clearing price</span>
                <b>{finalized ? `${usdc(finalized.clearingPrice)} USDC` : "..."}</b>
                <small>{!finalized ? "appears once the proof is verified on-chain" : settledNow ? `issuer received ${usdc(raised!)} USDC` : `proof verified; ${usdc(raised!)} USDC to settle`}</small>
              </div>
            </div>
            <div>
              <p className="eyebrow"><span><Shield size={14} /></span> Every step, on testnet</p>
              <ol className="log">
                {steps.map((s, i) => (
                  <li key={i} className={s.ok === undefined ? "" : s.ok ? "ok" : "bad"} ref={i === steps.length - 1 ? logEnd : undefined}>
                    <span>{s.ok === undefined ? "•" : s.ok ? <Check size={14} /> : <Cross size={14} />}</span>
                    <span>
                      {s.step}
                      {s.detail && <span className="dim"> · {s.detail.length > 56 ? s.detail.slice(0, 52) + "…" : s.detail}</span>}{" "}
                      <Tx hash={s.tx} />
                    </span>
                  </li>
                ))}
                {state === "running" && <li className="working"><span className="spinner" /><span className="dim">working</span></li>}
              </ol>
            </div>
          </section>
        </>
      )}

      {rec && (
        <section className="verdict" data-reveal>
          <div className="verdict-head">
            <div>
              <p className="eyebrow"><span>Result</span> round {rec.roundId} · {rec.seconds}s</p>
              <h2>{checks.filter((c) => c.ok).length} of {checks.length} checks passed</h2>
            </div>
            <div className="verdict-nums">
              <div><span>Price</span><b>{usdc(rec.clearingPrice)}</b></div>
              <div><span>Fills</span><b>{rec.alloc.filter((a) => a !== "0").join(" · ")}</b></div>
              <div><span>Raised</span><b>{usdc(raised!, 0)}</b></div>
            </div>
          </div>
          <ul className="checks">
            {checks.map((c, i) => (
              <li key={i} className={c.ok ? "ok" : "bad"}>
                <i>{c.ok ? <Check size={14} /> : <Cross size={14} />}</i>
                <span>{c.step.replace(/^check: /, "")}</span>
              </li>
            ))}
          </ul>
          <div className="cta">
            <a className="button primary" href={`#/round/${book}/${rec.roundId}`}>Open your round's public view <Arrow size={16} /></a>
            {rec.auditorSeedHex && (
              <a className="button ghost" href={`#/auditor?book=${book}&round=${rec.roundId}`}>
                Open every bid as the auditor
              </a>
            )}
            <button className="ghost" onClick={start}>Run it again</button>
          </div>
          <p className="fine">This run and its throwaway auditor key are saved in this browser only, so the auditor page can open this book later. The key is never put in a link. In production only the auditor holds the key.</p>
        </section>
      )}
    </>
  );
}
