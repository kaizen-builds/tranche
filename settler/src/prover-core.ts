/**
 * Browser-safe Groth16 helpers: proof encoding for Soroban, witness builders,
 * and proving from circuit artifacts given as paths (Node) or URLs (browser).
 */
// @ts-ignore: snarkjs ships no types
import * as snarkjs from "snarkjs";
import { N_SLOTS } from "@tranche/clearing";
import { addrField, ciphertextFields, decodePoint, toBytes32, type Opening } from "@tranche/core";

export interface Artifacts {
  wasm: string;
  zkey: string;
}

export interface Groth16Proof {
  pi_a: string[];
  pi_b: string[][];
  pi_c: string[];
}

/** snarkjs proof -> 256 bytes: A (G1) || B (G2, c1 before c0) || C (G1). */
export function encodeProof(p: Groth16Proof): Uint8Array {
  const parts = [p.pi_a[0], p.pi_a[1], p.pi_b[0][1], p.pi_b[0][0], p.pi_b[1][1], p.pi_b[1][0], p.pi_c[0], p.pi_c[1]];
  const out = new Uint8Array(256);
  parts.forEach((x, i) => out.set(toBytes32(BigInt(x)), i * 32));
  return out;
}

export interface BidProofInput {
  opening: Opening;
  commitment: bigint;
  roundId: number;
  addrField: bigint;
  escrow: bigint;
  reserve: bigint;
  supply: bigint;
  /** Recipient public keys (64 bytes each), as stored in the book's config. */
  settlerPub: Uint8Array;
  auditorPub: Uint8Array;
  /** The two 160-byte ciphertexts and the ephemeral scalars that made them. */
  encSettler: Uint8Array;
  encAuditor: Uint8Array;
  rSettler: bigint;
  rAuditor: bigint;
}

const strs = (xs: bigint[]) => xs.map(String);

export function bidWitnessInput(i: BidProofInput) {
  return {
    commitment: i.commitment.toString(),
    round_id: String(i.roundId),
    addr_field: i.addrField.toString(),
    escrow: i.escrow.toString(),
    reserve: i.reserve.toString(),
    supply: i.supply.toString(),
    price: i.opening.price.toString(),
    qty: i.opening.qty.toString(),
    salt: i.opening.salt.toString(),
    settler_pk: strs(decodePoint(i.settlerPub)),
    auditor_pk: strs(decodePoint(i.auditorPub)),
    enc_settler: strs(ciphertextFields(i.encSettler)),
    enc_auditor: strs(ciphertextFields(i.encAuditor)),
    r_settler: i.rSettler.toString(),
    r_auditor: i.rAuditor.toString(),
  };
}

export interface ClearSlot {
  bidder: string;
  commitment: bigint;
  opening: Opening;
}

/** Witness input for clear.circom. `slots[i] === null` means inactive (empty/withdrawn). */
export function clearWitnessInput(p: {
  roundId: number;
  supply: bigint;
  reserve: bigint;
  slots: (ClearSlot | null)[];
  clearingPrice: bigint;
  alloc: bigint[];
}) {
  if (p.slots.length !== N_SLOTS || p.alloc.length !== N_SLOTS) throw new Error("need exactly 8 slots");
  const s = (f: (x: ClearSlot) => bigint) => p.slots.map((x) => (x ? f(x) : 0n).toString());
  return {
    round_id: String(p.roundId),
    supply: p.supply.toString(),
    reserve: p.reserve.toString(),
    active: p.slots.map((x) => (x ? "1" : "0")),
    C: s((x) => x.commitment),
    p_star: p.clearingPrice.toString(),
    alloc: p.alloc.map(String),
    price: s((x) => x.opening.price),
    qty: s((x) => x.opening.qty),
    salt: s((x) => x.opening.salt),
    addr: s((x) => addrField(x.bidder)),
  };
}

export interface ProofResult {
  proof: Uint8Array;
  raw: Groth16Proof;
  publicSignals: string[];
  ms: number;
}

export async function proveWith(artifacts: Artifacts, input: Record<string, unknown>): Promise<ProofResult> {
  const t = Date.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, artifacts.wasm, artifacts.zkey);
  return { proof: encodeProof(proof), raw: proof as Groth16Proof, publicSignals: publicSignals as string[], ms: Date.now() - t };
}

/** Clearing prover as the Settler consumes it. */
export type ClearProver = (input: ReturnType<typeof clearWitnessInput>) => Promise<ProofResult>;
