# Dustin evidence package: the second Instaward

This page is for the chapter lead, and it is the page to read first. It maps the second Instaward's Statement of Work ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md)) to its evidence, row by row:

- section 6.1, the planned evidence;
- section 6.2, the verification checklist;
- Appendix A, the deliverable tracker.

Nothing here needs any tool: every item is a file in this repository, or a page that opens in a browser. The first Instaward's package is [`evidence/README.md`](../README.md).

**State on 2026-12-09: the automated runs, the conversations and the recorded sessions are in; the release, the real-wallet close, the video and the pilot are not.**

- The page's execute path closed three fresh testnet accounts on 2026-12-05, run by a test with an emulated wallet; the command line closed two more, one with `close --sponsor-url` and one through the signing bundle signed with the Stellar CLI; and every guard of the sponsor policy refused its request on a live `dustin sponsor serve` ([the transaction chains](#the-transaction-chains)).
- Five conversations of 2026-11 are summarised without names, and two recorded sessions with an outside developer are linked ([the pilot folder](../pilot/README.md)). They concern 0.1.0, and they were not calls with the fixed questions.
- The builder ran the pilot guide from the packed 0.2.0 with a new sponsor key on 2026-12-09, as a rehearsal ([the record](../pilot/README.md#the-builders-rehearsal-of-the-pilot-guide)).
- The close with a real wallet on the hosted page, the video and the release have not happened yet. No developer outside the project has run the pilot, and no team of the candidate list was called.

Every item that needs the builder or a run still to come is a `<pending: ...>` slot, and nothing is ticked. The slots are filled as the work happens: the live runs in story E6-S6, the release in story E6-S7, and the people's work by the builder (decision I2-10 of the [hub](../../docs/instaward-2/README.md#decisions)).

Explorer and Horizon links stop resolving at the testnet reset of **2026-12-16 17:00 UTC**. Horizon's records of every transaction this package cites are committed as files before then ([what survives the reset](#what-survives-the-testnet-reset)). Everything here is public data: public keys, hashes, envelopes and Horizon JSON, never a secret, and never a person's name.

## A plain-language checklist

The chapter lead's copy of SOW section 6.2, with what to open and what to look for.

| Deliverable | Open this | You should see | State of the evidence |
|---|---|---|---|
| D1, wallet signing | The page's automated closes: [the demo sponsor](../runs/20261205T123507Z-e6-page-demo/summary.md), [your own sponsor process](../runs/20261205T123622Z-e6-page-serve/summary.md), [a change after the plan](../runs/20261205T123741Z-e6-page-drift/summary.md). The command line's: [with a sponsor process](../runs/20261205T123014Z-e6-sponsor-url/summary.md), [through the signing bundle](../runs/20261205T123126Z-e6-bundle/summary.md). The close with a real wallet: `<pending: the run directory of the builder's recording>`. The hosted page, <https://dustin-pebk.onrender.com>. The 60-second video: `<pending: the YouTube link of the wallet-close video>` | Each transaction's page names the closed account as the source and the sponsor as the fee account. The account's Horizon page answers 404 afterwards. The third run stops before any signature when the account changed after the plan. The video shows the close from the page, the wallet asking before each signature | The automated closes, the page's and the command line's, are in; the real wallet, the deployed page and the video are pending |
| D2, sponsor limits and 0.2.0 | The [sponsor policy](../../docs/sponsor-policy.md), and each guard refusing on a live sponsor process: [the guards run](../runs/20261205T123244Z-e6-guards/summary.md). The npm page of 0.2.0: `<pending: the npm page of 0.2.0>`. The CI runs: `<pending: the CI runs and their screenshots in evidence/tests/>` | The policy on one page, readable without code. npm showing 0.2.0 with its provenance (the source commit and the workflow run). The CI runs green, with one test-matrix row per guard (G-01 to G-07) | The policy page and the live guard run are in; the npm page and the CI runs are pending |
| D3, pilot and discovery | The [pilot evidence](../pilot/README.md), the [feedback log](../pilot/feedback-log.md) and the [call notes](../pilot/call-notes.md) | Five conversation summaries without names. The links to two recorded sessions. The builder's rehearsal of the pilot guide. No close by a developer outside the project, and no written reply from one | Partial: the conversations (with individuals, before the fixed questions), the sessions (on 0.1.0) and the rehearsal are in; the pilot did not run |
| Documentation, video and evidence | This page, the [pilot guide](../../docs/pilot/README.md) and the [customer development plan](../../docs/customer-development-plan.md) | The guide a pilot developer follows. The plan, with its week-4 section filled in. This package | The guide and the plan are in; this package still has the slots of the release, the real-wallet close and the video |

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
| Deliverable 1: Wallet signing | Transaction hashes (links) + hosted page + 60-second video | The hashes of every close are in the evidence package (`evidence/`), each opening on the testnet explorer; the hosted page; a 60-second video (the first one is on YouTube; the wallet-close video goes on the same channel and in `evidence/demo/`) | **The closes:** [the transaction chains](#the-transaction-chains) below, each in a run directory with Horizon's records: the page's [`20261205T123507Z-e6-page-demo`](../runs/20261205T123507Z-e6-page-demo/summary.md), [`20261205T123622Z-e6-page-serve`](../runs/20261205T123622Z-e6-page-serve/summary.md) and [`20261205T123741Z-e6-page-drift`](../runs/20261205T123741Z-e6-page-drift/summary.md); the command line's [`20261205T123014Z-e6-sponsor-url`](../runs/20261205T123014Z-e6-sponsor-url/summary.md) and [`20261205T123126Z-e6-bundle`](../runs/20261205T123126Z-e6-bundle/summary.md); the builder's recording with a real wallet: `<pending: its run directory>`.<br>**The page:** <https://dustin-pebk.onrender.com>, with the execute path once the builder merges the branch and the page redeploys: `<pending: the date the execute path went live>`.<br>**The video:** `<pending: the YouTube link of the wallet-close video>`, on the same channel as the [first video](https://www.youtube.com/watch?v=JoTat4bXGR0). Its record is in `<pending: the take directory under evidence/demo/>`, made with [the recording runbook](../../docs/runbooks/wallet-close-recording.md) | The page's automated closes and the command line's are in; the real-wallet close, the deployed page and the video are pending |
| Deliverable 2: Sponsor limits and 0.2.0 | Public repo + CI runs + npm page + policy page | The public repository; GitHub Actions runs with screenshots and logs in `evidence/tests/`; the npm page showing 0.2.0 with provenance; `docs/sponsor-policy.md` (one page, readable without code, linked from the docs index) | **The repository:** <https://github.com/mkaya13/dustin>.<br>**The CI runs:** `<pending: the CI run ids of the 0.2.0 code>`, with `<pending: the screenshots and logs in evidence/tests/>`.<br>**The npm page:** `<pending: the npm page of 0.2.0 with its provenance>`, published by [the release workflow](../../docs/runbooks/release-0.2.0.md).<br>**The policy:** [`docs/sponsor-policy.md`](../../docs/sponsor-policy.md), linked from [the docs index](../../docs/README.md#document-map).<br>**The guards:** one row per guard in [the test matrix](../../docs/test-matrix.md), rows G-01 to G-07, each with its tests; each guard's live refusal through `dustin sponsor serve`: [`20261205T123244Z-e6-guards`](../runs/20261205T123244Z-e6-guards/summary.md) | The policy page, the guard rows and the live guard run are present; the CI runs and the npm page are pending |
| Deliverable 3: Pilot and customer discovery | Pilot transaction chains + pilot folder + recorded demo session | The pilot's transaction chains on the explorer, with the pilot's own sponsor key as the fee payer; a new `evidence/pilot/` folder with the feedback log and the call notes summarised without names (the full notes go to the chapter lead directly); a recording of one demo session (an unlisted video link) | **The pilot's closes:** [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes).<br>**The feedback:** [`feedback-log.md`](../pilot/feedback-log.md).<br>**The calls:** [`call-notes.md`](../pilot/call-notes.md).<br>**The demo session:** [the recorded demo session](../pilot/README.md#the-recorded-demo-sessions).<br>**What the round taught:** the [customer development plan](../../docs/customer-development-plan.md#what-this-round-taught-us-week-4) | Partial. Present: five conversation summaries, two recorded sessions, the kit, the builder's rehearsal, the week-4 section. Missing: a close by a developer outside the project with their own sponsor, a pilot's written feedback, and calls with teams on the fixed questions |

## The transaction chains

### The closes from the page, automated (Deliverable 1, 2026-12-05)

Three fresh messy fixtures, each with zero spendable XLM, closed through the page's execute path by `web/e2e/live.spec.ts` (story E6-S6) with `DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1`. The page is the production build of `web/`, the build the hosted page serves once the builder deploys it, served locally by `vite preview` and driven by Playwright in Chromium. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. These runs show the page's code path end to end on the real testnet. The close with a real wallet extension on the hosted page is the builder's recording ([below](#the-close-with-a-real-wallet-on-the-hosted-page-deliverable-1)).

| Run | What it shows | Account (closed) | Fee sponsor | Result |
|---|---|---|---|---|
| [`20261205T123507Z-e6-page-demo`](../runs/20261205T123507Z-e6-page-demo/summary.md) | The demo sponsor in the tab: a throwaway key in a worker of the page, funded by Friendbot, signing each fee bump under the policy | `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV` | `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC`, the demo sponsor | Closed in 3 transactions, 4.0000007 XLM to the destination; Horizon answers 404 for the account |
| [`20261205T123622Z-e6-page-serve`](../runs/20261205T123622Z-e6-page-serve/summary.md) | The reader's own `dustin sponsor serve` on a loopback port with the page's origin allowed, as in step 4b of the [pilot guide](../../docs/pilot/README.md) | `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO` | `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG`, the sponsor process's key | Closed in 3 transactions; every fee bump is a `signed` line of the process's audit log; Horizon answers 404 |
| [`20261205T123741Z-e6-page-drift`](../runs/20261205T123741Z-e6-page-drift/summary.md) | The account changed after the plan the reader approved (its DUSTB issuer sent 0.0000002 more): the close stopped with `PLAN_CHANGED` before the wallet was asked for anything; after "Plan again" it closed | `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL` | `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4`, the second demo sponsor | First close: nothing signed or submitted. Second close: 3 transactions; Horizon answers 404 |

The change made after the plan in the third run: `14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4` ([explorer](https://stellar.expert/explorer/testnet/tx/14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4), [Horizon](https://horizon-testnet.stellar.org/transactions/14fa1f60a4244a9b1ad859bb8b80ede13484cbae3bc397c7629f3322cbda21f4)), stored in [`setup.json`](../runs/20261205T123741Z-e6-page-drift/setup.json).

| Run | # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|---|
| [demo](../runs/20261205T123507Z-e6-page-demo/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e` | `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV`, in the emulated wallet | `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC` | [explorer](https://stellar.expert/explorer/testnet/tx/de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e), [Horizon](https://horizon-testnet.stellar.org/transactions/de36a31c18016493bb0d617fd4549f3461c84e5343ec9ba15f86576532c11f8e) | [`tx-1.json`](../runs/20261205T123507Z-e6-page-demo/tx-1.json) |
| [demo](../runs/20261205T123507Z-e6-page-demo/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736` | `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV`, in the emulated wallet | `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC` | [explorer](https://stellar.expert/explorer/testnet/tx/1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736), [Horizon](https://horizon-testnet.stellar.org/transactions/1e32da97c7af21e85ed1b50371c62ca55794598b1388678bd2edd7ddf545f736) | [`tx-2.json`](../runs/20261205T123507Z-e6-page-demo/tx-2.json) |
| [demo](../runs/20261205T123507Z-e6-page-demo/summary.md) | 3 | merge: the account merged into the destination | `20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f` | `GDZJCT3DW2M6WIYZBBESR5F2IEHRKSDJJKXB2DJEZLCK4XEANCBBXLCV`, in the emulated wallet | `GAWGTIBDEFOHBZHKAZFY4LRGK2X6JY3JX5GLT6NM5LFVUEOWXCFZDVXC` | [explorer](https://stellar.expert/explorer/testnet/tx/20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f), [Horizon](https://horizon-testnet.stellar.org/transactions/20bd9a61fbf40d17d5a84013afaeadf261ecea88cb4989247350f1282dbbc01f) | [`tx-3.json`](../runs/20261205T123507Z-e6-page-demo/tx-3.json) |
| [serve](../runs/20261205T123622Z-e6-page-serve/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77` | `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO`, in the emulated wallet | `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG` | [explorer](https://stellar.expert/explorer/testnet/tx/9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77), [Horizon](https://horizon-testnet.stellar.org/transactions/9fa43afa93434f63f60f08c5a3ab9b3c41df849e32a697c28e9807cce25bbd77) | [`tx-1.json`](../runs/20261205T123622Z-e6-page-serve/tx-1.json) |
| [serve](../runs/20261205T123622Z-e6-page-serve/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3` | `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO`, in the emulated wallet | `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG` | [explorer](https://stellar.expert/explorer/testnet/tx/8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3), [Horizon](https://horizon-testnet.stellar.org/transactions/8561606a430175dfe80d90c1e79764b4440338067ea9704d9481712bf75c2bf3) | [`tx-2.json`](../runs/20261205T123622Z-e6-page-serve/tx-2.json) |
| [serve](../runs/20261205T123622Z-e6-page-serve/summary.md) | 3 | merge: the account merged into the destination | `3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87` | `GBJZ4LBHTK4GCP6UL7NW4M2LYZCYTLJSRK4WWUJG5ZRT3GL3DNAJBQJO`, in the emulated wallet | `GA4VPADXJ7XDYQ6CRNQGU3FKD7XLL6XXXIQPEDZBGBCPYIX6U6K2CDRG` | [explorer](https://stellar.expert/explorer/testnet/tx/3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87), [Horizon](https://horizon-testnet.stellar.org/transactions/3a42a1f49a3cb43bb72abbc00eb1e5f0b0c2567b08ddd5af0d78958495825b87) | [`tx-3.json`](../runs/20261205T123622Z-e6-page-serve/tx-3.json) |
| [drift](../runs/20261205T123741Z-e6-page-drift/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3` | `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL`, in the emulated wallet | `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4` | [explorer](https://stellar.expert/explorer/testnet/tx/205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3), [Horizon](https://horizon-testnet.stellar.org/transactions/205f08d3b8a7f50dec95f5f10f4d46e87bd01c4aefcda8ef6e876df039abbfd3) | [`tx-1.json`](../runs/20261205T123741Z-e6-page-drift/tx-1.json) |
| [drift](../runs/20261205T123741Z-e6-page-drift/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b` | `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL`, in the emulated wallet | `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4` | [explorer](https://stellar.expert/explorer/testnet/tx/f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b), [Horizon](https://horizon-testnet.stellar.org/transactions/f8b231fb3e07f1ae2fd2102d5f1199c92bfda06642d0f6342854de0c88ba936b) | [`tx-2.json`](../runs/20261205T123741Z-e6-page-drift/tx-2.json) |
| [drift](../runs/20261205T123741Z-e6-page-drift/summary.md) | 3 | merge: the account merged into the destination | `9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53` | `GCDALC3ICIVJTD7HT4LV7KHNABGUVMJDPFWX2WZBYTZKWWQLNWI6SBNL`, in the emulated wallet | `GCC6T6WGVIUC6ELHDVLV3BEJLLSNWWZQ4GKO77UGYION7U5LUFB5WTQ4` | [explorer](https://stellar.expert/explorer/testnet/tx/9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53), [Horizon](https://horizon-testnet.stellar.org/transactions/9e092f162e7c542b8910539abc4cc44667a3335d5b04d522f28c21eda4346b53) | [`tx-3.json`](../runs/20261205T123741Z-e6-page-drift/tx-3.json) |

Each closed account's answer from Horizon after its close is `account-after.json` in its run directory: HTTP 404.

### The closes from the command line (Deliverables 1 and 2, 2026-12-05)

Two fresh messy fixtures, each with zero spendable XLM, closed by the `dustin` command against a sponsor process, `dustin sponsor serve` on a loopback port with its key alone in its environment, by `scripts/evidence-cli.mjs` (story E6-S6). Every command, its exit code and the secrets it was given are in each run's `summary.md`.

| Run | What it shows | Account (closed) | Fee sponsor | Result |
|---|---|---|---|---|
| [`20261205T123014Z-e6-sponsor-url`](../runs/20261205T123014Z-e6-sponsor-url/summary.md) | `dustin close --execute --sponsor-url`: the account's key signs in the CLI, the sponsor process pays; the close had only `DUSTIN_ACCOUNT_SECRET` | `GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4` | `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G`, the process's key | Closed in 3 transactions, 4.0000007 XLM to the destination, 1,500 stroops paid by the sponsor; every fee bump is a `signed` line of the audit log; Horizon answers 404 |
| [`20261205T123126Z-e6-bundle`](../runs/20261205T123126Z-e6-bundle/summary.md) | The signing bundle: `dustin close --export-unsigned` with no secret, each transaction signed outside Dustin with the Stellar CLI (`stellar tx sign`), then `dustin submit --sponsor-url` with no secret; run again, it posted nothing | `GC5SDVXLOF3KG5RJTUGZKLJB5QXALZA6EHBTAL2AIEPC7MITVKMFRUMU` | `GDJEGAL3J5W5FMJ632C3JQM7GHVKWCMLWQCEXLDGGGCU4MALVOWLB7EQ`, the process's key | Closed in 3 transactions, whose inner hashes are the bundle's; Horizon answers 404 |

| Run | # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|---|
| [sponsor-url](../runs/20261205T123014Z-e6-sponsor-url/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8` | `GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4`, with `DUSTIN_ACCOUNT_SECRET`, in `dustin close` | `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` | [explorer](https://stellar.expert/explorer/testnet/tx/eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8), [Horizon](https://horizon-testnet.stellar.org/transactions/eb60313d3c98da3492c1c206ccf30ac134b88a5fc13961f5f359ef38f07d32a8) | [`tx-1.json`](../runs/20261205T123014Z-e6-sponsor-url/tx-1.json) |
| [sponsor-url](../runs/20261205T123014Z-e6-sponsor-url/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7` | `GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4`, with `DUSTIN_ACCOUNT_SECRET`, in `dustin close` | `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` | [explorer](https://stellar.expert/explorer/testnet/tx/3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7), [Horizon](https://horizon-testnet.stellar.org/transactions/3cd228c899a1fe48ebd272704ef1242c96c696af4a3592f14ff8905151059ff7) | [`tx-2.json`](../runs/20261205T123014Z-e6-sponsor-url/tx-2.json) |
| [sponsor-url](../runs/20261205T123014Z-e6-sponsor-url/summary.md) | 3 | merge: the account merged into the destination | `88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56` | `GDTBGCWUNJJFVMNCDSUQTJBPFMYBBA5UFL4UCPI23NLQCGBIJFBRZFL4`, with `DUSTIN_ACCOUNT_SECRET`, in `dustin close` | `GAA3DVYMNT22NKM42TNDD3SSVVYW4LLIJPCTFMF3FUTLSVSG2QSQEC4G` | [explorer](https://stellar.expert/explorer/testnet/tx/88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56), [Horizon](https://horizon-testnet.stellar.org/transactions/88b9acbbb4e7e987821c95b67ba869c3af560e9e23b18c7e9adbe78d5d54af56) | [`tx-3.json`](../runs/20261205T123014Z-e6-sponsor-url/tx-3.json) |
| [bundle](../runs/20261205T123126Z-e6-bundle/summary.md) | 1 | cleanup: offers cancelled, data entries and trustlines removed | `1eb9351e4530e82f26d2a82a24e242130eb5bfe9a9fbdf30786f491e2ab1b270` | `GC5SDVXLOF3KG5RJTUGZKLJB5QXALZA6EHBTAL2AIEPC7MITVKMFRUMU`, with `stellar tx sign`, outside Dustin | `GDJEGAL3J5W5FMJ632C3JQM7GHVKWCMLWQCEXLDGGGCU4MALVOWLB7EQ` | [explorer](https://stellar.expert/explorer/testnet/tx/1eb9351e4530e82f26d2a82a24e242130eb5bfe9a9fbdf30786f491e2ab1b270), [Horizon](https://horizon-testnet.stellar.org/transactions/1eb9351e4530e82f26d2a82a24e242130eb5bfe9a9fbdf30786f491e2ab1b270) | [`tx-1.json`](../runs/20261205T123126Z-e6-bundle/tx-1.json) |
| [bundle](../runs/20261205T123126Z-e6-bundle/summary.md) | 2 | convert: the leftover balances sold or returned, their trustlines removed | `d4226c755cbf1c16d86b2040d1eef835a30156da91851c33b4b9f06afddac18d` | `GC5SDVXLOF3KG5RJTUGZKLJB5QXALZA6EHBTAL2AIEPC7MITVKMFRUMU`, with `stellar tx sign`, outside Dustin | `GDJEGAL3J5W5FMJ632C3JQM7GHVKWCMLWQCEXLDGGGCU4MALVOWLB7EQ` | [explorer](https://stellar.expert/explorer/testnet/tx/d4226c755cbf1c16d86b2040d1eef835a30156da91851c33b4b9f06afddac18d), [Horizon](https://horizon-testnet.stellar.org/transactions/d4226c755cbf1c16d86b2040d1eef835a30156da91851c33b4b9f06afddac18d) | [`tx-2.json`](../runs/20261205T123126Z-e6-bundle/tx-2.json) |
| [bundle](../runs/20261205T123126Z-e6-bundle/summary.md) | 3 | merge: the account merged into the destination | `f0cec13ef799164486a8a8b99a33a22e6c553f04b2ee640fb6399b580562d02c` | `GC5SDVXLOF3KG5RJTUGZKLJB5QXALZA6EHBTAL2AIEPC7MITVKMFRUMU`, with `stellar tx sign`, outside Dustin | `GDJEGAL3J5W5FMJ632C3JQM7GHVKWCMLWQCEXLDGGGCU4MALVOWLB7EQ` | [explorer](https://stellar.expert/explorer/testnet/tx/f0cec13ef799164486a8a8b99a33a22e6c553f04b2ee640fb6399b580562d02c), [Horizon](https://horizon-testnet.stellar.org/transactions/f0cec13ef799164486a8a8b99a33a22e6c553f04b2ee640fb6399b580562d02c) | [`tx-3.json`](../runs/20261205T123126Z-e6-bundle/tx-3.json) |

Each closed account's answer from Horizon after its close is `account-after.json` in its run directory: HTTP 404.

### The sponsor policy's guards, live (Deliverable 2, 2026-12-05)

[`20261205T123244Z-e6-guards`](../runs/20261205T123244Z-e6-guards/summary.md): twenty requests to `dustin sponsor serve`, with budgets set small so that every guard is reached, built from fresh keys that were never funded, so nothing could reach the ledger (Horizon answers 404 for every hash and account of the run). Each guard refused its request with its own name, and the audit log holds one line per decision:

| Guard ([policy](../../docs/sponsor-policy.md), [matrix](../../docs/test-matrix.md)) | Request | Answer |
|---|---|---|
| G-02, the operation allow-list | a plain XLM payment; an inner transaction with no upper time bound | 403 `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list`, twice |
| G-01, proof of control | an inner transaction its account did not sign | 403, guard `proof-of-control` |
| G-03, the fee cap | a bid of 1,001 stroops per operation over a cap of 1,000 | 403, guard `fee-cap` |
| G-04, the per-close budget | an account's third fee bump, 600 of 500 stroops | 403, guard `per-close-budget` |
| G-05, the per-day budget | a fee bump that brings the window to 1,200 of 1,000 stroops | 403, guard `per-day-budget` |
| G-06, the kill switch | any fee bump while the kill switch file exists | 503 `SPONSOR_DISABLED`, guard `kill-switch` |
| G-07, the audit log | any fee bump once the log's disk is gone | 403, guard `audit-log`, no signature, and one line on the server's standard error; after a restart that read the log back, the same request is signed |

### The close with a real wallet on the hosted page (Deliverable 1)

The builder's recording: the hosted page with the execute path live, a real Varial extension holding the closing account and signing each transaction, a sponsor paying every fee ([the recording runbook](../../docs/runbooks/wallet-close-recording.md)).

| # | Purpose | Hash (the fee bump's) | Signed by (inner) | Fee account | Links | Record |
|---|---|---|---|---|---|---|
| 1 | `<pending: purpose>` | `<pending: hash>` | `<pending: the closing account, in the wallet>` | `<pending: the sponsor>` | `<pending: explorer and Horizon links>` | `<pending: tx-1.json>` |

`<pending: further rows, the closed account's 404, and the capture record (the builder's recording)>`

### The pilot's closes (Deliverable 3)

None: no developer outside the project has run the pilot ([`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes)). The builder's rehearsal of the guide is recorded [there](../pilot/README.md#the-builders-rehearsal-of-the-pilot-guide) and is not a pilot close.

## SOW Appendix A: the deliverable tracker

### Sprint calendar (actual)

| Sprint week | Dates | SOW planned work | State |
|---|---|---|---|
| Day 1 | Not recorded in this copy | Sprint clock starts | |
| Week 1 | 2026-12-05 | Signer split, SEP-43 signing, unsigned-XDR export; ten teams listed, question list, first two calls | Built on 2026-12-05. The ten teams and the question list are written ([`targets.md`](../../docs/discovery/targets.md), [`README.md`](../../docs/discovery/README.md)); no call was held |
| Week 2 | 2026-12-05 | The execute path on the page; three more calls; pilot candidates picked | The execute path is built and run on the testnet. No call was held and no candidate was picked |
| Week 3 | 2026-12-05 | Sponsor limits, one matrix row per guard; pilot kit sent | The limits and the matrix rows are built. The pilot kit is written ([`docs/pilot/`](../../docs/pilot/README.md)) and was not sent |
| Week 4 | 2026-12-09 | Pilot runs, feedback log, guide fixed, 0.2.0 with provenance, video, evidence package, Customer Development Plan | The evidence package and the Customer Development Plan are written, and the guide was rehearsed by the builder. No pilot ran. The release and the video are [pending](#pending-the-builders-actions) |
| Buffer | 2026-12-09 to 2026-12-16 | Anything depending on testnet state committed as files | |

### Tracker

"Done" means that every piece of evidence section 6.1 lists for the deliverable is committed and linked here.

| # | Deliverable | Status | Evidence link |
|---|---|---|---|
| D1 | Wallet signing: SEP-43 through the Wallets Kit, the page's execute path, the unsigned-XDR export | ☐ In progress (2026-12-05; stories E6-S1, E6-S3, E6-S4): built; the page's automated closes recorded | [The page's closes](#the-closes-from-the-page-automated-deliverable-1-2026-12-05), [the command line's](#the-closes-from-the-command-line-deliverables-1-and-2-2026-12-05); `<pending: the real-wallet close, the deployed page, the video>` |
| D2 | Sponsor limits, tests and 0.2.0 with provenance | ☐ In progress (2026-12-05; stories E6-S2, E6-S3, E6-S7): the policy page is written | [`docs/sponsor-policy.md`](../../docs/sponsor-policy.md), [the guard rows](../../docs/test-matrix.md), [the guards, live](#the-sponsor-policys-guards-live-deliverable-2-2026-12-05); `<pending: the CI runs, the npm page>` |
| D3 | Pilot kit, conversations, pilot support, feedback log | ☐ Partial (2026-12-09): the kit is written and rehearsed by the builder; five conversations of 2026-11 and two recorded sessions are in. Not done: a pilot by a developer outside the project, its feedback, and calls with teams on the fixed questions | [`docs/pilot/README.md`](../../docs/pilot/README.md), [`evidence/pilot/README.md`](../pilot/README.md), [`call-notes.md`](../pilot/call-notes.md), [the week-4 section](../../docs/customer-development-plan.md#what-this-round-taught-us-week-4) |
| D4 | Documentation, 60-second video, evidence package | ☐ In progress (2026-12-05) | This page; `<pending: the video>` |

## Pending: the builder's actions

These are people's work (decision I2-10). The repository prepares each one and never fills in a result that did not happen.

| Item | SOW | What is needed | Where it will be linked |
|---|---|---|---|
| At least five discovery calls with the fixed questions | D3; weeks 1 and 2 | Not done. Five conversations with individuals, held in 2026-11 before the questions were written, stand in their place and are described as such | [`call-notes.md`](../pilot/call-notes.md), as summaries without names |
| At least one pilot developer outside the project, aiming for 10 accounts | D3; weeks 2 to 4 | Not done. The builder picks the pilot developers, sends the [guide](../../docs/pilot/README.md) and supports them ([support](../../docs/pilot/support.md)); a run before the reset of 2026-12-16 can still be added | [`evidence/pilot/README.md`](../pilot/README.md#the-pilots-closes), [`feedback-log.md`](../pilot/feedback-log.md) |
| The wallet close recorded with a real wallet on the hosted page | D1 | [The recording runbook](../../docs/runbooks/wallet-close-recording.md) | The transaction chains above; `evidence/demo/` |
| The 60-second video on the first video's YouTube channel | D1; week 4 | The builder records, approves and uploads it | `<pending: the YouTube link of the wallet-close video>` |
| One recorded demo session, as an unlisted link | D3 | Two sessions of 2026-11 are linked. Still needed: the builder's confirmation that the developer agreed to the public link | [The recorded demo session](../pilot/README.md#the-recorded-demo-sessions) |
| The npm publish of 0.2.0 with provenance | D2; week 4 | The trusted publisher configured on npm, then the tag pushed ([release runbook](../../docs/runbooks/release-0.2.0.md)) | `<pending: the npm page of 0.2.0 with its provenance>` |
| The screenshots of the CI runs | D2 | A browser screenshot of each run page | `<pending: the screenshots and logs in evidence/tests/>` |
| The page's execute path live | D1 | The builder merges the branch into the public repository's `main`; the hosted page redeploys | <https://dustin-pebk.onrender.com> |
| The acceptance date and the actual sprint dates | header of the SOW | Not recorded in the public copy; held by the builder and the chapter lead | [`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md) |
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
