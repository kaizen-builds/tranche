import { useState } from "react";
import { commitment, fromHex, keypairFromSeed, openSealed, toBytes32 } from "@tranche/core";
import { readSealedBids } from "@tranche/settler";
import { chain, DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { loadConfig, loadRound } from "../lib/book.ts";
import { usdc, hex } from "../lib/format.ts";
import { loadSandbox } from "../lib/sandbox.ts";
import { Addr, Badge, ErrorNote, Tx } from "../ui.tsx";

interface Row {
  slot: number;
  bidder: string;
  tx: string;
  price: bigint;
  qty: bigint;
  escrow: bigint;
  match: boolean;
  alloc?: bigint;
}

export function Auditor({ query }: { query: URLSearchParams }) {
  const sb = loadSandbox();
  const [book, setBook] = useState(query.get("book") ?? sb?.book ?? DEPLOYMENT.contracts.tranche_book);
  const [round, setRound] = useState(query.get("round") ?? String(sb?.rounds.at(-1)?.id ?? LATEST_RUN.roundId));
  const [key, setKey] = useState(query.get("key") ?? (sb && book === sb.book ? sb.auditorSeedHex : ""));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [price, setPrice] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function open() {
    setBusy(true);
    setError(null);
    setRows(null);
    try {
      const seed = fromHex(key.trim());
      if (seed.length !== 32) throw new Error("The auditor key is 32 bytes (64 hex characters).");
      const kp = await keypairFromSeed(seed);
      const cfg = await loadConfig(book);
      if (hex(cfg.auditor_pubkey) !== hex(kp.publicKey)) throw new Error("This key is not the auditor key registered on this book.");
      const id = Number(round);
      const [events, state] = await Promise.all([readSealedBids(chain.server, book, id, 1), loadRound(book, id)]);
      if (!events.length) throw new Error("No sealed-bid events found. RPC keeps events for about 7 days, so older rounds can't be opened from here.");
      const out: Row[] = [];
      for (const e of events) {
        const o = await openSealed(e.encAuditor, kp);
        const c = await commitment(o, e.bidder, id);
        const onchain = state.bids[e.slot];
        out.push({
          slot: e.slot,
          bidder: e.bidder,
          tx: e.txHash,
          price: o.price,
          qty: o.qty,
          escrow: e.escrow,
          match: onchain ? hex(onchain.commitment) === hex(toBytes32(c)) : false,
          alloc: state.result?.alloc[e.slot],
        });
      }
      setRows(out);
      setPrice(state.result?.clearing_price ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="pagehead">
        <p className="eyebrow">Auditor</p>
        <h1>Open the sealed book</h1>
        <p className="lede">
          Every bid is also encrypted to the auditor's key and posted on-chain in the bid event. With the key, the auditor
          decrypts each bid and recomputes its Poseidon commitment to show it is the exact bid the contract accepted.
          Without it, nobody sees a losing bid.
        </p>
        <div className="form">
          <label>Book contract<input className="mono" value={book} onChange={(e) => setBook(e.target.value)} /></label>
          <label>Round<input value={round} onChange={(e) => setRound(e.target.value)} /></label>
          <label>Auditor key (hex, testnet demo)<input className="mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="64 hex characters" /></label>
          <button className="primary" disabled={busy || !key} onClick={open}>{busy ? "Decrypting…" : "Decrypt and check"}</button>
        </div>
        {!key && (
          <p className="fine">
            The canonical demo book's auditor key is not published. Run a round on <a href="#/run">Run a round for me</a> or
            open your own desk on <a href="#/issuer">Issuer</a>; both hand you a throwaway auditor key.
          </p>
        )}
        <ErrorNote error={error} />
      </section>
      {rows && (
        <section>
          <h2>
            {rows.filter((r) => r.match).length} of {rows.length} bids match their on-chain commitment{" "}
            {rows.every((r) => r.match) ? <Badge tone="done">consistent</Badge> : <Badge tone="warn">mismatch</Badge>}
          </h2>
          <table className="table">
            <thead><tr><th>Slot</th><th>Bidder</th><th>Price</th><th>Qty</th><th>Escrow</th><th>Filled</th><th>Commitment</th><th>Bid tx</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slot} className={r.alloc && r.alloc > 0n ? "won" : ""}>
                  <td>{r.slot}</td>
                  <td><Addr id={r.bidder} /></td>
                  <td>{usdc(r.price)}</td>
                  <td>{String(r.qty)}</td>
                  <td>{usdc(r.escrow, 0)}</td>
                  <td>{r.alloc === undefined ? "—" : String(r.alloc)}</td>
                  <td>{r.match ? "✓ matches" : "✗ differs"}</td>
                  <td><Tx hash={r.tx} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {price !== null && (
            <p className="fine">
              Clearing price on-chain: {usdc(price)} USDC. Every filled bid is at or above it and every bid below it got nothing;
              you can check that against the table.
            </p>
          )}
        </section>
      )}
    </>
  );
}
