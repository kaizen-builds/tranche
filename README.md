# Tranche

[![CI](https://github.com/kaizen-builds/tranche/actions/workflows/ci.yml/badge.svg)](https://github.com/kaizen-builds/tranche/actions/workflows/ci.yml)
[![testnet](https://img.shields.io/badge/Stellar%20testnet-live-1d4ed8)](https://tranche-pi.vercel.app)
[![evidence](https://img.shields.io/badge/npm%20run%20verify-19%2F19%20checks-0f7b4f)](#check-it-yourself)
[![proofs](https://img.shields.io/badge/Groth16-Circom%202%20%C2%B7%20BN254-14342b)](#how-it-works)

**Confidential book-building for tokenized real-world assets on Stellar.** An issuer sells one tranche of an
asset to up to 8 approved investors. Bids are sealed. A zero-knowledge proof sets **one fair clearing price**
and **splits the tranche across several winners**. Losing bids are never revealed. Payment and delivery
settle on-chain, and an auditor can still check every bid.

**Live app (Stellar testnet): https://tranche-pi.vercel.app**

## For judges: 2 minutes, no wallet

| Where | What you see |
|---|---|
| [Run a whole round for me](https://tranche-pi.vercel.app/#/run) | Your browser runs the whole story on testnet. It creates fresh accounts with friendbot, deploys a fresh book from the wasm already on testnet, seals 8 bids (each with a Groth16 proof made in the page), refuses one unapproved wallet, proves the clearing, settles, and runs 8 checks. Every step links to stellar.expert. |
| [Public round](https://tranche-pi.vercel.app/#/round/CCD5V7LTPGIZIUHUYV7TMTBJCP7BFAUEMUM5F4ZI5ASLRHLNIECQVKAV/2) | Everything the chain shows about a round: commitments, rounded escrows, the clearing price and fills. No prices. |
| Auditor | The judge run links here with its throwaway auditor key. It decrypts every bid and matches each one to its on-chain commitment. |
| [Issuer](https://tranche-pi.vercel.app/#/issuer) / [Investor](https://tranche-pi.vercel.app/#/invest) | Your own desk on testnet: open a round, approve investors (demo keys or your Varial / xBull / Albedo wallet), bid sealed, then run the settler and settle. |

The site is static and holds no keys. Every key is generated in your browser, for testnet only
(see [docs/decisions.md](docs/decisions.md)).

## Check it yourself

```bash
npm install
npm run verify        # re-checks the testnet deployment and the latest story round (read-only)
npm run test:tamper   # a real Groth16 proof verifies on testnet; one flipped public input is rejected
npm run e2e           # runs the whole story on testnet in ZK mode (~2 min, fresh accounts via friendbot)
```

Latest `npm run verify` on testnet: **19 checks passed, 0 failed**.

## The story (what `npm run e2e` does)

"Lagoon Treasury Fund" sells 1,000 `tTBILL` at a reserve of 0.95 USDC. 8 approved investors bid, and one
unapproved wallet is refused.

| Bidder | Price | Qty | Allocation |
|---|---|---|---|
| A | 1.02 | 300 | 300 |
| B | 1.01 | 250 | 250 |
| C | 1.00 | 300 | 300 |
| D | 0.99 | 400 | **150** (marginal, partial fill) |
| E–H | 0.98–0.95 | | 0 |

Everyone filled pays **0.99**, and the issuer receives **990 USDC**. On-chain you can see the commitments,
the clearing price and the allocations. No individual price is ever on-chain, not even a winner's. The
auditor decrypts bid D with the auditor key and checks it against its on-chain commitment.

## What only Tranche does

| A typical sealed-bid auction | Tranche |
|---|---|
| One winner takes the whole lot | Many winners share the tranche |
| Winner pays their own bid, or the second price | Everyone filled pays one uniform clearing price |
| All or nothing | The marginal bid gets a deterministic partial fill |
| Built for trading or OTC | Built for primary issuance: allowlist, auditor view, on-chain settlement |
| Bids are often revealed after close | Losing bids are never revealed; a ZK proof shows the price and fills are right |

## How it works

- **Commitment:** `C = Poseidon(price, qty, salt, addr_field, round_id)` (BN254, circomlib parameters).
  The contract derives `addr_field` from the authenticated bidder, so a commitment can't be replayed by
  another account.
- **Bid:** the investor proves with `bid_validity.circom` that C opens to a bid with price ≥ reserve,
  1 ≤ qty ≤ supply and price × qty ≤ escrow. The opening is encrypted (libsodium sealed box) to the
  settler and to the auditor; both ciphertexts go into the `BidSealed` event.
- **Clearing rule** (implemented three times, in [TS](packages/clearing/src/index.ts),
  [Rust](contracts/tranche_book/src/clearing.rs) and [Circom](circuits/clear.circom), and checked
  against the same [vectors](vectors/clearing.json)): p* is the highest bid price at which demand reaches
  supply. Bids above p* are filled in full and bids below get nothing. Bids at p* share the remainder in
  slot (submission) order. If demand ≤ supply, everyone is filled at the lowest valid price.
- **Finalize:** the settler proves `clear.circom`. The contract builds all 28 public inputs from its own
  storage (commitments, active slots, supply, reserve) plus the claimed (p*, alloc) and verifies the proof.
- **Settle:** tTBILL goes to the winners, p* × alloc to the issuer, and escrow change back to every
  bidder. Unsold supply returns to the issuer. A `claim` fallback handles failed pushes, and
  `cancel_expired` refunds everyone if nobody finalizes.
- **Reveal mode** is the fallback: openings are revealed on-chain after close and the contract clears.

## On testnet now

| Contract | ID |
|---|---|
| `tranche_book` | [`CCD5V7LTPGIZIUHUYV7TMTBJCP7BFAUEMUM5F4ZI5ASLRHLNIECQVKAV`](https://stellar.expert/explorer/testnet/contract/CCD5V7LTPGIZIUHUYV7TMTBJCP7BFAUEMUM5F4ZI5ASLRHLNIECQVKAV) |
| `verifier_bid` | [`CDOM6ZQORY7A3NR7ZPIEKZGY7S7VGJRU4KKIBQCZGDU4DL5AVH4TVD4B`](https://stellar.expert/explorer/testnet/contract/CDOM6ZQORY7A3NR7ZPIEKZGY7S7VGJRU4KKIBQCZGDU4DL5AVH4TVD4B) |
| `verifier_clear` | [`CBGOM5ZFYKOFQBZ4YZKRI4KZJ6J6SKBGI6BTNZ5PVXZHPKVA5XPMPASZ`](https://stellar.expert/explorer/testnet/contract/CBGOM5ZFYKOFQBZ4YZKRI4KZJ6J6SKBGI6BTNZ5PVXZHPKVA5XPMPASZ) |
| `usdc` | [`CAR4RRFKZEPDHHOC7LVAKB73LO7GCXXLUDXSCAXK3L6J5WFVRDTPDTQI`](https://stellar.expert/explorer/testnet/contract/CAR4RRFKZEPDHHOC7LVAKB73LO7GCXXLUDXSCAXK3L6J5WFVRDTPDTQI) |
| `tTBILL` | [`CBJCXHGSASSNRFPBPAZFSWHHMOFVPLZ35NCT6S3UNTN4DWE5BASSE3JL`](https://stellar.expert/explorer/testnet/contract/CBJCXHGSASSNRFPBPAZFSWHHMOFVPLZ35NCT6S3UNTN4DWE5BASSE3JL) |

Latest ZK story round (round 2, 116 s end to end):

| Step | Tx |
|---|---|
| create_round | [`84565cacdfa45e27…`](https://stellar.expert/explorer/testnet/tx/84565cacdfa45e275a1c0b7863dbac07411fb849ce0fb549b42a78ef30f554fb) |
| set_eligible | [`2cb82ddb8a298527…`](https://stellar.expert/explorer/testnet/tx/2cb82ddb8a298527e88ab6e3846d2808ebf0c4c7b7faf37ab6cb464224c2d68f) |
| submit_bid | [`7d45595a7b897658…`](https://stellar.expert/explorer/testnet/tx/7d45595a7b897658e841b30950bf2089b9c4e1504105594a3362fa2013c7a853) |
| finalize | [`1eaa60e7c76ea734…`](https://stellar.expert/explorer/testnet/tx/1eaa60e7c76ea734259c3526a2800a54bdb3ea940adc7f92272d39ed707cd5cb) |
| settle | [`b73ac4c28e26c3dd…`](https://stellar.expert/explorer/testnet/tx/b73ac4c28e26c3ddabcbd9fd5f67cd48bdd14c985186fe01c788b3187ed1f21e) |

## Measured (testnet, latest ZK run)

| Call | CPU instructions (of 100M) | Fee |
|---|---|---|
| `create_round` | 1,957,006 | 0.2771 XLM |
| `set_eligible` | 1,499,793 | 0.5019 XLM |
| `submit_bid` | 30,813,322 | 0.2627 XLM |
| `finalize` | 39,537,972 | 0.1616 XLM |
| `settle` | 6,329,549 | 0.0443 XLM |

Settler clearing proof (Node, snarkjs): 865 ms. Bid proof (Node): about 0.3 s. In the browser (headless Chromium, judge run on Dec 19): clearing proof 640 ms, and the whole judge run took 175 s with 8 of 8 checks passing.
Circuits: `bid_validity` has 1,259 constraints and `clear` has 9,264.

## How to run

Prerequisites: Node ≥ 22.12. To rebuild contracts: Rust with the `wasm32v1-none` target and Stellar CLI
30.0.1. To rebuild circuits: circom 2.2.x. Built wasm, zkeys and verification keys are committed, so
neither is needed just to run the demo.

```bash
npm install
npm run e2e                     # the story on testnet, ZK mode (needs only friendbot)
npm run e2e -- --fresh          # same, deploying a fresh set of contracts first
npm run e2e:reveal              # reveal-mode fallback
npm test                        # TS + Rust + circuit tests
TRANCHE_NETWORK=local npm run e2e   # against `stellar container start local --limits testnet`
```

`npm run e2e` uses the canonical deployment when `.env.testnet` (demo keys) is present, and otherwise
deploys fresh contracts. Env var names are in [.env.example](.env.example); `npm run deploy` generates them.

## What's unfinished / honest limits

- In the browser desk, the settler and auditor keys live in the same localStorage as the issuer's, so
  one person can try every role. In production they are separate parties.
- Testnet only and unaudited. tTBILL and demo USDC are test assets that this project issues itself.
- The allowlist is not real KYC (it sits behind `is_eligible`, so an identity registry can replace it).
- **The settler sees the bid openings**. Hiding bids from the settler needs
  MPC; that is future work.
- In ZK mode, a bidder who encrypts a wrong opening blocks proving. That round then ends via
  `cancel_expired` with full refunds. Verifiable encryption would fix this.
- Local trusted setup ([circuits/setup.sh](circuits/setup.sh)). **Production needs a public ceremony.**
- The escrow amount reveals an upper bound on price × qty (escrow is rounded up to 50 USDC buckets).
- N = 8 slots, fixed. Bids are submitted one by one (each takes the next slot).

## Credits and licenses

Apache-2.0. circomlib (Poseidon, comparators), snarkjs, OpenZeppelin Contracts for Stellar (`tTBILL`),
SDF's `soroban-poseidon`. The Groth16 verifier is an independent implementation following the structure
of Nethermind's stellar-private-payments verifier and snarkjs' verifier template. Design notes and
deviations from the build brief: [docs/decisions.md](docs/decisions.md).
