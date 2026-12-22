import { useEffect, useRef, useState } from "react";
import { commitment, fromHex, keypairFromSeed, openSealed, toBytes32 } from "@tranche/core";
import { readSealedBids } from "@tranche/settler";
import { DEPLOYMENT } from "../lib/env.ts";
import { AUDIT_DEMO, ago, auditorKeyFor, loadLastRun } from "../lib/lastRun.ts";
import { sealedBidsFromHorizon } from "../lib/horizon.ts";
import { chain } from "../lib/rpc.ts";
import { loadConfig, loadRound } from "../lib/book.ts";
import { usdc, hex, fillLabel } from "../lib/format.ts";
import { auditCsv, auditJson } from "../lib/auditreport.ts";
import type { Sandbox } from "../lib/sandbox-data.ts";
import { loadSandbox } from "../lib/sandbox-data.ts";
import { auditorFromQuery, auditorHash, sameAuditorView } from "../lib/urlsafety.ts";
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

interface Choice { id: string; label: string; sub: string; book: string; round: number }

/** The books this browser can open, best first. Every choice comes with the key that opens it. */
function choices(sb: Sandbox | null): Choice[] {
  const out: Choice[] = [];
  const last = loadLastRun();
  if (last?.rec.auditorSeedHex) out.push({ id: "run", label: "Your judge run", sub: `round ${last.rec.roundId}, ${ago(last.rec.finishedAt ?? new Date().toISOString())}`, book: last.rec.contracts.tranche_book, round: last.rec.roundId });
  const sbRound = sb?.rounds.at(-1)?.id;
  if (sb && sbRound) out.push({ id: "desk", label: "Your issuer desk", sub: `round ${sbRound}`, book: sb.book, round: sbRound });
  if (!out.some((c) => c.book === AUDIT_DEMO.book)) out.push({ id: "demo", label: "Public demo book", sub: `round ${AUDIT_DEMO.roundId}, key published for anyone to try`, book: AUDIT_DEMO.book, round: AUDIT_DEMO.roundId });
  return out;
}

