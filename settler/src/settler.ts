import { Contract, TransactionBuilder, nativeToScVal, xdr, type Keypair } from "@stellar/stellar-sdk";
import type { Chain } from "@tranche/chain";
import { clear, type ClearingResult, N_SLOTS } from "@tranche/clearing";
import { commitment, openSealed, type BoxKeypair, type Opening } from "@tranche/core";
import { readSealedBids, type SealedBid } from "./events.ts";
import { clearWitnessInput, type ClearProver } from "./prover-core.ts";

export interface CollectedBid {
  slot: number;
  bidder: string;
  commitment: bigint;
  escrow: bigint;
  active: boolean;
  /** Decrypted with the settler key and checked against the on-chain commitment. */
  opening: Opening | null;
  problem?: string;
  event?: SealedBid;
}

export interface RoundView {
  id: number;
  supply: bigint;
  reserve: bigint;
  closeAt: number;
  revealUntil: number;
  settleBy: number;
  mode: "Zk" | "Reveal";
  status: string;
  slotsUsed: number;
}

const STATUS = ["Open", "Finalized", "Settled", "Cancelled"];

export function parseRound(r: any): RoundView {
  return {
    id: Number(r.id),
    supply: BigInt(r.supply),
    reserve: BigInt(r.reserve),
    closeAt: Number(r.close_at),
    revealUntil: Number(r.reveal_until),
    settleBy: Number(r.settle_by),
    mode: Number(r.mode) === 0 ? "Zk" : "Reveal",
    status: STATUS[Number(r.status)] ?? String(r.status),
    slotsUsed: Number(r.slots_used),
  };
}

export type Log = (msg: string, extra?: Record<string, unknown>) => void;

/**
 * The settler: reads sealed bids from chain events, decrypts the openings with
 * its Baby Jubjub key, runs the clearing rule and finalizes (proof in Zk mode,
 * on-chain reveals in Reveal mode), then settles.
 */
export class Settler {
  readonly chain: Chain;
  readonly bookId: string;
  readonly boxKeys: BoxKeypair;
  /** Stellar account that pays fees for finalize/settle. */
  readonly signer: Keypair;
  readonly log: Log;
  /** Needed for Zk mode: settler/src/prover.ts (Node) or the app's browser prover. */
  readonly clearProver?: ClearProver;

  constructor(chain: Chain, bookId: string, boxKeys: BoxKeypair, signer: Keypair, log: Log = () => {}, clearProver?: ClearProver) {
    this.chain = chain;
    this.clearProver = clearProver;
    this.bookId = bookId;
    this.boxKeys = boxKeys;
    this.signer = signer;
    this.log = log;
  }

  private async book() {
    return this.chain.client(this.bookId, this.signer);
  }

  async round(id: number): Promise<RoundView> {
    const book = await this.book();
    const tx = await (book as any).get_round({ round: id });
    return parseRound(tx.result);
  }

  async collect(roundId: number, startLedger: number): Promise<{ round: RoundView; bids: CollectedBid[] }> {
    const book = await this.book();
    const round = await this.round(roundId);
    const events = await readSealedBids(this.chain.server, this.bookId, roundId, startLedger);
    const bySlot = new Map(events.map((e) => [e.slot, e]));
    const bids: CollectedBid[] = [];
    for (let slot = 0; slot < round.slotsUsed; slot++) {
      const b = (await (book as any).get_bid({ round: roundId, slot })).result;
      if (!b) continue;
      const cb: CollectedBid = {
        slot,
        bidder: b.bidder,
        commitment: BigInt("0x" + Buffer.from(b.commitment).toString("hex")),
        escrow: BigInt(b.escrow),
        active: Boolean(b.active),
        opening: null,
        event: bySlot.get(slot),
      };
      if (!cb.event) cb.problem = "no BidSealed event found (RPC retention?)";
      else {
        try {
          const o = await openSealed(cb.event.encSettler, this.boxKeys);
          const c = await commitment(o, cb.bidder, roundId);
          if (c === cb.commitment) cb.opening = o;
          else cb.problem = "decrypted opening does not match the on-chain commitment";
        } catch (e) {
          cb.problem = `cannot decrypt settler ciphertext: ${(e as Error).message}`;
        }
      }
      bids.push(cb);
    }
    return { round, bids };
  }

  /** Clearing over active bids with a valid opening (others count as absent). */
  computeClearing(round: RoundView, bids: CollectedBid[]): ClearingResult {
    const slots: ({ price: bigint; qty: bigint } | null)[] = Array(N_SLOTS).fill(null);
    for (const b of bids) if (b.active && b.opening) slots[b.slot] = { price: b.opening.price, qty: b.opening.qty };
    return clear({ supply: round.supply, reserve: round.reserve, bids: slots });
  }

  /** Reveal mode: publish every opening we hold, then let the contract clear. */
  async finalizeReveal(roundId: number, startLedger: number): Promise<{ txs: string[]; result: any }> {
    const { bids } = await this.collect(roundId, startLedger);
    const book = await this.book();
    const txs: string[] = [];
    for (const b of bids) {
      if (!b.active || !b.opening) {
        if (b.active) this.log(`slot ${b.slot}: skipped (${b.problem})`);
        continue;
      }
      const tx = await (book as any).reveal({ round: roundId, bidder: b.bidder, price: b.opening.price, qty: b.opening.qty, salt: b.opening.salt });
      const sent = await tx.signAndSend();
      txs.push(sent.sendTransactionResponse.hash);
      this.log(`revealed slot ${b.slot}`, { tx: sent.sendTransactionResponse.hash });
    }
    const fin = await (book as any).finalize_reveal({ round: roundId });
    const sent = await fin.signAndSend();
    txs.push(sent.sendTransactionResponse.hash);
    return { txs, result: sent.result };
  }

