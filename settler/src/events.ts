import { nativeToScVal, scValToNative, xdr, type rpc } from "@stellar/stellar-sdk";

export interface SealedBid {
  round: number;
  slot: number;
  bidder: string;
  commitment: bigint;
  escrow: bigint;
  encSettler: Uint8Array;
  encAuditor: Uint8Array;
  txHash: string;
  ledger: number;
}

const sym = (s: string) => xdr.ScVal.scvSymbol(s).toXDR("base64");

/**
 * All events of one contract matching `topics`, oldest first. RPC scans a bounded
 * ledger window per request, so an empty page doesn't mean the end: keep following
 * the cursor until it passes the latest ledger.
 */
export async function readEvents(server: rpc.Server, contractId: string, topics: string[], startLedger: number): Promise<rpc.Api.EventResponse[]> {
  const health: any = await server.getHealth();
  // RPC only serves events inside its retention window (~7 days on testnet).
  if (health.oldestLedger && startLedger < health.oldestLedger) startLedger = health.oldestLedger;
  const filters = [{ type: "contract" as const, contractIds: [contractId], topics: [topics] }];
  const out: rpc.Api.EventResponse[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 200; i++) {
    const page: rpc.Api.GetEventsResponse = await server.getEvents(cursor ? { cursor, filters, limit: 100 } : { startLedger, filters, limit: 100 });
    out.push(...page.events);
    if (!page.cursor || page.cursor === cursor) break;
    cursor = page.cursor;
    const at = Number(BigInt(cursor.split("-")[0]) >> 32n);
    if (page.events.length < 100 && at >= page.latestLedger) break;
  }
  return out;
}

/**
 * Read every BidSealed event of a round from RPC, oldest first.
 * The ciphertexts are in the events, so no off-chain database is needed.
 */
export async function readSealedBids(server: rpc.Server, bookId: string, round: number, startLedger: number): Promise<SealedBid[]> {
  const topic = [sym("bid_sealed"), nativeToScVal(round, { type: "u32" }).toXDR("base64")];
  const out: SealedBid[] = [];
  for (const ev of await readEvents(server, bookId, topic, startLedger)) {
    const v = scValToNative(ev.value) as Record<string, any>;
    out.push({
      round,
      slot: Number(v.slot),
      bidder: v.bidder,
      commitment: BigInt("0x" + Buffer.from(v.commitment).toString("hex")),
      escrow: BigInt(v.escrow),
      encSettler: new Uint8Array(v.enc_settler),
      encAuditor: new Uint8Array(v.enc_auditor),
      txHash: ev.txHash,
      ledger: ev.ledger,
    });
  }
  return out.sort((a, b) => a.slot - b.slot);
}

/** Withdrawn slots, to exclude from clearing. */
export async function readWithdrawnSlots(server: rpc.Server, bookId: string, round: number, startLedger: number): Promise<Set<number>> {
  const topic = [sym("bid_withdrawn"), nativeToScVal(round, { type: "u32" }).toXDR("base64")];
  const evs = await readEvents(server, bookId, topic, startLedger);
  return new Set(evs.map((e) => Number((scValToNative(e.value) as any).slot)));
}
