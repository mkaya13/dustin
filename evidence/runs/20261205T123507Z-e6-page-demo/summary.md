# The page's execute path: a close with the demo sponsor

A fresh messy fixture closed from the page: the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. The fee sponsor is the page's demo sponsor: a throwaway key made in a worker of the page, funded by Friendbot, signing each fee bump under the sponsor policy (decision I2-06).

Written by `web/e2e/live.spec.ts` with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`, on the release candidate 0.2.0 at commit `d3f77d2`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's `redact()` and for each of those keys, and each screenshot was taken only once the page's text and fields had passed the same scan.

## What the reviewer should see

1. The page planned the close (`plan.txt`), started the demo sponsor, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).
2. The wallet signed each inner transaction (`wallet-signatures.json`, the inner hashes of `report.json`), and the demo sponsor signed each fee bump: its audit log has a `signed` line for every fee bump of the report (`audit-log.txt`).
3. Every transaction below names the closed account `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV` as its source and the sponsor `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC` as its fee account: Horizon's records are `tx-<n>.json`.
4. Horizon answers HTTP 404 for the account afterwards (`account-after.json`; [Horizon](https://horizon-testnet.stellar.org/accounts/GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV)).
5. The page's requests went to `http://127.0.0.1:4173`, `https://horizon-testnet.stellar.org`, `https://friendbot.stellar.org` only (`requests.txt`); the test refused any other host, and the page tried none.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T12:35:07.311Z |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T123353Z-7a2e3d (profile messy) |
| Account (closed) | `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV`: [explorer](https://stellar.expert/explorer/testnet/account/GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV), [Horizon](https://horizon-testnet.stellar.org/accounts/GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV) |
| Destination | `GC2TIHPBQHL6IQEX332G52B3Z4J7DR7HO33JHEZDC53MMETJOCKWUKXA`: [explorer](https://stellar.expert/explorer/testnet/account/GC2TIHPBQHL6IQEX332G52B3Z4J7DR7HO33JHEZDC53MMETJOCKWUKXA), [Horizon](https://horizon-testnet.stellar.org/accounts/GC2TIHPBQHL6IQEX332G52B3Z4J7DR7HO33JHEZDC53MMETJOCKWUKXA) |
| Fee sponsor (fee account of every transaction) | `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC`: [explorer](https://stellar.expert/explorer/testnet/account/GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC), [Horizon](https://horizon-testnet.stellar.org/accounts/GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC) |
| Report status | closed |
| Plan hash of the run | `1c6d32d6fd7f5034847bf2649b84cb68bc5290ea3c158ec83a33ac4265d266a8` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Signatures the wallet made | 3 |

## Transactions

| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|
| 1 | cleanup: offers cancelled, data entries and trustlines removed | `de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e` | 6090089 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e), [Horizon](https://horizon-testnet.stellar.org/transactions/de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e) | `tx-1.json` |
| 2 | convert: the leftover balances sold or returned, their trustlines removed | `1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736` | 6090090 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736), [Horizon](https://horizon-testnet.stellar.org/transactions/1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736) | `tx-2.json` |
| 3 | merge: the account merged into the destination | `20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f` | 6090091 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f), [Horizon](https://horizon-testnet.stellar.org/transactions/20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f) | `tx-3.json` |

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
| `audit-log.txt` | The demo sponsor's audit log as the receipt lists it: one line per decision, the fee bump's hash shortened |
| `page-ready.png` | A screenshot of the page's execute section: the panel with the sponsor and the wallet connected and the confirmation typed, before the close |
| `page-receipt.png` | A screenshot of the page's execute section: the receipt after the close |
