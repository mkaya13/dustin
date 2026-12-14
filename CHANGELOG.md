# Changelog

All notable changes to `@mkaya13/stellar-dustin` are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html); while the major version is 0, a minor release may change the API.

## [Unreleased]

Nothing yet.

## [0.2.0] - 2026-12-14

The release of the second Instaward ([`docs/instaward-2/README.md`](docs/instaward-2/README.md)): wallet signing, sponsor limits and the pilot kit. Published to npm on 2026-12-14 with provenance ([`@mkaya13/stellar-dustin` 0.2.0](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0)) from commit `65101c7` on `main`, tagged `v0.2.0`, by the release workflow ([`docs/runbooks/release-0.2.0.md`](docs/runbooks/release-0.2.0.md)); prepared on 2026-12-05 on the branch `instaward-2`. The copy of this file inside the published package still calls it a release candidate, because this paragraph was written after the publish. Testnet only. It also holds the changes made on `main` after 0.1.0 (the web demo's favicon and top bar, its hosting, and the two fixes). The closing review of 2026-12-05 ([`docs/reviews/2026-12-05-instaward-2-review.md`](docs/reviews/2026-12-05-instaward-2-review.md)) was settled before this section was closed: the entries below describe the code after its fixes.

### Added

- `walletSigner(wallet, { address, networkPassphrase })`: any wallet that speaks SEP-43, such as a module of the Stellar Wallets Kit, signs the closing account's inner transactions. Each answer is checked: the same transaction (its hash on the testnet), a valid signature of the account, and a `signerAddress`, when given, that is the account's. A wallet is never handed a fee bump. New error codes `WALLET_REJECTED` (SEP-43 code -4), `WALLET_ERROR` and `WALLET_SIGNATURE_INVALID`.
- The policy-guarded fee sponsor, `createSponsorService()`, with `DEFAULT_SPONSOR_LIMITS` and the pure `evaluateSponsorPolicy()`. It signs a fee bump only when every guard passes, in this order:
  - the kill switch;
  - the operation allow-list: the six shapes of a close, a balance leaving only with its trustline's removal later in the same transaction, the merge last, and an inner transaction that expires within the 24-hour window and can still apply (its upper time bound not five minutes or more behind the sponsor's clock, its lower bound not after its upper one);
  - proof of control: the closing account's signature;
  - the fee cap, per operation and per transaction;
  - the per-close and per-day budgets over a rolling 24 hours, counting the largest bid per sequence number: the most the sponsor can be charged, not what the ledger charged.

  It records every decision in its audit log, each record written whole, before it answers, and fails closed when it cannot. Limits that do not fit together (under 100 stroops per operation or 200 per fee bump, or a per-close budget larger than the per-day one) are refused with `CONFIG_INVALID`. A refusal is `SPONSOR_POLICY_REFUSED` with `details.guard`, or `SPONSOR_DISABLED`. The policy in plain words is [`docs/sponsor-policy.md`](docs/sponsor-policy.md); the custody of a sponsor key on a server is a design only, [`docs/sponsor-key-custody.md`](docs/sponsor-key-custody.md).
- The sponsor protocol, version 1: JSON over HTTP, `GET /info` and `POST /sign`, with shared types in `src/sponsor/protocol.ts`. The client side is `httpSponsorTransport()`, `connectSponsor()` and `sponsorSigner()`. A sponsor that cannot be reached, times out or does not speak the protocol answers `SPONSOR_UNREACHABLE`, marked retryable when another try may pass.
- `dustin sponsor serve`: the sponsor protocol for the key in `DUSTIN_SPONSOR_SECRET`.
  - It listens on 127.0.0.1:8787, and on another address only with `--allow-remote`. While it listens on loopback, it refuses a Host header that is not a loopback name.
  - It answers browser pages only from the exact origins given with `--allow-origin`.
  - It writes each decision to its audit log (`--audit-log`) on disk before it answers, says on standard error when it cannot (the signature is then withheld), and reads the log back at start, where a line that is not a whole record stops it, named.
  - Its kill switch is a file (`--kill-switch-file`); a path it cannot check counts as switched off.
  - Its four limits are flags.
  - `dustin sponsor info <url>` prints what a sponsor says about itself.
