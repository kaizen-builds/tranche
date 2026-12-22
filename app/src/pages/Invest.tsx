import { useEffect, useRef, useState } from "react";
import { Keypair } from "@stellar/stellar-sdk";
import { prepareBid, suggestEscrow } from "@tranche/demo";
import { DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { chain } from "../lib/rpc.ts";
import { latestRoundOnChain, loadConfig, loadRound, isEligible, usdcBalance, type RoundView, type BidView, type ResultView } from "../lib/book.ts";
import { fundInvestor } from "../lib/sandbox.ts";
import { useDesk } from "../lib/useDesk.ts";
import { browserProver } from "../lib/prover.ts";
import { connectWallet, demoSigner, disconnectWallet, varialInstalled, WALLETS, type Signer } from "../lib/wallet.ts";
import { installUrl, walletErrorText, WRONG_NETWORK } from "../lib/walletsafety.ts";
import { parseUsd, usdc, timeLeft } from "../lib/format.ts";
import { biddingStatus } from "../lib/urlsafety.ts";
import { Addr, Badge, ErrorNote, Tx, PageHead } from "../ui.tsx";
import { Lock, Check, Shield } from "../icons.tsx";

const MINE = "tranche.mybids.v1";
interface MyBid { book: string; round: number; bidder: string; price: string; qty: string; escrow: string; tx: string }
const myBids = (): MyBid[] => JSON.parse(localStorage.getItem(MINE) ?? "[]");

const tooLate = (closeAt: number) =>
  `Too late: bidding closed at ${new Date(closeAt * 1000).toLocaleTimeString()} before your bid reached the chain. Nothing was sent or charged, and no escrow left your account.`;

export function Invest(props: { book?: string; round?: string } = {}) {
  const { sb, notice } = useDesk();
  const [signer, setSigner] = useState<Signer | null>(null);
  const [book, setBook] = useState(props.book ?? sb?.book ?? DEPLOYMENT.contracts.tranche_book);
  const [roundId, setRoundId] = useState(props.round ?? String(sb?.rounds.at(-1)?.id ?? LATEST_RUN.roundId));
  const [state, setState] = useState<{ round: RoundView; bids: (BidView | null)[]; result: ResultView | null } | null>(null);
  const [eligible, setEligible] = useState<boolean | null | "error">(null);
  /** undefined: loading; null: no demo USDC; "error": couldn't read it. */
  const [balance, setBalance] = useState<bigint | null | undefined | "error">(undefined);
  const [price, setPrice] = useState("1.00");
  const [qty, setQty] = useState("200");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [placed, setPlaced] = useState<MyBid[]>(myBids);
  const [n, setN] = useState(0);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  // Wallet picker: only Varial, xBull and Albedo, testnet only. Errors show right under it.
  const [picking, setPicking] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [walletErr, setWalletErr] = useState<string | null>(null);
  const [hasVarial, setHasVarial] = useState<boolean | null>(null);
  const attempt = useRef(0);
  const errRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (walletErr) errRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [walletErr]);
  async function connect(id: string) {
    const mine = ++attempt.current;
    setWalletErr(null);
    setWaiting(id);
    try {
      const s = await connectWallet(id);
      if (mine !== attempt.current) return; // cancelled meanwhile
      setSigner(s);
      setPicking(false);
    } catch (e) {
      console.warn("wallet connect failed:", e);
      if (mine === attempt.current) setWalletErr(walletErrorText(e));
    } finally {
      if (mine === attempt.current) setWaiting(null);
    }
  }
  function cancelPick() {
    attempt.current++;
    setWaiting(null);
    setPicking(false);
    setWalletErr(null);
  }
  // Escape closes the chooser (and stops waiting for a wallet). Focus goes into it on open and back on close.
  const pickRef = useRef<HTMLDivElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasPicking = useRef(false);
  useEffect(() => {
    if (picking) {
      pickRef.current?.querySelector<HTMLElement>("button, a")?.focus();
      const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); cancelPick(); } };
      document.addEventListener("keydown", onKey);
      wasPicking.current = true;
      return () => document.removeEventListener("keydown", onKey);
    }
    if (wasPicking.current) { wasPicking.current = false; openRef.current?.focus(); }
  }, [picking]);
  function showShowcase() {
    setBook(DEPLOYMENT.contracts.tranche_book);
    setRoundId(String(LATEST_RUN.roundId));
    void latestRoundOnChain(DEPLOYMENT.contracts.tranche_book).then((r) => r > 0 && setRoundId(String(r)), () => {});
  }

  // A different investor, book or round: clear what we showed. (A refresh after an action keeps it.)
  // A stale desk was cleared: don't keep pointing at its book.
  useEffect(() => {
    if (!notice || props.book) return;
    setBook(DEPLOYMENT.contracts.tranche_book);
    void latestRoundOnChain(DEPLOYMENT.contracts.tranche_book).then((r) => r > 0 && setRoundId(String(r)), () => {});
  }, [notice]);

  // With no desk and no round in the link, start on the main book's newest round, read from the chain.
  useEffect(() => {
    if (props.round || sb) return;
    let live = true;
    latestRoundOnChain(DEPLOYMENT.contracts.tranche_book).then((r) => live && r > 0 && setRoundId((cur) => (cur === String(LATEST_RUN.roundId) ? String(r) : cur)), () => {});
    return () => { live = false; };
  }, []);

  // A different book or round: clear the round. A different investor: clear only their checks,
  // so the round's status and countdown stay on screen while switching identity.
  useEffect(() => {
    setState(null);
    setLoadError(null);
  }, [book, roundId]);
  useEffect(() => {
    setEligible(null);
    setBalance(undefined);
  }, [book, roundId, signer]);

  useEffect(() => {
    // Keep showing the last values while a refresh runs, so the panel never flashes stale "no" states.
    if (!book || !roundId) return;
    let live = true;
    // The round, the allowlist and the balance load separately, so one failure can't leave the others on "…".
    loadRound(book, Number(roundId)).then(
      (s) => live && (setState(s), setLoadError(null)),
      (e) => live && setLoadError(e),
    );
    if (signer) {
      isEligible(book, Number(roundId), signer.publicKey).then(
        (ok) => live && setEligible(ok),
        () => live && setEligible("error"),
      );
      usdcBalance(book, signer.publicKey).then(
        (b) => live && setBalance(b),
        () => live && setBalance("error"),
      );
    }
    return () => { live = false; };
  }, [book, roundId, signer, n]);

  // While bidding is open, re-read the round every 10 s so slots used and the bid count stay current.
  useEffect(() => {
    if (!state || state.result || Number(state.round.status) !== 0) return;
    let live = true;
    const t = setInterval(() => {
      loadRound(book, Number(roundId)).then((s) => live && setState(s), () => {});
    }, 10_000);
    return () => { live = false; clearInterval(t); };
  }, [book, roundId, !!state, state?.round.status]);

  async function act(label: string, f: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try { await f(); setN((x) => x + 1); } catch (e) {
      // A wallet that moved off testnet: drop it and say so next to the connect button.
      if ((e as Error)?.message === WRONG_NETWORK) { setSigner(null); setWalletErr(WRONG_NETWORK); }
      setError(e);
    } finally { setBusy(null); }
  }

  let p: bigint | null = null, q: bigint | null = null;
  try { p = parseUsd(price); q = BigInt(qty); } catch { /* shown on submit */ }
  const escrow = p !== null && q !== null && q > 0n ? suggestEscrow(p, q) : null;
  const status = state ? biddingStatus(Number(state.round.close_at), nowSec, !!state.result) : null;
  const closed = status ? !status.open : false;
  // Tick every second while bidding is open, so the countdown is live and the form locks the moment it closes.
  useEffect(() => {
    if (!state || closed) return;
    const i = setInterval(() => setNowSec(Date.now() / 1000), 1000);
    return () => clearInterval(i);
  }, [state, closed]);
  const mine = placed.filter((b) => b.book === book && String(b.round) === roundId && b.bidder === signer?.publicKey);
  const alreadyBid = !!signer && (mine.length > 0 || !!state?.bids.some((b) => b?.bidder === signer.publicKey));
  // Why the button is disabled, in plain words. null means it can be pressed.
  const blocked: string | null = !signer
    ? "Choose who is bidding first (step 01)."
    : loadError
      ? `Can't use this round: ${String((loadError as Error)?.message ?? loadError)}`
      : !state
      ? "Reading the round from testnet…"
      : alreadyBid
        ? "You already have a sealed bid in this round. Each investor gets one bid; the contract refuses a second one (DuplicateBid)."
        : closed
          ? "Bidding is closed for this round."
          : eligible === false
            ? "This address is not approved for this round. Ask the issuer to add it."
            : balance === null
              ? "This address has no demo USDC yet. Get some first."
              : escrow === null || p === null || p <= 0n
                ? "Enter a price above 0 and a whole-number quantity of at least 1."
                : p < state.round.reserve
                  ? `The price must be at least the reserve, ${usdc(state.round.reserve)} USDC.`
                  : q !== null && q > state.round.supply
                    ? `The quantity can't exceed the ${String(state.round.supply)} units on offer.`
                : typeof balance === "bigint" && balance < escrow
                  ? `Not enough USDC: the escrow is ${usdc(escrow, 0)} and you hold ${usdc(balance)}.`
                  : null;

  return (
    <>
      <PageHead n="Investor" label="Place a sealed bid" title={<>Bid without <em>showing your hand.</em></>}>
        Your price and quantity never leave this browser in the clear. It commits to the bid, proves it is valid in zero
        knowledge, and encrypts it to the settler and auditor. Your escrow is public but rounded up, so it shows only an upper limit on your bid.
      </PageHead>
      {notice && <p className="restored" role="status">{notice}</p>}
      <p className={`roundstatus top ${status ? (status.open ? "open" : "closed") : "loading"}`} role="status" aria-live="polite">
        <i />{status ? `Round ${roundId}: ${status.label}` : loadError ? `Round ${roundId}: can't read it` : `Round ${roundId}: reading the round from testnet…`}
      </p>

      <p className="fine scope">
        {sb && book === sb.book
          ? <>Showing your local desk round, set up on the Issuer page in this browser. <button className="ghost small" onClick={showShowcase}>Show the public showcase round</button></>
          : book === DEPLOYMENT.contracts.tranche_book ? "Showing the public showcase round." : "Showing the book and round you entered."}
      </p>

      <div className="grid2">
        <div className="card">
          <p className="eyebrow"><span>01</span> Identity</p>
          <h3>Who is bidding</h3>
          {signer ? (
            <p>
              <Badge tone={signer.kind === "wallet" ? "done" : "muted"}>{signer.label}</Badge> <Addr id={signer.publicKey} />{" "}
              <button className="ghost small" onClick={() => { disconnectWallet(); setSigner(null); }}>change</button>
            </p>
          ) : (
            <div className="form">
              {sb?.investors.map((i) => (
                <button key={i.name} onClick={() => setSigner(demoSigner(Keypair.fromSecret(i.secret), `${i.name} (demo key)`))}>
                  {i.name} (demo key from your desk)
                </button>
              ))}
              {status && !status.open && (
                <p className="blocked noround">
                  No round is open for bidding right now. <a href="#/run">Run a round</a> or <a href="#/round">watch the showcase</a>.
                  You can still connect a wallet to check it works; bidding unlocks only when a round is open.
                </p>
              )}
              {!picking ? (
                <button className="primary" ref={openRef} onClick={() => { setPicking(true); setWalletErr(null); varialInstalled().then(setHasVarial); }}>
                  Connect a wallet (Varial, formerly Freighter; xBull; Albedo)
                </button>
              ) : (
                <div className="walletpick" role="group" aria-labelledby="wp-head" ref={pickRef}>
                  <p id="wp-head"><b>Choose a wallet.</b> <span className="testnet-only">Testnet only. No real money.</span></p>
                  {WALLETS.map((w) => {
                    const missing = w.id === WALLETS[0].id && hasVarial === false;
                    return (
                      <div className="wrow" key={w.id}>
                        {missing
                          ? <a className="button ghost" href={installUrl(navigator.userAgent)} target="_blank" rel="noreferrer">Install Varial</a>
                          : <button disabled={!!waiting} onClick={() => connect(w.id)}>{waiting === w.id ? "Waiting for the wallet…" : w.name}</button>}
                        <small>
                          {missing ? "Not installed in this browser. Install Varial, then come back and reconnect."
                            : w.id === WALLETS[0].id ? "Browser extension. Set it to Testnet first." : w.hint}
                        </small>
                      </div>
                    );
                  })}
                  <div className="pickfoot"><button className="ghost small" onClick={cancelPick}>{waiting ? "Cancel (stop waiting)" : "Cancel"}</button> <small className="dim">or press Esc</small></div>
                </div>
              )}
              {walletErr && <p className="blocked walleterr" role="alert" ref={errRef}>{walletErr}</p>}
              {!sb && <p className="fine">No issuer desk in this browser yet. <a href="#/issuer">Open one</a> to get demo investors and a round, or enter a book and round below.</p>}
            </div>
          )}
          {signer && (
            <dl className="kv">
              <dt>Approved for round</dt>
              <dd>{eligible === null ? "checking…" : eligible === "error" ? <span className="dim">can't check this round</span> : eligible ? <Badge tone="done">yes</Badge> : <Badge tone="warn">no, ask the issuer</Badge>}</dd>
              <dt>USDC balance</dt>
              <dd>
                {balance === undefined ? "checking…" : balance === "error" ? <span className="dim">can't read it right now</span> : balance === null ? "no demo USDC yet" : `${usdc(balance)} USDC`}{" "}
                {sb && book === sb.book && (
                  <button className="ghost small" disabled={!!busy} onClick={() => act("faucet", () => fundInvestor(sb, signer))}>
                    {busy === "faucet" ? "…" : "get 1,000 demo USDC"}
                  </button>
                )}
              </dd>
            </dl>
          )}
        </div>

        <div className="card">
          <p className="eyebrow"><span>02</span> Round</p>
          <h3>Which round</h3>
          <div className="form">
            <label>Book contract<input className="mono" value={book} onChange={(e) => setBook(e.target.value.trim())} placeholder="C…" /></label>
            <label>Round<input value={roundId} onChange={(e) => setRoundId(e.target.value.trim())} /></label>
          </div>
          <ErrorNote error={loadError} />
          {state && (
            <p className="dim">
              {String(state.round.supply)} units · reserve {usdc(state.round.reserve)} USDC · {state.round.slots_used}/8 slots used ·{" "}
              <a href={`#/round/${book}/${roundId}`}>public page</a>
            </p>
          )}
        </div>
      </div>

      <section className="card bidcard">
        <p className="eyebrow"><span>03</span> <Lock size={13} /> Sealed bid</p>
        <h3>Your bid</h3>
        <div className="form inline">
          <label>Price per unit (USDC)<input value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <label>Quantity<input value={qty} onChange={(e) => setQty(e.target.value)} /></label>
          <label>Escrow posted (public)<input readOnly value={escrow !== null ? usdc(escrow, 0) : "..."} /></label>
          <button
            className="primary"
            disabled={!!busy || blocked !== null}
            onClick={() =>
              act("bid", async () => {
                if (!signer || !state || p === null || q === null || escrow === null) return;
                if (p < state.round.reserve) throw new Error(`Price must be at least the reserve, ${usdc(state.round.reserve)} USDC.`);
                if (q > state.round.supply) throw new Error(`Quantity can't exceed the ${String(state.round.supply)} units on offer.`);
                const cfg = await loadConfig(book);
                const prep = await prepareBid({
                  bidder: signer.publicKey, roundId: Number(roundId), price: p, qty: q, escrow,
                  reserve: state.round.reserve, supply: state.round.supply,
                  settlerPub: cfg.settler_pubkey, auditorPub: cfg.auditor_pubkey, prover: browserProver,
                });
                // Proving takes a few seconds. If bidding closed meanwhile, say so plainly: never send a bid
                // the contract will refuse, and never let it vanish without a word.
                const closeAt = Number(state.round.close_at);
                if (Date.now() / 1000 >= closeAt) throw new Error(tooLate(closeAt));
                const c: any = await chain.clientFor(book, signer.publicKey, signer.signTransaction);
                let sent: any;
                try {
                  sent = await (await c.submit_bid({ round: Number(roundId), bidder: signer.publicKey, ...prep.args })).signAndSend();
                } catch (e) {
                  if (/Error\(Contract, #2\)/.test(String((e as Error)?.message ?? e))) throw new Error(tooLate(closeAt));
                  throw e;
                }
                const rec = { book, round: Number(roundId), bidder: signer.publicKey, price: String(p), qty: String(q), escrow: String(escrow), tx: sent.sendTransactionResponse.hash };
                const all = [...myBids(), rec];
                localStorage.setItem(MINE, JSON.stringify(all));
                setPlaced(all);
              })
            }
          >
            {busy === "bid" ? "Proving & sealing…" : closed ? status?.label ?? "Bidding closed" : "Seal and submit"}
          </button>
        </div>
        {blocked && !busy && <p className="blocked">{blocked}</p>}
        <p className="fine"><Shield size={13} /> Escrow is your price × quantity rounded up to the next 50 USDC. At settlement you pay the clearing price only, and the rest comes back.</p>
        <ErrorNote error={error} />
        {mine.map((b) => {
          const slot = state?.bids.findIndex((x) => x?.bidder === b.bidder) ?? -1;
          const fill = slot >= 0 ? state?.result?.alloc[slot] : undefined;
          const status = !state
            ? "checking the chain…"
            : state.result
              ? fill && fill > 0n ? `filled ${String(fill)} at ${usdc(state.result.clearing_price)} USDC` : "not filled; your escrow comes back at settlement"
              : closed ? "bidding closed; waiting for the settler's clearing proof" : `sealed; bidding open for ${timeLeft(Number(state.round.close_at))}`;
          return (
          <div key={b.tx} className="receipt">
            <i><Check size={18} /></i>
            <div>
              <b>Your bid in round {b.round}: {usdc(BigInt(b.price))} × {b.qty}</b>
              <span className="dim">Now: {status}.</span>
              <span className="dim">Saved in this browser only. On-chain it is a commitment and an escrow of {usdc(BigInt(b.escrow), 0)} USDC; only you, the settler and the auditor can read the price.</span>
            </div>
            <Tx hash={b.tx} />
          </div>
          );
        })}
      </section>
    </>
  );
}
