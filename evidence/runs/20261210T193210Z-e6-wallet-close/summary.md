# A close from the hosted page with a real wallet (2026-12-10)

One close of a fresh `messy` fixture on the Stellar testnet, run from the hosted page at <https://dustin-pebk.onrender.com> as it was served on 2026-12-10, with the real Varial Wallet extension (formerly Freighter) signing each transaction and the page's demo sponsor paying every fee. It is the run behind the 60-second wallet-close video ([the take's record](../../demo/take-20261210T193210Z-wallet/summary.md)).

**How it was driven.** No person clicked through this run. A script drove Chromium with Playwright, and the browser loaded the official Varial Wallet 5.53.1 extension (Chrome Web Store id `bcacfldlkkdogcmkkibnjlakofdplcbk`, loaded unpacked). The wallet was made for this run, with a random password. The script switched it to the testnet and imported the fixture's key from the fixture's `keys.json`. The key was read in the script's own process; it was never typed on a command line and never shown on a page. The script then clicked what a person would click: Plan, the demo sponsor's Connect, Connect Varial and the wallet's Connect, the destination's last four characters, Close the account, and in each signing window Confirm. It checked before every Confirm that the window named the testnet.

Public data only: public keys, hashes, the page's report and Horizon's JSON. These files were scanned for secret seeds before they were saved.

## Accounts

| Role | Address | Links |
|---|---|---|
| Closed account (fixture `messy-20261210T192217Z-9440c6`) | `GAHZ7LAVXD7FHBL3PCZQQHBPVSJBXLQTBVLPLR3PR2WQ5ZP75LOE5JMA` | [explorer](https://stellar.expert/explorer/testnet/account/GAHZ7LAVXD7FHBL3PCZQQHBPVSJBXLQTBVLPLR3PR2WQ5ZP75LOE5JMA) ("Account (deleted)"), [Horizon](https://horizon-testnet.stellar.org/accounts/GAHZ7LAVXD7FHBL3PCZQQHBPVSJBXLQTBVLPLR3PR2WQ5ZP75LOE5JMA) (404 after the close: [`account-after.json`](account-after.json)) |
| Destination | `GDOFOVRZJJE5N22QBEJLR645MBBRGCNLLBWSBEOJLNTVTBG7ZCBDR3NW` | [explorer](https://stellar.expert/explorer/testnet/account/GDOFOVRZJJE5N22QBEJLR645MBBRGCNLLBWSBEOJLNTVTBG7ZCBDR3NW), [Horizon](https://horizon-testnet.stellar.org/accounts/GDOFOVRZJJE5N22QBEJLR645MBBRGCNLLBWSBEOJLNTVTBG7ZCBDR3NW) |
| Fee sponsor: the page's demo sponsor, a throwaway key made in a worker of the tab and funded by Friendbot | `GAJQBM75NQ7APG62ILY3I2MURODDKXCGW5XOW65XZ36624HOCF54Y7VE` | [explorer](https://stellar.expert/explorer/testnet/account/GAJQBM75NQ7APG62ILY3I2MURODDKXCGW5XOW65XZ36624HOCF54Y7VE), [Horizon](https://horizon-testnet.stellar.org/accounts/GAJQBM75NQ7APG62ILY3I2MURODDKXCGW5XOW65XZ36624HOCF54Y7VE) |

Before the close the account held 4 XLM, all of it its minimum balance, so it had zero spendable XLM. It also had four trustlines with dust (one of them sponsored by another account), two open offers and one data entry. The page's plan was `CLOSABLE`: 12 steps in 3 transactions, with plan hash `48c494d275a5b801361ebe83f6acfd0cdd6b8e2659197ada06e3d59fa8ff5357`.

## The close

Started 2026-12-10T19:32:02.872Z, finished 2026-12-10T19:32:27.619Z ([`report.json`](report.json), the page's Report JSON).

| # | Part | Operations | Hash (the fee bump's) | Ledger | Bid | Fee charged to the sponsor | Links |
|---|---|---|---|---|---|---|---|
| 1 | cleanup | 9 | `19229d1b5e0f02ca705da08b748201658d3145866148e34b2c34787f2ed854e0` | 6181496 | 99,000 stroops | 1,000 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/19229d1b5e0f02ca705da08b748201658d3145866148e34b2c34787f2ed854e0), [Horizon](https://horizon-testnet.stellar.org/transactions/19229d1b5e0f02ca705da08b748201658d3145866148e34b2c34787f2ed854e0), [record](tx-1.json) |
| 2 | convert | 2 | `5ec5d6837c4880f1fa19b22abfd5ffdc4efaec9db180348f2713f8c63e656ec6` | 6181498 | 29,700 stroops | 300 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/5ec5d6837c4880f1fa19b22abfd5ffdc4efaec9db180348f2713f8c63e656ec6), [Horizon](https://horizon-testnet.stellar.org/transactions/5ec5d6837c4880f1fa19b22abfd5ffdc4efaec9db180348f2713f8c63e656ec6), [record](tx-2.json) |
| 3 | merge | 1 | `4344d835eaa5f496ee8161faa48bb5489023a29d55980797347021e3f09d1ec2` | 6181499 | 19,800 stroops | 200 stroops | [explorer](https://stellar.expert/explorer/testnet/tx/4344d835eaa5f496ee8161faa48bb5489023a29d55980797347021e3f09d1ec2), [Horizon](https://horizon-testnet.stellar.org/transactions/4344d835eaa5f496ee8161faa48bb5489023a29d55980797347021e3f09d1ec2), [record](tx-3.json) |

What the records show:

- All three transactions succeeded. Each has `fee_account` the demo sponsor and `source_account` the closed account.
- The sponsor paid 1,500 stroops in all. The account paid nothing.
- The demo sponsor's audit log on the page lists three signed fee bumps, the same three hashes ([`audit-log.txt`](audit-log.txt)).
- Horizon answers 404 for the account.

## What the wallet showed

Each signing window named the site (`dustin-pebk.onrender.com`), the wallet's account (`GAHZ...5JMA`), the network (Test Net), the fee (`0 XLM`) and the memo (None). The connection window named the same account and network.

**A finding for the pilot guide and the recording runbook.** For transactions 1 and 2, Varial 5.53.1 first opened a warning in place of the signing window: "INSUFFICIENT FUNDS FOR FEE. Your available XLM balance is not enough to pay for the transaction fee", with one button, "Got it". After Got it, the normal window followed with Fee `0 XLM`, and Confirm signed. For transaction 3, the merge, no warning appeared.

The warning is about the account's own balance: it has no spendable XLM. It does not apply to a close: the inner transaction's fee is 0 and the sponsor's fee bump pays. A person who reads the warning as a refusal would stop here. The [pilot guide](../../../docs/pilot/README.md#4b-close-from-the-hosted-page-with-a-wallet) now says so, in step 4b.6.

## Files

| File | What it is |
|---|---|
| [`report.json`](report.json) | The page's Report JSON after the close |
| [`audit-log.txt`](audit-log.txt) | The demo sponsor's audit log as the page listed it |
| [`tx-1.json`](tx-1.json), [`tx-2.json`](tx-2.json), [`tx-3.json`](tx-3.json) | Horizon's records of the three fee bumps |
| [`account-after.json`](account-after.json) | Horizon's answer for the account after the close: status 404 |
