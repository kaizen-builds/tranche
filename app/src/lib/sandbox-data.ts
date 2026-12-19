// Plain data only (no Stellar SDK): the home and auditor pages import this.
import type { Deployment } from "@tranche/chain";
import { DEPLOYMENT as D } from "./env.ts";

const DEPLOYMENT = D as Deployment & { deployedAt: string };
export const ASSET_UNIT = 10_000_000n;
const KEY = "tranche.sandbox.v1";

export interface SandboxRound {
  id: number;
  startLedger: number;
  closeAt: number;
  supply: string;
  reserve: string;
}

export interface Sandbox {
  createdAt: string;
  issuerSecret: string;
  usdcIssuerSecret: string;
  settlerAccountSecret: string;
  settlerSeedHex: string;
  auditorSeedHex: string;
  book: string;
  tbill: string;
  usdc: string;
  rounds: SandboxRound[];
  investors: { name: string; secret: string }[];
  /** The verifier contract this desk's book uses (absent on desks made before this field). */
  verifierBid?: string;
}

/**
 * A desk is usable only if it is wired to the current verifier contracts. Desks made before the
 * current deployment (for example before the circuit upgrade) point at old verifiers, so they are
 * dropped rather than shown with values that no longer work.
 */
export function isCurrentDesk(s: Sandbox): boolean {
  if (s.verifierBid) return s.verifierBid === (DEPLOYMENT.contracts.verifier_bid ?? undefined);
  return Date.parse(s.createdAt) >= Date.parse(DEPLOYMENT.deployedAt);
}

export function loadSandbox(): Sandbox | null {
  try {
    const raw = localStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Sandbox) : null;
    if (s && !isCurrentDesk(s)) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function saveSandbox(s: Sandbox) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function resetSandbox() {
  localStorage.removeItem(KEY);
}

