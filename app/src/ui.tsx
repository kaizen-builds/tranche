import { Tide } from "./Tide.tsx";
import { useState, type ReactNode } from "react";
import { explorer } from "./lib/env.ts";
import { short } from "./lib/format.ts";

export function Tx({ hash, label }: { hash?: string; label?: string }) {
  if (!hash) return null;
  return (
    <a className="tx" href={explorer("tx", hash)!} target="_blank" rel="noreferrer" title={hash}>
      {label ?? short(hash, 5)} ↗
    </a>
  );
}

export function Addr({ id, kind }: { id: string; kind?: "account" | "contract" }) {
  const k = kind ?? (id.startsWith("C") ? "contract" : "account");
  return (
    <span className="addr">
      <a className="mono" href={explorer(k, id)!} target="_blank" rel="noreferrer" title={id}>
        {short(id, 5)}
      </a>
      <CopyIcon text={id} />
    </span>
  );
}

/** A small button that copies a full address, since the shown one is shortened. */
function CopyIcon({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="cp"
      aria-label={done ? "Copied" : `Copy full address ${text}`}
      title={done ? "Copied" : "Copy full address"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }, () => {});
      }}
    >
      {done ? "✓" : "⧉"}
    </button>
  );
}

export function Copy({ text, children }: { text: string; children?: ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="ghost small"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? "copied" : (children ?? "copy")}
    </button>
  );
}

export function Badge({ tone, children }: { tone: "open" | "done" | "warn" | "muted"; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = String((error as Error)?.message ?? error);
  const code = /Error\(Contract, #(\d+)\)/.exec(msg)?.[1];
  const names: Record<string, string> = {
    "1": "NotEligible: this address is not on the round's allowlist",
    "2": "RoundClosed: bidding had already closed when this reached the chain. Nothing was charged",
    "3": "RoundOpen: the round has not closed yet",
    "4": "Full: all 8 slots are taken",
    "5": "DuplicateBid: this address already bid in this round",
    "6": "BadProof: the zero-knowledge proof did not verify",
    "7": "AlreadyFinalized",
    "8": "NotFinalized",
    "9": "Expired",
    "13": "InsufficientEscrow",
    "16": "InvalidParams",
  };
  if (/insufficient_ba/i.test(msg)) return <p className="error">This account doesn't have enough testnet XLM for the network fee. Nothing was sent. Get free testnet XLM from friendbot, then try again.</p>;
  return <p className="error">{code ? `Contract refused it. ${names[code] ?? `error #${code}`}.` : msg.slice(0, 300)}</p>;
}


/** Shared page header: numbered eyebrow, title, lede, and a strip of tide art on the right. */
export function PageHead({ n, label, title, children, art = true }: { n: string; label: string; title: ReactNode; children?: ReactNode; art?: boolean }) {
  return (
    <header className={`pagehead ${art ? "with-art" : ""}`}>
      <div className="pagehead-copy">
        <p className="eyebrow rise"><span>{n}</span> {label}</p>
        <h1 className="rise" style={{ "--d": 1 } as React.CSSProperties}>{title}</h1>
        {children && <div className="lede rise" style={{ "--d": 2 } as React.CSSProperties}>{children}</div>}
      </div>
      {art && (
        <div className="pagehead-art" aria-hidden="true">
          <Tide className="tide" />
        </div>
      )}
    </header>
  );
}

/** Big numbers in a row. */
export function Stats({ items }: { items: { label: string; value: ReactNode; sub?: ReactNode; tone?: "primary" | "accent" | "ink" }[] }) {
  return (
    <div className="statrow">
      {items.map((s) => (
        <div key={s.label} className={`statcell ${s.tone ?? ""}`}>
          <span>{s.label}</span>
          <b>{s.value}</b>
          {s.sub && <small>{s.sub}</small>}
        </div>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
