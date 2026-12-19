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
 * Read every BidSealed event of a round from RPC, oldest first.
 * The ciphertexts are in the events, so no off-chain database is needed.
 */
export async function readSealedBids(server: rpc.Server, bookId: string, round: number, startLedger: number): Promise<SealedBid[]> {
  const out: SealedBid[] = [];
  let cursor: string | undefined;
  // RPC only serves events inside its retention window (~7 days on testnet).
  const health: any = await server.getHealth();
  if (health.oldestLedger && startLedger < health.oldestLedger) startLedger = health.oldestLedger;
  const topic = [sym("bid_sealed"), nativeToScVal(round, { type: "u32" }).toXDR("base64")];
  for (;;) {
    const page: rpc.Api.GetEventsResponse = await server.getEvents(
      cursor
        ? { cursor, filters: [{ type: "contract", contractIds: [bookId], topics: [topic] }], limit: 100 }
        : { startLedger, filters: [{ type: "contract", contractIds: [bookId], topics: [topic] }], limit: 100 },
    );
    for (const ev of page.events) {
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
    if (page.events.length < 100) break;
    cursor = page.cursor;
  }
  return out.sort((a, b) => a.slot - b.slot);
}

/** Withdrawn slots, to exclude from clearing. */
export async function readWithdrawnSlots(server: rpc.Server, bookId: string, round: number, startLedger: number): Promise<Set<number>> {
  const topic = [sym("bid_withdrawn"), nativeToScVal(round, { type: "u32" }).toXDR("base64")];
  const page = await server.getEvents({ startLedger, filters: [{ type: "contract", contractIds: [bookId], topics: [topic] }], limit: 100 });
  return new Set(page.events.map((e) => Number((scValToNative(e.value) as any).slot)));
}
