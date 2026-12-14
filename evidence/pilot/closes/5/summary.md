# Pilot close 5 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195723Z-4df9ce`) | `GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA` | [explorer](https://stellar.expert/explorer/testnet/account/GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA), [Horizon](https://horizon-testnet.stellar.org/accounts/GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GDKSDHNTAZSSJZBEWXI4AMMX3KVP3A3WM5HIEO3PQI4QJUNIIJ36W2Q6` | [explorer](https://stellar.expert/explorer/testnet/account/GDKSDHNTAZSSJZBEWXI4AMMX3KVP3A3WM5HIEO3PQI4QJUNIIJ36W2Q6), [Horizon](https://horizon-testnet.stellar.org/accounts/GDKSDHNTAZSSJZBEWXI4AMMX3KVP3A3WM5HIEO3PQI4QJUNIIJ36W2Q6) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GABDLL3Q32OC5KDW7RIBASTUHZMGWCNCWFO62MP4HWZUQNM2UTEHIVZP` | [explorer](https://stellar.expert/explorer/testnet/account/GABDLL3Q32OC5KDW7RIBASTUHZMGWCNCWFO62MP4HWZUQNM2UTEHIVZP) |

Started 2026-12-10T19:58:09.726Z, finished 2026-12-10T19:58:27.972Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `226db22b0096a5b3a25c0de22a4edd43b3a3964b06726f1b5afaf213458538fe` | 6181809 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/226db22b0096a5b3a25c0de22a4edd43b3a3964b06726f1b5afaf213458538fe), [Horizon](https://horizon-testnet.stellar.org/transactions/226db22b0096a5b3a25c0de22a4edd43b3a3964b06726f1b5afaf213458538fe), [record](tx-1.json) |
| 2 | convert | 2 | `5ff63ee49d39263635f60954134f820494ddebd61da34330f17137b51f6e0c7f` | 6181810 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/5ff63ee49d39263635f60954134f820494ddebd61da34330f17137b51f6e0c7f), [Horizon](https://horizon-testnet.stellar.org/transactions/5ff63ee49d39263635f60954134f820494ddebd61da34330f17137b51f6e0c7f), [record](tx-2.json) |
| 3 | merge | 1 | `9bff03e29aa70fbda5012d49bcf316cedb250b57b39c20568482ca5d60ab80fd` | 6181811 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/9bff03e29aa70fbda5012d49bcf316cedb250b57b39c20568482ca5d60ab80fd), [Horizon](https://horizon-testnet.stellar.org/transactions/9bff03e29aa70fbda5012d49bcf316cedb250b57b39c20568482ca5d60ab80fd), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
