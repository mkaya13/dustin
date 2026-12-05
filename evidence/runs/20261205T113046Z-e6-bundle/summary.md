# Signing bundle signed with the Stellar CLI, submitted through a sponsor server 20261205T113046Z-e6-bundle

Story E6-S6, the signing bundle end to end on a fresh `messy` fixture (matrix rows W-04 and W-05; story E6-S3, acceptance criteria 3 and 4). `dustin close --export-unsigned` writes the close's transactions, unsigned, with no secret in its environment; the Stellar CLI signs each one (`stellar tx sign --network testnet`, the account's key in its environment only), the script puts each signed envelope into a copy of the bundle, and `dustin submit --sponsor-url` submits it through `dustin sponsor serve`, with no secret in its environment either: the CLI builds the fee bump around each transaction the account signed, and the server, which holds the fee sponsor's key, signs that fee bump under its policy. The same submission is then run again, and finds everything done.

Written by `node scripts/evidence-cli.mjs bundle`. Public data only: public keys, hashes, envelopes and Horizon JSON. No `dustin` command but `dustin sponsor serve` was given a secret key: the fee sponsor's reached that server through its environment, and the account's reached only `stellar tx sign`, as `STELLAR_SIGN_WITH_KEY` in that command's environment; every file here was scanned for secret seeds and for the fixture's secret keys before it was written.

## What the reviewer should see

