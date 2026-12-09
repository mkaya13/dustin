# The page's execute path: a close with the reader's sponsor process

A fresh messy fixture closed from the page: the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it. The fee sponsor is the one the pilot guide's step 4b uses: `dustin sponsor serve`, started by the test on a free loopback port with the fixture's fee sponsor key in its environment only and this page's origin allowed (`--allow-origin http://127.0.0.1:4173`). The page reached it across origins, so the browser's CORS checks ran against the server's own answers. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook.

Written by `web/e2e/live.spec.ts` with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`, on the release candidate 0.2.0 at commit `d3f77d2`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's `redact()` and for each of those keys, and each screenshot was taken only once the page's text and fields had passed the same scan.

## What the reviewer should see

1. The page planned the close (`plan.txt`), connected to the sponsor process at its loopback URL, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).
2. The sponsor process signed each fee bump under its policy and wrote each one to its audit log before answering: every fee bump hash of `report.json` is a `signed` line of `audit-log.jsonl`; `serve.txt` shows its start-up text and one line per decision.
3. Every transaction below names the closed account `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO` as its source and the sponsor `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG` as its fee account: Horizon's records are `tx-<n>.json`.
4. Horizon answers HTTP 404 for the account afterwards (`account-after.json`; [Horizon](https://horizon-testnet.stellar.org/accounts/GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO)).
5. The page's requests went to `http://127.0.0.1:4173`, `https://horizon-testnet.stellar.org`, `http://127.0.0.1:52946` only (`requests.txt`); the test refused any other host, and the page tried none.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T12:36:22.030Z |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T123507Z-b340b9 (profile messy) |
| Account (closed) | `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO`: [explorer](https://stellar.expert/explorer/testnet/account/GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO), [Horizon](https://horizon-testnet.stellar.org/accounts/GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO) |
| Destination | `GD2X2AP5GHGRHC4FW6XBXH62DO6BEJAVOAEMSF6KI6JRGBSQDXTH3DOS`: [explorer](https://stellar.expert/explorer/testnet/account/GD2X2AP5GHGRHC4FW6XBXH62DO6BEJAVOAEMSF6KI6JRGBSQDXTH3DOS), [Horizon](https://horizon-testnet.stellar.org/accounts/GD2X2AP5GHGRHC4FW6XBXH62DO6BEJAVOAEMSF6KI6JRGBSQDXTH3DOS) |
| Fee sponsor (fee account of every transaction) | `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG`: [explorer](https://stellar.expert/explorer/testnet/account/GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG), [Horizon](https://horizon-testnet.stellar.org/accounts/GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG) |
| Sponsor process | `dustin sponsor serve` of this commit's build (`dist/cli/main.js`) at `http://127.0.0.1:52946`, a free loopback port |
| Report status | closed |
| Plan hash of the run | `2ea8fd34b454939e20519c9af7c2aa43e5057e31b5fea1caf830f3b9076eaefd` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Signatures the wallet made | 3 |

## Transactions

| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|
| 1 | cleanup: offers cancelled, data entries and trustlines removed | `9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77` | 6090104 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77), [Horizon](https://horizon-testnet.stellar.org/transactions/9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77) | `tx-1.json` |
| 2 | convert: the leftover balances sold or returned, their trustlines removed | `8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3` | 6090105 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3), [Horizon](https://horizon-testnet.stellar.org/transactions/8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3) | `tx-2.json` |
| 3 | merge: the account merged into the destination | `3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87` | 6090106 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87), [Horizon](https://horizon-testnet.stellar.org/transactions/3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87) | `tx-3.json` |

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
