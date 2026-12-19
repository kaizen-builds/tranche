// On-chain tamper test: a real Groth16 proof verifies on the deployed verifier,
// then fails after one public input is flipped. Simulation only (no fees).
//   npm run test:tamper
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Chain, loadNet } from "@tranche/chain";
import { REPO_ROOT, loadDeployment } from "@tranche/chain/node";

const net = loadNet();
const d = loadDeployment(net.name);
const chain = new Chain(net);
let failures = 0;
for (const which of ["bid", "clear"] as const) {
  const id = d.contracts[`verifier_${which}`]!;
  const fx = JSON.parse(readFileSync(join(REPO_ROOT, `circuits/build/fixtures/${which}.json`), "utf8"));
  const v = await chain.reader(id, d.admin);
  const proof = Buffer.from(fx.proof, "hex");
  const inputs: bigint[] = fx.public_inputs.map(BigInt);
  const good = (await (v as any).verify({ proof, public_inputs: inputs })).result;
  console.log(`verifier_${which} ${id}\n  real proof, ${inputs.length} public inputs -> ${good}`);
  for (const i of [0, inputs.length - 1]) {
    const t = [...inputs];
    t[i] += 1n;
    const r = (await (v as any).verify({ proof, public_inputs: t })).result;
    console.log(`  public input #${i} + 1           -> ${r}`);
    if (r !== false) failures++;
  }
  if (good !== true) failures++;
}
console.log(failures ? `\nFAILED (${failures})` : "\ntamper test passed: valid proofs verify, tampered inputs are rejected");
process.exit(failures ? 1 : 0);
