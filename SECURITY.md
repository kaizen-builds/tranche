# Security policy

Tranche is a hackathon prototype. It runs on Stellar **testnet only**. The contracts and circuits are **not audited**. Do not use it with real money or real assets.

## Reporting a problem

- Please use GitHub's private vulnerability reporting: the **Security** tab of this repo, then **Report a vulnerability**.
- If that is not available, open an issue that says only "security report, please contact me", without details.
- Include the steps to reproduce and, if you can, a testnet transaction hash.

We aim to reply within 7 days. There is no bug bounty.

## In scope

- `contracts/` (tranche_book, verifiers, groth16): any way to settle a round with a result that the clearing proof does not support, move escrow you don't own, or bid without being approved.
- `circuits/`: any constraint gap that lets a bid proof or clearing proof pass for a wrong statement.
- `packages/core` sealing: any way to read a sealed bid without the settler or auditor key.
- `app/`: key leaks from the browser (for example a key in a URL, log or request).

## Out of scope

- Anything on mainnet. Tranche is not deployed there.
- The trusted setup. It is a local, single-party setup, as the threat model states.
- Denial of service on public testnet RPC.

## Known limits

These are documented, not bugs: see [docs/threat-model.md](docs/threat-model.md). The main ones are that the settler sees every bid in the clear, the trusted setup is single-party, and the demo keys in the browser sandbox are for testnet only.

## Secrets

No secret keys are committed. `.env.example` lists names only. If you find a real secret in this repo or its history, report it as above.
