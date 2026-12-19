import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

// Wallet safety rules, as pure functions so they are unit tested. Tranche is testnet only: a wallet on
// any other network is refused, and wallet errors are shown in plain English (raw text goes to the console).

export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
export const WRONG_NETWORK = "Wrong network. Switch your wallet to Stellar testnet, then reconnect. No real money is used here.";

/** null when the network is fine. An unknown network (xBull and Albedo can't report it) returns null:
 *  those wallets are asked to sign for the testnet passphrase, and the signature is checked against it. */
export function networkProblem(passphrase: string | undefined | null): string | null {
  if (!passphrase) return null;
  return passphrase === TESTNET_PASSPHRASE ? null : WRONG_NETWORK;
}

function text(e: unknown): string {
  if (!e) return "";
  if (typeof e === "string") return e;
  const m = (e as { message?: unknown }).message;
  return typeof m === "string" ? m : String(e);
}

export function walletErrorText(e: unknown): string {
  const t = text(e);
  if (t === WRONG_NETWORK || /wrong network/i.test(t)) return WRONG_NETWORK;
  if (/no elements in sequence|closed|timed? ?out|popup|window/i.test(t)) return "The wallet window closed before connecting. Try again, or use a demo key.";
  if (/declin|reject|denied|deny|cancel|refus/i.test(t)) return "You declined the connection. Nothing was signed.";
  return "Connection failed. Nothing was signed. Try again or use a demo key.";
}

/** The Varial (formerly Freighter) extension's store page for this browser. */
export function installUrl(userAgent: string): string {
  return /firefox/i.test(userAgent)
    ? "https://addons.mozilla.org/firefox/addon/freighter/"
    : "https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk";
}

/** A wallet's signature is used only if it is valid for this transaction on testnet. */
export function assertSignedForTestnet(signedXdr: string, address: string): void {
  const tx = TransactionBuilder.fromXDR(signedXdr, TESTNET_PASSPHRASE);
  const kp = Keypair.fromPublicKey(address);
  const hash = tx.hash();
  const ok = tx.signatures.some((s: any) => {
    const raw = typeof s.signature === "function" ? s.signature() : s.signature;
    try { return kp.verify(hash, raw); } catch { return false; }
  });
  if (!ok) throw new Error(WRONG_NETWORK);
}
