# The page's execute path: the account changed after the plan, the close stopped before signing, then closed

The SOW's week-2 plan says the page refuses to run if the account changed since the plan. The page: the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it. A fresh messy fixture was planned there and the demo sponsor connected; then the test changed the account on the ledger (its issuer sent 0.0000002 more DUSTB, `setup.json`). The close read the account again and planned again before signing, found a plan other than the one approved, and stopped with `PLAN_CHANGED` before the wallet was asked for anything. After "Plan again" the page planned from the ledger as it was, and the second close ran to the end. The wallet is an emulated Varial extension, signing in the test's process; the page carries no test hook.

Written by `web/e2e/live.spec.ts` with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`, on the release candidate 0.2.0 at commit `80e222e`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's `redact()` and for each of those keys, and each screenshot was taken only once the page's text and fields had passed the same scan.

## What the reviewer should see

1. The payment of `setup.json` (`14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4`) changed the account after the plan of `plan.txt`: the plan's return of DUSTB to its issuer grew from 0.0000003 (`plan.txt`) to 0.0000005 (`plan-again.txt`).
2. The first close stopped before anything was signed or submitted: `report-stopped.json` has status `aborted`, stop `PLAN_CHANGED` and no submitted transaction; the wallet had signed 0 transactions at that point, and the first demo sponsor's audit log held 0 decisions (`page-stopped.png`, `receipt-stopped.txt`, `audit-log-stopped.json`).
3. After "Plan again", the second close ran with a new demo sponsor and the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).
4. Every transaction below names the closed account `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL` as its source and the sponsor `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4` as its fee account: Horizon's records are `tx-<n>.json`.
5. Horizon answers HTTP 404 for the account afterwards (`account-after.json`; [Horizon](https://horizon-testnet.stellar.org/accounts/GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL)).
6. The page's requests went to `http://127.0.0.1:4173`, `https://horizon-testnet.stellar.org`, `https://friendbot.stellar.org` only (`requests.txt`); the test refused any other host, and the page tried none.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T12:37:41.481Z |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T123622Z-1ded6e (profile messy) |
| Account (closed) | `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL`: [explorer](https://stellar.expert/explorer/testnet/account/GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL), [Horizon](https://horizon-testnet.stellar.org/accounts/GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL) |
| Destination | `GCGZCR72YBHPMJEEW7CWFD6XV5E4NFXPZJQHVT3SRFBYF6T32J2MSNX4`: [explorer](https://stellar.expert/explorer/testnet/account/GCGZCR72YBHPMJEEW7CWFD6XV5E4NFXPZJQHVT3SRFBYF6T32J2MSNX4), [Horizon](https://horizon-testnet.stellar.org/accounts/GCGZCR72YBHPMJEEW7CWFD6XV5E4NFXPZJQHVT3SRFBYF6T32J2MSNX4) |
| Fee sponsor (fee account of every transaction) | `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4`: [explorer](https://stellar.expert/explorer/testnet/account/GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4), [Horizon](https://horizon-testnet.stellar.org/accounts/GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4) |
| Change after the plan | [explorer](https://stellar.expert/explorer/testnet/tx/14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4), [Horizon](https://horizon-testnet.stellar.org/transactions/14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4) (`14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4`) |
| Report status | closed |
| Plan hash of the run | `4eed988d34aaad1362fc40360d72fb4f3f2598b7f7db48e6c792c71dab93e447` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Signatures the wallet made | 3 |

## Transactions

| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|
| 1 | cleanup: offers cancelled, data entries and trustlines removed | `205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3` | 6090120 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3), [Horizon](https://horizon-testnet.stellar.org/transactions/205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3) | `tx-1.json` |
| 2 | convert: the leftover balances sold or returned, their trustlines removed | `f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b` | 6090121 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b), [Horizon](https://horizon-testnet.stellar.org/transactions/f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b) | `tx-2.json` |
| 3 | merge: the account merged into the destination | `9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53` | 6090122 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53), [Horizon](https://horizon-testnet.stellar.org/transactions/9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53) | `tx-3.json` |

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
| `setup.json` | The payment the test made after the plan, to change the account: its envelope and Horizon's record |
| `plan-again.txt` | The plan the page showed after "Plan again", from the ledger as the change left it; the second close ran from this one |
| `report-stopped.json` | The report of the close that stopped before signing (`PLAN_CHANGED`) |
| `receipt-stopped.txt` | The same, as the CLI prints it |
| `audit-log-stopped.json` | The first demo sponsor's audit log as the stopped receipt lists it, one string per decision |
| `audit-log.txt` | The demo sponsor's audit log as the receipt lists it: one line per decision, the fee bump's hash shortened |
| `page-stopped.png` | A screenshot of the page's execute section: the receipt of the close that stopped before signing |
| `page-receipt.png` | A screenshot of the page's execute section: the receipt after the close |
