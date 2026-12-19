import { createHash, randomBytes } from "node:crypto";
import { Address } from "@stellar/stellar-sdk";
// circomlibjs ships no types
// @ts-ignore
import { buildPoseidon } from "circomlibjs";
import { FIELD_R, fromBytes } from "./field.ts";

let poseidonP: Promise<any> | null = null;
function poseidon() {
  return (poseidonP ??= buildPoseidon());
}

/** circomlib-compatible Poseidon over BN254, returning a bigint. */
export async function poseidonHash(inputs: bigint[]): Promise<bigint> {
  const p = await poseidon();
  return p.F.toObject(p(inputs.map((x) => p.F.e(x))));
}

/**
 * addr_field = first 31 bytes of sha256(ScVal XDR of the bidder Address), big-endian.
 * The contract derives the same value from the authenticated bidder, so a
 * commitment is bound to one account and cannot be replayed by another.
 */
export function addrField(address: string): bigint {
  const xdr = Address.fromString(address).toScVal().toXDR();
  const digest = createHash("sha256").update(xdr).digest();
  return fromBytes(digest.subarray(0, 31));
}

/** 31 random bytes: always < r, so it is a canonical field element. */
export function randomSalt(): bigint {
  return fromBytes(randomBytes(31));
}

export interface Opening {
  price: bigint;
  qty: bigint;
  salt: bigint;
}

/** C = Poseidon(price, qty, salt, addr_field, round_id) */
export async function commitment(o: Opening, bidder: string, roundId: number | bigint): Promise<bigint> {
  for (const [k, v] of Object.entries(o)) {
    if (v < 0n || v >= FIELD_R) throw new Error(`${k} not a field element`);
  }
  return poseidonHash([o.price, o.qty, o.salt, addrField(bidder), BigInt(roundId)]);
}
