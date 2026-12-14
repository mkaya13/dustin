# Pilot close 1 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195135Z-22ac66`) | `GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD` | [explorer](https://stellar.expert/explorer/testnet/account/GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD), [Horizon](https://horizon-testnet.stellar.org/accounts/GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GAXD6AFZICHOUQ6AT3FWACKXYUO2MINF5T6BSLOQNDDEJZ55CX2BDIYH` | [explorer](https://stellar.expert/explorer/testnet/account/GAXD6AFZICHOUQ6AT3FWACKXYUO2MINF5T6BSLOQNDDEJZ55CX2BDIYH), [Horizon](https://horizon-testnet.stellar.org/accounts/GAXD6AFZICHOUQ6AT3FWACKXYUO2MINF5T6BSLOQNDDEJZ55CX2BDIYH) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GDGAB2MKUQ7VR7EMZMFIG7IRRFR6GNNWFWDOCPDM35LMEJB5AG5NE7XC` | [explorer](https://stellar.expert/explorer/testnet/account/GDGAB2MKUQ7VR7EMZMFIG7IRRFR6GNNWFWDOCPDM35LMEJB5AG5NE7XC) |

Started 2026-12-10T19:52:30.966Z, finished 2026-12-10T19:52:47.620Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `5b5e7fb0d70255e057c31b64fc953f5da794549259302412ea5c50b874db4626` | 6181741 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/5b5e7fb0d70255e057c31b64fc953f5da794549259302412ea5c50b874db4626), [Horizon](https://horizon-testnet.stellar.org/transactions/5b5e7fb0d70255e057c31b64fc953f5da794549259302412ea5c50b874db4626), [record](tx-1.json) |
| 2 | convert | 2 | `de5dae50a4e57db915a52e7cd80458c5e44aef9e2279ac7d240be5dfbb8deb8c` | 6181742 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/de5dae50a4e57db915a52e7cd80458c5e44aef9e2279ac7d240be5dfbb8deb8c), [Horizon](https://horizon-testnet.stellar.org/transactions/de5dae50a4e57db915a52e7cd80458c5e44aef9e2279ac7d240be5dfbb8deb8c), [record](tx-2.json) |
| 3 | merge | 1 | `cba696a034fd82c5fdc2a3641cb00720136220e6ba77f07d01f14e1a736fb033` | 6181743 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/cba696a034fd82c5fdc2a3641cb00720136220e6ba77f07d01f14e1a736fb033), [Horizon](https://horizon-testnet.stellar.org/transactions/cba696a034fd82c5fdc2a3641cb00720136220e6ba77f07d01f14e1a736fb033), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
