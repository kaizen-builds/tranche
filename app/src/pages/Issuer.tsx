import { useEffect, useState } from "react";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { chain } from "../lib/rpc.ts";
import { useDesk } from "../lib/useDesk.ts";
import { addDemoInvestors, resetSandbox, sandboxSettler, saveSandbox, setupSandbox, type Sandbox } from "../lib/sandbox.ts";
import { loadRound, statusLabel, type ResultView, type RoundView } from "../lib/book.ts";
import { parseUsd, roundInputProblem, timeLeft, usdc } from "../lib/format.ts";
import { Addr, Badge, ErrorNote, Tx, PageHead } from "../ui.tsx";
import { Coins, Doc, Shield, Users, Check } from "../icons.tsx";

export function Issuer() {
  const desk = useDesk();
  const { sb } = desk;
  const [forgot, setForgot] = useState<string | null>(null);
  const notice = forgot ?? desk.notice;
  const setSb = (s: Sandbox | null) => {
    setForgot(null);
    desk.setSb(s);
  };
  const [confirmForget, setConfirmForget] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const say = (m: string) => setLog((l) => [...l, m]);

  async function act(f: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!sb) {
    return (
      <>
        <PageHead n="Issuer" label="Lagoon Treasury Fund" title={<>Open your own <em>issuer desk.</em></>}>
          Your browser sets up a private desk on Stellar testnet in about 1 to 2 minutes; testnet's faucet sets the pace. Then open a round, approve
          investors, and run the settler yourself.
        </PageHead>
        {notice && <p className="restored" role="status">{notice}</p>}
        <section className="launch" data-reveal>
          <ul className="plan four">
            <li><span><Coins size={18} /></span><b>Your tTBILL</b><small>OpenZeppelin token, 1,000,000 minted to you</small></li>
            <li><span><Coins size={18} /></span><b>Demo USDC</b><small>Classic asset + contract, with a faucet</small></li>
            <li><span><Doc size={18} /></span><b>Your tranche_book</b><small>Wired to the shared Groth16 verifiers</small></li>
            <li><span><Shield size={18} /></span><b>Settler + auditor keys</b><small>Demo roles, kept in this browser</small></li>
          </ul>
          <div className="launch-go">
            <button className="primary big" disabled={busy} onClick={() => act(async () => setSb(await setupSandbox(say)))}>
              {busy ? "Setting up…" : <>Set up my desk <span className="arrow">→</span></>}
            </button>
            <p className="fine">Testnet only. In production the settler and auditor are separate parties; here they share your browser so one person can try every role.</p>
          </div>
          <Log lines={log} busy={busy} />
          <ErrorNote error={error} />
        </section>
      </>
    );
  }

  return (
    <>
      <PageHead n="Issuer desk" label="Your desk on testnet" title={<>Lagoon <em>Treasury Fund</em></>} art={false}>
        Open a round, approve who may bid, then run the settler once bidding closes.
      </PageHead>
      <section className="meta" data-reveal>
        <span><i>Issuer</i> <Addr id={Keypair.fromSecret(sb.issuerSecret).publicKey()} /></span>
        <span><i>Book</i> <Addr id={sb.book} /></span>
        <span><i>tTBILL</i> <Addr id={sb.tbill} /></span>
        <span><i>USDC</i> <Addr id={sb.usdc} /></span>
      </section>
      <div className="grid2" data-reveal>
        <NewRound sb={sb} setSb={setSb} busy={busy} act={act} />
        <Investors sb={sb} setSb={setSb} busy={busy} act={act} say={say} />
      </div>
      <Log lines={log} busy={busy} />
      <ErrorNote error={error} />
      <section>
        <p className="eyebrow"><span>03</span> Your rounds</p>
        {sb.rounds.length === 0 && <div className="empty">No rounds yet. Open one above.</div>}
        {[...sb.rounds].reverse().map((r) => (
          <RoundCard key={r.id} sb={sb} id={r.id} startLedger={r.startLedger} busy={busy} act={act} say={say} />
        ))}
      </section>
      <p className="fine">
        {confirmForget ? (
          <>
            Forget this desk? Its contracts stay on testnet, but this browser drops its keys.{" "}
            <button className="ghost small" onClick={() => { resetSandbox(); desk.setSb(null); setConfirmForget(false); setForgot("Desk forgotten. Its keys are gone from this browser; its contracts stay on testnet."); window.scrollTo(0, 0); }}>Yes, forget it</button>{" "}
            <button className="ghost small" onClick={() => setConfirmForget(false)}>Cancel</button>
          </>
        ) : (
          <button className="ghost small" onClick={() => setConfirmForget(true)}>Forget this desk</button>
        )}
      </p>
    </>
  );
}