1. `dustin fixture verify fixture-manifest.json --snapshot fixture-verification.json` exited 0: 12 of 12 checks passed right after the build. See `fixture-verify.txt` and `fixture-verification.json`.
2. `dustin plan GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ --to GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV --sponsor GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75` exited 0: status CLOSABLE, 3 transactions (cleanup (9 ops), convert (2 ops), merge (1 op)). See `plan.txt` and `plan.json`.
3. `dustin sponsor serve --port 0 --audit-log audit-log.jsonl --kill-switch-file sponsor-off` exited 0 once SIGINT stopped it; it had listened at `http://127.0.0.1:63794` with the fee sponsor's secret key in its environment alone (`DUSTIN_SPONSOR_SECRET`). Its start-up text, one line per decision and its stop are in `serve.txt`. `dustin sponsor info http://127.0.0.1:63794 --json` exited 0: sponsor `GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75` (the fixture's fee sponsor), the testnet, enabled, at most 10000 stroops per operation and 1000000 per fee bump, 2000000 per closing account and 100000000 in all, per 24 hours (the defaults of docs/sponsor-policy.md), 0 spent. See `sponsor-info.json`.
4. `dustin close GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ --to GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV --export-unsigned bundle-unsigned.json` exited 0, with no secret in its environment: "Nothing was signed or submitted"; the bundle holds 3 transactions (cleanup, 9 operations, sequence 26153438844813317; convert, 2 operations, sequence 26153438844813318; merge, 1 operation, sequence 26153438844813319), each with fee 0 and no signature, valid until 2026-12-05T12:31:43.000Z by the ledger's clock, and names no fee sponsor (no `--sponsor`), so the sponsor that submits pays. The account's sequence number was 26153438844813316 before the export and 26153438844813316 after it. See `transcript-export.txt` and `bundle-unsigned.json`.
5. Each transaction was signed with the Stellar CLI (stellar 30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390)): `stellar tx sign --network testnet`, the transaction's `xdr` on standard input and the account's secret key in `STELLAR_SIGN_WITH_KEY` in that command's environment only; 3 commands, each exited 0, and each printed the hash of the bundle's transaction it signed. The signed envelopes went into `bundle-signed.json`, a copy of the bundle with each `signedXdr` added and nothing else changed, which the library's `parseSigningBundle` accepts. See `transcript-sign.txt`.
6. `dustin submit bundle-signed.json --sponsor-url http://127.0.0.1:63794 --yes --report report.json` exited 0, with no secret in its environment: report status `closed`, fee sponsor `GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75`, the server's; tx 1 (cleanup, applied in ledger 6089332) [9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7](https://stellar.expert/explorer/testnet/tx/9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7); tx 2 (convert, applied in ledger 6089333) [7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36](https://stellar.expert/explorer/testnet/tx/7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36); tx 3 (merge, applied in ledger 6089334) [f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d](https://stellar.expert/explorer/testnet/tx/f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d), each a fee bump paid by the server's sponsor around the transaction the Stellar CLI signed (Horizon's inner hash is the bundle's). See `transcript.txt`, `report.json` and `tx-<n>.json`.
7. The server's audit log holds 3 lines, each a signature for this account, each written before the server answered: tx 1 is line 1, tx 2 is line 2, tx 3 is line 3. See `audit-log.jsonl`; `serve.txt` shows the same decisions on standard error.
8. `dustin submit bundle-signed.json --sponsor-url http://127.0.0.1:63794 --yes --report report-resubmit.json` exited 0: it found every transaction on the ledger by its inner hash ("applied earlier"), posted nothing (0 fee bumps; status `closed`) and asked the server to sign nothing (the audit log had 3 lines before and 3 after). See `transcript-resubmit.txt` and `report-resubmit.json`.
9. Horizon answers HTTP 404 for the account afterwards ([Horizon](https://horizon-testnet.stellar.org/accounts/GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ), `account-after.json`); the destination received the merged 4.0000007 XLM (`balances.json`).

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T11:32:03.887Z |
| Case | `bundle` (story E6-S6; matrix rows W-04 and W-05 (story E6-S3, AC 3 and 4), with `dustin sponsor serve`) |
| Network passphrase | `Test SDF Network ; September 2015` |
| Horizon | https://horizon-testnet.stellar.org |
| Fixture | messy-20261205T113047Z-8d3e72 (profile messy) |
| Account | [GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ](https://stellar.expert/explorer/testnet/account/GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ) ([Horizon](https://horizon-testnet.stellar.org/accounts/GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ)) |
| Destination | [GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV](https://stellar.expert/explorer/testnet/account/GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV) ([Horizon](https://horizon-testnet.stellar.org/accounts/GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV)) |
| Fee sponsor: the key `dustin sponsor serve` signs with (fee account of every transaction of the close) | [GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75](https://stellar.expert/explorer/testnet/account/GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75) ([Horizon](https://horizon-testnet.stellar.org/accounts/GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75)) |
| Reserve sponsor (sponsors the SPTA trustline) | [GCGQPAXWLRXMM7JMXBK3JUXRTF262J7KOSMPR7SWCCEYE7RONSI6TQUL](https://stellar.expert/explorer/testnet/account/GCGQPAXWLRXMM7JMXBK3JUXRTF262J7KOSMPR7SWCCEYE7RONSI6TQUL) ([Horizon](https://horizon-testnet.stellar.org/accounts/GCGQPAXWLRXMM7JMXBK3JUXRTF262J7KOSMPR7SWCCEYE7RONSI6TQUL)) |
| Issuer of DUSTA, DUSTB, DUSTC and SPTA | [GAKSYEWVUQGYITSNUGINYDCUAVY3NE7HXEUTYNN3A2C5SRUHWVTFTFHH](https://stellar.expert/explorer/testnet/account/GAKSYEWVUQGYITSNUGINYDCUAVY3NE7HXEUTYNN3A2C5SRUHWVTFTFHH) ([Horizon](https://horizon-testnet.stellar.org/accounts/GAKSYEWVUQGYITSNUGINYDCUAVY3NE7HXEUTYNN3A2C5SRUHWVTFTFHH)) |
| Ledgers | latest before the close 6089330; after it 6089334 |
| Report status | closed |
| Plan hash of the run | `7a336f294b2ece4bc620207c6413e86e002548e5141d6eb30f9a97f99491a396` |
| Merged XLM (from the merge result) | 4.0000007 |
| Fees paid by the account / by the sponsor | 0 / 1500 stroops |
| Horizon for the account afterwards | HTTP 404 |
| Sponsor server | `dustin sponsor serve` on loopback, at `http://127.0.0.1:63794` |
| Audit log | 3 lines (3 signed, 0 refused): `audit-log.jsonl` |

## Commands

Each `dustin` command ran as `node dist/cli/main.js` from this repository's build, shown here as `dustin`; `stellar` is the Stellar CLI. The third column names the secret keys a command had in its environment, never their values; no secret was ever on a command line.

| # | Command | Secrets in its environment | Expected exit | Exit | Output |
|---|---|---|---|---|---|
| 1 | `dustin fixture create --profile messy --dir .fixture --json` | none | 0 | 0 | `fixture-create.txt`, `fixture-manifest.json` |
| 2 | `dustin fixture verify fixture-manifest.json --snapshot fixture-verification.json` | none | 0 | 0 | `fixture-verify.txt` |
| 3 | `dustin plan GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ --to GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV --sponsor GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75` | none | 0 | 0 | `plan.txt` |
| 4 | `dustin plan GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ --to GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV --sponsor GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75 --json` | none | 0 | 0 | `plan-json.txt`, `plan.json` |
| 5 | `dustin sponsor serve --port 0 --audit-log audit-log.jsonl --kill-switch-file sponsor-off` | `DUSTIN_SPONSOR_SECRET` | 0 | 0 | `serve.txt` |
| 6 | `dustin sponsor info http://127.0.0.1:63794 --json` | none | 0 | 0 | `sponsor-info.txt`, `sponsor-info.json` |
| 7 | `dustin close GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ --to GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV --export-unsigned bundle-unsigned.json` | none | 0 | 0 | `transcript-export.txt` |
| 8 | `stellar tx sign --network testnet` | `STELLAR_SIGN_WITH_KEY` (the account's secret key) | 0 | 0 | `transcript-sign.txt` |
| 9 | `stellar tx sign --network testnet` | `STELLAR_SIGN_WITH_KEY` (the account's secret key) | 0 | 0 | `transcript-sign.txt` |
| 10 | `stellar tx sign --network testnet` | `STELLAR_SIGN_WITH_KEY` (the account's secret key) | 0 | 0 | `transcript-sign.txt` |
| 11 | `dustin submit bundle-signed.json --sponsor-url http://127.0.0.1:63794 --yes --report report.json` | none | 0 | 0 | `transcript.txt` |
| 12 | `dustin submit bundle-signed.json --sponsor-url http://127.0.0.1:63794 --yes --report report-resubmit.json` | none | 0 | 0 | `transcript-resubmit.txt` |

## Transactions of the close

| # | Phase | Hash | Result | Ledger | Fee charged (stroops) | Fee account is the sponsor | Source is the account | Inner max_fee | Links |
|---|---|---|---|---|---|---|---|---|---|
| 1 | cleanup | `9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7` | applied | 6089332 | 1000 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7), [Horizon](https://horizon-testnet.stellar.org/transactions/9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7) |
| 2 | convert | `7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36` | applied | 6089333 | 300 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36), [Horizon](https://horizon-testnet.stellar.org/transactions/7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36) |
| 3 | merge | `f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d` | applied | 6089334 | 200 | yes (sponsor) | yes | 0 | [explorer](https://stellar.expert/explorer/testnet/tx/f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d), [Horizon](https://horizon-testnet.stellar.org/transactions/f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d) |

## Checks

| Result | Check | Observed |
|---|---|---|
| PASS | The dry-run plan is closable and ends in the merge | status closable; transactions cleanup (9 ops), convert (2 ops), merge (1 op) |
| PASS | `dustin sponsor info --json`: the server's key is the fixture's fee sponsor; it serves the testnet, switched on, with the default limits and nothing spent | sponsor GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75; Test SDF Network ; September 2015; enabled true; protocol 1; spent 0; limits maxBaseFeeStroops 10000, maxFeePerTransactionStroops 1000000, perCloseBudgetStroops 2000000, perDayBudgetStroops 100000000, windowSeconds 86400 |
| PASS | No .env in the working directory of the commands that follow | none |
| PASS | The export says nothing was signed or submitted, and the account's sequence number did not move | "Nothing was signed or submitted"; sequence 26153438844813316 before, 26153438844813316 after |
| PASS | bundle-unsigned.json: a closable bundle of this account and destination that ends in the merge; each transaction unsigned, fee 0, from the account, at consecutive sequence numbers from the next one | dustin-signing-bundle; plan status closable; 3 transactions (cleanup, convert, merge) from sequence 26153438844813317; each unsigned, fee 0 |
| PASS | bundle-signed.json is bundle-unsigned.json with a `signedXdr` added to each transaction, nothing else changed | 3 of 3 transactions carry a signedXdr; everything else is identical |
| PASS | Each signed envelope is the exported transaction (same hash) with one valid signature, the account's; the Stellar CLI printed that hash when it signed | 3 of 3: one valid signature of the account each |
| PASS | The library's `parseSigningBundle` accepts bundle-signed.json | accepted |
| PASS | The report says closed, verified gone, with no stop | status closed; verification HTTP 404; stop none |
| PASS | Horizon answers HTTP 404 for the account afterwards | HTTP 404 |
| PASS | Every transaction of the close on the ledger is a fee bump: fee account the sponsor, source the account, inner max_fee 0 | 3 of 3 transactions on the ledger |
| PASS | The destination's XLM grew by exactly the merged amount | 10.0000000 -> 14.0000007 XLM (+4.0000007); merged 4.0000007 XLM |
| PASS | The report names the server's sponsor as the fee sponsor of the run | report GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75; server GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75 |
| PASS | Each transaction on the ledger carries a transaction of the bundle, in order (Horizon's inner hash is the bundle's hash) | 3 on the ledger, 3 in the bundle; 3 match in order |
| PASS | The export and both submissions ran with no secret in their environment, and no .env in their working directory | the export: none; the submission: none; the same submission again: none; .env: no |
| PASS | Every fee bump the run posted is a "signed" line of the server's audit log | 3 of 3 fee bumps |
| PASS | Every line of the audit log is a signature of this sponsor for this account; none is a refusal | 3 lines: 3 signed, 0 refused |
| PASS | The same `dustin submit` again posted nothing and exited 0: every transaction applied earlier, found by its inner hash, and the server was asked to sign nothing | exit 0; status closed; 0 posted; 3 of 3 applied earlier, found by inner hash; audit log lines 3 before, 3 after |
| PASS | The sponsor server stopped on SIGINT and exited 0 (the end of `serve.txt`) | exit 0 |

## Balances

Latest ledger before the close 6089330, after it 6089334.

- Destination `GDYOXQEIBOHHXZP4YML7C6G4DDURUFTRU4C3T5OONVIVB7Y2I24X4NTV`: 10.0000000 XLM -> 14.0000007 XLM (+4.0000007), num_sponsoring 0 -> 0.
- Reserve sponsor `GCGQPAXWLRXMM7JMXBK3JUXRTF262J7KOSMPR7SWCCEYE7RONSI6TQUL`: 10.0000000 XLM -> 10.0000000 XLM (+0.0000000), num_sponsoring 1 -> 0.
- Fee sponsor `GBO5PVYWWAQCUPPNQ2KOUKWALGBQSMGRVTVQUYLUTA7YUPYUBJWSAQ75`: 9865.9997200 XLM -> 9865.9995700 XLM (-0.0001500), num_sponsoring 0 -> 0.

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
- `transcript-export.txt`: `dustin close --export-unsigned bundle-unsigned.json`, with no secret in its environment: the plan, the bundle's transactions and how to sign them.
- `bundle-unsigned.json`: the signing bundle it wrote: each transaction unsigned, with fee 0 and the bundle's upper time bound.
- `transcript-sign.txt`: the Stellar CLI's version, then `stellar tx sign --network testnet` for each transaction of the bundle, the account's secret key in its environment only.
- `bundle-signed.json`: `bundle-unsigned.json` with each transaction's signed envelope added as `signedXdr`; nothing else changed.
- `transcript.txt`: `dustin submit bundle-signed.json --sponsor-url <url> --yes --report report.json`, with no secret in its environment, and its receipt.
- `report.json`: the bundle report written by `--report`: for every fee bump posted its hash, inner hash, ledger, fee and envelopes as XDR.
- `transcript-resubmit.txt`: the same `dustin submit` again: it finds every transaction on the ledger by its inner hash and posts nothing.
- `report-resubmit.json`: its bundle report: no fee bump posted, every transaction applied earlier.
- `audit-log.jsonl`: the sponsor server's audit log: one JSON line per decision, on disk before each answer.
- `account-after.json`: Horizon's answer for the account after the close: status and body.
- `balances.json`: XLM, num_sponsoring and trustlines of each role before and after, and the ledgers.
- `tx-1.json`: Horizon's record of transaction 1, 9de0191ed073fc413ab6ab5b83db6d42d1a0d7fe3bb75834f266a8f532b200c7.
- `tx-2.json`: Horizon's record of transaction 2, 7dd0f1c157ccb4fe1256ceaf727acc7673b300b4de042ec83a3146bc8c1ffb36.
- `tx-3.json`: Horizon's record of transaction 3, f2a494319bf6a6848bdfb52909bf94a55e9cddf02037b215194d45d98fac391d.

Explorer and Horizon links resolve only until the next testnet reset (scheduled for 2026-12-16), which deletes every account and transaction; the JSON, the XDR and the transcripts in this directory are the durable record.
