# Close through a sponsor server (`dustin close --sponsor-url`) 20261205T123014Z-e6-sponsor-url

Story E6-S6, the CLI's sponsor server end to end on a fresh `messy` fixture (matrix row S-HTTP; story E6-S3, acceptance criteria 5 and 6): `dustin sponsor serve` runs on a free loopback port with the fixture's fee sponsor key in its environment alone, an audit log and a kill switch file, and `dustin close --execute --sponsor-url` closes the account with the account's secret alone in its environment. The server signs every fee bump under its policy (docs/sponsor-policy.md, default limits), writes each decision to its audit log before it answers, and is stopped with SIGINT, as Ctrl-C stops it.

Written by `node scripts/evidence-cli.mjs sponsor-url`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fee sponsor's secret key reached only `dustin sponsor serve`, and the account's only `dustin close`, each through that command's environment; every file here was scanned for secret seeds and for the fixture's secret keys before it was written.

## What the reviewer should see

1. `dustin fixture verify fixture-manifest.json --snapshot fixture-verification.json` exited 0: 12 of 12 checks passed right after the build. See `fixture-verify.txt` and `fixture-verification.json`.
2. `dustin plan GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4 --to GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73 --sponsor GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` exited 0: status CLOSABLE, 3 transactions (cleanup (9 ops), convert (2 ops), merge (1 op)). See `plan.txt` and `plan.json`.
3. `dustin sponsor serve --port 0 --audit-log audit-log.jsonl --kill-switch-file sponsor-off` exited 0 once SIGINT stopped it; it had listened at `http://127.0.0.1:52627` with the fee sponsor's secret key in its environment alone (`DUSTIN_SPONSOR_SECRET`). Its start-up text, one line per decision and its stop are in `serve.txt`. `dustin sponsor info http://127.0.0.1:52627 --json` exited 0: sponsor `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` (the fixture's fee sponsor), the testnet, enabled, at most 10000 stroops per operation and 1000000 per fee bump, 2000000 per closing account and 100000000 in all, per 24 hours (the defaults of docs/sponsor-policy.md), 0 spent. See `sponsor-info.json`.
4. `dustin close GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4 --to GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73 --execute --yes --sponsor-url http://127.0.0.1:52627 --report report.json` exited 0, with `DUSTIN_ACCOUNT_SECRET` alone in its environment: report status `closed`, fee sponsor `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G`, the server's; the command itself checked the account gone ("Verifying GET /accounts/... -> 404"). See `transcript.txt`, with the receipt, and `report.json`.
5. On the explorer, each transaction of the close is a fee bump whose fee account is the server's sponsor and whose source is the account: tx 1 (cleanup, applied in ledger 6090045) [eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8](https://stellar.expert/explorer/testnet/tx/eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8); tx 2 (convert, applied in ledger 6090046) [3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7](https://stellar.expert/explorer/testnet/tx/3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7); tx 3 (merge, applied in ledger 6090047) [88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56](https://stellar.expert/explorer/testnet/tx/88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56). Horizon's records are in `tx-<n>.json`.
6. The server's audit log holds 3 lines, each a signature for this account, each written before the server answered: tx 1 is line 1, tx 2 is line 2, tx 3 is line 3. See `audit-log.jsonl`; `serve.txt` shows the same decisions on standard error.
7. Horizon answers HTTP 404 for the account afterwards ([Horizon](https://horizon-testnet.stellar.org/accounts/GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4), `account-after.json`); the destination received the merged 4.0000007 XLM (`balances.json`).

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T12:31:26.881Z |
| Case | `sponsor-url` (story E6-S6; matrix row S-HTTP and close --sponsor-url (story E6-S3, AC 5 and 6)) |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T123015Z-fab2b1 (profile messy) |
| Account | [GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4](https://stellar.expert/explorer/testnet/account/GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4) ([Horizon](https://horizon-testnet.stellar.org/accounts/GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4)) |
| Destination | [GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73](https://stellar.expert/explorer/testnet/account/GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73) ([Horizon](https://horizon-testnet.stellar.org/accounts/GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73)) |
| Fee sponsor: the key `dustin sponsor serve` signs with (fee account of every transaction of the close) | [GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G](https://stellar.expert/explorer/testnet/account/GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G) ([Horizon](https://horizon-testnet.stellar.org/accounts/GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G)) |
| Reserve sponsor (sponsors the SPTA trustline) | [GDU2VOAX7KB3EGH4KXYQ6CJUKWENGHZV4J4MEBOCESISFLBRRYTNYHVK](https://stellar.expert/explorer/testnet/account/GDU2VOAX7KB3EGH4KXYQ6CJUKWENGHZV4J4MEBOCESISFLBRRYTNYHVK) ([Horizon](https://horizon-testnet.stellar.org/accounts/GDU2VOAX7KB3EGH4KXYQ6CJUKWENGHZV4J4MEBOCESISFLBRRYTNYHVK)) |
| Issuer of DUSTA, DUSTB, DUSTC and SPTA | [GBMDIY4BHBRAVNQCD3CTRBD676XEP7A3N2I5MVDQ7DW34KSFP52MVOLX](https://stellar.expert/explorer/testnet/account/GBMDIY4BHBRAVNQCD3CTRBD676XEP7A3N2I5MVDQ7DW34KSFP52MVOLX) ([Horizon](https://horizon-testnet.stellar.org/accounts/GBMDIY4BHBRAVNQCD3CTRBD676XEP7A3N2I5MVDQ7DW34KSFP52MVOLX)) |
| Ledgers | latest before the close 6090043; after it 6090047 |
| Report status | closed |
| Plan hash of the run | `b06b24e23b876e6d82fb9346a43117d6eb727aa077e2a4136a62a8de2ba1ee52` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Sponsor server | `dustin sponsor serve` on loopback, at `http://127.0.0.1:52627` |
| Audit log | 3 lines (3 signed, 0 refused): `audit-log.jsonl` |

## Commands

Each `dustin` command ran as `node dist/cli/main.js` from this repository's build, shown here as `dustin`. The third column names the secret keys a command had in its environment, never their values; no secret was ever on a command line.

| # | Command | Secrets in its environment | Expected exit | Exit | Output |
|---|---|---|---|---|---|
| 1 | `dustin fixture create --profile messy --dir .fixture --json` | none | 0 | 0 | `fixture-create.txt`, `fixture-manifest.json` |
| 2 | `dustin fixture verify fixture-manifest.json --snapshot fixture-verification.json` | none | 0 | 0 | `fixture-verify.txt` |
| 3 | `dustin plan GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4 --to GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73 --sponsor GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` | none | 0 | 0 | `plan.txt` |
| 4 | `dustin plan GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4 --to GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73 --sponsor GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G --json` | none | 0 | 0 | `plan-json.txt`, `plan.json` |
| 5 | `dustin sponsor serve --port 0 --audit-log audit-log.jsonl --kill-switch-file sponsor-off` | `DUSTIN_SPONSOR_SECRET` | 0 | 0 | `serve.txt` |
| 6 | `dustin sponsor info http://127.0.0.1:52627 --json` | none | 0 | 0 | `sponsor-info.txt`, `sponsor-info.json` |
| 7 | `dustin close GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4 --to GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73 --execute --yes --sponsor-url http://127.0.0.1:52627 --report report.json` | `DUSTIN_ACCOUNT_SECRET` | 0 | 0 | `transcript.txt` |

## Transactions of the close

| # | Phase | Hash | Result | Ledger | Fee charged (stroops) | Fee account is the sponsor | Source is the account | Inner max_fee | Links |
|---|---|---|---|---|---|---|---|---|---|
| 1 | cleanup | `eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8` | applied | 6090045 | 1000 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8), [Horizon](https://horizon-testnet.stellar.org/transactions/eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8) |
| 2 | convert | `3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7` | applied | 6090046 | 300 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7), [Horizon](https://horizon-testnet.stellar.org/transactions/3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7) |
| 3 | merge | `88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56` | applied | 6090047 | 200 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56), [Horizon](https://horizon-testnet.stellar.org/transactions/88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56) |

## Checks

| Result | Check | Observed |
|---|---|---|
| PASS | The dry-run plan is closable and ends in the merge | status closable; transactions cleanup (9 ops), convert (2 ops), merge (1 op) |
| PASS | `dustin sponsor info --json`: the server's key is the fixture's fee sponsor; it serves the testnet, switched on, with the default limits and nothing spent | sponsor GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G; Test SDF Network ; September 2015; enabled true; protocol 1; spent 0; limits maxBaseFeeStroops 10000, maxFeePerTransactionStroops 1000000, perCloseBudgetStroops 2000000, perDayBudgetStroops 100000000, windowSeconds 86400 |
| PASS | No .env in the working directory of the commands that follow | none |
| PASS | The report says closed, verified gone, with no stop | status closed; verification HTTP 404; stop none |
| PASS | Horizon answers HTTP 404 for the account afterwards | HTTP 404 |
| PASS | Every transaction of the close on the ledger is a fee bump: fee account the sponsor, source the account, inner max_fee 0 | 3 of 3 transactions on the ledger |
| PASS | The destination's XLM grew by exactly the merged amount | 10.0000000 -> 14.0000007 XLM (+4.0000007); merged 4.0000007 XLM |
| PASS | The report names the server's sponsor as the fee sponsor of the run | report GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G; server GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G |
| PASS | The close ran with `DUSTIN_ACCOUNT_SECRET` alone in its environment: no `DUSTIN_SPONSOR_SECRET`, no .env in its working directory | its environment held `DUSTIN_ACCOUNT_SECRET`; .env in its working directory: no; exit 0 |
| PASS | Every fee bump the run posted is a "signed" line of the server's audit log | 3 of 3 fee bumps |
| PASS | Every line of the audit log is a signature of this sponsor for this account; none is a refusal | 3 lines: 3 signed, 0 refused |
| PASS | The sponsor server stopped on SIGINT and exited 0 (the end of `serve.txt`) | exit 0 |
| PASS | The reserve sponsor's num_sponsoring went from 1 to 0 (the SPTA reserve went back to it) | 1 -> 0 |

## Balances

Latest ledger before the close 6090043, after it 6090047.

- Destination `GDSD2Z2QE2QH3W2B7VJF2UUDOZFI5EVQDNXY4RCZQAVF2LB7AMPTQZ73`: 10.0000000 XLM -> 14.0000007 XLM (+4.0000007), num_sponsoring 0 -> 0.
- Reserve sponsor `GDU2VOAX7KB3EGH4KXYQ6CJUKWENGHZV4J4MEBOCESISFLBRRYTNYHVK`: 10.0000000 XLM -> 10.0000000 XLM (+0.0000000), num_sponsoring 1 -> 0.
- Fee sponsor `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G`: 9865.9997200 XLM -> 9865.9995700 XLM (-0.0001500), num_sponsoring 0 -> 0.

## Files

- `summary.md`: this page.
- `fixture-create.txt`: `dustin fixture create`: the command and its build log (public keys and hashes).
- `fixture-manifest.json`: the fixture's public manifest, as `dustin fixture create --json` printed it.
- `fixture-verify.txt`: `dustin fixture verify` on that manifest, right after the build.
- `fixture-verification.json`: what it checked (`--snapshot`); for a messy fixture the checks with `"appendixB": true` are the SOW Appendix B preconditions.
- `plan.txt`: the dry-run `dustin plan`.
- `plan-json.txt`: the same command with `--json`: its standard error and exit code.
- `plan.json`: its standard output: the plan as JSON.
- `serve.txt`: `dustin sponsor serve`: the command, its start-up text, one line per decision on standard error, and its exit code once SIGINT stopped it.
- `sponsor-info.txt`: `dustin sponsor info <url> --json`: the command, its standard error and its exit code.
- `sponsor-info.json`: its standard output: what the server says about itself (`GET /info`).
- `account-before.json`: Horizon's view of the account before the close.
- `transcript.txt`: the close through the sponsor server, `dustin close --execute --yes --sponsor-url <url> --report report.json`, with `DUSTIN_ACCOUNT_SECRET` alone in its environment, and its receipt.
- `report.json`: the close report written by `--report`, with both envelopes of every transaction as XDR.
- `audit-log.jsonl`: the sponsor server's audit log: one JSON line per decision, on disk before each answer.
- `account-after.json`: Horizon's answer for the account after the close: status and body.
- `balances.json`: XLM, num_sponsoring and trustlines of each role before and after, and the ledgers.
- `tx-1.json`: Horizon's record of transaction 1, eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8.
- `tx-2.json`: Horizon's record of transaction 2, 3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7.
- `tx-3.json`: Horizon's record of transaction 3, 88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56.

Explorer and Horizon links resolve only until the next testnet reset (scheduled for 2026-12-16), which deletes every account and transaction; the JSON, the XDR and the transcripts in this directory are the durable record.
