# Pilot close 7 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195935Z-c0d9c0`) | `GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42` | [explorer](https://stellar.expert/explorer/testnet/account/GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42), [Horizon](https://horizon-testnet.stellar.org/accounts/GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GDIAVVNWKAU5EJ636MNFTGDNSFHVAPJUL565CNYHOOS37JXBSKFTHUQM` | [explorer](https://stellar.expert/explorer/testnet/account/GDIAVVNWKAU5EJ636MNFTGDNSFHVAPJUL565CNYHOOS37JXBSKFTHUQM), [Horizon](https://horizon-testnet.stellar.org/accounts/GDIAVVNWKAU5EJ636MNFTGDNSFHVAPJUL565CNYHOOS37JXBSKFTHUQM) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GD6MH4HFXZK2DUG6IWZEYE4AFO6VRGBHGQRBRRMJIFWTLFLZFPORAOQP` | [explorer](https://stellar.expert/explorer/testnet/account/GD6MH4HFXZK2DUG6IWZEYE4AFO6VRGBHGQRBRRMJIFWTLFLZFPORAOQP) |

Started 2026-12-10T20:00:24.519Z, finished 2026-12-10T20:00:37.604Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `c43e810ecba10b3481fbe27af07b089cf890c292732a30a05cd50c0a813f325c` | 6181835 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/c43e810ecba10b3481fbe27af07b089cf890c292732a30a05cd50c0a813f325c), [Horizon](https://horizon-testnet.stellar.org/transactions/c43e810ecba10b3481fbe27af07b089cf890c292732a30a05cd50c0a813f325c), [record](tx-1.json) |
| 2 | convert | 2 | `45cdc2b3f103ee4553e95c81654f4cdf44fc25b7131c1697243112a84907d677` | 6181836 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/45cdc2b3f103ee4553e95c81654f4cdf44fc25b7131c1697243112a84907d677), [Horizon](https://horizon-testnet.stellar.org/transactions/45cdc2b3f103ee4553e95c81654f4cdf44fc25b7131c1697243112a84907d677), [record](tx-2.json) |
| 3 | merge | 1 | `f4ab54d1c3af85fe0ad346e8fce6a808e2315986601623f4348181960e4fd18e` | 6181837 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/f4ab54d1c3af85fe0ad346e8fce6a808e2315986601623f4348181960e4fd18e), [Horizon](https://horizon-testnet.stellar.org/transactions/f4ab54d1c3af85fe0ad346e8fce6a808e2315986601623f4348181960e4fd18e), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
