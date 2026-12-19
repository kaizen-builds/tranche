import { DEPLOYMENT, LATEST_RUN } from "../lib/env.ts";
import { Addr, Tx } from "../ui.tsx";
import { go } from "../App.tsx";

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

function DemandChart() {
  // Cumulative demand from the top of the book against the 1,000-unit tranche.
  let cum = 0;
  const max = 2350;
  return (
    <div className="chart" role="img" aria-label="Cumulative demand reaches the 1,000 unit supply at 0.99">
      {BOOK.map(([name, price, qty, alloc]) => {
        const from = cum;
        cum += qty;
        const filled = alloc > 0;
        return (
          <div className="crow" key={name}>
            <span className="cprice mono">{price}</span>
            <div className="ctrack">
              <div className="cbar ghostbar" style={{ left: `${(from / max) * 100}%`, width: `${(qty / max) * 100}%` }} />
              {filled && <div className="cbar fill" style={{ left: `${(from / max) * 100}%`, width: `${(alloc / max) * 100}%` }} />}
            </div>
            <span className="cqty mono">{alloc > 0 ? `${alloc}` : "0"}</span>
          </div>
        );
      })}
      <div className="supplyline" style={{ left: `calc(3.2rem + (100% - 6.4rem) * ${1000 / max})` }}>
        <span>supply 1,000</span>
      </div>
      <p className="caption">
        Cumulative demand from the highest price down. It reaches the 1,000-unit tranche at <b>0.99</b>, so D is the
        marginal bid and gets a partial fill of 150. Everyone filled pays 0.99.
      </p>
    </div>
  );
}

export function Home() {
  const costs = LATEST_RUN.costs ?? {};
  const max = (k: string, f: string) => Math.max(...(costs[k] ?? []).map((c: any) => c[f] ?? 0));
  const tx = (kind: string) => LATEST_RUN.steps.find((s: any) => s.kind === kind)?.tx;
  return (
    <>
      <section className="hero">
        <p className="eyebrow">Primary issuance for tokenized funds and treasuries</p>
        <h1>
          Sell a slice of a real asset to many investors at <em>one fair price.</em>
        </h1>
        <p className="lede">
          Bids are sealed. A zero-knowledge proof sets the clearing price and splits the tranche across several winners.
          Losing bids are never revealed, and an auditor can still check every one. Payment and delivery settle on
          Stellar.
        </p>
        <div className="cta">
          <button className="primary big" onClick={() => go("/run")}>Run a whole round for me</button>
          <a className="button ghost big" href={`#/round/${DEPLOYMENT.contracts.tranche_book}/${LATEST_RUN.roundId}`}>
            See the last round on testnet
          </a>
        </div>
        <p className="fine">
          About 2 minutes, all in your browser: fresh testnet accounts, real Groth16 proofs, real settlement. No wallet
          or keys needed.
        </p>
      </section>

      <section className="split">
        <div>
          <h2>The book: Lagoon Treasury Fund, 1,000 tTBILL</h2>
          <p>
            Reserve 0.95 USDC. Eight approved investors bid; one unapproved wallet tries and is refused. Today this runs
            on email and spreadsheets. Bidding in the open on-chain would leak every investor's demand and price.
          </p>
          <table className="book">
            <thead>
              <tr><th>Investor</th><th>Price</th><th>Qty</th><th>Gets</th></tr>
            </thead>
            <tbody>
              {BOOK.map(([n, p, q, a]) => (
                <tr key={n} className={a === 0 ? "lost" : a < q ? "marginal" : ""}>
                  <td>{n}</td><td className="mono">{p}</td><td className="mono">{q}</td>
                  <td className="mono">{a}{a > 0 && a < q ? " (partial)" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine">
            On-chain, the public sees only the commitments, the clearing price and the allocations. No individual price
            is ever published, not even a winner's. The issuer receives 990 USDC.
          </p>
        </div>
        <DemandChart />
      </section>

      <section>
        <h2>How a round works</h2>
        <ol className="steps">
          <li>
            <b>Issuer opens a round.</b> The tTBILL supply is escrowed in the <span className="mono">tranche_book</span>{" "}
            contract; an allowlist says who may bid.
          </li>
          <li>
            <b>Investors bid sealed.</b> The browser commits to price and quantity with Poseidon, proves in zero knowledge
            that the bid is valid and fully covered by escrow, and encrypts the opening to the settler and the auditor.
          </li>
          <li>
            <b>The settler proves the clearing.</b> One uniform price; everyone above it is filled, ties at the margin share
            the remainder in submission order. The contract verifies the Groth16 proof against its own stored
            commitments.
          </li>
          <li>
            <b>Settlement.</b> tTBILL to winners, USDC to the issuer, escrow change back to everyone. The auditor can open
            any bid and match it to its on-chain commitment.
          </li>
        </ol>
      </section>

      <section>
        <h2>What only Tranche does</h2>
        <table className="compare">
          <thead>
            <tr><th>A typical sealed-bid auction</th><th>Tranche</th></tr>
          </thead>
          <tbody>
            <tr><td>One winner takes the whole lot</td><td>Many winners share the tranche</td></tr>
            <tr><td>Winner pays their own bid, or the second price</td><td>Everyone filled pays one uniform clearing price</td></tr>
            <tr><td>All or nothing</td><td>The marginal bid gets a deterministic partial fill</td></tr>
            <tr><td>Built for trading or OTC</td><td>Built for primary issuance: allowlist, auditor view, on-chain settlement</td></tr>
            <tr><td>Bids are often revealed after close</td><td>Losing bids are never revealed; a ZK proof shows the price and fills are right</td></tr>
          </tbody>
        </table>
        <p className="pull">Most sealed auctions pick one winner. Tranche sells to many at one fair price.</p>
      </section>

      <section>
        <h2>On testnet now</h2>
        <div className="grid2">
          <table className="table">
            <thead><tr><th>Contract</th><th>Address</th></tr></thead>
            <tbody>
              {Object.entries(DEPLOYMENT.contracts).map(([k, v]) => (
                <tr key={k}><td className="mono">{k}</td><td>{v && <Addr id={v} />}</td></tr>
              ))}
            </tbody>
          </table>
          <table className="table">
            <thead><tr><th>Call (latest ZK round)</th><th>CPU (limit 100M)</th><th>Tx</th></tr></thead>
            <tbody>
              {["submit_bid", "finalize", "settle"].map((k) => (
                <tr key={k}>
                  <td className="mono">{k}</td>
                  <td className="mono">{(max(k, "instructions") / 1e6).toFixed(1)}M</td>
                  <td><Tx hash={tx(k)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          Costs come from the committed record of the latest ZK round; <span className="mono">npm run verify</span> in the
          repository re-checks that round against testnet.
        </p>
      </section>

      <section className="limits">
        <h2>Honest limits</h2>
        <ul>
          <li>Testnet only and unaudited. tTBILL and USDC here are test assets this project issues.</li>
          <li>The settler sees bid openings. Hiding them from the settler needs MPC.</li>
          <li>The allowlist is not real KYC. The trusted setup is local; production needs a public ceremony.</li>
          <li>Escrow is rounded up to 50 USDC buckets, so it reveals a coarse upper bound on price × quantity. 8 slots.</li>
        </ul>
      </section>
    </>
  );
}
