# Progress log

One dated entry per working session: what was done, what is blocked, the next step.

## 2026-09-26 (sprint day 5, week 1)

### Day-1 experiments (docs/technical-spike.md section 8.4)

Script: `scripts/spike/day1.ts`. Raw results (public keys, hashes, Horizon result codes; no secrets): `docs/research/day1-experiments-2026-09-26.json`. Testnet, protocol 28, Horizon ledger 4874030 at the start of the run, fee sponsor `GD7Q65UF75MAHRK3F7LA6HFPZRQEOIR7LXIF2DZQAWWAPXFBM3MEEKDL`. Every account was a throwaway created for the run. Base fee bid: `fee_stats.fee_charged.p80` = 82,746 stroops per operation.

| # | Question | Observed | Transaction (outer hash) |
|---|---|---|---|
| 1 | Can an account with zero spendable XLM source a fee-bumped transaction whose inner fee is `"0"`? | Yes. Account at 3.0000000 XLM with a 3.0000000 minimum. An unbumped transaction from it was rejected with `tx_insufficient_balance` and did not consume its sequence number. The fee-bumped `manageData` delete with inner fee `"0"` succeeded; the account balance stayed 3.0000000. Horizon shows `fee_account` = sponsor, `inner_transaction.max_fee` = `"0"`, `max_fee` = 165,492 (2 x 82,746 bid) and `fee_charged` = 200. Inner fee `"100"` also succeeds with the balance unchanged. | `7fb410dbc1ac43e902e156ac14757d78fa9376ec0aa1498c5690e587c18e5c56` (control: `db6e7acbbefe41de7600481571020a9f8ab803f5fa01f9c2823b2186537d262d`) |
| 2 | Does `manageSellOffer(amount "0")` delete an offer created with `manageBuyOffer`? | Yes, using the offer record's own assets and `price_r` (the record stores it as selling XLM, buying DUST, `price_r` 2/1). | `4ab3b9b38c9521079606851b7c265379cfd7660156d93c3cbf6102be73aeef29` |
| 3 | Does the owner alone delete a sponsored trustline, with the reserve returning to the sponsor? | Yes. Reserve sponsor `num_sponsoring` 1 -> 0, owner `num_sponsored` 1 -> 0, reserve sponsor balance unchanged (no XLM moves). Effects: `trustline_removed`, `trustline_sponsorship_removed`. Adding the reserve sponsor's signature to the inner transaction is rejected: `tx_fee_bump_inner_failed` / inner `tx_bad_auth_extra`. | `400a437f699c8f5a8b8ab2aeb05cb34d3968c41acbb3c5e643e1448c4beb5673` |
| 4 | Open question 3: what happens to a payment to an issuer whose account was merged away? | The issuer merged while holders still had its asset. A payment of 0.0000005 ORPH to the merged issuer **succeeded and burned the balance** (holder balance 0). A zero-balance trustline to the merged issuer and the emptied trustline were both deleted. Creating a new trustline to the merged issuer fails with `op_no_issuer`. | merge `cae2746d199681fee1574edae1f952820fc721d9cfc6e643b11d081974914cf1`, burn `cbb400ba4d715ac58447e74b3be10ef4d8ca58ce2f477d60d5bda38f05a3f0c9`, delete `be2f5ef42531f154dc69ab9b9489c7b8f0226be475519c8fcdd7da376da9a5ba`, `op_no_issuer` `571db84a8c10b79628224c72999f56f730593e85c6f39e095da33a3e41ee0f91` |
| 5 | Sequence guard | Sequence bumped to `(4874033 + 20) << 32` = 20933898233970688. A merge with sequence ...689 in the next ledgers failed with `op_seq_num_too_far` and consumed the sequence number. Formula `unblocksAtLedger = (seqAtMerge >> 32) + 1` gave 4874054. The later merge (submitted at ledger 4874061) succeeded in ledger 4874062 and the account returned 404. The exact first valid ledger was not isolated in this run; the boundary is covered by unit tests and the E3-S4 live test. | fail `1d13837c133ce2fa2518a876c19cd6ae5b79fc54d26c9e453dfa155fbf5f8ebb`, success `a9273e95eadea1a56af9603feeaba825e7bcb7eb93fc91f668b85a8907b35560` |
| 6 | Does Horizon strict-send find a path for dust against a seeded bid? | Yes. 0.0000007 DUST against a bid at 1 XLM per DUST: one record, `destination_amount` 0.0000007, empty path. **The first query in the ledger that created the bid returned 0 records; the next, one second later, returned the path** (the first full run queried once and got nothing). An asset with no market returns 0 records. | bid setup in ledger 4874040 |
| 7 | Can the last `changeTrust "0"` and `accountMerge` share one transaction? | Yes. Account 404 afterwards; the destination was credited exactly the merged balance (3.0000007 XLM). | `d095ceb956bb10b91500fe4c0472296916e013042240e653bf047e3e526a0624` |
| 10 | SEP-29 on a fee-bumped merge | Without a memo the SDK throws `AccountRequiresMemoError` (operation index 0) before submitting; the account is untouched. With a text memo the merge succeeds. | `38b2a16d74c0b5d8e98e101989d7b5fa24844f75438caff78b6dd332ece7d80f` |
| 11 | Does Horizon keep the history of a merged account? | Yes. `GET /accounts/{id}/operations` returns 200 with the full history, `account_merge` last. | n/a |
| 12 | Base reserve and ledger cadence | `base_reserve_in_stroops` 5,000,000, `base_fee_in_stroops` 100, protocol 28; 32 ledgers in 160 s (5.0 s per ledger). | n/a |
| 13 | Deauthorized trustlines (`AUTH_REQUIRED` + `AUTH_REVOCABLE` + `AUTH_CLAWBACK_ENABLED` issuer) | Deauthorized line holding 0.0000005: payment to the issuer fails with `op_src_not_authorized`, `changeTrust "0"` fails with `op_invalid_limit`. Authorized-to-maintain-liabilities: payment fails with `op_src_not_authorized`. After the issuer's clawback, the deauthorized zero-balance line was deleted. | fail `a50947b27138d1cc9f0885b5ce5699d75c58f05386b30206c600b0099d26c6da`, delete `d324ca3f66dab12e14de56e2b69a9964a35452b6bd7ca0893f73a76081876edf` |
| 14 | Path payment with destination = source | `pathPaymentStrictSend` DUST -> XLM to the sending account itself plus `changeTrust "0"` in one transaction succeeded; 7 stroops of proceeds landed in the account. | `45bcddf5b0492f2e4f6e99b71bf89ac5bfffdddcccfe251cdd8b4e3c49f25aaa` |
| 15 | Can a fee bump be looked up by its inner hash? | Yes. `GET /transactions/{inner hash}` returns 200 with `fee_account`. | n/a |

Also observed:

- Horizon omits `is_clawback_enabled` when it is false and shows `true` when set (edge-cases U11 confirmed).
- SDK trap: in `@stellar/stellar-sdk` 17.1.0 `Transaction.hash()` and `FeeBumpTransaction.hash()` return a `Uint8Array` (`lib/esm/base/transaction_base.d.ts`), so `.toString("hex")` produces comma-separated decimals. Always hex-encode with `Buffer.from(tx.hash()).toString("hex")`.
- SDK 17.1.0 `TransactionBuilder` only rejects an undefined `fee`, and `buildFeeBumpTransaction` requires the bump base fee to be at least the inner per-operation fee and at least 100 stroops (`lib/esm/base/transaction_builder.js`), so inner fee `"0"` is valid. `changeTrust` turns a falsy numeric `0` limit into the maximum (`lib/esm/base/operations/change_trust.js`); the string `"0"` is required.
- Not run here: experiment 8 (headless Demolisher run) belongs to E1-S2; experiment 9 (the below-1-XLM co-sign refusal) was already probed on 2026-09-25.

