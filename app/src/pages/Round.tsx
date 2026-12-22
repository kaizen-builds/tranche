import { useEffect, useState } from "react";
import { latestRoundOnChain, loadRound, statusLabel, InputError, MODE, type BidView, type ResultView, type RoundView } from "../lib/book.ts";
import { usdc, hex, timeLeft, fillLabel } from "../lib/format.ts";
import { Addr, Badge, ErrorNote, PageHead, Stats, Empty } from "../ui.tsx";
import { Eye, Lock } from "../icons.tsx";
import { DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { AUDIT_DEMO, loadLastRun } from "../lib/lastRun.ts";
import { loadSandbox } from "../lib/sandbox-data.ts";

export function Round({ book, id }: { book?: string; id: number }) {
  const [data, setData] = useState<{ round: RoundView; bids: (BidView | null)[]; result: ResultView | null } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [, tick] = useState(0);

  // #/round with no book: the main book's newest round (the showcase), read from the chain.
  // Your own judge run is reached from its result card, not from here.
  useEffect(() => {
    if (book) return;
    const main = DEPLOYMENT.contracts.tranche_book;
    let live = true; // left the page before testnet answered: don't pull the visitor back
    const goTo = (r: number) => {
      if (!live) return;
      history.replaceState(null, "", `#/round/${main}/${r}`);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    };
    void latestRoundOnChain(main).then((r) => goTo(r || LATEST_RUN.roundId), () => goTo(LATEST_RUN.roundId));
    return () => { live = false; };
  }, [book]);

  useEffect(() => {
    if (!book) return;
    let live = true;
    let i: ReturnType<typeof setInterval> | undefined;
    const load = () =>
      loadRound(book, id).then(
        (d) => live && (setData(d), setError(null)),
        (e) => {
          if (!live) return;
          setError(e);
          if (e instanceof InputError) clearInterval(i); // a missing round won't appear by retrying every 10 s
        },
      );
    load();
    i = setInterval(load, 10_000);
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => {
      live = false;
      clearInterval(i);
      clearInterval(t);
    };
  }, [book, id]);

  if (!book) return <Empty>Finding the latest round…</Empty>;
  if (error && !data)
    return (
      <>
        <PageHead n="Public round" label="On-chain view" title={Number.isInteger(id) ? `Round ${id}` : "Round not found"} />
        <ErrorNote error={error} />
        <p><a href={`#/round/${DEPLOYMENT.contracts.tranche_book}/${LATEST_RUN.roundId}`}>Open the latest round on testnet instead</a></p>
      </>
    );
  if (!data)
    return (
      <>
        <PageHead n="Public round" label="On-chain view" title={`Round ${id}`} />
        <p className="running"><span className="spinner" /> Reading the round from Stellar testnet…</p>
      </>
    );
  const { round, bids, result } = data;
  const label = statusLabel(round);
  const closed = Number(round.close_at) <= Date.now() / 1000;
  const whose =
    book === DEPLOYMENT.contracts.tranche_book ? "Showcase book: the project's main testnet book"
      : book === loadLastRun()?.rec.contracts.tranche_book ? "Your judge run's own book"
        : book === loadSandbox()?.book ? "Your issuer desk's book"
          : book === AUDIT_DEMO.book ? "Public demo book"
            : "A Tranche book on testnet";
  const max = result ? result.alloc.reduce((a, x) => (x > a ? x : a), 1n) : 1n;

  return (
    <>
      <PageHead
        n="Public round"
        label={whose}
        title={<>Round {round.id} <Badge tone={label.tone}>{label.text}</Badge></>}
      >
        {round.mode === 0
          ? "No individual bid price is published, not even a winner's. Every winner pays the same clearing price, set by one uniform rule. The contract accepted the price and fills only with a zero-knowledge proof that they follow that rule over these sealed bids."
          : "Reveal mode: bidders opened their commitments after close, so prices and quantities are public."}
      </PageHead>

      <section data-reveal>
        <Stats
          items={[
            { label: "Reserve", value: `${usdc(round.reserve)}`, sub: "USDC per unit" },
            { label: "Sealed bids", value: `${round.active}`, sub: `of 8 slots` },
            { label: "Clearing price", value: result ? usdc(result.clearing_price) : "...", sub: result ? "USDC, paid by every winner" : "after the proof", tone: "primary" },
            { label: "Sold", value: result ? `${result.sold}` : "...", sub: `of ${round.supply} units`, tone: "accent" },
            { label: "Raised", value: result ? usdc(result.clearing_price * result.sold, 0) : "...", sub: "USDC to the issuer", tone: "ink" },
          ]}
        />
      </section>

      <section className="meta" data-reveal>
        <span><i>Book</i> <Addr id={book} /></span>
        <span><i>Issuer</i> <Addr id={round.issuer} /></span>
        <span><i>Asset</i> <Addr id={round.asset} /></span>
        <span><i>Mode</i> {MODE[round.mode]}</span>
        <span><i>Bidding</i> {closed ? `closed ${new Date(Number(round.close_at) * 1000).toLocaleString()}` : `closes in ${timeLeft(Number(round.close_at))}`}</span>
      </section>

      <section>
        <p className="eyebrow" data-reveal><span><Eye size={14} /></span> The book</p>
        <div className="booktiles">
          {bids.map((b, i) => {
            if (!b) return null;
            const a = result?.alloc[i];
            const won = !!a && a > 0n;
            return (
              <article key={i} className={`btile ${won ? "won" : ""} ${!b.active ? "gone" : ""}`} data-reveal style={{ "--d": i % 4 } as React.CSSProperties}>
                <header>
                  <span className="slotn">slot {i}</span>
                  {won ? <Badge tone="done">{b.delivered ? "delivered" : "filled"}</Badge> : b.refunded || b.delivered ? <Badge tone="muted">refunded</Badge> : !b.active ? <Badge tone="warn">withdrawn</Badge> : <Lock size={14} />}
                </header>
                <Addr id={b.bidder} />
                <dl>
                  <dt>Price</dt><dd>{b.revealed ? usdc(b.price) : <span className="sealed">sealed</span>}</dd>
                  <dt>Qty</dt><dd>{b.revealed ? String(b.qty) : <span className="sealed">sealed</span>}</dd>
                  <dt>Escrow</dt><dd className="mono">{usdc(b.escrow, 0)}</dd>
                </dl>
                <div className="fillbar"><i style={{ width: `${a ? Number((a * 100n) / max) : 0}%` }} /></div>
                <footer>
                  <b className="mono">{fillLabel(a, b.revealed ? b.qty : undefined)}</b>
                  <span className="mono dim" title={hex(b.commitment)}>{hex(b.commitment).slice(0, 10)}…</span>
                </footer>
              </article>
            );
          })}
        </div>
        <p className="fine" data-reveal>Escrow is rounded up to 50 USDC, so it shows only a coarse bound. Commitments are Poseidon hashes of price, quantity, a secret salt, the bidder and the round.</p>
      </section>
    </>
  );
}
