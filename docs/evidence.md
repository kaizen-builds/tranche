# Evidence: one round, start to finish

Everything here is about **round 5** of the main book
[`CBHV63NS…O574`](https://stellar.expert/explorer/testnet/contract/CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574),
run on Stellar testnet on 2026-12-19 (118 s from first account to last check). Each line
has a label.

- **LIVE**: re-checked against testnet by `npm run verify` (19 checks, no keys), and by CI on every push.
- **TESTNET**: a real transaction on Stellar testnet, linked. Anyone can open it.
- **SCRIPTED**: chosen by the demo script. The 8 investors are accounts the script made, not real people,
  and their prices and sizes are fixed in `packages/demo/src/story.ts`.

## Why the bids must be sealed

In an open book, every investor sees every other bid and the issuer's demand curve before deciding their own,
so the price is set by whoever bids last, not by what the tranche is worth.

## The decision log

| # | What happened | Label | Transaction |
|---|---|---|---|
| 1 | Issuer opened round 5: 1,000 tTBILL, reserve 0.95 USDC, supply escrowed | TESTNET | [`7f52c9de…`](https://stellar.expert/explorer/testnet/tx/7f52c9debd20f7174d1f616e6c8a8eff9662bb6cca408ffcf4db5495287b5c42) |
| 2 | Issuer approved 8 investors | TESTNET | [`ffdf419d…`](https://stellar.expert/explorer/testnet/tx/ffdf419d2973cd28164d25f6528f5792cc59b89535904d43e66b73aecde811e2) |
| 3 | An unapproved wallet tried to bid | Simulated on testnet: refused `NotEligible (#1)` | none (simulation) |
| 4 | 8 sealed bids placed, each with a Groth16 proof that the bid is valid and its encryption honest | TESTNET | below |
| 5 | Investor A tried a second bid | Simulated on testnet: refused `DuplicateBid (#5)` | none (simulation) |
| 6 | A bid after close | Simulated on testnet: refused `RoundClosed (#2)` | none (simulation) |
| 7 | A cheating settler sent a real clearing proof with one allocation changed | TESTNET, **FAILED on the ledger**, `BadProof (#6)` | [`22dd89b7…`](https://stellar.expert/explorer/testnet/tx/22dd89b72011be02f2019cb2648a48f8a7be507e52e6587151a9da67470f8ad5) |
| 8 | The honest settler finalized: clearing price 0.99 USDC, proof made in 538 ms | TESTNET | [`e504fbf4…`](https://stellar.expert/explorer/testnet/tx/e504fbf4ddb55f1c79cd4932adfd436ffa34abb9264ec268e532dd4512f82c93) |
| 9 | Settled: issuer received 990 USDC, winners got tTBILL, change refunded | TESTNET | [`542a1f98…`](https://stellar.expert/explorer/testnet/tx/542a1f9887302728de2fee07c74d59c6be91b53b0c10a6ab314634160808e402) |
| 10 | The auditor opened bid D (0.99, 400) and matched it to its on-chain commitment | TESTNET (checked by the script) | |

Refusals 3, 5 and 6 are checked by simulating the call, so they cost nothing and leave no transaction. The
contract tests cover the same errors (`npm run test:rust`). The main book's auditor key stays private, so on the
site the [auditor page](https://tranche-pi.vercel.app/#/auditor) shows the same check on a public demo book
whose key is published on purpose: 8 of 8 bids decrypted and matched (LIVE). The cheat is the one refusal sent for real, so it
stays on testnet as a failed transaction.

## The 8 bids and the fills

Public on chain: the bid transaction, its commitment and its escrow (rounded up to 50 USDC). Sealed: price and
quantity, shown here from the script (SCRIPTED) and, for any bid, by the auditor.

| Investor | Bid tx (TESTNET) | Escrow, public | Price, sealed | Qty, sealed | Fill | Paid at 0.99 | Refunded |
|---|---|---:|---:|---:|---:|---:|---:|
| A | [`bcc18707…`](https://stellar.expert/explorer/testnet/tx/bcc187072818bb325c8d8b2a0f90d329b9cf62c64b734d9843a65583921bd07b) | 350 | 1.02 | 300 | **300** | 297.00 | 53.00 |
| B | [`6574670e…`](https://stellar.expert/explorer/testnet/tx/6574670ec8a57ad1f670f2f3d8ac585a3e7c32618ef7d80217ee8c91ef62fe70) | 300 | 1.01 | 250 | **250** | 247.50 | 52.50 |
| C | [`b1db8ed7…`](https://stellar.expert/explorer/testnet/tx/b1db8ed75bcacd4352b02b7ef133f1a949f077f784c9f56f7850a1c7d7a83c69) | 300 | 1.00 | 300 | **300** | 297.00 | 3.00 |
| D | [`0ca8ee31…`](https://stellar.expert/explorer/testnet/tx/0ca8ee31563bd6e987307f8f72026dfb2ffc36ccaabf2131862890d9822f3b3e) | 400 | 0.99 | 400 | **150** | 148.50 | 251.50 |
| E | [`cfd113b7…`](https://stellar.expert/explorer/testnet/tx/cfd113b7b1862906eab8f558c0fd96ad0c74e63424fb3c9540df56e78cb75947) | 200 | 0.98 | 200 | **0** | 0.00 | 200.00 |
| F | [`22202c9c…`](https://stellar.expert/explorer/testnet/tx/22202c9c5419caedcff2beb3e145b7eca7ea15bd57bdc4492330ad23e0664c4d) | 500 | 0.97 | 500 | **0** | 0.00 | 500.00 |
| G | [`06ac9711…`](https://stellar.expert/explorer/testnet/tx/06ac9711fb2aae5385430f1c8930b5fe90d7c95a82e0a136206ccbb7620492a8) | 100 | 0.96 | 100 | **0** | 0.00 | 100.00 |
| H | [`1d4f693d…`](https://stellar.expert/explorer/testnet/tx/1d4f693d59b890b2cf2c3cc9c97fe3a6f89b3fb3abcfff1917bd4a10a7de575f) | 300 | 0.95 | 300 | **0** | 0.00 | 300.00 |

The clearing rule: fill from the highest price down until 1,000 units are sold. A, B and C fill in full (850).
D, the marginal bid at 0.99, gets the remaining 150 of its 400. Everyone filled pays 0.99, not their own bid.
E to H pay nothing and get their escrow back. Total: 990 USDC to the issuer.

`npm run verify` checks this on chain (LIVE): round 5 is settled, the stored result equals the clearing rule
(0.99, 300/250/300/150/0/0/0/0), 8 commitments with no price in storage, 8 approved and the intruder not,
issuer received exactly 990, each investor paid exactly 0.99 per unit.
[Saved output](../evidence/verify-output.txt).

## A bid from a real wallet (Albedo)

This one is separate from round 5. On 22 December 2026 a bid was placed by hand on the live site with an **Albedo** wallet,
in round 3 of an issuer desk opened in the browser. It is not a Varial bid.

| What | On testnet |
|---|---|
| Bid transaction, succeeded | [`be08e910…`](https://stellar.expert/explorer/testnet/tx/be08e910170303adaa640511f70bb27e3a88e01bb61bb5c090a3cd6c73600e31) |
| Bidder, and the only signer | [`GACUESTN…JI2Y`](https://stellar.expert/explorer/testnet/account/GACUESTNA22VZYMVHL7DZKFKVHZXRIPU6VZIH2UKCXN23TFAEFF2JI2Y) |
| Book, same contract code and verifiers as the main book | [`CA7DWOSM…D3JY`](https://stellar.expert/explorer/testnet/contract/CA7DWOSM25CW35NEAIDOMMGQE2TCB5IFGRTNU223HNSHQO7IBEZFD3JY) |
| Stored for the bid | A commitment and a 200 USDC escrow. No price, no quantity |
| Network fee charged | 69.67 XLM (testnet) |

The chain records the signing key, not the name of the wallet app, so "Albedo" is our label. The account's history
fits a connected wallet: it signed its own USDC trustline, which the site's demo keys do together with the desk. This proves the bid
was signed and accepted. It makes no claim that round 3 was cleared or settled.

## Replay

If testnet's faucet is slow, the [Run page](https://tranche-pi.vercel.app/#/run?replay=1) offers a **verified
replay** of this round instead. It says "Replay, not live" on screen, sends nothing, and re-reads every recorded
transaction on Horizon (the cheat must still show as failed) plus the round's result from the contract: 7 checks
(`app/test/replay.test.ts`).

## Timing

| Run | Time | Label |
|---|---|---|
| This round, script on a server (2026-12-19) | 118 s | TESTNET |
| Fresh contracts and accounts, `npm run e2e -- --fresh` | 135 s, 10 of 10 checks | TESTNET, [output](../evidence/e2e-testnet-fresh.txt) |
| A judge's browser, [Run a round](https://tranche-pi.vercel.app/#/run) | 140 to 219 s over six measured runs | TESTNET, [decisions](decisions.md) |

The site says "2 min 20 s to 4 min", which matches the fastest and slowest measured browser runs.

## Limits

- Testnet only, unaudited. tTBILL and demo USDC are test assets this project issues itself.
- The investors are scripted. There are no users, pilots or partners yet.
- The settler can open every bid from the moment it is placed. It cannot change the result without the proof failing, but it can
  read the book. Hiding bids from the settler needs MPC or threshold decryption: not built.
- Escrow is public and shows an upper bound on price times quantity (rounded to 50 USDC).
- Balances, fills and payments are public token transfers. Tranche seals the book, not the holdings.
- Local trusted setup. Production needs a public ceremony.
- The auditor key for the demo book is published on purpose. A real auditor keeps the key offline.

Full list: [README, honest limits](../README.md#whats-unfinished--honest-limits) and the
[threat model](threat-model.md).
