import { useState } from "react";
import { commitment, fromHex, keypairFromSeed, openSealed, toBytes32 } from "@tranche/core";
import { readSealedBids } from "@tranche/settler";
import { DEPLOYMENT, LATEST_RUN, auditorKeySlot } from "../lib/env.ts";
import { chain } from "../lib/rpc.ts";
import { loadConfig, loadRound } from "../lib/book.ts";
import { usdc, hex } from "../lib/format.ts";
import { loadSandbox } from "../lib/sandbox.ts";
import { Addr, ErrorNote, Tx, PageHead, Stats } from "../ui.tsx";
import { Check, Cross, Shield } from "../icons.tsx";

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

/** Old links carried ?key=…: take it once, then remove it from the address bar and history. */
function takeKeyFromUrl(query: URLSearchParams): string | null {
  const k = query.get("key");
  if (!k) return null;
  const q = new URLSearchParams(query);
  q.delete("key");
  const rest = q.toString();
  history.replaceState(null, "", `#/auditor${rest ? `?${rest}` : ""}`);
  return k;
}

export function Auditor({ query }: { query: URLSearchParams }) {
  const sb = loadSandbox();
  const [urlKey] = useState(() => takeKeyFromUrl(query));
  const [book, setBook] = useState(query.get("book") ?? sb?.book ?? DEPLOYMENT.contracts.tranche_book);
  const [round, setRound] = useState(query.get("round") ?? String(sb?.rounds.at(-1)?.id ?? LATEST_RUN.roundId));
  const [key, setKey] = useState(() => urlKey ?? sessionStorage.getItem(auditorKeySlot(book)) ?? (sb && book === sb.book ? sb.auditorSeedHex : ""));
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

  const ok = rows?.filter((r) => r.match).length ?? 0;
  return (
    <>
      <PageHead n="Auditor" label="Decrypt and check" title={<>Open the <em>sealed book.</em></>}>
        Every bid is also encrypted to the auditor and posted on-chain with the bid. With the key, the auditor decrypts
        each one and recomputes its commitment to show it is exactly the bid the contract accepted. Without it, nobody
        sees a losing bid.
      </PageHead>

      <section className="grid2 auditgrid" data-reveal>
        <div className="card">
          <h3>Open a round</h3>
          <div className="form">
            <label>Book contract<input className="mono" value={book} onChange={(e) => setBook(e.target.value)} /></label>
            <label>Round<input value={round} onChange={(e) => setRound(e.target.value)} /></label>
            <label>Auditor key (hex, testnet demo)<input className="mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="64 hex characters" /></label>
            <button className="primary" disabled={busy || !key} onClick={open}>{busy ? "Decrypting…" : "Decrypt and check"}</button>
          </div>
          <p className="fine"><Shield size={13} /> Demo grade: a throwaway testnet key, kept only in this tab and never put in a link. A real auditor keeps the key offline.</p>
          <ErrorNote error={error} />
        </div>
        <div className="explain">
          <div><i><Shield size={18} /></i><p><b>Nothing to trust.</b> The ciphertexts are read straight from the contract's bid events on Stellar; this page holds no data of its own.</p></div>
          <div><i><Check size={18} /></i><p><b>Every bid is checked.</b> Each decrypted bid is hashed again (Poseidon) and compared with the commitment the contract stored.</p></div>
          {!key && (
            <div><i><Cross size={18} /></i><p>The canonical book's auditor key is not published. <a href="#/run">Run a round</a> or open <a href="#/issuer">your own desk</a> to get a throwaway one.</p></div>
          )}
        </div>
      </section>

      {rows && (
        <section data-reveal>
          <Stats
            items={[
              { label: "Bids opened", value: `${rows.length}`, sub: "from on-chain events" },
              { label: "Match commitment", value: `${ok} / ${rows.length}`, sub: ok === rows.length ? "consistent" : "mismatch found", tone: ok === rows.length ? "accent" : undefined },
              { label: "Clearing price", value: price !== null ? usdc(price) : "—", sub: "USDC on-chain", tone: "primary" },
            ]}
          />
          <div className="tablewrap">
          <table className="table stack">
            <thead><tr><th>Slot</th><th>Bidder</th><th>Price</th><th>Qty</th><th>Escrow</th><th>Filled</th><th>Commitment</th><th>Bid tx</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slot} className={r.alloc && r.alloc > 0n ? "won" : price !== null ? "lost" : ""}>
                  <td data-label="Slot" className="mono">{r.slot}</td>
                  <td data-label="Bidder"><Addr id={r.bidder} /></td>
                  <td data-label="Price" className="mono"><b>{usdc(r.price)}</b></td>
                  <td data-label="Qty" className="mono">{String(r.qty)}</td>
                  <td data-label="Escrow" className="mono">{usdc(r.escrow, 0)}</td>
                  <td data-label="Filled" className="mono">{r.alloc === undefined ? "—" : String(r.alloc)}</td>
                  <td data-label="Commitment">{r.match ? <span className="pill ok"><Check size={12} /> matches</span> : <span className="pill bad"><Cross size={12} /> differs</span>}</td>
                  <td data-label="Bid tx"><Tx hash={r.tx} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {price !== null && (
            <p className="fine">Every filled bid is at or above {usdc(price)} and every bid below it got nothing. You can check that against the table.</p>
          )}
        </section>
      )}
    </>
  );
}
