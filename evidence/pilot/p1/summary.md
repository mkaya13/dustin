# Dustin pilot run: summary

> **Copied from P1's results folder on 2026-12-10, unchanged below this box.** In this repository, the folders that this summary calls `close-<n>/` are [`../closes/<n>/`](../closes/1/summary.md); `feedback-form.md` is not committed (the [feedback log's](../feedback-log.md) rules); the two `.mjs` scripts are stored as `scripts/pilot-verify.mjs.txt` and `scripts/pilot-secret-scan.mjs.txt`, so that the repository's lint does not run them; the other files it names are in this folder.

Run on 2026-12-10, 19:48 to 20:04 UTC, on the Stellar testnet only. Every close went through the CLI path (`dustin close ... --execute --sponsor-url`), with the pilot's own sponsor process paying the fees. This file records facts only: commands, outputs, hashes and errors.

**Result: 10 accounts built, 10 closed, 0 failed. The pilot's sponsor paid 15,000 stroops (0.0015000 XLM) in all, and its balance fell by exactly that.**

## 1. Dustin version and source

| Item | Value |
|---|---|
| Version | 0.2.0 (`dustin --version` prints `0.2.0`) |
| Source | A tarball built locally, because 0.2.0 is not on npm |
| npm check | `npm view @mkaya13/stellar-dustin@0.2.0 version` answered `E404 No match found for version 0.2.0`, exit code 1. The registry lists the versions `0.0.0-stage` and `0.1.0`, and one dist-tag, `latest` = `0.1.0`. There is no `next` tag |
| Repository | `git clone https://github.com/mkaya13/dustin.git`, default branch `dev` |
| Commit | `839ce43c5d4574f22ea05fe3bba5f039c8922ae4` (2026-12-09T16:15:39+03:00, "Merge pull request #12 from mkaya13/instaward-2") |
| Build | `npm ci`, then `npm pack` (its `prepack` builds, its `postpack` runs `check:package`); both exit code 0 |
| Tarball | `mkaya13-stellar-dustin-0.2.0.tgz`, 1,284,719 bytes, 26 files |
| SHA-256 | `72e6a7a28341946d9b96532666c59f6783159b6a78e5a70b55a5eb139a0c1ab8` |
| npm shasum (SHA-1) | `2f0b7e21ef536bd28ec53cacaae6a6ccc0e60d82` |
| Command used | `npx --yes --package <absolute path>/mkaya13-stellar-dustin-0.2.0.tgz dustin` (absolute path: see error E1) |

The tarball was packed on this machine, so its hash need not equal that of a tarball packed elsewhere from the same commit.

## 2. Environment

| Item | Value |
|---|---|
| npm | 11.19.0 |
| Stellar CLI | 30.0.1 |
| Working directory | A new, empty directory outside any git repository |

## 3. The pilot's sponsor

| Item | Value |
|---|---|
| Address | `GCSZSTXD5TXRR6LKZY2XTI67EY56GWVTFBHERNRBS7JSFM45OOWT55CG` (also in `sponsor.txt`) |
| Key | `stellar keys generate pilot-sponsor --network testnet --fund`; the secret stays in the Stellar CLI's key store (file mode 600) |
| Funding | Friendbot; Horizon showed 10000.0000000 XLM before the first close (`sponsor-before.json`) |
| Server | `dustin sponsor serve --port 0 --allow-origin https://dustin-pebk.onrender.com --audit-log sponsor-audit.jsonl --kill-switch-file sponsor-off`, with the key in `DUSTIN_SPONSOR_SECRET` from the environment |
| Address it listened on | `http://127.0.0.1:64244`. Port 8787 was held by another program on this machine, so `--port 0` was used |
| Start-up output | `serve.txt` |
| `GET /info` before the closes | `"sponsor"` equal to the address above, `"enabled": true`, `"networkPassphrase": "Test SDF Network ; September 2015"`, `"spentInWindowStroops": 0` (`info.json`) |
| `GET /info` after the closes | `"enabled": true`, `"spentInWindowStroops": 1485000` (`info-after.json`) |

## 4. The closes

Each row is one fixture built with `dustin fixture create --profile messy` and closed with:

```bash
DUSTIN_ACCOUNT_SECRET="$(node -p "require('./.fixture/<id>/keys.json').secrets.fixture")" \
  dustin close <account> --to <destination> --execute --sponsor-url http://127.0.0.1:64244 --yes \
  --report results/close-<n>/report.json
```

