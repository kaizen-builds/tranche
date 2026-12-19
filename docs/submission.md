# Submission kit

Everything needed for the DoraHacks page and the demo video. Numbers here match the README and the
latest testnet run (round 5 on the canonical book).

## Checklist

- [x] Public repo, CI green, 82 tests
- [x] Live app on testnet: https://tranche-pi.vercel.app
- [x] `npm run verify`: 19/19 against testnet
- [x] Judge run in the browser: 10 checks, every step linked to stellar.expert
- [x] Screenshots in `docs/img/` (used in the README)
- [x] LICENSE, NOTICE, threat model, design log
- [ ] Demo video, under 3 minutes (script below)
- [ ] DoraHacks page (copy below)
- [ ] One bid placed with a real Varial (formerly Freighter) wallet on the Investor page
- [ ] A real interview quote or pilot letter for the market page, if one exists. Do not invent one.

## Demo video script (about 2 min 45 s)

Record the browser at 1280 × 800. Start the run before recording, or cut the waiting.

| Time | Screen | Say |
|---|---|---|
| 0:00 | Home page hero | "Tranche lets an issuer sell a slice of a tokenized asset to many approved investors at one fair price, without anyone seeing the book." |
| 0:15 | Market page, problem section | "Today a bookrunner sees every order by phone and email. Investors shade their price, and losers can't check the allocation." |
| 0:30 | Run page, press Start | "This runs a whole round on Stellar testnet from this tab. No wallet, no server keys." |
| 0:45 | Bids sealing, slots locking | "Eight investors seal their bids. Each proof shows the bid is valid and that its encrypted copy for the settler and auditor is honest." |
| 1:05 | Log: unapproved, duplicate, late bid refused | "An unapproved wallet, a second bid and a late bid are all refused by the contract." |
| 1:20 | Log: cheat transaction FAILED, open the link | "Here the settler cheats: it sends the real proof with one unit moved. The proof no longer matches, so the contract refuses it. This failed transaction is on testnet." |
| 1:40 | Price card and filled slots | "The honest proof clears at 0.99. A, B and C fill in full, D gets a partial 150. Everyone pays 0.99. The issuer gets 990 USDC." |
| 2:00 | Result card, 10 of 10 | "Ten independent checks, all linked." |
| 2:10 | Auditor page, Decrypt and check | "The auditor opens every bid and each one matches its on-chain commitment. The public never sees a losing bid." |
| 2:30 | Public round page | "This is what everyone else sees: commitments, escrows, one price, the fills." |
| 2:40 | Repo README | "Contracts, circuits and tests are open. Run `npm run verify` to check it all against testnet." |

## DoraHacks copy

**Name:** Tranche

**One line:** Sealed book-building for tokenized assets on Stellar: one uniform clearing price for every
winner, no individual bid price published, checked on-chain with a zero-knowledge proof.

**Description:**

Tranche helps an issuer, or the placement desk working for one, sell a tranche of a tokenized fund,
T-bill or debt issue to a short list of approved investors.

The problem: in a normal book-build every order goes to the bookrunner. Whoever runs the book sees every
price and size. Investors shade their bids, the issuer raises less, and losing investors can't check
that allocation was fair.

How Tranche works:

- The issuer escrows the asset in a Soroban contract and approves investors.
- Each investor seals a bid in the browser: a Poseidon commitment, an escrow rounded up to 50 USDC, and
  a Groth16 proof that the bid is valid and that its encrypted copies for the settler and auditor
  hold exactly that bid (verifiable encryption).
- After close, the settler proves the clearing: one uniform price, full fills above it, an ordered
  partial fill at it. The contract rebuilds all 28 public inputs from its own storage and verifies the
  proof on-chain.
- Settlement delivers the asset to winners, pays the issuer, and refunds escrow change. Losing bids are
  never published. An auditor can decrypt and check every bid.

What a judge can check in a few minutes: the live app runs a full round on testnet from the browser,
with 10 checks including a cheating settler's transaction that fails on the ledger. `npm run verify`
re-checks the canonical deployment (19 checks).

Built with Soroban (soroban-sdk 30), Circom 2 and snarkjs (Groth16 on BN254, BN254 host functions),
OpenZeppelin Contracts for Stellar, Stellar Wallets Kit.

Honest limits: testnet only and unaudited, 8 slots per round, the settler sees openings after close,
local trusted setup, manual KYC, no users yet.

**Links:** live app https://tranche-pi.vercel.app · repo https://github.com/kaizen-builds/tranche ·
contract `CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574` on testnet.
