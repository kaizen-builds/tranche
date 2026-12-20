import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Home } from "./pages/Home.tsx";

// Every page but Home talks to Stellar and/or proves in the browser: load those (Stellar SDK,
// snarkjs, wallet kit) only when a page needs them, so the landing page stays light.
const Run = lazy(() => import("./pages/Run.tsx").then((m) => ({ default: m.Run })));
const Round = lazy(() => import("./pages/Round.tsx").then((m) => ({ default: m.Round })));
const Auditor = lazy(() => import("./pages/Auditor.tsx").then((m) => ({ default: m.Auditor })));
const Issuer = lazy(() => import("./pages/Issuer.tsx").then((m) => ({ default: m.Issuer })));
const Market = lazy(() => import("./pages/Market.tsx").then((m) => ({ default: m.Market })));
const Invest = lazy(() => import("./pages/Invest.tsx").then((m) => ({ default: m.Invest })));
import { DEPLOYMENT } from "./lib/env.ts";
import { Logo } from "./Tide.tsx";
import { Github } from "./icons.tsx";
import { useReveal } from "./motion.tsx";
import { navActive, stripSecrets } from "./lib/urlsafety.ts";
import { loadLastRun } from "./lib/lastRun.ts";
import { loadSandbox } from "./lib/sandbox-data.ts";
import { forgetEverything } from "./lib/forget.ts";

/**
 * Keys never travel in links. Any key-like part of the address (query or hash, any form) is removed
 * from the address bar and history before a page reads the route. Returns true if something was removed.
 */
function scrubAddress(): boolean {
  const { search, hash, removed } = stripSecrets(window.location.search, window.location.hash);
  if (removed) history.replaceState(null, "", `${window.location.pathname}${search}${hash || "#/"}`);
  return removed;
}

export interface Route {
  path: string[];
  query: URLSearchParams;
}

