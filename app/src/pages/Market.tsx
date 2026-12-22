import { PageHead } from "../ui.tsx";

// Every number here has a source and a date. Nothing on this page is a user, quote or pilot we don't have.
const NUMBERS = [
  {
    value: "about $4.1B",
    label: "Tokenized real-world assets on Stellar",
    note: "$4.12B at the end of Q3 2026 (Sep 30), from Stellar's Q3 report. Up from $868.8M at the end of 2025. Q4 figures are not out yet.",
    src: "https://www.altcoinbuzz.io/stellar-s-tokenized-assets-jump-6-1x-to-4-12-billion-in-q3",
    srcName: "Altcoin Buzz, on Stellar's Q3 report",
  },
  {
    value: "about $605M",
    label: "Franklin Templeton's BENJI fund on Stellar",
    note: "As of Oct 6, 2026, on Stellar's asset issuance page. BENJI is a U.S.-registered tokenized money market fund, live on Stellar since 2021.",
    src: "https://stellar.org/asset-issuance",
    srcName: "Stellar, asset issuance",
  },
  {
    value: "about $490M",
    label: "Non-US sovereign debt tokenized on Stellar",
    note: "RWA.xyz data as of Aug 20, 2026, cited by the Stellar Development Foundation.",
    src: "https://stellar.org/blog/ecosystem/the-worlds-government-debt-is-coming-onchain-its-choosing-stellar",
    srcName: "Stellar blog",
  },
];

const PAINS = [
  ["A tranche has many buyers.", "A new tranche of a fund or bond is sold to many investors at once, each wanting a different size. A sealed auction that picks one winner for a fixed lot can't express that, and splitting the lot by hand brings back the black box."],
  ["Demand leaks.", "In a normal book-build every order goes to the bookrunner by phone or email. Whoever runs the book sees every price and size, and that view is valuable to them."],
  ["Investors shade their price.", "If your bid can be seen, you bid less than you would pay. The issuer raises less."],
  ["Allocation is a black box.", "Who got how much is decided by hand. Losing investors can't check that the rule was applied fairly."],
  ["Losing bids get exposed.", "A fund that bid and lost has shown its hand to the desk anyway."],
];

const COMPARE: [string, string, string, string, string][] = [
  ["", "Manual book (bookrunner)", "Public on-chain auction", "Private placement desk", "Tranche"],
  ["Who sees each bid", "The bookrunner", "Everyone", "The desk", "Settler and auditor only"],
  ["Losing bids", "Seen by the desk", "Public forever", "Seen by the desk", "Never published"],
  ["Price", "Set by hand", "Usually pay-your-bid", "Negotiated", "One clearing price, proven"],
  ["Can a loser check the outcome", "No", "Yes, but nothing is private", "No", "Yes: the proof is verified on-chain"],
  ["Settlement", "Days, off-chain", "On-chain", "Days, off-chain", "On-chain, same flow"],
  ["Approved investors only", "Yes", "Often no", "Yes", "Yes (allowlist)"],
];

// Sources: QuietBook's public site (quiet-book-web.vercel.app), checked Dec 19, 2026, and its public
// description. Only differences we can see are listed. We found no public material on Crossing or Segel.
const PEERS: [string, string, string][] = [
  ["", "QuietBook", "Tranche"],
  ["Bidders per round", "3 known investors", "8 sealed slots"],
  ["Winners", "One winner", "Many winners (4 in the showcase round)"],
  ["What is sold", "A fixed lot", "A tranche of units, split across winners"],
  ["What a bid says", "A sealed bid for the lot", "A sealed price and quantity"],
  ["Marginal bid", "Not applicable (one winner)", "Deterministic partial fill"],
  ["Price rule", "Winner proven without publishing the demand curve", "One uniform clearing price, proven in ZK and checked on-chain"],
  ["Holdings and balances", "Confidential tokens, hidden balances", "Public token transfers (not hidden)"],
  ["Investor identity", "Policy-based identities", "Issuer allowlist behind is_eligible"],
  ["Auditor", "Auditor registry and delegation", "One auditor key per book; every bid is proven openable by it"],
  ["Tooling", "SDK and indexer", "Contracts, settler CLI and web app; no SDK or indexer"],
];

const COMPLIANCE = [
  ["Approved investors", "Built", "Only addresses the issuer approves for a round can bid. The contract checks this on every bid and refused an unapproved wallet on testnet."],
  ["KYC", "Off-chain, by the issuer", "Tranche does no KYC. The issuer approves an address after its own checks. The check sits behind one function, is_eligible, so a KYC provider's attestations or an identity registry can replace the list. Not built."],
  ["Auditor custody", "Demo grade", "Each book names one auditor public key. On this site the keys are throwaway testnet keys kept in the browser. A real auditor keeps the key offline or in an HSM; key rotation and delegation are not built."],
  ["Selective disclosure", "Roadmap", "Today the auditor key opens every bid in its book. Disclosing one bid to one regulator, or a time-limited view, is future work."],
  ["Confidential balances", "Not provided", "Settlement uses ordinary token transfers, so fills, payments and holdings are public on Stellar. Only the bids are private. Confidential token settlement would be the next step."],
  ["Amount limits", "Built, with leaks", "Price at or above the reserve, 1 to supply units, price times quantity within the escrow, 8 bids per round. The public escrow, rounded up to 50 USDC, shows an upper bound on each bid's size."],
];

