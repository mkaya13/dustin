# Story 6.4: The page's execute path

Status: done

## Story

As a reviewer or a pilot developer with a testnet account and a browser wallet,
I want the hosted page to close the account it planned, with my wallet signing each transaction and a fee sponsor paying the fees,
so that I can see a whole close, hashes and receipt included, without a terminal and without giving any page a secret.

The second Instaward's deliverable D1 for the page ([`../instaward-2/README.md`](../instaward-2/README.md), decisions I2-06, I2-07 and I2-09). ADR-0009 records the decisions and amends ADR-0007's plan-only rule; the planner and everything the plan-only page promised stay as they were.

## Acceptance Criteria

1. AC-E6-S4-1: **Then** after a CLOSABLE plan, and only then, the page offers a panel "Close this account from your wallet (testnet)"; all of its code is imported on demand; until it is opened the page loads nothing new, starts no worker and stores nothing.
   - **Met.** `web/src/main.ts` shows the section for a CLOSABLE plan only, hides it when an input changes (unless a close runs) and imports `src/execute/panel.ts` when the reader presses the button. A build-only plugin (`web/vite.config.ts`) gives `src/execute/` its own copy of the SDK's modules, so the planner's chunk does not carry the executor: 199.16 kB (58.15 kB gzipped) against 195.28 kB (56.50 kB) before; the panel's chunk is 666.39 kB (162.07 kB gzipped) with a 1.52 kB stylesheet. The Playwright test plans a BLOCKED account (no panel), then the example (the panel offered), and asserts no request for the panel's or the worker's files, no worker, empty `localStorage`, `sessionStorage` and cookies, then the same after opening, except the panel's chunk and stylesheet.
