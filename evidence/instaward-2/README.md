# Dustin evidence package: the second Instaward

This page is for the chapter lead, and it is the page to read first. It maps the second Instaward's Statement of Work ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md)) to its evidence, row by row:

- section 6.1, the planned evidence;
- section 6.2, the verification checklist;
- Appendix A, the deliverable tracker.

Nothing here needs any tool: every item is a file in this repository, or a page that opens in a browser. The first Instaward's package is [`evidence/README.md`](../README.md).

**State on 2026-12-05: the automated runs are in; the people's work is not.**

- The page's execute path closed three fresh testnet accounts on 2026-12-05, run by a test with an emulated wallet ([the transaction chains](#the-transaction-chains)); the CLI's runs: `<pending: the CLI runs (story E6-S6)>`.
- The close with a real wallet on the hosted page, the video, the release, the pilot and the discovery calls have not happened yet.

Every item that needs the builder or a run still to come is a `<pending: ...>` slot, and nothing is ticked. The slots are filled as the work happens: the live runs in story E6-S6, the release in story E6-S7, and the people's work by the builder (decision I2-10 of the [hub](../../docs/instaward-2/README.md#decisions)).

Explorer and Horizon links stop resolving at the testnet reset of **2026-12-16 17:00 UTC**. Horizon's records of every transaction this package cites are committed as files before then ([what survives the reset](#what-survives-the-testnet-reset)). Everything here is public data: public keys, hashes, envelopes and Horizon JSON, never a secret, and never a person's name.

## A plain-language checklist

The chapter lead's copy of SOW section 6.2, with what to open and what to look for.

