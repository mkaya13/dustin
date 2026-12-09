# Supporting a pilot

How the builder supports a pilot developer through the [pilot guide](README.md), and what to do about the failures they are most likely to meet. The error and stop codes are explained in full in [`errors.md`](../errors.md).

## On call

| Item | Value |
|---|---|
| Pilot window | `<pending: the pilot window's dates (SOW week 4)>` |
| Hours when the builder answers | `<pending: the hours, with their time zone>` |
| Answer within | `<pending: the response time the builder commits to>` |
| Channel | The one the pilot developer was invited through. No address is published in the repository |
| Last day | Before the testnet reset of 2026-12-16 17:00 UTC: every account and hash is gone after it |

## Before the pilot

- Send the guide and the [feedback form](feedback-form.md), and say which Dustin version to use: 0.2.0 from npm once it is published, and until then the tarball made with `npm pack` from the release branch ([pilot guide](README.md#before-you-start)).
- Offer a short call to start, and check the prerequisites together:
  - Node 22.12 or newer;
  - a new, empty working directory outside any git repository;
  - for the page path, a separate browser profile with a throwaway testnet wallet.
- Agree what is published: a summary without names, and the public addresses and hashes of the closes (section F of the form).

## During the pilot

- **Ask for:**
  - the exact command;
  - its output with `--verbose` (secrets are redacted);
  - the exit code;
  - the `--report` file, or the page's hashes;
  - the sponsor's audit log lines.

  All of this is public data.
- **Never ask for a secret,** and never accept one. If a secret is sent by mistake, say that it is burned:
  - on testnet, make a new sponsor key (guide, step 2) or build a new fixture;
  - delete the message where you can.
- **Reproduce when you can.** Run the same command on a fixture of your own before you suggest a fix.
- **Log every question and fix** for the feedback log: what was hit, at which step, and what changed in the guide. No names.

## Common failures and fixes

| What the pilot developer sees | Likely cause | Fix |
|---|---|---|
| `FRIENDBOT_FAILED` while building the fixture | Friendbot is rate-limited or down | Wait a minute, then run `fixture create` again. A new run builds a new fixture. |
| `HORIZON_UNAVAILABLE`, exit 6 | The testnet Horizon cannot be reached | Check the connection and <https://horizon-testnet.stellar.org>, then run the same command again. |
| `SPONSOR_UNREACHABLE` | `dustin sponsor serve` is not running, the URL or port is wrong, or (from the page) the page's origin is not allowed | Start it. Check `curl -s http://127.0.0.1:8787/info` from the same machine. Allow `https://dustin-pebk.onrender.com` as an origin (guide, step 3). |
| The page cannot reach the local sponsor, with no Dustin code shown | The browser blocked a public page from calling your machine. Chrome 142 and later ask first ([Local Network Access](https://developer.chrome.com/blog/local-network-access), [MDN](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Local_network_access)); other browsers may refuse an https page's request to an http address | Allow the prompt, or re-allow it in the site's settings. Otherwise, close from the CLI (guide, step 4a). |
| `/info` names another `sponsor` | The process runs with another key, for example the fixture's own fee sponsor | Stop it, export the pilot's own key (guide, step 3) and start it again. |
| `SPONSOR_POLICY_REFUSED`, guard `fee-cap` | The bid per operation or per transaction is above the caps, for example during testnet surge pricing | Wait for fees to fall, or bid within the cap with `--base-fee` (CLI). The sponsor's operator can raise a cap when restarting `dustin sponsor serve`: `--max-base-fee <stroops>` and `--max-fee-per-tx <stroops>` (the budgets: `--per-close-budget` and `--per-day-budget`). |
| `SPONSOR_POLICY_REFUSED`, guard `per-close-budget` or `per-day-budget` | Too many bids for this account, or for all accounts, in the last 24 hours | Wait for the 24-hour window to move on (`GET /info` shows what it has spent), or raise the budget deliberately. |
| `SPONSOR_POLICY_REFUSED`, guard `proof-of-control` | The inner transaction is not signed by the closing account's key: the wallet holds another account, or a bundle was signed with the wrong key | Select the fixture account in the wallet, or sign with `secrets.fixture`. |
| `SPONSOR_POLICY_REFUSED`, guard `operation-allow-list` | The request is not a fee bump of a Dustin close, for example a transaction built by other code | Close with the plan Dustin builds. If it was Dustin's own plan, this is a bug: send the report. |
| `SPONSOR_DISABLED` | The sponsor's kill switch is on | Switch it off when it is safe ([the runbook](../sponsor-key-custody.md#6-the-kill-switch-runbook)), or try again later. |
| `WALLET_REJECTED` | Reject was pressed in the wallet, or its window was closed | Run the close again and approve each transaction. What already applied is in the receipt. |
| `WALLET_ERROR` | The wallet is locked, not installed, set to another network, or answered with an error | Unlock it, set it to Testnet, check that it holds the fixture account, then run again. |
| `WALLET_SIGNATURE_INVALID` | The wallet signed with another account, or returned another transaction | Select the fixture account in the wallet; use a wallet that signs the transaction as it is. |
| `WRONG_SIGNER`, exit 2 | `DUSTIN_ACCOUNT_SECRET` belongs to another account, for example the fixture's sponsor instead of `secrets.fixture` | Export `secrets.fixture` (guide, step 4a). |
| `MISSING_ACCOUNT_SECRET`, exit 2 | The variable is not set in this terminal | Export it in the terminal that runs the close. |
| `CONFIRMATION_DECLINED`, exit 3 | The typed confirmation did not match: the last four characters of the **destination** | Type them again, exactly as printed. |
| `PLAN_CHANGED` or `XLM_TO_DESTINATION_FELL`, exit 3 | The account changed between the plan and the close, or the sale's quote fell | Run the close again: it plans again from the ledger. |
| `BUNDLE_STALE` | The account's sequence number moved on, or the bundle's time bounds passed | Export a new bundle, sign it and submit that one. |
| Exit 5 | The run stopped after something was submitted | Run the same command again: it continues from the ledger. The report lists what applied. |
| Horizon shows the fixture's own sponsor as `fee_account` | The close ran with the fixture's sponsor key, not through `--sponsor-url` | This close does not count for the pilot. Build a new fixture and close it through the pilot's sponsor. |
| The explorer page is slow or behind | The explorer is a third-party site | Use Horizon's JSON (guide, step 5), which is the check of record. |

A failure that looks like a bug (`UNEXPECTED_ERROR`, a refusal of Dustin's own plan, a wrong receipt) goes to an issue on the [public repository](https://github.com/mkaya13/dustin), with the report and the `--verbose` output. It never carries a secret or a name.

## After each pilot session

- **Add the session to the [feedback log](../../evidence/pilot/feedback-log.md)** as a summary without names, and only with the pilot developer's consent.
- **Record the closes in the [pilot's evidence](../../evidence/pilot/README.md):** the accounts, the hashes, and the pilot's sponsor as `fee_account`. Also commit Horizon's records of the closes, because the testnet reset deletes them.
- **Fix the guide or the integration notes** where the pilot developer got stuck, and note the change in the feedback log's "What changed" column.
