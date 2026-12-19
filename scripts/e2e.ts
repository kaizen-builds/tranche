// Runs the README story end to end on a network and asserts every check.
//   TRANCHE_NETWORK=testnet node scripts/e2e.ts --mode zk|reveal
// Writes a run record to deployments/runs/<network>-<mode>-latest.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { loadNet } from "@tranche/chain";
import { REPO_ROOT } from "@tranche/chain/node";
import { runStory, WASM } from "@tranche/demo";
import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { deploymentPath } from "@tranche/chain/node";
import { useDeployment } from "./story-args.ts";

const { values } = parseArgs({ options: { mode: { type: "string", default: "zk" }, "bidding-secs": { type: "string" }, fresh: { type: "boolean", default: false } } });
const mode = values.mode as "zk" | "reveal";
const net = loadNet();
const P = await import("@tranche/settler/prover");
const prover = { ...P.nodeProver(), proveClear: P.nodeClearProver };
const code = { load: async (name: keyof typeof WASM) => new Uint8Array(readFileSync(join(REPO_ROOT, WASM[name]))) };

console.log(`Tranche e2e on ${net.name} (${mode} mode)\n`);
// Default: run on the canonical deployment when it exists; --fresh deploys new contracts.
const use = !values.fresh && existsSync(deploymentPath(net.name)) ? useDeployment(net.name) : undefined;
console.log(use ? `using deployments/${net.name}.json` : "deploying fresh contracts for this run");
const rec = await runStory({
  net,
  mode,
  use,
  code,
  prover: mode === "zk" ? prover : undefined,
  biddingSecs: values["bidding-secs"] ? Number(values["bidding-secs"]) : undefined,
  onStep: (s) => console.log(`${s.ok === undefined ? "•" : s.ok ? "✓" : "✗"} ${s.step}${s.detail ? `  [${s.detail}]` : ""}${s.link ? `\n    ${s.link}` : s.tx ? `  tx ${s.tx}` : ""}`),
});
const dir = join(REPO_ROOT, "deployments", "runs");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${net.name}-${mode}-latest.json`), JSON.stringify(rec, null, 2) + "\n");
console.log("\nOn-chain cost per call (max over the run):");
for (const [kind, list] of Object.entries(rec.costs ?? {})) {
  const max = (k: "instructions" | "feeCharged" | "writeBytes") => Math.max(...list.map((c) => c[k] ?? 0));
  console.log(`  ${kind.padEnd(16)} cpu ${max("instructions").toLocaleString().padStart(12)}  write ${String(max("writeBytes")).padStart(6)} B  fee ${(max("feeCharged") / 1e7).toFixed(4)} XLM`);
}
const failed = rec.checks.filter((c) => !c.ok);
console.log(`\n${rec.checks.length - failed.length} checks passed, ${failed.length} failed, in ${rec.seconds}s`);
await P.shutdownProver();
process.exit(failed.length ? 1 : 0);
