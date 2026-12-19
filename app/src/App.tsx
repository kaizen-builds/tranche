import { useEffect, useState } from "react";
import { Home } from "./pages/Home.tsx";
import { Run } from "./pages/Run.tsx";
import { Round } from "./pages/Round.tsx";
import { Auditor } from "./pages/Auditor.tsx";
import { Issuer } from "./pages/Issuer.tsx";
import { Invest } from "./pages/Invest.tsx";
import { DEPLOYMENT, LATEST_RUN } from "./lib/env.ts";
import { Logo } from "./Tide.tsx";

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
  ["", "Overview"],
  ["run", "Run a round for me"],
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
        <span className="net"><i />testnet</span>
      </header>
      <main key={route.path.join("/")}>{page}</main>
      <footer className="foot">
        <span>Tranche · sealed book-building for tokenized assets · Stellar Hacks: Full Orbit</span>
        <span>
          <a href="https://github.com/kaizen-builds/tranche">Source</a> ·{" "}
          <a href="https://github.com/kaizen-builds/tranche/blob/main/docs/decisions.md">Design notes</a> · Testnet only, unaudited
        </span>
      </footer>
    </>
  );
}
