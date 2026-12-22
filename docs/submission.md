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
- [ ] One bid placed with a real Varial (formerly Freighter) wallet. Steps below. Hash: none yet
- [ ] Demo video, 2 min 40 s: [docs/video-script.md](video-script.md)
- [ ] DoraHacks page: copy below

## The real wallet bid (about 10 minutes, on a computer)

Our test machine used a stand-in for the wallet, so this one needs a person. Testnet only. Use a new wallet
account with nothing in it, and never share its recovery phrase.

1. Install the Varial extension from the store page the site links to. In its settings, choose Network, then **Test Net**. If it says the account is not funded, press its Friendbot button.
2. Copy your address from Varial. It starts with G.
3. Open https://tranche-pi.vercel.app/#/issuer and press **Set up my desk**. Wait for it to finish.
4. Under "Open a round", set the bidding window to **30** minutes and press **Open round**.
5. Under "Approve investors", paste your address and press **Approve**.
6. Open the Investor page in the same browser. Press **Connect a wallet**, choose **Varial**, and approve in the popup.
7. "Approved for round" should say yes. Press **get 1,000 demo USDC** and approve in the popup.
8. Leave the price at 1.00 and the quantity at 200. Press **Seal and submit** and approve in the popup. The popup may show a network fee of about 70 XLM. That is free testnet XLM.
9. A receipt appears with a transaction link. Copy that link. That is the hash.

Before it goes in the README it is checked: the transaction succeeded, it calls `submit_bid`, and its signer is the
wallet address, not a key made by the site.

## DoraHacks copy

**Name**

Tranche

**One line**

Sealed bids, one fair price, many winners. Tranche sells a slice of a tokenized asset to many approved investors on Stellar, and a zero-knowledge proof shows the split followed the rule.

**Links**

- Live app: https://tranche-pi.vercel.app
- Repo: https://github.com/kaizen-builds/tranche
- Evidence, one page: https://github.com/kaizen-builds/tranche/blob/main/docs/evidence.md
- Demo video: add the link once it is recorded, or leave this line out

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
- 99 tests: 56 TypeScript, 10 circuit, 33 Rust

## What is different

Most sealed auctions pick one winner for a fixed lot. A tranche has many buyers. In Tranche a bid is a price and a quantity, several bidders win, they all pay one price, and the split at the margin follows a fixed rule. The proof covers the price and every fill, not only who won.

## Who it is for

Issuers of tokenized funds, T-bills and debt, and the placement desks that sell for them to a short list of approved investors.

## How it is built

Soroban contracts in Rust, Circom 2 circuits with Groth16 proofs on BN254 checked by the contract, OpenZeppelin's Stellar token for the asset, and Stellar Wallets Kit. Each bid also proves that its encrypted copies for the settler and the auditor hold exactly that bid, so nobody can post a bid the auditor can't open. The contract builds all 28 public inputs of the clearing proof from its own storage, so the settler can't choose them.

## What is not done

- Testnet only and not audited. The asset and the USDC are test tokens we issue.
- The settler sees the bids after close. It can't change the result without the proof failing, as long as the trusted setup was honest.
- The trusted setup is local. Production needs a public ceremony.
- Payments, fills and holdings are public. Only the bids are private.
- KYC is off-chain: the issuer approves addresses by hand.
- 8 bids per round.
- No users or pilots yet. The investors in the demo are scripted.

---