2. AC-E6-S4-2: **Then** the reader chooses a fee sponsor: (a) the demo sponsor, in a dedicated module worker with a throwaway key funded by Friendbot, waiting for Horizon, answering `info` and `sign` with `createSponsorService({ signer: keypairSigner(key) })`, reached through a `SponsorTransport` over `postMessage` (ids, timeouts, errors `{ code, message, guard?, remedy? }` raised again as DustinErrors), its secret never leaving the worker; or (b) "your sponsor process" at a URL, `http://127.0.0.1:8787` by default, through `httpSponsorTransport()`. Then `connectSponsor()`, and the panel shows the sponsor's address, its limits and whether it signs.
   - **Met.** `web/src/execute/sponsor-worker.ts` and `demo-sponsor.ts` (the worker: a new key per start, Friendbot with three tries and a check whether a failed try funded the account, Horizon polled until it shows the account, then the SDK's sponsor service with the published defaults, progress and audit records posted to the page, the public key only); `worker-transport.ts` and `worker-protocol.ts` (the page's side: request ids, 30 s for `info` and `sign`, 120 s for the setup, late answers dropped, a failed worker failing every open request, errors raised again with the guard and the remedy); `sponsors.ts` (the worker created with `new Worker(new URL("./sponsor-worker.ts", import.meta.url), { type: "module" })`, emitted as `assets/sponsor-worker-*.js`; the sponsor process's URL accepted on `127.0.0.1` or `localhost` only, without credentials, a query or a fragment). `panel.ts` shows the sponsor's account with its explorer link, whether it signs, the four limits, what its window has spent and the plan made with it.
3. AC-E6-S4-3: **Then** the page plans again with `feeSponsor` the connected sponsor, and that plan is the one approved and run.
   - **Met.** `run.ts` `planWithSponsor()`: the plan's account, destination, memo and ladder order, `feeSponsor: info.sponsor`, `budgetStroops` the sponsor's per-close budget and `maxBaseFeeStroops` `sponsorFeeCap()`: the smaller of the cap per operation and the cap per transaction divided by 101 (9,900 stroops with the defaults), as `connectSponsor()` documents since the merge of E6-S2. The panel says when the account changed between the two plans, and shows the first blocker when the new plan is not CLOSABLE.
4. AC-E6-S4-4: **Then** the reader connects a wallet from a picker that says which wallets this browser has; the page asks the wallet for its address and its network, accepts only the planned account on the testnet, and explains a refusal plainly.
   - **Met.** `wallet-modules.ts` (twelve modules of the Stellar Wallets Kit 2.8.0, each from its own subpath; ADR-0009 lists those left out and why) and `wallets.ts` (`isWalletAvailable()`, at most 3 s; `connectWallet()`: a decline is `WALLET_REJECTED`, another failure `WALLET_ERROR`, another account `WRONG_SIGNER` with what to do, another network `MAINNET_REFUSED` naming it, an answer that names no network refused too; a wallet that cannot report its network, SEP-43 code -3, is accepted and the panel says that each signature is checked against the testnet transaction).
5. AC-E6-S4-5: **Then** the reader confirms by typing the last 4 characters of the destination, as the CLI asks.
   - **Met.** `flow.ts` `isConfirmed()` (the CLI's comparison, `src/cli/commands/close.ts`) and `closeGate()`: the button stays off, with the reason in words, until the sponsor is connected, the plan made with it is CLOSABLE, the wallet is connected and the characters match; it is off while a close runs and after it.
6. AC-E6-S4-6: **Then** "Close the account" runs `executeClose(plan, { account: walletSigner(module, { address, networkPassphrase }), feeSponsor: signer }, { confirm: true, onDrift: "abort", budgetStroops, maxBaseFeeStroops, onEvent, onReport })`, shows each transaction's progress, then a receipt (the report as the CLI prints it, the verification, the links); a drift stops the run before anything is signed, says so plainly and offers to plan again; `WALLET_REJECTED`, `WALLET_ERROR`, `WALLET_SIGNATURE_INVALID`, `SPONSOR_POLICY_REFUSED` (with its guard), `SPONSOR_DISABLED` and `SPONSOR_UNREACHABLE` have titles in words.
   - **Met.** `run.ts` `runClose()` (the signers wrapped to report when each is asked and has signed); `progress.ts` (the executor's events and the signers' as rows: waiting for the wallet, for the sponsor, submitted, applied in ledger N with the fee the sponsor paid, failed with its result; the outcome in words, an envelope signed but never posted counted as nothing submitted); `panel.ts` (the rows with their hashes and explorer links, "Stop the close" through an `AbortSignal`, a click asked before each signature for the wallets that open a window, the browser asked before leaving while a close runs, the receipt: the status, Horizon's answer for the account, the links, each transaction, the report as the CLI prints it, the report JSON, the demo sponsor's audit log, "Plan again" unless the account is closed). `web/src/plan.ts` titles every code of the list, the guard in words (the audit log's included, added by E6-S2), and `EXECUTION_INTERRUPTED` ("The close was stopped").
7. AC-E6-S4-7: **Then** the Content-Security-Policy gains only what the new path needs, and the tests assert the new policy.
   - **Met.** `connect-src` adds `https://friendbot.stellar.org`, `http://127.0.0.1:*` and `http://localhost:*`; `worker-src 'self'` is added; nothing else changes (ADR-0009, decision 8, with why each and the Chromium observation that the page's policy does not govern the worker). `web/e2e/plan.spec.ts` asserts the whole tag; both specs fail on any console message naming the policy.
8. AC-E6-S4-8: **Then** the page keeps its guarantees: no secret input, no cookie, no storage before a wallet connects (and what a module writes after, if anything, documented), Horizon GET-only while planning, the earlier tests green, the page's copy conventions.
   - **Met.** No shipped module writes storage (ADR-0009, decision 4, from the kit's code); the tests find `localStorage`, `sessionStorage` and cookies empty after a wallet connects and after a full close, no control that names a secret in the panel, and nothing shaped like a secret seed in the page after the demo sponsor starts and after a close. The plan-only tests pass unchanged except the lead sentence and the policy, which this story changes (the old sentence is quoted in `docs/web-demo.md`).
9. AC-E6-S4-9: **Then** unit tests cover the worker transport, the panel's state logic and the error titles; offline Playwright tests cover the panel only after a plan, the demo sponsor with Friendbot and Horizon answered in the test, the sponsor process with `/info` answered in the test, an emulated extension wallet signing in Node, a wrong address and a wrong network refused, the confirmation gate, a drift refusal with nothing submitted and a full close; a live test, skipped unless `DUSTIN_TESTNET=1`, closes a fresh messy fixture through the built page, run once with its hashes recorded here.
   - **Met.** See the table below and the Completion Notes. The full offline close runs on the repository's fake ledger, which applies the fee bumps the page posts; the live run of 2026-12-05 is recorded below.
10. AC-E6-S4-10: **Then** `docs/web-demo.md`, ADR-0009 (with the wallet modules' decision and its evidence) and this story describe the work.
    - **Met.** ADR-0007 carries a one-line pointer to ADR-0009 under its decision 1.

| AC | Tests |
|---|---|
| 1 | `web/e2e/execute.spec.ts` "offers the panel after a CLOSABLE plan only, and loads none of its code until it is opened" |
| 2 | `web/test/worker-transport.test.ts`, `web/test/demo-sponsor.test.ts`, `web/test/demo-close.test.ts`; e2e "the demo sponsor: a worker of the build funds a throwaway key ...", "the demo sponsor says so in plain words when Friendbot does not fund it", the three "your sponsor process" tests |
| 3 | `web/test/run.test.ts` ("planWithSponsor", "sponsorFeeCap"); e2e demo sponsor (the bid of 9,900 stroops in the summary) |
| 4 | `web/test/wallets.test.ts`; e2e "wallet: ..." (4 tests) |
| 5 | `web/test/flow.test.ts`; e2e "Close the account waits for the sponsor, the wallet and the typed confirmation" |
| 6 | `web/test/progress.test.ts`, `web/test/run.test.ts`, `web/test/plan.test.ts`, `web/test/demo-close.test.ts`; e2e "a drift stops the close ...", "a wallet that declines to sign ...", "a refusal of the sponsor process's policy ...", "closes the account ..." |
| 7 | `web/e2e/plan.spec.ts` (the policy's tag, no violation), every execute test that collects console messages |
| 8 | `web/e2e/plan.spec.ts` (unchanged checks), `web/e2e/execute.spec.ts` (storage, copy, secret shape, hosts) |
| 9 | all of the above; `web/e2e/live.spec.ts` |
| 10 | a reading of the documents |

## Tasks / Subtasks

- [x] Task 1: the kit in `web/` (2.8.0, exact), one copy of the Stellar SDK in the bundle, the panel's own chunk, ES module workers (AC: 1)
- [x] Task 2: the error titles of the panel's codes (AC: 6)
- [x] Task 3: the demo sponsor's worker and its `postMessage` transport (AC: 2)
- [x] Task 4: the wallet modules and the address and network checks (AC: 4)
- [x] Task 5: the close's logic: the gate, the progress rows, the run (AC: 3, 5, 6)
- [x] Task 6: the panel, its stylesheet, the page's wiring, the policy, the offline Playwright tests (AC: 1-8)
- [x] Task 7: the merge of E6-S1 and E6-S2 (instaward-2 at `c884ba7`), and what it changed here: the fee cap, the audit-log guard, the capability probe removed (AC: 3, 6, 9)
- [x] Task 8: the live test, run once on the testnet (AC: 9)
- [x] Task 9: ADR-0009, `docs/web-demo.md`, this story (AC: 10)

## Dev Notes

- Decisions I2-06, I2-07 and I2-09; ADR-0008 for the two signers, ADR-0009 for this story's own decisions.
- The executor is used as it is: `confirm: true` and `onDrift: "abort"`, so an account that changed since the approved plan stops the run before the wallet is asked for anything; the report and every hash come from the executor.
- SEP-43 code -3 means "not supported": Albedo, Rabet, Hana and OneKey answer it to `getNetwork()` (kit 2.8.0, `esm/sdk/modules/*.module.js`). `walletSigner()` accepts only signatures that verify over the testnet transaction's hash, which covers the network passphrase, so those wallets are safe to accept.
- `@stellar/freighter-api` 6.0.0 talks to the extension with `window.postMessage`: the page posts `{ source: "FREIGHTER_EXTERNAL_MSG_REQUEST", messageId, type, ... }`, the extension answers `{ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId, ... }` (its spelling). The emulated wallet of the Playwright tests answers `REQUEST_CONNECTION_STATUS`, `REQUEST_ALLOWED_STATUS`, `REQUEST_ACCESS`, `REQUEST_PUBLIC_KEY`, `REQUEST_NETWORK_DETAILS` and `SUBMIT_TRANSACTION` that way.
- A worker loaded from the page's origin runs under the policy of its own response, not the page's meta tag (MDN, cited in ADR-0009); Playwright's `page.route` sees the worker's requests in Chromium, so the tests answer Friendbot and Horizon for the worker too.
- The page talks to `dustin sponsor serve` with `GET /info` (a simple request) and `POST /sign` with a JSON body (a preflight); the server must allow the page's origin (I2-05).

### References

- [`../instaward-2/README.md`](../instaward-2/README.md), decisions I2-01, I2-05, I2-06, I2-07, I2-09
- [`../adr/ADR-0009-web-execute-path.md`](../adr/ADR-0009-web-execute-path.md); ADR-0007, ADR-0008, ADR-0003
- [`../web-demo.md`](../web-demo.md); [`../sponsor-policy.md`](../sponsor-policy.md)
- [`5-1-web-demo-plan-only.md`](5-1-web-demo-plan-only.md), the plan-only page this story extends

## Dev Agent Record

### Agent Model Used

dev-story workflow (AI developer agent)

### Implementation Plan

- Pure logic first, each with unit tests and no DOM: the worker's protocol and transport, the worker's inside (`demoSponsor()`, its network and its service injected), the wallet checks, the gate, the progress rows and the outcome, the run. Then the panel's DOM over them, then the page's wiring and the policy, then the Playwright tests, then the live test.
- The panel exchanges only plain data and errors with the page, so its own copy of the SDK (a build-only Vite plugin) cannot disagree with the planner's: `describeError()` recognises a DustinError by its shape.
- The emulated wallet speaks the extension's protocol, not the kit's, so the kit's Varial module, `walletSigner()` and the page run exactly as with the real extension.

### Debug Log References

- Node 24 has no `ErrorEvent`; the worker transport reads an error event's `message` by its shape.
- Vitest could not import the kit's ES modules, which import `@stellar/freighter-api`'s CommonJS build by name: the kit is inlined (`test.server.deps.inline`).
- The kit's Bitget module's id is `BitgetWallet`.
- With the SDK's sponsor still a stub, the first Playwright tests of a close were written to skip on `NOT_IMPLEMENTED`; after the merge of E6-S1 and E6-S2 (`d9e8f4a`) the probe and every skip were removed, and all run.
- After the merge: the worker grew from 74 kB to 308 kB (the real sponsor service and the transaction code it parses with); `executeClose()`'s `maxBaseFeeStroops` became the smaller of the sponsor's two caps; the `audit-log` guard got its words.
- Playwright resolves imports through `web/tsconfig.json`'s `paths`, which pointed `@stellar/stellar-sdk` at a `.d.ts` file ("Stripping types is currently unsupported for files under node_modules"); the entry now names the root's package directory, which TypeScript reads through its `types` and Playwright through its `main`.
- On the phone project, the run's status line carried a whole 56-character address and widened the page, and a click on the receipt landed on other elements: the panel breaks long words (`overflow-wrap: anywhere`).
- `getByLabel("Fee sponsor")` also matched the panel's step 1 (`aria-labelledby` "1. A fee sponsor"); the test asks for the form's text box by its role and full name.
- The wallet's own refusal messages name the kit module's product name ("Varial"); the picker's label says "Varial (formerly Freighter)".
- A wallet whose `getNetwork()` answered something that is not an object would have thrown a TypeError; it is refused as a network it does not name.
- The first live attempt built the fixture inside the test, after Playwright had created the page; when the build ended (48 s) the page was already closed, which an idle probe of 50 s did not reproduce. The fixture is now built in `beforeAll`, before any page exists, and the second attempt passed. The first attempt's fixture, `GDFIBGAID3NYSZ6YWVIMKVQ5NHUPQN2OGOOVYCT7OWEI33WWSZH3YPYJ`, was left on the testnet unclosed; it disappears with the reset of 2026-12-16.
- Observed in Chromium on 2026-12-05: with `https://friendbot.stellar.org` removed from the built page's `connect-src`, the demo sponsor's worker still funded its key and no violation was reported (ADR-0009, decision 8).

### Completion Notes List

- AC1 to AC8: see the criteria above.
- AC9, offline, since the closing review: `web/test/` holds 12 files and 112 tests: 11 files and 106 tests of this story and its review (86 before the review, 33 before this story), and `evidence.test.ts`, the 6 tests of story E6-S6's evidence scan; `web/e2e/plan.spec.ts` 9 tests and `web/e2e/execute.spec.ts` 20 tests (15 before the review), each on a desktop and a phone project: 58 runs pass, and the 3 tests of `web/e2e/live.spec.ts` (1 from this story, 2 added by story E6-S6) are skipped without `DUSTIN_TESTNET=1`, 6 runs.
- AC9, live, 2026-12-05 (the testnet resets on 2026-12-16): `DUSTIN_TESTNET=1 npx playwright test e2e/live.spec.ts --project=desktop` built a fresh messy fixture, then closed it through the built page in about 28 s (the page's whole part of the test), with the demo sponsor funded by the real Friendbot in the page's worker and the emulated Varial holding the fixture's key:
  - account `GBTS74UCOG35GWPGC4MFAG3TIX4DF6ZR5R3LY2T4KXXRMF66JLJI427F`, destination `GCFDW4HSJMOPJPBO2C7GL2TWU7YLJ5WTDMJZLUMD6TUQ45RX5GOIYMPE`, demo sponsor `GBYV4BQ7HHPEVUVLEKUXBCGFC2KXZCRWCE2WF65DVAC77CABPQHTDBZN`
  - cleanup, ledger 6088535: `159b7ddb21106024682308b670214a0799395111cb8c081e3a75c953289e3c9b`
  - convert, ledger 6088536: `601c4e6c37137e02855b0a01fc198da39b10577074ee2459fb584d15091012ed`
  - merge, ledger 6088537: `0c24235fa2f49294eabc481928e8e8d1aacf3739802da0d3daf667d211569df4`
  - status `closed`; the page showed "CLOSED: The account is closed: Horizon answers 404 for GBTS74UCOG35GWPGC4MFAG3TIX4DF6ZR5R3LY2T4KXXRMF66JLJI427F."; Horizon answered 404 for the account to the test itself; Horizon's `fee_account` is the demo sponsor and `source_account` the closed account for all three; no secret of the fixture appeared in the page; no request left for any host but Horizon, Friendbot and the page's own.
- Gates in `web/` after the closing review: `npm run lint`, `npm run typecheck`, `npm test` (106 tests; 112 once story E6-S6's evidence tests were merged), `npm run build`, `npm run check:bundle` (the main chunk, the panel's chunk and the worker), `npx playwright test` (58 passed, 6 skipped).
- Closing review, 2026-12-05: sixteen findings on the panel: thirteen fixed in the code, each with a test; a test's comment on the policy corrected; one documented and left for later; and these documents brought up to date. Where they change what the criteria above say, the review's words hold: AC2's wait of 120 s for the setup, AC3's budget and its sentence on a changed account, AC5's gate.
  - The gate (`flow.ts` `closeGate()`) refuses a plan made with the sponsor whose plan hash is not the plan on the page's, and offers "Plan again" beside the reason (the hash leaves fees and the fee payer out, so a new one means the account changed between the two plans; the sponsor's details say the close will not run), and a plan whose fee bids are over the sponsor's budget.
  - The budget is the smaller of the sponsor's per-close budget and what is left of its day, for the approved plan and the run alike, as `dustin close --sponsor-url` reads it (`run.ts` `sponsorFeeLimits()`); a sponsor whose day is spent, or whose caps leave less than the network's minimum bid of 100 stroops per operation, is refused in words before anything is planned with it; the summary's fee sentence names the budget the plan was made with and says when the bids are over it.
  - The sponsor and the plan made with it are kept only once its details render, so a failure to show them leaves the gate at step 1. The reason under the button no longer gives the 4 characters away, and the field has no `maxlength`, so a pasted answer with spaces around it is trimmed as the CLI trims it.
  - A close that fails before the executor's first report has signed nothing: the panel stays usable, "Close the account" can be pressed again, and "Plan again" is offered.
  - "Stop the close" stops the signers at once: `waitForClick()` and the observed signers refuse when the signal is already aborted, and a wallet signature still awaited is given up (`EXECUTION_INTERRUPTED`, `run.ts` `stoppedError()`).
  - The page's form is disabled while a close runs, and its status line cleared once the close ends (`main.ts`).
  - The progress rows (`progress.ts`): a confirmation or failure finds its row by hash first (an earlier envelope the executor found applied); each row keeps the total of its own round; a failure is worded by its result (failed on the ledger, refused before it, outcome unknown); at the end, rows never sent say "not submitted" and submitted rows without an outcome say so; a ledger wait before the build shows a pending row.
  - The page's wait for the demo sponsor's setup is 297 s, derived from the worker's worst case of 277 s (`SETUP_TIMINGS` in `worker-protocol.ts`), so the worker's own error always arrives first.
  - The comment on the policy in `web/e2e/plan.spec.ts` says what the meta tag governs.
  - Documented, not changed: each transaction's time bound of two minutes is set when the executor builds it, before the click a window-opening wallet needs; the Sign box asks for a signature within two minutes, and `docs/web-demo.md` says what a later one does.
  - New tests: in `web/test/` (`flow.test.ts`, `progress.test.ts`, `run.test.ts`, `demo-sponsor.test.ts`, `worker-transport.test.ts`, `plan.test.ts`), 20 more; in `web/e2e/execute.spec.ts`, "your sponsor process: a sponsor whose details could not be shown is not kept, and Close stays off" (a fault injected into the element), "your sponsor process: the budget is what is left of its day when that is less, a plan over it cannot run, and a spent day or a cap below the minimum bid is refused", "an account changed between the plan on the page and the sponsor's plan: the close does not run, and planning again is offered", "a close that fails before its first report leaves the panel usable: nothing signed, and the button works again" and "the form is locked while a close runs, and unlocked with its status cleared once it ends", and the gate and decline tests extended.

### File List

- `web/src/execute/` (new): `panel.ts`, `panel.css`, `sponsors.ts`, `sponsor-worker.ts`, `demo-sponsor.ts`, `worker-protocol.ts`, `worker-transport.ts`, `wallet-modules.ts`, `wallets.ts`, `flow.ts`, `progress.ts`, `run.ts`
- `web/src/main.ts`, `web/src/plan.ts`, `web/index.html` (modified)
- `web/test/` (new): `worker-transport.test.ts`, `demo-sponsor.test.ts`, `demo-close.test.ts`, `wallets.test.ts`, `flow.test.ts`, `progress.test.ts`, `run.test.ts`; `web/test/plan.test.ts` (modified)
- `web/e2e/` (new): `execute.spec.ts`, `live.spec.ts`, `helpers/wallet.ts`, `helpers/network.ts`; `web/e2e/plan.spec.ts` (modified)
- `web/vite.config.ts`, `web/tsconfig.json`, `web/package.json`, `web/package-lock.json` (modified)
- `docs/adr/ADR-0009-web-execute-path.md`, `docs/stories/6-4-web-execute-path.md` (new); `docs/web-demo.md`, `docs/adr/ADR-0007-web-demo-plan-only.md` (modified)

## Change Log

- 2026-12-05: the execute panel: two sponsors, twelve wallets, the CLI's confirmation, the run and the receipt; the policy's three sources and `worker-src`; the offline Playwright suite with an emulated extension wallet; the live close on the testnet; ADR-0009. Status: review.
- 2026-12-05: the closing review's sixteen findings on the panel ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md), W1 to W12 and F5): the close runs only the plan on the page (a new plan hash offers "Plan again") and only within the sponsor's budget, the smaller of its per-close budget and what is left of its day; a spent day or caps below the minimum bid are refused before planning; the sponsor is kept once rendered; the hint keeps the 4 characters to itself and the field has no `maxlength`; a close without a report leaves the panel usable; Stop asks nothing more of the wallet or the sponsor; the form is locked while a close runs; the progress rows by hash, per round, by result, and at the end; the setup's wait of 297 s from the worker's worst case; the policy comment of `plan.spec.ts`; the two-minute signing window documented; ADR-0009 decisions 2, 3 and 6 amended; 106 unit tests, 58 Playwright runs (6 live runs skipped).
- 2026-12-05: Status: done, after the closing review ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md)).
