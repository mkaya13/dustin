# The pilot and the customer discovery: evidence (SOW Deliverable 3)

This folder holds the evidence for Deliverable 3 of the second Instaward's SOW ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md), section 6.1):

- the pilot's transaction chains, with the pilot's own sponsor key as the fee payer;
- the feedback log;
- the call notes, summarised without names (the full notes go to the chapter lead directly);
- the link to a recording of one demo session.

**State on 2026-12-09: the conversations and the recorded sessions are in; the pilot is not.**

- **Conversations:** five, held in 2026-11 about 0.1.0 and the plan-only page, are summarised in [`call-notes.md`](call-notes.md). They were not calls with the fixed questions, and no team of the candidate list was called.
- **Recorded sessions:** two, with a developer outside the project, are linked [below](#the-recorded-demo-sessions). They show 0.1.0 and the plan-only page, before wallet signing existed.
- **Pilot:** no developer outside the project has closed an account with their own sponsor key, and no feedback form has come back. The builder's own run of the pilot guide is recorded [below](#the-builders-rehearsal-of-the-pilot-guide); it is not a pilot close and is not counted as one.

A table that is empty is empty on purpose. Nothing is filled in until it has happened.

## What goes where

| File | What it holds | Written by | State |
|---|---|---|---|
| [`feedback-log.md`](feedback-log.md) | One row per pilot session: what the pilot developer ran, what worked, what they hit, what changed in the guide or the code. A summary without names, with consent | the builder, after each session ([support guide](../../docs/pilot/support.md#after-each-pilot-session)) | no entries yet |
| [`call-notes.md`](call-notes.md) | One summary per conversation, without names | the builder | five entries, from the conversations of 2026-11 |
| `closes/<n>/` (one folder per pilot close, created when it happens) | `summary.md` (the accounts, the hashes, the explorer and Horizon links); Horizon's record of each transaction, `tx-<k>.json`; the closed account's 404, `account-after.json`; the close report if the CLI wrote one | the builder or the agent, from the hashes the pilot developer sends | no closes yet |
| This page | The table of the pilot's closes, the builder's rehearsal and the links to the recorded demo sessions | the builder or the agent | the sessions and the rehearsal are in; no pilot close |

## The pilot's closes

Each row is a close by a developer outside the project, on testnet, with their own sponsor as `fee_account` on every transaction (the check of the [pilot guide](../../docs/pilot/README.md#5-check-on-the-explorer-that-your-sponsor-paid)). The SOW aims for 10 accounts.

| # | Date | Path (CLI, page and wallet, or bundle) | Closed account | Pilot's sponsor (`fee_account`) | Transactions | Result | Record |
|---|---|---|---|---|---|---|---|

No entries: no developer outside the project has run the pilot.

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
