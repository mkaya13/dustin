# Story 6.2: Policy-guarded sponsor service and its client

Status: done

## Story

As a sponsor operator,
I want my fee-bump key behind a policy that signs only the fee bumps of a close, within caps and budgets I set, and records every hash it signs,
so that I can let a wallet user close an account at my expense without running a faucet for anyone's transactions.

## Acceptance Criteria

1. `createSponsorService({ signer, networkPassphrase?, limits?, killSwitch?, audit?, restore?, now? })` signs a fee bump only when every guard passes, in the order of decision I2-04, and refuses at the first that fails: G-06 kill switch (`SPONSOR_DISABLED`), then G-02 operation allow-list, G-01 proof of control, G-03 fee cap, G-04 per-close budget and G-05 per-day budget (`SPONSOR_POLICY_REFUSED` with `details.guard`). A request that is not a fee bump's XDR is `CONFIG_INVALID`. Every refusal is at stage `sponsor` and counts nothing.
2. G-02 reads the whole envelope: a fee bump whose fee source is this sponsor, around an inner transaction from a classic account other than the sponsor, with at least one operation, each acting for the inner source and of one of the six close shapes with the parameters Dustin builds, a balance leaving only with the removal of its trustline later in the same transaction, a merge only last, and an upper time bound no later than one window after the sponsor signs.
3. G-01: the inner transaction carries a valid signature of its source's key, under that key's hint, over the testnet hash. G-03: the bid per operation (`fee <= maxBaseFeeStroops x (operations + 1)`) and the total fee stay within the caps.
4. G-04 and G-05 count bids in a rolling window of `windowSeconds` by the largest bid per inner source and sequence number: a rebuild with a higher bid adds only the difference, and a bid leaves the window when it is `windowSeconds` old. Two requests in flight cannot both pass a budget that fits one; a bid is taken back when the sponsor's signer throws or its signature cannot be recorded.
5. G-07: one audit record per decision, signed or refused, is stored (the `audit` callback awaited) before the answer goes out, with the hashes, the account, the sequence number, the operations, the fee and the spending after the decision. An audit log that cannot record a signature withholds it and refuses with the guard `audit-log`; one that cannot record a refusal still refuses. `restore` counts the signed records of this sponsor that are still in the window again, and a damaged signed record is `CONFIG_INVALID`.
6. `info()` answers the protocol version, the sponsor, the network, whether it is on, the limits, the six shapes and what the window has spent. Limits are positive whole numbers; the network is the testnet; nothing a serialiser can reach holds the secret. The service is its own `SponsorTransport`.
7. `sponsorSigner(transport, info)` signs only fee bumps whose fee source is `info.sponsor` (`WRONG_SIGNER` before anything is sent), sends `{ feeBumpXdr }`, and adds a signature only from an answer that is the same fee bump (same hash) with a signature that verifies against the sponsor; anything else is `SPONSOR_UNREACHABLE`, and a refusal of the sponsor is thrown as it is. `connectSponsor(transport)` refuses another protocol version (`SPONSOR_UNREACHABLE`), another network (`MAINNET_REFUSED`) and a switched-off sponsor (`SPONSOR_DISABLED`), and returns a clean copy of the info with its signer.
8. `httpSponsorTransport(baseUrl, { fetch?, timeoutMs? })` speaks `GET <base>/info` and `POST <base>/sign` with JSON (decision I2-05), turns a refusal body `{ error: { code, message, guard?, remedy? } }` with a sponsor's code (`SPONSOR_POLICY_REFUSED`, `SPONSOR_DISABLED`, `CONFIG_INVALID`, `MAINNET_REFUSED`) into that DustinError with `details.guard` and the remedy, and everything else (no connection, a timeout through an AbortController, an HTTP error without the body, HTML, a body of the wrong shape) into `SPONSOR_UNREACHABLE`. It handles trailing slashes, uses the global `fetch` by default and no Node API.
9. Every transaction Dustin builds for the recorded fixtures and for generated accounts passes the allow-list.
10. The executor closes the recorded messy fixture offline, and a fresh messy fixture on the live testnet, with the service as the fee sponsor: every envelope is a fee bump of the sponsor, and every hash the report lists is in the audit log. A policy refusal or the kill switch mid-run stops the run, and the report says what applied.

## Tasks / Subtasks

