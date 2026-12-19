import { DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { Addr, Tx } from "../ui.tsx";
import { go } from "../App.tsx";
import { Tide, Spark } from "../Tide.tsx";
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
    <div className="chart" data-reveal role="img" aria-label="Cumulative demand reaches the 1,000 unit supply at 0.99">
      <div className="chead mono"><span>Bid</span><span>Demand, highest price first</span><span>Gets</span></div>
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
  ["Settle", "Tokens to winners, USDC to the issuer, escrow change back. Losing bids stay sealed for good."],
];

const DIFF = [
  ["One winner takes the lot", "Many winners share the tranche"],
  ["Pay your own bid", "Everyone pays one clearing price"],
  ["All or nothing", "Fair partial fill at the margin"],
  ["Bids revealed after close", "Losing bids are never revealed"],
  ["Trust the bidder's ciphertext", "Proof that the auditor can open every bid"],
];

export function Home() {
  const costs = LATEST_RUN.costs ?? {};
  const cpu = (k: string) => Math.max(...(costs[k] ?? []).map((c: any) => c.instructions ?? 0)) / 1e6;
  const tx = (kind: string) => LATEST_RUN.steps.find((s: any) => s.kind === kind)?.tx;
  const lastRound = `#/round/${DEPLOYMENT.contracts.tranche_book}/${LATEST_RUN.roundId}`;
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow rise" style={{ "--d": 0 } as React.CSSProperties}><span>01 / 05</span> Primary issuance for tokenized funds and treasuries</p>
          <h1 className="rise" style={{ "--d": 1 } as React.CSSProperties}>
            Sell a slice of a real asset to many investors at <em>one fair price.</em>
          </h1>
          <p className="lede rise" style={{ "--d": 2 } as React.CSSProperties}>
            Bids are sealed. A zero-knowledge proof sets the clearing price and splits the tranche across several winners.
            Losing bids are never revealed, and an auditor can still check every one. Payment and delivery settle on
            Stellar.
          </p>
          <div className="cta rise" style={{ "--d": 3 } as React.CSSProperties}>
            <button className="primary big" onClick={() => go("/run")}>Run a whole round for me <span className="arrow">→</span></button>
            <a className="button ghost big" href={lastRound}>See the last round on testnet</a>
          </div>
          <p className="fine rise" style={{ "--d": 4 } as React.CSSProperties}>
            2½ to 3½ minutes, all in your browser: fresh testnet accounts, real Groth16 proofs, real settlement. No wallet
            or keys needed.
          </p>
        </div>
        <div className="hero-art">
          <Tide className="tide" />
          <Spark style={{ left: "6%", top: "10%" }} />
          <Spark style={{ right: "12%", bottom: "8%", width: 22 }} />
          <i className="dot" style={{ left: "38%", top: "6%" }} />
          <i className="dot sm" style={{ right: "4%", top: "16%" }} />
          <i className="dot sm" style={{ left: "10%", bottom: "18%" }} />
        </div>
      </section>

      <section className="bands" aria-label="Result of the latest round on testnet">
        <div className="band b-bg" data-reveal><span>Reserve</span><b><CountUp to={0.95} decimals={2} /> USDC</b></div>
        <div className="band b-surface" data-reveal><span>Sealed bids</span><b><CountUp to={8} /></b></div>
        <div className="band b-primary" data-reveal><span>Clearing price</span><b><CountUp to={0.99} decimals={2} /> USDC</b></div>
        <div className="band b-accent" data-reveal><span>Filled</span><b><CountUp to={300} /> · <CountUp to={250} /> · <CountUp to={300} /> · <CountUp to={150} /></b></div>
        <div className="band b-ink" data-reveal><span>Raised</span><b><CountUp to={990} /> USDC</b></div>
      </section>

      <section className="split" data-reveal>
        <div>
          <p className="eyebrow"><span>02 / 05</span> The book</p>
          <h2>1,000 tTBILL, eight sealed bids</h2>
          <p className="lede lede-sm">
            Demand stacks up from the highest price. It meets the tranche at <b>0.99</b>, so A, B and C fill in full, D
            gets the last 150, and everyone pays the same price.
          </p>
          <p className="fine">On-chain, nobody sees a single price. Not even a winner's.</p>
        </div>
        <Book />
      </section>

      <section>
        <p className="eyebrow" data-reveal><span>03 / 05</span> How it works</p>
        <h2 data-reveal>Four steps</h2>
        <ol className="steps">
          {STEPS.map(([t, d], i) => (
            <li key={t} data-reveal style={{ "--d": i } as React.CSSProperties}><b>{t}</b>{d}</li>
          ))}
        </ol>
      </section>

      <section className="diff" data-reveal>
        <div>
          <p className="eyebrow"><span>04 / 05</span> Why it is different</p>
          <h2>Most sealed auctions pick one winner.</h2>
        </div>
        <div className="vs">
          <div className="vs-head mono"><span>Typical sealed auction</span><span>Tranche</span></div>
          {DIFF.map(([a, b]) => (
            <div className="vs-row" key={a}><span>{a}</span><span>{b}</span></div>
          ))}
        </div>
      </section>

      <section>
        <p className="eyebrow" data-reveal><span>05 / 05</span> On testnet</p>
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
        <p className="contracts" data-reveal>
          {Object.entries(DEPLOYMENT.contracts).map(([k, v]) => v && <span key={k}><i className="mono">{k}</i> <Addr id={v} /></span>)}
        </p>
        <details className="limits" data-reveal>
          <summary>Honest limits</summary>
          <ul>
            <li>Testnet only and unaudited. tTBILL and USDC here are test assets this project issues.</li>
            <li>The settler sees bid openings after close. It can't change the result, and every bid it can open is proven to be the committed one. Hiding bids from the settler too needs MPC.</li>
            <li>The auditor key in the judge run is a throwaway testnet key, kept only in your tab.</li>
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
        <h2>See it settle in about three minutes.</h2>
        <p>Fresh accounts, real proofs, real settlement, all from this tab.</p>
        <button className="primary big" onClick={() => go("/run")}>Run a round for me <span className="arrow">→</span></button>
      </section>
    </>
  );
}
