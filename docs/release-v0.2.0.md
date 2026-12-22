Second build of Tranche. Stellar **testnet only**, not audited. The contracts, circuits and verifiers are the same as v0.1.0, so the canonical testnet deployment is unchanged. This release is the web app only.

The v0.2.0 tag was made on 19 December 2026. These landed on main on 20 December, after the tag, and are live on the site: new look, wallet chooser, auditor export, auditor key field, settler on an empty round, fill label, clearing old saved state, screenshots and the evidence page. The 99 tests are counted on main. For the latest code, use main.

**What changed since v0.1.0**
- **Wallets, testnet only.** Only Varial (formerly Freighter), xBull and Albedo are offered. A wallet on another network is refused on connect and before every signature, and every signature is checked against the testnet passphrase. Errors are one plain sentence each.
- **Investor page.** It says when no round is open, and whether it shows your desk round or the public showcase round.
- **Live bid counts.** The issuer desk and investor page now refresh every 10 s while bidding is open, like the round page already did, so a new bid shows up without a reload.
- **Auditor key.** Switching to another book clears a typed key, as before. The page now says it did that, instead of clearing it silently.
- **Header.** The run progress bar used to slide under the header on phones and tablets. It now sits below the header at every width, and the tablet header fits on one row.
- **Replay wording.** The replay used to say "all 9 bids sealed". It now says 8 investor bids, plus 1 from an unapproved wallet to test the allowlist. The recorded run and its hash are unchanged.
- **New look.** A light glass theme: frosted background, white glass cards, pill navigation and buttons. Tranche keeps its own blue, its hero art and its copy. Layout and logic are unchanged.
- **Wallet chooser.** Escape closes it, focus moves into it and back out, and each wallet is one clear row.
- **Auditor export.** After opening a book, the auditor can download every decrypted bid and its commitment check as JSON or CSV.
- **Auditor key.** The key field shows "Key loaded: N characters, ends …xxxx" and has Show/Hide, so a pasted key no longer looks blank.
- **Settler on an empty round.** A closed round with 0 bids hides the settle button and explains that `cancel_expired` refunds after the settle deadline.
- **Fill label.** Fills read "150 of 400 tTBILL, partial" or "not filled" instead of a bare number.
- **Old saved state.** "Forget this browser's Tranche data" in the footer, and "Forget it" on the Run page, clear saved runs, keys and desk state.
- **Screenshots.** Fresh README screenshots from a live testnet run in the new theme.
- **Evidence page.** `docs/evidence.md` puts round 5 on one page: decision log, the 8 bids and their fills, each refusal, the failed cheat transaction, replay, timing and limits, each line labelled LIVE, TESTNET or SCRIPTED.
- QA fixes from earlier rounds: auditor URL state, boundary states at close, mobile layout, evidence docs.

**Try it:** https://tranche-pi.vercel.app, then "Run a round" (2 min 20 s to 4 min, no wallet).

**Canonical testnet deployment** (same as v0.1.0)
- tranche_book `CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574`
- verifier_bid `CCL3IOPF4LFAMJ6ZY4JE2FXRPUOMTV67HSELMVQ5AUJFZGOK2JZFPZUO`
- verifier_clear `CBMACGUUKZZ2ZIK4PPLTUZAXT3UOUHJSJFXFKG2CK55VAK7PJ6O3DFVH`

**Checks on main**
- `npm run verify`: 19/19 against round 5
- Tests: 56 JS, 10 circuit, 33 Rust (CI on main, 20 Dec)

**Not tested:** real xBull and Albedo accounts, the real Varial extension, and wallet signing on a phone. Our test machine can't reach those wallet sites. A stand-in Varial was used for the signing path. Update, 22 December: one bid was placed with a real Albedo wallet, [`be08e910…`](https://stellar.expert/explorer/testnet/tx/be08e910170303adaa640511f70bb27e3a88e01bb61bb5c090a3cd6c73600e31).

**Known limits:** same as v0.1.0. The settler can open every bid from the moment it is placed, the trusted setup is local, and eligibility is an allowlist, not KYC. See `docs/threat-model.md` and `SECURITY.md`.
