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
    <a className="mono" href={explorer(k, id)!} target="_blank" rel="noreferrer" title={id}>
      {short(id, 5)}
    </a>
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
    "2": "RoundClosed: bidding has closed",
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
  return <p className="error">{code ? `Contract refused it. ${names[code] ?? `error #${code}`}.` : msg.slice(0, 300)}</p>;
}