- [x] Task 1: the policy as a pure function (`src/sponsor/policy.ts`): G-02 with the envelope's shape and expiry, G-01, G-03, G-04, G-05 (AC: 2-4)
- [x] Task 2: the service (`src/sponsor/service.ts`): limits, the kill switch, the rolling window with reservations, the audit log failing closed, restore, `info()` (AC: 1, 4-6)
- [x] Task 3: the guard `audit-log` in `SponsorGuard` (`src/sponsor/protocol.ts`) (AC: 5)
- [x] Task 4: the closing side (`src/sponsor/remote.ts`): `sponsorSigner()`, `connectSponsor()`, `httpSponsorTransport()` (AC: 7, 8)
- [x] Task 5: the pure policy exported from the SDK entry, after the second Instaward's block (`src/index.ts`)
- [x] Task 6: unit tests G-01 to G-07, the service, the client and the transport; the property test over the fixtures and generated plans; the executor offline; the live test (AC: 1-10)

## Dev Notes

- Decisions I2-03 to I2-05 and I2-09; ADR-0008, decisions 2 to 9. The one-page policy for readers is [`../sponsor-policy.md`](../sponsor-policy.md).
- Defaults (`DEFAULT_SPONSOR_LIMITS`): 10,000 stroops per operation, 1,000,000 stroops per transaction, 2,000,000 stroops per close and 100,000,000 stroops per day, in a window of 86,400 seconds.
- Why the largest bid per sequence number: the inner sequence number is consumed when the transaction applies, so of all the envelopes signed for one inner source and sequence number at most one is ever charged ([fee-bump validity](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#validity-of-a-fee-bump-transaction), [application](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#application)). `FeeSponsor` already counts a run this way; the service counts a window.
- Why G-02 bounds the expiry: a fee bump is charged when it applies, which may be any time before its inner transaction's upper time bound. If that bound lay beyond the window, a bid could leave the window and the budgets while its envelope could still be charged. The rule refuses an inner transaction without an upper bound (`maxTime` 0) or one expiring later than `windowSeconds` after the sponsor signs; one already expired is harmless and passes (the network refuses it). The executor's inner transactions expire within 120 seconds by default, one hour at most.
- The six shapes, with Dustin's own parameters (`src/tx/operations.ts`; [list of operations](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations)): an offer cancelled with `manageSellOffer` amount 0 and its id; a sale, a strict-send path payment of a credit asset for XLM to the account itself; a return or a send, a payment of a credit asset; a trustline removed with limit 0, of a credit asset or a pool share; a data entry removed with no value; the merge. Anything else is refused, an XLM payment included: only the merge moves the account's XLM. Only the removal of a credit asset's own trustline lets that asset's balance leave.
- Order of work in `sign()`: parse the request, await the kill switch, then, with no await in between, read the clock, prune the window, run the policy and reserve the bid; then await the sponsor's signer, then the audit record, then answer. The reservation before the first await after the policy is what makes AC4's concurrency hold; it is taken back on any failure after it.
- A refusal carries the policy's details beside the guard: the fee and the cap for G-03, the bid, what was spent and the budget for G-04 and G-05 (`details.feeStroops`, `capStroops`, `bidStroops`, `spentStroops`, `budgetStroops`).
- The HTTP status of a refusal (403 for a guard, 503 for the kill switch, 400 for a request that is not one, I2-05) is the server's; the client honours a refusal body whatever the status and adds the status as `details.httpStatus`. A network failure, a timeout, a 429 or a 5xx without the body is `SPONSOR_UNREACHABLE` with `retryable: true` and the verdict `retry-same`: the same fee bump asked again counts nothing new. Another 4xx, or a 2xx of the wrong shape, is not retryable.
- The client sends `accept: application/json` on both routes and `content-type: application/json` on `POST /sign`; from a page on another origin the POST is therefore preceded by a CORS preflight, which the server answers for the origins it is given (I2-05).
- What a caller passes to `executeClose()`: `budgetStroops: info.limits.perCloseBudgetStroops`, so that a plan whose bids cannot fit stops in the executor before anything is signed (`OVER_BUDGET`, status `aborted`, nothing thrown), and `maxBaseFeeStroops` no higher than `Math.min(info.limits.maxBaseFeeStroops, Math.floor(info.limits.maxFeePerTransactionStroops / 101))`, so that a transaction of 100 operations at the highest bid passes G-03. The sponsor's per-close budget spans its window while the executor's starts again at each run, so a run after an interrupted one can meet `SPONSOR_POLICY_REFUSED` with the guard `per-close-budget` midway.

### References

- [`../instaward-2/README.md`](../instaward-2/README.md), decisions I2-03, I2-04, I2-05, I2-06, I2-08 and I2-09
- [`../adr/ADR-0008-split-signer-and-sponsor-policy.md`](../adr/ADR-0008-split-signer-and-sponsor-policy.md); ADR-0002, ADR-0003, ADR-0006
- [`../errors.md`](../errors.md), rows `SPONSOR_POLICY_REFUSED`, `SPONSOR_DISABLED`, `SPONSOR_UNREACHABLE`
- [`2-1-fee-bump-submission-engine.md`](2-1-fee-bump-submission-engine.md) (`FeeSponsor`, the content checks and the budget of a run)

## Dev Agent Record

### Agent Model Used

dev-story workflow (AI developer agent)

### Implementation Plan

- `evaluateSponsorPolicy(envelope, { sponsor, limits, nowMs, counted })` is pure: G-02 (`checkOperationAllowList()`), then G-01 (`isSignedBy()` of `src/sponsor/signatures.ts`), G-03 with integer arithmetic on the fee, then G-04 and G-05 from the bids already counted for the same sequence number, the account and the window. It returns the approval with the spending after it, or the refusal with its guard, reason and details.
- `createSponsorService()` resolves the limits, checks the signer, re-counts `restore`, and keeps the window as bids sorted by time with sums per account and in all; a bid is an object, so a take-back removes exactly the one reserved. `info()` prunes the window before it answers.
- `sponsorSigner()` and `connectSponsor()` validate what the transport answers field by field and keep only the protocol's fields; `httpSponsorTransport()` validates its base URL and timeout once, then maps each answer: the refusal body first, then the HTTP status, then the shape.

### Debug Log References

- The generated-snapshot property test met plans whose transactions cannot be built (the generator's pool ids are not real; `LEDGER_DATA_INVALID`): those never reach a sponsor, so they are skipped and the test requires over a thousand built transactions.
- A fee that does not divide evenly by `operations + 1` could not be made with the SDK's builder; the test patches the fee bump's fee in its XDR to check `fee <= cap x (operations + 1)` exactly.
- The first executor test of a policy refusal mid-run passed the sponsor's per-close budget to the executor too, and the executor stopped first (`OVER_BUDGET`, report `aborted`, nothing thrown). That is now its own test; the mid-run refusal comes from bids an earlier run left in the sponsor's window, restored from its audit log.

### Completion Notes List

- AC1: `service.test.ts` maps each policy refusal to `SPONSOR_POLICY_REFUSED` with its guard at stage `sponsor`, a malformed request to `CONFIG_INVALID`; `policy.test.ts` checks the order G-02, G-01, G-03, G-04, G-05; G-06 refuses while the switch is on, a malformed request included, awaits an asynchronous switch, and counts a switch that throws or answers anything but `false` as on.
- AC2 and AC3: `policy.test.ts`, describes G-02, G-01 and G-03: the six shapes, a plain transaction, another fee source, a sponsor-sourced or muxed inner source, a foreign operation source, 21 forbidden operations and variants of each shape, a balance leaving without its trustline, the merge's place, the expiry rule, an unsigned inner transaction, a wrong hint, another network's signature, the caps at and one stroop over, a fee that does not divide evenly.
- AC4: G-04 and G-05 in both test files: budgets reached exactly, the difference of a rebuild, the window's edge to the millisecond; `concurrency`: two requests arriving together against a budget that fits one, and a reservation taken back when the signer throws.
- AC5: G-07: the record is stored before the answer, failing closed on a signature (its bid taken back), the refusal kept with its reason when its own record fails, a signer that throws audited and rethrown; `restore` re-counts, drops records of another sponsor or refused ones, and refuses a damaged signed record.
- AC6: `info() and construction`: the exact info and copies of it, another network refused, limits 0, -1, 1.5, NaN, Infinity and 2^60 refused, a signer without a G... key refused, no secret in any serialisation.
- AC7 and AC8: `remote.test.ts`, describes `sponsorSigner`, `connectSponsor` and `httpSponsorTransport`: the round trip through the service directly and through a fetch that serves the protocol as a server would, the routes, headers and body sent, trailing slashes and a base path, refused URLs and timeouts, every refusal code with its guard, remedy and status, every answer that is not the protocol with its retryability, the default 30-second timeout on fake timers, the timer cleared after every answer.
- AC9: G-02 over the recorded messy, edge (every variant) and pool-share closes and 1,200 generated snapshots: every transaction built passes, and together they use all six shapes.
- AC10: `test/unit/execute/split-signer.test.ts`: the messy close with every envelope a fee bump of the sponsor and the audit log holding every hash in order; a policy refusal mid-run (`SPONSOR_POLICY_REFUSED`, guard `per-close-budget`, report `failed`, stop at stage `sponsor`) and the kill switch mid-run (`SPONSOR_DISABLED`) each stop the run after the first envelope; a plan over the budget stops in the executor with `OVER_BUDGET` before the wallet or the sponsor is asked. The live close of 2026-12-05 (the testnet resets on 2026-12-16), with the sponsor service signing every fee bump through `connectSponsor()`:
  - account `GBTF4UT76IKCLYOSTG7SJLUP7RB7TXWVFCSXS2E5FAB6RQOXDQXZJD55`, fee sponsor `GAGFMGAKNSHFC44QYPYJ7PV2Z2SJUZ54DFZBY7PACM27RM3V7JNZXLXD`, destination `GCOVRP5DLCBLNK3VBYWHCJBIWIR5DXKD2JJ3FZLF7BDL7LSSEBGJHIPZ`
  - cleanup, ledger 6088205: `032fa8087a62f369992fb0d58e9c9c8bee59ab905a09147c2592a8541b938299`
  - convert, ledger 6088206: `107552fcaee4b4a954dca29ea1a7cf3e7f57791b84ee3906f521952b880fafde`
  - merge, ledger 6088207: `c8938fd915485476d663b4ceb0a70fbf18a7daa42434b7ca4a26884b54cef9f8`
  - status `closed`; Horizon's `fee_account` is the sponsor and `source_account` the closed account for all three; the audit log holds three signed records, one per hash, and no refusal; no secret in the report or the log.
- Unit tests: 22 in `policy.test.ts`, 20 in `service.test.ts`, 20 in `remote.test.ts`, and 5 in `split-signer.test.ts` shared with story E6-S1; the whole offline suite is 134 files, 1,343 tests. Lint, format check, typecheck, build, the browser-safety check and the package check (26 files) pass.

### File List

- `src/sponsor/policy.ts` (new)
- `src/sponsor/service.ts`, `src/sponsor/remote.ts` (modified: the stubs of the shared contract, implemented)
- `src/sponsor/protocol.ts` (modified: the guard `audit-log`)
- `src/index.ts` (modified: exports appended after the second Instaward's block)
- `test/unit/sponsor/policy.test.ts`, `test/unit/sponsor/service.test.ts`, `test/unit/sponsor/remote.test.ts`, `test/unit/execute/split-signer.test.ts`, `test/testnet/split-signer.test.ts` (new)
- `docs/stories/6-2-sponsor-policy-service.md`, `docs/adr/ADR-0008-split-signer-and-sponsor-policy.md` (new)

## Change Log

- 2026-12-05: the sponsor policy, the service, the closing side and the HTTP transport; G-01 to G-07, the property test over every close Dustin builds, the executor offline and on the live testnet. Status: review.
- 2026-12-05, closing review of Epic 6 ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md), S1 to S8 and X1): G-02 also refuses an inner transaction that can never apply (an upper time bound five minutes or more behind the sponsor's clock, the five minutes an allowance for a clock that runs ahead of the network's, such as a visitor's for the page's demo sponsor; a lower bound after the upper one), so it no longer counts against the budgets; this replaces the Dev Note above that an expired one passes. The service refuses limits that do not fit together (`resolveSponsorLimits`: a cap per operation below 100 stroops, a cap per fee bump below 200, a per-close budget above the per-day budget) and, at restore, any record that is not whole (`auditRecordProblem`), naming it; it skips only whole records of another sponsor. On the closing side, every text of a sponsor's answer that Dustin passes on has its control characters replaced and is cut after 1,000 characters (`remoteText`). Through `dustin sponsor serve` (story E6-S3): the audit log writes each record whole or cuts it back, and says on standard error when it cannot write; the kill switch file fails closed; `--sponsor-url` refuses a sponsor whose limits cannot pay the minimum bid. [`sponsor-policy.md`](../sponsor-policy.md) gains these rules, the budgets counting bids rather than charges, and its residual risks.
- 2026-12-05: Status: done, after the closing review ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md)).
