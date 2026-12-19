# AGENTS.md: how to run Tranche

## Setup
- Node >= 22.12 (TypeScript runs natively through type stripping; there is no build step).
- `npm install`
- Optional, to rebuild: Rust + `rustup target add wasm32v1-none`, Stellar CLI 30.0.1, circom 2.2.x.

## Env vars (names only; see .env.example)
`TRANCHE_NETWORK` (testnet|local), `RPC_URL`, `NETWORK_PASSPHRASE`, `FRIENDBOT_URL`,
`ADMIN_SECRET`, `USDC_ISSUER_SECRET`, `SETTLER_ACCOUNT_SECRET`, `SETTLER_SECRET`, `AUDITOR_SECRET`.
None are needed for `npm run e2e`, `npm run verify` or `npm run test:tamper`.

## The one command
```bash
npm run e2e
```
Runs the full story on Stellar testnet in ZK mode and prints explorer links and checks.

## Other commands
- `npm run verify`: read-only evidence check of `deployments/testnet.json`
- `npm run test:tamper`: on-chain tamper test
- `npm test`: all tests (TS, Rust, circuits)
- `npm run settle -- --round <id>`: settler CLI (needs SETTLER_SECRET, SETTLER_ACCOUNT_SECRET)
- `npm run deploy`: canonical deployment (writes `.env.<network>` and `deployments/<network>.json`)

## Layout
contracts/ (tranche_book, groth16, verifier_bid, verifier_clear, mock_rwa) · circuits/ · packages/
(clearing, core, chain, demo) · settler/ · evidence/ · scripts/ · vectors/ · docs/decisions.md
