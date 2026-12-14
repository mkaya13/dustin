# Story 6.7: The 0.2.0 release candidate and the closing review

Status: in-progress

## Story

As the builder,
I want version 0.2.0 prepared with its CHANGELOG, every gate green on the final code, and the second Instaward's code reviewed by independent layers with every finding settled,
so that I can move the branch to `main` and publish from a tag knowing what the release holds and what it leaves out.

The hub's story E6-S7 ([`../instaward-2/README.md`](../instaward-2/README.md)): `package.json`, `CHANGELOG.md`, `docs/reviews/`. The publish itself is the builder's (decision I2-10), through the release workflow and its runbook ([`../runbooks/release-0.2.0.md`](../runbooks/release-0.2.0.md)).

## Acceptance Criteria

1. AC-E6-S7-1: **Then** `package.json` says 0.2.0 and the CHANGELOG's `[0.2.0]` section lists what was added, changed, fixed and secured since 0.1.0, marked "Unreleased" until the builder publishes it.
   - **Met.** `package.json` says `0.2.0` (b512927). The CHANGELOG's `[0.2.0] - Unreleased` section has Added, Changed, Fixed and Security. It names the closing review, and its entries describe the code after the review's fixes (c767a78, ae80b3b).
2. AC-E6-S7-2: **Then** the package's contents are checked: `npm run check:package` and the file list of `npm pack --dry-run`.
   - **Met.** On the final commit, `npm run check:package` passes with 26 files: `CHANGELOG.md`, `LICENSE`, `README.md`, the 20 files of `dist/` (the ES and CommonJS builds of the library and of `testing`, their type declarations, the CLI and the maps), `package.json` and the two schemas. `npm pack --dry-run` lists the same 26 files, 1.3 MB packed and 4.9 MB unpacked. 0.1.0 on npm has 26 files too (3.6 MB unpacked), of the same kinds; no source, test, evidence or secret file is in the list.
3. AC-E6-S7-3: **Then** the closing review is written to `docs/reviews/2026-12-05-instaward-2-review.md`: independent layers over the code of the second Instaward against the SOW, the hub's decisions, the sponsor policy and the stories; every finding fixed with a test, deferred with its reason written where a user reads it, or dismissed with its reason.
   - **Met.** [`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md): five layers over `c031e4f..a95f6f7` (56 commits, 48 files of code). Their 71 findings and the live runs' 2 make 54 entries: 46 fixed, 6 deferred into `docs/sponsor-policy.md`, `docs/web-demo.md`, `docs/integration-notes.md` and `docs/errors.md`, and 2 dismissed. Merging and the gates found 2 more (X1, the clock allowance; X2, `follow-redirects`), both fixed. The fixes came from four worktrees, merged in `abedfc6`, `40d6e2a`, `da56b8b` and `55bff9f`.
4. AC-E6-S7-4: **Then** every gate passes on the final code: at the root lint, the format check, typecheck, the offline tier, the build and the package check; in `web/` lint, typecheck, the unit tests, the build, the bundle check and the offline Playwright suite.
   - **Met.** On `d3f77d2`, the last commit that changes code:
     - At the root: lint, the format check, typecheck, 140 files and 1,444 tests, the build, the examples' typecheck, `check:package`, `npm audit --omit=dev --audit-level=high` and `npm audit signatures`.
     - In `web/`: lint, typecheck, 12 files and 112 tests, the build, `check:bundle`, and Playwright with 58 passed and 6 skipped (the live tests).
     - On the testnet, the six live runs of story E6-S6.

     The format check and lint pass again on the final commit, which changes documents and evidence only. The review's section "Gates on the final code" has the figures.
5. AC-E6-S7-5: **Then** 0.2.0 is on npm with its provenance.
   - The builder's action, after the branch is on `main` ([`../runbooks/release-0.2.0.md`](../runbooks/release-0.2.0.md)): <https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0>, published on 2026-12-14 by [the release workflow's run 49305580488](https://github.com/mkaya13/dustin/actions/runs/49305580488) from the tag `v0.2.0`; its provenance names the commit `65101c7` on `main` and `.github/workflows/release.yml`.

## Dev Agent Record

### Debug Log References

- The release workflow's audit gate would have failed on the merged code: `follow-redirects` 1.16.0, through `axios` and `@stellar/stellar-sdk`, has three high advisories. The lockfile now holds 1.16.3, and nothing else in it changed (finding X2).
- The web demo's own dependencies carry 27 npm audit advisories (9 high), all in the wallets kit's tree. They reach none of the built page's code (ADR-0009) and are not a gate; the kit's suggested fix is a downgrade to 1.9.5.
- `release.yml` cannot be run here: the branch has no remote. Its two jobs were checked by reading them, and the runbook follows them.

### File List

- `package.json` (0.2.0), `package-lock.json` (`follow-redirects` 1.16.3), `CHANGELOG.md`
- `.github/workflows/release.yml`, `docs/runbooks/release-0.2.0.md`
- `docs/reviews/2026-12-05-instaward-2-review.md` (new)
- The review's fixes, listed in the review with their commits; the documents that follow them: `README.md`, `docs/errors.md`, `docs/integration-notes.md`, `docs/sponsor-policy.md`, `docs/sponsor-key-custody.md`, `docs/pilot/README.md`, `docs/web-demo.md`, `docs/test-matrix.md`, ADR-0008, ADR-0009, the hub, and stories E6-S2 to E6-S6

## Change Log

- 2026-12-05: version 0.2.0 and its CHANGELOG section (b512927).
- 2026-12-05: the closing review ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md)). The release workflow was split into two jobs and checks main's first-parent line; the fixes of four areas were merged; `follow-redirects` went to 1.16.3; the CHANGELOG describes the code after its fixes. Every gate passes on the final code. Status: in-progress until the builder publishes 0.2.0 (AC5).
