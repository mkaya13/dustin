# Dustin evidence package: the second Instaward

This page is for the chapter lead, and it is the page to read first. It maps the second Instaward's Statement of Work ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md)) to its evidence, row by row:

- section 6.1, the planned evidence;
- section 6.2, the verification checklist;
- Appendix A, the deliverable tracker.

Nothing here needs any tool: every item is a file in this repository, or a page that opens in a browser. The first Instaward's package is [`evidence/README.md`](../README.md).

**State on 2026-12-05: this is the skeleton of the package.**

- No close of this Instaward has been run.
- No pilot has run, and no discovery call has been held.
- No release has been published, and no video has been recorded.

Every item that needs the builder or a live run is a `<pending: ...>` slot, and nothing is ticked. The slots are filled as the work happens: the live runs in story E6-S6, the release in story E6-S7, and the people's work by the builder (decision I2-10 of the [hub](../../docs/instaward-2/README.md#decisions)).

Explorer and Horizon links stop resolving at the testnet reset of **2026-12-16 17:00 UTC**. Horizon's records of every transaction this package cites are committed as files before then ([what survives the reset](#what-survives-the-testnet-reset)). Everything here is public data: public keys, hashes, envelopes and Horizon JSON, never a secret, and never a person's name.

## A plain-language checklist

The chapter lead's copy of SOW section 6.2, with what to open and what to look for.

| Deliverable | Open this | You should see | State of the evidence |
|---|---|---|---|
| D1, wallet signing | The wallet close's summary: `<pending: the run directory of the wallet close (story E6-S6)>`. The hosted page, <https://dustin-pebk.onrender.com>. The 60-second video: `<pending: the YouTube link of the wallet-close video>` | Each transaction's page names the closed account as the source and the sponsor as the fee account. The account's Horizon page answers 404 afterwards. The video shows the close from the page, the wallet asking before each signature | Pending |
| D2, sponsor limits and 0.2.0 | The [sponsor policy](../../docs/sponsor-policy.md). The npm page of 0.2.0: `<pending: the npm page of 0.2.0>`. The CI runs: `<pending: the CI runs and their screenshots in evidence/tests/>` | The policy on one page, readable without code. npm showing 0.2.0 with its provenance (the source commit and the workflow run). The CI runs green, with one test-matrix row per guard (G-01 to G-07) | The policy page is written; the rest is pending |
| D3, pilot and discovery | The [pilot evidence](../pilot/README.md), the [feedback log](../pilot/feedback-log.md) and the [call notes](../pilot/call-notes.md) | Closes by a developer outside the project, each paid by that developer's own sponsor. At least one written reply. At least five call summaries without names. The link to one recorded demo session | Pending: the templates are in place, no entries yet |
| Documentation, video and evidence | This page, the [pilot guide](../../docs/pilot/README.md) and the [customer development plan](../../docs/customer-development-plan.md) | The guide a pilot developer follows. The plan, with its week-4 section filled in. This package, with no `<pending: ...>` left | Written as skeletons; pending the runs |

## SOW 6.2, the verification checklist

Left for the chapter lead to fill in. Nothing is pre-ticked.

| Deliverable | Evidence Present | Evidence Partial | Evidence Missing | Comments |
|---|---|---|---|---|
| Deliverable 1: Wallet signing | ☐ | ☐ | ☐ | |
| Deliverable 2: Sponsor limits and 0.2.0 | ☐ | ☐ | ☐ | |
| Deliverable 3: Pilot and customer discovery | ☐ | ☐ | ☐ | |
| Documentation, 60-second video and evidence package | ☐ | ☐ | ☐ | |

## SOW 6.1, row by row

