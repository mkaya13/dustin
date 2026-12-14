# Story 6.5: Docs, pilot, discovery and release (the second Instaward)

Status: done

## Story

As the builder,
I want the second Instaward's documents, kits and release automation written before the live work starts,
so that:

- the chapter lead can read the sponsor's rules without code;
- a developer outside the project can run Dustin with their own sponsor from a guide;
- every discovery call asks the same questions;
- 0.2.0 is published from a tag with npm provenance;
- the evidence package already has a slot for everything that has yet to happen.

This story covers SOW Deliverable 2 (the policy page, the release with provenance) and Deliverable 3 (the pilot kit, the discovery kit, the feedback log, the customer development plan), and prepares the evidence of Deliverable 1 ([`docs/instaward-2/README.md`](../instaward-2/README.md), stories table). Under decision I2-10, the calls, the pilot, the recording, the video, the publish and the message to the chapter lead are the builder's. This story prepares each of them and fills in none.

## Acceptance Criteria

1. AC-E6-S5-1: **Then** `docs/instaward-2/sow.md` holds the SOW as submitted on 2026-11-05, in the style of `SUCCESSFUL_SOW.md` and without personal data. The acceptance and the actual sprint dates are `<pending: ...>` slots, and section 6.2's checklist is a table.
   - **Met.** Sections 1 to 9 and Appendix A follow the first SOW's copy.
     - The problem's three gaps, the objective, D1 to D3 with their "Why", the out-of-scope list, the budget of 200 hours at $25 with its four lines, the weekly plan, 6.1, and 6.2 as an unticked table.
     - Slots for the acceptance, the funds' date, the final deadline, the actual weeks, and the next step ticked in the signed copy.
     - Two notes are marked as notes on this copy: Freighter is now Varial, and the SOW's public figures are sourced in the customer development plan.
