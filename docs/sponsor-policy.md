# The sponsor policy: what the fee sponsor pays for, and what it refuses

When Dustin closes an account, that account pays no fee. A second account, the **sponsor**, pays every fee by signing an outer envelope, called a [fee bump](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions), around the account's own transaction.

A key that pays fees is a target. Without rules, anyone could ask it to pay for transactions that have nothing to do with closing an account, or drain it with thousands of tiny closes. This page lists the rules the sponsor of Dustin 0.2.0 applies before it signs anything, with their default values. It is written for readers who do not read code.

- The decision behind it is I2-04 in the [hub](instaward-2/README.md#decisions).
- The design record is [ADR-0008](adr/ADR-0008-split-signer-and-sponsor-policy.md).
- Testnet only.

> State on 2026-12-05: 0.2.0 is built on the release branch and not yet published. The rules and defaults below are the shared contract (`src/sponsor/protocol.ts`, and `DEFAULT_SPONSOR_LIMITS` in `src/sponsor/service.ts`). `dustin sponsor serve` sets the four numbers with `--max-base-fee`, `--max-fee-per-tx`, `--per-close-budget` and `--per-day-budget`; the window stays 24 hours.

## Three words first

- **Stroops.** Fees are paid in XLM and counted in stroops: 1 XLM = 10,000,000 stroops, so 10,000 stroops = 0.001 XLM.
- **The inner transaction.** This is the closing account's own transaction, signed with its own key, either in the user's wallet or by the CLI. The sponsor never holds that key.
- **The bid.** A fee bump states the highest fee it will pay, its bid. The network charges at most the bid, usually far less.
  - The policy counts bids, so what the sponsor really pays never exceeds the limits on this page.
  - Example: the three fee bumps of the first Instaward's recorded close were charged 1,500 stroops (0.00015 XLM) in all ([evidence](../evidence/README.md#the-transaction-chain-of-the-metric-close)).

## What the sponsor pays for

Only the steps of an account closing itself. The sponsor signs only when all three of these hold:

1. **It is a fee bump paid by this sponsor around another account's transaction.** The sponsor never pays for a transaction it is itself the source of.
2. **The account has already signed it with its own key** (proof of control). The sponsor pays for the account holder's own decision, never for a stranger's.
3. **Every operation acts for that account and has one of six shapes.** The names are the ones `GET /info` lists.

| Shape | In plain words |
|---|---|
| `cancel-offer` | Cancel one of the account's open offers on the exchange |
| `sell-balance-for-xlm` | Sell a leftover token balance for XLM, paid to the account itself |
| `return-or-send-balance` | Send a leftover token balance to another account: back to its issuer, to the destination of the close, or to any other account, under the pairing rule below |
| `remove-trustline` | Remove a trustline (the account's permission to hold a token), which frees its reserve |
| `remove-data-entry` | Delete a data entry stored on the account |
| `merge-account` | Merge the account: its remaining XLM goes to the destination, and the account no longer exists |

**The pairing rule.** A token balance may leave the account, sold or sent, only in a transaction that also removes that token's trustline, later in the same transaction. The payment may go to any account, so the sponsor does pay for moving a token, but once per trustline:

- **The balance leaves whole.** A trustline that still holds a balance cannot be removed, and a transaction succeeds or fails as a whole, so a payment of part of the balance fails together with the removal and no token moves (the failed transaction's fee is still charged, within the budgets).
- **It cannot be repeated for free.** After the removal, the account must add the trustline back, and receive the token again, before it can send it again; the sponsor refuses to pay for adding a trustline, so the account pays for that itself.
- **The budgets bound it,** as they bound every fee bump the sponsor signs.

**The expiry rule.** The account's transaction must say when it expires, and that time must be at most 24 hours (the budget window) after the moment the sponsor signs. A fee bump can be charged until its inner transaction expires, so this keeps every fee the sponsor may pay inside the window that counts it. Dustin's own transactions expire 120 seconds after the network's last ledger, and a signing bundle at most 24 hours after it is exported.

The transaction must also still be able to apply: its expiry time must not lie five minutes or more behind the sponsor's clock, and its earliest time (a lower time bound, when it has one) must not be after its expiry. A transaction that can never apply can never be charged, but its bid would still count against both budgets for 24 hours, so the sponsor refuses it. The five minutes are an allowance for a sponsor's clock that runs ahead of the network's: the page's demo sponsor runs on the visitor's computer, and a fresh transaction of Dustin's expires only two minutes after the network's last ledger.

**What it refuses.** Everything else. For example:

- a plain payment;
- creating an account or adding a trustline;
- changing the account's signers or settings;
- a transaction the account has not signed;
- a transaction that never expires, or expires more than 24 hours after the sponsor signs;
- a transaction that has already expired, or whose earliest time is after its expiry;
- any network but the testnet;
- any request past one of the caps or budgets below.

## The checks, in order

The sponsor runs these checks in this order and stops at the first one that fails. It signs nothing it refused, and it answers with a code that names the check.

| Row | Check | Signs only when | Default | Refusal |
|---|---|---|---|---|
| G-06 | Kill switch | the switch is off | off | `SPONSOR_DISABLED` (HTTP 503) |
| G-02 | Operation allow-list | the request is the fee bump of a close, as above, expires within the window and can still apply (the expiry rule) | the six shapes | `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list` (HTTP 403) |
| G-01 | Proof of control | the inner transaction carries a valid signature of its own account's key | | guard `proof-of-control` |
| G-03 | Fee cap | the bid per operation and the fee bump's total stay within the caps | 10,000 stroops (0.001 XLM) per operation; 1,000,000 stroops (0.1 XLM) per transaction | guard `fee-cap` |
| G-04 | Budget per close | the bids for this closing account over the last 24 hours stay within the budget | 2,000,000 stroops (0.2 XLM) | guard `per-close-budget` |
| G-05 | Budget per day | the bids for all accounts together over the last 24 hours stay within the budget | 100,000,000 stroops (10 XLM) | guard `per-day-budget` |
| G-07 | Audit log | the decision was recorded before the answer goes out; it refuses only when it cannot record one | | guard `audit-log` (HTTP 403) |

Each row is one row of the [test matrix](test-matrix.md) (G-01 to G-07).

**The limits in practice.**

- **The window rolls.** A bid counts for 24 hours (86,400 seconds) after the sponsor signs it, then drops out of both budgets.
- **Each fee bump bids one operation more than it carries.** A fee bump around n operations bids (n + 1) times its bid per operation; the extra one is for the fee bump itself.
- **A close costs very little.** The first Instaward's recorded close used three transactions of 9, 2 and 1 operations. At the cap it would bid at most 15 × 10,000 = 150,000 stroops (0.015 XLM). That is well within the budget per close.
- **The budgets count bids, not what the ledger charged.** A bid is the most the sponsor can be charged for a fee bump, so the budgets bound what it pays; but they fill much faster than its balance falls. While testnet fees surge, `close --sponsor-url` bids its cap, and so does the page: the lower of the sponsor's cap per operation and its cap per fee bump ÷ 101 (a transaction of up to 100 operations, plus the fee bump). In the [live run of 2026-12-05](../evidence/runs/20261205T112828Z-e6-sponsor-url/summary.md) that cap was 9,900 stroops per operation, the lower of the sponsor's `--max-base-fee` (10,000, the default) and its `--max-fee-per-tx` (1,000,000, the default) ÷ 101. The window counted 148,500 stroops for a close that the ledger charged 1,500. With the default budget per day of 100,000,000 stroops (10 XLM), that is about 670 such closes a day, whatever the ledger charged. An operator who expects more closes raises the budget per day (`--per-day-budget`) or lowers the fee cap (`--max-base-fee`, `--max-fee-per-tx`); a lower cap also means a bid that may be too low to get in while fees surge.
- **The limits must fit together.** The sponsor does not start with a cap per operation below 100 stroops (the network's minimum bid), a cap per fee bump below 200 stroops (the least a fee bump bids: one operation and the fee bump itself) or a budget per close above the budget per day (`CONFIG_INVALID`, naming the limit). `close --sponsor-url` plans for transactions of up to 100 operations, so it needs a cap per fee bump of at least 10,100 stroops (101 × 100); below that, or below 100 stroops per operation, the CLI refuses the sponsor before it plans (`CONFIG_INVALID`) and names the flag the sponsor's operator must raise. `dustin submit --sponsor-url` checks the same for the bundle's largest transaction.
- **Asking again costs nothing extra.** If the closing side asks again for the same step, for example after a timeout or with a higher bid, only the difference counts. The network can charge only one of the envelopes signed for the same sequence number of the account ([Stellar docs](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#validity-of-a-fee-bump-transaction)).
- **The closing side can check first.** It can read the sponsor's limits, and what its window has already spent, with `GET /info` before it bids.

## The kill switch

One switch stops all signing at once, before any other check. While it is on, every request is answered with `SPONSOR_DISABLED`, and `GET /info` says `"enabled": false`.

Turn it on when something looks wrong:

- a hash you do not recognise;
- the balance falling faster than the log explains;
- a key that may have leaked.

How to control it:

- **With `dustin sponsor serve`:** start it with `--kill-switch-file <file>`. While that file exists, every request is refused with `SPONSOR_DISABLED` and `GET /info` says `"enabled": false`; create the file (`touch <file>`) to switch the sponsor off and delete it to switch it back on, with no restart. A switch the server cannot check, for example in a directory it may not read, counts as on: the server says why once on standard error and refuses every request until it can check the file again.
- **When the sponsor runs inside your own code:** pass a `killSwitch` function; the service asks it before each request.

The runbook for using it is in the [custody design](sponsor-key-custody.md#6-the-kill-switch-runbook).

## The audit log

Every decision, signed or refused, is written down before the answer goes out. Each line records:

- when it happened, whether the request was signed or refused, and which check refused it and why;
- the sponsor;
- the hash of the fee bump and the hash of the inner transaction;
- the closing account, its sequence number and its operations;
- the bid;
- what the account and the window have spent so far.

It holds only public data, never a secret key.

**Why it matters.**

- **Every transaction the sponsor paid for has a line in the log.** If the ledger shows a transaction paid by the sponsor whose hash is not in the log, the key was used somewhere else.
- **The budgets survive a restart.** The log is read back when the sponsor starts again, and the signatures still inside the window count again. Every line must be a whole record: signed or refused, the sponsor's key, and for a signature its time, account, sequence number and bid. Any other line stops the start-up, naming the line, instead of being skipped, since it may be a signature whose bid would be left out of the budget. Only whole lines of another sponsor, and refusals, are skipped: they cost this sponsor nothing.

**It fails closed.** If the sponsor cannot write a line, for example because the disk is full, it does not answer with the signature it made: it withholds it, takes the bid back out of the budgets and refuses the request with the guard `audit-log`. The sponsor pays for nothing it has not recorded.

**Each line is written whole.** A write that the disk takes only in part is continued until the whole line is written, then flushed to disk. If a write or the flush fails, the file is cut back to where it was before that line, so the log never keeps part of a record; should even that fail, the next line still starts a line of its own, and the part left stops the next start-up, naming its line.

Where `dustin sponsor serve` writes it: in the file given with `--audit-log <file>`, one JSON line per decision, flushed to disk before the answer goes out and read back when the server starts. Without the flag the decisions go to standard error only, and the budgets start from zero at each start. The server also prints one line per decision on standard error, and one for each decision it could not write to the log, saying the signature was withheld.

## How a refusal looks

The CLI prints `dustin: SPONSOR_POLICY_REFUSED: <message>` with what to do next, and exits with code 3, or 5 if part of the close was already submitted. Over HTTP:

```text
HTTP 403  {"error": {"code": "SPONSOR_POLICY_REFUSED", "guard": "fee-cap", "message": "...", "remedy": "..."}}
HTTP 503  {"error": {"code": "SPONSOR_DISABLED", "message": "...", "remedy": "..."}}
HTTP 400  the body is not a sponsor request
```

The closing side shows a sponsor's own text (a refusal's message and remedy, the network passphrase of its info) with every control character replaced by `�` and at most 1,000 characters of it, so that no answer of a sponsor can move, clear or restyle the terminal that shows it.

What each code means and what to do about it is in [`errors.md`](errors.md#error-codes-dustinerrorcode).

## The protocol in a short box

```text
Sponsor protocol, version 1: JSON over HTTP (src/sponsor/protocol.ts)

GET  /info  -> {protocol: 1, sponsor, networkPassphrase, enabled, limits, allowedOperations, spentInWindowStroops}
POST /sign  {feeBumpXdr}
            -> 200 {signedFeeBumpXdr, hash, innerHash, feeStroops}
            -> 403 a check refused | 503 kill switch on | 400 not a request
               body {error: {code, message, guard?, remedy?}}

The sponsor signs; the page or the CLI submits the signed fee bump to the network.
dustin sponsor serve listens on 127.0.0.1 by default and answers browser pages only from the origins it is given.
```

## What this policy does not do

- **It does not submit anything.** The closing side posts the signed fee bump to Horizon (decision I2-03).
- **It never sees the closing account's secret key.** The account signs in its own wallet, or in the CLI.
- **It does not make a sponsor key safe on a server.** Custody with an HSM or a cloud KMS is a design, not built: [`sponsor-key-custody.md`](sponsor-key-custody.md).
- **It does not open the door to mainnet.** It refuses every network but the testnet (decision I2-09).

## Residual risks

These remain with the defaults above. Each has a defence, but none is closed by the policy alone.

- **Anyone who can reach `POST /sign` can fill the budgets with envelopes that never apply.** Two examples: a fee bump around the transaction of a fresh key that was never funded, and a re-wrapped copy of a transaction the ledger has already applied, still inside its time bounds (its signature is public on the ledger). The network refuses such a fee bump before it is included, so it costs the sponsor no XLM. But its bid counts in the budgets until it leaves the 24-hour window, and until then the sponsor refuses later closes, of that account (the budget per close) or of every account (the budget per day).
  - The defence is who can reach the sponsor: `dustin sponsor serve` listens on loopback by default, answers browser pages only from the origins given with `--allow-origin`, and should have an authenticating proxy in front of it whenever `--allow-remote` opens it to other machines.
  - A possible follow-up is to read the account's sequence number from the ledger before a bid is counted, so that a transaction that cannot apply is refused first.
- **One sponsor process per key and per audit log.** Two processes do not see each other's bids, so together they can sign up to twice the budgets, and nothing locks the log against a second writer.
- **The sponsor's own clock decides.** The window and the expiry rule follow the clock of the machine the sponsor runs on, while Dustin sets each transaction's expiry from the network's last ledger. Keep that clock synchronised (NTP):
  - a clock ahead of the network by more than about seven minutes (the two minutes of a fresh transaction of Dustin's, plus the five-minute allowance) refuses Dustin's fresh transactions as already expired; the page's demo sponsor runs on the visitor's clock, so the same holds for the visitor's computer;
  - a clock ahead by S seconds lets a bid leave the window up to S seconds before its envelope expires, so the budgets no longer count it while it may still be charged.
- **The audit log only grows.** It gains one line per request, refusals included, so a sponsor that is reachable by many should watch its size. Lines older than the window may be moved to an archive while the server is stopped: a start-up counts only the signatures inside the window. Keep the archive, since it is the record of what the key paid for.

## See also

- [The hub of the second Instaward](instaward-2/README.md), decisions I2-03 to I2-06
- [`errors.md`](errors.md)
- [ADR-0008](adr/ADR-0008-split-signer-and-sponsor-policy.md), the split signer and the sponsor policy
- [The pilot guide](pilot/README.md), to run a sponsor with your own key
