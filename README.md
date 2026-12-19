# Tranche

[![CI](https://github.com/kaizen-builds/tranche/actions/workflows/ci.yml/badge.svg)](https://github.com/kaizen-builds/tranche/actions/workflows/ci.yml)
[![testnet](https://img.shields.io/badge/Stellar%20testnet-live-1d4ed8)](https://tranche-pi.vercel.app)
[![evidence](https://img.shields.io/badge/npm%20run%20verify-19%2F19%20checks-0f7b4f)](#check-it-yourself)
[![tests](https://img.shields.io/badge/tests-82%20passing-0f7b4f)](#tests)
[![proofs](https://img.shields.io/badge/Groth16-Circom%202%20%C2%B7%20BN254-14342b)](#how-it-works)

**Sell a slice of a tokenized asset to many approved investors at one fair price, without anyone seeing
the book.** Bids are sealed. A zero-knowledge proof sets one clearing price and splits the tranche
across several winners. Losing bids are never published. Payment and delivery settle on Stellar, and an
auditor can still open and check every bid.

**Who it's for:** an issuer, or the placement desk working for one, selling a tranche of a tokenized
fund, T-bill or debt issue to a short list of approved investors. See the
[market page](https://tranche-pi.vercel.app/#/market) for the buyer, sourced Stellar RWA numbers and an
honest view of what we haven't proven yet.

| | |
|---|---|
| Live app (Stellar testnet) | **https://tranche-pi.vercel.app** |
| One click, no wallet | [Run a whole round for me](https://tranche-pi.vercel.app/#/run): 2½ to 3½ minutes in your browser (148 s and 200 s on two measured runs), 10 checks |
| Latest round on testnet | [Round 5, public view](https://tranche-pi.vercel.app/#/round/CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574/5) |
| Check it from a terminal | `npm install && npm run verify` (read-only, 19 checks against testnet) |
| Code | [contracts](contracts/) · [circuits](circuits/) · [settler](settler/) · [app](app/) · [threat model](docs/threat-model.md) · [design log](docs/decisions.md) |

![The judge run in the browser](docs/img/run.png)

## For judges

| Where | What you see |
|---|---|
| [Run a whole round for me](https://tranche-pi.vercel.app/#/run) | Your browser runs the whole story on testnet: fresh accounts from friendbot, a fresh book deployed from the wasm already on testnet, 8 investors' bids sealed with Groth16 proofs made in the page, an unapproved wallet's bid refused, a second bid refused, a late bid refused, **a cheating settler's transaction refused on the ledger**, then the real clearing proof, settlement and checks. Every step links to stellar.expert. |
| [Public round](https://tranche-pi.vercel.app/#/round) | Everything the chain shows about a round: commitments, rounded escrows, the clearing price and fills. No bid prices. |
| [Auditor](https://tranche-pi.vercel.app/#/auditor) | Works with no setup: it opens a public demo book whose auditor key is published on purpose, decrypts all 8 bids and matches each to its on-chain commitment. After a judge run it opens that run's book instead. Each key opens only its own book; the main book's key stays private. Rounds older than RPC's 7-day event window are read from Horizon. |
| [Issuer](https://tranche-pi.vercel.app/#/issuer) / [Investor](https://tranche-pi.vercel.app/#/invest) | Your own desk on testnet: open a round, approve investors (demo keys or your Varial (formerly Freighter), xBull or Albedo wallet), bid sealed, then run the settler and settle. |

The site is static and holds no keys. Every key is generated in your browser, for testnet only.

| The result | The auditor |
|---|---|
| ![Result card: 10 of 10 checks](docs/img/verdict.png) | ![Auditor view: every bid decrypted and matched](docs/img/auditor.png) |

## Check it yourself

From a clean clone (Node ≥ 22.12, nothing else):

```bash
git clone https://github.com/kaizen-builds/tranche && cd tranche
npm install
npm run verify        # read-only: re-checks the testnet deployment and round 5 (19 checks)
npm run test:tamper   # a real Groth16 proof verifies on testnet; one flipped public input is rejected
npm run e2e -- --fresh  # the whole story on testnet with fresh contracts, about 2 minutes (needs only friendbot)
```

Latest `npm run verify` on testnet: **19 checks passed, 0 failed**. Saved outputs, with date and commit: [evidence/verify-output.txt](evidence/verify-output.txt) and a fresh end-to-end run, [evidence/e2e-testnet-fresh.txt](evidence/e2e-testnet-fresh.txt) (10/10 checks in 135 s, every tx linked).

## Tests

`npm test` runs 79 tests, and CI runs them on every push plus `npm run verify` against testnet:

| Suite | Count | What |
|---|---|---|
| TypeScript (`npm run test:js`) | 39 | clearing rule vs shared vectors, commitments, encryption round trips, witness builders, event paging, the Horizon fallback, form checks |
| Circuits (`npm run test:circuits`) | 10 | valid bids prove; invalid bids, wrong ciphertexts, wrong keys, tampered clearing and skipped tie order can't be proven |
| Rust (`npm run test:rust`) | 33 | contract rules (eligibility, close, duplicate, full, refunds, claim, cancel, TTL), public-input wiring, real proofs on the verifier |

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
  1 ≤ qty ≤ supply and price × qty ≤ escrow, **and that the two ciphertexts posted with it encrypt
  exactly that bid to the settler's and the auditor's keys** (Baby Jubjub ECDH + Poseidon keystream,
  checked inside the circuit). So every accepted bid can be opened by the settler and the auditor.
  Both ciphertexts go into the `BidSealed` event.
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
| `tranche_book` | [`CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574`](https://stellar.expert/explorer/testnet/contract/CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574) |
| `verifier_bid` | [`CCL3IOPF4LFAMJ6ZY4JE2FXRPUOMTV67HSELMVQ5AUJFZGOK2JZFPZUO`](https://stellar.expert/explorer/testnet/contract/CCL3IOPF4LFAMJ6ZY4JE2FXRPUOMTV67HSELMVQ5AUJFZGOK2JZFPZUO) |
| `verifier_clear` | [`CBMACGUUKZZ2ZIK4PPLTUZAXT3UOUHJSJFXFKG2CK55VAK7PJ6O3DFVH`](https://stellar.expert/explorer/testnet/contract/CBMACGUUKZZ2ZIK4PPLTUZAXT3UOUHJSJFXFKG2CK55VAK7PJ6O3DFVH) |
| `usdc` | [`CAR4RRFKZEPDHHOC7LVAKB73LO7GCXXLUDXSCAXK3L6J5WFVRDTPDTQI`](https://stellar.expert/explorer/testnet/contract/CAR4RRFKZEPDHHOC7LVAKB73LO7GCXXLUDXSCAXK3L6J5WFVRDTPDTQI) |
| `tTBILL` | [`CACUQ7SFD2I3XNS36V75KPL6J4QWR4GHIWBPHJCFVLWOF642YF3KYHUT`](https://stellar.expert/explorer/testnet/contract/CACUQ7SFD2I3XNS36V75KPL6J4QWR4GHIWBPHJCFVLWOF642YF3KYHUT) |

Latest ZK story round (round 5, 118 s end to end, 10 of 10 checks):

| Step | Tx |
|---|---|
| create_round | [`7f52c9debd20f717…`](https://stellar.expert/explorer/testnet/tx/7f52c9debd20f7174d1f616e6c8a8eff9662bb6cca408ffcf4db5495287b5c42) |
| set_eligible | [`ffdf419d2973cd28…`](https://stellar.expert/explorer/testnet/tx/ffdf419d2973cd28164d25f6528f5792cc59b89535904d43e66b73aecde811e2) |
| submit_bid (first of 8) | [`bcc187072818bb32…`](https://stellar.expert/explorer/testnet/tx/bcc187072818bb325c8d8b2a0f90d329b9cf62c64b734d9843a65583921bd07b) |
| **finalize with a tampered allocation (FAILED on purpose)** | [`22dd89b72011be02…`](https://stellar.expert/explorer/testnet/tx/22dd89b72011be02f2019cb2648a48f8a7be507e52e6587151a9da67470f8ad5) |
| finalize (real proof, real allocation) | [`e504fbf4ddb55f1c…`](https://stellar.expert/explorer/testnet/tx/e504fbf4ddb55f1c79cd4932adfd436ffa34abb9264ec268e532dd4512f82c93) |
| settle | [`542a1f9887302728…`](https://stellar.expert/explorer/testnet/tx/542a1f9887302728de2fee07c74d59c6be91b53b0c10a6ab314634160808e402) |

## Measured (testnet, latest ZK run)

| Call | CPU instructions (of 100M) | Fee |
|---|---|---|
| `create_round` | 1,966,893 | 0.2803 XLM |
| `set_eligible` | 1,500,091 | 0.5077 XLM |
| `submit_bid` | 36,102,418 | 0.2660 XLM |
| `finalize` | 39,555,728 | 0.1636 XLM |
| `settle` | 6,333,129 | 0.0448 XLM |

`submit_bid` verifies a Groth16 proof with 20 public inputs (the bid, both keys and both
ciphertexts). `finalize` verifies one with 28.

Proving (Node, snarkjs): bid proof about 0.9 s, all bids in parallel (8 investors plus the unapproved wallet's) 6.4 s, clearing proof about
0.6 s. Circuits: `bid_validity` has 8,433 constraints (compiled with `--O2`) and `clear` has 9,264.
Whole story: 118 s on the canonical book, 131 s with every contract deployed fresh (`--fresh`).
In the browser: the whole judge run took 148 s in our headless Chromium run and 200 s in an independent tester's run, both 10 of 10 checks, with every bid proof made in the tab. Most of the spread is testnet latency (about 20 transactions, one after another where they must be) and proving speed on the machine.

## How to run

Prerequisites: Node ≥ 22.12. That's all for running and checking: built circuits (wasm, zkeys,
verification keys) are committed, and the contract wasm is already on testnet. To rebuild contracts:
Rust with the `wasm32v1-none` target and Stellar CLI 30.0.1. To rebuild circuits: circom 2.2.x.

```bash
npm install
npm run verify                  # read-only evidence check (19 checks)
npm run e2e -- --fresh          # the story on testnet, ZK mode, fresh contracts (needs only friendbot)
npm run e2e:reveal -- --fresh   # reveal-mode fallback
npm test                        # TS + Rust + circuit tests (Rust needs cargo)
TRANCHE_NETWORK=local npm run e2e   # against `stellar container start local --limits testnet`
```

Plain `npm run e2e` runs on the canonical book when its demo keys (`.env.testnet`, never committed)
are present, and otherwise deploys fresh contracts. Env var names are in [.env.example](.env.example).

## What's unfinished / honest limits

- In the browser desk, the settler and auditor keys live in the same localStorage as the issuer's, so
  one person can try every role. In production they are separate parties.
- Testnet only and unaudited. tTBILL and demo USDC are test assets that this project issues itself.
- **KYC is manual:** the issuer approves addresses by hand after its own off-chain checks. The allowlist
  sits behind `is_eligible`, so an identity registry or a KYC partner can replace it. Not built yet.
- **No users yet:** no pilots, interviews or letters. The market page says so.
- **The settler sees the bid openings** after close. It can't change the result (the clearing proof
  binds it), and verifiable encryption guarantees it can open every accepted bid. Hiding bids from
  the settler too needs MPC or threshold decryption; that is future work.
- **Settler liveness:** if the settler never finalizes, `cancel_expired` refunds everyone after
  `settle_by`, but the round doesn't clear.
- **Auditor keys on the site are demo grade:** the judge run's throwaway key is saved in your
  browser's localStorage with the run, and the public demo book's key is published on purpose
  (`deployments/runs/testnet-audit-demo.json`). Neither opens the main book. A real auditor keeps the
  key offline.
- **The encryption scheme** (Baby Jubjub ECDH + Poseidon keystream) is the standard in-circuit pattern
  but hasn't been reviewed externally. See [docs/threat-model.md](docs/threat-model.md).
- Local trusted setup ([circuits/setup.sh](circuits/setup.sh)). **Production needs a public ceremony.**
- The escrow amount reveals an upper bound on price × qty (escrow is rounded up to 50 USDC buckets).
- N = 8 slots, fixed. Bids are submitted one by one (each takes the next slot).

## Credits and licenses

Tranche's own code is [Apache-2.0](LICENSE). It builds on circomlib, circomlibjs and snarkjs
(GPL-3.0; so the compiled circuits and the built web app are distributed under GPL-3.0 terms),
OpenZeppelin Contracts for Stellar (MIT, `tTBILL`), and SDF's `soroban-sdk` and `soroban-poseidon`
(Apache-2.0). Details in [NOTICE](NOTICE). The Groth16 verifier is an independent implementation
following the structure of Nethermind's stellar-private-payments verifier and snarkjs' verifier
template; no code was copied. Design notes and deviations from the build brief:
[docs/decisions.md](docs/decisions.md). Submission notes: [docs/submission.md](docs/submission.md).
