export const UNIT = 10_000_000n;
export function usdc(x: bigint | number | string, digits = 2): string {
  const v = Number(BigInt(x)) / 1e7;
  return v.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: 7 });
}
export function short(s: string, n = 6): string {
  return s.length <= 2 * n + 1 ? s : `${s.slice(0, n)}…${s.slice(-n)}`;
}
export function hex(b: Uint8Array | ArrayLike<number>): string {
  return Array.from(b as ArrayLike<number>, (x) => x.toString(16).padStart(2, "0")).join("");
}
export function parseUsd(s: string): bigint {
  const m = /^\s*(\d+)(?:\.(\d{0,7}))?\s*$/.exec(s);
  if (!m) throw new Error("enter an amount like 0.99");
  return BigInt(m[1]) * UNIT + BigInt((m[2] ?? "").padEnd(7, "0"));
}
export function timeLeft(t: number): string {
  const s = Math.max(0, Math.floor(t - Date.now() / 1000));
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

const MAX_40 = (1n << 40n) - 1n;

/** Checks the issuer's "Open a round" form. Returns a plain-English problem, or null if it is fine. */
export function roundInputProblem(supply: string, reserve: string, mins: string): string | null {
  if (!/^\s*\d+\s*$/.test(supply) || BigInt(supply) < 1n) return "Units on offer must be a whole number, at least 1.";
  if (BigInt(supply) > 1_000_000n) return "Units on offer can't exceed the 1,000,000 tTBILL minted to your desk.";
  let r: bigint;
  try {
    r = parseUsd(reserve);
  } catch {
    return "Reserve price must be a number like 0.95.";
  }
  if (r <= 0n) return "Reserve price must be above 0.";
  if (r > MAX_40) return "Reserve price is too large.";
  if (!/^\s*\d+\s*$/.test(mins) || Number(mins) < 1) return "The bidding window must be a whole number of minutes, at least 1.";
  if (Number(mins) > 7 * 24 * 60) return "The bidding window can be at most 7 days (10,080 minutes).";
  return null;
}

/** How much of a bid was filled. With the bid's quantity (known to the auditor), says full or partial. */
export function fillLabel(alloc: bigint | string | undefined, qty?: bigint | string): string {
  if (alloc === undefined) return "not settled yet";
  const a = BigInt(alloc);
  if (a === 0n) return "not filled";
  if (qty === undefined) return `${a} tTBILL filled`;
  const q = BigInt(qty);
  return `${a} of ${q} tTBILL, ${a >= q ? "full" : "partial"}`;
}
