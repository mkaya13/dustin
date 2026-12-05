# The sponsor policy's guards through `dustin sponsor serve` 20261205T113231Z-e6-guards

Story E6-S6: each guard of the sponsor policy (docs/sponsor-policy.md, matrix rows G-01 to G-07) met through the real server, `dustin sponsor serve`, one request each, over HTTP on a loopback port. The script built every request itself with `@stellar/stellar-sdk`: closing accounts that are fresh keys, never funded; inner transactions with fee 0, one operation and an upper time bound five minutes ahead, unless the request is about that; and the fee bump around each, its fee source the server's sponsor. The sponsor is a fresh key too, never funded: the sponsor never reads the ledger to sign (`createSponsorService`, src/sponsor/service.ts, signs with a keypair in memory and keeps its budgets itself), so it needs no account. Its budgets are set small, so that G-04 and G-05 are reached in a few requests: `--max-base-fee 1000 --per-close-budget 500 --per-day-budget 1000`. Nothing in this run was submitted to the network.

Written by `node scripts/evidence-cli.mjs guards`. Public data only: public keys, hashes, envelopes and the server's answers. The throwaway sponsor's secret key reached only `dustin sponsor serve`, through its environment; the accounts' keys never left this script, which signed with them in memory. Every file here was scanned for secret seeds and for each of the run's secret keys before it was written.

## What the reviewer should see

