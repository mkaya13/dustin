# The pilot and the customer discovery: evidence (SOW Deliverable 3)

This folder holds the evidence for Deliverable 3 of the second Instaward's SOW ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md), section 6.1):

- the pilot's transaction chains, with the pilot's own sponsor key as the fee payer;
- the feedback log;
- the call notes, summarised without names (the full notes go to the chapter lead directly);
- the link to a recording of one demo session.

**State on 2026-12-10: the pilot, the conversations and the recorded sessions are in; the calls with teams on the fixed questions are not.**

- **Conversations:** five, held in 2026-11 about 0.1.0 and the plan-only page, are summarised in [`call-notes.md`](call-notes.md). They were not calls with the fixed questions, and no team of the candidate list was called.
- **Recorded sessions:** two, with a developer outside the project, are linked [below](#the-recorded-demo-sessions). They show 0.1.0 and the plan-only page, before wallet signing existed.
- **Pilot:** one developer outside the project, P1, ran the pilot on 2026-12-10. On the CLI path, P1 closed 10 messy testnet accounts with their own sponsor key, which paid every fee: 30 transactions, 15,000 stroops in all. The closes are [below](#the-pilots-closes), the run's record is in [`p1/`](p1/summary.md), and P1's feedback is summarised, with their consent, in the [feedback log](feedback-log.md). The builder's own run of the pilot guide is recorded [below](#the-builders-rehearsal-of-the-pilot-guide); it is not a pilot close and is not counted as one.

## What goes where

| File | What it holds | Written by | State |
|---|---|---|---|
| [`feedback-log.md`](feedback-log.md) | One row per pilot session: what the pilot developer ran, what worked, what they hit, what changed in the guide or the code. A summary without names, with consent | the builder, after each session ([support guide](../../docs/pilot/support.md#after-each-pilot-session)) | one entry, P1 |
| [`call-notes.md`](call-notes.md) | One summary per conversation, without names | the builder | five entries, from the conversations of 2026-11 |
| `closes/<n>/` (one folder per pilot close, created when it happens) | `summary.md` (the accounts, the hashes, the explorer and Horizon links); Horizon's record of each transaction, `tx-<k>.json`; the closed account's 404, `account-after.json`; the close report if the CLI wrote one | the builder or the agent, from the hashes the pilot developer sends | ten closes, by P1 |
| [`p1/`](p1/summary.md) | P1's record of the run: its summary (the version, the sponsor, every close, the errors met, what in the guide was wrong or unclear), the sponsor's start-up output, `GET /info` before and after, the sponsor's account before and after, the secret scan and the two scripts that ran the closes. P1's feedback form itself is not committed | the pilot developer, copied by the builder | in |
| This page | The table of the pilot's closes, the builder's rehearsal and the links to the recorded demo sessions | the builder or the agent | the pilot's closes, the sessions and the rehearsal are in |

## The pilot's closes

Each row is a close by a developer outside the project, on testnet, with their own sponsor as `fee_account` on every transaction (the check of the [pilot guide](../../docs/pilot/README.md#5-check-on-the-explorer-that-your-sponsor-paid)). The SOW aims for 10 accounts.

| # | Date | Path (CLI, page and wallet, or bundle) | Closed account | Pilot's sponsor (`fee_account`) | Transactions | Result | Record |
|---|---|---|---|---|---|---|---|
| 1 | 2026-12-10 | CLI, `--sponsor-url` | [`GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD`](https://stellar.expert/explorer/testnet/account/GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/1/`](closes/1/summary.md) |
| 2 | 2026-12-10 | CLI, `--sponsor-url` | [`GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5`](https://stellar.expert/explorer/testnet/account/GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/2/`](closes/2/summary.md) |
| 3 | 2026-12-10 | CLI, `--sponsor-url` | [`GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K`](https://stellar.expert/explorer/testnet/account/GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/3/`](closes/3/summary.md) |
| 4 | 2026-12-10 | CLI, `--sponsor-url` | [`GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK`](https://stellar.expert/explorer/testnet/account/GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/4/`](closes/4/summary.md) |
| 5 | 2026-12-10 | CLI, `--sponsor-url` | [`GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA`](https://stellar.expert/explorer/testnet/account/GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/5/`](closes/5/summary.md) |
| 6 | 2026-12-10 | CLI, `--sponsor-url` | [`GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P`](https://stellar.expert/explorer/testnet/account/GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/6/`](closes/6/summary.md) |
| 7 | 2026-12-10 | CLI, `--sponsor-url` | [`GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42`](https://stellar.expert/explorer/testnet/account/GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/7/`](closes/7/summary.md) |
| 8 | 2026-12-10 | CLI, `--sponsor-url` | [`GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ`](https://stellar.expert/explorer/testnet/account/GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/8/`](closes/8/summary.md) |
| 9 | 2026-12-10 | CLI, `--sponsor-url` | [`GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH`](https://stellar.expert/explorer/testnet/account/GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/9/`](closes/9/summary.md) |
| 10 | 2026-12-10 | CLI, `--sponsor-url` | [`GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH`](https://stellar.expert/explorer/testnet/account/GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH) | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` | 3, all successful, 1,500 stroops in fees | Closed; Horizon answers 404 for the account | [`closes/10/`](closes/10/summary.md) |

Ten accounts of the SOW's ten. Every one of the 30 transactions succeeded, with P1's sponsor as `fee_account` and the closed account as `source_account`. P1's sponsor paid 15,000 stroops in all. Its balance fell from 10000.0000000 to 9999.9985000 XLM, exactly that sum ([`p1/sponsor-before.json`](p1/sponsor-before.json), [`p1/sponsor-after.json`](p1/sponsor-after.json)). Its audit log has one `signed` line per transaction and no refusal.

## The builder's rehearsal of the pilot guide

On 2026-12-09 the builder ran the guide's CLI path twice, from the packed 0.2.0, with a sponsor key made for the run: [`20261209T120841Z-i2-pilot-rehearsal`](../runs/20261209T120841Z-i2-pilot-rehearsal/summary.md).

- **It is the builder's run, not a pilot's.** Nobody outside the project took part, so the two closes are not rows of the table above.
- **What it shows:** the guide's commands work as written, and a sponsor key other than the fixture's own paid every fee.
- **What it does not show:** whether a developer who has never seen Dustin gets through the guide alone (hypothesis H4 of the [customer development plan](../../docs/customer-development-plan.md#hypotheses)).

| Close | Account (closed) | The run's sponsor (`fee_account`) | Transactions | Result |
|---|---|---|---|---|
| 1 | `GD2ERVMRVKH5T2WML36NNRQOBFUMMGPB3LBB5372XAZPHVNJIXMDIXJP` | `GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO` | 3, all successful | Horizon answers 404 for the account |
| 2 | `GD5WAMYKUNCAHLOMSZ6Q6SSK6Y426QERPEZVAWJ3E3THTKZO75AD4V4P` | `GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO` | 3, all successful | Horizon answers 404 for the account |

The guide needed no change for the run; where the run differs from the guide is listed in its summary.

## The recorded demo sessions

Two sessions with a developer outside the project, recorded before this Instaward's code existed. Both are unlisted videos, and both are also in the Customer Development Plan the builder submitted to the chapter lead.

| Field | Session 1 | Session 2 |
|---|---|---|
| Video link (unlisted) | <https://www.youtube.com/watch?v=EGI8OUPBH54> | <https://www.youtube.com/watch?v=Mk0G7WOKiAY> |
| Uploaded on | 2026-11-05 | 2026-11-05 |
| Length | 50 seconds | 67 seconds |
| What it shows | A product demo of Dustin 0.1.0 with the developer: the plan, the close and the receipt of a locked testnet account | The developer trying the plan-only page for testnet accounts |
| What it does not show | A close signed in a wallet, or a sponsor process run by the developer: both came with 0.2.0 | The same |
| Consent | `<pending: the builder confirms that the developer agreed to these links being public>` | `<pending: the same>` |

## Rules for this folder

- **Public data only.** Addresses, hashes, Horizon JSON and summaries. Never a secret key, a `keys.json`, or a `.env`.
- **No names.** No person's name, email, handle or role. No team, company or product name of a participant. Pilot developers are P1, P2 and so on; calls are C-01, C-02 and so on.
- **Consent first.** A summary or a close goes in only with the consent asked in section F of the [feedback form](../../docs/pilot/feedback-form.md), or at the start of a call ([call procedure](../../docs/discovery/README.md#the-call-procedure)).
- **The full notes are never committed.** They go to the chapter lead directly.
- **Capture before the reset.** Explorer and Horizon links stop working at the testnet reset of 2026-12-16 17:00 UTC. Capture Horizon's records into `closes/<n>/` before then:

  ```bash
  curl -s https://horizon-testnet.stellar.org/transactions/<hash> > evidence/pilot/closes/<n>/tx-<k>.json
  curl -s https://horizon-testnet.stellar.org/accounts/<account> > evidence/pilot/closes/<n>/account-after.json   # the 404 after the close
  ```

- **Check before you commit.** Run `npm run evidence:check -- evidence/pilot/*.md evidence/pilot/closes/*/summary.md` while the testnet still holds the transactions.