type Act = (f: () => Promise<void>) => Promise<void>;

function NewRound({ sb, setSb, busy, act }: { sb: Sandbox; setSb: (s: Sandbox) => void; busy: boolean; act: Act }) {
  const [supply, setSupply] = useState("1000");
  const [reserve, setReserve] = useState("0.95");
  const [mins, setMins] = useState("5");
  const [done, setDone] = useState<string | null>(null);
  const problem = roundInputProblem(supply, reserve, mins);
  return (
    <div className="card">
      <p className="eyebrow"><span>01</span> New round</p>
      <h3>Open a round</h3>
      <div className="form">
        <label>Units on offer<input value={supply} onChange={(e) => setSupply(e.target.value)} /></label>
        <label>Reserve price (USDC)<input value={reserve} onChange={(e) => setReserve(e.target.value)} /></label>
        <label>Bidding window (minutes)<input value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        {problem && <p className="blocked">{problem}</p>}
        <button
          className="primary"
          disabled={busy || problem !== null}
          onClick={() =>
            act(async () => {
              if (roundInputProblem(supply, reserve, mins)) return;
              const issuer = Keypair.fromSecret(sb.issuerSecret);
              const book: any = await chain.client(sb.book, issuer);
              const startLedger = (await chain.server.getLatestLedger()).sequence;
              const closeAt = Math.floor(Date.now() / 1000) + Number(mins) * 60;
              const sent = await (
                await book.create_round({
                  issuer: issuer.publicKey(),
                  asset: sb.tbill,
                  supply: BigInt(supply),
                  reserve: parseUsd(reserve),
                  close_at: BigInt(closeAt),
                  reveal_until: BigInt(closeAt + 600),
                  settle_by: BigInt(closeAt + 30 * 86400),
                  mode: 0,
                })
              ).signAndSend();
              const id = Number(sent.result);
              const next = { ...sb, rounds: [...sb.rounds, { id, startLedger, closeAt, supply, reserve: String(parseUsd(reserve)) }] };
              saveSandbox(next);
              setSb(next);
              setDone(sent.sendTransactionResponse.hash);
            })
          }
        >
          Open round (ZK mode)
        </button>
      </div>
      {done && <p className="fine">Opened. <Tx hash={done} /> The {supply} tTBILL are escrowed in the book.</p>}
    </div>
  );
}

function Investors({ sb, setSb, busy, act, say }: { sb: Sandbox; setSb: (s: Sandbox) => void; busy: boolean; act: Act; say: (m: string) => void }) {
  const [addr, setAddr] = useState("");
  const round = sb.rounds.at(-1);
  async function approve(addrs: string[]) {
    if (!round) throw new Error("Open a round first.");
    const book: any = await chain.client(sb.book, Keypair.fromSecret(sb.issuerSecret));
    const sent = await (await book.set_eligible({ round: round.id, addrs, ok: true })).signAndSend();
    say(`approved ${addrs.length} address(es) for round ${round.id}: ${sent.sendTransactionResponse.hash.slice(0, 10)}…`);
  }
  return (
    <div className="card">
      <p className="eyebrow"><span>02</span> <Users size={13} /> Allowlist</p>
      <h3>Approve investors</h3>
      <p className="fine">Only approved addresses can bid. Approvals apply to your latest round{round ? ` (round ${round.id})` : ""}.</p>
      <div className="form">
        <label>
          Approve an address (for example your Varial wallet, formerly Freighter)
          <input className="mono" value={addr} onChange={(e) => setAddr(e.target.value.trim())} placeholder="G…" />
        </label>
        <button disabled={busy || !round || !StrKey.isValidEd25519PublicKey(addr)} onClick={() => act(async () => { await approve([addr]); setAddr(""); })}>
          Approve
        </button>
        <button
          disabled={busy || !round}
          onClick={() =>
            act(async () => {
              let s = sb;
              if (s.investors.length < 3) {
                s = await addDemoInvestors(s, 3 - s.investors.length, say);
                setSb(s);
              }
              await approve(s.investors.map((i) => Keypair.fromSecret(i.secret).publicKey()));
            })
          }
        >
          Create &amp; approve 3 demo investors
        </button>
      </div>
      {sb.investors.length > 0 && (
        <p className="fine">
          Demo investors: {sb.investors.map((i) => i.name).join(", ")}. Bid as them on <a href="#/invest">Investor</a>.
        </p>
      )}
    </div>
  );
}

