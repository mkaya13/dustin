# Pilot close 9 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T200145Z-2659de`) | `GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH` | [explorer](https://stellar.expert/explorer/testnet/account/GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH), [Horizon](https://horizon-testnet.stellar.org/accounts/GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GC4HRAISLGEKVVH3W6AODZFN3GKY66COSL4PBXCB24USBIUZYNMLIYN2` | [explorer](https://stellar.expert/explorer/testnet/account/GC4HRAISLGEKVVH3W6AODZFN3GKY66COSL4PBXCB24USBIUZYNMLIYN2), [Horizon](https://horizon-testnet.stellar.org/accounts/GC4HRAISLGEKVVH3W6AODZFN3GKY66COSL4PBXCB24USBIUZYNMLIYN2) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GBBH4I5X3KHKNHECV3N2MRGDAPO5PV5DGJ2LBTACZNQQNZ3PKDO4IXGL` | [explorer](https://stellar.expert/explorer/testnet/account/GBBH4I5X3KHKNHECV3N2MRGDAPO5PV5DGJ2LBTACZNQQNZ3PKDO4IXGL) |

Started 2026-12-10T20:02:34.606Z, finished 2026-12-10T20:02:47.609Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `0de802c9d220106dc6ff5b7100f80164cf327fc5e234fec187ddd78af28e2203` | 6181861 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/0de802c9d220106dc6ff5b7100f80164cf327fc5e234fec187ddd78af28e2203), [Horizon](https://horizon-testnet.stellar.org/transactions/0de802c9d220106dc6ff5b7100f80164cf327fc5e234fec187ddd78af28e2203), [record](tx-1.json) |
| 2 | convert | 2 | `44b75f386c24c787fe486842974971506ca69c71053611e315347d62e9a051d9` | 6181862 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/44b75f386c24c787fe486842974971506ca69c71053611e315347d62e9a051d9), [Horizon](https://horizon-testnet.stellar.org/transactions/44b75f386c24c787fe486842974971506ca69c71053611e315347d62e9a051d9), [record](tx-2.json) |
| 3 | merge | 1 | `ff3bd556e6f780e097779631edd54de9e5a741269047ad4df1e20010482c024e` | 6181863 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/ff3bd556e6f780e097779631edd54de9e5a741269047ad4df1e20010482c024e), [Horizon](https://horizon-testnet.stellar.org/transactions/ff3bd556e6f780e097779631edd54de9e5a741269047ad4df1e20010482c024e), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
