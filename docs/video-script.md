# Demo video script (2 min 40 s)

One script, one take per shot. Every claim on screen is something the viewer can click.
A live round takes 2 min 20 s to 4 min. The video shows about 55 s of it: the rest is waiting, and it is cut.

## Record first, talk later

1. Use a desktop browser in a private window, 1280 × 800, zoom 100%. Close other tabs.
2. Record the whole live round once, without talking: open the [Run page](https://tranche-pi.vercel.app/#/run), press **Start the round**, and stop when the result card says 10 of 10.
3. In the same window, record the short shots: home page, failed transaction, auditor page, who sees what.
4. Cut the round using the list below, then read the voice lines over the result.

## Cut list for the round

The clock column is from a real 144 s run on 22 December. Yours can be slower, so go by what is on screen.

| Clock in the run | On screen | Keep | Cut |
|---|---|---|---|
| 0 to 42 s | Accounts, contracts, round opens | 3 s: you press **Start the round** | 39 s of setup |
| 42 to 83 s | Slots lock one after another | 18 s | 23 s between bids |
| 83 to 123 s | "bidding closes in" counts down | 3 s | 37 s of waiting |
| 123 to 133 s | The cheat fails in red, then the real proof | all 10 s | nothing |
| 133 to 144 s | Clearing price, fills, settlement | all 11 s | nothing |
| End | Result card, 10 of 10 | 10 s | |

At each cut, put a small caption on screen: **"Waiting cut. Real time 2 to 4 minutes."** Don't speed the clock up.

## The script

| # | Time | Shot | Voice |
|---|---|---|---|
| 1 | 0:00 to 0:14 | Home page, first screen | "When an issuer sells a new slice of a tokenized fund, many investors want a piece. Today one desk sees every order and decides by hand who gets what." |
| 2 | 0:14 to 0:28 | Headline and the facts card | "Tranche replaces that with sealed bids and one rule. Every winner pays the same clearing price, and an auditor can open every bid." |
| 3 | 0:28 to 0:52 | Run page: press Start, slots lock | "This is a real round on Stellar testnet. Eight approved investors bid a price and a quantity. Each bid is sealed in the browser with a zero-knowledge proof. An unapproved wallet, a second bid and a late bid are all refused." |
| 4 | 0:52 to 1:14 | The cheat turns red, then its stellar.expert page | "Now the settler tries to cheat. It sends the real proof with one unit moved from D to E. The contract refuses it, and the failed transaction stays on the ledger for anyone to see." |
| 5 | 1:14 to 1:36 | Clearing price, fills, result card | "The honest proof clears at 0.99. A, B and C fill in full. D gets the last 150 of the 400 it asked for. The issuer receives 990 test USDC, and all ten checks pass." |
| 6 | 1:36 to 1:54 | Auditor page: 8 of 8 match | "The auditor decrypts every bid and matches it to its on-chain commitment. Eight of eight. The public never gets the losing bids." |
| 7 | 1:54 to 2:20 | Home page, "Who sees what" | "The limits. This is testnet and unaudited. The settler sees the bids after close, but can't change the result without the proof failing. That relies on an honest trusted setup: ours is local, and production needs a public ceremony. Payments and holdings are public. We keep the book private." |
| 8 | 2:20 to 2:40 | Home page, "Why it is different", then the repo | "Most sealed auctions pick one winner. A tranche needs many. The code, the tests and a one-line check against testnet are all in the repo." |

## If testnet is slow that day

Record the [verified replay](https://tranche-pi.vercel.app/#/run?replay=1) for shots 3 to 5. Say "this is a replay of a
settled round" and keep its "Replay, not live" banner in frame.

## Don't

- Don't press **Show** on the auditor key. Leave it hidden, even for the demo book.
- Don't mention users, pilots or partners. There are none yet.
- Don't show a wallet popup unless it is the real one.
