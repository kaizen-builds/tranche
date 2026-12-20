// The auditor's result as a file: every decrypted bid, its fill and whether it matches its on-chain
// commitment. The auditor key is never part of it.
import { fillLabel, usdc } from "./format.ts";

export interface AuditRow { slot: number; bidder: string; tx: string; price: bigint; qty: bigint; escrow: bigint; match: boolean; alloc?: bigint }
export interface AuditMeta { book: string; round: string; clearingPrice: bigint | null; source: string | null; at: string }

export function auditJson(meta: AuditMeta, rows: AuditRow[]): string {
  return JSON.stringify({
    kind: "tranche-audit-report",
    network: "stellar-testnet",
    book: meta.book,
    round: Number(meta.round),
    generatedAt: meta.at,
    readFrom: meta.source,
    clearingPriceUsdc: meta.clearingPrice === null ? null : usdc(meta.clearingPrice, 2),
    allMatch: rows.every((r) => r.match),
    bids: rows.map((r) => ({
      slot: r.slot, bidder: r.bidder, priceUsdc: usdc(r.price, 2), qty: String(r.qty), escrowUsdc: usdc(r.escrow, 0),
      filled: r.alloc === undefined ? null : String(r.alloc), fill: fillLabel(r.alloc, r.qty), commitmentMatches: r.match, bidTx: r.tx,
    })),
  }, null, 2);
}

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function auditCsv(rows: AuditRow[]): string {
  const head = ["slot", "bidder", "price_usdc", "qty", "escrow_usdc", "filled", "fill", "commitment_matches", "bid_tx"];
  const lines = rows.map((r) => [String(r.slot), r.bidder, usdc(r.price, 2), String(r.qty), usdc(r.escrow, 0), r.alloc === undefined ? "" : String(r.alloc), fillLabel(r.alloc, r.qty), r.match ? "yes" : "no", r.tx].map(cell).join(","));
  return [head.join(","), ...lines].join("\n") + "\n";
}
