# Pilot close 3 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195500Z-19f66e`) | `GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K` | [explorer](https://stellar.expert/explorer/testnet/account/GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K), [Horizon](https://horizon-testnet.stellar.org/accounts/GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GCSB3YWGJYYZVVRTM62DRKL4PGSMMLNEVQUCD35AZGCD5AV64ENJWCAK` | [explorer](https://stellar.expert/explorer/testnet/account/GCSB3YWGJYYZVVRTM62DRKL4PGSMMLNEVQUCD35AZGCD5AV64ENJWCAK), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSB3YWGJYYZVVRTM62DRKL4PGSMMLNEVQUCD35AZGCD5AV64ENJWCAK) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GCCKRBDRNY7HP63IRG2DMTCZHDGEJ6OH5MUI3FDORWDMSPSJFOYUUFWY` | [explorer](https://stellar.expert/explorer/testnet/account/GCCKRBDRNY7HP63IRG2DMTCZHDGEJ6OH5MUI3FDORWDMSPSJFOYUUFWY) |

Started 2026-12-10T19:55:49.578Z, finished 2026-12-10T19:56:07.746Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `63e50f51eb60dd8ce4be928bd088924e3951d5b2379d792f21ad30b204d94aa9` | 6181781 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/63e50f51eb60dd8ce4be928bd088924e3951d5b2379d792f21ad30b204d94aa9), [Horizon](https://horizon-testnet.stellar.org/transactions/63e50f51eb60dd8ce4be928bd088924e3951d5b2379d792f21ad30b204d94aa9), [record](tx-1.json) |
| 2 | convert | 2 | `c399b935a1c330281453a270d6879bd8076bc1b59532a425f5d4142d10add229` | 6181782 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/c399b935a1c330281453a270d6879bd8076bc1b59532a425f5d4142d10add229), [Horizon](https://horizon-testnet.stellar.org/transactions/c399b935a1c330281453a270d6879bd8076bc1b59532a425f5d4142d10add229), [record](tx-2.json) |
| 3 | merge | 1 | `4caf1f84ce7cfbbd4b2755b06bb7883ec4f7ba374e0d9e9ff48dcb8573563848` | 6181783 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/4caf1f84ce7cfbbd4b2755b06bb7883ec4f7ba374e0d9e9ff48dcb8573563848), [Horizon](https://horizon-testnet.stellar.org/transactions/4caf1f84ce7cfbbd4b2755b06bb7883ec4f7ba374e0d9e9ff48dcb8573563848), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
