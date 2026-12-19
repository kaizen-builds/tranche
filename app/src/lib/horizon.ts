import { Address, StrKey, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk";
const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
import type { SealedBid } from "@tranche/settler";

/** Horizon keeps transaction history after the RPC's ~7-day event window has passed. */
export const HORIZON = "https://horizon-testnet.stellar.org";

/**
 * Rebuilds the sealed bids of a round from each bidder's own `submit_bid` transaction on Horizon.
 * Used when RPC no longer has the `bid_sealed` events. The bidder addresses come from contract
 * storage, so this needs nothing recorded off-chain. The slot is the bid's index in storage.
 */
export async function sealedBidsFromHorizon(book: string, round: number, bidders: (string | null)[]): Promise<SealedBid[]> {
  const out = await Promise.all(
    bidders.map(async (bidder, slot) => {
      if (!bidder) return null;
      const res = await fetch(`${HORIZON}/accounts/${bidder}/transactions?order=desc&limit=50`);
      if (!res.ok) return null;
      const records: any[] = (await res.json())?._embedded?.records ?? [];
      for (const rec of records) {
        if (!rec.successful) continue;
        const bid = parseSubmitBid(rec.envelope_xdr, book, round, bidder);
        if (bid) return { ...bid, slot, txHash: rec.hash as string, ledger: Number(rec.ledger) } satisfies SealedBid;
      }
      return null;
    }),
  );
  return out.filter((b): b is SealedBid => b !== null);
}

export function parseSubmitBid(envelopeXdr: string, book: string, round: number, bidder: string) {
  const bookXdr = new Address(book).toScAddress().toXDR("base64");
  try {
    const tx: any = TransactionBuilder.fromXDR(envelopeXdr, TESTNET_PASSPHRASE);
    for (const op of tx.operations ?? []) {
      if (op.type !== "invokeHostFunction") continue;
      const call = invokeArgs(op.func);
      if (!call || String(call.functionName) !== "submit_bid" || call.contract !== bookXdr) continue;
      const a = call.args.map((v: xdr.ScVal) => scValToNative(v));
      // submit_bid(round, bidder, commitment, escrow, proof, enc_settler, enc_auditor)
      if (a.length !== 7 || Number(a[0]) !== round || a[1] !== bidder || !StrKey.isValidEd25519PublicKey(bidder)) continue;
      return {
        round,
        bidder,
        commitment: BigInt("0x" + toHex(a[2])),
        escrow: BigInt(a[3]),
        encSettler: new Uint8Array(a[5]),
        encAuditor: new Uint8Array(a[6]),
      };
    }
  } catch {
    /* not a transaction we can read */
  }
  return null;
}

/** The contract call inside a host function, from either XDR object shape the SDK may return. */
function invokeArgs(fn: any): { contract: string; functionName: unknown; args: xdr.ScVal[] } | null {
  if (typeof fn?.switch === "function") {
    if (fn.switch().name !== "hostFunctionTypeInvokeContract") return null;
    const c = fn.invokeContract();
    return { contract: c.contractAddress().toXDR("base64"), functionName: c.functionName(), args: c.args() };
  }
  const v = fn?.value;
  if (!v?.contractAddress || !Array.isArray(v.args)) return null;
  const ca = v.contractAddress;
  return { contract: typeof ca.toXDR === "function" ? ca.toXDR("base64") : String(ca), functionName: v.functionName, args: v.args };
}

const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
