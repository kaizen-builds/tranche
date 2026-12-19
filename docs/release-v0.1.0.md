First submission build of Tranche for Stellar Hacks: Full Orbit. Stellar **testnet only**, not audited.

**What it does:** up to 8 approved investors place sealed bids. A Groth16 proof (Circom, BN254) shows the uniform clearing price and fills follow the rule. The proof is verified on-chain by Soroban, and losing bids are never published. An auditor can decrypt every bid and check it against its on-chain commitment.

**Try it:** https://tranche-pi.vercel.app, then "Run a round" (2.5 to 3.5 minutes in the browser, no wallet). The Auditor page works with no setup on a public demo book.

**Canonical testnet deployment**
- tranche_book `CBHV63NS4ZF3YDN6KCOCAZO2UV7CEYCW6LOONLBKIJJ6EFFSVPKPO574`
- verifier_bid `CCL3IOPF4LFAMJ6ZY4JE2FXRPUOMTV67HSELMVQ5AUJFZGOK2JZFPZUO`
- verifier_clear `CBMACGUUKZZ2ZIK4PPLTUZAXT3UOUHJSJFXFKG2CK55VAK7PJ6O3DFVH`

**Checks at this tag**
- `npm run verify`: 19/19 against round 5 ([saved output](https://github.com/kaizen-builds/tranche/blob/v0.1.0/evidence/verify-output.txt))
- `npm run e2e -- --fresh`: 10/10 in 135 s on fresh contracts ([saved output](https://github.com/kaizen-builds/tranche/blob/v0.1.0/evidence/e2e-testnet-fresh.txt))
- Tests: 39 JS, 10 circuit, 33 Rust

**Known limits:** the settler sees bids in the clear after close, the trusted setup is local, and eligibility is an allowlist, not KYC. See `docs/threat-model.md` and `SECURITY.md`.
