# Pilot close 2 (P1)

A close by the pilot developer P1 on the Stellar testnet on 2026-12-10, on the CLI path (`dustin close --execute --sponsor-url`), with P1's own sponsor paying every fee. Dustin 0.2.0, built from the public repository's `dev` branch at commit `839ce43`. The run as a whole is described in [`../../p1/summary.md`](../../p1/summary.md).

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T195349Z-2b4cab`) | `GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5` | [explorer](https://stellar.expert/explorer/testnet/account/GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5), [Horizon](https://horizon-testnet.stellar.org/accounts/GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GDGDNCPTR3UIFRI3EMHBQLD243J7YCLZDQM3S2XOONXOTU3L2F44ITB6` | [explorer](https://stellar.expert/explorer/testnet/account/GDGDNCPTR3UIFRI3EMHBQLD243J7YCLZDQM3S2XOONXOTU3L2F44ITB6), [Horizon](https://horizon-testnet.stellar.org/accounts/GDGDNCPTR3UIFRI3EMHBQLD243J7YCLZDQM3S2XOONXOTU3L2F44ITB6) |
| P1's sponsor (`fee_account` of every transaction) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | [explorer](https://stellar.expert/explorer/testnet/account/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG), [Horizon](https://horizon-testnet.stellar.org/accounts/GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG) |
| The fixture's own fee sponsor (paid only for building the fixture, not for the close) | `GABTUNF3UPCKR76GEJU3TTC7X7DHBXAN3TKZJDTI5PJ6AEINTIPXSM7J` | [explorer](https://stellar.expert/explorer/testnet/account/GABTUNF3UPCKR76GEJU3TTC7X7DHBXAN3TKZJDTI5PJ6AEINTIPXSM7J) |

Started 2026-12-10T19:54:39.626Z, finished 2026-12-10T19:54:58.134Z, status `closed` ([`report.json`](report.json), the CLI's report).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Fee charged to P1's sponsor | Links |
|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09` | 6181767 | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09), [Horizon](https://horizon-testnet.stellar.org/transactions/2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09), [record](tx-1.json) |
| 2 | convert | 2 | `d2a874ac76652ab54b030492d77507fe5e200a04f9b0e94a8d655fd74bc6d24b` | 6181768 | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/d2a874ac76652ab54b030492d77507fe5e200a04f9b0e94a8d655fd74bc6d24b), [Horizon](https://horizon-testnet.stellar.org/transactions/d2a874ac76652ab54b030492d77507fe5e200a04f9b0e94a8d655fd74bc6d24b), [record](tx-2.json) |
| 3 | merge | 1 | `f48b36796ce78a0440ce97386d34d014f9deb1a76dda879cc0c9d1843359e105` | 6181769 | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/f48b36796ce78a0440ce97386d34d014f9deb1a76dda879cc0c9d1843359e105), [Horizon](https://horizon-testnet.stellar.org/transactions/f48b36796ce78a0440ce97386d34d014f9deb1a76dda879cc0c9d1843359e105), [record](tx-3.json) |

Each transaction succeeded with `fee_account` P1's sponsor and `source_account` the closed account. P1's sponsor paid 1,500 stroops; the account paid nothing. Horizon answers 404 for the account. P1's sponsor process signed the three fee bumps, one `signed` line each in its audit log ([`audit.jsonl`](audit.jsonl)). The fixture's public manifest is [`manifest.json`](manifest.json).