`DUSTIN_SPONSOR_SECRET` was not set in the shell that ran the closes. **`--yes` replaced the typed confirmation** (the last 4 characters of the destination), so that prompt was not exercised in this run; each close printed `CONFIRMATION SKIPPED: --yes was given`.

The hashes below are the outer (fee bump) hashes. `fee_charged` is in stroops, read from Horizon.

| n | Account | Destination | Transactions (stellar.expert) | Sum of `fee_charged` | `fee_account` is the pilot sponsor | Account answers 404 |
|---|---|---|---|---|---|---|
| 1 | `GD4WIDM4KK3XE25MRZF7OCRJF6TSZIS35O54JUHXAJU5MPWLHOABO3GD` | `GAXD6AFZICHOUQ6AT3FWACKXYUO2MINF5T6BSLOQNDDEJZ55CX2BDIYH` | [5b5e7fb0d70255e057c31b64fc953f5da794549259302412ea5c50b874db4626](https://stellar.expert/explorer/testnet/tx/5b5e7fb0d70255e057c31b64fc953f5da794549259302412ea5c50b874db4626) (1,000)<br>[de5dae50a4e57db915a52e7cd80458c5e44aef9e2279ac7d240be5dfbb8deb8c](https://stellar.expert/explorer/testnet/tx/de5dae50a4e57db915a52e7cd80458c5e44aef9e2279ac7d240be5dfbb8deb8c) (300)<br>[cba696a034fd82c5fdc2a3641cb00720136220e6ba77f07d01f14e1a736fb033](https://stellar.expert/explorer/testnet/tx/cba696a034fd82c5fdc2a3641cb00720136220e6ba77f07d01f14e1a736fb033) (200) | 1,500 | yes, all 3 | yes (404) |
| 2 | `GAOPAYY6X4JHARKQE4TR67SSXUZFD2X6EUVAYZN4LY453ZQH7CYLGHM5` | `GDGDNCPTR3UIFRI3EMHBQLD243J7YCLZDQM3S2XOONXOTU3L2F44ITB6` | [2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09](https://stellar.expert/explorer/testnet/tx/2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09) (1,000)<br>[d2a874ac76652ab54b030492d77507fe5e200a04f9b0e94a8d655fd74bc6d24b](https://stellar.expert/explorer/testnet/tx/d2a874ac76652ab54b030492d77507fe5e200a04f9b0e94a8d655fd74bc6d24b) (300)<br>[f48b36796ce78a0440ce97386d34d014f9deb1a76dda879cc0c9d1843359e105](https://stellar.expert/explorer/testnet/tx/f48b36796ce78a0440ce97386d34d014f9deb1a76dda879cc0c9d1843359e105) (200) | 1,500 | yes, all 3 | yes (404) |
| 3 | `GCJFAWTJJRMC6IWPK6AGR7L46Q6QA432ACE74D7R7HCUIVWN5POCZA3K` | `GCSB3YWGJYYZVVRTM62DRKL4PGSMMLNEVQUCD35AZGCD5AV64ENJWCAK` | [63e50f51eb60dd8ce4be928bd088924e3951d5b2379d792f21ad30b204d94aa9](https://stellar.expert/explorer/testnet/tx/63e50f51eb60dd8ce4be928bd088924e3951d5b2379d792f21ad30b204d94aa9) (1,000)<br>[c399b935a1c330281453a270d6879bd8076bc1b59532a425f5d4142d10add229](https://stellar.expert/explorer/testnet/tx/c399b935a1c330281453a270d6879bd8076bc1b59532a425f5d4142d10add229) (300)<br>[4caf1f84ce7cfbbd4b2755b06bb7883ec4f7ba374e0d9e9ff48dcb8573563848](https://stellar.expert/explorer/testnet/tx/4caf1f84ce7cfbbd4b2755b06bb7883ec4f7ba374e0d9e9ff48dcb8573563848) (200) | 1,500 | yes, all 3 | yes (404) |
| 4 | `GBMHJKIKXR4I77NWZKWZ2LG7LCA4JZKKGZSKOAH6DZKK4YGQDQMY7UHK` | `GC2YAF4M4Q22QUV3UBMNUJF6PSV4UIYGOSZLBFXVZNG3VWQSQJE3ZE2V` | [dfcfee7393378c1f36c5ae6d8142d5ee3188016d526dc4452d4c5faeefacbee8](https://stellar.expert/explorer/testnet/tx/dfcfee7393378c1f36c5ae6d8142d5ee3188016d526dc4452d4c5faeefacbee8) (1,000)<br>[d054c15bb1b20f368adec4d4271fced707537b3b12ca3fd5f3bd193877aafe2a](https://stellar.expert/explorer/testnet/tx/d054c15bb1b20f368adec4d4271fced707537b3b12ca3fd5f3bd193877aafe2a) (300)<br>[ee6d9b0dc0e69b0e81a75d69c388d3404d207a795aa4b96299324ab7a069f600](https://stellar.expert/explorer/testnet/tx/ee6d9b0dc0e69b0e81a75d69c388d3404d207a795aa4b96299324ab7a069f600) (200) | 1,500 | yes, all 3 | yes (404) |
| 5 | `GDSZGXA6AFJIIAVYX7N5Y2YZ4UCLRTJ2G5CLDMVYHGBB2CURWXPLLKDA` | `GDKSDHNTAZSSJZBEWXI4AMMX3KVP3A3WM5HIEO3PQI4QJUNIIJ36W2Q6` | [226db22b0096a5b3a25c0de22a4edd43b3a3964b06726f1b5afaf213458538fe](https://stellar.expert/explorer/testnet/tx/226db22b0096a5b3a25c0de22a4edd43b3a3964b06726f1b5afaf213458538fe) (1,000)<br>[5ff63ee49d39263635f60954134f820494ddebd61da34330f17137b51f6e0c7f](https://stellar.expert/explorer/testnet/tx/5ff63ee49d39263635f60954134f820494ddebd61da34330f17137b51f6e0c7f) (300)<br>[9bff03e29aa70fbda5012d49bcf316cedb250b57b39c20568482ca5d60ab80fd](https://stellar.expert/explorer/testnet/tx/9bff03e29aa70fbda5012d49bcf316cedb250b57b39c20568482ca5d60ab80fd) (200) | 1,500 | yes, all 3 | yes (404) |
| 6 | `GDDZV4U4JV3CV57W2AO7OGOXEJAVOP6YYB3MITVUWNZGYVISSN6MHH7P` | `GAO6T2VSI2UCY43N3YYYLWJIHHDY4ZWVNTAWBXNLTTC5NMXBLQESMKMR` | [360c2b212c89afaa8e92c792fe78d11988ea847946e0543196e7f5d9bd29fc9a](https://stellar.expert/explorer/testnet/tx/360c2b212c89afaa8e92c792fe78d11988ea847946e0543196e7f5d9bd29fc9a) (1,000)<br>[df02a7c25a9b51ef8e51ec8eeb5c4a9453aa4c0d3b1c6b8b2ac308682ed7c35d](https://stellar.expert/explorer/testnet/tx/df02a7c25a9b51ef8e51ec8eeb5c4a9453aa4c0d3b1c6b8b2ac308682ed7c35d) (300)<br>[c0ce508c0d041600f08ea1ea537eea7c40f0da399c6b25962ab18c716dcea35f](https://stellar.expert/explorer/testnet/tx/c0ce508c0d041600f08ea1ea537eea7c40f0da399c6b25962ab18c716dcea35f) (200) | 1,500 | yes, all 3 | yes (404) |
| 7 | `GA5SCVBGIW5T3YNXMET4WF2YNYFTES6J4SZHIIIHVISEWVJMI24H4X42` | `GDIAVVNWKAU5EJ636MNFTGDNSFHVAPJUL565CNYHOOS37JXBSKFTHUQM` | [c43e810ecba10b3481fbe27af07b089cf890c292732a30a05cd50c0a813f325c](https://stellar.expert/explorer/testnet/tx/c43e810ecba10b3481fbe27af07b089cf890c292732a30a05cd50c0a813f325c) (1,000)<br>[45cdc2b3f103ee4553e95c81654f4cdf44fc25b7131c1697243112a84907d677](https://stellar.expert/explorer/testnet/tx/45cdc2b3f103ee4553e95c81654f4cdf44fc25b7131c1697243112a84907d677) (300)<br>[f4ab54d1c3af85fe0ad346e8fce6a808e2315986601623f4348181960e4fd18e](https://stellar.expert/explorer/testnet/tx/f4ab54d1c3af85fe0ad346e8fce6a808e2315986601623f4348181960e4fd18e) (200) | 1,500 | yes, all 3 | yes (404) |
| 8 | `GA66DHJESONSK6455CTP7BLTCHDIQ6ONL7AXOKWI4RCHHRZZIRYG5YDQ` | `GBZQSNMGPOOXOEYSHIYBSXW4POP3SBZIKHFTDVTDVN4J6KS6G6QPWCOY` | [49aab23caa4b7471d1bbf84e6bde825ad318e56f86aad955a311ba5077883674](https://stellar.expert/explorer/testnet/tx/49aab23caa4b7471d1bbf84e6bde825ad318e56f86aad955a311ba5077883674) (1,000)<br>[867e737f059db3bcced7215ac84648ef89174aba22053728beb7f823e94d1cc1](https://stellar.expert/explorer/testnet/tx/867e737f059db3bcced7215ac84648ef89174aba22053728beb7f823e94d1cc1) (300)<br>[fff6fd2733ab23efa0e4bf0268a2446b1c7dde35603e5fbeb0a1b54497395eeb](https://stellar.expert/explorer/testnet/tx/fff6fd2733ab23efa0e4bf0268a2446b1c7dde35603e5fbeb0a1b54497395eeb) (200) | 1,500 | yes, all 3 | yes (404) |
| 9 | `GDWS6L22H24OVA4CM7P4MFURUYFFW4M5RCJPE37ANZMUPS4GYQ7PFTZH` | `GC4HRAISLGEKVVH3W6AODZFN3GKY66COSL4PBXCB24USBIUZYNMLIYN2` | [0de802c9d220106dc6ff5b7100f80164cf327fc5e234fec187ddd78af28e2203](https://stellar.expert/explorer/testnet/tx/0de802c9d220106dc6ff5b7100f80164cf327fc5e234fec187ddd78af28e2203) (1,000)<br>[44b75f386c24c787fe486842974971506ca69c71053611e315347d62e9a051d9](https://stellar.expert/explorer/testnet/tx/44b75f386c24c787fe486842974971506ca69c71053611e315347d62e9a051d9) (300)<br>[ff3bd556e6f780e097779631edd54de9e5a741269047ad4df1e20010482c024e](https://stellar.expert/explorer/testnet/tx/ff3bd556e6f780e097779631edd54de9e5a741269047ad4df1e20010482c024e) (200) | 1,500 | yes, all 3 | yes (404) |
| 10 | `GB2AV4XTPZ3OSX6NANOJ5SUPO2JD4JJVZKHVSOBHEKMGBYLUDULQ4BAH` | `GC3ZMX53P4ASHZ2FWC2PBWS6REHU544ESY7BK3ZFHR3WVQYFW4YA54HE` | [c5984c19092e98095ddd6179bedc8db0a07a387ee267c3e3a7dd2e4e73c56610](https://stellar.expert/explorer/testnet/tx/c5984c19092e98095ddd6179bedc8db0a07a387ee267c3e3a7dd2e4e73c56610) (1,000)<br>[da86d76cf3a81920a7f4a2ebbb426ab5f61fc07a37475686692db3158691b755](https://stellar.expert/explorer/testnet/tx/da86d76cf3a81920a7f4a2ebbb426ab5f61fc07a37475686692db3158691b755) (300)<br>[87fba0a7ee8a14ce96385e77c7a17dc866372ed57fc357bb271afb0a048cbdec](https://stellar.expert/explorer/testnet/tx/87fba0a7ee8a14ce96385e77c7a17dc866372ed57fc357bb271afb0a048cbdec) (200) | 1,500 | yes, all 3 | yes (404) |
| | | | **Total** | **15,000 stroops** | | |

Checked for every one of the 30 transactions, from Horizon's record saved as `close-<n>/tx-<k>.json`:

- `"successful": true`;
- `"fee_account"` is the pilot's sponsor, and never the fixture's own fee sponsor (`accounts.sponsor` in the manifest), so all 10 closes count;
- `"source_account"` is the closed account;
- `"fee_charged"` is 1,000, 300 and 200 stroops for the three transactions of each close (9, 2 and 1 operations, 100 stroops per operation plus 100 for the fee bump).

For every account, `https://horizon-testnet.stellar.org/accounts/<account>` answered 404 after the close (`close-<n>/account-after.txt`).

Every close had the same shape: 3 transactions, 12 operations, one attempt per transaction, no re-plan, no warning, nothing unclosable, 4.0000007 XLM merged into the destination, 0 paid by the account. A close took 13 to 19 seconds from its start to its receipt. Building a fixture took about 50 seconds.

## 5. What the sponsor paid, checked against its balance

| Item | Value |
|---|---|
| Sum of `fee_charged` over the 30 transactions | 15,000 stroops = 0.0015000 XLM |
| Sponsor's balance before (`sponsor-before.json`) | 10000.0000000 XLM |
| Sponsor's balance after (`sponsor-after.json`) | 9999.9985000 XLM |
| Balance change | 15,000 stroops = 0.0015000 XLM. **It equals the sum of `fee_charged`** |
| Horizon's list of the sponsor's transactions | 31: the Friendbot funding, and 30 with `fee_account` = the sponsor, whose `fee_charged` values add up to 15,000 stroops |
| Audit log | 30 lines, all `"decision":"signed"`, none refused. Each of the 30 hashes has its `signed` line (`close-<n>/audit.jsonl`) |
| What the sponsor bid | 148,500 stroops per close (99,000 + 29,700 + 19,800), 1,485,000 stroops (0.1485000 XLM) in all. The ledger charged 1,500 per close |

## 6. Errors

**E1. The tarball command with a relative path failed (an npm path problem, not a Dustin error).** It ran twice in one shell call, with `--version` and with `--help`, and failed the same way both times. Run from the working directory:

```text
$ npx --yes --package ./mkaya13-stellar-dustin-0.2.0.tgz dustin --version
npm warn tarball tarball data for file:mkaya13-stellar-dustin-0.2.0.tgz (null) seems to be corrupted. Trying again.
npm warn tarball tarball data for file:mkaya13-stellar-dustin-0.2.0.tgz (null) seems to be corrupted. Trying again.
npm error code ENOENT
npm error syscall open
npm error path ~/mkaya13-stellar-dustin-0.2.0.tgz
npm error errno -2
npm error enoent ENOENT: no such file or directory, open '~/mkaya13-stellar-dustin-0.2.0.tgz'
npm error enoent This is related to npm not being able to find a file.
exit code 254
```

(`~` stands for the home directory, the parent of the working directory.)

- Cause: the tarball was in the working directory, but npm looked for it one level up. `npm prefix` in the working directory printed the home directory, because the home directory holds a `package.json` and a `node_modules`. npm resolves a relative `--package` path against that prefix, not against the current directory.
- Fix: the absolute path, `npx --yes --package "$PWD/mkaya13-stellar-dustin-0.2.0.tgz" dustin`. It printed `0.2.0`, exit code 0, and was used for every command after that.

**E2. The secret scan `grep -rE 'S[A-Z2-7]{55}' results/` was meant to find nothing. It finds one string, and that string is not a secret key.**

```text
$ grep -rcE 'S[A-Z2-7]{55}' results/ | grep -v ':0$'
results/close-2/tx-1.json:1
exit code of the grep: 0 (a match)
```

- Where: the `"result_xdr"` field of Horizon's own record of transaction `2f74e74989ed0bb5d0b84c4213b99e19110056c077e4a3c327aad0cf94ad4d09`. The field is base64. The match starts `SQAAAA...`: it is the last characters of the inner transaction's hash (`...e124`) followed by a run of zero bytes, which base64 writes as capital letters. The pattern cannot tell that from a key.
- Proof that it is not a key (`secret-scan.txt`, made by `scripts/pilot-secret-scan.mjs`):
  - decoded as a Stellar secret seed, it fails the StrKey version byte and checksum, while all 61 real keys of this run pass the same decoder;
  - none of those 61 keys (60 in the fixtures' `keys.json` files, and the sponsor's) occurs anywhere in `results/`.
- What was done: the file was left exactly as Horizon returned it. Removing the field would change the record. Anyone who runs the same grep on this folder will see this one match.

**No Dustin command failed.** All 10 `fixture create`, all 10 `close` and all 10 verifications ended with exit code 0 (`close-<n>/exit-codes.txt`). Friendbot refused nothing. The sponsor refused nothing. `--verbose` output was therefore never needed.

Two things that are not errors, for the record:

- `npm view @mkaya13/stellar-dustin@0.2.0 version` answered E404 (section 1), which is the case the build from source is for.
- `npm ci` warned that the install scripts of two dependencies were not run (npm 11 runs only approved install scripts). The build and `check:package` still passed.

## 7. What in the guide was wrong or unclear

Observed while following `docs/pilot/README.md` and `support.md` at commit `839ce43`:

1. **The tarball alias fails when a parent directory is an npm project.** The guide gives `alias dustin='npx --yes --package ./mkaya13-stellar-dustin-0.2.0.tgz dustin'`. With a `package.json` or `node_modules` in any parent directory, npm resolves `./` against that directory (error E1). The guide asks for a directory outside any git repository, and says nothing about npm projects above it. An absolute path works.
2. **How to get 0.2.0.** The guide says the builder hands over a tarball from "the release branch", or a release candidate under the npm dist-tag `next`. There is no `next` tag on npm, and no release branch is named. The instructions for this run said to build from the default branch, `dev`, whose `package.json` says 0.2.0. That is what was done.
3. **Step 1 runs another version.** The guide's fixture command is `npx @mkaya13/stellar-dustin fixture create --profile messy`, with no version. Today that resolves to `latest`, which is 0.1.0. This run built every fixture with the 0.2.0 tarball.
4. **`--yes` is not in the guide.** The guide's close asks for the typed confirmation and writes `--report close-<id>.json`. This run used `--yes` and `--report results/close-<n>/report.json`, as instructed, so the typed confirmation was not tested.
5. **Which hash to check.** Step 5 says "for each hash of the receipt". The receipt prints an outer hash and an inner hash for each transaction. This run used the outer one. Horizon also answers for the inner hash, with the same `fee_account`, `source_account` and `fee_charged` (tried on close 1, transaction 1).
6. **The start-up output is longer than the sample.** After the `signs` line, 0.2.0 also prints "Use it from this machine:" with the `close` and `submit` commands for the address it listens on, and "Each decision is printed on standard error, one line each."
7. **Where `--verbose` goes.** The guide says to send the output "with `--verbose`" and does not show a command. The help lists it as a global option. `dustin plan --verbose <account>` was accepted. No failure occurred, so its output was not seen.
8. **`support.md` still has placeholders.** The "On call" table shows `<pending: ...>` for the pilot window, the hours and the response time.
9. **The reset time.** The guide gives the date 2026-12-16; only `support.md` gives the time, 17:00 UTC.
10. **The secret scan in the run's instructions gives a false match.** This is not in the guide, but in the instructions sent with it: `grep -rE 'S[A-Z2-7]{55}'` also matches runs of capitals in the base64 fields of Horizon's JSON (error E2). A scan that checks the StrKey checksum does not.

The guide sets the secrets with `export`. This run set each one on the command's own line (`VAR="$(...)" dustin ...`), so no secret stayed in a shell. The effect is the same.

## 8. Files in this folder

| File | What it holds |
|---|---|
| `summary.md` | This file |
| `feedback-form.md` | The feedback form: facts in section A, notes from the run's records and the respondent's answers in B to E, the consent answers in F |
| `sponsor.txt` | The sponsor's public address |
| `serve.txt` | The sponsor server's start-up output |
| `info.json`, `info-after.json` | `GET /info` before and after the closes |
| `sponsor-before.json`, `sponsor-after.json` | Horizon's record of the sponsor's account before and after |
| `close-<n>/report.json` | Dustin's close report (`--report`) |
| `close-<n>/tx-<k>.json` | Horizon's record of each transaction |
| `close-<n>/account-after.txt` | The HTTP status of the closed account: 404 |
| `close-<n>/audit.jsonl` | This close's lines of the sponsor's audit log |
| `close-<n>/manifest.json` | The fixture's public manifest |
| `close-<n>/fixture-create.txt`, `close-<n>/close.txt` | The console output of the two commands |
| `close-<n>/exit-codes.txt` | The exit codes of the fixture, the close and the verification |
| `close-<n>/check.json` | The verification's result for this close |
| `scripts/pilot-close.sh`, `scripts/pilot-verify.mjs` | The two scripts that ran closes 2 to 10 and verified all 10 (close 1 was run step by step with the same commands) |
| `secret-scan.txt`, `scripts/pilot-secret-scan.mjs` | The stricter secret scan and its output (error E2) |

Nothing else was copied from `.fixture/`. No file here holds a secret key. `grep -rE 'S[A-Z2-7]{55}' results/` finds one string, in `close-2/tx-1.json`, which is not a key (error E2).
