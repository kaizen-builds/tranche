import { test } from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { walletErrorText, networkProblem, installUrl, assertSignedForTestnet, TESTNET_PASSPHRASE, WRONG_NETWORK } from "../src/lib/walletsafety.ts";

test("wallet errors become plain English; nothing cryptic reaches the page", () => {
  const declined = "You declined the connection. Nothing was signed.";
  const closed = "The wallet window closed before connecting. Try again, or use a demo key.";
  const unknown = "Connection failed. Nothing was signed. Try again or use a demo key.";
  assert.equal(walletErrorText(new Error("Declined")), declined);
  assert.equal(walletErrorText({ code: -4, message: "The user rejected this request." }), declined);
  assert.equal(walletErrorText("User denied access"), declined);
  assert.equal(walletErrorText(new Error("no elements in sequence")), closed);
  assert.equal(walletErrorText(new Error("The popup window was closed")), closed);
  assert.equal(walletErrorText(new Error("Request timed out")), closed);
  assert.equal(walletErrorText(new Error("xyz 42")), unknown);
  assert.equal(walletErrorText(undefined), unknown);
  assert.equal(walletErrorText(new Error(WRONG_NETWORK)), WRONG_NETWORK);
});

test("only the testnet passphrase passes; unknown network is left to the signature check", () => {
  assert.equal(networkProblem(TESTNET_PASSPHRASE), null);
  assert.equal(networkProblem("Public Global Stellar Network ; September 2015"), WRONG_NETWORK);
  assert.equal(networkProblem("Test SDF Future Network ; October 2022"), WRONG_NETWORK);
  assert.equal(networkProblem(undefined), null);
  assert.match(WRONG_NETWORK, /Switch your wallet to Stellar testnet.*No real money/);
});

test("Varial install link goes to a store page, not a homepage", () => {
  assert.match(installUrl("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"), /^https:\/\/addons\.mozilla\.org\//);
  assert.match(installUrl("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), /^https:\/\/chromewebstore\.google\.com\/detail\//);
});

test("a signature counts only if it is valid on testnet", () => {
  const kp = Keypair.random();
  const build = () => new TransactionBuilder(new Account(kp.publicKey(), "1"), { fee: "100", networkPassphrase: TESTNET_PASSPHRASE })
    .addOperation(Operation.bumpSequence({ bumpTo: "5" })).setTimeout(60).build();
  const t = build(); t.sign(kp);
  assert.doesNotThrow(() => assertSignedForTestnet(t.toXDR(), kp.publicKey()));
  const m = TransactionBuilder.fromXDR(build().toXDR(), Networks.PUBLIC); m.sign(kp); // signed for mainnet
  assert.throws(() => assertSignedForTestnet(m.toXDR(), kp.publicKey()), { message: WRONG_NETWORK });
  assert.throws(() => assertSignedForTestnet(build().toXDR(), kp.publicKey()), { message: WRONG_NETWORK });
  const other = build(); other.sign(Keypair.random());
  assert.throws(() => assertSignedForTestnet(other.toXDR(), kp.publicKey()), { message: WRONG_NETWORK });
});
