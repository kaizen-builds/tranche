import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./deployments.ts";

/** Secrets live in `.env.<network>` (gitignored). Names are listed in `.env.example`. */
export function envFile(network: string): string {
  return join(REPO_ROOT, `.env.${network}`);
}

/** Load `.env.<network>` into process.env (existing variables win). */
export function loadEnvFile(network: string): void {
  const p = envFile(network);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

export function appendEnvFile(network: string, vars: Record<string, string>): void {
  const p = envFile(network);
  const prev = existsSync(p) ? readFileSync(p, "utf8") : `# Tranche ${network} demo keys. TESTNET ONLY. Never commit this file.\n`;
  const add = Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n");
  writeFileSync(p, prev.trimEnd() + "\n" + add + "\n", { mode: 0o600 });
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env var ${name} (see .env.example; \`npm run deploy\` creates .env.<network>)`);
  return v;
}
