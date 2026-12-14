# Pilot close 4 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195610Z-25d238`) | `GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK` | [explorer](https://stellar.expert/explorer/testnet/account/GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK), [Horizon](https://horizon-testnet.stellar.org/accounts/GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GC2YAF4M4Q22QUV3UBMNUJF6PSV4UIYGOSZLBFXVZNG3VWQSQJE3ZE2V` | [explorer](https://stellar.expert/explorer/testnet/account/GC2YAF4M4Q22QUV3UBMNUJF6PSV4UIYGOSZLBFXVZNG3VWQSQJE3ZE2V), [Horizon](https://horizon-testnet.stellar.org/accounts/GC2YAF4M4Q22QUV3UBMNUJF6PSV4UIYGOSZLBFXVZNG3VWQSQJE3ZE2V) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GA6WYE2AN57PCYK4Z2S3YKQPOZHPAMBOF4BLTQIUMR75YXMDDLHBNCEP` | [explorer](https://stellar.expert/explorer/testnet/account/GA6WYE2AN57PCYK4Z2S3YKQPOZHPAMBOF4BLTQIUMR75YXMDDLHBNCEP) |

Started 2026-12-10T19:57:00.073Z, finished 2026-12-10T19:57:17.994Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `dfcfee7393378c1f36c5ae6d8142d5ee3188016d526dc4452d4c5faeefacbee8` | 6181795 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/dfcfee7393378c1f36c5ae6d8142d5ee3188016d526dc4452d4c5faeefacbee8), [Horizon](https://horizon-testnet.stellar.org/transactions/dfcfee7393378c1f36c5ae6d8142d5ee3188016d526dc4452d4c5faeefacbee8), [record](tx-1.json) |
| 2 | convert | 2 | `d054c15bb1b20f368adec4d4271fced707537b3b12ca3fd5f3bd193877aafe2a` | 6181796 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/d054c15bb1b20f368adec4d4271fced707537b3b12ca3fd5f3bd193877aafe2a), [Horizon](https://horizon-testnet.stellar.org/transactions/d054c15bb1b20f368adec4d4271fced707537b3b12ca3fd5f3bd193877aafe2a), [record](tx-2.json) |
| 3 | merge | 1 | `ee6d9b0dc0e69b0e81a75d69c388d3404d207a795aa4b96299324ab7a069f600` | 6181797 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/ee6d9b0dc0e69b0e81a75d69c388d3404d207a795aa4b96299324ab7a069f600), [Horizon](https://horizon-testnet.stellar.org/transactions/ee6d9b0dc0e69b0e81a75d69c388d3404d207a795aa4b96299324ab7a069f600), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
