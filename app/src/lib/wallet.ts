/**
 * Two ways to sign on testnet:
 *  - a "demo key" generated and kept in this browser (works with no extension, testnet only)
 *  - a real wallet through Stellar Wallets Kit (Varial, formerly Freighter; xBull; Albedo; ...)
 */
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { NET } from "./env.ts";

export interface Signer {
  kind: "demo" | "wallet";
  label: string;
  publicKey: string;
  signTransaction: (xdr: string, opts?: any) => Promise<{ signedTxXdr: string; signerAddress?: string }>;
  /** Only for demo keys (needed for classic multi-signer transactions). */
  keypair?: Keypair;
}

export function demoSigner(kp: Keypair, label = "demo key"): Signer {
  return {
    kind: "demo",
    label,
    publicKey: kp.publicKey(),
    keypair: kp,
    signTransaction: async (xdr: string) => {
      const tx = TransactionBuilder.fromXDR(xdr, NET.passphrase);
      tx.sign(kp);
      return { signedTxXdr: tx.toXDR(), signerAddress: kp.publicKey() };
    },
  };
}

let kitReady = false;
function kit() {
  if (!kitReady) {
    StellarWalletsKit.init({ modules: defaultModules() } as any);
    kitReady = true;
  }
  return StellarWalletsKit;
}

export async function connectWallet(): Promise<Signer> {
  const k = kit();
  const { address } = await k.authModal();
  const net = await k.getNetwork().catch(() => null);
  if (net && net.networkPassphrase && net.networkPassphrase !== NET.passphrase) {
    throw new Error("Your wallet is not on Stellar testnet. Switch it to Testnet and try again.");
  }
  return {
    kind: "wallet",
    label: "wallet",
    publicKey: address,
    signTransaction: (xdr: string) => k.signTransaction(xdr, { networkPassphrase: NET.passphrase, address }),
  };
}

export async function disconnectWallet() {
  if (kitReady) await StellarWalletsKit.disconnect().catch(() => {});
}
