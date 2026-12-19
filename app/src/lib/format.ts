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