function RoundCard({ sb, id, startLedger, busy, act, say }: { sb: Sandbox; id: number; startLedger: number; busy: boolean; act: Act; say: (m: string) => void }) {
  const [d, setD] = useState<{ round: RoundView; result: ResultView | null } | null>(null);
  const [n, setN] = useState(0);
  const [, tick] = useState(0);
  // What this page just did (1 = proven, 2 = settled), shown at once while RPC catches up.
  const [done, setDone] = useState<{ status: 1 | 2; result?: ResultView } | null>(null);
  useEffect(() => {
    loadRound(sb.book, id).then(setD, () => {});
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [sb.book, id, n]);
  // While bidding is open, re-read every 10 s so the sealed-bid count follows bids placed elsewhere.
  useEffect(() => {
    if (!d || d.round.status !== 0) return;
    const t = setInterval(() => setN((x) => x + 1), 10_000);
    return () => clearInterval(t);
  }, [d?.round.status]);
  // Re-read every 3 s until the chain shows what we did (RPC can lag a ledger or two). No page reload.
  useEffect(() => {
    if (!done || (d && d.round.status >= done.status)) return;
    const t = setInterval(() => setN((x) => x + 1), 3000);
    return () => clearInterval(t);
  }, [done, d]);
  if (!d) return <div className="card dim">Round {id}…</div>;
  const round = { ...d.round, status: Math.max(d.round.status, done?.status ?? 0) };
  const result = d.result ?? done?.result ?? null;
  const catchingUp = !!done && d.round.status < done.status;
  const closed = Number(round.close_at) <= Date.now() / 1000;
  const refresh = () => setN((x) => x + 1);
  const stage = round.status === 0 ? (closed ? 1 : 0) : round.status === 1 ? 2 : round.status === 2 ? 3 : 0;
  return (
    <div className="card roundcard">
      <div className="rc-head">
        <div>
          <b>Round {id}</b> <Badge tone={statusLabel(round).tone}>{statusLabel(round).text}</Badge>
          <div className="dim">
            {String(round.supply)} tTBILL · reserve {usdc(round.reserve)} · {round.active} sealed bid{round.active === 1 ? "" : "s"} ·{" "}
            {closed ? "bidding closed" : `closes in ${timeLeft(Number(round.close_at))}`}
          </div>
        </div>
        {result && (
          <div className="rc-result"><span>cleared at</span><b>{usdc(result.clearing_price)}</b><span>sold {String(result.sold)}</span></div>
        )}
      </div>
      <ol className="stepper small">
        {["Bidding", "Closed", "Proven", "Settled"].map((l, i) => (
          <li key={l} className={i < stage || stage === 3 ? "done" : i === stage ? "active" : "todo"}>
            <i>{i < stage || stage === 3 ? <Check size={12} /> : i + 1}</i><span>{l}</span>
          </li>
        ))}
      </ol>
      <div className="actions">
        <a className="button ghost small" href={`#/round/${sb.book}/${id}`}>Public page</a>
        <a className="button ghost small" href={`#/auditor?book=${sb.book}&round=${id}`}>Audit</a>
        {catchingUp && <span className="dim small" role="status">Done. Waiting for testnet RPC to show it…</span>}
        {round.status === 0 && closed && round.active === 0 && (
          <p className="fine emptyround" role="status">
            No bids were placed, so there is nothing to prove or settle. Your {String(round.supply)} tTBILL stays in escrow until{" "}
            {new Date(Number(round.settle_by) * 1000).toLocaleDateString()}; after that anyone can cancel the round and it goes back to you.
          </p>
        )}
        {round.status === 0 && closed && round.active > 0 && (
          <button
            className="primary small"
            disabled={busy}
            onClick={() =>
              act(async () => {
                const s = await sandboxSettler(sb, (m) => say(`settler: ${m}`));
                say("settler: decrypting bids and proving the clearing in your browser…");
                const r = await s.finalizeZk(id, startLedger);
                say(`finalized at ${usdc(r.result.clearing_price)} USDC (proof ${r.proveMs} ms)`);
                setDone({ status: 1, result: r.result as ResultView });
                refresh();
              })
            }
          >
            Run settler (prove &amp; finalize)
          </button>
        )}
        {round.status === 1 && (
          <button
            className="primary small"
            disabled={busy}
            onClick={() =>
              act(async () => {
                const s = await sandboxSettler(sb, (m) => say(`settler: ${m}`));
                const r = await s.settle(id);
                say(`settled: you received ${usdc(r.proceeds)} USDC; winners got their tTBILL, escrow change refunded`);
                setDone({ status: 2 });
                refresh();
              })
            }
          >
            Settle
          </button>
        )}
      </div>
    </div>
  );
}

function Log({ lines, busy }: { lines: string[]; busy: boolean }) {
  if (!lines.length) return null;
  return (
    <ol className="log small">
      {lines.slice(-8).map((l, i) => <li key={i}><span>•</span><span>{l}</span></li>)}
      {busy && <li><span className="spinner" /><span className="dim">working…</span></li>}
    </ol>
  );
}