1. `dustin sponsor serve` ran twice with the same flags, the throwaway sponsor's secret key in its environment alone (`DUSTIN_SPONSOR_SECRET`): first at `http://127.0.0.1:63872`, then, for the restart, at `http://127.0.0.1:63876`; SIGINT stopped each, and they exited 0 and 0. Their start-up text, one line per decision on standard error and their stops are in `serve.txt`. Request 1, `GET /info`: HTTP 200, sponsor `GD6Z6VXJHRTNHAXT3METG4BERU7KH3BWSIK3YMXGKUQZVNTYFSR2DFAO`, enabled true, 0 stroops spent, at most 1,000 stroops per operation, 500 per closing account and 1,000 in all per 24 hours.
2. The baseline, request 2: A's fee bump around the removal of a data entry, signed by A, fee 200 (a bid of 100 per operation), is signed: HTTP 200, the same fee bump back with one signature, the sponsor's, valid for its hash; audit line 1, `signed`, the window at 200 stroops.
3. G-02, the operation allow-list: request 3, P's plain payment of 1 XLM to Q, is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list`: "The sponsor's policy refuses this fee bump (operation-allow-list): operation 1 of 1 (payment) sends XLM; only the merge moves the account's XLM." Request 4, X's removal of a data entry with no upper time bound (maxTime 0), is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list`: "The sponsor's policy refuses this fee bump (operation-allow-list): the inner transaction has no upper time bound, so the fee bump could be charged at any time; the sponsor signs only transactions that expire within its budget window (24 hours)." Each left one `refused` line in the audit log.
4. G-01, proof of control: request 5, U's removal of a data entry that U did not sign, is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `proof-of-control`: "The sponsor's policy refuses this fee bump (proof-of-control): the inner transaction carries no valid signature of its source account GADJVYJ55STZH7LJ6RLPQFGJCPIYQ7AHINZBFTNASCDONVESNFRHK7GO, so nothing shows the request comes from the account's holder."
5. G-03, the fee cap: request 6 bids 1,001 stroops per operation (fee 2,002), over the cap of 1,000 that `--max-base-fee` set, and is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `fee-cap`: "The sponsor's policy refuses this fee bump (fee-cap): its bid of 1001 stroops per operation (2002 stroops for 1 operations + 1) is above the cap of 1000 stroops per operation."
6. G-04, the per-close budget of 500 stroops: request 7, A's second fee bump (sequence 2), is signed (A's bids at 400); request 8, its third (sequence 3), is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `per-close-budget`: "The sponsor's policy refuses this fee bump (per-close-budget): signing it (bid 200 stroops) would bring the bids counted for GDTRZTZND66P5M2ADVZH25DPPCRHLSHLZIDJITUEFBZGU3M6US3JRQHA in the last 24 hours from 400 to 600 stroops, above the per-close budget of 500 stroops."
7. G-05, the per-day budget of 1,000 stroops: requests 9 and 10, B's and C's, are signed (the window at 600, then 800); request 11, D's bid of 200 per operation (fee 400), within D's own 500, is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `per-day-budget`: "The sponsor's policy refuses this fee bump (per-day-budget): signing it (bid 400 stroops) would bring the bids counted for all accounts in the last 24 hours from 800 to 1200 stroops, above the per-day budget of 1000 stroops."
8. G-06, the kill switch: with the file `sponsor-off` created, request 12, `GET /info`, says enabled false (HTTP 200); request 13, E's fee bump, which no other guard refuses, is refused with HTTP 503 `SPONSOR_DISABLED`, guard `kill-switch`: "The sponsor is switched off (its kill switch is on); nothing was signed." It left one `refused` line. With the file deleted, request 14 says enabled true again, the window still at 800 stroops.
9. G-07, the audit log fails closed: the server writes its audit log to `log/audit-log.jsonl`, on a disk image the script attached at `log/`; with the server running, the script detached that image by force (`hdiutil detach -force`), as a disk that fails or is pulled, so the server's next write to its open log fails. Request 15, E's same fee bump again, which every other guard lets through, is refused with HTTP 403 `SPONSOR_POLICY_REFUSED`, guard `audit-log`: "The sponsor's audit log could not record its decision (EIO: i/o error, write), so it refuses the request: its signature was withheld." The answer carries no signature, and the bid was taken back: request 16, `GET /info`, still says 800 stroops spent. No line could be written for it, and the server printed none on standard error either. Attached again, the log held its 11 earlier lines, intact. Making the file read-only (`chmod 0444`) would not cause this refusal: the server opens its log once, when it starts, and a file's mode is checked only when it is opened, so its writes to the open file go on.
10. The restart: the second run's start-up text says it read 11 earlier records back from the audit log (the log held 11) and that 800 stroops were spent in the current window; request 17, `GET /info`, says 800, the 800 of request 16 before the restart (HTTP 200). The budgets outlive a restart through the audit log.
11. Request 18, E's same fee bump once more, now that the log can be written, is signed: HTTP 200, the same fee bump back with one signature, the sponsor's, valid for its hash; audit line 12, `signed`, the window at 1,000 of 1,000 stroops: G-07 refused it only because its decision could not be recorded.
12. CORS: request 19, the preflight a browser sends before `POST /sign` from the allowed origin `https://dustin-pebk.onrender.com`, is answered with HTTP 204 and `access-control-allow-origin: https://dustin-pebk.onrender.com`, `access-control-allow-methods: GET, POST, OPTIONS`, `access-control-allow-headers: Content-Type, Accept`, `access-control-allow-private-network: true`; request 20, the same from `https://example.com`, is refused with HTTP 403 `CONFIG_INVALID`: "Browser pages from `https://example.com` may not use this sponsor." Its answer carries no `access-control-allow-origin` header, so a browser keeps it from that page. Neither left an audit line: no request reached the policy.
13. Nothing reached the network: the script sent every envelope to the sponsor server alone, and Horizon answers 404 for 22 of the 22 fee-bump and inner hashes of the requests, and for 11 of the 11 accounts, the sponsor's included (`requests.json`, under `horizon`). Every request, its envelope as XDR, the answer and its audit lines are in `requests.json`; the server's audit log is `audit-log.jsonl`.

## Run

| Field | Value |
|---|---|
| Captured (UTC) | 2026-12-05T11:32:41.619Z |
| Case | `guards` (story E6-S6; matrix rows G-01 to G-07 (docs/sponsor-policy.md), through the CLI) |
| Network passphrase | `Test SDF Network ; September 2015` |
| Sponsor | `GD6Z6VXJHRTNHAXT3METG4BERU7KH3BWSIK3YMXGKUQZVNTYFSR2DFAO`, a fresh key, never funded (Horizon: HTTP 404) |
| Server flags, both runs | `--port 0 --audit-log log/audit-log.jsonl --kill-switch-file sponsor-off --max-base-fee 1000 --per-close-budget 500 --per-day-budget 1000 --allow-origin https://dustin-pebk.onrender.com` |
| Server runs | 1: `http://127.0.0.1:63872`; 2 (the restart): `http://127.0.0.1:63876` |
| Audit log | `log/audit-log.jsonl`, on a 2 MiB HFS+ disk image the script made (`hdiutil create`) and attached at `log/` (`hdiutil attach`); copied here as `audit-log.jsonl`: 12 lines (5 signed, 7 refused) |
| Requests | 20, 20 as expected |
| Submitted to the network | nothing: Horizon answers 404 for 22 of the 22 fee-bump and inner hashes of the requests |