export function Auditor({ query }: { query: URLSearchParams }) {
  // The desk is read as saved; a stale desk is cleared by the Issuer and Investor pages, not announced here.
  const [sb] = useState(loadSandbox);
  const opts = choices(sb);
  const [first] = useState(() => ({ book: opts[0].book, round: String(opts[0].round) }));
  // Book and round live in the address (so back, forward and shared links restore them). The key never does.
  const fromUrl = auditorFromQuery(query, first);
  const [book, setBookState] = useState(fromUrl.book);
  const [round, setRoundState] = useState(fromUrl.round);
  const [ignored] = useState(fromUrl.bad);
  // Back, forward or an edited address: follow it.
  // pushState doesn't tell the app the address changed, so read it straight from the address.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (!h.startsWith("#/auditor")) return;
      const v = auditorFromQuery(new URLSearchParams(h.split("?")[1] ?? ""), first);
      setBookState((cur) => { if (cur !== v.book) setTyped((t) => { if (t && t.key && t.book === cur) setDropped(true); return t; }); return v.book; });
      setRoundState(v.round);
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => { window.removeEventListener("popstate", sync); window.removeEventListener("hashchange", sync); };
  }, []);
  // Typing updates the address in place; a preset is a new history entry, so back returns to the last book.
  const show = (b: string, r: string, push: boolean) => {
    noteDrop(b);
    setBookState(b);
    setRoundState(r);
    const want = auditorHash(b, r);
    if (window.location.hash !== want) history[push ? "pushState" : "replaceState"](null, "", want);
  };
  const setBook = (b: string) => show(b, round, false);
  const setRound = (r: string) => show(book, r, false);
  // The key follows the book: each key opens only its own book. A typed key wins until the book changes.
  const [typed, setTyped] = useState<{ book: string; key: string } | null>(null);
  const saved = auditorKeyFor(book);
  const filled = !(typed && typed.book === book);
  const key = filled ? saved : typed!.key;
  const setKey = (k: string) => { setDropped(false); setTyped({ book, key: k }); };
  // A typed key belongs to one book. If the book changes, say the key was cleared instead of doing it silently.
  const [dropped, setDropped] = useState(false);
  function noteDrop(nextBook: string) {
    if (typed && typed.key && typed.book !== nextBook && typed.book === book) setDropped(true);
  }
  // Picking a book always refills its saved key and clears any old error, even if it is already selected.
  const pick = (c: { book: string; round: number }) => {
    noteDrop(c.book);
    setTyped(null);
    setError(null);
    show(c.book, String(c.round), !sameAuditorView({ book: c.book, round: String(c.round) }, { book, round }));
  };
  const [showKey, setShowKey] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  function download(kind: "json" | "csv") {
    if (!rows) return;
    const at = new Date().toISOString();
    const body = kind === "json" ? auditJson({ book, round, clearingPrice: price, source, at }, rows) : auditCsv(rows);
    const url = URL.createObjectURL(new Blob([body], { type: kind === "json" ? "application/json" : "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tranche-audit-${book.slice(0, 6)}-round${round}.${kind}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // After a check, bring the result into view (it sits below the form).
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => { if (rows) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [rows]);
  const [price, setPrice] = useState<bigint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [source, setSource] = useState<"rpc" | "horizon" | null>(null);
  const isMain = book === DEPLOYMENT.contracts.tranche_book;
  // Results and errors belong to one book, round and key: clear them as soon as any of them is edited.
  useEffect(() => {
    setRows(null);
    setPrice(null);
    setError(null);
    setSource(null);
  }, [book, round, key]);

  async function open() {
    setBusy(true);
    setError(null);
    setRows(null);
    setSource(null);
    try {
      // Book and round first, so a bad address or round says so instead of blaming the key.
      const id = Number(round);
      const state = await loadRound(book, id);
      const cfg = await loadConfig(book);
      if (!/^[0-9a-fA-F]{64}$/.test(key.trim())) throw new Error("The auditor key is 64 hex characters (0-9, a-f).");
      const seed = fromHex(key.trim());
      if (seed.length !== 32) throw new Error("The auditor key is 32 bytes (64 hex characters).");
      const kp = await keypairFromSeed(seed);
      if (hex(cfg.auditor_pubkey) !== hex(kp.publicKey)) throw new Error("This key does not open this book. Each auditor key opens only the book it was made for: pick one of the books above.");
      // RPC keeps events for about 7 days. After that, read each bid from its own transaction on Horizon.
      let events = await readSealedBids(chain.server, book, id, 1).catch(() => []);
      let from: "rpc" | "horizon" = "rpc";
      if (events.length < state.bids.length) {
        // RPC may still have some of the bids: ask Horizon only for the missing ones.
        const have = new Set(events.map((e) => e.slot));
        const rest = await sealedBidsFromHorizon(book, id, state.bids.map((b, slot) => (have.has(slot) ? null : b?.bidder ?? null)));
        if (rest.length) from = "horizon";
        events = [...events, ...rest].sort((a, b) => a.slot - b.slot);
      }
      if (!events.length) throw new Error(state.bids.length ? "Couldn't read this round's bid transactions from RPC or Horizon. Try again in a minute." : "This round has no bids yet.");
      // Never call a book checked when part of it couldn't be read.
      if (events.length < state.bids.length) throw new Error(`Only ${events.length} of this round's ${state.bids.length} bids could be read from RPC and Horizon. Try again in a minute.`);
      setSource(from);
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
        each one and recomputes its commitment to show it is exactly the bid the contract accepted. The public never sees a losing bid; the settler can, with its key.
      </PageHead>

      <section className="grid2 auditgrid" data-reveal>
        <div className="card">
          <h3>Open a round</h3>
          <div className="choices" role="group" aria-label="Books you can open">
            {opts.map((c) => (
              <button key={c.id} className={`choice${c.book === book && String(c.round) === round ? " on" : ""}`} onClick={() => pick(c)}>
                <b>{c.label}</b>
                <small>{c.sub}</small>
              </button>
            ))}
          </div>
          <div className="form">
            <label>Book contract<input className="mono" value={book} onChange={(e) => setBook(e.target.value.trim())} /></label>
            <label>Round<input value={round} onChange={(e) => setRound(e.target.value)} /></label>
            <label>Auditor key (hex, testnet demo)
              <span className="keyfield">
                <input aria-label="Auditor key" className="mono" type={showKey ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value.trim())} placeholder={isMain ? "the main book's key is private" : "64 hex characters"} />
                <button type="button" className="ghost small" onClick={() => setShowKey((v) => !v)} aria-pressed={showKey}>{showKey ? "Hide" : "Show"}</button>
              </span>
              <small className={`keystate ${key ? "has" : ""}`} role="status">
                {key ? <>Key loaded: {key.length} characters, ends …{key.slice(-4)}{filled ? " (filled in for this book)" : ""}</> : "No key yet"}
              </small>
            </label>
            <button className="primary" disabled={busy || !key} onClick={open}>{busy ? "Decrypting…" : "Decrypt and check"}</button>
          </div>
          {!filled && saved && key !== saved && (
            <p className="fine"><button className="ghost small" onClick={() => { setTyped(null); setError(null); }}>Use the saved key for this book</button></p>
          )}
          {dropped && !(typed && typed.book === book) && (
            <p className="blocked keydropped" role="status">
              The key you typed was for the other book, so it was cleared. Each key opens only its own book. Paste it again if it is for this one.
            </p>
          )}
          <p className="fine"><Shield size={13} /> Demo grade: throwaway testnet keys, kept in this browser and never put in a link. A real auditor keeps the key offline.</p>
          {ignored.length > 0 && <p className="blocked">The link's {ignored.join(" and ")} {ignored.length > 1 ? "were" : "was"} not valid, so the page opened {opts[0].label.toLowerCase()} instead.</p>}
          <ErrorNote error={error} />
        </div>
        <div className="explain">
          <div><i><Shield size={18} /></i><p><b>Nothing to trust.</b> The ciphertexts are read straight from the contract's bid events on Stellar; this page holds no data of its own.</p></div>
          <div><i><Check size={18} /></i><p><b>Every bid is checked.</b> Each decrypted bid is hashed again (Poseidon) and compared with the commitment the contract stored.</p></div>
          {isMain && !key && (
            <div><i><Cross size={18} /></i><p>The main book's auditor key is not published, so its losing bids stay private. Pick <b>Public demo book</b> to try the auditor view, or <a href="#/run">run a round</a> to get a book whose key you hold.</p></div>
          )}
          {source === "horizon" && (
            <div><i><Check size={18} /></i><p>This round's bid events are past RPC's 7-day window, so bids were read from their own transactions on Horizon.</p></div>
          )}
        </div>
      </section>

      {rows && (
        <section data-reveal ref={resultRef}>
          <Stats
            items={[
              { label: "Bids opened", value: `${rows.length}`, sub: "from on-chain events" },
              { label: "Match commitment", value: `${ok} / ${rows.length}`, sub: ok === rows.length ? "consistent" : "mismatch found", tone: ok === rows.length ? "accent" : undefined },
              { label: "Clearing price", value: price !== null ? usdc(price) : "...", sub: "USDC on-chain", tone: "primary" },
            ]}
          />
          <div className="tablewrap">
          <table className="table stack">
            <thead><tr><th>Slot</th><th>Bidder</th><th>Price</th><th>Qty</th><th>Escrow</th><th>Filled (of bid qty)</th><th>Commitment</th><th>Bid tx</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slot} className={r.alloc && r.alloc > 0n ? "won" : price !== null ? "lost" : ""}>
                  <td data-label="Slot" className="mono">{r.slot}</td>
                  <td data-label="Bidder"><Addr id={r.bidder} /></td>
                  <td data-label="Price" className="mono"><b>{usdc(r.price)}</b></td>
                  <td data-label="Qty" className="mono">{String(r.qty)}</td>
                  <td data-label="Escrow" className="mono">{usdc(r.escrow, 0)}</td>
                  <td data-label="Filled" className="mono">{fillLabel(r.alloc, r.qty)}</td>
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
          <div className="actions exportrow">
            <button className="ghost small" onClick={() => download("json")}>Download report (JSON)</button>
            <button className="ghost small" onClick={() => download("csv")}>Download bids (CSV)</button>
            <span className="fine">The decrypted bids, fills and match results. The key is not included.</span>
          </div>
        </section>
      )}
    </>
  );
}
