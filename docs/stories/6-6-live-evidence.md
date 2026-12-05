# Story 6.6: The live runs on the testnet and the evidence package

Status: in-progress

## Story

As the chapter lead reviewing the second Instaward,
I want each claim of Deliverables 1 and 2 shown by a run on the testnet whose records are stored as files,
so that I can check it without trusting the authors, and still after the testnet reset of 2026-12-16.

The hub's story E6-S6 ([`../instaward-2/README.md`](../instaward-2/README.md)): the live runs and the evidence package [`../../evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md). The runs are automated and use throwaway testnet accounts only; the close with a real wallet on the hosted page, the video and every people's item stay the builder's (decision I2-10).

## Acceptance Criteria

1. AC-E6-S6-1: **Then** the page's execute path closes a fresh messy fixture on the testnet with the demo sponsor, the wallet signing each inner transaction, and the run directory holds Horizon's record of every transaction and the account's 404.
   - **Met.** [`evidence/runs/20261205T111911Z-e6-page-demo/`](../../evidence/runs/20261205T111911Z-e6-page-demo/summary.md): account `GAVOMVNNQ7ITVCEGUTHOZZ4DJ5BV46RGEQM4AC6TYYFAO4FNRM2P3RFJ` closed in three fee bumps paid by the demo sponsor `GB2Y3E277ETWHNTWO4FSCO7FH36PHM6JXWTD4YIMIWDODKKQVRQOEWN3`, 4.0000007 XLM to the destination, Horizon 404.
2. AC-E6-S6-2: **Then** the same with the reader's own sponsor process, `dustin sponsor serve`, reached by the page across origins.
   - **Met.** [`evidence/runs/20261205T112017Z-e6-page-serve/`](../../evidence/runs/20261205T112017Z-e6-page-serve/summary.md): the process started by the test on a free loopback port with `--allow-origin http://127.0.0.1:4173` and `--audit-log`, its key in its environment only; every fee bump of the report is a `signed` line of its audit log (`audit-log.jsonl`), its output is `serve.txt`.
