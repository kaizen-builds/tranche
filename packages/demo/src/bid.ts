import type { ClearProver } from "@tranche/settler";
import { commitment, randomSalt, sealOpening, toBytes32, addrField, type Opening } from "@tranche/core";

/** Generates Groth16 proofs; implemented in Node by settler/src/prover.ts and in the browser by the app. */
export interface Prover {
  proveBid(input: { opening: Opening; commitment: bigint; roundId: number; addrField: bigint; escrow: bigint; reserve: bigint; supply: bigint }): Promise<Uint8Array>;
  /** Clearing prover handed to the Settler (Zk mode). */
  proveClear?: ClearProver;
}

export interface PreparedBid {
  opening: Opening;
  commitment: bigint;
  escrow: bigint;
  /** Arguments for `submit_bid` except round and bidder. */
  args: { commitment: Buffer; escrow: bigint; proof: Buffer; enc_settler: Buffer; enc_auditor: Buffer };
}

/** Everything an investor's browser does before calling submit_bid. */
export async function prepareBid(p: {
  bidder: string;
  roundId: number;
  price: bigint;
  qty: bigint;
  escrow: bigint;
  reserve: bigint;
  supply: bigint;
  settlerPub: Uint8Array;
  auditorPub: Uint8Array;
  prover?: Prover;
}): Promise<PreparedBid> {
  const opening = { price: p.price, qty: p.qty, salt: randomSalt() };
  const c = await commitment(opening, p.bidder, p.roundId);
  const proof = p.prover
    ? await p.prover.proveBid({ opening, commitment: c, roundId: p.roundId, addrField: addrField(p.bidder), escrow: p.escrow, reserve: p.reserve, supply: p.supply })
    : new Uint8Array();
  return {
    opening,
    commitment: c,
    escrow: p.escrow,
    args: {
      commitment: Buffer.from(toBytes32(c)),
      escrow: p.escrow,
      proof: Buffer.from(proof),
      enc_settler: Buffer.from(await sealOpening(opening, p.settlerPub)),
      enc_auditor: Buffer.from(await sealOpening(opening, p.auditorPub)),
    },
  };
}
