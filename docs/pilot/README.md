# Pilot guide: close messy testnet accounts with your own sponsor

This guide is for a developer who is not the builder (the pilot developer). You will:

1. build a messy testnet account in one command;
2. run a fee sponsor with **your own** key;
3. close the account, from the CLI or from the hosted page with a wallet;
4. check on the explorer that **your** sponsor paid every fee;
5. send back the [feedback form](feedback-form.md).

The SOW aims for 10 accounts, so steps 1, 4 and 5 can be repeated as often as you like. When something goes wrong, see [`support.md`](support.md).

Everything here happens on the Stellar **testnet**. Never use a mainnet key anywhere in this guide. Everything you create disappears at the testnet reset of **2026-12-16** ([Stellar networks](https://developers.stellar.org/docs/networks)).

> **State on 2026-12-05.** Step 1 works today with the published 0.1.0. Steps 2 to 4 need 0.2.0, which is being built and is not on npm yet. The commands marked *not final* are still being built: `dustin sponsor serve` and `--sponsor-url` in story E6-S3, the page's execute panel in story E6-S4. Check `--help` for the shipped flags before you start; the builder updates this guide when they land.

## Before you start

- **Node.js 22.12 or newer**, with npm.
- **Dustin 0.2.0.** In the commands below, `dustin` means `npx @mkaya13/stellar-dustin@0.2.0`; with the alias below you can type `dustin` directly. Until 0.2.0 is on npm: `<pending: how the pilot developer gets the 0.2.0 release candidate>`.

  ```bash
  alias dustin='npx --yes @mkaya13/stellar-dustin@0.2.0'
  ```

- **A new, empty working directory, outside any git repository.** The fixture writes secret keys under `.fixture/` in it.
- **Internet access** to the testnet Horizon (<https://horizon-testnet.stellar.org>) and to Friendbot.
- **For the page path:** a desktop browser with Varial (formerly Freighter, [Stellar docs](https://developers.stellar.org/docs/build/guides/freighter)) or another wallet the page offers, set to **Testnet**. Use a separate browser profile with a new, throwaway wallet.
- **To make your sponsor key, one of:** the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/stellar-cli), or [Stellar Lab](https://lab.stellar.org) in a browser.

## 1. Build a messy testnet account (one command)

```bash
npx @mkaya13/stellar-dustin fixture create --profile messy
```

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
npx @mkaya13/stellar-dustin fixture verify .fixture/<id>/manifest.json    # re-check the account, read-only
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

## 3. Run your sponsor: `dustin sponsor serve` (not final)

In a first terminal:

```bash
export DUSTIN_SPONSOR_SECRET="$(stellar keys secret pilot-sponsor)"   # your sponsor's secret, never on the command line
dustin sponsor serve                                                   # not final: check dustin sponsor serve --help
```

- **What it prints when it starts:** `<pending: the start-up lines of dustin sponsor serve (story E6-S3)>`.
- **Where it listens:** on your machine only (127.0.0.1). The examples below use `http://127.0.0.1:8787`; use the address it prints.
- **The page:** it answers browser pages only from the origins you allow. For the page path (step 4b), allow `https://dustin-pebk.onrender.com`: `<pending: the flag of dustin sponsor serve that allows an origin (story E6-S3)>`.
- **The kill switch and the audit log:** `<pending: how dustin sponsor serve sets them (story E6-S3)>`.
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

- `--sponsor-url` is the contract name of the flag (story E6-S3); its details are *not final*.
- Do not set `DUSTIN_SPONSOR_SECRET` in this terminal: the sponsor is the process at the URL.

**Another way (not final):** sign with a tool of your own, such as a hardware wallet's tool, Stellar Lab or the Stellar CLI.

1. `dustin close <account> --to <destination> --export-unsigned bundle.json` writes the unsigned transactions.
2. You sign each one with your tool.
3. `dustin submit bundle.json --sponsor-url http://127.0.0.1:8787` wraps each in your sponsor's fee bump and submits them in order.

See `dustin submit --help` for how the signed transactions go back into the bundle.

## 4b. Close from the hosted page, with a wallet (not final)

1. In a throwaway browser profile, create a new wallet in Varial (or another wallet the page offers), switch it to **Testnet**, and import the fixture account's secret key. `node -p "require('./.fixture/<id>/keys.json').secrets.fixture"` prints it. Clear the terminal afterwards. This key is a testnet key that is about to be merged away. Never import a key that holds anything real.
2. Start your sponsor allowing the page's origin (step 3).
3. Open <https://dustin-pebk.onrender.com>, enter the account and the destination, press Plan and read the plan.
4. In the execute panel, choose your own sponsor process and enter `http://127.0.0.1:8787`. The panel's wording is `<pending: the labels of the page's execute panel (story E6-S4)>`.
   - Chrome 142 and later ask whether the page may reach apps on your device ([Local Network Access](https://developer.chrome.com/blog/local-network-access)): allow it for this page.
   - If your browser blocks the request outright, use the CLI path instead ([`support.md`](support.md)).
5. Connect the wallet and approve each transaction when it asks: one prompt per transaction, three for a messy fixture. The page shows each hash as it lands.
6. Keep the hashes. The page's receipt: `<pending: how the page keeps or exports its receipt (story E6-S4)>`.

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