export function Market() {
  return (
    <>
      <PageHead n="Market" label="Who it's for" title={<>Primary sales of <em>tokenized assets.</em></>}>
        Tranche is for an issuer, or the placement desk working for one, that sells a slice of a tokenized fund, T-bill or
        debt issue to a short list of approved investors and wants a fair price without showing the book to the public.
      </PageHead>

      <section data-reveal>
        <p className="eyebrow"><span>01</span> The buyer</p>
        <div className="grid3 cards">
          <article className="card"><h3>Tokenized fund managers</h3><p>Money market funds, T-bill funds and private credit funds that issue on Stellar and open new tranches to institutional buyers.</p></article>
          <article className="card"><h3>Placement agents and desks</h3><p>The firms that run the book for an issuer today, by phone and email, and want an auditable process.</p></article>
          <article className="card"><h3>Debt issuers</h3><p>Sovereign, municipal or corporate issuers moving primary issuance on-chain, where uniform-price auctions are already the norm.</p></article>
        </div>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>02</span> The problem, plainly</p>
        <div className="grid2 pains">
          {PAINS.map(([h, p]) => <p key={h}><b>{h}</b> {p}</p>)}
        </div>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>03</span> The market on Stellar</p>
        <p className="fine">The newest public figures we could find, checked on Dec 19, 2026. Each card gives its own date and source.</p>
        <div className="grid3 numbers">
          {NUMBERS.map((n) => (
            <article key={n.label} className="card number">
              <b>{n.value}</b>
              <h3>{n.label}</h3>
              <p>{n.note}</p>
              <a href={n.src} target="_blank" rel="noreferrer">Source: {n.srcName} ↗</a>
            </article>
          ))}
        </div>
        <p className="fine">Trackers disagree on totals because they count differently. We quote each figure with its own date and source.</p>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>04</span> Against what people use today</p>
        <div className="tablewrap">
          <table className="table compare stack">
            <thead><tr>{COMPARE[0].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {COMPARE.slice(1).map((r) => (
                <tr key={r[0]}>{r.map((c, i) => (i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i} data-label={COMPARE[0][i]} className={i === 4 ? "us" : ""}>{c}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>05</span> Against other Stellar privacy work</p>
        <h2>Different job: allocation, not private holdings.</h2>
        <p className="lede-sm">QuietBook keeps a sale to known investors private end to end, including balances. Tranche does not claim more privacy. Its focus is the allocation: many bidders, many winners, one proven price and a rule-based split at the margin.</p>
        <div className="tablewrap">
          <table className="table compare stack peers">
            <thead><tr>{PEERS[0].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {PEERS.slice(1).map((r) => (
                <tr key={r[0]}>{r.map((c, i) => (i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i} data-label={PEERS[0][i]} className={i === 2 ? "us" : ""}>{c}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">QuietBook facts are from its public site and description, checked Dec 19, 2026. We found no public material on Crossing or Segel, so we make no claims about them. If we got a detail wrong, <a href="https://github.com/kaizen-builds/tranche/issues">tell us</a> and we will fix it.</p>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>06</span> Compliance, honestly</p>
        <div className="tablewrap">
          <table className="table stack compliance">
            <thead><tr><th>Need</th><th>Status</th><th>What is true today</th></tr></thead>
            <tbody>
              {COMPLIANCE.map(([need, status, text]) => (
                <tr key={need}><th scope="row">{need}</th><td data-label="Status"><span className={`tag ${status === "Built" ? "ok" : ""}`}>{status}</span></td><td data-label="Today">{text}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid2" data-reveal>
        <article className="card">
          <p className="eyebrow"><span>07</span> Who pays <i className="tag">hypothesis</i></p>
          <p>The issuer pays per round, a small share of the amount raised, the way a bookrunner is paid today but far lower, because the allocation is automatic and proven. An auditor seat could be a separate fee. Investors pay nothing beyond network fees.</p>
          <p className="dim">Untested. We will set the number from issuer conversations, not before.</p>
        </article>
        <article className="card placeholder">
          <p className="eyebrow"><span>08</span> Issuer conversations</p>
          <p><b>None yet, and we won't make any up.</b> When we have them, each entry will say who (with permission), their role, the date, and what they said about multi-winner allocation and pricing.</p>
          <p className="dim">Placeholder only. No pilots, quotes or letters exist today.</p>
        </article>
      </section>
    </>
  );
}