- `dustin close --execute --sponsor-url <url>`: the account's key signs and a sponsor server pays. Only `DUSTIN_ACCOUNT_SECRET` is read, and the bids stay within the server's limits.
- The signing bundle, for a signer outside Dustin (Stellar Lab, the Stellar CLI, a hardware wallet's tool):
  - `dustin close --export-unsigned <file>` writes the plan's inner transactions unsigned: fee 0, consecutive sequence numbers and one time bound by the ledger's clock (`--valid-for`, one hour by default, at most 24 hours). It reads no secret.
  - `dustin submit <file>` checks each signed transaction against the bundle and the account, wraps each in the sponsor's fee bump (`--sponsor-url` or `DUSTIN_SPONSOR_SECRET`) and submits them in order. It never reads the account's secret, and run again it continues where it stopped. It judges the time bound again right before each fee bump is posted, waits out a Horizon behind its own transactions (`HORIZON_UNAVAILABLE` if it stays behind), and settles a used sequence number by looking its transaction up by hash. A bundle the ledger has in full needs no sponsor: no secret is read and no sponsor server is asked.
  - In the library: `exportSigningBundle()`, `signSigningBundle()`, `parseSigningBundle()`, `checkSigningBundle()` and `submitSigningBundle()`. A transaction found applied earlier names the account that paid for it (`AppliedEarlier.feeAccount`).
  - New codes: `BUNDLE_INVALID` and `BUNDLE_STALE`, and the bundle stop `TRANSACTION_FAILED`. A bundle report's `stop` can also carry `UNEXPECTED_ERROR`, for anything thrown that is not a `DustinError`.
- The web demo's execute path (not part of the package). Below a CLOSABLE plan, a panel loaded only when opened runs the close:
  - the reader's wallet signs, through twelve modules of the Stellar Wallets Kit 2.8.0 (Varial, formerly Freighter, among them);
  - a fee sponsor pays: a demo sponsor in a worker of the page, or the reader's own `dustin sponsor serve`;
  - the reader confirms by typing the destination's last four characters;
  - only the plan on the page runs: a change of the account since that plan stops the close before anything is signed, with Plan again;
  - the close stays within the sponsor's per-close budget and what is left of its day;
  - Stop ends it at any step, a pending wallet prompt included, and the form is locked while it runs;
  - a receipt closes the run.

  The page still never asks for a secret and stores nothing ([`docs/web-demo.md`](docs/web-demo.md), ADR-0009).
- A release workflow, `.github/workflows/release.yml`: on a version tag of one of `main`'s own commits (its first-parent line), one job runs the gates and packs the tarball, and a second job, the only one that may request the identity token, publishes that tarball with `npm publish --provenance --ignore-scripts` through npm trusted publishing, with no stored token and no code of the package or its dependencies running beside the credential.
- The pilot kit and the discovery kit: [`docs/pilot/`](docs/pilot/README.md), [`docs/discovery/`](docs/discovery/README.md), the [customer development plan](docs/customer-development-plan.md), and the evidence templates under `evidence/pilot/` and `evidence/instaward-2/`. ADR-0008 records the split signer and the sponsor policy.
- A favicon for the web demo (`web/public/favicon.svg`, with a 32 px PNG and a 180 px touch icon rendered from it), linked from `web/index.html`; nothing changes in the package.
- A top bar on the web demo with the mark, the name and links to the project's X account, its npm page and the demo video on YouTube (inline SVG icons, new tab, `noopener noreferrer`); the page heading no longer says "testnet" (the banner, the tab title and the policy still do).

### Changed

- The web demo's Content-Security-Policy also allows Friendbot and the loopback hosts in `connect-src` (the demo sponsor and the reader's sponsor process) and `worker-src 'self'`; CI installs `web/` with `npm ci --ignore-scripts`.
- The plan-only web demo is hosted at <https://dustin-pebk.onrender.com/> since 2026-10-15 (the production build of `web/` as a static site; `docs/web-demo.md`, section "Deployment"). It stays outside the Instaward scope and outside the package.

### Fixed