2. AC-E6-S5-2: **Then** `docs/sponsor-policy.md` is one page a non-technical reviewer can read. It covers what the sponsor pays for, what it refuses (the six shapes and the pairing rule in plain words), the caps and budgets with their defaults in stroops and XLM with stroops explained, the kill switch, the audit log, how a refusal looks, the protocol in a short box, and the links. It is indexed in `docs/README.md`.
   - **Met.**
     - The defaults are `DEFAULT_SPONSOR_LIMITS` (`src/sponsor/service.ts`).
     - The checks are listed in the order of decision I2-04, with rows G-01 to G-07 and the refusal each one gives: `SPONSOR_POLICY_REFUSED` with the guard names of `SponsorGuard`, `SPONSOR_DISABLED`, and HTTP 403, 503 and 400.
     - The limits are worked through on the first Instaward's recorded close: 15 counted operations, at most 150,000 stroops at the cap, and 666 such closes per day.
     - The page links the hub, `errors.md`, ADR-0008 (by its directory, since its file is another story's), the test matrix, the custody design and the pilot guide.
     - The index row is in the document map.
3. AC-E6-S5-3: **Then** `docs/sponsor-key-custody.md` gives the production custody design, not built: HSM or cloud KMS signing behind the `Signer` interface, key rotation, a low-balance hot sponsor topped up by a cold account, alerting on the audit log, the kill switch runbook, and the state on testnet today.
   - **Met.**
     - **KMS signing:** pure Ed25519 over the 32-byte transaction hash. AWS KMS uses `ECC_NIST_EDWARDS25519` with `ED25519_SHA_512` and `MessageType` `RAW` (not the prehash variant), Google Cloud KMS uses `EC_SIGN_ED25519`, and AWS CloudHSM uses `crypto sign ed25519`. There is an untested signer sketch with `tx.addSignature()`.
     - **The hot account's thresholds:** master weight 1, low 1, medium 2, high 2, and a cold signer of weight 2. A fee bump needs only the fee source's low threshold (CAP-15), so a stolen hot key can only burn the hot balance on fees.
     - **Rotation:** a new sponsor account, because `sponsorSigner()` checks the signature of `info.sponsor`. The old envelopes are waited out before the cold key sweeps the old account.
     - **Alerts and runbook:** alerts reconcile three records (the audit log, the key service's log, and the ledger's `fee_account`), and there is a seven-step kill switch runbook.
4. AC-E6-S5-4: **Then** the pilot kit exists. `docs/pilot/README.md` is the guide:
   - the prerequisites;
   - `npx @mkaya13/stellar-dustin fixture create --profile messy`, with its real output and files;
   - your own sponsor key, funded from Friendbot;
   - `dustin sponsor serve`;
   - the close from the CLI with `--sponsor-url`, or from the page with a wallet;
   - the explorer check that your sponsor paid;
   - what to send back.

   The written questions are in `docs/pilot/feedback-form.md`, and the builder's support in `docs/pilot/support.md`. Whatever is not final is marked so.
   - **Met.**
     - The fixture's flags and output lines are those of `src/cli/program.ts` and `src/cli/commands/fixture.ts`. The account's key is read from `keys.json` (`secrets.fixture`) without being printed.
     - The sponsor key comes from the Stellar CLI (`stellar keys generate ... --fund`) or from Stellar Lab.
     - `sponsor serve`'s start-up lines, origin flag, kill switch and audit log file, the page's panel labels and its receipt export were `<pending: ...>` slots naming stories E6-S3 and E6-S4 when the guide was first written; they were filled in once those stories were merged, and the guide's steps 3 and 4b now give them in full, with no slot left (closing review of 2026-12-05).
     - The check reads Horizon's `fee_account`, `source_account` and `fee_charged`.
     - The form has 22 questions, the last three asking for consent.
     - The support guide has the on-call slots and 21 symptoms with their causes and fixes, keyed to `docs/errors.md`. One of them is Chrome's Local Network Access prompt for a public page that calls `127.0.0.1`, which is sourced.
5. AC-E6-S5-5: **Then** `docs/discovery/README.md` holds the same questions for every call and the call procedure (consent, notes, anonymisation; nothing identifying in the repository; the full notes to the chapter lead directly). `docs/discovery/targets.md` lists ten candidate teams across the four segments, from public sources found through the Raven MCP, with links, why each fits, and the status "not contacted".
   - **Met.**
     - There are 17 open questions in six groups, the same groups as the call-notes template, and three consents asked at the start of a call.
     - The anonymisation list says what a summary never contains.
     - The ten teams are LOBSTR, xBull Wallet and the Stellar Wallets Kit, Varial, Scopuly, Pollar, Authline, Anclap, MYKOBO, Rise In and Encode Club. Every link answered 200 on 2026-12-05.
     - Third parties are named by project and URL only (canonical decision 15), and no contact is claimed.
6. AC-E6-S5-6: **Then** `evidence/pilot/README.md` says what the folder will hold and how. `feedback-log.md` and `call-notes.md` are visibly empty templates ("no entries yet"). `evidence/instaward-2/README.md` is the skeleton of the evidence package, mapped to SOW 6.1 and 6.2, with `<pending: ...>` slots for everything that needs the builder or a live run.
   - **Met.**
     - Every table under `evidence/pilot/` is empty, with "No entries yet.", and every count is a slot.
     - The package follows `evidence/README.md`: a plain-language checklist, 6.2 unticked, 6.1 row by row, the transaction chains, Appendix A with its calendar and tracker (each deliverable "in progress"), the builder's pending actions, what survives the reset, and how the page is checked.
7. AC-E6-S5-7: **Then** `docs/customer-development-plan.md` gives the segments, the hypotheses, what is known (the SOW's three public figures with sources, or marked as the builder's own), the first round's themes mapped to what this Instaward answers and what it does not, what this round tests, the measures, and an empty "What this round taught us (week 4)".
   - **Met.** All three figures are sourced; none is left as the builder's own:
     - "About 58,000 closures" is 58,388 mediator payments read on 2026-09-25 (market memo S4), read as closures under the memo's assumption 4. The address is given as text, because it is a mainnet URL. The API answered HTTP 402 on 2026-12-05, so it could not be re-read.
     - "An SCF RFP" is the Account Demolisher RFP, with its two awarded and three unawarded SCF #44 submissions.
     - "Wallets writing their own merge tools" is LOBSTR's Merge Tool and Scopuly's per-trustline cleanup, as the Account Demolisher submission cites it.
8. AC-E6-S5-8: **Then** `.github/workflows/release.yml`:
   - runs only on a pushed tag `v*.*.*`, never on a pull request or in a fork;
   - has the permissions `contents: read` and `id-token: write`;
   - pins checkout and setup-node by ci.yml's SHAs, with `registry-url` https://registry.npmjs.org;
   - runs `npm ci`, lint, format:check, typecheck, build, test and check:package, then `npm publish --provenance --access public`;
   - uses the publish method npm recommends, with the other one documented;
   - refuses to publish unless the tag is `v` + the version in package.json.

   `docs/runbooks/release-0.2.0.md` gives the builder's steps and the agent's.
   - **Met.**
     - **The method:** trusted publishing (OIDC), which npm recommends. It needs npm 11.5.1 or later, which the workflow checks, and Node 22.14 or later (Node 24 is used).
     - **What else it refuses:** a commit that is not on `main`, and a version already on npm.
     - **Gates added to the brief's list:** `npm audit signatures`, `typecheck:examples` and the production `npm audit`, as in CI.
     - **Prereleases** go to the dist-tag `next`.
     - **The environment** `npm-publish` carries the required reviewer.
     - **The runbook** covers the npm trusted publisher's fields (direct `npm publish` must be ticked for a configuration created after 2026-09-03, and an unvalidated configuration expires after 48 hours), the environment, "disallow tokens" after the first publish, the granular `NPM_TOKEN` alternative (at most 90 days, "Bypass 2FA"), a release step by step, what to do when a run fails, and the agent's checks.
     - **Checked by** actionlint, with shellcheck, with no finding. It has not run: no tag has been pushed.
9. AC-E6-S5-9: **Then** `docs/runbooks/wallet-close-recording.md` tells the builder how to record the close from the hosted page with Varial or another kit wallet on testnet: the fixture, the key imported into a throwaway wallet, the demo sponsor, each signature, and the hashes captured. It also gives the 60-second storyboard and where the files go (`evidence/demo/`, the first video's YouTube channel).
   - **Met.** The import happens off camera. Horizon's records are captured into a run directory before the reset, and the storyboard has seven shots with their captions. The page's labels were marked not final in the first draft; the runbook now quotes the merged panel's labels and carries no such mark (closing review of 2026-12-05).
10. AC-E6-S5-10: **Then** `docs/runbooks/chapter-lead-message-instaward-2.md` holds the closing message in English and Turkish, with slots for the links.
    - **Met.** It has the before-sending steps. Every link that does not exist yet, every count and date, and the signature are slots. No personal name is in either version.
11. AC-E6-S5-11: **Then** this story file follows an existing story's structure, with the status `review`.
    - **Met.**
12. AC-E6-S5-12: **Then** nothing is fabricated: no call, pilot, feedback, release or video is claimed. The committed text names no person, email, username or local path, and is in English but for the Turkish copy of the message. The files pass `npm run evidence:check`, or the reason is given.
    - **Met.** The last run, on the 18 Markdown files of this story (the 17 written or edited, and this file), found every link ok, with exit 0 (Completion Notes).

| AC | Checks |
|---|---|
| 1 to 7, 9 to 11 | A reading of the documents against the brief; `npm run evidence:check` on every Markdown file of the story |
| 8 | `actionlint .github/workflows/release.yml` (shellcheck included); the version comparison of the npm check tried on 11.6.2, 11.5.1, 11.5.0, 10.9.4, 12.0.0 and 11.10.0; `npm audit signatures` run once on the installed tree (all verified); the first real run is the 0.2.0 tag |
| 12 | `npm run evidence:check`; a scan for raw angle-bracket text that GitHub would hide; the gates `npm run format:check` and `npm run lint` before every commit |

## Tasks / Subtasks

- [x] Task 1: the SOW copy and the one-page sponsor policy, indexed
- [x] Task 2: the custody design
- [x] Task 3: the pilot kit (guide, form, support) and the empty `evidence/pilot/` templates
- [x] Task 4: the discovery kit and the ten candidate teams, from public sources found through Raven
- [x] Task 5: the customer development plan, with the SOW's public figures sourced, and the evidence package skeleton
- [x] Task 6: the release workflow and its runbook
- [x] Task 7: the wallet-close recording runbook and the message to the chapter lead
- [x] Task 8: this story, `npm run evidence:check` on every file

## Dev Notes

- **Trusted publishing, not a token.** npm's documentation recommends trusted publishing over tokens, generates provenance by itself for a public package from a public repository, and asks for "Require two-factor authentication and disallow tokens" once it works. Two details decide the builder's settings:
  - a configuration created after 2026-09-03 allows only `npm stage publish` unless direct `npm publish` is ticked;
  - an unvalidated configuration expires 48 hours after it was created.

  Staged publishing is not used: its documentation does not say whether a staged version keeps its provenance. The approval is the GitHub environment's required reviewer instead.
- **The token path stays possible.** `--provenance` stays in the publish command, so the token alternative keeps provenance too; the npm CLI tries OIDC first and falls back to `NODE_AUTH_TOKEN`.
- **The dist-tag `next`** for a version with a hyphen, so that a release candidate can never become `latest`.
- **The `main` check** needs the whole history (`fetch-depth: 0`); the job token is still not kept on disk.
- **The sponsor cannot be rotated in place.** `sponsorSigner()` checks the answer's signature against `info.sponsor`, so under protocol 1 the sponsor's signing key must be its account's master key. The custody design rotates by a new account, and names a non-master signer as a possible later protocol change.
- **The low-threshold operations** are taken from the list of operations: Allow Trust, Set Trust Line Flags, Bump Sequence, Claim Claimable Balance, Extend Footprint TTL and Restore Footprint. The signatures page itself only points there.
- **The page and a local sponsor.** The hosted page calling `http://127.0.0.1` meets Chrome's Local Network Access prompt from Chrome 142 (Chrome's post of 2025-06-09, updated 2025-09-29, covers loopback). Other browsers are described only as "may refuse", since none was tried.
- **The 58,000 figure.** StellarExpert's account API now answers HTTP 402, so the market memo's dated reading of 2026-09-25 is the source. Its URL is a mainnet address, which `evidence:check` refuses as a link, so it is quoted in a code span.
- **ADR-0008** is written by another story under a file name not known here, so the policy page links the `adr/` directory and names the ADR in text.
- **Week 1 of the SOW** names the chapter network and the Stellar developer Discord as sources for the ten teams. Neither was searchable here, so the list rests on public directory and SCF pages only, and says so.

### References

- `docs/instaward-2/README.md` (decisions I2-01 to I2-10; the policy table; the protocol); `src/sponsor/protocol.ts`, `src/sponsor/service.ts`, `src/sponsor/remote.ts`, `src/sponsor/signer.ts`; `SUCCESSFUL_SOW.md`; `evidence/README.md`; `scripts/evidence-check.mjs`; `docs/runbooks/release.md` and `chapter-lead-message.md`; `.github/workflows/ci.yml`; `docs/analysis/market-and-integrators.md`; `docs/errors.md`; `docs/next-steps/mainnet-readiness.md`; `src/cli/program.ts`, `src/cli/commands/fixture.ts`.
- npm trusted publishing: https://docs.npmjs.com/trusted-publishers; staged publishing: https://docs.npmjs.com/staged-publishing; the GitHub changelogs of 2026-10-02 and 2025-11-05 (cited in the runbook).
- CAP-15: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0015.md; list of operations: https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations
- AWS KMS Sign: https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html; Google Cloud KMS algorithms: https://docs.cloud.google.com/kms/docs/algorithms
- Chrome Local Network Access: https://developer.chrome.com/blog/local-network-access

## Dev Agent Record

### Completion Notes List

- **Gates before each commit:** `npm run format:check` and `npm run lint` passed (exit 0). Prettier ignores Markdown, so of this story's files it formats only `release.yml`, which it left unchanged.
- **`actionlint .github/workflows/release.yml`:** 0 errors, with shellcheck available.
- **`npm run evidence:check` on 2026-12-05, two runs:**
  - on the 17 Markdown files written or edited: 238 links, 238 ok, exit 0;
  - then on the same files with this story added, 18 in all: 247 links and 0 listed transaction hashes; 247 ok, 0 gone, 0 skipped, 0 failed, 0 unchecked; exit 0.
  - Links to pages that will exist only later are written as `<pending: ...>` slots in code spans, which the check skips: the npm page of 0.2.0, the wallet-close video, the run directories, and the files on GitHub's `main`.
- **Nothing ran against the testnet or the registry,** but for GET requests: the link check, and `npm audit signatures` on the installed tree.

### File List

- `docs/instaward-2/sow.md`, `docs/sponsor-policy.md`, `docs/sponsor-key-custody.md`, `docs/customer-development-plan.md` (new)
- `docs/pilot/README.md`, `docs/pilot/feedback-form.md`, `docs/pilot/support.md` (new)
- `docs/discovery/README.md`, `docs/discovery/targets.md` (new)
- `evidence/pilot/README.md`, `evidence/pilot/feedback-log.md`, `evidence/pilot/call-notes.md`, `evidence/instaward-2/README.md` (new)
- `.github/workflows/release.yml`, `docs/runbooks/release-0.2.0.md`, `docs/runbooks/wallet-close-recording.md`, `docs/runbooks/chapter-lead-message-instaward-2.md` (new)
- `docs/stories/6-5-docs-pilot-discovery-release.md` (new)
- `docs/README.md` (index rows of the document map only)

## Change Log

- 2026-12-05: every document of the story, the release workflow, the gates and the link check. Status: review.
- 2026-12-05, closing review: the notes of AC-E6-S5-4 and AC-E6-S5-9 describe the filled guide and runbook; the release workflow split into a job that runs the gates and packs the tarball and a job that alone may request the identity token and publishes that tarball with no code of the package running (`docs/runbooks/release-0.2.0.md` follows).
- 2026-12-05: Status: done, after the closing review ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md), findings R1, R2 and D1 to D6). The people's actions of the pilot and the discovery stay the builder's, with their slots in the evidence templates.
