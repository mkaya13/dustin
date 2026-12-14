# The builder's rehearsal of the pilot guide (2026-12-09)

The builder's own run of [the pilot guide](../../../docs/pilot/README.md), steps 1 to 5 on the CLI path, twice, with a sponsor key made for this run. **This is not a pilot close.** The SOW's pilot is a developer outside the project with their own sponsor key; nobody outside the project took part here, and these two closes are not counted in the pilot's table.

Public data only: public keys, hashes and Horizon JSON. The sponsor's secret reached only `dustin sponsor serve`, and each account's secret only its `dustin close`, each through that command's environment. Every file here was scanned for secret seeds before it was copied.

## What it shows

1. The guide's commands work from the packed 0.2.0 in an empty directory outside any git repository (`version.txt`; the tarball's SHA-256 is in `tarball.sha256`).
2. A sponsor key that is not the fixture's own paid every fee: `fee_account` is `GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO` on all six transactions, and each fixture's own fee sponsor is another account (`close-<n>/fixture-manifest.json`).
3. The sponsor process signed six fee bumps and refused none (`sponsor-audit.jsonl`, `serve.txt`).
4. Horizon answers HTTP 404 for both accounts afterwards (`close-<n>/account-after.json`).
5. The sponsor's balance after the run is 9999.9997000 XLM of Friendbot's 10,000: it paid 3,000 stroops in all (`sponsor-after.json`).

## Where the run differs from the guide

| Guide | This run | Why |
|---|---|---|
| `alias dustin='npx --yes --package ./mkaya13-stellar-dustin-0.2.0.tgz dustin'` | The tarball installed with `npm install`, then `npx --no-install dustin` | 0.2.0 is not on npm yet; the tarball is the guide's first option for a release candidate, installed once so that the script needs no alias |
| Step 2: the sponsor key made with the Stellar CLI or Stellar Lab | A random keypair made with the Stellar SDK the package depends on, funded by Friendbot | The Stellar CLI was not installed on the machine |
| Step 4a: the last four characters of the destination typed at the prompt | `--yes` | The run was scripted |
| Step 4b, the page with a wallet | Not run | The hosted page does not have the execute path until the branch is merged and deployed |

Nothing in the guide had to be changed for the run to work.

## Run

| Field | Value |
|---|---|
| Network passphrase | `Test SDF Network ; September 2015` |
| Code | the release candidate 0.2.0, packed from commit `b974c10` |
| Tarball SHA-256 | `72e6a7a28341946d9b96532666c59f6783159b6a78e5a70b55a5eb139a0c1ab8` |
| The run's sponsor | [GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO](https://stellar.expert/explorer/testnet/account/GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO) ([Horizon](https://horizon-testnet.stellar.org/accounts/GBZRDKWZWI7SLHNTO7VPH6WYS7PJJW6YAUMILDW2LXN6PONVEC2DDGTO)) |
| Sponsor process | `dustin sponsor serve --allow-origin https://dustin-pebk.onrender.com --audit-log sponsor-audit.jsonl --kill-switch-file sponsor-off`, at `http://127.0.0.1:8787` |

## The closes

