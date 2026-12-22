import { DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { Addr, Tx } from "../ui.tsx";
import { go } from "../App.tsx";
import { Tide } from "../Tide.tsx";
import { CountUp } from "../motion.tsx";

const BOOK = [
  ["A", "1.02", 300, 300],
  ["B", "1.01", 250, 250],
  ["C", "1.00", 300, 300],
  ["D", "0.99", 400, 150],
  ["E", "0.98", 200, 0],
  ["F", "0.97", 500, 0],
  ["G", "0.96", 100, 0],
  ["H", "0.95", 300, 0],
] as const;
const DEMAND = 2350;
const SUPPLY = 1000;

function Book() {
  // Cumulative demand from the top of the book, against the 1,000-unit tranche.
  let cum = 0;
  return (
    <div className="chart" data-reveal role="img" aria-label="Cumulative demand reaches the 1,000 unit supply at bid D, price 0.99, which becomes the clearing price for every winner">
      <div className="chead mono"><span>Bid, price</span><span>Demand, highest price first</span><span>Filled / bid</span></div>
      {BOOK.map(([name, price, qty, alloc], i) => {
        const from = cum;
        cum += qty;
        return (
          <div className={`crow ${alloc === 0 ? "out" : alloc < qty ? "part" : ""}`} key={name} style={{ "--i": i } as React.CSSProperties}>
            <span className="cprice mono"><b>{name}</b> {price}</span>
            <div className="ctrack">
              <div className="cbar ghostbar" style={{ left: `${(from / DEMAND) * 100}%`, width: `${(qty / DEMAND) * 100}%` }} />
              {alloc > 0 && <div className="cbar fill" style={{ left: `${(from / DEMAND) * 100}%`, width: `${(alloc / DEMAND) * 100}%` }} />}
            </div>
            <span className="cqty mono">{alloc}<i>/{qty}</i></span>
            {alloc > 0 && alloc < qty && <span className="cmark mono">D's 0.99 meets supply: every winner pays it</span>}
          </div>
        );
      })}
      <div className="supplyline" style={{ left: `calc(1.4rem + 5rem + (100% - 2.8rem - 9rem) * ${SUPPLY / DEMAND})` }}>
        <span>supply 1,000</span>
      </div>
    </div>
  );
}

const STEPS = [
  ["Open", "The issuer escrows 1,000 tTBILL in the book and approves who may bid."],
  ["Seal", "Each browser commits to its bid, encrypts it to the settler and auditor, and proves in zero knowledge that the bid is valid and the encryption is honest."],
  ["Clear", "The settler proves one uniform price and the fills. The contract checks the proof against the sealed bids."],
  ["Settle", "Tokens to winners, USDC to the issuer, escrow change back. Losing bids are never published."],
];

const DIFF = [
  ["One winner takes the whole lot", "Many winners share the tranche"],
  ["Bid a price only, for a fixed lot", "Bid a price and a quantity"],
  ["Pay your own bid", "Everyone filled pays one clearing price"],
  ["All or nothing", "Deterministic partial fill at the margin"],
  ["Trust that the winner was picked right", "A proof that the price and every fill follow the rule"],
];

// Who can see what, for one round. Everything in the "Public" column is on Stellar for anyone to read.
const VISIBILITY: [string, string, string, string][] = [
  ["Bid price and quantity", "Sealed (a commitment)", "Yes, with its key", "Yes, every bid"],
  ["Losing bids", "Never", "Yes, with its key", "Yes"],
  ["Escrow posted", "Yes, rounded up to 50 USDC", "Yes", "Yes"],
  ["Who was approved and who bid", "Yes (addresses)", "Yes", "Yes"],
  ["Clearing price and each fill", "Yes, after settlement", "Yes", "Yes"],
  ["Payment and delivery amounts", "Yes (ordinary token transfers)", "Yes", "Yes"],
];

export function Home() {
  const costs = LATEST_RUN.costs ?? {};
  const cpu = (k: string) => Math.max(...(costs[k] ?? []).map((c: any) => c.instructions ?? 0)) / 1e6;
  const tx = (kind: string) => LATEST_RUN.steps.find((s: any) => s.kind === kind)?.tx;
  const lastRound = "#/round";
  const cheatTx = LATEST_RUN.steps.find((s: any) => /FAILED/.test(s.step))?.tx;
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow rise" style={{ "--d": 0 } as React.CSSProperties}><span>01 / 06</span> Sales of tokenized assets, on Stellar</p>
          <h1 className="rise" style={{ "--d": 1 } as React.CSSProperties}>
            Seal the bids. <em>Prove the split.</em>
          </h1>
          <p className="lede rise" style={{ "--d": 2 } as React.CSSProperties}>
            Tranche sells one asset to many approved investors. Each sends a sealed price and quantity. One rule sets one
            price for every winner, and the contract accepts the result only with a zero-knowledge proof.
          </p>
          <div className="cta rise" style={{ "--d": 3 } as React.CSSProperties}>
            <button className="primary big" onClick={() => go("/run")}>Run a whole round for me <span className="arrow">→</span></button>
          </div>
          <p className="fine rise" style={{ "--d": 4 } as React.CSSProperties}>
            2 min 20 s to 4 min on testnet. No wallet needed. Or <a href="#/run?replay=1">watch a verified replay</a> (labelled, not live).
          </p>
        </div>
        <div className="hero-art">
          <Tide className="tide" />
          <aside className="storycard" aria-label="What happened in the latest showcase round on testnet">
            <p className="when"><span>Round {LATEST_RUN.roundId}, scripted investors</span> <b>Real testnet transactions</b></p>
            <h2>The settler tried to cheat.</h2>
            <p className="what">It took a real proof and changed one investor's share. The contract refused it. <Tx hash={cheatTx} label="See the failed transaction" /></p>
            <h3>Then the honest result settled</h3>
            <dl>
              <div><dt>Sealed bids</dt><dd>8</dd></div>
              <div><dt>Winners</dt><dd>4</dd></div>
              <div><dt>Every winner paid</dt><dd>0.99 <small>test USDC</small></dd></div>
              <div><dt>Issuer received</dt><dd>990 <small>test USDC</small></dd></div>
            </dl>
            <p className="more"><a href={lastRound}>See the round</a> <a href="#/auditor">Try the auditor's view</a></p>
          </aside>
          <i className="dot sm" style={{ right: "4%", top: "10%" }} />
        </div>
      </section>

      <section className="split" data-reveal>
        <div>
          <p className="eyebrow"><span>02 / 06</span> The book</p>
          <h2>1,000 tTBILL, eight sealed bids</h2>
          <p className="lede lede-sm">
            Demand stacks up from the highest price. It meets the tranche at <b>0.99</b>, so A, B and C fill in full, D
            gets the last 150, and everyone pays the same price.
          </p>
          <p className="fine">No bid's own price is ever written on-chain, not even a winner's. One can be worked out: D was filled in part, so D bid exactly the clearing price.</p>
        </div>
        <Book />
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>03 / 06</span> Who sees what</p>
        <h2>Sealed to the public. Open to the auditor.</h2>
        <div className="tablewrap">
          <table className="table stack visibility">
            <thead><tr><th>In one round</th><th>Public (on Stellar)</th><th>Settler</th><th>Auditor</th></tr></thead>
            <tbody>
              {VISIBILITY.map(([what, pub, settler, auditor]) => (
                <tr key={what}><th scope="row">{what}</th><td data-label="Public">{pub}</td><td data-label="Settler">{settler}</td><td data-label="Auditor">{auditor}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">Balances and settlement amounts are ordinary, public token transfers. Tranche keeps the book private, not the holdings. See the <a href="#/market">compliance notes</a>.</p>
      </section>

      <section>
        <p className="eyebrow" data-reveal><span>04 / 06</span> How it works</p>
        <h2 data-reveal>Four steps</h2>
        <ol className="steps">
          {STEPS.map(([t, d], i) => (
            <li key={t} data-reveal style={{ "--d": i } as React.CSSProperties}><b>{t}</b>{d}</li>
          ))}
        </ol>
      </section>

      <section className="diff" data-reveal>
        <div>
          <p className="eyebrow"><span>05 / 06</span> Why it is different</p>
          <h2>Most sealed auctions pick one winner. A tranche needs many.</h2>
        </div>
        <div className="vs">
          <div className="vs-head mono"><span>Single-winner sealed auction</span><span>Tranche</span></div>
          {DIFF.map(([a, b]) => (
            <div className="vs-row" key={a}><span>{a}</span><span>{b}</span></div>
          ))}
        </div>
      </section>

      <section>
        <p className="eyebrow" data-reveal><span>06 / 06</span> On testnet</p>
        <h2 data-reveal>Every call is real</h2>
        <div className="stats">
          {(["submit_bid", "finalize", "settle"] as const).map((k, i) => (
            <div className="stat" key={k} data-reveal style={{ "--d": i } as React.CSSProperties}>
              <span className="mono">{k}</span>
              <b><CountUp to={cpu(k)} decimals={1} />M</b>
              <small>CPU of 100M limit · <Tx hash={tx(k)} /></small>
              <div className="meter"><i style={{ width: `${cpu(k)}%` }} /></div>
            </div>
          ))}
        </div>
        <p className="fine" data-reveal>The evidence behind this page, claim by claim: <a href="https://github.com/kaizen-builds/tranche#evidence-index">evidence index</a>.</p>
        <p className="contracts" data-reveal>
          {Object.entries(DEPLOYMENT.contracts).map(([k, v]) => v && <span key={k}><i className="mono">{k}</i> <Addr id={v} /></span>)}
        </p>
        <details className="limits" data-reveal>
          <summary>Honest limits</summary>
          <ul>
            <li>Testnet only and unaudited. tTBILL and USDC here are test assets this project issues.</li>
            <li>The settler's key can open every bid from the moment it is placed, not only after close. It can't change the result without the proof failing, as long as the trusted setup was honest, and every bid it opens is proven to be the committed one. Hiding bids from the settler too needs MPC.</li>
            <li>The auditor key in the judge run is a throwaway testnet key, saved only in this browser with the run and never put in a link.</li>
            <li>The allowlist is not real KYC. The trusted setup is local; production needs a public ceremony.</li>
            <li>Escrow is rounded up to 50 USDC buckets, so it shows a coarse upper bound on price × quantity. 8 slots.</li>
          </ul>
        </details>
      </section>

      <section className="whofor" data-reveal>
        <div>
          <p className="eyebrow"><span>Who it's for</span></p>
          <h3>Issuers and placement desks selling a tranche of a tokenized fund, T-bill or debt issue to approved investors.</h3>
          <p className="dim">Tokenized real-world assets on Stellar reached about $4.1B at the end of Q3 2026 (sourced on the market page). No pilots or user quotes yet, and we don't claim any.</p>
        </div>
        <a className="button ghost" href="#/market">Market, buyer and pricing →</a>
      </section>

      <section className="closer" data-reveal>
        <h2>See it settle in a few minutes.</h2>
        <p>Fresh accounts, real proofs, real settlement, all from this tab.</p>
        <button className="primary big" onClick={() => go("/run")}>Run a round for me <span className="arrow">→</span></button>
      </section>
    </>
  );
}
