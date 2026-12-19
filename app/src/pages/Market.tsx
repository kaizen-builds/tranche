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

export function Market() {
  return (
    <>
      <PageHead n="Market" label="Who it's for" title={<>Primary sales of <em>tokenized assets.</em></>}>
        Tranche is for an issuer, or the placement desk working for one, that sells a slice of a tokenized fund, T-bill or
        debt issue to a short list of approved investors and wants a fair price without anyone seeing the book.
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

      <section className="grid2" data-reveal>
        <article className="card">
          <p className="eyebrow"><span>05</span> Who pays <i className="tag">hypothesis</i></p>
          <p>The issuer pays a small fee per round, in basis points of the amount raised, the way bookrunners are paid today but far lower. Investors pay nothing beyond network fees. This is a hypothesis we have not tested with a customer.</p>
        </article>
        <article className="card">
          <p className="eyebrow"><span>06</span> Investor approval and KYC</p>
          <p><b>Now:</b> the issuer approves addresses by hand (an on-chain allowlist), after its own off-chain checks.</p>
          <p><b>Next:</b> the check sits behind one function, <code>is_eligible</code>, so an identity registry or a KYC partner's attestations can replace the list without touching bids or settlement. Not built yet.</p>
        </article>
      </section>

      <section data-reveal>
        <p className="eyebrow"><span>07</span> Evidence from users</p>
        <div className="card placeholder">
          <p><b>None yet, and we won't make any up.</b> This space is for a real interview quote or a pilot letter from an issuer or placement desk, with their permission.</p>
        </div>
      </section>
    </>
  );
}
