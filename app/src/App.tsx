import { useEffect, useState } from "react";
import { Home } from "./pages/Home.tsx";
import { Run } from "./pages/Run.tsx";
import { Round } from "./pages/Round.tsx";
import { Auditor } from "./pages/Auditor.tsx";
import { Issuer } from "./pages/Issuer.tsx";
import { Invest } from "./pages/Invest.tsx";
import { DEPLOYMENT, LATEST_RUN } from "./lib/env.ts";
import { Logo } from "./Tide.tsx";
import { Github } from "./icons.tsx";
import { useReveal } from "./motion.tsx";

export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [p, q = ""] = h.split("?");
  return { path: p.split("/").filter(Boolean), query: new URLSearchParams(q) };
}

export function go(to: string) {
  window.location.hash = to;
  window.scrollTo(0, 0);
}

const NAV = [
  ["run", "Run a round"],
  [`round/${DEPLOYMENT.contracts.tranche_book}/${LATEST_RUN.roundId}`, "Public round"],
  ["issuer", "Issuer"],
  ["invest", "Investor"],
  ["auditor", "Auditor"],
] as const;

export function App() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [first] = route.path;
  useReveal(route.path.join("/") + route.query.toString());
  let page;
  switch (first) {
    case "run": page = <Run />; break;
    case "round": page = <Round book={route.path[1]} id={Number(route.path[2])} />; break;
    case "auditor": page = <Auditor query={route.query} />; break;
    case "issuer": page = <Issuer />; break;
    case "invest": page = <Invest />; break;
    default: page = <Home />;
  }
  return (
    <>
      <header className="top">
        <a className="brand" href="#/">
          <Logo size={34} />
          <span className="wordmark">
            <b>Tranche</b>
            <small>sealed book-building</small>
          </span>
        </a>
        <nav>
          {NAV.map(([to, label]) => (
            <a key={label} href={`#/${to}`} className={(first ?? "") === to.split("/")[0] ? "on" : ""}>{label}</a>
          ))}
        </nav>
        <div className="top-right">
          <span className="net"><i />testnet</span>
          <a className="iconlink" href="https://github.com/kaizen-builds/tranche" target="_blank" rel="noreferrer" aria-label="Source on GitHub"><Github /></a>
        </div>
      </header>
      <main key={route.path.join("/")}>{page}</main>
      <footer className="foot">
        <div className="foot-in">
          <div className="foot-brand">
            <a className="brand" href="#/"><Logo size={30} /><span className="wordmark"><b>Tranche</b><small>sealed book-building</small></span></a>
            <p>Sell a slice of a real asset to many investors at one fair price. Built on Stellar for Stellar Hacks: Full Orbit.</p>
          </div>
          <div className="foot-col">
            <b>Try it</b>
            <a href="#/run">Run a round for me</a>
            <a href={`#/round/${DEPLOYMENT.contracts.tranche_book}/${LATEST_RUN.roundId}`}>Latest round</a>
            <a href="#/issuer">Issuer desk</a>
            <a href="#/invest">Place a bid</a>
            <a href="#/auditor">Auditor</a>
          </div>
          <div className="foot-col">
            <b>Read</b>
            <a href="https://github.com/kaizen-builds/tranche">Source</a>
            <a href="https://github.com/kaizen-builds/tranche/blob/main/docs/decisions.md">Design notes</a>
            <a href="https://github.com/kaizen-builds/tranche/tree/main/circuits">Circuits</a>
            <a href="https://github.com/kaizen-builds/tranche/tree/main/contracts">Contracts</a>
          </div>
        </div>
        <div className="foot-base">
          <span>Testnet only · unaudited · no real assets</span>
          <span className="mono">Groth16 · BN254 · Soroban</span>
        </div>
      </footer>
    </>
  );
}
