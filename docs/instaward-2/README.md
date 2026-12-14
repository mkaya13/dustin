# The second Instaward: wallet signing, sponsor limits, a first pilot

This folder is the hub of the second Instaward's work: the statement of work ([`sow.md`](sow.md)), the decisions below, the shared contract between the library, the CLI and the page, and the status of each deliverable. The evidence package of this Instaward is [`../../evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md).

## Dates

- SOW submitted 2026-11-05; suggested sprint 2026-11-10 to 2026-12-09.
- The testnet resets on **2026-12-16**: every account and transaction on it disappears. Anything the evidence needs from the testnet is also committed as files before that day (the rule of the first Instaward's evidence package).
- This work started on 2026-12-05 on the branch `instaward-2`, built on the public repository's `main` as it stood on 2026-10-17 (the merge of pull request 11).

## What the SOW asks, and where it is built

| SOW deliverable | Story | What | Where |
|---|---|---|---|
| D1, wallet signing | E6-S1 | `walletSigner()`: any SEP-43 wallet (a module of the Stellar Wallets Kit) signs each inner transaction | `src/sponsor/wallet-signer.ts` |
| D1 and D2 | E6-S2 | `createSponsorService()` (the policy-guarded sponsor), `sponsorSigner()`, `connectSponsor()` and `httpSponsorTransport()` (the closing side) | `src/sponsor/service.ts`, `policy.ts`, `remote.ts` |
| D1 and D2 | E6-S3 | the CLI: `dustin sponsor serve`, `close --execute --sponsor-url`, the unsigned-XDR export `close --export-unsigned` and `dustin submit` | `src/cli/`, `src/bundle/` |
| D1 | E6-S4 | the execute path of the hosted page: plan, read, sign each transaction in the wallet, the sponsor's fee bump, the hashes, the receipt | `web/` |
| D2, D3 | E6-S5 | the one-page sponsor policy, the pilot kit and guide, the discovery kit, the release workflow with npm provenance | `docs/`, `evidence/pilot/`, `.github/workflows/release.yml` |
| D1, D2, D3 | E6-S6 | the live runs on the testnet and the evidence package | `evidence/instaward-2/` |
| D2 | E6-S7 | the 0.2.0 release candidate and the closing review | `package.json`, `CHANGELOG.md`, `docs/reviews/` |

## Decisions

**I2-01. One branch, nothing pushed.** The work is a branch of the working copy, built on the public repository's `main`. Nothing is pushed or deployed from here: the builder moves the branch to the public repository, which redeploys the hosted page when `main` changes, and publishes the package.

**I2-02. The account signer is any SEP-43 wallet.** The engine already takes two signers, one for the account and one for the fee sponsor (ADR-0003). `walletSigner(wallet, { address, networkPassphrase })` adapts a SEP-43 wallet to the account side: it sends the inner transaction's XDR, checks that the wallet answered the same transaction (same hash) with a valid signature of the closing account, and adds that signature. `executeClose()` itself does not change. The secret never leaves the wallet.

**I2-03. The sponsor signs; the closing side submits.** The closing side builds each fee bump as today, and the sponsor process signs it once its policy lets it through; the page or the CLI then posts it to Horizon. Submitting needs no key, so where it happens changes nothing the sponsor pays for, and the sponsor's audit log records every hash it signed. The SOW's words "wraps it in a fee bump and submits it" are met in substance: the fee bump exists only with the sponsor's signature, and its fee source is the sponsor. A relay that submits for anyone is phase 3 of the roadmap and out of scope.

**I2-04. The policy.** The sponsor checks, in this order, and refuses at the first guard that fails:

| Row | Guard | The sponsor signs only when | Default |
|---|---|---|---|
| G-06 | kill switch | the switch is off | off |
| G-02 | operation allow-list | the request is a fee bump whose fee source is this sponsor, around an inner transaction the sponsor does not source; every operation acts for the inner source and has one of six shapes (cancel an offer; sell a balance for XLM to the account itself; return or send a balance; remove a trustline; remove a data entry; merge); a balance leaves only with the removal of its trustline later in the same transaction; the inner transaction expires at most one window (24 hours) after the signature, and can still apply: its upper time bound is not five minutes or more behind the sponsor's clock, and its lower bound is not after its upper one (closing review, 2026-12-05) | the six shapes |
| G-01 | proof of control | the inner transaction carries a valid signature of its source account's key | |
| G-03 | fee cap | the bid per operation and the fee bump's total fee stay under the caps | 10,000 stroops per operation; 1,000,000 stroops (0.1 XLM) per transaction |
| G-04 | per-close budget | the bids for this closing account in the last 24 hours stay under the budget | 2,000,000 stroops (0.2 XLM) |
| G-05 | per-day budget | the bids for all accounts in the last 24 hours stay under the budget | 100,000,000 stroops (10 XLM) |
| G-07 | audit log | every decision, signed or refused, is recorded with its hash before the answer goes out; when the record cannot be written the sponsor fails closed: it withholds the signature it made and refuses with the guard `audit-log` | |

Bids count by the largest one per inner source and sequence number: of all the envelopes signed for one sequence number, at most one can ever be charged ([fee-bump application](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#validity-of-a-fee-bump-transaction)), so a rebuild with a higher bid adds only the difference, as `FeeSponsor` already counts. A refusal is `SPONSOR_POLICY_REFUSED` with `details.guard`, or `SPONSOR_DISABLED` for the kill switch. The expiry rule keeps every fee a signed envelope can still cost inside the window that counts it: a fee bump can be charged until its inner transaction's upper time bound passes. The audit log is read back at start-up (`restore`), so the budgets survive a restart; a line that is not a whole record, a damaged signature included, stops the start-up rather than leave its bid uncounted. The budgets count bids, the most the sponsor can be charged, not what the ledger charged; the limits must fit together, and the risks the policy leaves are listed in [the policy page](../sponsor-policy.md) (closing review, 2026-12-05). The design record is [ADR-0008](../adr/ADR-0008-split-signer-and-sponsor-policy.md). The one-page policy for readers who do not read code is [`../sponsor-policy.md`](../sponsor-policy.md).

**I2-05. The sponsor protocol.** JSON over HTTP, two routes: `GET /info` answers `SponsorInfo` (the sponsor's account, the network, whether it is on, the limits, the allowed shapes, what the window has spent); `POST /sign` takes `{ feeBumpXdr }` and answers `SponsorSignResult` (the signed fee bump, its hash, the inner hash, the fee), or a refusal body `{ error: { code, message, guard?, remedy? } }` with status 403 (a guard), 503 (the kill switch) or 400 (not a request). `dustin sponsor serve` listens on 127.0.0.1 by default and answers cross-origin requests only from the origins it is given. The shapes are `src/sponsor/protocol.ts`.

**I2-06. Two sponsors for the hosted page.** The page offers (a) a demo sponsor that runs in a worker of the page with a throwaway testnet key funded by Friendbot, under the same policy code, so that a reviewer can try a close with nothing but a wallet; and (b) "your sponsor process", a local URL such as `http://127.0.0.1:8787` where `dustin sponsor serve` runs with the pilot's own key. The page never asks for a secret and never stores one.

**I2-07. Wallets through the Stellar Wallets Kit.** The page signs through the kit's wallet modules, which give every wallet the SEP-43 shape (Varial, which was Freighter, and the other browser wallets the kit offers without extra set-up). Its code is loaded only when the reader opens the execute panel. Story E6-S4 records which modules ship and why.

**I2-08. The unsigned-XDR export.** `dustin close <account> --to <destination> --export-unsigned <file>` writes a signing bundle: the plan's inner transactions, unsigned, with consecutive sequence numbers, fee 0 and time bounds, each with its hash and XDR, for any signer that reads XDR (a hardware wallet's tool, the Stellar Lab, the Stellar CLI). `dustin submit <file>` checks each signed transaction against the bundle and the account's current state, wraps each in the sponsor's fee bump (a local key or `--sponsor-url`) and submits them in order, stopping at the first failure.

**I2-09. Testnet only, as before.** Every new path checks the testnet passphrase; the sponsor server refuses any other network; the mainnet refusal layers stay as they are.

**I2-10. The builder's actions stay the builder's.** Conversations with teams, the pilot developer's run and feedback, the recording of a close with a real wallet, the video, the npm publish, the deploy and every message to the chapter lead are people's work. The repository prepares each (runbooks, templates, scripts, checklists) and never fills in a conversation or a result that did not happen.

## The contract between the parts

| File | Owner (story) | Consumers |
|---|---|---|
| `src/sponsor/protocol.ts` | this hub | everything below |
| `src/sponsor/wallet-signer.ts` | E6-S1 | the page, integrators |
| `src/sponsor/service.ts`, `src/sponsor/policy.ts` | E6-S2 | `dustin sponsor serve`, the page's demo sponsor, integrators |
| `src/sponsor/remote.ts` | E6-S2 | `close --sponsor-url`, `dustin submit`, the page |
| `src/bundle/` | E6-S3 | `close --export-unsigned`, `dustin submit`, integrators |
| new error codes (`WALLET_*`, `SPONSOR_POLICY_REFUSED`, `SPONSOR_DISABLED`, `SPONSOR_UNREACHABLE`, `BUNDLE_*`) | this hub | [`../errors.md`](../errors.md) |

## Status

Kept current at the end of each session; the tracker is [`../stories/sprint-status.yaml`](../stories/sprint-status.yaml) and the log [`../progress-log.md`](../progress-log.md).

| Story | Status |
|---|---|
| E6-S1, the wallet signer | done (2026-12-05) |
| E6-S2, the sponsor policy service | done (2026-12-05) |
| E6-S3, the CLI's sponsor server and signing bundle | done (2026-12-05) |
| E6-S4, the page's execute path | done (2026-12-05); on the hosted page once the builder deploys it (I2-01) |
| E6-S5, the policy page, the kits and the release workflow | done (2026-12-05); the pilot's and the discovery's people's actions are the builder's |
| E6-S6, the live runs and the evidence package | in progress: the runs of 2026-12-05 are in; the close with a real wallet on the hosted page is the builder's recording |
| E6-S7, 0.2.0 and the closing review | in progress: the review is settled ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md)) and every gate passes; the publish is the builder's (I2-10) |