/** "#/auditor/anything" is the auditor page: rewrite it to "#/auditor" (keeping book and round) in place. */
function canonical() {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [p, q = ""] = h.split("?");
  const parts = p.split("/").filter(Boolean);
  if (parts[0] === "auditor" && parts.length > 1) history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/auditor${q ? `?${q}` : ""}`);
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

// Long label for wide screens, short one so all six fit on one row at 375 px.
const NAV = [
  ["run", "Run a round", "Run"],
  ["round", "Showcase round", "Showcase"],
  ["issuer", "Issuer", "Issuer"],
  ["invest", "Investor", "Investor"],
  ["auditor", "Auditor", "Auditor"],
  ["market", "Market", "Market"],
] as const;

/** If a page throws while rendering, show what happened instead of a blank white screen. */
class PageBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="notfound">
        <p className="eyebrow"><span>Error</span> This page hit a problem</p>
        <h1>Something went wrong on this page.</h1>
        <p className="lede-sm">{String((this.state.error as Error)?.message ?? this.state.error)}</p>
        <p className="cta">
          <a className="button primary" href="#/">Go to the home page</a>
          <a className="button ghost" href="https://github.com/kaizen-builds/tranche/issues" target="_blank" rel="noreferrer">Report it</a>
        </p>
      </section>
    );
  }
}

function NotFound() {
  return (
    <section className="notfound">
      <p className="eyebrow"><span>404</span> Not a page</p>
      <h1>Nothing lives at this address.</h1>
      <p className="lede-sm">The link may be old or mistyped.</p>
      <p className="cta">
        <a className="button primary" href="#/">Go to the home page</a>
        <a className="button ghost" href="#/run">Run a round</a>
      </p>
    </section>
  );
}

export function App() {
  const [scrubbed, setScrubbed] = useState(scrubAddress);
  const [route, setRoute] = useState(() => (canonical(), parse()));
  useEffect(() => {
    let lastPath = parse().path.join("/");
    const on = () => {
      if (scrubAddress()) setScrubbed(true);
      canonical();
      const next = parse();
      setRoute(next);
      // A new page starts at the top. A change within the page (the auditor's book or round) keeps the scroll.
      const p = next.path.join("/");
      if (p !== lastPath) window.scrollTo(0, 0);
      lastPath = p;
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const [first] = route.path;
  useReveal(route.path.join("/") + route.query.toString());
  // The sticky header's real height, so sticky bars and scroll targets sit below it, never under it.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--hdr", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const current = navActive(route.path, {
    main: DEPLOYMENT.contracts.tranche_book,
    run: loadLastRun()?.rec.contracts.tranche_book,
    runRound: loadLastRun()?.rec.roundId,
    desk: loadSandbox()?.book,
  });
  let page;
  switch (first) {
    case "run": page = <Run query={route.query} />; break;
    case "round": page = <Round book={route.path[1]} id={Number(route.path[2])} />; break;
    case "auditor": page = <Auditor query={route.query} />; break;
    case "issuer": page = <Issuer />; break;
    case "invest": page = <Invest key={route.path.join("/")} book={route.path[1]} round={route.path[2]} />; break;
    case "market": page = <Market />; break;
    case undefined: page = <Home />; break;
    default: page = <NotFound />;
  }
  return (
    <>
      <header className="top" ref={headerRef}>
        <a className="brand" href="#/">
          <Logo size={34} />
          <span className="wordmark">
            <b>Tranche</b>
            <small>sealed book-building</small>
          </span>
        </a>
        <nav>
          {NAV.map(([to, label, short]) => (
            <a key={to} href={`#/${to}`} className={current === to ? "on" : ""} aria-current={current === to ? "page" : undefined} aria-label={label}>
              <span className="long">{label}</span><span className="short" aria-hidden="true">{short}</span>
            </a>
          ))}
        </nav>
        <div className="top-right">
          <span className="net"><i />testnet</span>
          <a className="iconlink" href="https://github.com/kaizen-builds/tranche" target="_blank" rel="noreferrer" aria-label="Source on GitHub"><Github /></a>
        </div>
      </header>
      {scrubbed && (
        <div className="keynotice" role="alert">
          <span>That link carried a key. Keys are never read from links, so it was removed from the address bar and history without being used.</span>
          <button className="ghost small" onClick={() => setScrubbed(false)}>OK</button>
        </div>
      )}
      <main key={route.path.join("/")}>
        <PageBoundary>
          <Suspense fallback={<div className="page-loading" aria-busy="true"><span />Loading…</div>}>{page}</Suspense>
        </PageBoundary>
      </main>
      <footer className="foot">
        <div className="foot-in">
          <div className="foot-brand">
            <a className="brand" href="#/"><Logo size={30} /><span className="wordmark"><b>Tranche</b><small>sealed book-building</small></span></a>
            <p>Sell a slice of a real asset to many investors at one fair price. Built on Stellar for Stellar Hacks: Full Orbit.</p>
          </div>
          <div className="foot-col">
            <b>Try it</b>
            <a href="#/run">Run a round for me</a>
            <a href="#/round">Latest showcase round</a>
            <a href="#/issuer">Issuer desk</a>
            <a href="#/invest">Place a bid</a>
            <a href="#/auditor">Auditor</a>
          </div>
          <div className="foot-col">
            <b>Read</b>
            <a href="https://github.com/kaizen-builds/tranche">Source</a>
            <a href="#/market">Market</a>
            <a href="https://github.com/kaizen-builds/tranche/blob/main/docs/threat-model.md">Threat model</a>
            <a href="https://github.com/kaizen-builds/tranche/blob/main/docs/decisions.md">Design notes</a>
            <a href="https://github.com/kaizen-builds/tranche/tree/main/circuits">Circuits</a>
            <a href="https://github.com/kaizen-builds/tranche/tree/main/contracts">Contracts</a>
          </div>
        </div>
        <div className="foot-base">
          <span>Testnet only · unaudited · no real assets</span>
          <button className="linkish" onClick={() => {
            if (!window.confirm("Forget everything Tranche saved in this browser? This clears your last run, your issuer desk, your bids list and any auditor keys. Testnet data on Stellar is not affected.")) return;
            forgetEverything();
            window.location.hash = "#/";
            window.location.reload();
          }}>Forget this browser's Tranche data</button>
          <span className="mono">Groth16 · BN254 · Soroban</span>
        </div>
      </footer>
    </>
  );
}
