# The pilot and the customer discovery: evidence (SOW Deliverable 3)

This folder holds the evidence for Deliverable 3 of the second Instaward's SOW ([`docs/instaward-2/sow.md`](../../docs/instaward-2/sow.md), section 6.1):

- the pilot's transaction chains, with the pilot's own sponsor key as the fee payer;
- the feedback log;
- the call notes, summarised without names (the full notes go to the chapter lead directly);
- the link to a recording of one demo session.

**State on 2026-12-05: nothing has happened yet.**

- No discovery call of this Instaward has been held.
- No pilot has run, and no feedback has been received.
- No demo session has been recorded.

Every table below is empty on purpose, and every slot is `<pending: ...>`. Nothing is filled in until it has happened.

## What goes where

| File | What it holds | Written by | State |
|---|---|---|---|
| [`feedback-log.md`](feedback-log.md) | One row per pilot session: what the pilot developer ran, what worked, what they hit, what changed in the guide or the code. A summary without names, with consent | the builder, after each session ([support guide](../../docs/pilot/support.md#after-each-pilot-session)) | no entries yet |
| [`call-notes.md`](call-notes.md) | One summary per discovery call, without names: the segment, the week, the themes of the answers to the fixed questions ([question list](../../docs/discovery/README.md#the-questions)) | the builder, on the day of each call | no entries yet |
| `closes/<n>/` (one folder per pilot close, created when it happens) | `summary.md` (the accounts, the hashes, the explorer and Horizon links); Horizon's record of each transaction, `tx-<k>.json`; the closed account's 404, `account-after.json`; the close report if the CLI wrote one | the builder or the agent, from the hashes the pilot developer sends | no closes yet |
| This page | The table of the pilot's closes and the link to the recorded demo session | the builder or the agent | empty |

## The pilot's closes

Each row is a close by a developer outside the project, on testnet, with their own sponsor as `fee_account` on every transaction (the check of the [pilot guide](../../docs/pilot/README.md#5-check-on-the-explorer-that-your-sponsor-paid)). The SOW aims for 10 accounts.

| # | Date | Path (CLI, page and wallet, or bundle) | Closed account | Pilot's sponsor (`fee_account`) | Transactions | Result | Record |
|---|---|---|---|---|---|---|---|

No entries yet.

## The recorded demo session

| Field | Value |
|---|---|
| Video link (unlisted) | `<pending: the unlisted link of one recorded demo session>` |
| Recorded on | `<pending: date>` |
| Consent | `<pending: the consent of everyone shown or heard, received before recording>` |
| What it shows | `<pending: a one-line description, without names>` |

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
