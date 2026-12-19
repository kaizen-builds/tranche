Second build of Tranche. Stellar **testnet only**, not audited. The contracts, circuits and verifiers are the same as v0.1.0, so the canonical testnet deployment is unchanged. This release is the web app only.

**What changed since v0.1.0**
- **Wallets, testnet only.** Only Varial (formerly Freighter), xBull and Albedo are offered. A wallet on another network is refused on connect and before every signature, and every signature is checked against the testnet passphrase. Errors are one plain sentence each.
- **Investor page.** It says when no round is open, and whether it shows your desk round or the public showcase round.
- **Live bid counts.** The issuer desk and investor page now refresh every 10 s while bidding is open, like the round page already did, so a new bid shows up without a reload.
- **Auditor key.** Switching to another book clears a typed key, as before. The page now says it did that, instead of clearing it silently.
- **Header.** The run progress bar used to slide under the header on phones and tablets. It now sits below the header at every width, and the tablet header fits on one row.
- **Replay wording.** The replay used to say "all 9 bids sealed". It now says 8 investor bids, plus 1 from an unapproved wallet to test the allowlist. The recorded run and its hash are unchanged.
- QA fixes from earlier rounds: auditor URL state, boundary states at close, mobile layout, evidence docs.

**Try it:** https://tranche-pi.vercel.app, then "Run a round" (2 min 20 s to 4 min, no wallet).

**Canonical testnet deployment** (same as v0.1.0)
- tranche_book `CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574`
- verifier_bid `CCL3IOPF4LFAMJ6ZY4JE2FXRPUOMTV67HSELMVQ5AUJFZGOK2JZFPZUO`
- verifier_clear `CBMACGUUKZZ2ZIK4PPLTUZAXT3UOUHJSJFXFKG2CK55VAK7PJ6O3DFVH`

**Checks at this tag**
- `npm run verify`: 19/19 against round 5
- Tests: 52 JS, 10 circuit, 33 Rust

**Not tested:** real xBull and Albedo accounts, the real Varial extension, and wallet signing on a phone. Our test machine can't reach those wallet sites. A stand-in Varial was used for the signing path.

**Known limits:** same as v0.1.0. The settler sees bids in the clear after close, the trusted setup is local, and eligibility is an allowlist, not KYC. See `docs/threat-model.md` and `SECURITY.md`.
