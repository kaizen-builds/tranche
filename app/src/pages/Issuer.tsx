import { useEffect, useState } from "react";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { chain } from "../lib/env.ts";
import { addDemoInvestors, loadSandbox, resetSandbox, sandboxSettler, saveSandbox, setupSandbox, type Sandbox } from "../lib/sandbox.ts";
import { loadRound, STATUS, type ResultView, type RoundView } from "../lib/book.ts";
import { parseUsd, timeLeft, usdc } from "../lib/format.ts";
import { Addr, Badge, ErrorNote, Tx } from "../ui.tsx";

export function Issuer() {
  const [sb, setSb] = useState<Sandbox | null>(loadSandbox);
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
      <section className="pagehead">
        <p className="eyebrow">Issuer · Lagoon Treasury Fund</p>
        <h1>Open your own desk</h1>
        <p className="lede">
          This sets up a private issuer desk on Stellar testnet, from your browser: an issuer account, your own tTBILL
          (OpenZeppelin token, 1,000,000 minted to you), demo USDC with a faucet for your investors, and your own
          tranche_book wired to the shared Groth16 verifiers. About 30 seconds.
        </p>
        <p className="fine">
          Testnet only. The desk's keys, including the settler and auditor demo keys, are kept in this browser's localStorage.
          In production the settler and auditor would be separate parties.
        </p>
        <button className="primary big" disabled={busy} onClick={() => act(async () => setSb(await setupSandbox(say)))}>
          {busy ? "Setting up…" : "Set up my desk"}
        </button>
        <Log lines={log} busy={busy} />
        <ErrorNote error={error} />
      </section>
    );
  }

  return (
    <>
      <section className="pagehead">
        <p className="eyebrow">Issuer · your desk on testnet</p>
        <h1>Lagoon Treasury Fund</h1>
        <dl className="kv">
          <dt>Issuer</dt><dd><Addr id={Keypair.fromSecret(sb.issuerSecret).publicKey()} /></dd>
          <dt>tranche_book</dt><dd><Addr id={sb.book} /></dd>
          <dt>tTBILL</dt><dd><Addr id={sb.tbill} /></dd>
          <dt>USDC (demo)</dt><dd><Addr id={sb.usdc} /></dd>
        </dl>
      </section>
      <div className="grid2">
        <NewRound sb={sb} setSb={setSb} busy={busy} act={act} />
        <Investors sb={sb} setSb={setSb} busy={busy} act={act} say={say} />
      </div>
      <Log lines={log} busy={busy} />
      <ErrorNote error={error} />
      <section>
        <h2>Your rounds</h2>
        {sb.rounds.length === 0 && <p className="dim">No rounds yet.</p>}
        {[...sb.rounds].reverse().map((r) => (
          <RoundCard key={r.id} sb={sb} id={r.id} startLedger={r.startLedger} busy={busy} act={act} say={say} />
        ))}
      </section>
      <p className="fine">
        <button className="ghost small" onClick={() => { if (confirm("Forget this desk? Its contracts stay on testnet.")) { resetSandbox(); setSb(null); } }}>
          Forget this desk
        </button>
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
  return (
    <div className="card">
      <h3>Open a round</h3>
      <div className="form">
        <label>Units on offer<input value={supply} onChange={(e) => setSupply(e.target.value)} /></label>
        <label>Reserve price (USDC)<input value={reserve} onChange={(e) => setReserve(e.target.value)} /></label>
        <label>Bidding window (minutes)<input value={mins} onChange={(e) => setMins(e.target.value)} /></label>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            act(async () => {
              const issuer = Keypair.fromSecret(sb.issuerSecret);
              const book: any = await chain.client(sb.book, issuer);
              const startLedger = (await chain.server.getLatestLedger()).sequence;
              const closeAt = Math.floor(Date.now() / 1000) + Math.max(1, Number(mins)) * 60;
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
      <h3>Investors (allowlist)</h3>
      <p className="fine">Only approved addresses can bid. Approvals apply to your latest round{round ? ` (round ${round.id})` : ""}.</p>
      <div className="form">
        <label>
          Approve an address (e.g. your Varial wallet)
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
  useEffect(() => {
    loadRound(sb.book, id).then(setD, () => {});
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [sb.book, id, n]);
  if (!d) return <div className="card dim">Round {id}…</div>;
  const { round, result } = d;
  const closed = Number(round.close_at) <= Date.now() / 1000;
  const refresh = () => {
    setN((x) => x + 1);
    setTimeout(() => setN((x) => x + 1), 5000); // RPC can lag a ledger behind
  };
  return (
    <div className="card row">
      <div>
        <b>Round {id}</b> <Badge tone={round.status === 0 ? "open" : "done"}>{STATUS[round.status]}</Badge>
        <div className="dim">
          {String(round.supply)} tTBILL · reserve {usdc(round.reserve)} · {round.active} sealed bid(s) ·{" "}
          {closed ? "bidding closed" : `closes in ${timeLeft(Number(round.close_at))}`}
          {result && <> · cleared at <b>{usdc(result.clearing_price)}</b>, sold {String(result.sold)}</>}
        </div>
      </div>
      <div className="actions">
        <a className="button ghost small" href={`#/round/${sb.book}/${id}`}>Public page</a>
        <a className="button ghost small" href={`#/auditor?book=${sb.book}&round=${id}&key=${sb.auditorSeedHex}`}>Audit</a>
        {round.status === 0 && closed && (
          <button
            className="primary small"
            disabled={busy}
            onClick={() =>
              act(async () => {
                const s = await sandboxSettler(sb, (m) => say(`settler: ${m}`));
                say("settler: decrypting bids and proving the clearing in your browser…");
                const r = await s.finalizeZk(id, startLedger);
                say(`finalized at ${usdc(r.result.clearing_price)} USDC (proof ${r.proveMs} ms)`);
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

