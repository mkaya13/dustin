# Pilot feedback log

The written feedback of developers outside the project who ran Dustin on testnet with their own sponsor key (SOW Deliverable 3). Each row summarises one pilot session or one written reply.

How a row is written:

- **No names.** Pilot developers are P1, P2 and so on. A row names no person, team, company or product.
- **Only with consent.** Section F of the [feedback form](../../docs/pilot/feedback-form.md) asks for it.
- **The full reply is not committed.** It stays with the builder and goes to the chapter lead directly.
- **"What changed"** records the fix made in the [pilot guide](../../docs/pilot/README.md), the integration notes or the code because of the row, with its commit.

**State on 2026-12-10: one pilot developer, P1, ran the pilot and sent back the feedback form, with consent to this summary, to a quoted sentence and to their closes appearing in the evidence package.** The feedback of five people on 0.1.0, given before this Instaward, is in the [call notes](call-notes.md); it is not pilot feedback.

| # | Week | Pilot developer | Path (CLI, page and wallet, or bundle) | Accounts closed / attempted | What worked | What they hit (step, code) | What changed | Consent to publish |
|---|---|---|---|---|---|---|---|---|
| 1 | Buffer | P1 | CLI with `--sponsor-url`, their own sponsor through `dustin sponsor serve` | 10 / 10 ([the closes](README.md#the-pilots-closes)) | Every fixture, close and check ended with exit code 0. Their sponsor paid every fee and refused nothing. About 25 minutes to the first closed account; each close took 13 to 19 seconds | Getting 0.2.0, before Dustin itself: the npm install was the hardest step, with too much technical detail on screen. The run's record ([`p1/summary.md`](p1/summary.md), section 7) found three faults in the guide: a relative tarball path fails when a parent directory is an npm project (npm `ENOENT`, exit code 254); the npm dist-tag `next` the guide offers does not exist; step 1's command runs 0.1.0, not 0.2.0 | The guide, on 2026-12-10: the tarball alias with an absolute path; where a release candidate comes from; step 1 run with 0.2.0; the wallet's fee warning on the page path ([pilot guide](../../docs/pilot/README.md)) | yes: summary, quote, and the closes in the evidence package |

### P1's answers, summarised

From P1's feedback form, with their consent. Questions 8 to 14 (the plan, the signing prompts, the sponsor's limits) were not answered.

- **Setup (questions 5 to 7):** about 25 minutes from the start to the first closed account. The longest and most confusing part was the installation with npm. P1 saw nothing wrong in the guide.
- **Fit (questions 15 to 18):** not a tool for every day, but useful to someone who holds many wallets. To integrate it, P1 would want a simple front end: today it looks like an npm package only, and that is also what would stop them. P1 would use it again but would not recommend it: "it is a hard project to explain".

## Totals

Filled in on 2026-12-10 from the rows above; read by the [customer development plan](../../docs/customer-development-plan.md#measures).

| Measure | Value |
|---|---|
| Pilot developers outside the project who ran Dustin | 1 (P1) |
| Accounts closed with the pilot's own sponsor as `fee_account` | 10 |
| Written replies received | 1 (P1's feedback form) |
| Fixes to the guide, the notes or the code made from the feedback | 4, all in the [pilot guide](../../docs/pilot/README.md) (row 1, "What changed"). The [builder's rehearsal](README.md#the-builders-rehearsal-of-the-pilot-guide) needed none |
| Policy refusals met, by guard | none: P1's sponsor signed all 30 fee bumps and refused nothing |
