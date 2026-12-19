// Builds runStory's `use` option from deployments/<network>.json + .env.<network>.
import { loadDeployment, loadEnvFile, requireEnv } from "@tranche/chain/node";

export function useDeployment(network: string) {
  loadEnvFile(network);
  return {
    deployment: loadDeployment(network),
    adminSecret: requireEnv("ADMIN_SECRET"),
    usdcIssuerSecret: requireEnv("USDC_ISSUER_SECRET"),
    settlerAccountSecret: requireEnv("SETTLER_ACCOUNT_SECRET"),
    settlerSeedHex: requireEnv("SETTLER_SECRET"),
    auditorSeedHex: requireEnv("AUDITOR_SECRET"),
  };
}