| Deliverable | Evidence Type | Description (SOW 6.1) | Where it lives | State |
|---|---|---|---|---|
| Deliverable 1: Wallet signing | Transaction hashes (links) + hosted page + 60-second video | The hashes of every close are in the evidence package (`evidence/`), each opening on the testnet explorer; the hosted page; a 60-second video (the first one is on YouTube; the wallet-close video goes on the same channel and in `evidence/demo/`) | **The closes:** [the transaction chains](#the-transaction-chains) below, each in a run directory with Horizon's records: `<pending: the run directories of the closes (story E6-S6)>`.<br>**The page:** <https://dustin-pebk.onrender.com>, with the execute path once the builder merges the branch and the page redeploys: `<pending: the date the execute path went live>`.<br>**The video:** `<pending: the YouTube link of the wallet-close video>`, on the same channel as the [first video](https://www.youtube.com/watch?v=JoTat4bXGR0). Its record is in `<pending: the take directory under evidence/demo/>`, made with [the recording runbook](../../docs/runbooks/wallet-close-recording.md) | Pending |
| Deliverable 2: Sponsor limits and 0.2.0 | Public repo + CI runs + npm page + policy page | The public repository; GitHub Actions runs with screenshots and logs in `evidence/tests/`; the npm page showing 0.2.0 with provenance; `docs/sponsor-policy.md` (one page, readable without code, linked from the docs index) | **The repository:** <https://github.com/mkaya13/dustin>.<br>**The CI runs:** `<pending: the CI run ids of the 0.2.0 code>`, with `<pending: the screenshots and logs in evidence/tests/>`.<br>**The npm page:** `<pending: the npm page of 0.2.0 with its provenance>`, published by [the release workflow](../../docs/runbooks/release-0.2.0.md).<br>**The policy:** [`docs/sponsor-policy.md`](../../docs/sponsor-policy.md), linked from [the docs index](../../docs/README.md#document-map).<br>**The guards:** one row per guard in [the test matrix](../../docs/test-matrix.md), rows G-01 to G-07: `<pending: the guard rows and their tests (story E6-S2)>` | The policy page is present; the rest is pending |
| Deliverable 3: Pilot and customer discovery | Pilot transaction chains + pilot folder + recorded demo session | The pilot's transaction chains on the explorer, with the pilot's own sponsor key as the fee payer; a new `evidence/pilot/` folder with the feedback log and the call notes summarised without names (the full notes go to the chapter lead directly); a recording of one demo session (an unlisted video link) | **The pilot's closes:** [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes).<br>**The feedback:** [`feedback-log.md`](../pilot/feedback-log.md).<br>**The calls:** [`call-notes.md`](../pilot/call-notes.md).<br>**The demo session:** [the recorded demo session](../pilot/README.md#the-recorded-demo-session).<br>**What the round taught:** the [customer development plan](../../docs/customer-development-plan.md#what-this-round-taught-us-week-4) | Pending: the folder and its templates exist, with no entries yet |

## The transaction chains

### The wallet close (Deliverable 1)

Recorded from the hosted page with a wallet, the closing account signing in the wallet and a sponsor paying every fee.

| # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|
| 1 | `<pending: purpose>` | `<pending: hash>` | `<pending: the closing account, in the wallet>` | `<pending: the sponsor>` | `<pending: explorer and Horizon links>` | `<pending: tx-1.json>` |

`<pending: further rows, the closed account's 404, and the capture record (story E6-S6)>`

### The pilot's closes (Deliverable 3)

Listed in [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes), one folder per close, each with the pilot's own sponsor as `fee_account`.

## SOW Appendix A: the deliverable tracker

### Sprint calendar (actual)

| Sprint week | Dates | SOW planned work | State |
|---|---|---|---|
| Day 1 | `<pending: the date funds were received>` | Sprint clock starts | |
| Week 1 | `<pending: dates>` | Signer split, SEP-43 signing, unsigned-XDR export; ten teams listed, question list, first two calls | The ten teams and the question list are written ([`targets.md`](../../docs/discovery/targets.md), [`README.md`](../../docs/discovery/README.md)); no call yet |
| Week 2 | `<pending: dates>` | The execute path on the page; three more calls; pilot candidates picked | |
| Week 3 | `<pending: dates>` | Sponsor limits, one matrix row per guard; pilot kit sent | The pilot kit is written ([`docs/pilot/`](../../docs/pilot/README.md)) and not yet sent |
| Week 4 | `<pending: dates>` | Pilot runs, feedback log, guide fixed, 0.2.0 with provenance, video, evidence package, Customer Development Plan | |
| Buffer | `<pending: dates, ending before the testnet reset of 2026-12-16>` | Anything depending on testnet state committed as files | |

### Tracker

"Done" means that every piece of evidence section 6.1 lists for the deliverable is committed and linked here.

| # | Deliverable | Status | Evidence link |
|---|---|---|---|
| D1 | Wallet signing: SEP-43 through the Wallets Kit, the page's execute path, the unsigned-XDR export | ☐ In progress (2026-12-05; stories E6-S1, E6-S3, E6-S4) | `<pending: the wallet close, the page, the video>` |
| D2 | Sponsor limits, tests and 0.2.0 with provenance | ☐ In progress (2026-12-05; stories E6-S2, E6-S3, E6-S7): the policy page is written | [`docs/sponsor-policy.md`](../../docs/sponsor-policy.md); `<pending: the CI runs, the guard rows, the npm page>` |
| D3 | Pilot kit, conversations, pilot support, feedback log | ☐ In progress (2026-12-05; story E6-S5): the kits and templates are written; no call, pilot or feedback yet | [`docs/pilot/README.md`](../../docs/pilot/README.md), [`docs/discovery/README.md`](../../docs/discovery/README.md), [`evidence/pilot/README.md`](../pilot/README.md) |
| D4 | Documentation, 60-second video, evidence package | ☐ In progress (2026-12-05) | This page; `<pending: the video>` |

## Pending: the builder's actions

These are people's work (decision I2-10). The repository prepares each one and never fills in a result that did not happen.

| Item | SOW | What is needed | Where it will be linked |
|---|---|---|---|
| At least five discovery calls with the fixed questions | D3; weeks 1 and 2 | The builder holds the calls ([procedure](../../docs/discovery/README.md#the-call-procedure)); the full notes go to the chapter lead directly | [`call-notes.md`](../pilot/call-notes.md), as summaries without names |
| At least one pilot developer outside the project, aiming for 10 accounts | D3; weeks 2 to 4 | The builder picks the pilot developers, sends the [guide](../../docs/pilot/README.md) and supports them ([support](../../docs/pilot/support.md)) | [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes), [`feedback-log.md`](../pilot/feedback-log.md) |
| The wallet close recorded with a real wallet on the hosted page | D1 | [The recording runbook](../../docs/runbooks/wallet-close-recording.md) | The transaction chains above; `evidence/demo/` |
| The 60-second video on the first video's YouTube channel | D1; week 4 | The builder records, approves and uploads it | `<pending: the YouTube link of the wallet-close video>` |
| One recorded demo session, as an unlisted link | D3 | The consent of everyone shown or heard | [The recorded demo session](../pilot/README.md#the-recorded-demo-session) |
| The npm publish of 0.2.0 with provenance | D2; week 4 | The trusted publisher configured on npm, then the tag pushed ([release runbook](../../docs/runbooks/release-0.2.0.md)) | `<pending: the npm page of 0.2.0 with its provenance>` |
| The screenshots of the CI runs | D2 | A browser screenshot of each run page | `<pending: the screenshots and logs in evidence/tests/>` |
| The page's execute path live | D1 | The builder merges the branch into the public repository's `main`; the hosted page redeploys | <https://dustin-pebk.onrender.com> |
| The acceptance date and the actual sprint dates | header of the SOW | The dates, as held by the builder and the chapter lead | [`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md) |
| The closing message to the chapter lead | all | [The message runbook](../../docs/runbooks/chapter-lead-message-instaward-2.md), its slots filled | `<pending: the date the message was sent>` |

## What survives the testnet reset

| Item | Survives the reset of 2026-12-16 | Notes |
|---|---|---|
| Explorer and Horizon links on this page | no | After the reset the network no longer knows these addresses and hashes |
| Horizon's records of each transaction (`tx-<k>.json`), the closed account's 404 (`account-after.json`) and the close report, committed in each run directory and in `evidence/pilot/closes/` | yes | Captured before the reset ([how](../pilot/README.md#rules-for-this-folder)) |
| The videos | yes | Hosted outside the repository; their records are in `evidence/demo/` |
| The call notes, the feedback log and the customer development plan | yes | Plain files |
| The fixture accounts | no, but rebuilt in one command | `npx @mkaya13/stellar-dustin fixture create --profile messy` |

## Checking this page

`npm run evidence:check -- evidence/instaward-2/README.md` checks every link of this page:

- relative links must name committed files;
- other https links must answer below 400;
- testnet transactions and accounts are asked on testnet Horizon.

It refuses any network but the testnet without sending a request. The `<pending: ...>` slots are code spans, so the check skips them. Run it again whenever a slot is filled.