  /**
   * Zk mode, step 1: decrypt every active bid, run the clearing rule and prove it.
   * Every active bid needs a valid opening: the circuit binds all of them.
   */
  async proveZk(roundId: number, startLedger: number): Promise<{ result: ClearingResult; proof: Uint8Array; proveMs: number }> {
    if (!this.clearProver) throw new Error("Settler needs a clearProver for Zk mode");
    const { round, bids } = await this.collect(roundId, startLedger);
    const slots: (null | { bidder: string; commitment: bigint; opening: Opening })[] = Array(N_SLOTS).fill(null);
    for (const b of bids) {
      if (!b.active) continue;
      if (!b.opening) throw new Error(`slot ${b.slot} has no valid opening (${b.problem}); cannot prove clearing`);
      slots[b.slot] = { bidder: b.bidder, commitment: b.commitment, opening: b.opening };
    }
    const result = this.computeClearing(round, bids);
    const input = clearWitnessInput({ roundId, supply: round.supply, reserve: round.reserve, slots, clearingPrice: result.clearingPrice, alloc: result.alloc });
    const p = await this.clearProver(input);
    this.log(`clearing proof generated in ${p.ms} ms`);
    return { result, proof: p.proof, proveMs: p.ms };
  }

  /** Simulate `finalize` only. Resolves to the contract error code, or null if it would succeed. */
  async simulateFinalize(roundId: number, clearingPrice: bigint, alloc: bigint[], proof: Uint8Array): Promise<number | null> {
    const book = await this.book();
    try {
      const tx = await (book as any).finalize({ round: roundId, clearing_price: clearingPrice, alloc, proof: Buffer.from(proof) });
      void tx.simulationData; // throws if simulation failed
      return null;
    } catch (e) {
      const m = /Error\(Contract, #(\d+)\)/.exec(String((e as Error).message));
      if (m) return Number(m[1]);
      throw e;
    }
  }

  /**
   * Cheat on purpose, for the demo: send `finalize` with a tampered allocation and the real proof as a
   * real transaction, so the refusal is on the ledger (a FAILED tx anyone can open), not just a
   * simulation. Simulating the tampered call fails, so the footprint and fees come from simulating
   * the honest call: both touch exactly the same storage. Nothing changes on-chain except the fee.
   */
  async submitTampered(roundId: number, honest: ClearingResult, forgedAlloc: bigint[], proof: Uint8Array): Promise<{ hash: string; status: string; code: number | null }> {
    const book = await this.book();
    const sim = await (book as any).finalize({ round: roundId, clearing_price: honest.clearingPrice, alloc: honest.alloc, proof: Buffer.from(proof) });
    const built = sim.built;
    const account = await this.chain.server.getAccount(this.signer.publicKey());
    const op = new Contract(this.bookId).call(
      "finalize",
      nativeToScVal(roundId, { type: "u32" }),
      nativeToScVal(honest.clearingPrice, { type: "i128" }),
      xdr.ScVal.scvVec(forgedAlloc.map((a) => nativeToScVal(a, { type: "i128" }))),
      nativeToScVal(Buffer.from(proof)),
    );
    const tx = new TransactionBuilder(account, { fee: String(built.fee), networkPassphrase: this.chain.net.passphrase })
      .addOperation(op)
      .setSorobanData(typeof sim.simulationData.transactionData?.build === "function" ? sim.simulationData.transactionData.build() : sim.simulationData.transactionData)
      .setTimeout(60)
      .build();
    tx.sign(this.signer);
    const hash = Buffer.from(tx.hash()).toString("hex");
    const sent = await this.chain.server.sendTransaction(tx);
    if (sent.status === "ERROR") return { hash, status: "REJECTED", code: null };
    const res: any = await this.chain.server.pollTransaction(hash, { attempts: 30 });
    let code: number | null = null;
    try {
      const diag = (res.diagnosticEventsXdr ?? []).map((e: any) => JSON.stringify(e)).join(" ");
      const m = /Contract, #(\d+)|"contractError":\s*(\d+)/.exec(diag);
      if (m) code = Number(m[1] ?? m[2]);
    } catch {
      /* diagnostics are optional */
    }
    return { hash, status: res.status, code };
  }

  /** Zk mode, step 2: submit the proven result. */
  async submitZk(roundId: number, result: ClearingResult, proof: Uint8Array): Promise<{ txs: string[]; result: any }> {
    const book = await this.book();
    const tx = await (book as any).finalize({ round: roundId, clearing_price: result.clearingPrice, alloc: result.alloc, proof: Buffer.from(proof) });
    const sent = await tx.signAndSend();
    return { txs: [sent.sendTransactionResponse.hash], result: sent.result };
  }

  async finalizeZk(roundId: number, startLedger: number): Promise<{ txs: string[]; result: any; proveMs: number }> {
    const p = await this.proveZk(roundId, startLedger);
    return { ...(await this.submitZk(roundId, p.result, p.proof)), proveMs: p.proveMs };
  }

  async settle(roundId: number): Promise<{ tx: string; proceeds: bigint }> {
    const book = await this.book();
    const tx = await (book as any).settle({ round: roundId });
    const sent = await tx.signAndSend();
    return { tx: sent.sendTransactionResponse.hash, proceeds: BigInt(sent.result) };
  }
}
