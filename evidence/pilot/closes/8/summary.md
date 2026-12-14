# Pilot close 8 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T200043Z-6ecb71`) | `GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ` | [explorer](https://stellar.expert/explorer/testnet/account/GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ), [Horizon](https://horizon-testnet.stellar.org/accounts/GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GBZQSNMGPOOXOEYSHIYBSXW4POP3SBZIKHFTDVTDVN4J6KS6G6QPWCOY` | [explorer](https://stellar.expert/explorer/testnet/account/GBZQSNMGPOOXOEYSHIYBSXW4POP3SBZIKHFTDVTDVN4J6KS6G6QPWCOY), [Horizon](https://horizon-testnet.stellar.org/accounts/GBZQSNMGPOOXOEYSHIYBSXW4POP3SBZIKHFTDVTDVN4J6KS6G6QPWCOY) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GCGM7VAOJ7IIZBUEYXU27WU5DX7UNDUETJTYMDUR4GZAGZQG4MP5NUKF` | [explorer](https://stellar.expert/explorer/testnet/account/GCGM7VAOJ7IIZBUEYXU27WU5DX7UNDUETJTYMDUR4GZAGZQG4MP5NUKF) |

Started 2026-12-10T20:01:29.491Z, finished 2026-12-10T20:01:42.982Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `49aab23caa4b7471d1bbf84e6bde825ad318e56f86aad955a311ba5077883674` | 6181848 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/49aab23caa4b7471d1bbf84e6bde825ad318e56f86aad955a311ba5077883674), [Horizon](https://horizon-testnet.stellar.org/transactions/49aab23caa4b7471d1bbf84e6bde825ad318e56f86aad955a311ba5077883674), [record](tx-1.json) |
| 2 | convert | 2 | `867e737f059db3bcced7215ac84648ef89174aba22053728beb7f823e94d1cc1` | 6181849 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/867e737f059db3bcced7215ac84648ef89174aba22053728beb7f823e94d1cc1), [Horizon](https://horizon-testnet.stellar.org/transactions/867e737f059db3bcced7215ac84648ef89174aba22053728beb7f823e94d1cc1), [record](tx-2.json) |
| 3 | merge | 1 | `fff6fd2733ab23efa0e4bf0268a2446b1c7dde35603e5fbeb0a1b54497395eeb` | 6181850 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/fff6fd2733ab23efa0e4bf0268a2446b1c7dde35603e5fbeb0a1b54497395eeb), [Horizon](https://horizon-testnet.stellar.org/transactions/fff6fd2733ab23efa0e4bf0268a2446b1c7dde35603e5fbeb0a1b54497395eeb), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