Consequences for the ladder (to be applied in E2-S5 and E3-S2):

- Rung 2 (return to issuer) needs only an authorized holder trustline; the issuer account does not have to exist. `ISSUER_ACCOUNT_MISSING` is informational, not an unclosable reason.
- The only unclosable balances are trustlines that are not authorized or only authorized to maintain liabilities (plus pool shares, which are out of scope).
- In the default SOW order, rung 3 (destination) is reached only if rung 2 is refused for another reason, in practice a memo-required issuer without `--memo`. With `--prefer-destination` rung 3 is tried first.
- A strict-send quote taken in the same ledger as an offer change can be empty. The fixture builder polls until the path appears, and the plan records the ledger its quotes were taken at.

### Session summary (2026-09-26)

Done:

- Epic 0 (scaffold, lint, format, two test tiers, CI, testnet guard, licence) reviewed and done.
- Epic 1 done except E1-S2: fixture builder and live `messy` fixture `messy-20260926T035942Z`, account inspector, plan model and ordering engine, grouping and fees, dry-run guarantee, `dustin plan` and the dry-run `dustin close`, committed plan evidence (`evidence/plan/`).
- Epic 1 code review: 18 findings, all resolved except one accepted risk (`.env` is loaded for `dustin plan`, whose secrets are never read). The widened property test (600 seeds) found one more case: a raised medium threshold alone gave a blocked plan without a blocker; fixed. Empty pool-share trustlines are now removed (architecture section 4.4).
- E2-S1 (sponsor-paid fee-bump engine) and E2-S2 (execute a close plan) implemented; a live close of a fresh messy fixture passed on testnet (account 404, sponsor paid every fee, destination credited exactly the merged amount). Both are in review.
- CI is green on Node 22 and 24; all commits are pushed.
- The npm publish dry run of the 0.0.1 placeholder is prepared (`npm pack --dry-run`, `check:package`).

Traps recorded this session:

- SDK 17.1.0 `Keypair.sign()` returns a `Uint8Array`, like `Transaction.hash()`; hex-encode with `Buffer.from(...)`.
- `tx_fee_bump_inner_failed` means the inner transaction was included and failed only when `inner_transaction` is `tx_failed`; other inner codes (for example `tx_bad_auth_extra`, `tx_bad_seq`) were rejected at validation and consumed nothing (`src/execute/submit.ts`).

Blocked (human actions):

- `npm login` and `npm publish` of the 0.0.1 name placeholder with 2FA.
- E1-S2: record the Demolisher baseline run per `evidence/baseline/README.md`.
- Choose the video hosting; the chapter lead's written acknowledgement comes at the end.

Next: E2-S3 retry and recovery (unknown outcomes, ladder fallback, fee escalation, `tx_bad_seq`), E2-S4 `close --execute` with typed confirmation and a receipt, then E2-S6 live evidence and the Epic 2 review.

## 2026-09-27 (sprint day 6, week 1)

### Session summary (2026-09-26 to 2026-09-27)

Done:

- The SOW copy is redacted and the E0 to E2 review is recorded (bca0853).
- Epic 2 was built in three parallel branches on a shared contract (994cd64), merged in order and each checked in CI:
  - Executor hardening and E2-S3 (bcfdfff): retry, recovery and resume. Covers 504s, `tx_too_late`, `tx_bad_seq`, `tx_insufficient_fee`, 429s, re-planning on operation failures with fallback down the ladder, and the report kept on thrown errors.
  - Public API, CLI and E2-S4 (0f68c80): `dustin close --execute` with a fresh plan, the typed confirmation of the destination's last four characters, `--yes`, `--partial`, `--memo`, `--json`, `--report`, exit codes 0 to 6 and the receipt.
  - Pool-share handling, test infrastructure and the evidence writer (e512560).
- Review findings R1 to R3, R6, R7 and R9 to R18 are closed.
- E2-S6: two live closes on testnet, each of a fresh zero-spendable messy fixture with sponsor-paid fee bumps:
  - through the SDK: `evidence/runs/20260926T125350Z/` (acd0c6f);
  - through the CLI, with its transcript: `evidence/runs/20260927T200015Z-cli/` (8514955).

  The SOW week 2 expected output is met a week early. The builder's baseline fixture was not touched.
- A combined code review ran over the merged work, with four layers (Blind Hunter, two Edge Case Hunters, Acceptance Auditor) plus an independent executor review. Findings and dispositions are in `docs/reviews/2026-09-27-e2-integration-review.md`. Fixes are in f4496ef, 7db6643, b1be3ac and 7ba2779; documentation corrections are in 448e858.
- The offline tier stands at 58 files and 508 tests. CI is green on Node 22 and 24 for every push.

Traps recorded this session:

- **No ledger header on 404s.** Testnet Horizon sends no `Latest-Ledger` header on a 404 (observed 2026-09-27). A lookup's 404 cannot be dated, so the executor uses the account's sequence number as the witness.
- **Scripted failures in offline tests.** A scripted 400 with inner `tx_failed` must be recorded on the fake ledger as included (`recordIncludedFaults` in `test/unit/execute/harness.ts`). Otherwise the executor reads it, correctly, as a refusal at validation.
- **Horizon's code spellings.** Horizon writes `op_offer_not_found`, `op_not_aut_maintain_liabilities` and `op_under_dest_min`. ADR-0006 and the architecture now match.

Blocked (human actions):

- **npm.** `npm login`, then `npm publish` of the 0.0.1 name placeholder with 2FA.
- **Baseline recording.** E1-S2: record the Demolisher baseline on `messy-20260926T035942Z`, per `evidence/baseline/README.md`.
- **Chapter lead.** Choose the video hosting, and get the chapter lead's written acknowledgement of the two-fixture reading.
- **History rewrite (R4, R5).** Decide whether to rewrite history.
- **Review decisions.** Settle the decisions listed in the new review:
  - SDK names against PRD section 7;
  - the CI seed-scan pattern;
  - the E2-S6 deviations;
  - zero pauses;
  - the over-budget exit code.
- **Testnet CI job.** Dispatch the manual testnet CI job once (E2-S6 task 6).

Next:
1. Re-review the second-round fixes of E2-S3 and E2-S4 (7ba2779, 7db6643, b1be3ac) and move both stories to done.
2. Check E2-S5 against the existing ladder and write its record.
3. Epic 3:
   - E3-S4: the sequence-guard wait (R8);
   - E3-S1 and E3-S2: ladder execution (settle AA-14 and BH-7);
   - E3-S5: the detection-only blockers;
   - E3-S6: the test matrix with the `edge` fixture;
   - E3-S7: the metric close of the baseline fixture, after the Demolisher recording.

## 2026-09-28 (sprint day 7, week 1)

### Session summary (2026-09-28)

Done:

