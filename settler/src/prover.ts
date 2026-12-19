/** Node wrapper: circuit artifacts from circuits/build on disk. */
import { join } from "node:path";
import { REPO_ROOT } from "@tranche/chain/node";
import { bidWitnessInput, proveWith, type BidProofInput, type ClearProver } from "./prover-core.ts";

export * from "./prover-core.ts";

export const ARTIFACTS = {
  bid: { wasm: join(REPO_ROOT, "circuits/build/bid_validity.wasm"), zkey: join(REPO_ROOT, "circuits/build/bid_validity.zkey") },
  clear: { wasm: join(REPO_ROOT, "circuits/build/clear.wasm"), zkey: join(REPO_ROOT, "circuits/build/clear.zkey") },
};

export function prove(which: "bid" | "clear", input: Record<string, unknown>) {
  return proveWith(ARTIFACTS[which], input);
}

export const nodeClearProver: ClearProver = (input) => prove("clear", input);

export function nodeProver() {
  return {
    async proveBid(i: BidProofInput) {
      return (await prove("bid", bidWitnessInput(i))).proof;
    },
  };
}

/** snarkjs keeps bn128 worker threads alive; call this before a script or test file ends. */
export async function shutdownProver(): Promise<void> {
  const curve = (globalThis as any).curve_bn128;
  if (curve?.terminate) await curve.terminate();
}
