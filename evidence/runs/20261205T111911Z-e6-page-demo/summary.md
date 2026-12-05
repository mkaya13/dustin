# The page's execute path: a close with the demo sponsor

A fresh messy fixture closed from the page: the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. The fee sponsor is the page's demo sponsor: a throwaway key made in a worker of the page, funded by Friendbot, signing each fee bump under the sponsor policy (decision I2-06).

Written by `web/e2e/live.spec.ts` with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`, on the release candidate 0.2.0 at commit `3f02484`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's `redact()` and for each of those keys.

## What the reviewer should see

1. The page planned the close (`plan.txt`), started the demo sponsor, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).
2. The wallet signed each inner transaction (`wallet-signatures.json`, the inner hashes of `report.json`), and the demo sponsor signed each fee bump: its audit log has a `signed` line for every fee bump of the report (`audit-log.txt`).
3. Every transaction below names the closed account `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ` as its source and the sponsor `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3` as its fee account: Horizon's records are `tx-<n>.json`.
4. Horizon answers HTTP 404 for the account afterwards (`account-after.json`; [Horizon](https://horizon-testnet.stellar.org/accounts/GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ)).
5. The page's requests went to `http://127.0.0.1:4173`, `https://horizon-testnet.stellar.org`, `https://friendbot.stellar.org` only (`requests.txt`); the test refused any other host, and the page tried none.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T11:19:11.663Z |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T111803Z-655ea7 (profile messy) |
| Account (closed) | `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ`: [explorer](https://stellar.expert/explorer/testnet/account/GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ), [Horizon](https://horizon-testnet.stellar.org/accounts/GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ) |
| Destination | `GBNAMLYXTKXKVTYRUSAALFEQOZ7V54EQM4SG33FMTMJK3IY72NU5BV63`: [explorer](https://stellar.expert/explorer/testnet/account/GBNAMLYXTKXKVTYRUSAALFEQOZ7V54EQM4SG33FMTMJK3IY72NU5BV63), [Horizon](https://horizon-testnet.stellar.org/accounts/GBNAMLYXTKXKVTYRUSAALFEQOZ7V54EQM4SG33FMTMJK3IY72NU5BV63) |
| Fee sponsor (fee account of every transaction) | `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3`: [explorer](https://stellar.expert/explorer/testnet/account/GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3), [Horizon](https://horizon-testnet.stellar.org/accounts/GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3) |
| Report status | closed |
| Plan hash of the run | `4ee84428d793caf8ca72c1736728bb37a862bae5166afa9dd8522a2f77fb0fb8` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Signatures the wallet made | 3 |

## Transactions

| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|
| 1 | cleanup: offers cancelled, data entries and trustlines removed | `f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8` | 6089178 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8), [Horizon](https://horizon-testnet.stellar.org/transactions/f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8) | `tx-1.json` |
| 2 | convert: the leftover balances sold or returned, their trustlines removed | `98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870` | 6089179 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870), [Horizon](https://horizon-testnet.stellar.org/transactions/98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870) | `tx-2.json` |
| 3 | merge: the account merged into the destination | `ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97` | 6089180 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97), [Horizon](https://horizon-testnet.stellar.org/transactions/ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97) | `tx-3.json` |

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