- The builder's decisions of 2026-09-28 were applied in one commit before any parallel work (58c8f05; PRD "Decisions after review" D-2 to D-7): PRD section 7 follows the SDK as built, the CI seed scan uses lookarounds, the E2-S6 deviations are accepted, every pause is injected and at least 200 ms, sponsor and budget refusals exit 3, and the history rewrite is postponed.
- E2-S5: story record and its two missing AC-3 tests (778e73b); done.
- E2-S3 and E2-S4: review round 3 over the second-round fixes found 37 findings, one major (a merge refused on the ledger still ended `closed` when another party removed the account); all fixed with failing-first tests (67d5b3c); both done.
- Epic 3 was built by parallel agents in their own worktrees, on disjoint files, and merged in order with every gate green after each merge:
  - E3-S1 and E3-S2 (53ee3d2): the ladder live, with the sale through a market maker's bid, the burn, the transfer to the destination (`--prefer-destination`) and unclosable items with every rung ruled out and a remedy; BH-7 and AA-14 closed.
  - E3-S5 and E3-S6 (0622aa0): the detection-only blockers with their remedies; the `edge` fixture profile (ten variants from one Friendbot call), its recorded vectors, the live edge tests and `docs/test-matrix.md`.
  - E3-S3 and E3-S4 (5c2efb9): the report records each reserve sponsor's `num_sponsoring`, minimum balance and XLM balance before and after; the executor waits for the sequence guard within `maxWaitLedgers` (120 by default) and stops with `unblocksAtLedger` beyond it (review R8 closed).
  - E3-S7 (88fd05d): the metric close of fresh messy fixtures through the SDK and the CLI, with `evidence/README.md` checking SOW Appendix B row by row.
  - Documentation in three rounds (fbd9588, ce08023, 85c0c4f): the first write-up, the integration notes, the README to the documentation plan, and the PRD, architecture, UX and story records brought to the code.
- The closing review of the whole session (`9d1b422..88fd05d`, five layers) found 64 findings, none major. Every code finding was fixed with a failing-first test (32a7f84 planner and fixture, 60af60d executor, CLI and receipt, 9465a30 evidence tooling). Findings, dispositions, deferred items and the decisions left to the builder are in `docs/reviews/2026-09-28-e3-review.md`.
- Three more CLI runs on the final code (bcc9310): the sequence-guard wait (the merge applied in the unblocking ledger itself), the unclosable exit of the `edge` fixture's frozen trustline (exit 3, then 4 with `--partial`), and the partial-close receipt of a memo-required issuer.
- Tests: the offline tier has 89 files and 864 tests (5.7 s). The live tier, 10 files and 51 tests, passed locally at 88fd05d (285 s) and in the manual testnet CI job at 60af60d (run 36424696971, 321 s), which closes E2-S6. CI passed on Node 22 and 24 for every push.
- Test matrix: 32 rows; 27 have an offline test and 16 a live test; 21 green, 1 planned (B-03), 8 not covered, 2 human action (B-01, B-02).
- Tracker: Epic 2 done; Epic 3 done except E3-S6, which waits for the builder's acceptance of its AC-3 deviation.

Traps recorded this session:

