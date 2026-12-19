/**
 * Two ways to sign on testnet:
 *  - a "demo key" generated and kept in this browser (works with no extension, testnet only)
 *  - a real wallet through Stellar Wallets Kit: only Varial (formerly Freighter), xBull and Albedo, on testnet
 */
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { VarialModule, VARIAL_ID } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { xBullModule, XBULL_ID } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { AlbedoModule, ALBEDO_ID } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { NET } from "./env.ts";
import { assertSignedForTestnet, networkProblem, TESTNET_PASSPHRASE } from "./walletsafety.ts";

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

// Only the three wallets the button names. Never the kit's default list: some of those open on mainnet.
export const WALLETS = [
  { id: VARIAL_ID, name: "Varial (formerly Freighter)", hint: "Browser extension" },
  { id: XBULL_ID, name: "xBull", hint: "Needs an existing xBull wallet" },
  { id: ALBEDO_ID, name: "Albedo", hint: "Needs an existing Albedo account" },
] as const;

let kitReady = false;
function kit() {
  if (!kitReady) {
    if (NET.passphrase !== TESTNET_PASSPHRASE) throw new Error("This site only signs on Stellar testnet.");
    StellarWalletsKit.init({ modules: [new VarialModule(), new xBullModule(), new AlbedoModule()], network: Networks.TESTNET });
    StellarWalletsKit.setNetwork(Networks.TESTNET);
    kitReady = true;
  }
  return StellarWalletsKit;
}

/** Is the Varial extension present in this browser? */
export async function varialInstalled(): Promise<boolean> {
  try { return await new VarialModule().isAvailable(); } catch { return false; }
}

/** Throws WRONG_NETWORK if the wallet reports any network but testnet. */
async function assertTestnet(k: typeof StellarWalletsKit) {
  const net = await k.getNetwork().catch(() => null); // xBull and Albedo can't report it
  const problem = networkProblem(net?.networkPassphrase);
  if (problem) throw new Error(problem);
}

/**
 * Some wallets (Albedo) never answer if their window is closed. Watch any window opened while
 * connecting: once all are closed and a short grace period passes with no answer, give up.
 */
async function untilWindowClosed<T>(f: () => Promise<T>): Promise<T> {
  const opened: Window[] = [];
  const orig = window.open;
  window.open = function (...a: Parameters<typeof window.open>) {
    const w = orig.apply(window, a);
    if (w) opened.push(w);
    return w;
  } as typeof window.open;
  let timer = 0;
  const closed = new Promise<never>((_, reject) => {
    let since = 0;
    timer = window.setInterval(() => {
      if (!opened.length || opened.some((w) => !w.closed)) { since = 0; return; }
      since ||= Date.now();
      if (Date.now() - since > 2000) reject(new Error("wallet window closed"));
    }, 400);
  });
  try {
    return await Promise.race([f(), closed]);
  } finally {
    clearInterval(timer);
    window.open = orig;
  }
}

export async function connectWallet(id: string): Promise<Signer> {
  if (!WALLETS.some((w) => w.id === id)) throw new Error("Unsupported wallet.");
  const k = kit();
  k.setWallet(id);
  const { address } = await untilWindowClosed(() => k.fetchAddress());
  try {
    await assertTestnet(k);
  } catch (e) {
    await k.disconnect().catch(() => {});
    throw e;
  }
  const name = WALLETS.find((w) => w.id === id)!.name;
  return {
    kind: "wallet",
    label: name.replace(/ \(.*\)/, ""),
    publicKey: address,
    signTransaction: async (xdr: string) => {
      await assertTestnet(k); // the user may have switched networks since connecting
      const out = await k.signTransaction(xdr, { networkPassphrase: TESTNET_PASSPHRASE, address });
      assertSignedForTestnet(out.signedTxXdr, address);
      return out;
    },
  };
}

export async function disconnectWallet() {
  if (kitReady) await StellarWalletsKit.disconnect().catch(() => {});
}
