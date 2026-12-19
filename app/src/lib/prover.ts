// Groth16 proving in the browser (snarkjs WASM), from the committed circuit artifacts.
import { bidWitnessInput, proveWith, type BidProofInput, type ClearProver } from "@tranche/settler";

const base = new URL("./circuits/", document.baseURI).href;
export const ARTIFACTS = {
  bid: { wasm: base + "bid_validity.wasm", zkey: base + "bid_validity.zkey" },
  clear: { wasm: base + "clear.wasm", zkey: base + "clear.zkey" },
};

export const proveClear: ClearProver = (input) => proveWith(ARTIFACTS.clear, input);

export async function proveBid(i: BidProofInput): Promise<Uint8Array> {
  return (await proveWith(ARTIFACTS.bid, bidWitnessInput(i))).proof;
}

export const browserProver = { proveBid, proveClear };