## Accounts

The closing accounts of the requests: fresh keys, never funded, with which the script signed in memory. Not linked: none of them has an account on the ledger.

| Label | Account | Role | Horizon |
|---|---|---|---|
| A | `GDTRZTZND66P5M2ADVZH25DPPCRHLSHLZIDJITUEFBZGU3M6US3JRQHA` | baseline, then G-04 (sequence numbers 1, 2 and 3) | HTTP 404 |
| P | `GDC2RMP5ZSE2JFHV2KEFT5SHLQW3SRLKCARAHHSXTKTJYMCOQBEGGUNS` | G-02: a plain XLM payment | HTTP 404 |
| Q | `GDY2HG7K7CPPQPFL35DY4MZ2UESMAZFJP4J32VKB3ZILT5BGSBLSBJDS` | the payee of P's payment (not a closing account) | HTTP 404 |
| X | `GBYSM3GKN7RWDGWNJLEKWWVYGNFKZSSV2J6R4MW6WNOGFCMFQ66OY6C5` | G-02: no upper time bound | HTTP 404 |
| U | `GADJVYJ55STZH7LJ6RLPQFGJCPIYQ7AHINZBFTNASCDONVESNFRHK7GO` | G-01: not signed | HTTP 404 |
| F | `GCPEI6YFTP5IOEKCQXDH3CPAHC5Y7WIECVYYMIJGIZ6U4FXGQOCUQ7JY` | G-03: a bid above the fee cap | HTTP 404 |
| B | `GAFIUGBS6BNMQZPRJBXOTVPI63YE2XMLVV7VU6GF3OE4RV5VVB7UE3TY` | G-05 | HTTP 404 |
| C | `GA6VN56A6MB7IA2KCLSWJRUNN5USD7TRNR5NUGRXEEFT7ALUFM5TN4PH` | G-05 | HTTP 404 |
| D | `GCHWLE74EZVUST3SPP2TOF4EZ5XRXKAL6T65SVDID7V7F2UELDGLHQLL` | G-05: the request past the per-day budget | HTTP 404 |
| E | `GDPMAFREEU5HEMX2ZN6I3PE7G6X3GAWEYIANQND4DXQ62FCXD2LAUV32` | G-06, G-07, and once more after the restart | HTTP 404 |

## Commands

Each `dustin` command ran as `node dist/cli/main.js` from this repository's build, shown here as `dustin`. The third column names the secret keys a command had in its environment, never their values; no secret was ever on a command line.

| # | Command | Secrets in its environment | Expected exit | Exit | Output |
|---|---|---|---|---|---|
| 1 | `dustin sponsor serve --port 0 --audit-log log/audit-log.jsonl --kill-switch-file sponsor-off --max-base-fee 1000 --per-close-budget 500 --per-day-budget 1000 --allow-origin https://dustin-pebk.onrender.com` | `DUSTIN_SPONSOR_SECRET` | 0 | 0 | `serve.txt` |
| 2 | `dustin sponsor serve --port 0 --audit-log log/audit-log.jsonl --kill-switch-file sponsor-off --max-base-fee 1000 --per-close-budget 500 --per-day-budget 1000 --allow-origin https://dustin-pebk.onrender.com` | `DUSTIN_SPONSOR_SECRET` | 0 | 0 | `serve.txt` |

## Requests

In the order sent, over HTTP to the server's loopback URL; `requests.json` holds each with its envelope as XDR, its hashes, the request's and the answer's headers, the answer's body and the audit lines it left. Fee bumps are named by the first 12 hex digits of their hash: none of these envelopes was ever on the ledger.

