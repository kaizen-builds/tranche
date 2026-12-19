import { useEffect, useState } from "react";
import { loadRound, STATUS, MODE, type BidView, type ResultView, type RoundView } from "../lib/book.ts";
import { usdc, hex, timeLeft } from "../lib/format.ts";
import { Addr, Badge, ErrorNote } from "../ui.tsx";

export function Round({ book, id }: { book?: string; id: number }) {
  const [data, setData] = useState<{ round: RoundView; bids: (BidView | null)[]; result: ResultView | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!book || !Number.isFinite(id)) return;
    let live = true;
    const load = () => loadRound(book, id).then((d) => live && setData(d), (e) => live && setError(e));
    load();
    const i = setInterval(load, 10_000);
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => {
      live = false;
      clearInterval(i);
      clearInterval(t);
    };
  }, [book, id]);

  if (!book) return <p>No round given.</p>;
  if (error && !data) return <ErrorNote error={error} />;
  if (!data) return <p className="running"><span className="spinner" /> Reading the round from Stellar testnet…</p>;
  const { round, bids, result } = data;
  const tone = round.status === 0 ? "open" : round.status === 3 ? "warn" : "done";
  const closed = Number(round.close_at) <= Date.now() / 1000;

  return (
    <>
      <section className="pagehead">
        <p className="eyebrow">Public round · what anyone can see on-chain</p>
        <h1>
          Round {round.id} <Badge tone={tone}>{STATUS[round.status]}</Badge> <Badge tone="muted">{MODE[round.mode]} mode</Badge>
        </h1>
        <dl className="kv">
          <dt>Book</dt><dd><Addr id={book} /></dd>
          <dt>Issuer</dt><dd><Addr id={round.issuer} /></dd>
          <dt>Asset</dt><dd><Addr id={round.asset} /> · {String(round.supply)} units on offer</dd>
          <dt>Reserve</dt><dd>{usdc(round.reserve)} USDC</dd>
          <dt>Bidding</dt><dd>{closed ? `closed ${new Date(Number(round.close_at) * 1000).toLocaleString()}` : `closes in ${timeLeft(Number(round.close_at))}`}</dd>
          <dt>Bids</dt><dd>{round.active} active of {round.slots_used} sealed (max 8)</dd>
        </dl>
      </section>

      {result && (
        <section className="clearbox">
          <div><span className="dim">Clearing price</span><b>{usdc(result.clearing_price)} USDC</b></div>
          <div><span className="dim">Sold</span><b>{String(result.sold)} / {String(round.supply)}</b></div>
          <div><span className="dim">Raised</span><b>{usdc(result.clearing_price * result.sold)} USDC</b></div>
        </section>
      )}

      <section>
        <h2>The book</h2>
        <table className="table">
          <thead>
            <tr><th>Slot</th><th>Bidder</th><th>Commitment</th><th>Escrow</th><th>Price</th><th>Qty</th><th>Filled</th><th /></tr>
          </thead>
          <tbody>
            {bids.map((b, i) => {
              if (!b) return null;
              const a = result?.alloc[i];
              return (
                <tr key={i} className={!b.active ? "lost" : a && a > 0n ? "won" : ""}>
                  <td>{i}</td>
                  <td><Addr id={b.bidder} /></td>
                  <td className="mono dim" title={hex(b.commitment)}>{hex(b.commitment).slice(0, 12)}…</td>
                  <td>{usdc(b.escrow, 0)}</td>
                  <td>{b.revealed ? usdc(b.price) : <span className="sealed">sealed</span>}</td>
                  <td>{b.revealed ? String(b.qty) : <span className="sealed">sealed</span>}</td>
                  <td>{!b.active ? "withdrawn" : a === undefined ? "—" : a === 0n ? "0" : String(a)}</td>
                  <td>{a && a > 0n && b.delivered ? <Badge tone="done">delivered</Badge> : b.delivered || b.refunded ? <Badge tone="muted">escrow refunded</Badge> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="fine">
          {round.mode === 0
            ? "In ZK mode no bid is ever opened on-chain. The clearing price and fills above were accepted only because a Groth16 proof showed they follow the uniform-price rule over the committed bids. Losing bids stay sealed for good; escrow is just a rounded upper bound."
            : "Reveal mode: bidders opened their commitments after close, so prices and quantities are public."}
        </p>
      </section>
    </>
  );
}
