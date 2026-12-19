# Demo video script (about 3 minutes)

Plain sentences, one idea per shot. Every claim on screen is something the viewer can click. Record the
live run first; if testnet's faucet is slow that day, record the verified replay and say so on screen.

| # | Time | Shot | Voice |
|---|---|---|---|
| 1 | 0:00 to 0:20 | Home page, first screen. | "When an issuer sells a new tranche of a tokenized fund, many investors want a piece, at different prices and sizes. Today the bookrunner sees every order, and who gets what is decided by hand." |
| 2 | 0:20 to 0:35 | Point at the headline and the facts card. | "Tranche does it with sealed bids and one uniform rule: every winner pays the same clearing price, set where demand meets supply. An auditor can open every bid." |
| 3 | 0:35 to 1:05 | Run page. Press Start. Slots fill with sealed bids. | "Eight approved investors bid a price and a quantity. Each bid is sealed in the browser with a zero-knowledge proof. On-chain there is only a commitment and a rounded escrow. An unapproved wallet, a second bid and a late bid are all refused by the contract." |
| 4 | 1:05 to 1:30 | The cheat step turns red, then open its stellar.expert link. | "Now the settler tries to cheat. It sends the real proof, but with one unit moved from D to E. The proof no longer matches the fills, so the contract refuses it. This transaction is on testnet as failed." |
| 5 | 1:30 to 1:55 | Clearing price card, then the fills. | "The real clearing proof sets one price, 0.99. A, B and C fill in full. D, at the margin, gets 150 of the 400 it asked for. Everyone pays the same price, and the contract settles tokens and USDC." |
| 6 | 1:55 to 2:20 | Auditor page: decrypt, 8 of 8 match. | "The auditor decrypts every bid and checks each one against its on-chain commitment. Eight of eight match. Losing bids are never published." |
| 7 | 2:20 to 2:40 | Home page, "Who sees what" table. | "Honest limits. This is testnet and unaudited. KYC is off-chain: the issuer approves addresses. The settler sees bids after close. It can't change the fills without the proof failing, as long as the trusted setup was honest. Ours is a local setup; production needs a public ceremony. Balances and payments are public token transfers; we keep the book private, not the holdings." |
| 8 | 2:40 to 3:00 | Home page, "Why it is different". | "Other confidential issuance work picks one winner for a fixed lot. Tranche is about allocation: many bidders, many winners, one proven price, and a rule-based split at the margin." |

## Notes for recording

- Say "replay" out loud if you use the replay. Its banner reads "Replay, not live".
- Don't show any auditor key on screen, even a demo one.
- Don't claim users, pilots or partners. There are none yet.
- Measured live runs take 2 min 20 s to 4 min; cut the waiting, don't speed up the clock.
