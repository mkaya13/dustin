# Pilot guide: close messy testnet accounts with your own sponsor

This guide is for a developer who is not the builder (the pilot developer). You will:

1. build a messy testnet account in one command;
2. run a fee sponsor with **your own** key;
3. close the account, from the CLI or from the hosted page with a wallet;
4. check on the explorer that **your** sponsor paid every fee;
5. send back the [feedback form](feedback-form.md).

The SOW aims for 10 accounts, so steps 1, 4 and 5 can be repeated as often as you like. When something goes wrong, see [`support.md`](support.md).

Everything here happens on the Stellar **testnet**. Never use a mainnet key anywhere in this guide. Everything you create disappears at the testnet reset of **2026-12-16** ([Stellar networks](https://developers.stellar.org/docs/networks)).

> **State on 2026-12-14.** Every step needs 0.2.0: `dustin sponsor serve`, `--sponsor-url`, the signing bundle (story E6-S3) and the page's execute panel (E6-S4). 0.2.0 is on npm since 2026-12-14 ([npm](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0)), so `npx @mkaya13/stellar-dustin@0.2.0` works as written; the tarball instructions below are kept for the record of the first pilot, which ran before the publish. The page's execute panel is live on <https://dustin-pebk.onrender.com>. The first pilot ran this guide on 2026-12-10 ([its feedback](../../evidence/pilot/feedback-log.md)); the fixes it led to are in this version.

## Before you start

- **Node.js 22.12 or newer**, with npm.
- **Dustin 0.2.0.** In the commands below, `dustin` means `npx @mkaya13/stellar-dustin@0.2.0`; with the alias below you can type `dustin` directly. Until 0.2.0 is on npm, the builder gives you a release candidate in one of two ways, and says which:
  - a tarball built from the public repository's `dev` branch: `git clone https://github.com/mkaya13/dustin.git`, then `npm ci` and `npm pack` in it, and the file `mkaya13-stellar-dustin-0.2.0.tgz` copied into your working directory. From that directory: `alias dustin="npx --yes --package $PWD/mkaya13-stellar-dustin-0.2.0.tgz dustin"`. Give the absolute path, as here: with a relative one (`./...`), npm looks for the file in the nearest parent directory that holds a `package.json` or a `node_modules`, and fails with `ENOENT` when there is one;
  - or a release candidate on npm under the dist-tag `next` ([release runbook](../runbooks/release-0.2.0.md)), only if the builder has published one: `npm view @mkaya13/stellar-dustin dist-tags` lists it. Then `alias dustin='npx --yes @mkaya13/stellar-dustin@next'`.

  Once 0.2.0 is published:

  ```bash
  alias dustin='npx --yes @mkaya13/stellar-dustin@0.2.0'
  ```

- **A new, empty working directory, outside any git repository.** The fixture writes secret keys under `.fixture/` in it.
- **Internet access** to the testnet Horizon (<https://horizon-testnet.stellar.org>) and to Friendbot.
- **For the page path:** a desktop browser with Varial (formerly Freighter, [Stellar docs](https://developers.stellar.org/docs/build/guides/freighter)) or another wallet the page offers, set to **Testnet**. Use a separate browser profile with a new, throwaway wallet.
- **To make your sponsor key, one of:** the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/stellar-cli), or [Stellar Lab](https://lab.stellar.org) in a browser.

## 1. Build a messy testnet account (one command)

```bash
dustin fixture create --profile messy
```

Use `dustin`, the 0.2.0 of the alias above: `npx @mkaya13/stellar-dustin` without a version runs the latest on npm, which is 0.1.0 until 0.2.0 is published.

This funds a set of accounts from Friendbot and builds the fixture: an account with zero spendable XLM, four trustlines with dust (one of them sponsored), two open offers and a data entry. It also creates a destination, an issuer, a market maker, a reserve sponsor, and the fixture's own fee sponsor, which pays only for building the fixture. Then it checks the result.

What it prints:

- `Fixture <id> (profile messy) on testnet`;
- the account, the destination, the fixture's fee sponsor and an explorer link;
- the line `balance ... XLM = minimum ..., spendable 0.0000000`;
- the paths of two files:
  - `.fixture/<id>/manifest.json`, which is public;
  - `.fixture/<id>/keys.json`, which holds the secret keys (mode 600). **Never commit or share this file.**

Keep two addresses for the next steps, the account and the destination. You can read them back at any time:

```bash
node -p "require('./.fixture/<id>/manifest.json').accounts.fixture"       # the account to close
node -p "require('./.fixture/<id>/manifest.json').accounts.destination"   # where its XLM goes
dustin fixture verify .fixture/<id>/manifest.json                         # re-check the account, read-only
```

The fixture's own fee sponsor is **not** your sponsor. A close paid by it does not count for the pilot.

## 2. Make your own sponsor key, funded by Friendbot

**With the Stellar CLI:**

```bash
stellar keys generate pilot-sponsor --network testnet --fund   # a new key, funded by Friendbot
stellar keys public-key pilot-sponsor                          # your sponsor's G... address (older versions: stellar keys address)
```

The secret stays in the Stellar CLI's key store. You read it into the sponsor's environment in step 3.

**With Stellar Lab:** choose Testnet, then in the Account section generate a keypair and fund it with Friendbot ([Lab's account guide](https://developers.stellar.org/docs/tools/lab/account)). Keep the secret in a password manager, not in a file in your working directory.

**Check that it is funded:** open `https://stellar.expert/explorer/testnet/account/<your sponsor's G... address>`, or read its balance from `https://horizon-testnet.stellar.org/accounts/<your sponsor's G... address>`. Friendbot gives 10,000 testnet XLM; ten closes cost a tiny fraction of that ([the policy](../sponsor-policy.md#the-checks-in-order)).

## 3. Run your sponsor: `dustin sponsor serve`

In a first terminal:

```bash
export DUSTIN_SPONSOR_SECRET="$(stellar keys secret pilot-sponsor)"   # your sponsor's secret, never on the command line
dustin sponsor serve --allow-origin https://dustin-pebk.onrender.com --audit-log sponsor-audit.jsonl --kill-switch-file sponsor-off
```

- **What it prints when it starts** (your sponsor's address in place of `G<SPONSOR>`):

  ```text
  Dustin sponsor server  (testnet only; Ctrl-C stops it)
    listening    http://127.0.0.1:8787   GET /info, POST /sign
    sponsor      G<SPONSOR>
                 the secret key in DUSTIN_SPONSOR_SECRET (from the environment); the key never leaves this process
    limits       at most 10,000 stroops per operation and 1,000,000 stroops (0.1000000 XLM) per fee bump
                 2,000,000 stroops (0.2000000 XLM) per closing account, 100,000,000 stroops (10.0000000 XLM) in all, per 24 hours
    spent        0 stroops in the current window
    pages        https://dustin-pebk.onrender.com
    audit log    sponsor-audit.jsonl (0 earlier records read back)
    kill switch  sponsor-off: while this file exists every request is refused (SPONSOR_DISABLED)
    signs        cancel-offer, sell-balance-for-xlm, return-or-send-balance, remove-trustline, remove-data-entry, merge-account
  ```

  After that, it prints one line per decision, signed or refused, on standard error.
- **Where it listens:** on your machine only (127.0.0.1), port 8787. If another program holds that port, add `--port 8788` (or `--port 0` for any free one) and use the address it prints in place of `http://127.0.0.1:8787` below.
- **The page:** it answers browser pages only from the exact origins you allow with `--allow-origin`, as above for the hosted page (step 4b). Repeat the flag for another origin. The CLI path needs none.
- **The kill switch:** while the file named by `--kill-switch-file` exists, every request is refused with `SPONSOR_DISABLED`. `touch sponsor-off` switches the sponsor off, `rm sponsor-off` switches it back on, with no restart. A path the server cannot check counts as switched off too.
- **The audit log:** `--audit-log` appends one JSON line per decision, written to disk before the answer goes out, and reads the file back when the server starts, so the budgets survive a restart. Keep the file: it lists every hash your sponsor signed. Without the flag, the decisions go to standard error only and the budgets start from zero at each start.
- **Its rules:** the policy's defaults. At most 0.1 XLM per transaction, 0.2 XLM per closing account and 10 XLM in all per 24 hours ([sponsor policy](../sponsor-policy.md)).
- **Keep it running** for the whole session; Ctrl-C stops it.

Check that it answers, from a second terminal:

```bash
curl -s http://127.0.0.1:8787/info
```

You should see `"protocol": 1`, `"sponsor"` equal to **your** sponsor's address, the testnet passphrase (`Test SDF Network ; September 2015`), `"enabled": true`, the limits and the six allowed shapes. If `sponsor` is another address, stop: the wrong key is loaded.

Use `export` in each terminal as shown, not a `.env` file, so that each process reads only its own key.

## 4a. Close from the CLI, with your sponsor paying

In the second terminal, in the same working directory:

```bash
export DUSTIN_ACCOUNT_SECRET="$(node -p "require('./.fixture/<id>/keys.json').secrets.fixture")"   # the account's own key, not printed
dustin close <account> --to <destination> --execute --sponsor-url http://127.0.0.1:8787 --report close-<id>.json
```

What happens:

1. The CLI prints the fresh plan: every step with its reason.
2. It asks you to type the last four characters of the destination.
3. The account's key signs each transaction on your machine, and your sponsor process signs each fee bump under its policy.
4. The CLI submits them in order and prints the receipt with every hash. `close-<id>.json` keeps the full report.

- With `--sponsor-url`, the CLI reads only `DUSTIN_ACCOUNT_SECRET`, plans with the server's sponsor as the fee payer and bids within its limits.
- Do not set `DUSTIN_SPONSOR_SECRET` in this terminal: the sponsor is the process at the URL.

**Another way:** sign with a tool of your own, such as a hardware wallet's tool, Stellar Lab or the Stellar CLI.

1. `dustin close <account> --to <destination> --export-unsigned bundle.json` writes the unsigned transactions. It reads no secret. They stay valid for one hour by the ledger's clock (`--valid-for`, up to 86,400 seconds).
2. Sign each transaction's `xdr` with the account's key, on the testnet, and put the signed envelope in the same transaction's `signedXdr`, changing nothing else. With the Stellar CLI, the key in an environment variable rather than on the command line:

   ```bash
   export STELLAR_SIGN_WITH_KEY="$(node -p "require('./.fixture/<id>/keys.json').secrets.fixture")"
   node -e '
   const fs = require("fs"), { execFileSync } = require("child_process");
   const bundle = JSON.parse(fs.readFileSync("bundle.json", "utf8"));
   for (const tx of bundle.transactions)
     tx.signedXdr = execFileSync("stellar", ["tx", "sign", "--network", "testnet"], { input: tx.xdr }).toString().trim();
   fs.writeFileSync("bundle.json", JSON.stringify(bundle, null, 2) + "\n");'
   unset STELLAR_SIGN_WITH_KEY
   ```

3. `dustin submit bundle.json --sponsor-url http://127.0.0.1:8787` checks each signed transaction against the bundle and the account, wraps each in your sponsor's fee bump and submits them in order. Run again after a stop, it continues where it stopped.

## 4b. Close from the hosted page, with a wallet

1. In a throwaway browser profile, create a new wallet in Varial (or another wallet the page offers), switch it to **Testnet**, and import the fixture account's secret key. `node -p "require('./.fixture/<id>/keys.json').secrets.fixture"` prints it. Clear the terminal afterwards. This key is a testnet key that is about to be merged away. Never import a key that holds anything real.
2. Start your sponsor allowing the page's origin (step 3).
3. Open <https://dustin-pebk.onrender.com>, enter the account and the destination, press Plan and read the plan.
4. Under the plan, press **Close this account from your wallet**. In **1. A fee sponsor**, choose **Your sponsor process.**, keep `http://127.0.0.1:8787` in **Sponsor process URL** (or the address your sponsor printed) and press **Connect to the sponsor process**. The panel shows your sponsor's address, whether it is on, and its limits; check that the address is yours.
   - Chrome 142 and later ask whether the page may reach apps on your device ([Local Network Access](https://developer.chrome.com/blog/local-network-access)): allow it for this page.
   - If your browser blocks the request outright, use the CLI path instead ([`support.md`](support.md)).
5. In **2. The wallet that holds the account**, press **Connect Varial (formerly Freighter)**, or your wallet's button. The page checks that the wallet holds the planned account and is set to the testnet.
6. In **3. Confirm and close**, type the last 4 characters of the destination and press **Close the account**. Approve each transaction when the wallet asks: one prompt per transaction, three for a messy fixture.
   - Varial 5.53.1 may first show **INSUFFICIENT FUNDS FOR FEE** ("Your available XLM balance is not enough to pay for the transaction fee") with one button, **Got it**. The account has no spendable XLM, and it does not need any: its own fee is 0, and your sponsor pays the fee bump. Press **Got it**; the signing window that follows shows **Fee 0 XLM** on **Test Net**, and **Confirm** signs. In the run of 2026-12-10 the warning came before the first two transactions and not before the merge ([the run](../../evidence/runs/20261210T193210Z-e6-wallet-close/summary.md)).
   - The page shows each hash as it lands; **Stop the close** stops at the next safe point.
7. Keep the receipt: the page stores nothing, so it is gone once you leave. Under **Receipt**, open **Report JSON** and copy it into a file such as `close-<id>.json`; **As the CLI prints it** holds the same receipt as text.

## 5. Check on the explorer that your sponsor paid

For each hash of the receipt:

```bash
curl -s https://horizon-testnet.stellar.org/transactions/<hash> | grep -E '"(successful|fee_account|source_account|fee_charged)"'
```

You should see:

- `"successful": true`;
- `"fee_account"`: **your sponsor's address**;
- `"source_account"`: the account you closed;
- `"fee_charged"`: what your sponsor paid for that transaction, in stroops.

The same transaction on the explorer: `https://stellar.expert/explorer/testnet/tx/<hash>`.

Then check two more things:

- The closed account is gone: `curl -s -o /dev/null -w "%{http_code}\n" https://horizon-testnet.stellar.org/accounts/<account>` prints `404`.
- Your sponsor's XLM balance went down by the sum of the `fee_charged` values. In its audit log, every hash has a `signed` line.

If `fee_account` is the fixture's own fee sponsor (`accounts.sponsor` in the manifest) and not yours, the close ran with the fixture's key. It does not count for the pilot: build a new fixture and close it through your sponsor.

## 6. What to send back

- **The [feedback form](feedback-form.md),** filled in.
- **For each account you closed:**
  - the account and destination addresses;
  - the hashes, or the `close-<id>.json` report;
  - your sponsor's address;
  - the lines of your sponsor's audit log for it.

  All of this is public data.
- **For anything that went wrong:** the command, its output with `--verbose` (secrets are redacted), and the exit code.
- **Never send** `keys.json`, a `.env` file, or any secret key (S...). If you sent one by mistake, say so: on testnet the fix is a new key.

Send it to the builder on the channel you were invited through; no address is published here. Your name and your team's name stay out of the repository. The builder copies a summary without names into the [feedback log](../../evidence/pilot/feedback-log.md), only with your consent (the last question of the form). The addresses and hashes of your closes go into the [pilot's evidence](../../evidence/pilot/README.md), because they are what the chapter lead checks on the explorer.