| # | Server run | Guard | Request | Fee bump | HTTP | Answer | Audit line | As expected |
|---|---|---|---|---|---|---|---|---|
| 1 | 1 | start | GET /info at the start | - | 200 | enabled true, 0 stroops spent | - | yes |
| 2 | 1 | baseline | `POST /sign`: A, sequence 1: remove a data entry; signed by A; bid 100 per operation (fee 200) | `3a522cb7a736…` | 200 | signed: one signature, the sponsor's | 1: signed | yes |
| 3 | 1 | G-02 | `POST /sign`: P, sequence 1: pay 1 XLM to Q, a plain payment; signed by P; fee 200 | `c7d10b5c77cf…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list` | 2: refused, `operation-allow-list` | yes |
| 4 | 1 | G-02 | `POST /sign`: X, sequence 1: remove a data entry; signed by X; no upper time bound (maxTime 0); fee 200 | `3762d97aff73…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list` | 3: refused, `operation-allow-list` | yes |
| 5 | 1 | G-01 | `POST /sign`: U, sequence 1: remove a data entry; NOT signed by U; fee 200 | `d725d980f010…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `proof-of-control` | 4: refused, `proof-of-control` | yes |
| 6 | 1 | G-03 | `POST /sign`: F, sequence 1: remove a data entry; signed by F; bid 1,001 per operation (fee 2,002), over the cap of 1,000 | `a87a2006377a…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `fee-cap` | 5: refused, `fee-cap` | yes |
| 7 | 1 | G-04 | `POST /sign`: A, sequence 2: remove a data entry; signed by A; fee 200 (A's bids: 400 of 500) | `8790d96fb939…` | 200 | signed: one signature, the sponsor's | 6: signed | yes |
| 8 | 1 | G-04 | `POST /sign`: A, sequence 3: remove a data entry; signed by A; fee 200 (A's bids would be 600 of 500) | `48c80e3e7bdc…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `per-close-budget` | 7: refused, `per-close-budget` | yes |
| 9 | 1 | G-05 | `POST /sign`: B, sequence 1: remove a data entry; signed by B; fee 200 (the window: 600 of 1,000) | `90dd9f1c305c…` | 200 | signed: one signature, the sponsor's | 8: signed | yes |
| 10 | 1 | G-05 | `POST /sign`: C, sequence 1: remove a data entry; signed by C; fee 200 (the window: 800 of 1,000) | `01f4599ef88a…` | 200 | signed: one signature, the sponsor's | 9: signed | yes |
| 11 | 1 | G-05 | `POST /sign`: D, sequence 1: remove a data entry; signed by D; bid 200 per operation (fee 400): D's own 400 is within its 500, the window would be 1,200 of 1,000 | `90eab96f2b75…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `per-day-budget` | 10: refused, `per-day-budget` | yes |
| 12 | 1 | G-06 | GET /info while the file sponsor-off exists | - | 200 | enabled false, 800 stroops spent | - | yes |
| 13 | 1 | G-06 | `POST /sign`: E, sequence 1: remove a data entry; signed by E; fee 200 (within every budget), while sponsor-off exists | `03a61e919350…` | 503 | `SPONSOR_DISABLED`, guard `kill-switch` | 11: refused, `kill-switch` | yes |
| 14 | 1 | G-06 | GET /info once sponsor-off is deleted | - | 200 | enabled true, 800 stroops spent | - | yes |
| 15 | 1 | G-07 | `POST /sign`: E, sequence 1, the same fee bump again, while the disk image of the audit log is detached | `03a61e919350…` | 403 | `SPONSOR_POLICY_REFUSED`, guard `audit-log` | none: the log could not be written | yes |
| 16 | 1 | G-07 | GET /info after that refusal, and before the restart | - | 200 | enabled true, 800 stroops spent | - | yes |
| 17 | 2 | restart | GET /info after the restart on the same audit log | - | 200 | enabled true, 800 stroops spent | - | yes |
| 18 | 2 | G-07, after | `POST /sign`: E, sequence 1, the same fee bump once more, now that the log can be written | `03a61e919350…` | 200 | signed: one signature, the sponsor's | 12: signed | yes |
| 19 | 2 | CORS | `OPTIONS /sign`, a preflight from `https://dustin-pebk.onrender.com` | - | 204 | allow-origin `https://dustin-pebk.onrender.com`, private network true | - | yes |
| 20 | 2 | CORS | `OPTIONS /sign`, a preflight from `https://example.com` | - | 403 | `CONFIG_INVALID` | - | yes |

## Checks

| Result | Check | Observed |
|---|---|---|
| PASS | GET /info at the start: the limits of the flags, switched on, nothing spent | #1 HTTP 200 |
| PASS | Baseline: a close-shaped fee bump is signed (HTTP 200) with one valid signature of the sponsor, and audited as signed | #2 HTTP 200 |
| PASS | G-02, the operation allow-list: a plain XLM payment, and a transaction with no upper time bound, are refused (HTTP 403, guard operation-allow-list) | #3 HTTP 403 SPONSOR_POLICY_REFUSED (operation-allow-list), #4 HTTP 403 SPONSOR_POLICY_REFUSED (operation-allow-list) |
| PASS | G-01, proof of control: an inner transaction its account did not sign is refused (HTTP 403, guard proof-of-control) | #5 HTTP 403 SPONSOR_POLICY_REFUSED (proof-of-control) |
| PASS | G-03, the fee cap: a bid of 1,001 stroops per operation, over the cap of 1,000, is refused (HTTP 403, guard fee-cap) | #6 HTTP 403 SPONSOR_POLICY_REFUSED (fee-cap) |
| PASS | G-04, the per-close budget: A's second fee bump is signed (400 of 500), its third refused (HTTP 403, guard per-close-budget) | #7 HTTP 200, #8 HTTP 403 SPONSOR_POLICY_REFUSED (per-close-budget) |
| PASS | G-05, the per-day budget: B and C are signed (800 of 1,000), D's 400 refused (HTTP 403, guard per-day-budget) | #9 HTTP 200, #10 HTTP 200, #11 HTTP 403 SPONSOR_POLICY_REFUSED (per-day-budget) |
| PASS | G-06, the kill switch: while its file exists GET /info says enabled false and POST /sign is refused (HTTP 503, SPONSOR_DISABLED); once it is deleted, enabled true | #12 HTTP 200, #13 HTTP 503 SPONSOR_DISABLED (kill-switch), #14 HTTP 200 |
| PASS | G-07, the audit log fails closed: with its disk image detached, a request no other guard refuses is refused (HTTP 403, guard audit-log) without a signature, its bid taken back; every earlier line is intact once the image is attached again | #15 HTTP 403 SPONSOR_POLICY_REFUSED (audit-log), #16 HTTP 200; the log held 11 lines before the image was detached and 11 once it was attached again |
| PASS | Restart: the second run reads every line of the audit log back, and its window holds what the first run's held | the start-up text: 11 earlier records read back (the log held 11), 800 stroops spent; before the restart 800; #17 HTTP 200 |
| PASS | After the restart, the fee bump G-07 refused is signed (HTTP 200): it was refused only because its decision could not be recorded | #18 HTTP 200 |
| PASS | CORS: a preflight from the allowed origin is answered with that origin, and Private Network Access; one from another origin is refused (HTTP 403) | #19 HTTP 204, #20 HTTP 403 CONFIG_INVALID |
| PASS | The audit log holds exactly one line per decision, in the order of the requests, each naming the request's envelope; the G-07 refusal has none | 12 lines (5 signed, 7 refused) for 12 decisions recorded; each line is the one its request left |
| PASS | No refused answer carries a signature | 9 refusals, 0 with a signature |
| PASS | Nothing reached the ledger: Horizon answers 404 for every fee-bump and inner hash of the requests | 22 of 22 hashes answer 404 |
| PASS | The sponsor and every account of the requests have no account on the ledger: Horizon answers 404 for each, so the sponsor signed without one | 11 of 11 accounts answer 404 |
| PASS | The sponsor server stopped on SIGINT and exited 0 (the end of `serve.txt`) | exit 0, 0 |

## Files

- `summary.md`: this page.
- `serve.txt`: both runs of `dustin sponsor serve`, the second one the restart: each command, its start-up text, one line per decision on standard error, and its exit code once SIGINT stopped it.
- `audit-log.jsonl`: the server's audit log, copied out of its disk image at the end: one JSON line per decision of both runs, each on disk before its answer.
- `requests.json`: every request this script sent to the server, in order: the envelope and its hashes, the request, the answer (status, headers, body) and the audit lines it left.

Nothing here was ever on the ledger, so the testnet reset scheduled for 2026-12-16 changes nothing of this record.
