# Dustin

[![CI](https://github.com/mkaya13/dustin/actions/workflows/ci.yml/badge.svg)](https://github.com/mkaya13/dustin/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/%40mkaya13%2Fstellar-dustin.svg)](https://www.npmjs.com/package/@mkaya13/stellar-dustin) ![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg) ![Network: testnet only](https://img.shields.io/badge/network-testnet%20only-orange.svg)

**Links:** [npm package](https://www.npmjs.com/package/@mkaya13/stellar-dustin) · [Web page](https://dustin-pebk.onrender.com/) (plan in the browser, then close from your wallet) · [Demo video](https://www.youtube.com/watch?v=JoTat4bXGR0) (the CLI, 60 s, YouTube) · [Wallet-close video](https://www.youtube.com/watch?v=fs1WzzXedf8) (the browser, 60 s, YouTube) · [Releases](https://github.com/mkaya13/dustin/releases) · [X](https://x.com/dustin_stellar) · [Issues](https://github.com/mkaya13/dustin/issues)

Dustin closes messy Stellar testnet accounts: it cancels offers, disposes of leftover balances, removes trustlines and data entries, and merges the account into a destination you choose. Every transaction is fee-bumped by a sponsor, so an account holding zero spendable XLM, which cannot pay for its own teardown, can still be closed. `planClose()` shows the whole ordered plan before anything is signed, so a wallet can offer account closure without sending its users to a web form.

The gap: the existing StellarExpert Account Demolisher sources and pays every transaction from the account being closed and has no fee-bump or sponsored-reserve handling ([client source](https://github.com/stellar-expert/stellar-expert-explorer/blob/master/business-logic/demolisher/demolisher-tx-builder.js)), so an account at its minimum reserve cannot even start. The other tools, and how Dustin differs from each, are summarised [below](#how-dustin-differs-from-the-other-account-closers) and detailed in the [write-up](docs/write-up.md) (section 9, prior art).

> **Status, 2026-12-14: version 0.2.0 published.** The second Instaward ([hub](docs/instaward-2/README.md)) adds wallet signing (a SEP-43 wallet signs each transaction and a policy-guarded sponsor pays: `walletSigner()`, `dustin sponsor serve`, `close --sponsor-url`, the unsigned-XDR export and `dustin submit`), the sponsor's limits ([one-page policy](docs/sponsor-policy.md)) and the page's close with a wallet. 0.2.0 is on npm with provenance ([npm](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0), [CHANGELOG](CHANGELOG.md)), published from the tag `v0.2.0` by the release workflow ([runbook](docs/runbooks/release-0.2.0.md)). The second Instaward's evidence: [evidence/instaward-2/](evidence/instaward-2/README.md).
>
> **The first Instaward: version 0.1.0.** The package is `@mkaya13/stellar-dustin` (command `dustin`); 0.1.0 was published to npm on 2026-10-12 ([npm](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.1.0), `npm install @mkaya13/stellar-dustin`) from the commit tagged `v0.1.0`; installing from source (below) is the alternative. Built during a 30-day Stellar Instaward sprint (2026-09-22 to 2026-10-22). The SOW's success metric was met on 2026-09-28 and recorded again on the 0.1.0 code on 2026-09-29: a zero-spendable messy account closed on testnet with every fee paid by a sponsor ([evidence package](evidence/README.md)). The 60-second video was produced on 2026-09-29 and again on 2026-09-30, with StellarExpert's pages, and waits for the builder's approval and hosting. The existing tool was recorded on the baseline recipe on 2026-10-12: with zero spendable XLM it stopped at its first transaction, with 1 XLM spendable it closed the account ([evidence/baseline/](evidence/baseline/README.md)). Testnet only.

## Demo

The 60-second video of a full close from the CLI, with a voice-over: [dustin-demo-first-sow.mp4](https://github.com/mkaya13/dustin/releases/download/v0.1.0/dustin-demo-first-sow.mp4), an asset of the [v0.1.0 release](https://github.com/mkaya13/dustin/releases/tag/v0.1.0) (published 2026-10-15), also on [YouTube](https://www.youtube.com/watch?v=JoTat4bXGR0); it was produced on 2026-10-11 from the script [docs/demo-video-script.md](docs/demo-video-script.md) on a fresh fixture, with the account's pages on StellarExpert before and after the close, and its record, with the terminal recordings, the captions and key frames, is [evidence/demo/](evidence/demo/README.md). The close, from the typed confirmation to the receipt:

![dustin close --execute: the typed confirmation, three sponsor-paid fee bumps, the receipt](evidence/demo/dustin-demo.gif)

Besides the video, the recorded CLI close on the 0.1.0 code, of 2026-09-29, can be checked in a browser (the links stop resolving at the testnet reset of 2026-12-16):

- the closed account: [explorer](https://stellar.expert/explorer/testnet/account/GCIVEA6YVJCSYE2Y7V2IUEYATOO36X7GQOAYNOI2MDNOW7HI4LPJVKZT), and [Horizon](https://horizon-testnet.stellar.org/accounts/GCIVEA6YVJCSYE2Y7V2IUEYATOO36X7GQOAYNOI2MDNOW7HI4LPJVKZT), which answers 404;
- its three fee-bump transactions, each paid by the sponsor: [cleanup](https://stellar.expert/explorer/testnet/tx/835457ceff4b0443ec52ebbb408edc8988627e5de8442d28dda85b3331b52a5b), [sale](https://stellar.expert/explorer/testnet/tx/c6c99beddca7685293bdb0e156e320cbb4189e4247e4451578b60e82ba76de61), [merge](https://stellar.expert/explorer/testnet/tx/dd56e18f152dc7f15ee370dce9b8ddae556e90f04dd1cd52fe3281df4bf118e2);
- the destination, which received 4.0000007 XLM: [explorer](https://stellar.expert/explorer/testnet/account/GBR43GJ2WAHU7FPEAYLNFR4WJUQMCJGOOS6ESF2O6ZBB6GVWL6FVS3OY).

The command's own output, with the receipt, is [`transcript.txt`](evidence/runs/20260929T111408Z-e4-cli/transcript.txt), and the plan it printed first is [`plan.txt`](evidence/runs/20260929T111408Z-e4-cli/plan.txt). The same close was first recorded on 2026-09-28, before the output was polished ([CLI](evidence/runs/20260928T112252Z-e3-cli/summary.md), [SDK](evidence/runs/20260928T112239Z-e3/summary.md)).

## How Dustin differs from the other account closers

Dustin is not the first tool that closes Stellar accounts. The others are websites with a server in the flow: the user pastes a key or connects a wallet, and the tool's backend builds the transactions, in two cases through a mediator account the tool controls. Dustin is a library and a CLI that run inside the integrator's own process, with no server, no API key and no mediator, so a wallet, an anchor or a custodian can close accounts for its users in its own code. The comparison below was verified from the tools' sources on 2026-09-25 ([competitive landscape](docs/analysis/competitive-landscape.md); the full account, with what to check for each claim, is the [write-up](docs/write-up.md), section 9); the projects named may have changed since.

| | [StellarExpert Account Demolisher](https://stellar.expert/demolisher/public/) | [LumenWipe](https://github.com/LumenWipe/lumenwipe) (SCF #44) | [Account Demolisher](https://communityfund.stellar.org/submissions/recqvIs2iRu34ESGo) (SCF #44) | Dustin |
|---|---|---|---|---|
| Form | Web form, secret key pasted; a private server co-signs the merge | Web app, hosted API, an SDK that is an HTTP client to that API | Web app with a mediator account; no library, no CLI | Library and CLI, in your process; no server, no mediator |
| Who pays the fees | The account being closed | The account, or the tool's own sponsor through a hosted endpoint (API key, capped fee) | The account; fee-bump envelopes are rejected | A sponsor key you hold, within a budget you set; every transaction is a fee bump |
| An account with zero spendable XLM | Cannot start ([recorded](evidence/baseline/README.md)) | In code since 2026-09-08, through the hosted sponsor | Not served | The primary case, [closed on testnet](evidence/README.md) |
| Preview before signing | None | A dry-run plan | A dry-run plan | `planClose()`: read-only, a reason and a fee estimate per step, a plan hash that execution refuses to deviate from |
| Sponsored trustlines | Not handled | Claimable-balance sponsorship handled; accounts that sponsor others blocked | Stops when the account sponsors anything | Unwound by the account alone; the reserve goes back to its sponsor |
| `ACCOUNT_MERGE_SEQNUM_TOO_FAR` | Not guarded | Mapped to "please retry" after the fact | Not guarded | Detected before the merge, with the unblocking ledger; the CLI waits |
| Public fixture, test matrix, baseline recording | No | Promised | Promised | [Fixture builder](docs/test-matrix.md), 32-row matrix, the existing tool [recorded on the same recipe](evidence/baseline/b03-comparison.md) |
| Soroban and DeFi positions | No | Yes | Yes | Detected and reported, out of scope by design |

What Dustin does not try to be: a third website for individuals, a DeFi position exiter, or a mediator service for exchange destinations. The retail case is served three times over; the layer under it, for integrators, was served zero times. An unfunded planner from the same SCF round, [scf-account-demolisher](https://github.com/bleu/scf-account-demolisher), is prior art for Dustin's planner; Dustin adds the execution, the sponsored close and the published evidence. The planner and the test matrix are offered to the funded projects as a shared layer; all three code bases are MIT or Apache 2.0.

## Install

Requires Node.js 22.12 or newer.

From npm:

```bash
npm install -g @mkaya13/stellar-dustin   # 0.1.0; puts `dustin` on your PATH
npx @mkaya13/stellar-dustin --help       # or run it without installing
```

Or install from source:

```bash
git clone https://github.com/mkaya13/dustin.git
cd dustin
npm ci
npm run build
node dist/cli/main.js --help   # the CLI, run from the clone
npm link                       # optional: puts `dustin` on your PATH (writes to npm's global prefix)
```

After a from-source install, `dustin` is not on your PATH until `npm link`; without it, write `node dist/cli/main.js` wherever this README writes `dustin`. The package name is `@mkaya13/stellar-dustin`; the bare npm name `dustin` belongs to an unrelated package, so do not run `npx dustin` unless `@mkaya13/stellar-dustin` is installed in that project.

## Quick start: CLI

```bash
# Read-only: prints the ordered close plan. Needs no secret.
dustin plan G<ACCOUNT> --to G<DESTINATION> --sponsor G<SPONSOR>

# Executes the plan after you type the last four characters of the destination.
dustin close G<ACCOUNT> --to G<DESTINATION> --execute
```

`dustin close --execute` needs two secret keys: `DUSTIN_ACCOUNT_SECRET`, the account being closed, and `DUSTIN_SPONSOR_SECRET`, a funded testnet account that pays every fee; with `--sponsor-url` it reads only the first, and `--export-unsigned` reads neither ([below](#sign-and-pay-elsewhere-a-sponsor-server-and-a-signing-bundle)). It reads them from the environment, else from a `.env` file in the working directory, else it asks for a missing one with a hidden prompt, but only when standard input and standard error are terminals and `--json` is not given (Ctrl-C or the end of input counts as missing: exit 2). A secret on the command line is refused. `.env` holds secrets: copy [`.env.example`](.env.example) to it and make it readable only by you (`chmod 600 .env`); it is gitignored. For a fixture built with `dustin fixture create` (section [Run the tests yourself](#run-the-tests-yourself)), the two secrets are `secrets.fixture` and `secrets.sponsor` in its `keys.json`, and this writes them to `.env` without printing them:

```bash
node -e 'const k = require("./.fixture/<id>/keys.json").secrets; require("fs").writeFileSync(".env", `DUSTIN_ACCOUNT_SECRET=${k.fixture}\nDUSTIN_SPONSOR_SECRET=${k.sponsor}\n`, { mode: 0o600 })'
```

- `dustin plan`, and `dustin close` without `--execute`, only read from Horizon; nothing is signed or submitted.
- `dustin close --execute` reads the account again, prints the fresh plan and a summary (the destination and what it receives, the sponsor and the most it can pay, the transactions), then asks for the last four characters of the destination. `--yes` skips the question for scripts. If the plan changed, or a quote got worse so the close would recover less than the summary said, it stops with exit code 3 and signs nothing.
- Each transaction prints its hash and explorer link as it is submitted, then its ledger and the fee charged to the sponsor. A merge held back by the sequence-number guard prints the start and the end of its wait.
- The receipt ends with Horizon's 404 for the account, what became of each leftover balance, each unclosable item with its reason and remedy, the reserves released to reserve sponsors as observed on Horizon, and the explorer and Horizon links of the account and the destination.
- Ctrl-C (or SIGTERM) is handled from the start of `close --execute`. Before anything is signed it ends the command with `INTERRUPTED` and exit 3, and a second one exits 3 at once. While the transactions run, it stops the close at the next safe point, checked right before every submission: nothing is posted after it, the receipt is printed and `--report` written, and a second one writes the latest report at once and exits 5. While the hidden prompt or the typed confirmation waits, Ctrl-C is the prompt's answer (a missing secret, exit 2, or not confirmed, exit 3). Running the same command again continues from the ledger; on an account that is already gone it records Horizon's 404, signs nothing and exits 3.

| Option of `dustin close` | Effect |
|---|---|
| `--to <G...>` | Destination of the merge (`--destination` is an alias). |
| `--execute` | Sign and submit after the typed confirmation; without it, `close` is a dry run. |
| `--yes` | Skip the typed confirmation; only with `--execute`. |
| `--partial` | Run everything that can run when an item cannot be disposed of; no merge (exit 4). |
| `--memo <text>` | Memo for a destination or issuer that requires one (SEP-29), at most 28 bytes. |
| `--prefer-destination` | Try the transfer to the destination before the return to the issuer. |
| `--sponsor <G...>` | The fee sponsor; with `--execute` it must own `DUSTIN_SPONSOR_SECRET`, or be the sponsor of the `--sponsor-url` server; with `--export-unsigned` the bundle names it, and `dustin submit` accepts no other. |
| `--base-fee <stroops>` | Bid per operation instead of the `fee_stats` estimate; with `--execute` also the highest bid. |
| `--json` | Machine mode: exactly one JSON document on standard output (the close report, or the plan when the run was refused before the executor started, or with `--export-unsigned` the signing bundle; [plan-schema.json](schemas/plan-schema.json), [receipt-schema.json](schemas/receipt-schema.json), both shipped in the package), and NDJSON only on standard error: one JSON object per line with a `type`, for the executor's events, `notice` and `error` ([integration notes](docs/integration-notes.md), section 7). If standard output is closed early, the document follows on standard error as one `document` line. It never asks anything: `--execute --json` without `--yes` exits 3 (`CONFIRMATION_REQUIRED`), and a missing secret exits 2. |
| `--report <file>` | With `--execute`, keep the close report (JSON, no secrets) in this file as the run goes. |
| `--sponsor-url <url>` | With `--execute`, the sponsor server that signs the fee bumps (`dustin sponsor serve`); `DUSTIN_SPONSOR_SECRET` is then not read. |
| `--export-unsigned <file>` | Write the plan's transactions, unsigned, to this file for a signer elsewhere; no secret is read and nothing is signed or submitted. Not with `--execute` or `--sponsor-url`. |
| `--valid-for <seconds>` | With `--export-unsigned`, how long the transactions stay valid by the ledger's clock: 60 to 86,400 seconds (default 3,600). |

`dustin plan` takes `--to`, `--sponsor`, `--prefer-destination`, `--memo`, `--base-fee` and `--json`. The global options are `--network testnet` (the only network accepted), `--verbose` (on an error, its stage, verdict, Horizon result codes, details and cause chain as well, with secrets redacted), `--no-color` (accepted for scripts; it changes nothing, since no colour is ever printed), `--help` and `--version`. The output is plain ASCII, and human text wraps at 120 columns. Every error prints its code, one sentence and what to do, a usage error too (`dustin: USAGE_ERROR: ...` after the command's help); [docs/errors.md](docs/errors.md) lists every code. `dustin fixture create --profile messy|edge` builds a fixture account on testnet and `dustin fixture verify <manifest>` checks it against Horizon (section [Run the tests yourself](#run-the-tests-yourself)).

### Sign and pay elsewhere: a sponsor server and a signing bundle

The account's key and the sponsor's key need not be in one process (decisions I2-05 and I2-08 of the [second Instaward](docs/instaward-2/README.md)):

```bash
# A sponsor server with the sponsor's key in DUSTIN_SPONSOR_SECRET, on 127.0.0.1:8787.
dustin sponsor serve --audit-log sponsor-audit.jsonl

# In another terminal: the close reads only DUSTIN_ACCOUNT_SECRET; the server signs each fee bump its policy allows.
dustin close G<ACCOUNT> --to G<DESTINATION> --execute --sponsor-url http://127.0.0.1:8787

# Or no secret on this machine at all: export the unsigned transactions, sign them elsewhere, submit them.
dustin close G<ACCOUNT> --to G<DESTINATION> --export-unsigned bundle.json
dustin submit bundle.json --sponsor-url http://127.0.0.1:8787
```

- `dustin sponsor serve` serves the sponsor protocol, `GET /info` and `POST /sign`, with the key in `DUSTIN_SPONSOR_SECRET` (the environment, `.env` or a hidden prompt; never the command line). It signs only the fee bumps of closes its policy allows, and refuses anything else with the reason ([sponsor policy](docs/sponsor-policy.md)). It listens on 127.0.0.1 unless `--host` names another address and `--allow-remote` is given; it answers a browser page only from an exact origin given with `--allow-origin` (repeat it for more), and while on loopback it refuses a request whose `Host` is not a loopback name. `--audit-log <file>` appends one JSON line per decision, written whole and on disk before the answer (a line it cannot write withholds the signature and is reported on standard error), and reads the file back at the start, so the budgets survive a restart; a line that is not a whole record stops the start, naming the line. While the file named by `--kill-switch-file` exists, every request is refused (`SPONSOR_DISABLED`); a path that cannot be checked counts as switched off too. `--max-base-fee`, `--max-fee-per-tx`, `--per-close-budget` and `--per-day-budget` set the limits, in stroops, and must fit together: at least 100 per operation and 200 per fee bump, and a per-close budget no larger than the per-day budget. It prints each decision on standard error, one line each, and runs until Ctrl-C (exit 0); requests in flight finish first. `dustin sponsor info <url>` prints what a sponsor server says about itself (`--json` for the JSON).
- `close --execute --sponsor-url <url>` asks the server for its sponsor and limits first: the plan's sponsor is the server's (a `--sponsor` that names another account is `WRONG_SIGNER`, exit 2), and its fee cap and budget are the server's, so the run never builds a fee bump the policy refuses for its fee. A sponsor that refuses, is switched off or cannot be reached stops the close: exit 3 when nothing was submitted, 5 otherwise; the same command continues it.
- `close --export-unsigned <file>` writes a signing bundle: JSON with each planned transaction unsigned (fee 0, consecutive sequence numbers, one time bound by the ledger's clock), its hash, and how to sign it. Sign each transaction's `xdr` with the account's key on the testnet, in the [Stellar Lab](https://lab.stellar.org/transaction/sign) or with the Stellar CLI (`stellar tx sign --network testnet --sign-with-ledger <xdr>`, or `--sign-with-key <identity>`; `stellar tx hash --network testnet <xdr>` prints the hash to compare), and put the signed envelope (base64 XDR) in the same transaction's `signedXdr`, changing nothing else.
- `dustin submit <bundle>` never reads the account's secret. It checks each signed transaction against the bundle (the same hash, a valid signature of the account) and against the account on the ledger, finds by its hash what applied already, shows what it will submit and asks the typed confirmation (`--yes` skips it; with `--json` it is required); then it wraps each transaction in the sponsor's fee bump, the server's with `--sponsor-url` or else `DUSTIN_SPONSOR_SECRET`'s, and submits them in order, stopping at the first failure. It judges the time bound again right before each fee bump is posted, and waits out a Horizon that is behind its own transactions; one that stays behind stops the run with `HORIZON_UNAVAILABLE`, and the same bundle can be submitted again. `--base-fee`, `--report <file>` and `--json` work as for `close`. Submitting the bundle again continues where it stopped, and a bundle the ledger already has in full needs no sponsor: no secret is read and no server is asked. A bundle the account has moved past, or whose time bound has passed, is `BUNDLE_STALE` (exit 3): export a new one.

## Quick start: SDK

Install the package and the Stellar JavaScript SDK it builds on. `@stellar/stellar-sdk` 17.1.0 comes with `@mkaya13/stellar-dustin` as its dependency, but install it yourself when your code imports it, so the import resolves with every package manager (pnpm and Yarn Plug'n'Play do not hoist dependencies):

```bash
npm install @mkaya13/stellar-dustin @stellar/stellar-sdk@17.1.0
```

To use the code of a clone instead of the registry's, build a tarball with `npm pack` and install that ([integration notes](docs/integration-notes.md), section 1).

A read-only plan of any testnet account, with no secret (save as `plan.mjs` and run `node plan.mjs <account G...> <destination G...>`; it is valid TypeScript as well):

```js
import { planClose, renderPlan } from "@mkaya13/stellar-dustin";

const [account, destination] = process.argv.slice(2);
if (!account || !destination) throw new Error("usage: node plan.mjs <account> <destination>");

// Read-only: GET requests to the testnet Horizon, no secret, nothing signed.
const plan = await planClose({ account, destination });
console.log(renderPlan(plan));
console.log(`${plan.status}: ${plan.steps.length} steps in ${plan.transactions.length} transactions`);
```

The whole flow, with the approval and the fee sponsor (TypeScript, ESM):

```ts
import { writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { executeClose, keypairSigner, planClose, renderPlan, renderReport } from "@mkaya13/stellar-dustin";

// Your own key handling; here, two testnet secrets from the environment.
const account = Keypair.fromSecret(process.env.DUSTIN_ACCOUNT_SECRET!);
const sponsor = Keypair.fromSecret(process.env.DUSTIN_SPONSOR_SECRET!);

// Read-only: GET requests to Horizon, no secret, nothing signed.
const plan = await planClose({
  account: account.publicKey(),
  destination: "G...", // receives the XLM through the merge
  feeSponsor: sponsor.publicKey(), // pays every fee
});
console.log(renderPlan(plan)); // show it to the account holder and get their approval

const report = await executeClose(
  plan,
  { account: keypairSigner(account), feeSponsor: keypairSigner(sponsor) },
  {
    confirm: true, // required: executing is irreversible
    allowPartial: false, // true: run everything but the merge when an item cannot be disposed of
    onEvent: (event) => console.log(event.type), // tx:submitted, tx:confirmed, verified, ...
    // A copy after every change, so no hash is lost; keep it in your own storage.
    onReport: (copy) => writeFileSync("close-report.json", JSON.stringify(copy, null, 2)),
  },
);
console.log(renderReport(report, { plans: [plan] }));
// report.status is "closed", "partial", "aborted" or "failed";
// report.verification?.accountExists is false once Horizon answers 404 for the account.
```

Both snippets type-check with `tsc --strict --module nodenext` (with `@types/node`), and the first ran as written against a testnet account on 2026-09-29.

- `keypairSigner()` keeps the keypair in a closure. Any object with `publicKey()` and `sign(tx)` is a `Signer`, so a wallet can sign with its own key store or a hardware device. The sponsor signs only the fee-bump envelopes.
- Before signing, `executeClose()` re-reads the account and plans again. If the plan changed, it stops with status `aborted` and submits nothing; pass `onDrift: "replan"` to continue with the fresh plan.
- Errors are `DustinError`s with a stable `code`; `remedyOf(error)` gives what to do, and every code is in [docs/errors.md](docs/errors.md). When a run stops on an error after something was submitted, the error carries the report so far in `error.report`.
- Pass `signal` (an `AbortSignal`) to stop a run at the next safe point; the report then ends with the stop `INTERRUPTED`.
- The SDK never reads environment variables or `.env`; the CLI does, for `dustin close --execute`, `dustin submit` and `dustin sponsor serve` only.

Two programs show the SDK end to end, and CI type-checks both against the package's published types: [examples/close-with-sponsor.ts](examples/close-with-sponsor.ts), the whole close with the typed confirmation, the events, `allowPartial`, `preferDestination` and the error codes; and [examples/plan-a-fixture.ts](examples/plan-a-fixture.ts), which uses the second entry point, `@mkaya13/stellar-dustin/testing`: it builds a messy fixture on the testnet (every key new from `Keypair.random()`, every account funded by Friendbot), checks it against SOW Appendix B with `checkMessyFixture()`, and plans its close offline from the Horizon responses the build recorded (`recordedReader()`).

The [integration notes](docs/integration-notes.md) cover the whole wallet flow: rendering the plan, approval, signers, events, drift, partial closes, continuing a stopped run, errors, and how to fund and protect a sponsor.

## Web page: plan, then close with a wallet

Paste a testnet account, and the SDK's read-only planner runs in your browser against Horizon (GET requests only) and shows the plan the CLI would print, with the exact commands to run it yourself ([docs/web-demo.md](docs/web-demo.md); added after the first sprint, outside its scope, [ADR-0007](docs/adr/ADR-0007-web-demo-plan-only.md)). Below a CLOSABLE plan, a panel closes the account, the second Instaward's deliverable D1 ([ADR-0009](docs/adr/ADR-0009-web-execute-path.md)): your wallet signs each transaction through a module of the Stellar Wallets Kit (Varial, formerly Freighter, and eleven others), a fee sponsor signs each fee bump (a demo sponsor in the tab, funded by Friendbot, or your own `dustin sponsor serve` on this computer), you type the destination's last four characters, and the receipt lists every hash and Horizon's 404 for the closed account. If the account changed since the plan you approved, nothing is signed. The page never asks for a secret key and stores none. It is hosted at <https://dustin-pebk.onrender.com/> (the production build of `web/`, built by the host from `main`, first deployed by the builder on 2026-10-15). **State on 2026-12-05:** the hosted page still serves the plan only; the close panel reaches it when the builder moves the second Instaward's branch to `main` and the host builds it again ([docs/web-demo.md](docs/web-demo.md), decision I2-01). The whole page, the panel included, runs locally:

```bash
npm ci && npm run build            # the page imports the built SDK entry, dist/index.js
cd web && npm ci && npm run dev    # http://localhost:5173/
```

`npm run build && npm run preview` in `web/` serves the production build. Making the page possible made the SDK entry browser-safe: `@mkaya13/stellar-dustin` reaches no Node-only API (`scripts/check-browser-safe.mjs` checks the build in CI), so a wallet can run `planClose()` in a browser too; the CLI and `@mkaya13/stellar-dustin/testing` stay Node programs.

## Safety model

1. **Dry run by default.** `planClose()`, `dustin plan` and `dustin close` without `--execute` only read from Horizon; nothing is signed without `--execute` and the typed confirmation (or `--yes`).
2. **The merge is last.** It is always the last operation and is submitted only after every pre-merge check passes: no subentries left, the sequence-number guard, the account sponsors nothing, the destination exists and gets any memo it requires.
3. **Two signers, split duties.** The account being closed signs the inner transactions; the sponsor signs only the fee-bump envelopes and never an operation, within a per-close budget (default 5 XLM), so it cannot move the account's assets.
4. **Secrets stay secret.** They are read only by `dustin close --execute`, and the sponsor's alone by `dustin submit` and `dustin sponsor serve`, from the environment, `.env` or a hidden prompt that echoes nothing; they never appear in output, reports, `--report` files or `--json`, and a secret passed on the command line is refused. Keep `.env` readable only by its owner (`chmod 600 .env`).
5. **Testnet only.** Any other network passphrase, any Horizon that does not serve the testnet, and an explorer base (`DUSTIN_EXPLORER_BASE`) that names another network are refused before the first read. How to report a vulnerability: [SECURITY.md](SECURITY.md).

## Exit codes

The CLI's exit codes ([canonical decision 5](docs/README.md), `src/cli/exit-codes.ts`; every code with its exit in [docs/errors.md](docs/errors.md)):

| Code | Meaning |
|---|---|
| 0 | Plan printed, account closed and verified gone (Horizon answers 404), a signing bundle written, a sponsor server stopped with Ctrl-C, or a fixture built or verified |
| 1 | Unexpected error, including Horizon data that breaks the protocol's rules (`LEDGER_DATA_INVALID`) and, for the fixture commands, Friendbot failing (`FRIENDBOT_FAILED`) before anything was submitted |
| 2 | Usage or validation error: bad address, secret on the command line, missing, malformed or wrong secret, a network other than testnet, an explorer base that names another network, a URL that is not a Horizon server, a file that is not a fixture manifest (`MANIFEST_INVALID`), a signing bundle that Dustin did not write or that was changed (`BUNDLE_INVALID`) |
| 3 | Nothing executed: confirmation declined or impossible (no terminal and no `--yes`, or `--json` without `--yes`), unclosable items without `--partial`, nothing to execute, the account changed after the plan was shown, the account no longer exists (Horizon's 404 is recorded), a fee bid over the sponsor's budget, a sponsor that cannot cover it, a sponsor server that refused, is switched off or cannot be reached, a signing bundle that expired or that the account moved past (`BUNDLE_STALE`), or an interruption (SIGINT or SIGTERM) before anything was submitted; for `fixture verify`, a failing check or a suspected testnet reset (`RESET_SUSPECTED`) |
| 4 | Partial: everything possible was done and the account still exists |
| 5 | Stopped or failed during execution, interrupted after something was or may have been submitted, a second signal while the transactions run, a merge that was not verified gone, or a fixture build that stopped after a submission; run the same command again to continue |
| 6 | Horizon unreachable before anything was submitted (after three retries of each request) |

## What is not handled

Out of scope for 0.2.0 (the second Instaward's SOW, [out of scope](docs/instaward-2/sow.md)):

- Mainnet. Testnet only, no real value.
- A hosted fee-bump relay service. The sponsor is a process you run yourself (`dustin sponsor serve`) or the page's demo sponsor.
- Production custody of the sponsor key. HSM or cloud KMS signing is a design ([docs/sponsor-key-custody.md](docs/sponsor-key-custody.md)), not built; the sponsor's key comes from the environment, `.env` or a hidden prompt.
- Contract accounts (C addresses), liquidity pool share withdrawal, claimable balances, and multisig accounts with raised thresholds. Detected and reported, not automated, as in 0.1.0.
- A mediator account for exchange destinations that reject account merges.
- A wallet's own UI beyond the demo page. Wallets integrate through the SDK and the SEP-43 signer; the page is the demonstration.

0.1.0's list (the first SOW, section 4.1) also left out wallet UI and third-party wallet integration; 0.2.0 adds wallet signing through SEP-43 and the Stellar Wallets Kit.

Limits set by the protocol:

- A balance on a trustline its issuer has deauthorized (or authorized to maintain liabilities only) cannot be moved by the holder; Dustin reports it as unclosable, and only the issuer can re-authorize it, or claw it back when the trustline is clawback-enabled.
- A balance with no market whose issuer requires a memo needs `--memo`; without it and without a destination that can take it, it has no route (`NO_DISPOSAL_ROUTE`). A merged-away issuer is no obstacle: paying the balance back still burns it.
- An account that sponsors reserves for other accounts (including claimable balances it created), an account with the `AUTH_IMMUTABLE` flag, and an account whose sequence number is far ahead of the ledger cannot be merged. Dustin detects each case and says what to do.

Every case with its code and remedy is in the [write-up](docs/write-up.md), section 8.

## Run the tests yourself

On a fresh machine with Node.js 22.12 or newer and internet access. No key, no secret and no `.env` is needed: every live test and every fixture funds its own throwaway accounts from Friendbot.

```bash
git clone https://github.com/mkaya13/dustin.git
cd dustin
npm ci
npm test                                     # offline tier: no network at all
DUSTIN_TESTNET=1 npm run test:testnet -- --reporter=verbose   # live tier on testnet
```

- **Offline tier** (`npm test`): recorded Horizon JSON and a fake ledger, with the network blocked for the whole tier; it does not need a build first. The committed green run, on commit `e563470` (2026-09-30): 125 files, 1236 tests in 8.7 s ([`evidence/tests/offline.txt`](evidence/tests/offline.txt)); CI runs it on Node 22.12.0, 22 and 24 on every push.
- **Live tier** (`DUSTIN_TESTNET=1 npm run test:testnet`): every file builds its own fixture accounts with fresh keys, so nothing is shared between runs and the builder's baseline fixture is never touched. The last run, on `main` at `a2e3605`, the commit of 0.1.0 as published, in the [testnet CI job, run 38149146295](https://github.com/mkaya13/dustin/actions/runs/38149146295) (2026-10-11, 6 m 9 s): 11 files, 58 tests, as on `e563470` (run 36757533611, 2026-09-30, 345 s) and on the code of 2026-09-29 (run 36560464977, 342 s), two runs of the history before its republication on 2026-10-10, whose pages no longer exist; the complete logs of those two are in `evidence/tests/` ([`testnet-ci-36757533611.txt`](evidence/tests/testnet-ci-36757533611.txt), [`testnet-ci-36560464977.txt`](evidence/tests/testnet-ci-36560464977.txt)), and a local green run of the same tier is [`evidence/tests/testnet.txt`](evidence/tests/testnet.txt) (2026-09-28, 301 s). `--reporter=verbose` shows every transaction hash the tests print.
- **A fixture by hand**, then its check against SOW Appendix B. There is no `fixture:build` script; the fixture commands are part of the CLI:

```bash
npm run build
node dist/cli/main.js fixture create --profile messy   # prints the account, the destination, the sponsor and the manifest path
node dist/cli/main.js fixture verify .fixture/<id>/manifest.json   # exit 0 when every check passes
```

`fixture create` writes the keys to `.fixture/<id>/keys.json` (mode 600, gitignored, testnet only) and the public manifest beside them; a build takes seven transactions. `fixture verify` exits 3 when a check fails, reports an account that was merged as closed, with its merge, and stops with `RESET_SUSPECTED` (also exit 3) when the testnet looks reset: none of the fixture's accounts exists, and either Horizon's latest ledger is more than 120 ledgers behind the one the manifest records or none of the missing accounts has any history. To close the fixture, take its two secrets from `keys.json` as the [Quick start](#quick-start-cli) shows, then run `dustin plan` and `dustin close` on it like on any other account ([docs/demo-video-script.md](docs/demo-video-script.md) walks through it).

The independent review of 2026-09-29 timed this section on a fresh clone: about 6.7 minutes for the clone, `npm ci`, the offline tier and the live tier, and about 7.6 minutes with the fixture by hand ([review](docs/reviews/2026-09-29-e4-review.md), step 1). Every row of the D3 matrix, with its tests and its last run, is in [docs/test-matrix.md](docs/test-matrix.md), and [evidence/tests/](evidence/tests/README.md) holds the complete output of both green runs with an image of each summary.

## Evidence

The evidence follows SOW section 6.1; the [evidence package](evidence/README.md) is the page to read first, with SOW 6.1, 6.2, Appendix A and Appendix B row by row. Explorer links stop resolving at the next testnet reset (scheduled for 2026-12-16); the JSON and XDR files committed under `evidence/` are the durable record.

| Deliverable | Evidence type (SOW 6.1) | Where |
|---|---|---|
| D1 `planClose()` | Public repo + CLI output | The dry-run plan the 0.1.0 code printed for the metric account ([`plan.txt`](evidence/runs/20260929T111408Z-e4-cli/plan.txt)); the committed plan of the builder's baseline fixture of 2026-09-26 ([text](evidence/plan/fixture-plan.txt), [JSON](evidence/plan/fixture-plan.json)); `dustin plan` runs on any testnet account. |
| D2 Live close on testnet | Transaction hashes (links) + 60-second video | The metric close on the 0.1.0 code of 2026-09-29 ([summary](evidence/runs/20260929T111408Z-e4-cli/summary.md)), and the first closes of 2026-09-28 through the [CLI](evidence/runs/20260928T112252Z-e3-cli/summary.md) and the [SDK](evidence/runs/20260928T112239Z-e3/summary.md): zero-spendable messy accounts, every transaction a sponsor-paid fee bump, the account gone (Horizon 404). The video: [dustin-demo-first-sow.mp4](https://github.com/mkaya13/dustin/releases/download/v0.1.0/dustin-demo-first-sow.mp4) on the `v0.1.0` release, 2026-10-15, also on [YouTube](https://www.youtube.com/watch?v=JoTat4bXGR0) ([record](evidence/demo/README.md)). |
| D3 Edge cases and tests | Test results screenshot + public repo + baseline recording | The [test matrix](docs/test-matrix.md) and the tests under `test/`; the complete output and an image of a green run of each tier, and a screenshot of the CI run page of the live tier on the published commit (run 38149146295, 2026-10-11), in [evidence/tests/](evidence/tests/README.md); the baseline recordings of 2026-10-12 ([evidence/baseline/](evidence/baseline/README.md#result)): the existing tool stopped at its first transaction on the zero-spendable recipe (B-01, `tx_insufficient_balance`) and closed the recipe with 1 XLM spendable (B-02); Dustin closed two more rebuilds of it with sponsor-paid fee bumps (B-03, [comparison](evidence/baseline/b03-comparison.md)). |
| Documentation, demo and evidence | Public repo + write-up + 60-second video | The [write-up](docs/write-up.md), the [integration notes](docs/integration-notes.md) and the [evidence package](evidence/README.md), written; the package is on npm as `@mkaya13/stellar-dustin` 0.1.0 ([npm](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.1.0), published 2026-10-12, tag `v0.1.0`); the video is hosted on the `v0.1.0` release ([dustin-demo-first-sow.mp4](https://github.com/mkaya13/dustin/releases/download/v0.1.0/dustin-demo-first-sow.mp4), 2026-10-15) and on [YouTube](https://www.youtube.com/watch?v=JoTat4bXGR0) ([record](evidence/demo/README.md)). |

## Configuration

| Variable | Used by | Read from |
|---|---|---|
| `DUSTIN_ACCOUNT_SECRET` | `dustin close --execute` only: the secret key of the account being closed | the environment, else `.env` in the working directory, else a hidden prompt on a terminal (not with `--json`) |
| `DUSTIN_SPONSOR_SECRET` | `dustin close --execute` without `--sponsor-url`, `dustin submit` without `--sponsor-url` while a transaction of the bundle is left, and `dustin sponsor serve`: the secret key of a funded testnet account that pays every fee | the same |
| `DUSTIN_HORIZON_URL` | every command: the Horizon to use (default `https://horizon-testnet.stellar.org`); it must serve the testnet | the environment only |
| `DUSTIN_EXPLORER_BASE` | every command: the base of explorer links (default `https://stellar.expert/explorer/testnet`); one that names another network, such as `https://stellar.expert/explorer/public`, is refused (`MAINNET_REFUSED`) | the environment only |

## Status

| Sprint week | Dates | SOW expected output | State |
|---|---|---|---|
| Week 1 | 2026-09-22 to 2026-09-28 | Fixture built, Demolisher baseline recorded, `planClose()` dry run printed | Fixture built and dry run committed (`evidence/plan/`); the Demolisher baseline recorded on 2026-10-12, on rebuilds of the fixture's recipe ([evidence/baseline/](evidence/baseline/README.md)) |
| Week 2 | 2026-09-29 to 2026-10-05 | Zero-XLM account closed end to end with sponsored fees | Met early, on 2026-09-26 ([run](evidence/runs/20260926T125350Z/summary.md)) |
| Week 3 | 2026-10-06 to 2026-10-12 | Disposal ladder, sponsored unwind, sequence guard, test matrix, messy fixture closed | Met early, on 2026-09-28 ([test matrix](docs/test-matrix.md), [metric close](evidence/runs/20260928T112252Z-e3-cli/summary.md), [unclosable exit](evidence/runs/20260928T125414Z-edge-frozen/summary.md)); Dustin closed two rebuilds of the baseline recipe on 2026-10-12, after the recordings of the existing tool (B-03, [comparison](evidence/baseline/b03-comparison.md)) |
| Week 4 | 2026-10-13 to 2026-10-19 | npm publish, 60-second demo, evidence package, write-up | Started early: the write-up, the integration notes and the evidence package are written; the metric close was recorded again on the 0.1.0 code on 2026-09-29, and the video produced on 2026-09-29, 2026-09-30 and 2026-10-11; 0.1.0 published to npm on 2026-10-12 ([npm](https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.1.0)); the video, with a voice-over, hosted on the [`v0.1.0` release](https://github.com/mkaya13/dustin/releases/tag/v0.1.0) on 2026-10-15 |

The deliverable tracker of SOW Appendix A, with its evidence links, is in the [evidence package](evidence/README.md#sow-appendix-a-the-deliverable-tracker).

## More

- [Integration notes](docs/integration-notes.md), for wallet developers.
- [Web page](docs/web-demo.md): the plan in the browser, and the close with a wallet (the second Instaward).
- [Ordering rules and known limits](docs/write-up.md), the write-up.
- [Evidence package](evidence/README.md), for the chapter lead.
- [CHANGELOG](CHANGELOG.md), [CONTRIBUTING](CONTRIBUTING.md) and [SECURITY](SECURITY.md).
- [Statement of Work](SUCCESSFUL_SOW.md): scope, success metric and evidence plan.
- [Planning documents and canonical decisions](docs/README.md).

### Where to find Dustin

| | |
|---|---|
| Source and issues | https://github.com/mkaya13/dustin |
| Releases (the demo video is an asset of `v0.1.0`) | https://github.com/mkaya13/dustin/releases |
| npm package | https://www.npmjs.com/package/@mkaya13/stellar-dustin |
| Web page: plan, then close with a wallet (testnet; the close reaches the hosted page with the second Instaward's deploy) | https://dustin-pebk.onrender.com/ |
| Demo video, 60 seconds | https://www.youtube.com/watch?v=JoTat4bXGR0 |
| X | https://x.com/dustin_stellar |
| Security reports | [SECURITY.md](SECURITY.md) (GitHub's private vulnerability reporting) |

## License

[MIT](LICENSE)
