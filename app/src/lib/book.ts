// Read-only views of a tranche_book round, straight from Soroban RPC.
import { StrKey } from "@stellar/stellar-sdk";
import { DEPLOYMENT } from "./env.ts";
import { chain } from "./rpc.ts";

export const STATUS = ["Open", "Finalized", "Settled", "Cancelled"] as const;
export const MODE = ["ZK", "Reveal"] as const;

export interface RoundView {
  id: number;
  issuer: string;
  asset: string;
  supply: bigint;
  reserve: bigint;
  close_at: bigint;
  reveal_until: bigint;
  settle_by: bigint;
  mode: number;
  status: number;
  slots_used: number;
  active: number;
}
export interface BidView {
  bidder: string;
  slot: number;
  commitment: Uint8Array;
  escrow: bigint;
  active: boolean;
  revealed: boolean;
  price: bigint;
  qty: bigint;
  delivered: boolean;
  refunded: boolean;
}
export interface ResultView {
  clearing_price: bigint;
  alloc: bigint[];
  sold: bigint;
}

const enumNum = (v: any): number => (typeof v === "number" ? v : Array.isArray(v) ? ["Zk", "Reveal", "Open", "Finalized", "Settled", "Cancelled"].indexOf(v[0]) : Number(v));

export async function reader(book: string) {
  return chain.reader(book, DEPLOYMENT.admin);
}

/** A message a person can act on, shown instead of a crash. */
export class InputError extends Error {}

export function checkBook(book: string) {
  if (!StrKey.isValidContract(book)) throw new InputError(`"${book}" is not a Stellar contract address (it should start with C and be 56 characters).`);
}
export function checkRoundId(id: number) {
  if (!Number.isInteger(id) || id < 1 || id > 0xffffffff) throw new InputError("A round number is a whole number from 1 up.");
}

export async function loadRound(book: string, id: number) {
  checkBook(book);
  checkRoundId(id);
  const r: any = await reader(book);
  let round: any;
  try {
    round = (await r.get_round({ round: id })).result;
  } catch (e) {
    if (/#14\b|RoundNotFound/.test(String((e as Error)?.message ?? e))) throw new InputError(`Round ${id} doesn't exist on this book yet.`);
    throw e;
  }
  // The SDK wraps contract Results: Err(...) comes back as an object, not an exception.
  if (round && typeof round.isErr === "function") {
    if (round.isErr()) throw new InputError(`Round ${id} doesn't exist on this book yet.`);
    round = round.unwrap();
  }
  if (!round || typeof round !== "object" || round.supply === undefined) throw new InputError(`Round ${id} doesn't exist on this book yet.`);
  round.mode = enumNum(round.mode);
  round.status = enumNum(round.status);
  const bids: (BidView | null)[] = await Promise.all(
    Array.from({ length: Number(round.slots_used) }, async (_, slot) => ((await r.get_bid({ round: id, slot })).result ?? null) as BidView | null),
  );
  const result = (await r.get_result({ round: id })).result as ResultView | undefined;
  return { round: round as RoundView, bids, result: result ?? null };
}

export async function loadConfig(book: string) {
  checkBook(book);
  const r: any = await reader(book);
  return (await r.get_config()).result as { admin: string; verifier_bid: string; verifier_clear: string; usdc: string; settler_pubkey: Uint8Array; auditor_pubkey: Uint8Array };
}

export async function isEligible(book: string, round: number, who: string): Promise<boolean> {
  const r: any = await reader(book);
  return Boolean((await r.is_eligible({ round, who })).result);
}
