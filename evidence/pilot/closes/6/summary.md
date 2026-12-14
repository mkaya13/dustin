# Pilot close 6 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195830Z-16cb12`) | `GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P` | [explorer](https://stellar.expert/explorer/testnet/account/GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P), [Horizon](https://horizon-testnet.stellar.org/accounts/GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GAO6T2VSI2UCY43N3YYYLWJIHHDY4ZWVNTAWBXNLTTC5NMXBLQESMKMR` | [explorer](https://stellar.expert/explorer/testnet/account/GAO6T2VSI2UCY43N3YYYLWJIHHDY4ZWVNTAWBXNLTTC5NMXBLQESMKMR), [Horizon](https://horizon-testnet.stellar.org/accounts/GAO6T2VSI2UCY43N3YYYLWJIHHDY4ZWVNTAWBXNLTTC5NMXBLQESMKMR) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GC6DAYPLCRHAXB6CD4G5FES3Y7FRYINYASVH2KB6UJQCOPZHNPRH7ASZ` | [explorer](https://stellar.expert/explorer/testnet/account/GC6DAYPLCRHAXB6CD4G5FES3Y7FRYINYASVH2KB6UJQCOPZHNPRH7ASZ) |

Started 2026-12-10T19:59:19.502Z, finished 2026-12-10T19:59:32.980Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `360c2b212c89afaa8e92c792fe78d11988ea847946e0543196e7f5d9bd29fc9a` | 6181822 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/360c2b212c89afaa8e92c792fe78d11988ea847946e0543196e7f5d9bd29fc9a), [Horizon](https://horizon-testnet.stellar.org/transactions/360c2b212c89afaa8e92c792fe78d11988ea847946e0543196e7f5d9bd29fc9a), [record](tx-1.json) |
| 2 | convert | 2 | `df02a7c25a9b51ef8e51ec8eeb5c4a9453aa4c0d3b1c6b8b2ac308682ed7c35d` | 6181823 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/df02a7c25a9b51ef8e51ec8eeb5c4a9453aa4c0d3b1c6b8b2ac308682ed7c35d), [Horizon](https://horizon-testnet.stellar.org/transactions/df02a7c25a9b51ef8e51ec8eeb5c4a9453aa4c0d3b1c6b8b2ac308682ed7c35d), [record](tx-2.json) |
| 3 | merge | 1 | `c0ce508c0d041600f08ea1ea537eea7c40f0da399c6b25962ab18c716dcea35f` | 6181824 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/c0ce508c0d041600f08ea1ea537eea7c40f0da399c6b25962ab18c716dcea35f), [Horizon](https://horizon-testnet.stellar.org/transactions/c0ce508c0d041600f08ea1ea537eea7c40f0da399c6b25962ab18c716dcea35f), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