- The CommonJS source maps (`dist/index.cjs.map`, `dist/testing.cjs.map` and their shared chunk's) no longer name the directory the package was built in: tsup writes the generated file's absolute path as their first source and as their `file`, and `scripts/fix-sourcemaps.mjs`, run by `npm run build`, rewrites both relative to the map. The 0.1.0 tarball carries the absolute path in those three maps, so it was not byte-identical to a rebuild elsewhere; the package check (`scripts/check-package.mjs`) now fails on an absolute path in a map.
- The planner's property test (600 generated accounts, `test/unit/plan/properties.test.ts`) has a 30-second limit instead of the default 5 seconds: on a laptop running the whole offline tier in parallel it passed 5 seconds and stopped `npm publish` in `prepublishOnly`.

### Security

- The sponsor's key signs nothing its policy refuses: no operation outside a close, no transaction the closing account has not signed, no envelope that could still be charged after the 24-hour window that counts it or that can no longer apply, and nothing its audit log could not record.
- With a wallet, the account's secret stays in the wallet: `walletSigner()` adds only the account's signature, after checking it, and the web demo never asks for a secret or stores one.
- `dustin sponsor serve` refuses a secret on the command line and never prints its own. It listens on loopback unless told otherwise and, while it does, refuses a Host header that is not a loopback name, against DNS rebinding. It answers browser pages only from exact origins, reads at most 64 KiB per request, and refuses any network but the testnet.
- The sponsor client (`connectSponsor()`, `httpSponsorTransport()`, and so `dustin sponsor info` and `--sponsor-url`) passes on what a sponsor server says (its errors and remedies, its network passphrase, the hashes it returns) without control characters and at most 1,000 characters long, so a server cannot drive the reader's terminal.

## [0.1.0] - 2026-10-12

Published to npm on 2026-10-12 ([`@mkaya13/stellar-dustin` 0.1.0](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.1.0)) from commit `a2e3605`, tagged `v0.1.0`; prepared on 2026-09-29. It also holds the post-sprint changes of 2026-10-01 (the last two Added items, the Changed section), outside the Instaward scope (`docs/README.md`, canonical decision 1); they change no deliverable or evidence. Testnet only. Built during the Stellar Instaward sprint of 2026-09-22 to 2026-10-22 against the accepted SOW (`SUCCESSFUL_SOW.md`); the SOW's success metric was met on 2026-09-28 (`evidence/README.md`).

### Added

- `planClose()`, the read-only planner (SOW Deliverable 1): inspects an account across every subentry type, orders the teardown (offers, disposals, trustline and data removals, then the merge), groups it into the fewest fee-bumped transactions of at most 100 operations, and gives a reason and a fee estimate per step, the XLM that reaches the destination, the reserves that return to reserve sponsors, blockers and unclosable items with remedies, and a content hash. It only reads from Horizon and cannot sign. `inspectAccount()` and the pure `planFromSnapshot()` are exported too.
- `executeClose()`, the fee-sponsored executor (SOW Deliverable 2): every transaction is an inner transaction with fee 0, signed by the account and wrapped in a fee bump that only the sponsor signs, so an account with zero spendable XLM can be closed. A fresh plan is compared with the approved one before anything is signed; the executor retries and recovers (504s, 429s, `tx_too_late`, `tx_bad_seq`, fee surges within a per-close budget), re-plans after an operation failure, waits for the sequence guard within a bound, verifies the account is gone on Horizon, and returns a close report with every hash, both envelopes as XDR, explorer and Horizon links and an operation summary per transaction. `ExecuteOptions.signal` (an `AbortSignal`) stops a run at the next safe point with the stop code `INTERRUPTED`.
- The disposal ladder in the SOW order: sale by strict-send path payment, return to the issuer (a burn), transfer to the destination when it holds an authorized trustline with room, otherwise unclosable with a reason and a remedy; `preferDestination` (CLI `--prefer-destination`) tries the destination before the issuer. `slippageBps` bounds each sale (default 100, that is 1%).
- Sponsored reserves: a sponsored trustline is removed by the account alone and its reserve returns to the reserve sponsor; a sponsored signer is removed by the merge, which returns its reserve too. The report records each reserve sponsor's `num_sponsoring`, minimum balance and XLM balance before and after.
- Detection with remedies of what blocks a merge: liquidity pool shares, thresholds the master key cannot meet, `AUTH_IMMUTABLE`, an account that sponsors reserves or claimable balances, the sequence guard (`SEQNUM_TOO_FAR` with the unblocking ledger), frozen or maintain-liabilities trustlines, and destination problems (missing, self, SEP-29 memo). A warning names claimable balances that list the account as a claimant, which it can no longer claim after the merge.
- The `dustin` command: `plan`, `close` (a dry run without `--execute`; with it, one typed confirmation of the destination's last four characters or `--yes`, `--partial`, `--memo`, `--sponsor`, `--base-fee`, `--report`), `fixture create --profile messy|edge` and `fixture verify`; global `--network testnet` and `--verbose`. Exit codes 0 to 6 as in `docs/README.md` canonical decision 5. With `--json` the command is non-interactive: standard output carries one JSON document (the plan or the report) and standard error NDJSON events. SIGINT and SIGTERM during a run leave a receipt and the report. Secrets come only from `DUSTIN_ACCOUNT_SECRET` and `DUSTIN_SPONSOR_SECRET` (the environment, then `.env`) or a hidden prompt on a terminal, never from the command line.
- The `messy` fixture (the SOW's metric account) and the `edge` fixture with one account per edge case, both built on testnet from Friendbot and checked against SOW Appendix B; `fixture verify` detects a testnet reset (`RESET_SUSPECTED`).
- The D3 test matrix (`docs/test-matrix.md`): an offline tier on recorded Horizon JSON and a fake ledger with the network blocked, and a live testnet tier that funds its own throwaway accounts; `npm run evidence:check` checks every link and hash of the evidence package.
- JSON Schemas of the plan and the report (`schemas/plan-schema.json`, `schemas/receipt-schema.json`, shipped in the package and exported as `@mkaya13/stellar-dustin/schemas/*`), every error and stop code with its remedy (`docs/errors.md`, `remedyOf()`), the README, the integration notes, the write-up on ordering rules and known limits, and the evidence package.
- `@mkaya13/stellar-dustin/testing`, a second entry point for an integrator's own tests: the `messy` and `edge` fixture builders (every key new from `Keypair.random()`, every account funded by Friendbot, no secret read from anywhere), `checkMessyFixture()` and the other checks, the manifest readers, and `recordedReader()` for planning offline from a fixture's recorded Horizon responses.
- `examples/close-with-sponsor.ts` (the whole close with the typed confirmation, the events, `allowPartial`, `preferDestination` and the error codes) and `examples/plan-a-fixture.ts` (a fixture built, checked and planned offline), type-checked in CI against the package's published types.
- `stepAction()` and `subjectLabel()`, the words of a plan step and of what it acts on as `renderPlan()` prints them, so a user interface that lays a plan out itself keeps the CLI's wording.
- A plan-only web demo under `web/`, not part of the package and not hosted: a static page, built with Vite, that runs `planClose()` in the browser against the testnet Horizon and renders the plan; it never asks for a secret, and closing stays in the CLI and the SDK ([docs/web-demo.md](docs/web-demo.md), ADR-0007). Reviewed on 2026-10-01 (`docs/reviews/2026-10-01-e5-web-demo-review.md`): a Content-Security-Policy, the plan marked stale when an input changes, explorer links only for addresses with a valid checksum, the notes under a blocked status aligned with the executor, a parity test against the CLI's `--json` plan, and the page's bundle scanned by the browser-safety guard in CI.

### Changed

- `validatePlanOptions()`, and so `planFromSnapshot()`, `planClose()` and the CLI, refuse a `memo` that is not a string with `CONFIG_INVALID` (`Invalid plan option: memo must be a string`); before, `Buffer.byteLength` threw a `TypeError` for it, and the `TextEncoder` that replaced `Buffer` would have coerced it to text (E5-S1 review, EC-2).
- The SEP-29 `config.memo_required` check decodes the data entry's base64 value exactly as `Buffer.from(value, "base64")` did, every character outside the alphabet skipped and decoding stopped at the first `=`; the first browser-safe version used `atob`, which throws on a stray character, so a malformed value would have read as "not required" (E5-S1 review, EC-1).
- The SDK entry (`@mkaya13/stellar-dustin`) runs in a browser bundle: `sha256Hex` takes its digest from the Stellar SDK's `hash()` instead of `node:crypto`, and no module reachable from the entry uses `Buffer` or another Node-only API; `scripts/check-browser-safe.mjs` checks the built entry and its chunks in CI, parsing each file with the TypeScript compiler so that a string or a comment is never a finding and a bare `Buffer` or `process` value never escapes (E5-S1 review, S3). Every plan hash and snapshot hash is unchanged (`test/unit/canonical-json.test.ts`). The CLI and `@mkaya13/stellar-dustin/testing` keep Node's APIs.

### Security

- Testnet only: every entry point checks that Horizon serves the testnet passphrase, and `--network` accepts only `testnet`.
- A secret-shaped argument is refused before the command line is parsed; every error, report and output line is redacted.
- The sponsor signs only fee-bump envelopes, never an operation on the closed account's assets, and never beyond the per-close budget.

[Unreleased]: https://github.com/mkaya13/dustin/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/mkaya13/dustin/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/mkaya13/dustin/releases/tag/v0.1.0
