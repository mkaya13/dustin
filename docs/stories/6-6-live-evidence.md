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
   - `<pending: the CLI runs, merged from the evidence worktree>`
5. AC-E6-S6-5: **Then** each guard of the policy refuses on a live sponsor process, nothing submitted.
   - `<pending: the guard runs, merged from the evidence worktree>`
6. AC-E6-S6-6: **Then** every run directory is scanned before it is written (a secret seed by either rule of `redact()`, and the run's own keys as StrKey, hex, base64 and base64url), passes `npm run evidence:check`, and is listed in the evidence package.
   - **Met for the page's runs.** The scan is `web/e2e/helpers/evidence.ts`; `npm run evidence:check` on the three summaries: 35 ok, 9 accounts gone (the closed accounts and their links), 0 failed, 0 unchecked. The evidence package lists the three runs and their nine fee bumps.
7. AC-E6-S6-7: **Then** the close with a real wallet on the hosted page is recorded.
   - The builder's action, after the deploy ([`../runbooks/wallet-close-recording.md`](../runbooks/wallet-close-recording.md)): `<pending: the builder's recording>`.

## Dev Agent Record

### Debug Log References

- The page's runs were run four times on 2026-12-05; only the last is committed. The first three passed every check, and were discarded because their summaries needed corrections: the first titled the locally served build "the hosted page"; the second took `page-ready.png` before the wallet was connected and scanned with the standalone seed rule only (the demo sponsor's key, which the test never holds, needs the glued rule too); the third left two loopback URLs as bare links, which the evidence check cannot reach and reports as unchecked. Their fixtures were closed on the testnet like the committed ones (demo, serve, drift): `GCUXYTLEC4WEVSJGPVRBVTWCF3EBI76FKH57KJ6CKAFLAFRPENB6RYRK`, `GDCLLMCUX4LTNTUZCIWGG5VR4VFGC2353T4WW6RY5YCYHSVR7KTM366Q` and `GAJGIXKJQRNFNAXLVUKT6ZYK4C3P4IOX7YK4KGSIWDHIALOUON4COIMQ` in the first run; `GD55WNQR3D6ZIKGCEAFG2KEDYLRXC2JTCKWU5CBCTSCCYBF7HSDQSC6P`, `GATKKKBA7F2BWW6QTFPJ7NLKSJH2KPQAYJNBE6W4RZNBANRPWACGRBQP` and `GAU744ENG6BTVWIN7VOF6DEU4Y5WMCIPYRJIWF5QVM4HIBIRUWZWRVDX` in the second; `GABJ7ET5SCY3RND54TJ5IBD2HSLP75EPDYLNBM2MHAXERLE4PLQZQEJL`, `GCFLAXMGV7COP6DFKLP5LU5OCN6744WHXTCI7EK6OKZAHLJ2DDFVB2T6` and `GBBHDLFRPVVRGJ4OFYNHWL2WI3QB4EVWRE7PFQCTYF4ASBKNGDV4YFL5` in the third.
- Playwright reports a dedicated worker's requests on the page: the demo sponsor's Friendbot request is in `requests.txt`.

### File List

- `web/e2e/live.spec.ts` (three live tests), `web/e2e/helpers/evidence.ts` (new)
- `evidence/runs/20261205T111911Z-e6-page-demo/`, `evidence/runs/20261205T112017Z-e6-page-serve/`, `evidence/runs/20261205T112142Z-e6-page-drift/` (new)
- `evidence/instaward-2/README.md`

## Change Log

- 2026-12-05: the page's three live closes with their evidence; the evidence package's transaction chains for them.