3. AC-E6-S6-3: **Then** the page refuses to run when the account changed since the plan (the SOW's week 2), nothing is signed, and planning again closes the account.
   - **Met.** [`evidence/runs/20261205T112142Z-e6-page-drift/`](../../evidence/runs/20261205T112142Z-e6-page-drift/summary.md): after the plan, the DUSTB issuer sent 0.0000002 more (`setup.json`); the close stopped with `PLAN_CHANGED`, the wallet had signed nothing and the demo sponsor's audit log was empty; the plan after "Plan again" returns 0.0000005 DUSTB where the first returned 0.0000003, and the second close ran to the end, Horizon 404.
4. AC-E6-S6-4: **Then** the CLI's paths run live: `close --execute --sponsor-url` against `dustin sponsor serve`, and the signing bundle exported, signed elsewhere and submitted with `dustin submit`.
   - **Met.** [`evidence/runs/20261205T112828Z-e6-sponsor-url/`](../../evidence/runs/20261205T112828Z-e6-sponsor-url/summary.md): `dustin sponsor serve` on a free loopback port with the fee sponsor's key alone in its environment, then `dustin close --execute --yes --sponsor-url --report` with the account's key alone (exit 0): account `GC3QRGAVXPL6OX7MIBYBMWAF55QPHBN544B57TRJZ4CNUWHHJAS7JKSQ` closed in three fee bumps paid by `GAZ57ILQMWKL4POCMBDJ4SCOYWG4UXLIH7IDGONG2NLYL6VDHZHWPIWP`, each a `signed` line of the audit log, Horizon 404.
   - **Met.** [`evidence/runs/20261205T113046Z-e6-bundle/`](../../evidence/runs/20261205T113046Z-e6-bundle/summary.md): `dustin close --export-unsigned` with no secret (the sequence number unmoved), each transaction signed with the Stellar CLI (`stellar tx sign --network testnet`, the account's key in that command's environment alone), then `dustin submit --sponsor-url --yes --report` with no secret (exit 0): account `GDS6VEDUVBG5EX5OKHVOBP3FUVZD6XOWGBIHXHJ4XIVW5DQYMXGE26UQ` closed, Horizon's inner hashes equal to the bundle's, Horizon 404; the same submission again posted nothing and exited 0.
5. AC-E6-S6-5: **Then** each guard of the policy refuses on a live sponsor process, nothing submitted.
   - **Met.** [`evidence/runs/20261205T113231Z-e6-guards/`](../../evidence/runs/20261205T113231Z-e6-guards/summary.md): twenty requests to `dustin sponsor serve` with small budgets, from fresh keys never funded: G-01 to G-06 each refused with its own guard name, G-07 refused (403, guard `audit-log`, no signature, the bid taken back) when the audit log's disk image was detached by force, and a restart read the log back with the same spent figure; CORS from the allowed origin and another. Nothing was submitted: Horizon answers 404 for every hash and account. One gap it showed, fixed in the closing review: the G-07 refusal left no line on the server's standard error.
6. AC-E6-S6-6: **Then** every run directory is scanned before it is written (a secret seed by either rule of `redact()`, and the run's own keys as StrKey, hex, base64 and base64url), passes `npm run evidence:check`, and is listed in the evidence package.
   - **Met.** The page's runs: the scan is `web/e2e/helpers/evidence.ts`; `npm run evidence:check` on the three summaries: 35 ok, 9 accounts gone (the closed accounts and their links), 0 failed, 0 unchecked. The command line's runs: the scan is `scripts/evidence-cli.mjs`'s (the run staged in a temporary directory, scanned, then moved); `npm run evidence:check`: 18 ok and 3 gone for each close, and the guards run holds no link by design (none of its hashes or accounts is on the ledger). Every new run directory also passed `redact()` (both rules) file by file, the CI's seed pattern, and a search for local paths, before the merge. The evidence package lists the five closes, their fifteen fee bumps, and the guards run: 137 links ok.
7. AC-E6-S6-7: **Then** the close with a real wallet on the hosted page is recorded.
   - The builder's action, after the deploy ([`../runbooks/wallet-close-recording.md`](../runbooks/wallet-close-recording.md)): `<pending: the builder's recording>`.

## Dev Agent Record

### Debug Log References

- The page's runs were run four times on 2026-12-05; only the last is committed. The first three passed every check, and were discarded because their summaries needed corrections: the first titled the locally served build "the hosted page"; the second took `page-ready.png` before the wallet was connected and scanned with the standalone seed rule only (the demo sponsor's key, which the test never holds, needs the glued rule too); the third left two loopback URLs as bare links, which the evidence check cannot reach and reports as unchecked. Their fixtures were closed on the testnet like the committed ones (demo, serve, drift): `GCUXYTLEC4WEVSJGPVRBVTWCF3EBI76FKH57KJ6CKAFLAFRPENB6RYRK`, `GDCLLMCUX4LTNTUZCIWGG5VR4VFGC2353T4WW6RY5YCYHSVR7KTM366Q` and `GAJGIXKJQRNFNAXLVUKT6ZYK4C3P4IOX7YK4KGSIWDHIALOUON4COIMQ` in the first run; `GD55WNQR3D6ZIKGCEAFG2KEDYLRXC2JTCKWU5CBCTSCCYBF7HSDQSC6P`, `GATKKKBA7F2BWW6QTFPJ7NLKSJH2KPQAYJNBE6W4RZNBANRPWACGRBQP` and `GAU744ENG6BTVWIN7VOF6DEU4Y5WMCIPYRJIWF5QVM4HIBIRUWZWRVDX` in the second; `GABJ7ET5SCY3RND54TJ5IBD2HSLP75EPDYLNBM2MHAXERLE4PLQZQEJL`, `GCFLAXMGV7COP6DFKLP5LU5OCN6744WHXTCI7EK6OKZAHLJ2DDFVB2T6` and `GBBHDLFRPVVRGJ4OFYNHWL2WI3QB4EVWRE7PFQCTYF4ASBKNGDV4YFL5` in the third.
- Playwright reports a dedicated worker's requests on the page: the demo sponsor's Friendbot request is in `requests.txt`.
- The command line's runs ran once each, with no network retry. `chmod 0444` cannot trigger G-07: the server opens its audit log once, at start, and a file's mode is checked only when it is opened; the `guards` case therefore keeps the log on a small disk image and detaches it by force (macOS only, no sudo).
- Under surge pricing the CLI's bid for a sponsor server is its cap (9,900 stroops per operation with the default limits), so the window counted 148,500 stroops for a close charged 1,500: the budgets count bids, the most the sponsor can be charged (now said in `docs/sponsor-policy.md`).

### File List

- `web/e2e/live.spec.ts` (three live tests), `web/e2e/helpers/evidence.ts` (new)
- `scripts/evidence-cli.mjs` (the cases `sponsor-url`, `bundle` and `guards`), `evidence/runs/README.md` (the page runs as the third writer, the three new cases)
- `evidence/runs/20261205T111911Z-e6-page-demo/`, `evidence/runs/20261205T112017Z-e6-page-serve/`, `evidence/runs/20261205T112142Z-e6-page-drift/`, `evidence/runs/20261205T112828Z-e6-sponsor-url/`, `evidence/runs/20261205T113046Z-e6-bundle/`, `evidence/runs/20261205T113231Z-e6-guards/` (new)
- `evidence/instaward-2/README.md`, `docs/test-matrix.md`

## Change Log

- 2026-12-05: the page's three live closes with their evidence; the evidence package's transaction chains for them.
- 2026-12-05: the command line's runs (`sponsor-url`, `bundle`, `guards`), merged from their worktree after the scans and the link check; the evidence package's command-line chains and its live guard table; the runs README's third writer.