- **Vitest's reporter in an agent shell.** Vitest picks its `minimal` reporter when it detects an AI agent and hides the console output of passing tests, so the hashes a live test prints are lost; run the live tier with `--reporter=verbose`.
- **Node timers.** A `setTimeout` delay above 2^31 - 1 ms is replaced by 1 ms (https://nodejs.org/api/timers.html#settimeoutcallback-delay-args), so every pause is capped at `MAX_PAUSE_MS` (`src/config/pauses.ts`).
- **The sequence guard on the ledger.** A merge with sequence number s applies from ledger (s >> 32) + 1 and fails with `op_seq_num_too_far` one ledger earlier, consuming its sequence number; live, the waited merge applied in the unblocking ledger itself (4915293).
- **Dust and the path finder.** Horizon's strict-send path finder returns no record for dust below the order book's resolution, so the planner burns it; a sale forced by hand fails with `op_under_dest_min` (matrix X-10).
- **An own offer that sells XLM.** A fixture held at its minimum balance cannot carry an offer that sells XLM (its selling liabilities need XLM above the minimum), so matrix row X-11 is covered offline only.
- **Agent worktrees.** Inspect an agent's worktree with `git -C`; a `cd` into it from the main session moves the session's working directory there.

Blocked (human actions):

- **npm.** `npm login`, then `npm publish` of the 0.0.1 name placeholder with 2FA.
- **Baseline recording.** E1-S2: record the Demolisher baseline on `messy-20260926T035942Z` per `evidence/baseline/README.md` (matrix B-01, B-02); then Dustin closes the rebuilt baseline fixtures (B-03).
- **Video hosting** for the 60-second demo (E4-S6).
- **Chapter lead.** The written acknowledgement of the two-fixture reading.
- **History rewrite (R4, R5).** Postponed by decision D-7; still open.
- **Decisions** listed in the review: accept the E3-S6 AC-3 deviation; CA-11 and CA-18 (fix in week 4 or accept); third-party names in the prior-art citations.

Next: Epic 4, a week early: E4-S1 and E4-S2 (CLI output and error handling, with CA-11, CA-18, CL-1, AA-9, AA-10 and AA-13), E4-S3 (test evidence and reproducibility), E4-S4 (npm 0.1.0 prepared for the builder to publish; README and integration notes final), E4-S5 (the write-up final), E4-S6 (the demo script for the builder's recording), E4-S7 (the evidence package with every SOW 6.1 row).

## 2026-09-29 (sprint day 8, week 2)

### Session summary (2026-09-28 evening to 2026-09-29)

Epic 4 was done a week early, with the builder's structured brief and Claude as integrator.

Done:

- The builder's decisions were applied in one commit before any parallel work (bf309e3; PRD "Decisions after review" D-8 to D-13):
  - E3-S6 AC-3 accepted and rewritten; E3-S6 and Epic 3 done;
  - `slippageBps` keeps its 1% default;
  - CA-11 and CA-18 fixed in E4-S2 (the guard's timing out of the plan hash; a hidden prompt);
  - third-party work cited by project name and URL (canonical decision 15);
  - PRD section 6 and architecture 4.9 list only what is built.
  D-14 (634d514) records two more points of the brief: the write-up's R1 to R9 and the place of the rehearsal script.
- Wave 1, three agents in their own worktrees on disjoint files, merged in the order A, B, C with every gate green after each merge:
  - E4-S1 and E4-S2 (af62f8e): `--json` machine mode (one document on standard output, NDJSON on standard error, never a question); SIGINT and SIGTERM with `ExecuteOptions.signal` and the stop code INTERRUPTED; the 404 recorded on a re-run; CA-11 per D-10; the hidden prompt per D-11; the whole exit-code table tested; `docs/plan-schema.json`, `docs/receipt-schema.json`, `docs/errors.md`, `--verbose`.
  - E4-S3 (f73f5b1, 2f213f7): matrix rows X-03 (claimable balances naming the account), X-07 (buy, passive and XLM-selling offers), X-08 (an offer filled between plan and execution), X-11 live, X-15 (testnet reset detection) and X-16 (a fully sponsored 0 XLM account) covered; `evidence/tests/`; `npm run evidence:check`.
  - D4 documents (465129a): the final write-up, README, integration notes, CONTRIBUTING, the evidence package, the SOW appendices, the completion report draft and the demo rehearsal script.
- Release preparation (7c53a1b, 692fc9a): CHANGELOG 0.1.0 and the version fields at 0.1.0. Nothing was published or tagged.
- Wave 2:
  - an independent pre-release review from a fresh public clone, following only the README: 20 findings, none blocking; the six setup and test commands took 96 s and the README's test section about 6.7 minutes;
  - the four-layer closing code review of the session (`code-review` with `review-edge-case-hunter`): 72 findings, one major (EX-1/BH-1: an envelope, even the merge, could be posted after Ctrl-C).
  Every code finding was fixed with a failing-first test by two fix agents (f4702c1, 0544063); the documents were fixed by the documentation agent (3fd5fe5) and the integrator. CI checkouts no longer keep credentials, the offline tier also runs on Node 22.12.0, and `commander` is pinned exactly (8ba8fee). Everything is in `docs/reviews/2026-09-29-e4-review.md`.
- Evidence on the 0.1.0 code:
  - a CLI metric close, `evidence/runs/20260929T111408Z-e4-cli/`: a fresh messy fixture closed in three sponsor-paid fee bumps, Horizon 404 afterwards;
  - the offline tier captured again: 122 files, 1212 tests;
  - the live tier in the testnet CI job: [run 36560464977](https://github.com/mkaya13/dustin/actions/runs/36560464977), 11 files, 58 tests, 342 s.
  CI passed on every push.
- Test matrix: 32 rows; 29 with an offline test and 20 with a live test; 27 green, 1 planned (B-03), 2 not covered (X-05 live, X-09 live), 2 human action (B-01, B-02).
- Tracker: E4-S2 and E4-S5 done; E4-S1 and E4-S3 in review (decisions for the builder); E4-S4, E4-S6 and E4-S7 in progress (the builder's actions).

Traps recorded this session:

- **An abort must be asked right before the POST.** Asking at the top of each planned transaction is not enough: the merge preflight, the signing and the ledger read in between are awaits a signal can land in (EX-1).
- **A cancelled pause must clear its timer.** A pause that resolves early on an abort but leaves its `setTimeout` running keeps the process alive, and a further Ctrl-C then kills it with 130 instead of the receipt's exit code (EX-6).
- **`process.exit` can drop queued pipe writes.** On macOS a 5 MB document was cut at 64 KB, so the forced exit waits for standard output and standard error to flush, at most 2 s.
- **Horizon lags behind the ledger.** A just-built fixture can be one ledger ahead of the Horizon instance that answers, so reset detection tolerates 120 ledgers and never suspects a reset while any manifest account exists (EP-1).
- **The API limit also stops subagents.** A fix agent stopped on a rate limit, not on its work; its commits were intact and it resumed where it stopped.

Blocked (human actions, in order):

1. The Demolisher baseline recording on `messy-20260926T035942Z` (B-01, B-02), then Dustin's close of the rebuilt baseline fixtures (B-03).
2. The 60-second video: recording and hosting, then its links in the README, `evidence/README.md` and the completion report (`docs/demo-video-script.md` is the rehearsal).
3. The chapter lead's written acknowledgement of the two-fixture reading.
4. The history rewrite (R4, R5), still postponed by D-7.
5. `npm login` with 2FA, then the publish of `@mkaya13/stellar-dustin` 0.1.0 and the `v0.1.0` tag.
6. Sending `evidence/completion-report.md` to the chapter lead once its pending items are filled.

Also for the builder: the decisions in part 2 of the review (E4-S1's output width and asset form; E4-S3's rendered images; switching on private vulnerability reporting for SECURITY.md).

Next: the builder's actions above. Then E4-S1 and E4-S3 close on the builder's word, the video and baseline links are filled in, and Epic 4 is finished in the week-4 window or the buffer (deadline 2026-10-22).

## 2026-09-29 (sprint day 8, week 2), evening

### Session summary (2026-09-29 evening)

The sprint is technically complete; what remains is the builder's. This session applied the builder's two decisions, produced the video, prepared every builder action and wrote the handoff.

Done:

- The builder's decisions, in one commit before anything else (db9f8fd; PRD "Decisions after review"):
  - D-15: E4-S1's output stays as built (120 columns, the terminal wraps a narrower window and nothing is truncated; `CODE (issuer GABC...WXYZ)`; `--json` carries every issuer in full). E4-S1 done.
  - D-16: E4-S3's rendered images stay; the builder adds a screenshot of the CI run page as `evidence/tests/ci-run-<run id>.png` (slot in `evidence/tests/README.md`). E4-S3 stays in review until then.
  - `.vscode/` ignored.
  - `docs/runbooks/history-rewrite.md` and `scripts/remap-commit-hashes.mjs` (a dry run by default, with offline tests). Not run. A scan of every object of the history found the personal data of R4 and R5 in two objects only: the version of `SUCCESSFUL_SOW.md` committed by `c6d8ee7` (lines 12, 13 and 15) and the author e-mail of `77d36b9`. A dry run of the remap on a synthetic commit-map found 617 citations in 43 files, none ambiguous.
- E4-S6: the 60-second video, produced by `scripts/demo/make-demo.mjs` from `docs/demo-video-script.md` on a fresh fixture (take `evidence/demo/take-20260929T184550Z/`): the build of the fixture and its refused unsponsored transaction, `dustin plan`, `dustin close --execute` with the typed confirmation, three sponsor-paid fee bumps (ledgers 4,936,816 to 4,936,818), the receipt, Horizon's 404 and the account's `account_merge`. 59.8 s, 1920 x 1080, captions burned in and as `.srt`, SHA-256 `7de0640d94ccc669efa14fdcc3d46af177874a79eaa76152c2f5ca16cdbc2f1b`; a GIF of the close in the README; the terminal recordings (asciicast), seven key frames and Horizon's records committed; the MP4 ignored by git. E4-S6 in review: the builder watches, approves and hosts it (proposed: the `v0.1.0` release asset).
- B-03 in one command: `scripts/evidence-cli.mjs` cases `baseline-zero` and `baseline-plus1`, and `scripts/baseline-b03.mjs`, which refuses to start before the B-01 recording and writes `evidence/baseline/b03-comparison.md`. Rehearsed with `--before-recordings`: both rebuilt fixtures (recipe hash `a00bfd18...`, the baseline fixture's) closed, every check passed (`evidence/runs/20260929T185240Z-b03-rehearsal-base1/`, `evidence/runs/20260929T185359Z-b03-rehearsal-base2/`; with 1 XLM added, 5.0000007 XLM reached the destination). `--prepare-b02` built the account for the B-02 recording (`GCT4MKGXIAT246OV246CVYXIZYT3FLXVOBIQ5BQ4Q5CQPKZGD7JBX4MM`, 1 XLM spendable).
- Runbooks for the builder: `docs/runbooks/chapter-lead-message.md` (English and Turkish), `docs/runbooks/release.md` (after the npm publish: the registry check, the tag, the release notes from the CHANGELOG, the video as a draft release asset, every link), and `docs/HANDOFF.md` rewritten to the remaining actions.
- Read on GitHub (as mkaya13): private vulnerability reporting is off (`{"enabled":false}`); 0 forks, 0 stars, no pull request, no branch protection on `main`; CI green on the last push.
- The baseline fixture `messy-20260926T035942Z` was not touched.

Traps recorded this session:

- **StellarExpert's testnet ingestion had stopped.** Its API's last ledger stayed at 4,935,523 while Horizon was 784 ledgers ahead, so no account built that day existed on it. Stellar Explorer (https://testnet.steexp.com) reads Horizon live and showed the balances and offers; its Data tab said "No Data" for an account with a data entry, and a merged account's page stayed blank, so the data entry and the "after" shots come from Horizon.
- **The confirmation question ends with a cursor move.** The CLI's readline question is followed by `ESC[116G`, so an expect pattern anchored at the end of the output never matches it.
- **expect records typing only if it reads each echo.** Without an `expect` after each `send`, asciinema records the whole typed line at once.
- **A Homebrew formula can pull an untrusted tap.** `brew install vhs` stopped on the ffmpeg of an untrusted tap; the tap's trust was not changed, and the take uses asciinema and agg instead.

Blocked (the builder's actions, in order):

1. The history decision (R4, R5; `docs/runbooks/history-rewrite.md`), before the tag.
2. The Demolisher recordings B-01 (baseline fixture) and B-02 (the prepared account), then `node scripts/baseline-b03.mjs` (B-03).
3. The screenshot of the CI run page, `evidence/tests/ci-run-<run id>.png` (E4-S3).
4. Watching, approving and hosting the video (E4-S6; `docs/runbooks/release.md`, step 4).
5. The message to the chapter lead and the written acknowledgement (`docs/runbooks/chapter-lead-message.md`).
6. Private vulnerability reporting on; `npm login` with 2FA and `npm publish`; then the tag and the release (`docs/runbooks/release.md`).
7. The completion report's hours, dates and next step, checked in a fresh browser and sent.

Next: the builder's actions in the order above; after each, the agent records it (`docs/HANDOFF.md` says what the agent does for each), then E4-S3, E4-S4, E4-S6, E4-S7 and E1-S2 close and Epic 4 is finished before 2026-10-22.

## 2026-09-30 (sprint day 9, week 2)

### Session summary (2026-09-30): the final audit

The builder handed over nine items with six decisions made in advance (K1 to K6) and asked for them to be closed in order without waiting for the builder's own actions. Every item, its commits and its evidence are in `docs/reviews/2026-09-30-final-audit.md`.

Done:

- The history rewrite (K1; `622d1b8`, `bb42753`): backups first (a mirror clone and a bundle, outside the repository); `git filter-repo --sensitive-data-removal` on a fresh clone, the root `bedc4a6` now `77d36b9`; no personal data in any object afterwards and the tree of `main` unchanged; 620 cited hashes remapped in 43 files; `main` pushed with `--force-with-lease`; a ruleset now refuses force pushes to `main` and its deletion; `evidence/tests/README.md` maps each cited CI run's commit to its new hash.
- Repository settings (K2; `c6a2059`): private vulnerability reporting on; the description, the README as homepage, seven topics; wiki and projects off.
- Evidence that outlives the testnet reset of 2026-12-16 (`97454bf`, `1b87096`, `cd9605f`): the complete logs of the two CI runs of the live tier; Horizon's records of the 208 transactions the documents cite only as text, checked by `npm run evidence:check`; the metric close's pages on StellarExpert and its Horizon 404 as screenshots.
- The test counts (`1d9e420`, `cd9605f`): the offline tier captured on `main` at `e563470`, 125 files and 1236 tests; the live tier passed in CI on the same commit (run 36757533611, 11 files, 58 tests, 345 s) and on the 0.1.0 code (run 36560464977); every current count swept.
- The video (K6; `194cab8`): produced again with StellarExpert's pages on a fresh throwaway fixture, 59.80 s, SHA-256 `6d2fe4c0…40dc`, not in git; the first take kept as a backup.
- The package (K3, K4; `34ca321`, `6a9622f`, `e563470`): the schemas in `schemas/`, shipped and exported (D-17); `@mkaya13/stellar-dustin/testing` with the fixture builders, their checks, the manifest readers and a recorded-response reader, sharing the SDK's modules in ESM and CommonJS (D-18); `examples/close-with-sponsor.ts` and `examples/plan-a-fixture.ts`, type-checked in CI against the built declarations; `npm pack` 26 files; the architecture synced with the code.
- The public index (`5db8c6f`): a dated state in `docs/README.md`, the handoff's rules written out, no SSH host alias, a true sentence on the commits after 0.1.0, the language exception in `CONTRIBUTING.md`.
- CI passed on every push but one: `34ca321` reached `main` with only the move of the schemas (its `git add` named a path that no longer existed and staged nothing) and failed; `6a9622f` completed it a minute later.

Traps recorded this session:

- **A failed `git add` stages nothing.** One path that no longer exists makes `git add` stage none of the others, and a `set -e` in the tool's shell did not stop the commit that followed. Check `git diff --name-only` (nothing intended left unstaged) before every commit.
- **GitHub's log download writes colour codes as `^[`.** `gh run view --log` renders the escape character in caret notation, so a filter for the ESC byte finds nothing.
- **StellarExpert's "Active Offers" tab does not render on testnet**, and its account history can trail the ledger by a minute after a transaction; page captures reload until the page shows what it must.
- **Two entry points built separately duplicate classes.** tsup's shared chunks (`splitting: true`, for CommonJS as well) keep one `DustinError` for `@mkaya13/stellar-dustin` and `@mkaya13/stellar-dustin/testing`.
- **The build machine's network paused for about fifteen minutes at a time**, several times; long captures and CI waits run in the background.

Blocked (the builder's actions, in order):

1. The Demolisher recordings B-01 and B-02, then `node scripts/baseline-b03.mjs` (B-03).
2. A real screenshot of a CI run page, `evidence/tests/ci-run-<run id>.png` (E4-S3).
3. Watching and approving the new video (E4-S6).
4. The message to the chapter lead and the written acknowledgement.
5. `npm login` with 2FA and the publish of `@mkaya13/stellar-dustin` 0.1.0.
6. "Apply the release runbook": the tag, the release with the video as its asset, the links, the completion report.
7. Optional: the GitHub Support request that drops the old commits, and the old agent worktrees and branches of the local copy (runbook steps 8 and 9).

Next: the builder's actions in the order of `docs/HANDOFF.md`; the release session closes E4-S3, E4-S4, E4-S6, E4-S7, E1-S2 and Epic 4 before 2026-10-22.

## 2026-10-01 (post-sprint), the plan-only web demo

### Session summary (2026-10-01)

A post-sprint addition, outside the SOW (canonical decision 1): a plan-only web demo, to be improved later. The builder's scope change arrived before any deployment work and was applied: local only, nothing hosted, GitHub Pages a possible later step. Story E5-S1, `docs/stories/5-1-web-demo-plan-only.md`.

Done:

- The SDK entry runs in a browser (baad305): `sha256Hex` takes its digest from the Stellar SDK's `hash()`, `src/bytes.ts` replaces every `Buffer` use of the SDK zone, every plan hash and snapshot hash is unchanged and the recorded fixture's are pinned; `scripts/check-browser-safe.mjs` fails on a Node-only API reachable from the built entry or its chunks; `stepAction()` and `subjectLabel()` exported. The package's 26 files are unchanged in number and the root gates are green (128 files, 1254 tests).
- `web/` (679868c): a Vite + TypeScript page with no framework that runs `planClose()` in the browser against the testnet Horizon and renders the plan in the CLI's words; the SDK resolved by an alias to the built entry; no secret field, no external asset, no analytics; the "Run it yourself" box with the commands and the secrets' variable names; 28 unit tests and 16 Playwright runs on the recorded fixtures, with every other host refused and every Horizon request checked to be a GET.
- CI (e1830b0): a `web` job beside the unchanged offline matrix: the guard on the root build, then the page's lint, typecheck, build, unit tests and Playwright run.
- The documents: `docs/web-demo.md`, ADR-0007, the README section, the CHANGELOG's `[Unreleased]`, the note under canonical decision 1, Epic 5 in the epics and the tracker, the architecture's section 12.
- The live check: the built page planned the baseline fixture through the real Horizon in 1.9 s (CLOSABLE, 12 steps, 3 transactions, 12 GET requests and nothing elsewhere, ledger 4,967,599, the recorded plan hash); the fixture was read, never touched. The dev server was driven the same way with the fixtures.

Traps recorded this session:

- **A table widens to its longest word.** The step reasons carry whole 56-character addresses; at phone width the table was 589 px wide in a 412 px viewport until its cells got `overflow-wrap: anywhere` and the table stacked.
- **Playwright's `toHaveText` with a regular expression keeps the line breaks the HTML wraps across**; `toContainText` with a string normalises them.
- **A label that contains another field's name matches both**: `getByLabel("Destination")` also found the `--prefer-destination` checkbox.
- **`grep "Buffer\."` matches `ArrayBuffer.isView`**: the bundle's one hit was that, not the Node global.
- **The Horizon source paths of `stellar/go` have moved**; the CORS evidence is the dated probe in `docs/web-demo.md`.

Not done, by the builder's word: no deployment, no live URL.

Next: the quality gate's record in the story file, then the demo's next iterations as `docs/web-demo.md` lists them ("Roadmap"); the builder's actions of `docs/HANDOFF.md` are unchanged.

## 2026-10-01 (post-sprint), the review of the web demo

### Session summary (2026-10-01, later)

The quality gate of story E5-S1, recorded in `docs/reviews/2026-10-01-e5-web-demo-review.md`. The first pass (the code-review layers on the story's diff) left its fixer's work uncommitted; this pass read and ran it, kept all of it, finished the two failing pieces (the root lint of a new test, a web test that built a muxed address without a checksum) and closed the whole list: 17 findings, all fixed, none deferred. Status of E5-S1: done.

Done:

- The SDK and the scripts (S1 to S4): `base64ToUtf8` reads a value as `Buffer.from(value, "base64")` did, so the SEP-29 `config.memo_required` check reads a malformed value as every Node client does (a forgiving `atob` threw and read it as unset); a memo that is not a string is `CONFIG_INVALID`; `scripts/check-browser-safe.mjs` parses each built file with the TypeScript compiler (prose in strings and comments never a finding, bare `Buffer`/`process` values and the `globalThis` forms found, `_` internals and bare built-ins Node-only, a missing chunk a finding, the run-as-main check by real path), its tests clean up, and CI runs it over the page's own bundle too (`npm run check:bundle`).
- The page (W1 to W10): the note under a BLOCKED status says that the CLI needs `--to` without a destination and promises no step while a blocker holds; the sponsor of the no-destination path checked by StrKey checksum; "unknown" for a figure that is not finite; explorer links only for checksummed G/M addresses, a muxed destination linking its base account; the plan marked stale when an input changes; the "Copied." timer, the copy buttons' names and the "Recovered" row for a plan that does not merge; a clear error when the root build is missing; Playwright on a preview-only server with a single build in CI and the report kept on failure; the recorded `fetch` reads a `Request`'s method; a Content-Security-Policy, strict on the built page and relaxed for styles in `vite dev` alone; a parity test (the page's plan equals `dustin plan --json`'s for the recorded fixture, hash `25be835c...8c85` and document; every flag the page prints is in `--help`); the slow-Horizon words after three seconds.
- The documents (D1 to D3): the story's Review section and status, "Six epics.", canonical decision 4 with `--sponsor` and `--prefer-destination`, the review record, the tracker, the CHANGELOG, `docs/web-demo.md` (the decoder, the guard, the policy, the counts, the live figures labelled as dated manual observations).
- Gates on the final code: root lint, format, typecheck, 129 files and 1262 tests, build, the guard (4 files), `check:package` and `npm pack --dry-run` (26 files, unchanged); `web/` lint, typecheck, build (193.8 kB), `check:bundle`, 33 unit tests, 18 Playwright runs. CI: the first CI run on the code commits (d53c13f, c460737), 36888570340, was green in the three offline jobs and was cancelled in the web job by its twenty-minute limit after nineteen minutes inside `npx playwright install --with-deps chromium`, waiting on the runner's Ubuntu apt mirror; every step before it, the 33 unit tests included, had passed. The step was bounded to ten minutes (26fffc2), and run 36891502802 on that commit is green on Node 22.12.0, 22 and 24 and in the web job.

Traps recorded this session:

- **A synchronous child process starves a server in the same process.** The parity test's replay server lives in the Vitest worker; `spawnSync` of the CLI blocked the worker's event loop, the CLI waited for an answer that could not come, and the test hit its timeout. The CLI runs through an asynchronous `execFile`.
- **A meta tag cannot carry every CSP directive.** `frame-ancestors` is ignored in a meta tag, so it is not in the page's policy.
- **The dev server and the build differ under a strict `style-src`.** Vite injects CSS inline in `vite dev` and links it in the build; the relaxation lives in the config, for the dev command alone, so the built page stays strict.
- **An apt mirror can stall a job for its whole budget.** The first CI run of the review's code waited nineteen minutes in the `apt-get update` of `npx playwright install --with-deps chromium` against the runner's Ubuntu mirror and was cancelled by the job's twenty-minute limit; the step now has a ten-minute bound of its own, so a stall fails fast and a rerun is one command.
- **A shape check is not an address check.** A test built a muxed address of 68 "A"s; it passed a regular expression and failed the StrKey checksum. Test addresses are built with the SDK (`MuxedAccount`).

Not done, by the builder's word: no deployment, no live URL.

Next: the demo's next iterations as `docs/web-demo.md` lists them ("Roadmap"); the builder's actions of `docs/HANDOFF.md` are unchanged.

## 2026-10-12 (post-sprint), the npm publish and the tag

### Session summary (2026-10-10 to 2026-10-12)

The public history of the repository was republished on 2026-10-10, so every Actions run cited before that date answers 404. This session records what was done on the republished history and fills the links of the release runbook's step 5 for the parts that are done; the GitHub release and the video are not. Later on 2026-10-12 the baseline recordings and B-03 were made and recorded.

Done:

- CI on the republished history: the workflows recreated; CI run 38148750380 (pull request #1, `a61b5b2`) green; CI run 38148904970 (push to `main`, `a2e3605`, 2026-10-11 14:51 to 14:53 UTC) green in the three offline jobs (Node 22.12.0, 22 and 24) and the web demo job; the manual testnet tier run 38149146295 (`main` at `a2e3605`, 2026-10-11 14:55 to 15:01 UTC, 6 m 9 s) passed 11 files and 58 tests.
- The CI screenshot (E4-S3, PRD decision D-16): the builder captured the page of run 38149146295 on 2026-10-11 around 15:15 UTC, cropped to the page, as `evidence/tests/ci-run-38149146295.png`; it shows the status, the commit, the branch and the job summary ("Vitest Test Report", 11 and 58 passes), not the expanded test step. E4-S3 done.
- The baseline fixtures rebuilt from Friendbot on 2026-10-11 with the same recipe, and the B-02 account prepared, ready for the recordings (`evidence/baseline/README.md`); the recordings themselves stay the builder's.
- A demo take of 2026-10-11 produced (`evidence/demo/take-20261011T155017Z/`, not committed), not approved; `scripts/demo/take.exp` adjusted for the bracketed paste of bash 5.1 and later (not committed).
- The npm publish: the builder published `@mkaya13/stellar-dustin` 0.1.0 on 2026-10-12 (registry time 13:23:49 UTC) from a clean checkout of `main` at `a2e3605` on Linux, with `npm publish --access public --ignore-scripts`, because under the full load of `prepublishOnly` the offline tier's `test/unit/plan/properties.test.ts` hit its 5 s timeout on the builder's machine (3.4 s alone); every gate had passed on the same commit in CI (run 38148904970). `gitHead` `a2e36054b7422d89da83b8c15875a0a08b27c917`, `dist.shasum` `ef67f43187904318fac0c8a793948509fbe1700c`. Checked: 26 files, an install into an empty project with `npx dustin --version` printing 0.1.0, `planClose` in the ESM import. E4-S4 done.
- The tag: annotated `v0.1.0` (tag object `44338b9e0731b700c18afd9a112724bcd659599d`) on `a2e3605`, pushed on 2026-10-12.
- The links (release runbook, step 5, for the publish, the tag and the screenshot): the README's status line, install section, D3, documentation and week-4 rows; `evidence/README.md`, `evidence/tests/README.md` and the completion report (the header with the tag, the full SHA and the npm URL, D1's source commit, D3's screenshot, D4's npm row, week 4); the CHANGELOG dated 2026-10-12 with its compare and tag links; stories 4-3 and 4-4 and the tracker. Every link to a run before 2026-10-10 that `npm run evidence:check` found answering 404 now names the run as plain text with that note, or points at the runs of 2026-10-11.
- The baseline (E1-S2, matrix B-01 and B-02): StellarExpert's Account Demolisher (v1.0.2) recorded on 2026-10-12 by an automated browser (Playwright, Chromium) at the builder's request, with the secret key field masked by a style rule, on the two fixtures rebuilt on 2026-10-11. B-01, zero spendable: its first transaction, a `manage_data` removal sourced from and paid by the account, rejected five times with `tx_insufficient_balance`, nothing on the ledger, "Error: Failed to merge the account" at 37 s, the fixture unchanged (`verify-after.json`). B-02, plus 1 XLM: the account closed in five transactions it paid (1,600 stroops), the merge co-signed by the tool's server through an intermediate account, 4.9998207 XLM to the destination. Record: `evidence/baseline/README.md`. E1-S2 done, Epic 1 done.
- B-03: `node scripts/baseline-b03.mjs` closed two more rebuilds of the recipe with Dustin 0.1.0, three sponsor-paid fee bumps each, Horizon 404 afterwards: zero spendable, 4.0000007 XLM to the destination; plus 1 XLM, 5.0000007 XLM (`evidence/runs/20261012T142618Z-b03-base1/`, `evidence/runs/20261012T142809Z-b03-base2/`, `evidence/baseline/b03-comparison.md`). The evidence package, the completion report, the write-up, the README and the test matrix updated (28 green, 2 recorded, 2 not covered); D3 done in the tracker.

Traps recorded this session:

- **The build is not reproducible across directories.** The review of 2026-09-29 found two packs of one checkout identical; the published tarball differs from a rebuild of `a2e3605` in three source maps, `dist/index.cjs.map`, `dist/testing.cjs.map` and `dist/chunk-BP6VRGFM.cjs.map`, whose first `sources` entry is the absolute build directory (an artifact of the CommonJS build). Every other file, the code included, is identical. To be fixed in the next release.
- **A property test can time out under load.** `test/unit/plan/properties.test.ts` takes 3.4 s alone and passed in CI, but exceeded its 5 s timeout when `prepublishOnly` ran the whole tier on a loaded machine.
- **A republished history drops its Actions runs.** The run pages cited before 2026-10-10 answer 404; the logs kept in `evidence/tests/` are the record of the live tier's earlier runs.
- **The 0.1.0 tarball holds the changes listed under `[Unreleased]`.** They were on `main` before `a2e3605`, so the CHANGELOG says so under 0.1.0.

Blocked (the builder's actions, in order):

1. Watching and approving the video (E4-S6), then the GitHub release `v0.1.0` with it as an asset (release runbook, steps 3 and 4).
2. The message to the chapter lead and the written acknowledgement.
3. The completion report's hours, dates and next step, checked in a fresh browser and sent.

Next: the builder's remaining actions; once the video is approved and hosted, the rest of step 5 (the video's links), then E4-S6, E4-S7 and Epic 4 close before 2026-10-22.

## 2026-10-15 (post-sprint), the voice-over, the hosted web demo and the completion message

Done:

- The video: the builder added the voice-over on 2026-10-14 (`evidence/demo/dustin-demo-first-sow.mp4`, local, 59.8 s; the raw recording `docs/video_voice.mp4`) and committed the take record `evidence/demo/take-20261011T155017Z/` and the refreshed GIF on `dev` (`b105cf5`). Row 3 of the handoff done; the file waits for the `v0.1.0` release page.
- The web demo hosted: the builder deployed the production build of `web/` as a static site at <https://dustin-pebk.onrender.com/> on 2026-10-15. The README, `docs/web-demo.md` (section "Deployment"), ADR-0007 (a dated amendment) and the CHANGELOG say so; the scope is unchanged, outside the SOW, plan only.
- A favicon for the web demo: `web/public/favicon.svg` (a disc sweeping away into dots, on the accent colour), `favicon-32.png` and `apple-touch-icon.png` rendered from it with Playwright's Chromium, linked from `web/index.html`; the web project's lint, typecheck, 33 unit tests and 18 Playwright runs pass (the parity test needs a longer limit than 5 s on Windows, where spawning the CLI is slow).
- The message to the chapter lead rewritten as the completion submission (`docs/runbooks/chapter-lead-message.md`, English and Turkish): the four rows of SOW 6.1 with one public link each, Appendix B, the two-fixture paragraph with its request for the written acknowledgement, the web demo as a convenience outside the SOW, the next step and the hours as slots, and the pre-send steps (merge `dev`, the release with the video, the link check in a fresh browser).

- The release (release runbook steps 3 to 5): the builder published the GitHub release `v0.1.0` in the browser on 2026-10-15 (13:44 UTC) with the voiced video as its asset `dustin-demo-first-sow.mp4` (15,716,048 bytes, SHA-256 `ab704f3d01b99e9f1465716467564da4dfd90f8eb0a908c48c83e1145ece4656`; the `.srt` not attached); the asset answers 200 with the file's size. The video's links filled: the README (Demo, D2 and the documentation row, week 4), `evidence/README.md` (6.1, Appendix A with D2 and D4 done, the pending table), `evidence/demo/README.md` rewritten for the hosted take, the take record, the completion report (D2 done, D4, week 4, the quality checklist), `SUCCESSFUL_SOW.md` Appendix A, `docs/demo-video-script.md`, the release runbook and the handoff. E4-S6 and E4-S7 done, Epic 4 done. The chapter lead message carries the video link.
- 2026-10-17: the builder uploaded the demo video to YouTube (https://www.youtube.com/watch?v=JoTat4bXGR0); the link added beside the release asset in the README, the evidence package, the demo record, the completion report, SOW Appendix A, the demo script, the chapter lead message (both copies) and the release notes; a YouTube link in the web demo's top bar.
- 2026-10-17: a README section "How Dustin differs from the other account closers": the library-versus-hosted-app difference and a table against the StellarExpert Demolisher and the two SCF #44 awardees, from the write-up's section 9 and the competitive memo (verified 2026-09-25), with the names and URLs canonical decision 15 asks for; the intro paragraph points to it.

Trap recorded this session:

- **A pull request merges what the branch held when it was opened.** Pull request #2 (`dafabae`, 2026-10-15) brought `main` only up to `ac3c764`; the later commits of `dev` (`b105cf5`, `1175908`) were pushed after it was opened and are not on `main`. Check `git log origin/main..origin/dev` after every merge.

Blocked (the builder's actions, in order):

1. Drop `evidence/tests/ci-run-1.png` from `dev`: it is the uncropped screenshot with the browser's bookmarks bar and profile, which the content rules keep off the repository; `ci-run-38149146295.png` is the evidence. Then push `dev` and merge it into `main` with a new pull request, so that the take record, the video links, the favicon and the message reach `main`, where every link of the message points.
2. The message to the chapter lead (`docs/runbooks/chapter-lead-message.md`), with the next step and the hours filled; then the written acknowledgement and the date.
3. The completion report's hours, date and next step.

Next: record the acknowledgement date when it comes and fill the report's date; a 0.1.1 release would ship the source-map fix and the favicon.

## 2026-12-05 (second Instaward), the build, the live runs and the closing review

### Session summary (2026-12-05)

The second Instaward (SOW submitted 2026-11-05, sprint 2026-11-10 to 2026-12-09) in one session, on the branch `instaward-2`, built from the public `main` at `c031e4f`. The branch has no remote: nothing was pushed, published or deployed, and no action of the builder's was taken in the builder's place. The hub is `docs/instaward-2/README.md` (decisions I2-01 to I2-10). Status: E6-S1 to E6-S5 done; E6-S6 and E6-S7 in progress, each waiting on an action of the builder's.

Done:

- The decisions and the shared contract first (`af35bd0`), then the work in five worktrees, merged in order with the gates after each merge:
  - the wallet signer and the policy-guarded sponsor, E6-S1 and E6-S2 (`3474dbb`);
  - the page's execute path, E6-S4 (`4048382`);
  - `dustin sponsor serve` and `info`, `close --sponsor-url`, the signing bundle and `dustin submit`, E6-S3 (`1cb971a`);
  - the policy page, the pilot and discovery kits, the customer development plan, the runbooks and the release workflow with npm provenance, E6-S5 (`084c3cc` to `f847d3f`), and the architecture and CLI documents (`a799d06`);
  - the command line's live evidence, E6-S6 (`0a4a2e0`).
- Version 0.2.0 and its CHANGELOG section, E6-S7 (`b512927`), not published.
- The live runs of E6-S6 on the testnet: the page's three closes from the built page (`web/e2e/live.spec.ts`: the demo sponsor, the reader's own `dustin sponsor serve`, the account changed after the plan) and the command line's three cases (`scripts/evidence-cli.mjs`: `sponsor-url`, `bundle`, `guards`, the last refusing on each guard, G-07 included). Each run directory is scanned before it is written; the evidence package is `evidence/instaward-2/README.md`.
- The closing review (`docs/reviews/2026-12-05-instaward-2-review.md`): five layers on the diff from `c031e4f`, 71 findings and 2 from the live runs. Merged, they make 54 entries: 46 fixed, 6 deferred into the documents a user reads (F1 to F6), 2 dismissed. The fixes were made in four worktrees (the page, the live evidence writer, the sponsor, the signing bundle) and merged one at a time (`abedfc6`, `40d6e2a`, `da56b8b`, `55bff9f`). Merging and the gates found two more, both fixed: X1, a five-minute clock allowance in G-02 (`888f786`), and X2, `follow-redirects` 1.16.3 in the lockfile (`d3f77d2`). The release workflow now runs in two jobs, so that the publish credential never meets the code the gates run (`94cddd9`), and publishes only a tag on `main`'s first-parent line (`3862a23`).
- The six live runs made again on the final code (`d3f77d2`), replacing those made before the review's fixes, so that the evidence shows the code that ships (`790fc52`). The page's runs were made five times: the first three passed every check and were discarded because their summaries needed corrections; the fourth was replaced by the fifth. The command line's runs were made twice. Every replaced run's accounts were closed on the testnet; story E6-S6's debug log names them. `npm run evidence:check` on the package and the six summaries: 223 links and hashes, 208 ok, 15 gone (the five closed accounts), 0 failed, 0 unchecked.
- Gates on `d3f77d2`, the last commit that changes code: at the root, lint, format, typecheck, 140 files and 1,444 tests, the build, the examples' typecheck, `check:package` and `npm pack --dry-run` (26 files, 1.3 MB packed, 4.9 MB unpacked), `npm audit --omit=dev --audit-level=high`, and `npm audit signatures` (218 signatures, 74 attestations); in `web/`, lint, typecheck, 12 files and 112 unit tests, the build, `check:bundle` (three files), and Playwright, 58 passed and 6 skipped (the live runs). CI and the release workflow were not run: the branch has no remote.
- Not a gate: the `web/` dependencies carry 27 npm audit advisories (9 high) that reach none of the built page's code (ADR-0009); `web/` is installed without install scripts.

Traps recorded this session:

- **A page made before a long setup can be gone when the setup ends.** The first live attempt built its fixture inside the test, after Playwright had created the page; when the build ended (48 s), the page was already closed. Fixtures are built in `beforeAll` now, before any page exists. That attempt's fixture, `GDFIBGAID3NYSZ6YWVIMKVQ5NHUPQN2OGOOVYCT7OWEI33WWSZH3YPYJ`, was left unclosed on the testnet; the reset of 2026-12-16 removes it.
- **A file's mode is checked only when the file is opened.** `chmod 0444` on the audit log cannot trigger G-07, because the server opens the log once, at start. The `guards` case keeps the log on a small disk image and detaches it by force (macOS only, no sudo).
- **The budgets count bids, not charges.** Under surge pricing the command line bids the sponsor's cap, so the window counted 148,500 stroops for a close charged 1,500.
- **A sponsor in the visitor's browser runs on the visitor's clock.** Dustin's inner transactions expire two minutes after the last ledger. Without X1's allowance, a clock two minutes ahead would have had every fee bump refused.
- **An audit gate can fail on a lockfile that has not changed.** Advisories published after the lockfile was written (X2) failed `npm audit` on the merged code; a tag would have stopped in the release's `verify` job. Run the audit before tagging.
- **A relative link counts only once its file is committed.** `npm run evidence:check` resolves relative links against `git ls-files`, so a run's summary is checked after the run is committed.
- **A key the test never holds is found only by its shape.** The demo sponsor's key lives in the page's worker, so the evidence scan needs both of `redact()`'s seed rules, the one for a seed glued to other text included.

Blocked (the builder's actions, in order, all before the testnet reset of 2026-12-16):

1. Move the branch `instaward-2` to the public `main` and redeploy the hosted page, with `web/` installed by `npm ci --ignore-scripts` (I2-01).
2. The npm trusted publisher for `release.yml` (environment `npm-publish`), then the tag `v0.2.0` (`docs/runbooks/release-0.2.0.md`).
3. The close with a real Varial wallet on the hosted page, and the 60-second video (`docs/runbooks/wallet-close-recording.md`).
4. Five or more discovery calls, the external developer's pilot, the feedback log and the customer development plan's week-4 update (`docs/discovery/`, `docs/pilot/`, `docs/customer-development-plan.md`).
5. The closing message to the chapter lead (`docs/runbooks/chapter-lead-message-instaward-2.md`).

Next: once the builder has pushed and deployed, CI on `main`, the recording's run directory and the video's links in the evidence package, and the npm page of 0.2.0 with its provenance in E6-S7's AC5; then E6-S6 and E6-S7 done and Epic 6 closed. The testnet links of the evidence break on 2026-12-16 by design; the JSON records stay.

## 2026-12-09 (second Instaward), the discovery record, the rehearsal and the week-4 section

Done:

- **The branch in the working copy.** `instaward-2` checked out in the builder's clone; nothing pushed.
- **The gates on Linux.** `npm test`: 1,444 of 1,444; `web/`: 112 of 112; `format:check` and `lint` clean. One test (`G-02 (generated)` in `test/unit/sponsor/policy.test.ts`) timed out at the default 5 s in the first full run and now has a 30 s limit, as `properties.test.ts` has.
- **The discovery record, as it happened.** Five conversations of 2026-11 summarised without names in `evidence/pilot/call-notes.md`, and two recorded sessions of 2026-11-05 linked in `evidence/pilot/README.md`. Both are described as what they were: individuals, 0.1.0, before the fixed questions.
- **The builder's rehearsal of the pilot guide.** Two closes from the packed 0.2.0 with a sponsor key made for the run: `evidence/runs/20261209T120841Z-i2-pilot-rehearsal/`. Not a pilot close, and not counted as one.
- **The customer development plan's week-4 section,** written from the call notes and the feedback log: no hypothesis tested as planned.
- **The SOW copy, the evidence package and the closing message** brought to the state of 2026-12-09, with what was not done named in each.

Not done, and said so in the evidence: a pilot by a developer outside the project; calls with teams on the fixed questions.

Still the builder's, before the testnet reset of 2026-12-16: the push and the merge, the hosted page's build command, the npm trusted publisher and the tag `v0.2.0`, the close with a real wallet and the video, the CI screenshots, the consent line of the recorded sessions, and the closing message.
