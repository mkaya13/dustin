# Closing review of the second Instaward (2026-12-05)

The quality gate of story E6-S7 ([`../stories/6-7-release-candidate-and-review.md`](../stories/6-7-release-candidate-and-review.md)) for the second Instaward's code on the branch `instaward-2`. It covers the diff from the public `main` the branch was built on (`c031e4f`) to `80a216b`: 56 commits, read for their code only (`src/`, `web/src/`, `web/e2e/`, `scripts/`, `.github/workflows/`: 48 files, 10,528 lines added and 74 removed). The diff was read against the hub's decisions I2-01 to I2-10 ([`../instaward-2/README.md`](../instaward-2/README.md#decisions)), the SOW ([`../instaward-2/sow.md`](../instaward-2/sow.md)), the sponsor policy ([`../sponsor-policy.md`](../sponsor-policy.md)) and the stories E6-S1 to E6-S5. Testnet only: nothing was deployed, published or pushed.

## Scope and method

- Five review layers ran in parallel, each on its own:
  - a Blind Hunter on `src/`, and one on `web/` with the workflows (adversarial, given the diff only);
  - an Edge Case Hunter on each (every branch and boundary, with the repository);
  - an Acceptance Auditor (the diff against the SOW, the hub, the policy and the stories).

  The live runs of story E6-S6, made the same day, added two observations of their own.
- Triage: findings that two layers saw were merged into one. Every finding was checked against the code, then sorted into:
  - patch: fixed now, with a test;
  - defer: real, but not fixed now, with the reason and where it is written down;
  - dismiss: not a defect, with the reason.
- The fixes were made in four worktrees, one per area: the sponsor, the signing bundle and `dustin submit`, the page's panel, and the live evidence writer. They were merged one at a time, with the gates after each merge. Merging them showed one problem between two areas (X1), and the gates on the merged code showed one more (X2).
- The review workflow stops at three points for a person's choice: the decisions, how to apply the patches, and the story's status. The owner had asked for the whole of the SOW in one session, so those choices were made here, and this file lists them for the owner to revisit.
  - Every unambiguous patch was applied.
  - The deferred items are the ones whose fix is a design change outside the SOW's scope or the sprint. Each is written into the documentation a user reads.

## Findings

Each finding keeps the ids the layers gave it:

- BH-S and BH-W: the Blind Hunters' (`src`, `web`);
- EC-S and EC-W: the Edge Case Hunters';
- AA: the Acceptance Auditor's;
- LR: the live runs'.

Severity:

- Medium: a guard that can pass wrongly, a risk to a key or to the sponsor's funds, or a claim the code does not keep.
- Low: a dead end, a wrong word, or a check that could be stricter.

In numbers: the five layers reported 71 findings and the live runs 2. Once duplicates were merged, they make the 54 entries below: 46 fixed, 6 deferred and 2 dismissed (BH-S1 and AA4 are each split between a fix and a deferral). Merging the fixes and running the gates found 2 more (X1, X2), both fixed.

### The release and the documentation

| Id | Sources | Severity | Finding | Resolution | Where |
|---|---|---|---|---|---|
| R1 | BH-W1, EC-W3 | Medium | The release job held `id-token: write` for every step. A dependency's install script, the build or a test could therefore request the identity token that npm's trusted publishing accepts, and publish a version of its own. | Two jobs. `verify` has a read-only token: it installs, runs the gates, and packs the tarball with its SHA-256. `publish` alone may request the identity token. It runs no code of the package or its dependencies, checks the tarball's SHA-256, and publishes it with `--ignore-scripts`. The runbook follows; it checks the published commit through the provenance statement, since a tarball publish may record no `gitHead`. | `.github/workflows/release.yml`, `docs/runbooks/release-0.2.0.md` (70e83a8) |
| R2 | EC-W18 | Low | "The tagged commit is on main" accepted any ancestor of `main`, a commit inside a merged branch included. | Only a commit on `main`'s first-parent line counts. The line is listed to a file first, so that `pipefail` cannot read the early exit of `grep -q` as a failure. | `.github/workflows/release.yml` (1ff32db) |
| D1 | AA3 | Medium | The test matrix said the live refusals of each guard were recorded, but the evidence package had none. | The live guard run of story E6-S6 is merged and listed, with a row per guard; the matrix links it. | `docs/test-matrix.md`, `evidence/instaward-2/README.md` (6c70390) |
| D2 | AA5 | Low | The README presented the hosted page's close with a wallet as live. It reaches the hosted page only with the builder's deploy (decision I2-01). | A note on the state in the links line, the web page section and the table. | `README.md` (6c70390) |
| D3 | AA6 | Low | The README's "What is not handled" still listed wallet UI and wallet integration as out of scope: 0.1.0's list. | The 0.2.0 list, from the second SOW, with a line on what 0.1.0 left out. | `README.md` (6c70390) |
| D4 | AA12 | Low | The CHANGELOG stated the Host check without its condition. It holds only while the server listens on loopback. | Worded with the condition, both times. | `CHANGELOG.md` (6c70390) |
| D5 | AA13 | Low | The README said only `close --execute` reads the environment or `.env`; `submit` and `sponsor serve` do too. | All three named. | `README.md` (6c70390) |
| D6 | AA14 | Low | Story E6-S5's notes for AC4 and AC9 described placeholders that have since been filled. | The notes describe the filled guide and runbook. | `docs/stories/6-5-docs-pilot-discovery-release.md` (6c70390) |

### The sponsor

| Id | Sources | Severity | Finding | Resolution | Where |
|---|---|---|---|---|---|
| S1 | BH-S1 (its first part), EC-S6 | Medium | G-02 accepted an inner transaction that can never apply: an upper time bound already passed, or a lower bound after the upper one. The network never charges such an envelope, but its bid filled the per-close and per-day budgets for a whole window. Anyone who reaches the sponsor could empty its day at no cost. | G-02 refuses an inner transaction whose lower bound is after its upper one, or whose upper bound lies five minutes or more behind the sponsor's clock (X1 explains the allowance). Tests at the boundary, in seconds and in milliseconds. | `src/sponsor/policy.ts`, `test/unit/sponsor/policy.test.ts`, `service.test.ts`, `docs/sponsor-policy.md` (ca88542, 51dcd23) |
| S2 | BH-S8, EC-S1 | Medium | The audit log's append ignored a short write. Part of a record could reach the disk while the signature went out, and the next record would continue that line. | Each record is written whole: a short write is continued. A write of no byte, or a failed write or flush, cuts the file back to its size before the record, and the request is refused (guard `audit-log`). The server says so on standard error, a gap the live G-07 run showed (LR1). | `src/cli/commands/sponsor.ts`, its tests (a952fd2) |
| S3 | EC-S4 | Low | The kill switch counted as off when its path could not be checked: `existsSync` returns false on a permission error, so G-06 failed open. | Only a path with nothing there (`ENOENT`) is off. Any other failure counts as on, and the server says so. `statSync` with `throwIfNoEntry: false` was not used: on Node 24.21.0 it returns `undefined` for `ENOTDIR` too, so it would fail open on a path through a file. | `src/cli/commands/sponsor.ts`, its tests (6bad219) |
| S4 | AA8, EC-S13 | Medium | The restore skipped a signed line whose decision or sponsor was damaged, which handed its bid back to the budgets. | The restore refuses any line that is not a whole record, and names it. Only whole records of another sponsor are skipped. | `src/sponsor/service.ts`, `src/cli/commands/sponsor.ts`, their tests (30121b4) |
| S5 | BH-S10, EC-S8 | Low | The limits were never checked against each other. A cap under the network's minimum bid made every close fail later. A per-close budget above the per-day budget meant nothing. A `--sponsor-url` server whose cap is under 100 stroops gave a message about an unrelated flag. | `resolveSponsorLimits()` requires at least 100 stroops per operation, at least 200 per fee bump, and a per-close budget no larger than the per-day budget; otherwise `CONFIG_INVALID`. The client names the server's limit and says what to change. | `src/sponsor/service.ts`, `src/cli/remote-sponsor.ts`, their tests (1f9eb37) |
| S6 | EC-S14 | Low | A remote sponsor's words reached the terminal unfiltered (a refusal's message and remedy, the network passphrase), so a server could send control sequences. | `remoteText()` replaces every control character (C0, C1, DEL) and keeps at most 1,000 code points. | `src/sponsor/remote.ts`, its tests (31eecf6) |
| S7 | AA2, EC-S5 | Medium | The sponsor policy promised a limit on where a token payment may go. The code has none. | The policy says what the code checks: a token may be sent to any account, once per trustline, since the payment and the trustline's removal succeed or fail together. It also lists the residual risks (see "Deferred"). | `docs/sponsor-policy.md` (bbf142c) |
| S8 | LR2 | Low | Nothing said that the budgets count bids, not charges. Under surge pricing the command line's bid is its cap, so the live window counted 148,500 stroops for a close charged 1,500. | Said in the policy page (about 670 closes a day with the defaults), the hub and the CHANGELOG. | `docs/sponsor-policy.md`, `docs/instaward-2/README.md`, `CHANGELOG.md` (bbf142c, e57614c, f20e398) |

### The signing bundle and `dustin submit`

| Id | Sources | Severity | Finding | Resolution | Where |
|---|---|---|---|---|---|
| B1 | BH-S2, EC-S2 | Medium | `dustin submit` read the account once before each transaction and once for the merge's preflight. A Horizon instance behind the run's own transactions therefore made the next transaction look stale (`BUNDLE_STALE`) or the merge look blocked (`MERGE_PREFLIGHT_FAILED`), with the remedy to export a new bundle. The executor waits this out (edge cases E3, E4). | The executor's loop is shared: `readAccountCaughtUp()` and `usedSequence()` moved unchanged into `src/execute/preflight.ts`, and the executor's tests pass unchanged. The account is read again while it is below a sequence number the run knows used, at most five times. A Horizon that stays behind stops the run with `HORIZON_UNAVAILABLE` (exit 6 before a post, 5 after), and the same bundle can be submitted again. | `src/bundle/submit.ts`, `src/execute/preflight.ts`, `src/execute/executor.ts`, `test/unit/bundle/e6-review.test.ts` (11834b3) |
| B2 | BH-S3, EC-S9 | Medium | The time bound was judged once, before the sponsor's signature, the merge's wait for its ledger, and any post again after HTTP 429. A fee bump could therefore be posted with less time left than the margin the check requires, or after the bound. | `expiryStop()` judges the bound by the latest ledger right before each post and each post again. Past the margin, the fee bump is released and nothing is posted (`BUNDLE_STALE`). A latest ledger that cannot be read stops the run (`HORIZON_UNAVAILABLE`) rather than post without a judgement. | `src/bundle/submit.ts`, `e6-review.test.ts` (e613f31) |
| B3 | BH-S4 | Low | A lookup by hash that failed, or that found the transaction included and failed, was reported as `BUNDLE_STALE`. That hid an unreachable Horizon, or a failure the ledger records, behind the advice to export a new bundle. | One helper settles a used sequence number (`lookUpUsed()`). A failed lookup stops the run with `HORIZON_UNAVAILABLE`. A transaction found failed stops it with `TRANSACTION_FAILED`, naming the fee bump and its result codes. After an unknown outcome, a failed lookup still leaves the outcome unknown (`OUTCOME_UNKNOWN`). | `src/bundle/submit.ts`, `e6-review.test.ts` (5e1ea8d) |
| B4 | BH-S5 | Low | A fee bump of the run itself, found by its inner hash after an unknown outcome or a refusal, was recorded as applied earlier by someone else. The report then lost its fee and the merged amount. | The run's own record is settled from Horizon's: applied or failed, the fee charged, and the merged amount from the result XDR. | `src/bundle/submit.ts`, `e6-review.test.ts` (5e1ea8d) |
| B5 | BH-S6, EC-S11 | Low | A `maxTime` later than a date can hold made `parseSigningBundle()` throw a `RangeError` (exit 1) instead of refusing the bundle. | `BUNDLE_INVALID` (exit 2). | `src/bundle/check.ts`, `test/unit/bundle/submit.test.ts` (154c054) |
| B6 | EC-S12 | Low | A plan with an empty memo exported a bundle that its own parser refused: the bundle said `""`, and its transactions carried no memo. | An empty memo is exported as none. Such a bundle reads back, signs and submits. | `src/bundle/export.ts`, `test/unit/bundle/export.test.ts` (154c054) |
| B7 | BH-S7 | Low | The remedy for `tx_bad_auth` asked to sign again with the key the account requires. A bundle carries only the account's own signature, so the remedy could not be followed. | An inner `tx_bad_auth` says the account's signers or thresholds changed since the export, and to plan again. An outer one names the fee sponsor's key and says the same bundle can be submitted again. | `src/bundle/submit.ts`, `submit.test.ts` (635cc06) |
| B8 | EC-S10 | Low | On a bundle the ledger already has in full, `dustin submit` resolved the sponsor first. It read a secret or asked a server for nothing, and failed without them, although `docs/errors.md` says it exits 0. | The bundle is checked before the sponsor is resolved, and a finished bundle needs no sponsor: no secret is read and no server is asked. The stand-in signer signs nothing, and stops with `HORIZON_UNAVAILABLE` if a Horizon behind the check later shows a transaction left. A side effect: the sponsor's errors now come after the network and bundle checks. | `src/cli/commands/bundle.ts`, `src/bundle/model.ts` (`AppliedEarlier.feeAccount`), `test/unit/cli/bundle-cli.test.ts` (cdff293, 794601d) |
| B9 | AA11 | Low | `dustin submit`'s declined confirmation reused `close`'s remedy, which says `--yes` works only with `--execute`. | The remedy fits the command: `submit` says to add `--yes`, and that nothing was submitted. | `src/cli/commands/close.ts`, `src/errors/remedies.ts`, `docs/errors.md` (43221e1) |
| B10 | AA15 | Low | `close --help` said `--sponsor` must own `DUSTIN_SPONSOR_SECRET`, ignoring `--sponsor-url`. | It says that with `--sponsor-url` it names that server's sponsor. | `src/cli/program.ts` (43221e1) |
| B11 | AA4, AA9 | Low | Story E6-S3's AC1, `docs/errors.md` and the integration notes said an export refuses a plan made before the account moved on. It compares the sequence number only for a plan that ends in a merge, the only plan that records one (its sequence guard). A plan that found the account missing is refused as `CONFIG_INVALID`, not `BUNDLE_STALE`. | The documents say what the code does, and tell SDK users to export a plan right after making it; the CLI plans and exports in one command. The comparison for every plan is deferred (F6). | `docs/errors.md`, `docs/integration-notes.md`, `docs/stories/6-3-cli-sponsor-and-bundle.md` (a1541ea) |
| B12 | AA10 | Low | The bundle stop `UNEXPECTED_ERROR` (anything thrown that is not a `DustinError`) was not documented. | `docs/errors.md` has its row, and the CHANGELOG names it. | `docs/errors.md`, `CHANGELOG.md` (a1541ea) |

### The page

| Id | Sources | Severity | Finding | Resolution | Where |
|---|---|---|---|---|---|
| W1 | AA1 | Medium | The page could run a plan the reader never saw. When the account changed between the plan and the sponsor's connection, the gate added a sentence and still turned Close on. The SOW's week 2 asks it to refuse. | The gate compares the plan hash of the plan on the page with that of the plan made with the sponsor. A mismatch keeps Close off and offers Plan again. | `web/src/execute/flow.ts`, `panel.ts`, `web/test/`, `web/e2e/execute.spec.ts` (5cef3ae) |
| W2 | BH-W3, AA7, EC-W5 | Medium | The budget was the sponsor's per-close budget alone, ignoring what is left of its day. The gate ignored a plan over budget (`fees.withinBudget`), and the panel said "within its per-close budget" in every case. | The budget is the smaller of the per-close budget and what is left of the day. A day already spent is refused (`SPONSOR_BUDGET_EXCEEDED`), and so is a plan over budget. The sentence says which limit applies. | `web/src/execute/run.ts`, `flow.ts`, `panel.ts` (5cef3ae) |
| W3 | EC-W8 | Low | A sponsor whose cap is under 100 stroops gave `CONFIG_INVALID` about `maxBaseFeeStroops`, a field the reader never set. | `CONFIG_INVALID` names the sponsor's limit (`details.sponsorLimit`). | `web/src/execute/run.ts` (5cef3ae) |
| W4 | BH-W6 | Low | The sponsor and its approval were kept before they were shown, so a fault while showing them left a sponsor the reader never saw. | Shown first, then kept. An offline test injects the fault. | `panel.ts`, `web/e2e/execute.spec.ts` (5cef3ae, a1d1ea3) |
| W5 | BH-W7 | Low | A wrong confirmation's hint printed the end of the destination, the answer to the question it asks. | The hint no longer gives the answer. | `flow.ts` (5cef3ae) |
| W6 | EC-W19 | Low | `maxlength="4"` cut a pasted answer before it was trimmed. | No `maxlength`; the answer is trimmed. | `panel.ts` (5cef3ae) |
| W7 | BH-W8, EC-W7 | Low | A close that failed before its first report said "The close did not start." and offered no way on: the panel counted it as finished. | Only a report finishes a close. The panel says nothing was signed or submitted, and offers Close again and Plan again. | `panel.ts` (5cef3ae) |
| W8 | EC-W1, EC-W2 | Medium | Stop did not end a close waiting at the wallet. The wait for a click ignored the stop, and a signature that never settles (a wallet's window closed) was not raced against it. | The click wait and the signature both end on Stop (`EXECUTION_INTERRUPTED`), and nothing more is asked of the wallet or the sponsor. | `run.ts`, `panel.ts` (5cef3ae) |
| W9 | EC-W6, EC-W16 | Low | The form stayed editable during a close, so Plan again could plan another account. "A close is running" stayed after the close ended. | The form is locked while a close runs, and the status is cleared at its end. | `web/src/main.ts`, `panel.ts` (5cef3ae) |
| W10 | EC-W11 to EC-W15 | Low | Five faults in the progress rows: ledger outcomes were matched to rows by index, not by hash; titles used the current round's total; every failure read "failed on the ledger"; rows kept their waiting sentence after a refusal or a stop; and the wait for a sequence number was never shown, while its test asserted the wrong order. | Rows are matched by hash, each with its own total, and worded by their result. At the end, a row is marked not submitted or its outcome unknown. The wait has a row of its own, and the test follows the executor's order. | `web/src/execute/progress.ts`, `web/test/progress.test.ts` (5cef3ae) |
| W11 | BH-W9, EC-W9 | Low | The setup timeout (120 s) was shorter than the demo sponsor's worst case: Friendbot's retries and the wait for the account. | The worst case, 277 s, is computed from the retry schedule (`SETUP_WORST_CASE_MS`), and the page waits 297 s. | `web/src/execute/worker-transport.ts`, `demo-sponsor.ts` (5cef3ae) |
| W12 | BH-W10 | Low | A test's comment said the meta tag's `worker-src` allows the build's worker. A meta Content-Security-Policy does not govern a worker (ADR-0009, decision 8). | The comment is corrected. | `web/e2e/plan.spec.ts` (5cef3ae) |

### The live evidence writer

| Id | Sources | Severity | Finding | Resolution | Where |
|---|---|---|---|---|---|
| L1 | BH-W4, EC-W4 | Medium | A failed live run wrote a summary that read as a success: the evidence was written before the assertions, and its claims were fixed text. | Each test checks before it writes, and a failed run writes `FAILED.md`. The claims come from the captured data: the receipt's status word, the wallet's signatures, the demo sponsor's audit line, and the fee bumps signed. | `web/e2e/live.spec.ts` (f68f460) |
| L2 | BH-W12 | Low | The wallet check counted signatures only. | Each inner hash the close tried is among the wallet's signatures, in order when no retry ran. | `live.spec.ts` (f68f460) |
| L3 | BH-W2 | Medium | A screenshot could hold a secret as pixels: the scan read files, not the page. | Before each screenshot, the scan reads the execute section's text, its fields' values and the page's HTML; a secret stops the shot. | `live.spec.ts` (06fbf66) |
| L4 | EC-W17 | Low | The scan missed forms of a key: hex in capitals, base64 unpadded or URL-safe, the 64-byte NaCl key, raw bytes, and a list of byte values. | `secretScan()` looks for each of the run's keys in all of those forms, with six unit tests. | `web/e2e/helpers/evidence.ts`, `web/test/evidence.test.ts` (21188f1) |
| L5 | BH-W13 | Low | The live test's sponsor process could outlive a failed start, and nothing ended it if SIGINT did not. | A failed start ends the process and removes its directory. A stop sends SIGINT, then SIGKILL after 10 s, and runs only once; a hook after all the tests stops any process still running. | `live.spec.ts` (7130a6e) |
| L6 | LR1 | Low | The command line's guard run said, as fixed text, that the server printed no line on standard error for G-07. | Since S2 the server prints one. The run's check now requires it, and its summary quotes it from `serve.txt`. | `scripts/evidence-cli.mjs` (498c0e6) |

### Found while merging and running the gates

| Id | Severity | Finding | Resolution | Where |
|---|---|---|---|---|
| X1 | Medium | S1's first form refused an inner transaction once its upper time bound was at or behind the sponsor's clock. The page's demo sponsor runs in the visitor's browser, on the visitor's clock, and Dustin's inner transactions expire two minutes after the last ledger. A visitor's clock two minutes ahead would have had every fee bump refused. | An allowance of five minutes (`EXPIRY_CLOCK_ALLOWANCE_SECONDS`), tested at its boundary. The policy page names the risk that remains: a clock more than about seven minutes ahead. | `src/sponsor/policy.ts`, `docs/sponsor-policy.md` (51dcd23) |
| X2 | Medium | `npm audit --omit=dev --audit-level=high`, a gate of CI and of the release workflow, failed on the merged code. `follow-redirects` 1.16.0, which `axios` brings in through `@stellar/stellar-sdk`, has three high advisories (GHSA-q3jh-wrc6-jgq8, GHSA-8r9p-f939-6h3c, GHSA-mrwp-f3q8-3g9p) against 1.16.0 and 1.16.1. A tag would have stopped in the release's `verify` job. | `follow-redirects` 1.16.3 in the lockfile, the only change there. The audit passes, `npm audit signatures` verifies 218 registry signatures and 74 attestations, and the offline tier passes unchanged. | `package-lock.json` (80e222e) |

## Deferred, with the reason

| Id | Sources | What remains | Why not now | Written where |
|---|---|---|---|---|
| F1 | BH-S1 (the rest) | Anyone who can reach `POST /sign` can fill the budgets with envelopes that never apply: the transaction of a fresh key that was never funded, or a copy of an applied transaction still inside its time bounds. They cost the sponsor nothing, but their bids count until they leave the window. | Closing it needs a ledger read of the account's sequence number before a bid is counted, a design change for the sponsor service. The defence is who can reach the sponsor: loopback by default, exact origins, and an authenticating proxy when `--allow-remote` opens it. | `docs/sponsor-policy.md`, "Residual risks" |
| F2 | EC-S3 | Two sponsor processes on one key or one audit log do not see each other's bids, and nothing locks the log. | A lock across processes is outside the SOW. One process per key and per log is the documented rule. | `docs/sponsor-policy.md`, "Residual risks" |
| F3 | EC-S7 | The sponsor's own clock decides the window and the expiry rule. A clock S seconds ahead lets a bid leave the window S seconds before its envelope expires. | Reading the network's time on each request is the same design change as F1. Keep the clock synchronised; X1's allowance covers a small difference. | `docs/sponsor-policy.md`, "Residual risks" |
| F4 | BH-S9 | The audit log only grows, refusals included, and a start reads it whole. | Rotation is an operator's task. Lines older than the window may be archived while the server is stopped. | `docs/sponsor-policy.md`, "Residual risks" |
| F5 | EC-W10 | On the page, the wait for a click before each signature (Albedo, GHOSTSIG) uses the inner transaction's two minutes of validity. A late signature is refused as too late, and the close builds the transaction again, up to five times. | Building the transaction only after the click changes the executor's interface. The panel asks for the signature within two minutes beside its Sign button. | `docs/web-demo.md`, "The execute panel" |
| F6 | AA4 | An export compares the account's sequence number with the plan's only for a plan that ends in a merge. A partial plan exported after the account moved on is therefore exported as it is, and its transactions may fail on the ledger, at the sponsor's cost. Through the CLI, the plan and the export are one command. | A plan without a merge records no sequence number, and adding one changes the plan's published schema (`schemas/plan-schema.json`) and its hash. | `docs/integration-notes.md`, section 18.2; `docs/errors.md`, `BUNDLE_STALE` |

## Dismissed

- BH-W5: "the account changed since the plan" would show on every sponsor connect. It does not: the plan hash covers only the plan's structure (steps, grouping, blockers, the slippage bound), never the fees or the fee payer (`src/plan/plan.ts`, `structuralHash`). It therefore differs only when the account changed. AA1 is the real defect behind the observation (W1).
- BH-W11: `page-ready.png` was taken before the wallet connected. This was fixed before this review (f743fcb).

## The reviewers' open questions, answered

- Does the grouping keep a balance's payment or sale and its trustline's removal in one transaction, as G-02 requires? Yes: `groupUnits()` never splits a unit, and a conversion unit gets a transaction of its own (`src/plan/grouping.ts`).
- Does a non-integer `budgetStroops` reach `BigInt()` in `dustin submit`? No: `submitSigningBundle()` calls `validateExecuteOptions()`, which requires the budget to be a whole number of at least 1 (`src/execute/options.ts`).
- Does the sponsor's headroom treat a raised bid as a replacement for the same sequence number? Yes: `headroomStroops()` adds back the largest bid already counted for that source and sequence number (`src/sponsor/sponsor.ts`).
- The page and `dustin close --sponsor-url` divide the sponsor's cap per transaction by 101, the most operations a transaction may hold plus the fee bump's own, while `dustin submit --sponsor-url` divides it by the bundle's largest operation count plus one (`remoteFeeLimits()`, `src/cli/remote-sponsor.ts`). Is that a defect? No: a close plans before it knows its largest transaction, so it takes the bound that holds for any; a bundle is already built, so its own count is exact. Both stay within the server's cap. It is noted here as a difference only.

## Gates on the final code

On `80e222e`, the last commit that changes code; every later commit changes documents and evidence only.

At the root:

- `npm run lint`, `npm run format:check` and `npm run typecheck` pass.
- `npm test`: 140 files, 1,444 tests passed. Before the review's fixes there were 139 files and 1,404 tests (at `1654de2`, the merge of E6-S1 to E6-S4).
- `npm run build` and `npm run typecheck:examples` pass.
- `npm run check:package` passes with 26 files, and `npm pack --dry-run` lists the same 26 files: 1.3 MB packed, 4.9 MB unpacked.
- `npm audit --omit=dev --audit-level=high` passes since X2. `npm audit signatures` verifies 218 registry signatures and 74 attestations.

In `web/`:

- `npm run lint` and `npm run typecheck` pass. `npm test`: 12 files, 112 tests.
- `npm run build`: the main chunk is 199.39 kB (58.24 kB gzipped), the panel's chunk 671.80 kB (164.11 kB gzipped), the demo sponsor's worker 310.77 kB. `npm run check:bundle` finds no Node-only API in the three files.
- `npx playwright test`: 58 passed and 6 skipped (the live tests, without `DUSTIN_TESTNET=1`), in the desktop and phone projects.

Live on the testnet, on the same code (story E6-S6):

- The command line's cases `sponsor-url`, `bundle` and `guards` (`scripts/evidence-cli.mjs`): every check passes, the guards run's G-07 line on standard error included (L6).
- The page's three live tests (`web/e2e/live.spec.ts`, `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`): 3 passed, the account changed after the plan included.
- The six run directories were scanned before they were written, and again before they were committed. `npm run evidence:check` on the evidence package and the six summaries: 223 links and hashes, 208 ok, 15 gone (the five closed accounts), 0 failed, 0 unchecked.

Not run here: CI on GitHub and the release workflow. The branch has no remote; the builder pushes it to `main` and tags the release.

## Sources

- The diff: `git diff c031e4f 80a216b -- src web/src web/e2e scripts .github/workflows`.
- The layers' findings and their triage are summarised in the tables above. Every resolution names its commit on the branch `instaward-2`.
- The merges: `805eea8` (the page), `97699f8` (the live evidence writer), `683e363` (the sponsor), `1aebac5` (the signing bundle and `dustin submit`).
