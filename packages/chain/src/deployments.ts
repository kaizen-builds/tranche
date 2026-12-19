import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Deployment } from "./types.ts";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");


export function deploymentPath(network: string): string {
  return join(REPO_ROOT, "deployments", `${network}.json`);
}

export function loadDeployment(network: string): Deployment {
  const p = deploymentPath(network);
  if (!existsSync(p)) throw new Error(`no deployment at ${p}: run \`npm run deploy\` first`);
  return JSON.parse(readFileSync(p, "utf8"));
}

export function saveDeployment(d: Deployment): void {
  const p = deploymentPath(d.network);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(d, null, 2) + "\n");
}
