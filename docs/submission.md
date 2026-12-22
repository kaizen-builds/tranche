# Submission kit

Everything for the DoraHacks page. Numbers here match the README and round 5 on the main testnet book.
Deadline: 29 December 2026, 20:00 UTC. Aim for 17:00 UTC.

## Checklist

- [x] Public repo, CI green, 99 tests (56 TypeScript, 10 circuit, 33 Rust)
- [x] Live app on testnet: https://tranche-pi.vercel.app
- [x] `npm run verify`: 19 of 19 against testnet
- [x] Judge run in the browser: 10 checks, every transaction linked to stellar.expert
- [x] Screenshots in `docs/img/` (used in the README)
- [x] LICENSE, NOTICE, threat model, design log
- [x] One sealed bid placed with a real wallet, Albedo: [`be08e910…`](https://stellar.expert/explorer/testnet/tx/be08e910170303adaa640511f70bb27e3a88e01bb61bb5c090a3cd6c73600e31)
- [ ] The real Varial (formerly Freighter) extension: not tested. The copy below does not claim it
- [ ] Demo video, 2 min 40 s: [docs/video-script.md](video-script.md)
- [ ] DoraHacks page: copy below

## The real wallet bid: Albedo

Placed by hand on the live site on 22 December 2026, 13:39 UTC, with an **Albedo** wallet. It is not a Varial bid.
What was checked on testnet is in [docs/evidence.md](evidence.md#a-bid-from-a-real-wallet-albedo).

## Submitting, step by step

1. On the DoraHacks page for Stellar Hacks: Full Orbit, start a new submission.
2. Name, one line, links and tags: copy them from below.
3. Logo: `docs/img/logo-dorahacks.png` (480 × 480).
4. Description: paste everything between the two lines.
5. Images, if it asks: `docs/img/home.png`, `docs/img/round.png`, `docs/img/run.png`, `docs/img/verdict.png`, `docs/img/auditor.png`.
6. Video: add the link if you have one. The build brief says it is optional.
7. Open the submitted page in a private window and click every link once.

If the form asks for something that is not here, don't guess a claim. Check the README first.

## DoraHacks copy

**Name**

Tranche

**One line**

Sealed bids, one fair price, many winners. Tranche sells a slice of a tokenized asset to many approved investors on Stellar, and a zero-knowledge proof shows the split followed the rule.

**Links**

- Live app: https://tranche-pi.vercel.app
- Repo: https://github.com/kaizen-builds/tranche
- Evidence, one page: https://github.com/kaizen-builds/tranche/blob/main/docs/evidence.md

**Tags**

Stellar, Soroban, RWA, zero-knowledge, Groth16, auctions

**Description** (paste everything between the lines)

---

## The problem

When an issuer sells a new slice of a tokenized fund, T-bill or bond, many investors want a piece, each at a different price and size. Today one desk collects every order by phone and email. It sees the whole book, and it decides by hand who gets what. Investors bid lower than they would pay, and the ones who miss out can't check that the split was fair.

## What Tranche does

Approved investors each send a sealed bid: a price and a quantity. When bidding closes, one rule decides everything. Every winner pays the same clearing price, set where demand meets supply, and the last bid in gets a partial fill. A zero-knowledge proof shows the contract that the rule was followed. Then the contract pays the issuer, delivers the asset and returns the change. An auditor can open every bid.

## Try it in 4 minutes, no wallet

Open https://tranche-pi.vercel.app and press "Run a whole round for me". Your browser runs a real round on Stellar testnet: 8 sealed bids, three refused bids, a cheating settler whose transaction fails on the ledger, then the real proof, settlement and 10 checks. It takes 2 min 20 s to 4 min. If testnet is slow, a clearly labelled replay is offered instead.

From a terminal: `npm install && npm run verify` runs 19 read-only checks against testnet.

## The proof

- Main contract on testnet: `CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574`
- Cheating settler refused (this transaction is meant to be failed): https://stellar.expert/explorer/testnet/tx/22dd89b72011be02f2019cb2648a48f8a7be507e52e6587151a9da67470f8ad5
- Honest clearing proof accepted: https://stellar.expert/explorer/testnet/tx/e504fbf4ddb55f1c79cd4932adfd436ffa34abb9264ec268e532dd4512f82c93
- Settlement: https://stellar.expert/explorer/testnet/tx/542a1f9887302728de2fee07c74d59c6be91b53b0c10a6ab314634160808e402
- A sealed bid signed by hand with a real Albedo wallet on the live site: https://stellar.expert/explorer/testnet/tx/be08e910170303adaa640511f70bb27e3a88e01bb61bb5c090a3cd6c73600e31
- 99 tests: 56 TypeScript, 10 circuit, 33 Rust

## What is different

Most sealed auctions pick one winner for a fixed lot. A tranche has many buyers. In Tranche a bid is a price and a quantity, several bidders win, they all pay one price, and the split at the margin follows a fixed rule. The proof covers the price and every fill, not only who won.

## Who it is for

Issuers of tokenized funds, T-bills and debt, and the placement desks that sell for them to a short list of approved investors.

## How it is built

Soroban contracts in Rust, Circom 2 circuits with Groth16 proofs on BN254 checked by the contract, OpenZeppelin's Stellar token for the asset, and Stellar Wallets Kit. Each bid also proves that its encrypted copies for the settler and the auditor hold exactly that bid, so nobody can post a bid the auditor can't open. For the clearing proof, the contract fills in the round, the supply, the reserve and every commitment from its own storage. The settler supplies only the price and the fills, and the proof must show they follow the rule.

## What is not done

- Testnet only and not audited. The asset and the USDC are test tokens we issue.
- The settler can open every bid from the moment it is placed. It can't change the result without the proof failing, as long as the trusted setup was honest.
- The trusted setup is local. Production needs a public ceremony.
- Payments, fills and holdings are public. Only the bids are private.
- KYC is off-chain: the issuer approves addresses by hand.
- 8 bids per round.
- No users or pilots yet. The investors in the demo are scripted.
- One real wallet has been tested by hand, Albedo. Varial and xBull are offered but not tested with the real wallets.

---
