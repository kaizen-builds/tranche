// Plain data only (the home page imports this). The judge run's result is kept in this browser so it
// survives leaving the page or a reload, and so the auditor page can find this run's book and key.
import type { StoryRecord, StoryStep } from "@tranche/demo";
import { DEPLOYMENT, LATEST_RUN, auditorKeySlot } from "./env.ts";
import auditDemo from "../../../deployments/runs/testnet-audit-demo.json";
import { loadSandbox } from "./sandbox-data.ts";

const KEY = "tranche.lastRun.v1";

export interface LastRun {
  rec: StoryRecord;
  steps: (StoryStep & { at: number })[];
  t0: number;
}

/** A public, throwaway book whose auditor key is published so the auditor view works with no setup. */
export const AUDIT_DEMO = auditDemo as { book: string; roundId: number; auditorSeedHex: string; finishedAt: string };

export function loadLastRun(): LastRun | null {
  try {
    const raw = localStorage.getItem(KEY);
    const r = raw ? (JSON.parse(raw) as LastRun) : null;
    return r?.rec?.contracts?.tranche_book && r.rec.roundId ? r : null;
  } catch {
    return null;
  }
}

export function saveLastRun(r: LastRun) {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* storage full or blocked: the run still shows until the page is left */
  }
}

/** The auditor key this browser holds for a book, if any. Each key opens only its own book. */
export function auditorKeyFor(book: string): string {
  const last = loadLastRun();
  if (last && last.rec.contracts.tranche_book === book && last.rec.auditorSeedHex) return last.rec.auditorSeedHex;
  const sb = loadSandbox();
  if (sb && sb.book === book) return sb.auditorSeedHex;
  if (book === AUDIT_DEMO.book) return AUDIT_DEMO.auditorSeedHex;
  return sessionStorage.getItem(auditorKeySlot(book)) ?? "";
}

/** The round to show first: your latest judge run, else the newest canonical run. */
export function latestRound(): { book: string; roundId: number; mine: boolean } {
  const last = loadLastRun();
  if (last) return { book: last.rec.contracts.tranche_book, roundId: last.rec.roundId, mine: true };
  return { book: DEPLOYMENT.contracts.tranche_book, roundId: LATEST_RUN.roundId, mine: false };
}

export function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}
