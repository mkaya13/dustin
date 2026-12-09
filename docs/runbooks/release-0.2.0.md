# Runbook: releasing 0.2.0 with npm provenance

For the builder and the agent.

- **The builder** configures npm and GitHub, pushes the tag and approves the run.
- **The workflow** [`.github/workflows/release.yml`](../../.github/workflows/release.yml) publishes.
- **The agent** checks the published package and records it.

The release candidate itself is story E6-S7: the version in `package.json` and the CHANGELOG's `[0.2.0]` section. The 0.1.0 release, published by hand, is [`release.md`](release.md).

**State on 2026-12-05:** nothing is configured and nothing is published. 0.2.0 is being built.

## How the release publishes

**The trigger.** A pushed tag `v*.*.*` in the repository itself. Never a pull request, never a fork.

**The method: npm trusted publishing (OIDC).** npm recommends it over tokens ([trusted publishing](https://docs.npmjs.com/trusted-publishers)):

- No long-lived npm token exists anywhere. The npm CLI exchanges the job's short-lived identity token for a publish credential.
- npm generates the provenance statement automatically, for a public package published from a public repository.
- It needs npm 11.5.1 or later and Node 22.14.0 or later (the workflow uses Node 24), and a GitHub-hosted runner.
- The workflow still passes `--provenance`, so the token alternative below produces provenance too.

**What it refuses.** The workflow publishes nothing when:

- npm is older than 11.5.1;
- the tag is not `v` followed by the version in `package.json`;
- the tagged commit is not one of `main`'s own commits (on its first-parent line, so not a commit inside a merged branch);
- the version is already on npm;
- any gate fails.

**Two jobs.** The publish credential never meets the code that the gates run (closing review of 2026-12-05):

- `verify` has a read-only token and no identity token. It runs the gates and packs the tarball.
- `publish` is the only job that may request the identity token. It runs no code of the package or of its dependencies: no `npm ci`, no lifecycle script. A dependency's install script, a test or a build step therefore never runs where the credential can be obtained.

**The gates,** in `verify`, on the tagged commit, in order: `npm ci`, `npm audit signatures`, `lint`, `format:check`, `typecheck`, `build`, `typecheck:examples`, `test`, `check:package`, and `npm audit --omit=dev --audit-level=high`. These are the offline CI's gates. Then `npm pack --ignore-scripts` packs that build as it is, and the tarball is uploaded as the run's artifact `package` with its SHA-256.

**The publish,** in `publish`, once the environment's reviewer approves:

- it downloads the tarball, and refuses it unless its SHA-256 is the one `verify` packed;
- then `npm publish ./package/<tarball> --provenance --access public --ignore-scripts`, with the dist-tag `next` for a prerelease version such as `0.2.0-rc.1`, and `latest` otherwise;
- npm runs no lifecycle script when it publishes a tarball, so the bytes published are the bytes the gates checked.

**Why not staged publishing.** `npm stage publish` would hold the version for an approval on npmjs.com ([staged publishing](https://docs.npmjs.com/staged-publishing)). It needs a newer npm, and its documentation does not say whether a staged version keeps its provenance. The approval is therefore the GitHub environment's required reviewer instead.

## The builder: once, before the first release

### 1. The trusted publisher on npmjs.com

Sign in to npmjs.com as the account that owns the package, with 2FA. Open the package `@mkaya13/stellar-dustin`, then Settings, then Trusted publishing, and choose GitHub Actions. Every field is case-sensitive and must be exact:

| Field | Value |
|---|---|
| Organization or user | The owner part of the repository's address, <https://github.com/mkaya13/dustin> |
| Repository | `dustin` |
| Workflow filename | `release.yml` (the file name only, not the path) |
| Environment name | `npm-publish` |
| Allowed actions | Tick direct publishing with `npm publish`. A configuration created after 2026-09-03 allows only `npm stage publish` unless this is ticked, and this workflow runs `npm publish` |

**Create it shortly before you push the tag.** A configuration that no publish has validated expires 48 hours after it was created ([GitHub changelog, 2026-10-02](https://blog.github.com/changelog/2026-10-02-unvalidated-npm-trusted-publishing-configurations-now-expire/)).

### 2. The `npm-publish` environment on GitHub

In the repository's Settings, open Environments and add `npm-publish` ([managing environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)):

- **Required reviewers:** the builder. Each release run then waits for your approval before anything is published.
  - Do not tick "Prevent self-review" while you are the only reviewer and also push the tag: you could not approve your own run.
- **Deployment branches and tags:** "Selected branches and tags", with one rule of type Tag and the pattern `v*.*.*`.

Create the environment before the first run. A run that names an environment that does not exist creates it without any protection rules.

### 3. The repository field and visibility

- `package.json` has `repository.url` = `git+https://github.com/mkaya13/dustin.git`. npm checks that this matches the repository the provenance names, so keep it as it is.
- The repository must stay public: npm generates provenance only from a public repository.

### 4. After the first successful publish

In the package's Settings on npmjs.com, open Publishing access and select "Require two-factor authentication and disallow tokens". This is npm's recommendation once trusted publishing works. Then revoke any old publish token.

## The alternative: a granular access token (documented, not configured)

Use this only if trusted publishing cannot be used.

1. **Create the token.** On npmjs.com, generate a granular access token:
   - read and write, for the package `@mkaya13/stellar-dustin` only;
   - an expiry of at most 90 days;
   - "Bypass 2FA" ticked: a write token enforces 2FA by default, and a CI job cannot type a one-time code.

   Sources: [GitHub changelog, 2025-11-05](https://blog.github.com/changelog/2025-11-05-npm-security-update-classic-token-creation-disabled-and-granular-token-changes/), [access tokens](https://docs.npmjs.com/creating-and-viewing-access-tokens).
2. **Store it.** On GitHub, save it as an environment secret of `npm-publish` named `NPM_TOKEN`.
3. **Pass it to the publish step.** In `release.yml`, give the "Publish with provenance" step:

   ```yaml
   env:
     NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
   ```

   `setup-node` already writes the `.npmrc` that reads `NODE_AUTH_TOKEN` (its `registry-url`). The npm CLI tries trusted publishing first and falls back to the token, and `--provenance` still produces the provenance statement because the `publish` job has `id-token: write`.
4. **Revoke the token** after the release.

## The builder: each release

1. **The version on `main`.** The release candidate's pull request (story E6-S7) sets `package.json` to `0.2.0` and dates the CHANGELOG's `[0.2.0]`. It is merged into `main` with CI green.
2. **Tag the merge commit, and push the tag:**

   ```bash
   git switch main && git pull --ff-only && git status --short   # nothing listed
   node -p "require('./package.json').version"                   # 0.2.0
   git tag -a v0.2.0 -m "@mkaya13/stellar-dustin 0.2.0"
   git push origin v0.2.0
   ```

3. **Watch the run and approve it.**
   - On GitHub: the Actions tab, workflow "Release", the run for `v0.2.0`; approve `npm-publish` when it asks.
   - With the GitHub CLI, signed in to the account that owns the repository: `gh run list --workflow release.yml --limit 1`, then `gh run watch <run id>`.
4. **Check the npm page.** `https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0` shows 0.2.0 and its provenance: the source commit and the workflow run that built it.
5. **Check the signatures, as a user would:**

   ```bash
   T="$(mktemp -d)" && cd "$T" && npm init -y >/dev/null
   npm install @mkaya13/stellar-dustin@0.2.0
   npm audit signatures                # verified registry signatures, and verified attestations with the package among them
   npx --no-install dustin --version   # 0.2.0
   ```

6. **Tell the agent** "0.2.0 is published", with the run's address and the output of `npm view @mkaya13/stellar-dustin@0.2.0 version dist.integrity dist.attestations`.

### If the run fails

- **The job `verify` failed, or `publish` stopped before its last step.** Nothing was published.
  1. Fix the cause on `main` through a pull request.
  2. Move the tag: `git tag -d v0.2.0 && git push origin :refs/tags/v0.2.0`, then tag the new commit and push it.

  A tag may move only while it has published nothing.
- **The publish step failed to authenticate.** Check the trusted publisher on npmjs.com:
  - its fields, which must be exact;
  - its age, since it expires after 48 hours unvalidated;
  - that direct `npm publish` is allowed.

  Then re-run the failed job from the run's page.
- **npm accepted the package.** The version is published and can never be replaced. A fix ships as 0.2.1.

## The agent: after the publish

1. **Check what the registry serves.**

   ```bash
   npm view @mkaya13/stellar-dustin@0.2.0 version dist.tarball dist.integrity dist.attestations
   git rev-list -n 1 v0.2.0   # must equal the commit the provenance names, printed by the next line
   curl -s "$(npm view @mkaya13/stellar-dustin@0.2.0 dist.attestations.url)" | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const a = JSON.parse(s).attestations.find((x) => x.predicateType.startsWith("https://slsa.dev/provenance/")); const statement = JSON.parse(Buffer.from(a.bundle.dsseEnvelope.payload, "base64").toString("utf8")); console.log(statement.predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit); })'
   ```

   The workflow publishes a tarball, for which npm may record no `gitHead` (0.1.0, published from a directory, has one). The commit is named by the provenance statement instead, whose signature `npm audit signatures` checks. The npm page shows the same commit under Provenance.

   Then repeat the checks of [`release.md`](release.md), step 1, for 0.2.0:
   - the published tarball's file list against `check:package`;
   - the install into an empty project, and `npx --no-install dustin --version`;
   - `npm audit signatures`.

   Stop and tell the builder if a file list, the commit or the version differs.
2. **The GitHub release, on the builder's word.** The notes come from the CHANGELOG with the `awk` line of [`release.md`](release.md), step 3, with `0\.2\.0` in place of `0\.1\.0`. Then:

   ```bash
   gh release create v0.2.0 --draft --verify-tag --title "@mkaya13/stellar-dustin 0.2.0" --notes-file "$T/notes.md"
   ```

   The builder publishes the draft.
3. **The links, in one commit.** Replace the `<pending: ...>` slots the release settles, and only those. `grep -rn '<pending:' evidence/instaward-2 evidence/pilot docs` lists them before and after.

   | File | What changes |
   |---|---|
   | `evidence/instaward-2/README.md` | Deliverable 2: the npm page of 0.2.0 with its provenance, in the checklist, in 6.1 and in the tracker |
   | `docs/pilot/README.md`, `docs/pilot/support.md` | How the pilot developer gets 0.2.0: `npx @mkaya13/stellar-dustin@0.2.0` |
   | `README.md`, `CHANGELOG.md` | The status line and the release date, by their owner (story E6-S7) |

4. **The gates.**
   - `npm run format:check`, `npm run lint`, `npm run typecheck` and `npm test`.
   - `npm run evidence:check -- evidence/instaward-2/README.md`. The npm page may answer HTTP 403 to an automated check; that is reported as unchecked, so open it in a browser.

## Sources

- npm trusted publishing (the fields, allowed actions, automatic provenance, "disallow tokens"): https://docs.npmjs.com/trusted-publishers
- npm provenance statements: https://docs.npmjs.com/generating-provenance-statements
- npm staged publishing: https://docs.npmjs.com/staged-publishing
- `npm audit signatures`: https://docs.npmjs.com/cli/v11/commands/npm-audit
- `npm publish` (`--tag`, `--provenance`, `--access`): https://docs.npmjs.com/cli/v11/commands/npm-publish
- GitHub, events that trigger workflows (a tag push, `github.ref_name`): https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- GitHub, deployments and environments (required reviewers, tag rules): https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
