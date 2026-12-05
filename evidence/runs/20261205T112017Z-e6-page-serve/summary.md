# The page's execute path: a close with the reader's sponsor process

A fresh messy fixture closed from the page: the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it. The fee sponsor is the one the pilot guide's step 4b uses: `dustin sponsor serve`, started by the test on a free loopback port with the fixture's fee sponsor key in its environment only and this page's origin allowed (`--allow-origin http://127.0.0.1:4173`). The page reached it across origins, so the browser's CORS checks ran against the server's own answers. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook.

Written by `web/e2e/live.spec.ts` with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`, on the release candidate 0.2.0 at commit `3f02484`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's `redact()` and for each of those keys.

## What the reviewer should see

1. The page planned the close (`plan.txt`), connected to the sponsor process at its loopback URL, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).
2. The sponsor process signed each fee bump under its policy and wrote each one to its audit log before answering: every fee bump hash of `report.json` is a `signed` line of `audit-log.jsonl`; `serve.txt` shows its start-up text and one line per decision.
3. Every transaction below names the closed account `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV` as its source and the sponsor `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH` as its fee account: Horizon's records are `tx-<n>.json`.
4. Horizon answers HTTP 404 for the account afterwards (`account-after.json`; [Horizon](https://horizon-testnet.stellar.org/accounts/GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV)).
5. The page's requests went to `http://127.0.0.1:4173`, `https://horizon-testnet.stellar.org`, `http://127.0.0.1:62981` only (`requests.txt`); the test refused any other host, and the page tried none.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T11:20:17.006Z |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T111911Z-def9c4 (profile messy) |
| Account (closed) | `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV`: [explorer](https://stellar.expert/explorer/testnet/account/GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV), [Horizon](https://horizon-testnet.stellar.org/accounts/GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV) |
| Destination | `GBKPGZKXBZKHIWNA37DFCYPFZEWGZOMS6MPPCSIP6VLKBGQUQQ7TZW5L`: [explorer](https://stellar.expert/explorer/testnet/account/GBKPGZKXBZKHIWNA37DFCYPFZEWGZOMS6MPPCSIP6VLKBGQUQQ7TZW5L), [Horizon](https://horizon-testnet.stellar.org/accounts/GBKPGZKXBZKHIWNA37DFCYPFZEWGZOMS6MPPCSIP6VLKBGQUQQ7TZW5L) |
| Fee sponsor (fee account of every transaction) | `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH`: [explorer](https://stellar.expert/explorer/testnet/account/GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH), [Horizon](https://horizon-testnet.stellar.org/accounts/GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH) |
| Sponsor process | `dustin sponsor serve` of this commit's build (`dist/cli/main.js`) at `http://127.0.0.1:62981`, a free loopback port |
| Report status | closed |
| Plan hash of the run | `c8e220d4eaa298135fd2b4581ba4834919b859033c858f50b1ce94e6a1a2e9a6` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Signatures the wallet made | 3 |

## Transactions

| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|
| 1 | cleanup: offers cancelled, data entries and trustlines removed | `e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d` | 6089191 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d), [Horizon](https://horizon-testnet.stellar.org/transactions/e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d) | `tx-1.json` |
| 2 | convert: the leftover balances sold or returned, their trustlines removed | `7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051` | 6089192 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051), [Horizon](https://horizon-testnet.stellar.org/transactions/7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051) | `tx-2.json` |
| 3 | merge: the account merged into the destination | `dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7` | 6089193 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7), [Horizon](https://horizon-testnet.stellar.org/transactions/dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7) | `tx-3.json` |

## Files

| File | Content |
|---|---|
| `summary.md` | This page |
| `fixture-manifest.json` | The fixture's public manifest: public keys, assets, offers, data entries and the hashes of its construction transactions |
| `plan.txt` | The plan as the page showed it before the panel was opened |
| `report.json` | The close report from the page's receipt (Report JSON): every transaction with its outer and inner hash, ledger, fee and both envelopes |
| `receipt.txt` | The same receipt as the CLI prints it (the receipt's "As the CLI prints it") |
| `tx-<n>.json` | Horizon `GET /transactions/{hash}` for the n-th transaction of the report, as `{ hash, horizon }` |
| `account-after.json` | Horizon `GET /accounts/{account}` after the close: status and body |
| `wallet-signatures.json` | The hashes of the inner transactions the emulated wallet signed, in order |
| `requests.txt` | Every request the page made, method and URL, in order |
| `audit-log.jsonl` | The sponsor process's audit log file (`--audit-log`): one JSON line per decision, with the full hashes |
| `serve.txt` | `dustin sponsor serve`: its command, start-up text, one line per decision on standard error, and its stop; the run's temporary directory shown as `<run>` |
| `page-ready.png` | A screenshot of the page's execute section: the panel with the sponsor and the wallet connected and the confirmation typed, before the close |
| `page-receipt.png` | A screenshot of the page's execute section: the receipt after the close |