| # | Started (UTC) | Account (closed) | Destination | The fixture's own fee sponsor (did not pay) | Transactions | Fees paid by the run's sponsor (stroops) |
|---|---|---|---|---|---|---|
| 1 | 2026-12-09T12:08:41.038Z | [GD2ERVMRVKH5T2WML36NNRQOBFUMMGPB3LBB5372XAZPHVNJIXMDIXJP](https://stellar.expert/explorer/testnet/account/GD2ERVMRVKH5T2WML36NNRQOBFUMMGPB3LBB5372XAZPHVNJIXMDIXJP) ([Horizon](https://horizon-testnet.stellar.org/accounts/GD2ERVMRVKH5T2WML36NNRQOBFUMMGPB3LBB5372XAZPHVNJIXMDIXJP)) | [GCVDKIZFTV7K3L4UCVZPA73HEUWD53T2LP4NZJ66XAXE2N6V6OUP73GD](https://stellar.expert/explorer/testnet/account/GCVDKIZFTV7K3L4UCVZPA73HEUWD53T2LP4NZJ66XAXE2N6V6OUP73GD) | `GB5I6Q23UMICQJAT4PRU66SMODVPSSLPHN3ZE7NMLXA4QGBFGR4XQKDD` | 3 | 1500 |
| 2 | 2026-12-09T12:09:50.572Z | [GD5WAMYKUNCAHLOMSZ6Q6SSK6Y426QERPEZVAWJ3E3THTKZO75AD4V4P](https://stellar.expert/explorer/testnet/account/GD5WAMYKUNCAHLOMSZ6Q6SSK6Y426QERPEZVAWJ3E3THTKZO75AD4V4P) ([Horizon](https://horizon-testnet.stellar.org/accounts/GD5WAMYKUNCAHLOMSZ6Q6SSK6Y426QERPEZVAWJ3E3THTKZO75AD4V4P)) | [GAWWWWCY64I5W3BKWLULH4XNCGD6L2GWC5ME2KUT2VX72IGAGTCDUKJK](https://stellar.expert/explorer/testnet/account/GAWWWWCY64I5W3BKWLULH4XNCGD6L2GWC5ME2KUT2VX72IGAGTCDUKJK) | `GD6HF6PS3XAAPD2LR7BXODNQXNXIH72JZAM46CI57ARH2ZWTP7OROT5C` | 3 | 1500 |

Each close ran as `dustin close <account> --to <destination> --execute --yes --sponsor-url http://127.0.0.1:8787 --report close-<n>/report.json`, with `DUSTIN_ACCOUNT_SECRET` alone in its environment, and exited 0 (`close-<n>/transcript.txt`).

## Transactions

| Close | # | Phase | Hash (the fee bump's) | Ledger | Fee charged (stroops) | Links | Record |
|---|---|---|---|---|---|---|---|
| 1 | 1 | cleanup | `400e44d2c8b6e9ba1708bec3d7232890a7fb9f1d874a612f2a2c6374a7983a7b` | 6158895 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/400e44d2c8b6e9ba1708bec3d7232890a7fb9f1d874a612f2a2c6374a7983a7b), [Horizon](https://horizon-testnet.stellar.org/transactions/400e44d2c8b6e9ba1708bec3d7232890a7fb9f1d874a612f2a2c6374a7983a7b) | [`tx-1.json`](close-1/tx-1.json) |
| 1 | 2 | convert | `722c2cc5e87d7f05b5766ed2bb48787f956ddc6ebe7756cd50242480de1346d4` | 6158896 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/722c2cc5e87d7f05b5766ed2bb48787f956ddc6ebe7756cd50242480de1346d4), [Horizon](https://horizon-testnet.stellar.org/transactions/722c2cc5e87d7f05b5766ed2bb48787f956ddc6ebe7756cd50242480de1346d4) | [`tx-2.json`](close-1/tx-2.json) |
| 1 | 3 | merge | `53b2a5ff5f7eff2f14c68365041352669281a812d51b4c0cb43bf31ffd8d0031` | 6158897 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/53b2a5ff5f7eff2f14c68365041352669281a812d51b4c0cb43bf31ffd8d0031), [Horizon](https://horizon-testnet.stellar.org/transactions/53b2a5ff5f7eff2f14c68365041352669281a812d51b4c0cb43bf31ffd8d0031) | [`tx-3.json`](close-1/tx-3.json) |
| 2 | 1 | cleanup | `03e6453444e42da191f8bb02e7ff7960ad4a87ac83c3e5d1e4ff054c3644955c` | 6158909 | 1000 | [explorer](https://stellar.expert/explorer/testnet/tx/03e6453444e42da191f8bb02e7ff7960ad4a87ac83c3e5d1e4ff054c3644955c), [Horizon](https://horizon-testnet.stellar.org/transactions/03e6453444e42da191f8bb02e7ff7960ad4a87ac83c3e5d1e4ff054c3644955c) | [`tx-1.json`](close-2/tx-1.json) |
| 2 | 2 | convert | `b279f4dc6ac524cc849569948ef18c946df5e0fee9888a90a632e0f58563ff58` | 6158910 | 300 | [explorer](https://stellar.expert/explorer/testnet/tx/b279f4dc6ac524cc849569948ef18c946df5e0fee9888a90a632e0f58563ff58), [Horizon](https://horizon-testnet.stellar.org/transactions/b279f4dc6ac524cc849569948ef18c946df5e0fee9888a90a632e0f58563ff58) | [`tx-2.json`](close-2/tx-2.json) |
| 2 | 3 | merge | `30bd85bab2f50cb87de2e08526a3fc16c5fb1c534068d51d2d2b2e7357524379` | 6158911 | 200 | [explorer](https://stellar.expert/explorer/testnet/tx/30bd85bab2f50cb87de2e08526a3fc16c5fb1c534068d51d2d2b2e7357524379), [Horizon](https://horizon-testnet.stellar.org/transactions/30bd85bab2f50cb87de2e08526a3fc16c5fb1c534068d51d2d2b2e7357524379) | [`tx-3.json`](close-2/tx-3.json) |
