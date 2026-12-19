/**
 * Bid openings are encrypted with libsodium sealed boxes (X25519 + XSalsa20-Poly1305),
 * once to the settler and once to the auditor. Plaintext is a fixed 48-byte layout:
 *   price u64 BE (8) | qty u64 BE (8) | salt (32, BE field element)
 */
import sodium from "libsodium-wrappers";
import { fromBytes, toBytes32 } from "./field.ts";
import type { Opening } from "./commitment.ts";

export const OPENING_LEN = 48;
export const SEALED_LEN = OPENING_LEN + 48; // crypto_box_SEALBYTES

export async function ready() {
  await sodium.ready;
  return sodium;
}

export interface BoxKeypair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

/** Deterministic X25519 keypair from a 32-byte seed (hex in env vars). */
export async function keypairFromSeed(seed: Uint8Array): Promise<BoxKeypair> {
  const s = await ready();
  const kp = s.crypto_box_seed_keypair(seed);
  return { publicKey: kp.publicKey, secretKey: kp.privateKey };
}

function u64(x: bigint): Uint8Array {
  if (x < 0n || x >= 1n << 64n) throw new Error("u64 out of range");
  return toBytes32(x).subarray(24);
}

export function encodeOpening(o: Opening): Uint8Array {
  const out = new Uint8Array(OPENING_LEN);
  out.set(u64(o.price), 0);
  out.set(u64(o.qty), 8);
  out.set(toBytes32(o.salt), 16);
  return out;
}

export function decodeOpening(b: Uint8Array): Opening {
  if (b.length !== OPENING_LEN) throw new Error("bad opening length");
  return {
    price: fromBytes(b.subarray(0, 8)),
    qty: fromBytes(b.subarray(8, 16)),
    salt: fromBytes(b.subarray(16, 48)),
  };
}

export async function sealOpening(o: Opening, recipientPub: Uint8Array): Promise<Uint8Array> {
  const s = await ready();
  return s.crypto_box_seal(encodeOpening(o), recipientPub);
}

export async function openSealed(ct: Uint8Array, kp: BoxKeypair): Promise<Opening> {
  const s = await ready();
  return decodeOpening(s.crypto_box_seal_open(ct, kp.publicKey, kp.secretKey));
}
