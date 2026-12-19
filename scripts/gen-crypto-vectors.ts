// Writes vectors/crypto.json: Poseidon(5), addr_field and commitment vectors that
// the Rust contract tests (and the circuits) must reproduce exactly. Gate 1.
import { writeFileSync } from "node:fs";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { poseidonHash, addrField, commitment } from "../packages/core/src/index.ts";

const seeded = (i: number) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, i + 1)).publicKey();
const contractAddr = StrKey.encodeContract(Buffer.alloc(32, 0xab));

const poseidon5 = [];
for (const inp of [[1n, 2n, 3n, 4n, 5n], [0n, 0n, 0n, 0n, 0n], [9_900_000n, 400n, 123456789n, 2n ** 247n, 7n]]) {
  poseidon5.push({ inputs: inp.map(String), output: (await poseidonHash(inp)).toString() });
}
const addrs = [seeded(0), seeded(1), seeded(7), contractAddr].map((a) => ({ address: a, addr_field: addrField(a).toString() }));
const commitments = [];
for (const [i, price, qty] of [[0, 10_200_000n, 300n], [3, 9_900_000n, 400n]] as const) {
  const o = { price, qty, salt: 0x1234567890abcdefn * BigInt(i + 1) };
  commitments.push({ bidder: seeded(i), round_id: 1, price: price.toString(), qty: qty.toString(), salt: o.salt.toString(), commitment: (await commitment(o, seeded(i), 1)).toString() });
}
writeFileSync("vectors/crypto.json", JSON.stringify({ poseidon5, addrs, commitments }, null, 1) + "\n");
console.log("wrote vectors/crypto.json");
