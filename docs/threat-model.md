# Threat model

What Tranche hides, from whom, what it proves, and what it still trusts. Everything here refers to
Zk mode (the default). Reveal mode is a fallback that publishes every opening after close.

## Parties

| Party | Holds | Role |
|---|---|---|
| Issuer | Stellar account | Opens a round, escrows the supply, approves investors |
| Investor | Stellar account, the opening of their own bid (price, qty, salt) | Places one sealed bid per round |
| Settler | Stellar account (pays fees), Baby Jubjub key `SETTLER_SECRET` | Decrypts bids (its software does this after close), proves clearing, triggers settlement |
| Auditor | Baby Jubjub key `AUDITOR_SECRET` | Can decrypt and check any bid at any time; never acts on-chain |
| Public | Everything on the ledger | Watches the round |

## What each party learns

| | Commitments, escrows, bidder addresses | Each bid's price and qty | Clearing price and fills |
|---|---|---|---|
| Public | yes | **no** (not even winners') | yes |
| Other investors | yes | **no** | yes |
| Issuer | yes | **no** | yes |
| Settler | yes | yes, from the moment a bid is placed | yes |
| Auditor | yes | yes, after decrypting | yes |

Losing bids are never published. A winner's own price is never published either; only the uniform
clearing price p* is. The one price that can be worked out is a partly filled bid's (limit 7).

## What the chain enforces (no trust needed)

The contract builds every public input itself from its storage and the authenticated caller, so a
prover can't choose them.

**At bid time** (`submit_bid`, Groth16 proof of `circuits/bid_validity.circom`, 20 public inputs):

- The commitment `C = Poseidon(price, qty, salt, addr_field, round_id)` opens to the hidden bid.
  `addr_field` comes from the authenticated bidder, so a commitment can't be copied by another account
  or replayed in another round.
- price ≥ reserve, 1 ≤ qty ≤ supply, and price × qty ≤ escrow. The escrow is transferred in the same
  transaction, so every bid is fully funded.
- **Verifiable encryption:** both on-chain ciphertexts encrypt exactly (price, qty, salt) to the
  book's settler key and auditor key. A bidder can't post a bid the settler or auditor can't open, or
  show the auditor a different bid from the one committed.
- Only allowlisted addresses, one bid per address, at most 8 slots, before `close_at`.

**At finalize** (Groth16 proof of `circuits/clear.circom`, 28 public inputs):

- Every active commitment opens to a bid, and (p*, alloc) is exactly the published clearing rule
  applied to those bids: uniform price, full fills above p*, ordered partial fill at p*, nothing below.
- The settler can't skip, add, reorder or misprice a bid. The on-chain tamper check in
  `npm run e2e` submits the real proof with one changed allocation and gets `BadProof`.

**At settlement:** tokens move only per the proven result: p* × alloc to the issuer, the allocation to
each winner, escrow change back to everyone. `claim` handles failed pushes, and `cancel_expired`
refunds everyone if nobody finalizes by `settle_by`.

## What is trusted, and the limits

1. **The settler sees every opening.** It can't change the outcome without the clearing proof
   failing on-chain, assuming the trusted setup (point 4) was honest, but it can learn every price
   and quantity. The ciphertexts are public from the moment a bid is placed, so its key opens them during bidding too. Our
   settler software waits for close; nothing on-chain enforces that. A dishonest settler could tell a late bidder what others
   bid. Removing this needs MPC or threshold decryption among several settlers.
   Not built.
2. **Settler liveness.** If the settler never finalizes, `cancel_expired` returns the escrows and the supply after
   `settle_by`. But the round doesn't clear. The refund is one all-or-nothing transaction: if one bidder's account can't
   receive USDC (it removed its trustline, or the issuer froze it), the refund fails for everyone until that account can
   receive again. `settle` doesn't have this problem, because it skips a failed push and leaves it for `claim`. The same
   fix belongs in `cancel_expired`; it is not in the deployed contract.
3. **The auditor key** opens every bid in the book, past and future. Key rotation means deploying a
   new book. Each judge run on the website makes a throwaway auditor key for its own book and keeps
   it in this browser with the run. The key is never put in a link: any key-like part of an address
   is stripped on load. The public demo book's key is published on purpose. The canonical book's
   auditor key is never published.
4. **Trusted setup.** Both circuits use a local Powers of Tau and a local phase-2 contribution
   (`circuits/setup.sh`). Whoever kept that toxic waste could forge proofs. **Production needs a
   public multi-party ceremony.**
5. **Encryption scheme.** ECDH on Baby Jubjub plus a Poseidon keystream:
   `ct = (E, m + Poseidon(S.x, S.y, i))` with `E = r·G` and `S = r·PK`. It's chosen because it's cheap
   inside a circuit, and it's the standard pattern for in-circuit encryption. It has no
   authentication tag, which is fine here because the bid proof binds the ciphertext to the
   commitment. It hasn't had an external review.
6. **Escrow leaks a bound.** The escrow is public and covers price × qty, so it gives an upper bound
   on bid size. The app rounds it up to a 50 USDC bucket to blur it. Bidders can over-escrow freely
   (the change is refunded).
7. **The result leaks bounds.** The rule is public, so a partly filled bid was exactly at p*, a full fill
   was at or above it, and an unfilled bid was at or below it.
8. **Timing and identity.** Bidder addresses, bid times and slot order are public. With only 8 slots
   and an allowlist, the set of possible bidders is small.
9. **Eligibility** is an issuer-managed allowlist behind `is_eligible`, not real KYC. An identity
   registry can replace it without touching the bid path.
10. **Test assets only.** tTBILL and demo USDC are issued by this project on testnet. Nothing is
   audited. No mainnet.

## Attacks considered

| Attack | Result |
|---|---|
| Bid below reserve, over supply, or under-escrowed | No valid proof; `submit_bid` fails with `BadProof` |
| Copy someone else's commitment and proof | `addr_field` differs, so the proof fails |
| Encrypt garbage (or a different bid) to the settler to block clearing | No valid proof (verifiable encryption) |
| Encrypt to a key other than the book's | The contract supplies the keys as public inputs, so the proof fails |
| Settler drops a bid or favours one bidder | The clearing proof covers every active commitment; `BadProof` |
| Settler sends the real proof with altered fills | The public inputs are rebuilt by the contract; `BadProof` (tested on-chain) |
| Out-of-range field elements (aliasing) | The verifier rejects inputs ≥ r; the contract checks commitments and ciphertexts are canonical |
| Unapproved wallet bids | `NotEligible` (shown in every demo run) |
| Second bid from the same address, or a ninth bid | `DuplicateBid` / `Full` |
| Settler disappears | `cancel_expired` refunds everyone after `settle_by`, if every bidder's account can receive USDC (limit 2) |
| Settler reads bids early and tips off a late bidder | Not prevented (limit 1) |
