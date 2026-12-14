# Pilot close 10 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T200249Z-156d4a`) | `GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH` | [explorer](https://stellar.expert/explorer/testnet/account/GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH), [Horizon](https://horizon-testnet.stellar.org/accounts/GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GC3ZMX53P4ASHZ2FWC2PBWS6REHU544ESY7BK3ZFHR3WVQYFW4YA54HE` | [explorer](https://stellar.expert/explorer/testnet/account/GC3ZMX53P4ASHZ2FWC2PBWS6REHU544ESY7BK3ZFHR3WVQYFW4YA54HE), [Horizon](https://horizon-testnet.stellar.org/accounts/GC3ZMX53P4ASHZ2FWC2PBWS6REHU544ESY7BK3ZFHR3WVQYFW4YA54HE) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GAOJ3TR3TQRTP4QMTOR77BOBNEEQGX2IPD4VQXNR4HMF35CJCXKLUSHP` | [explorer](https://stellar.expert/explorer/testnet/account/GAOJ3TR3TQRTP4QMTOR77BOBNEEQGX2IPD4VQXNR4HMF35CJCXKLUSHP) |

Started 2026-12-10T20:03:40.189Z, finished 2026-12-10T20:03:58.148Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `c5984c19092e98095ddd6179bedc8db0a07a387ee267c3e3a7dd2e4e73c56610` | 6181875 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/c5984c19092e98095ddd6179bedc8db0a07a387ee267c3e3a7dd2e4e73c56610), [Horizon](https://horizon-testnet.stellar.org/transactions/c5984c19092e98095ddd6179bedc8db0a07a387ee267c3e3a7dd2e4e73c56610), [record](tx-1.json) |
| 2 | convert | 2 | `da86d76cf3a81920a7f4a2ebbb426ab5f61fc07a37475686692db3158691b755` | 6181876 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/da86d76cf3a81920a7f4a2ebbb426ab5f61fc07a37475686692db3158691b755), [Horizon](https://horizon-testnet.stellar.org/transactions/da86d76cf3a81920a7f4a2ebbb426ab5f61fc07a37475686692db3158691b755), [record](tx-2.json) |
| 3 | merge | 1 | `87fba0a7ee8a14ce96385e77c7a17dc866372ed57fc357bb271afb0a048cbdec` | 6181877 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/87fba0a7ee8a14ce96385e77c7a17dc866372ed57fc357bb271afb0a048cbdec), [Horizon](https://horizon-testnet.stellar.org/transactions/87fba0a7ee8a14ce96385e77c7a17dc866372ed57fc357bb271afb0a048cbdec), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
