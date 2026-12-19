/** Public facts about a deployment (deployments/<network>.json). */
export interface Deployment {
  network: string;
  passphrase: string;
  rpcUrl: string;
  deployedAt: string;
  admin: string;
  contracts: {
    tranche_book: string;
    verifier_bid: string | null;
    verifier_clear: string | null;
    usdc: string;
    tTBILL: string;
  };
  usdcAsset: { code: string; issuer: string };
  wasmHashes: Record<string, string>;
  settlerPubkey: string;
  auditorPubkey: string;
  /** tx hashes of notable actions, appended by scripts (e2e, judge mode). */
  txs: Record<string, string>;
  rounds: Record<string, unknown>;
}