| Deliverable | Open this | You should see | State of the evidence |
|---|---|---|---|
| D1, wallet signing | The page's automated closes: [the demo sponsor](../runs/20261205T111911Z-e6-page-demo/summary.md), [your own sponsor process](../runs/20261205T112017Z-e6-page-serve/summary.md), [a change after the plan](../runs/20261205T112142Z-e6-page-drift/summary.md). The close with a real wallet: `<pending: the run directory of the builder's recording>`. The hosted page, <https://dustin-pebk.onrender.com>. The 60-second video: `<pending: the YouTube link of the wallet-close video>` | Each transaction's page names the closed account as the source and the sponsor as the fee account. The account's Horizon page answers 404 afterwards. The third run stops before any signature when the account changed after the plan. The video shows the close from the page, the wallet asking before each signature | The automated closes are in; the real wallet, the deployed page and the video are pending |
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
| Deliverable 1: Wallet signing | Transaction hashes (links) + hosted page + 60-second video | The hashes of every close are in the evidence package (`evidence/`), each opening on the testnet explorer; the hosted page; a 60-second video (the first one is on YouTube; the wallet-close video goes on the same channel and in `evidence/demo/`) | **The closes:** [the transaction chains](#the-transaction-chains) below, each in a run directory with Horizon's records: the page's [`20261205T111911Z-e6-page-demo`](../runs/20261205T111911Z-e6-page-demo/summary.md), [`20261205T112017Z-e6-page-serve`](../runs/20261205T112017Z-e6-page-serve/summary.md) and [`20261205T112142Z-e6-page-drift`](../runs/20261205T112142Z-e6-page-drift/summary.md); the CLI's: `<pending: the CLI runs (story E6-S6)>`; the builder's recording with a real wallet: `<pending: its run directory>`.<br>**The page:** <https://dustin-pebk.onrender.com>, with the execute path once the builder merges the branch and the page redeploys: `<pending: the date the execute path went live>`.<br>**The video:** `<pending: the YouTube link of the wallet-close video>`, on the same channel as the [first video](https://www.youtube.com/watch?v=JoTat4bXGR0). Its record is in `<pending: the take directory under evidence/demo/>`, made with [the recording runbook](../../docs/runbooks/wallet-close-recording.md) | The page's automated closes are in; the CLI's runs, the real-wallet close, the deployed page and the video are pending |
| Deliverable 2: Sponsor limits and 0.2.0 | Public repo + CI runs + npm page + policy page | The public repository; GitHub Actions runs with screenshots and logs in `evidence/tests/`; the npm page showing 0.2.0 with provenance; `docs/sponsor-policy.md` (one page, readable without code, linked from the docs index) | **The repository:** <https://github.com/mkaya13/dustin>.<br>**The CI runs:** `<pending: the CI run ids of the 0.2.0 code>`, with `<pending: the screenshots and logs in evidence/tests/>`.<br>**The npm page:** `<pending: the npm page of 0.2.0 with its provenance>`, published by [the release workflow](../../docs/runbooks/release-0.2.0.md).<br>**The policy:** [`docs/sponsor-policy.md`](../../docs/sponsor-policy.md), linked from [the docs index](../../docs/README.md#document-map).<br>**The guards:** one row per guard in [the test matrix](../../docs/test-matrix.md), rows G-01 to G-07: `<pending: the guard rows and their tests (story E6-S2)>` | The policy page is present; the rest is pending |
| Deliverable 3: Pilot and customer discovery | Pilot transaction chains + pilot folder + recorded demo session | The pilot's transaction chains on the explorer, with the pilot's own sponsor key as the fee payer; a new `evidence/pilot/` folder with the feedback log and the call notes summarised without names (the full notes go to the chapter lead directly); a recording of one demo session (an unlisted video link) | **The pilot's closes:** [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes).<br>**The feedback:** [`feedback-log.md`](../pilot/feedback-log.md).<br>**The calls:** [`call-notes.md`](../pilot/call-notes.md).<br>**The demo session:** [the recorded demo session](../pilot/README.md#the-recorded-demo-session).<br>**What the round taught:** the [customer development plan](../../docs/customer-development-plan.md#what-this-round-taught-us-week-4) | Pending: the folder and its templates exist, with no entries yet |

## The transaction chains

### The closes from the page, automated (Deliverable 1, 2026-12-05)

Three fresh messy fixtures, each with zero spendable XLM, closed through the page's execute path by `web/e2e/live.spec.ts` (story E6-S6) with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`. The page is the production build of `web/`, the build the hosted page serves once the builder deploys it, served locally by `vite preview` and driven by Playwright in Chromium. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. These runs show the page's code path end to end on the real testnet. The close with a real wallet extension on the hosted page is the builder's recording ([below](#the-close-with-a-real-wallet-on-the-hosted-page-deliverable-1)).

| Run | What it shows | Account (closed) | Fee sponsor | Result |
|---|---|---|---|---|
| [`20261205T111911Z-e6-page-demo`](../runs/20261205T111911Z-e6-page-demo/summary.md) | The demo sponsor in the tab: a throwaway key in a worker of the page, funded by Friendbot, signing each fee bump under the policy | `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ` | `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3`, the demo sponsor | Closed in 3 transactions, 4.0000007 XLM to the destination; Horizon answers 404 for the account |
| [`20261205T112017Z-e6-page-serve`](../runs/20261205T112017Z-e6-page-serve/summary.md) | The reader's own `dustin sponsor serve` on a loopback port with the page's origin allowed, as in step 4b of the [pilot guide](../../docs/pilot/README.md) | `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV` | `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH`, the sponsor process's key | Closed in 3 transactions; every fee bump is a `signed` line of the process's audit log; Horizon answers 404 |
| [`20261205T112142Z-e6-page-drift`](../runs/20261205T112142Z-e6-page-drift/summary.md) | The account changed after the plan the reader approved (its DUSTB issuer sent 0.0000002 more): the close stopped with `PLAN_CHANGED` before the wallet was asked for anything; after "Plan again" it closed | `GAYTPWAAFWOWWMQU4FQMEVRIY3N6HSHA25GKUPZX7T4JBS57XUOVVJJE` | `GA6JLPX5JPQG3K44HAGYA3R2NYL3DQ7C6LV77UQVHTW7TOWAPGZLFPDX`, the second demo sponsor | First close: nothing signed or submitted. Second close: 3 transactions; Horizon answers 404 |

The change made after the plan in the third run: `084b76ddb8dbd548c7cb511775e99b6f917a3d5bdbbc389e2bbeac7f3990fac4` ([explorer](https://stellar.expert/explorer/testnet/tx/084b76ddb8dbd548c7cb511775e99b6f917a3d5bdbbc389e2bbeac7f3990fac4), [Horizon](https://horizon-testnet.stellar.org/transactions/084b76ddb8dbd548c7cb511775e99b6f917a3d5bdbbc389e2bbeac7f3990fac4)), stored in [`setup.json`](../runs/20261205T112142Z-e6-page-drift/setup.json).

| Run | # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|---|
| [demo](../runs/20261205T111911Z-e6-page-demo/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8` | `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ`, in the emulated wallet | `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3` | [explorer](https://stellar.expert/explorer/testnet/tx/f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8), [Horizon](https://horizon-testnet.stellar.org/transactions/f32869c1b95ba4371e34455aec1d99e7952250df884dceee63ccba3a32c405c8) | [`tx-1.json`](../runs/20261205T111911Z-e6-page-demo/tx-1.json) |
| [demo](../runs/20261205T111911Z-e6-page-demo/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870` | `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ`, in the emulated wallet | `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3` | [explorer](https://stellar.expert/explorer/testnet/tx/98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870), [Horizon](https://horizon-testnet.stellar.org/transactions/98ba3968e95bd0ed262700f3ff27bff43137511d8ed98e8f7fe76045f36aa870) | [`tx-2.json`](../runs/20261205T111911Z-e6-page-demo/tx-2.json) |
| [demo](../runs/20261205T111911Z-e6-page-demo/summary.md) | 3 | merge: the account merged into the destination | `ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97` | `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ`, in the emulated wallet | `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3` | [explorer](https://stellar.expert/explorer/testnet/tx/ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97), [Horizon](https://horizon-testnet.stellar.org/transactions/ea0a98fe96425883ce8ef5ca119d119e9b0143e0212e7fcb3f252d984e3dfb97) | [`tx-3.json`](../runs/20261205T111911Z-e6-page-demo/tx-3.json) |
| [serve](../runs/20261205T112017Z-e6-page-serve/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d` | `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV`, in the emulated wallet | `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH` | [explorer](https://stellar.expert/explorer/testnet/tx/e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d), [Horizon](https://horizon-testnet.stellar.org/transactions/e1cde9b00dd7184f701f1a2a1ae47b6e4eceac8fab2c46386b9e6e07d518234d) | [`tx-1.json`](../runs/20261205T112017Z-e6-page-serve/tx-1.json) |
| [serve](../runs/20261205T112017Z-e6-page-serve/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051` | `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV`, in the emulated wallet | `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH` | [explorer](https://stellar.expert/explorer/testnet/tx/7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051), [Horizon](https://horizon-testnet.stellar.org/transactions/7b1ea4791ffec4bada124e190de276efd7d99332d8e0a67c410317b2f2dd5051) | [`tx-2.json`](../runs/20261205T112017Z-e6-page-serve/tx-2.json) |
| [serve](../runs/20261205T112017Z-e6-page-serve/summary.md) | 3 | merge: the account merged into the destination | `dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7` | `GBIKXBMABPAI5BFIQSCC4Q4FFMDPO44PNUOE2H3EGTYSHLDSXOHJ6GRV`, in the emulated wallet | `GDCZFY5H3RRCMM56HT7EIEOCH3LMPYVZN24XU3XLFQ7V7CVJGMTP33PH` | [explorer](https://stellar.expert/explorer/testnet/tx/dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7), [Horizon](https://horizon-testnet.stellar.org/transactions/dbd908217aecc985a176185e076d9c79724dcf63d4c5475ab3631b4fc5cebfa7) | [`tx-3.json`](../runs/20261205T112017Z-e6-page-serve/tx-3.json) |
| [drift](../runs/20261205T112142Z-e6-page-drift/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `e029320ad12a210397119275028653f7f21f675ea18e5fe30760c36f49332073` | `GAYTPWAAFWOWWMQU4FQMEVRIY3N6HSHA25GKUPZX7T4JBS57XUOVVJJE`, in the emulated wallet | `GA6JLPX5JPQG3K44HAGYA3R2NYL3DQ7C6LV77UQVHTW7TOWAPGZLFPDX` | [explorer](https://stellar.expert/explorer/testnet/tx/e029320ad12a210397119275028653f7f21f675ea18e5fe30760c36f49332073), [Horizon](https://horizon-testnet.stellar.org/transactions/e029320ad12a210397119275028653f7f21f675ea18e5fe30760c36f49332073) | [`tx-1.json`](../runs/20261205T112142Z-e6-page-drift/tx-1.json) |
| [drift](../runs/20261205T112142Z-e6-page-drift/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `52f16beb4803405e2bbcf97f4fcadb5403d23b01d31ae2ddd43682072e9bf393` | `GAYTPWAAFWOWWMQU4FQMEVRIY3N6HSHA25GKUPZX7T4JBS57XUOVVJJE`, in the emulated wallet | `GA6JLPX5JPQG3K44HAGYA3R2NYL3DQ7C6LV77UQVHTW7TOWAPGZLFPDX` | [explorer](https://stellar.expert/explorer/testnet/tx/52f16beb4803405e2bbcf97f4fcadb5403d23b01d31ae2ddd43682072e9bf393), [Horizon](https://horizon-testnet.stellar.org/transactions/52f16beb4803405e2bbcf97f4fcadb5403d23b01d31ae2ddd43682072e9bf393) | [`tx-2.json`](../runs/20261205T112142Z-e6-page-drift/tx-2.json) |
| [drift](../runs/20261205T112142Z-e6-page-drift/summary.md) | 3 | merge: the account merged into the destination | `e918bbaa36fe5849cf407c6e7282a4eea7d855a5f48b3aba5b62fe29dfbd5cca` | `GAYTPWAAFWOWWMQU4FQMEVRIY3N6HSHA25GKUPZX7T4JBS57XUOVVJJE`, in the emulated wallet | `GA6JLPX5JPQG3K44HAGYA3R2NYL3DQ7C6LV77UQVHTW7TOWAPGZLFPDX` | [explorer](https://stellar.expert/explorer/testnet/tx/e918bbaa36fe5849cf407c6e7282a4eea7d855a5f48b3aba5b62fe29dfbd5cca), [Horizon](https://horizon-testnet.stellar.org/transactions/e918bbaa36fe5849cf407c6e7282a4eea7d855a5f48b3aba5b62fe29dfbd5cca) | [`tx-3.json`](../runs/20261205T112142Z-e6-page-drift/tx-3.json) |

Each closed account's answer from Horizon after its close is `account-after.json` in its run directory: HTTP 404.

### The close with a real wallet on the hosted page (Deliverable 1)

The builder's recording: the hosted page with the execute path live, a real Varial extension holding the closing account and signing each transaction, a sponsor paying every fee ([the recording runbook](../../docs/runbooks/wallet-close-recording.md)).

| # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|
| 1 | `<pending: purpose>` | `<pending: hash>` | `<pending: the closing account, in the wallet>` | `<pending: the sponsor>` | `<pending: explorer and Horizon links>` | `<pending: tx-1.json>` |

`<pending: further rows, the closed account's 404, and the capture record (the builder's recording)>`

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
| D1 | Wallet signing: SEP-43 through the Wallets Kit, the page's execute path, the unsigned-XDR export | ☐ In progress (2026-12-05; stories E6-S1, E6-S3, E6-S4): built; the page's automated closes recorded | [The page's closes](#the-closes-from-the-page-automated-deliverable-1-2026-12-05); `<pending: the CLI runs, the real-wallet close, the deployed page, the video>` |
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
