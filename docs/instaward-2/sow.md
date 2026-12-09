# Stellar Instawards: Statement of Work (second Instaward, submitted)

> Status: **Accepted** (submitted on 2026-11-05; the acceptance date is not recorded in this public copy; held by the builder and the chapter lead). Awarded budget: **$5,000**.
> Personal names and contact details are left out of this public copy, as the repository rules require. The signed SOW held by the ambassador chapter is authoritative.
> Actual sprint window: the date the funds were received and the final delivery deadline are not recorded in this public copy; held by the builder and the chapter lead. The suggested dates in section 1 are the only ones this copy states.
> Program: Stellar Instawards, through the Stellar Türkiye ambassador chapter. The first Instaward's accepted SOW is [`SUCCESSFUL_SOW.md`](../../SUCCESSFUL_SOW.md). The hub for this Instaward's work is [`README.md`](README.md), and its evidence package is [`evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md).

## 1. Project & Team Information

| Field | Details |
|---|---|
| Project Name | Dustin |
| Builder / Team Name | the builder (solo) |
| Primary Contact | the builder; contact details are held off-repository |
| Ambassador Chapter | Stellar Türkiye |
| Ambassador Chapter Lead | the chapter lead; name held off-repository |
| Date Submitted | 2026-11-05 |
| Suggested Sprint Start Date | 2026-11-10. Thirty days end on 2026-12-09, a week before the testnet reset of 2026-12-16 |
| Earlier Instaward | The first one: SOW accepted ([`SUCCESSFUL_SOW.md`](../../SUCCESSFUL_SOW.md)), evidence sent to the chapter lead on 2026-10-17 |

## 2. Instawards Overview & Intent

### 2.1 Instawards Purpose (for Builder Context)

Instawards are designed to support short, clearly scoped, execution-focused work that helps a project make tangible progress toward building on Stellar. Instawards are meant to fund specific, achievable outcomes that can be completed and demonstrated within 30 days or less. This SOW represents a shared commitment between the Builder and the Ambassador Chapter Lead on what will be delivered, why it matters, and how success will be verified.

## 3. Problem Statement & Objective

### Problem Being Addressed

In the first Instaward the builder built Dustin and closed a deliberately messy testnet account. The account held zero spendable XLM, four trustlines with dust, two open offers and a data entry, and a sponsor paid every fee. The evidence went to the chapter on 2026-10-17, version 0.1.0 is on npm, and the repository is tagged `v0.1.0`. Three gaps remain:

1. **The CLI needs the account's secret key in an environment variable.** No wallet or anchor can ship that. Their users' keys live in a wallet and must stay there.
2. **Whoever pays the fees needs limits.** Without them, anyone could make the sponsor pay for transactions that have nothing to do with closing an account, or drain it with thousands of tiny closes.
3. **Nobody but the builder has run Dustin.** Nobody has integrated it or said what is missing.

### Objective of This Instaward

After 30 days:

- A user can close a messy testnet account from the browser, signing with their own wallet (Freighter, or any wallet behind the Stellar Wallets Kit). A separate sponsor process pays the fees under published caps.
- The sponsor limits are in 0.2.0 on npm.
- At least one developer who is not the builder has run Dustin on testnet with their own sponsor key and given written feedback.

Note on this copy: Freighter is now called Varial ([Stellar docs, "Varial Wallet"](https://developers.stellar.org/docs/build/guides/freighter)). The SOW's wording is kept as it was submitted.

## 4. Scope of Work (30-Day Deliverables)

> Important guidance: This scope must be achievable within 30 calendar days. If the work feels larger, it should be reduced or split into more achievable phases.

### 4.1 In-Scope Deliverables

#### Deliverable 1 — Wallet signing (SEP-43 through the Stellar Wallets Kit)

The signer is split in two. The closing account signs each inner transaction in the user's wallet, and the integrator's sponsor wraps it in a fee bump. The hosted plan-only page gets the execute path: plan, read the plan, sign each transaction in the wallet, and watch the hashes land. The CLI gets an unsigned-XDR export. Testnet only.

**Why this matters:** Without it, "close account" stays a link to a web form that asks for a secret key. With it, a wallet can put the feature in its own UI, and the secret never leaves the wallet.

#### Deliverable 2 — Sponsor limits, then 0.2.0

The sponsor wraps only transactions the closing account has already signed. It signs only the operation shapes a close needs: cancel an offer, dispose of a balance, drop a trustline or a data entry, merge. The limits are:

- a fee cap per transaction;
- a budget per close and a budget per day;
- a kill switch;
- a log of every hash the sponsor paid for.

Each guard gets one row in the test matrix. Version 0.2.0 is published with npm provenance.

**Why this matters:** A key that pays fees is a target. No integrator puts theirs behind a button without these limits.

#### Deliverable 3 — Pilot and customer discovery

- **A pilot kit:** one command builds a messy testnet account, and a short guide explains how to run Dustin with your own sponsor key.
- **Conversations with at least five teams** (wallets, onboarding SDKs, anchors, bootcamp organisers), with the same questions each time.
- **A pilot run:** at least one developer outside the project runs Dustin on testnet with their own sponsor key, aiming for 10 accounts.
- **A feedback log**, and the integration guide fixed from what the pilot developers hit.
- **To close the month:** a 60-second video of the wallet close, and the evidence package.

**Why this matters:** Everything known about demand comes from public numbers: about 58,000 closures through StellarExpert's tool, an SCF RFP on this exact topic, and wallets writing their own merge tools. A first real user and real feedback are needed. This is also what the Customer Development Plan asks for.

Note on this copy: the public figures above are sourced, with their dates and limits, in [`docs/customer-development-plan.md`](../customer-development-plan.md#what-is-known).

### Out of Scope (Explicitly Not Included)

- Mainnet.
- A hosted fee-bump relay service. It is phase 3 of the roadmap and needs its own design decision.
- Production custody of the sponsor key: HSM or cloud KMS signing is documented as a design, not built ([`docs/sponsor-key-custody.md`](../sponsor-key-custody.md)).
- Contract (C) accounts, liquidity pool withdrawal, claimable balances, and multisig accounts with raised thresholds. As in 0.1.0, these are detected and reported, not automated.
- A mediator account for exchange destinations that reject account merges.
- A wallet's own UI beyond the demo page.

### 4.2 Deliverable-Aligned Budget Request

**Requested Budget Amount: $5,000**

**Rationale for Budget Request:**

The full amount covers 200 hours of engineering time at a flat $25 per hour. There are no infrastructure costs: testnet Horizon and Friendbot are free, the page runs on Render's free static tier, and the sponsors are funded by Friendbot.

| Item | Budget | Hours | Covers |
|---|---|---|---|
| D1, wallet signing | $1,750 | 70 | The account signer as a SEP-43 wallet through the Stellar Wallets Kit, the execute path of the hosted page, and the unsigned-XDR export of the CLI |
| D2, sponsor limits, tests and 0.2.0 | $1,750 | 70 | The sponsor's guards (signed inner transactions only, the operation shapes of a close, the fee cap, the per-close and per-day budgets, the kill switch, the log of every hash), one test-matrix row per guard, and 0.2.0 with npm provenance |
| D3, pilot kit, conversations, pilot support, feedback log | $1,000 | 40 | The one-command messy account and the guide, the conversations with at least five teams, the pilot's support, the feedback log, and the integration guide fixed from it |
| Documentation, 60-second video, evidence package | $500 | 20 | The documents, the 60-second video of the wallet close, and the evidence package |
| **Total** | **$5,000** | **200** | |

## 5. 30-Day Execution Plan & Timeline

### 5.1 Weekly Breakdown

| Week | Planned work |
|---|---|
| **Week 1 — The signer, and discovery begins** | Split the signer. Add SEP-43 signing through the Wallets Kit and the unsigned-XDR export. Discovery starts: a list of ten teams from the chapter network, the Stellar developer Discord and the SCF project directory; the question list; the first two calls. |
| **Week 2 — The execute path** | Build the execute path on the page: plan, review, sign each inner transaction, the sponsor's fee bump, submit, receipt. The page refuses to run if the account changed since the plan. Three more calls. Pilot candidates picked. |
| **Week 3 — Sponsor limits** | Proof of control, the allow-list, the fee cap, the per-close and per-day budgets, the kill switch and the audit log, with one matrix row per guard. The pilot kit is sent. |
| **Week 4 — Pilot, release, video, evidence** | Pilot runs, with support. The feedback log. The integration guide fixed. 0.2.0 with provenance. The 60-second video, the evidence package, and the Customer Development Plan updated. The last days are a buffer before the reset: anything that depends on testnet state is also committed as files. |

## 6. Evidence of Completion (Required)

> Important guidance: Evidence should be clear, verifiable, and easy to review by the Ambassador Chapter Lead with minimal technical expertise.

### 6.1 Planned Evidence to Be Submitted

| Deliverable | Evidence Type | Description |
|---|---|---|
| Deliverable 1: Wallet signing | Transaction hashes (links) + hosted page + 60-second video | The hashes of every close are in the evidence package (`evidence/`), and each one opens on the testnet explorer. The hosted page. A 60-second video: the first one is on YouTube, and the wallet-close video goes on the same channel and in `evidence/demo/`. |
| Deliverable 2: Sponsor limits and 0.2.0 | Public repo + CI runs + npm page + policy page | The public repository. GitHub Actions runs, with screenshots and logs in `evidence/tests/`. The npm page showing 0.2.0 with provenance. `docs/sponsor-policy.md`: one page, readable without code, linked from the docs index. |
| Deliverable 3: Pilot and customer discovery | Pilot transaction chains + pilot folder + recorded demo session | The pilot's transaction chains on the explorer, with the pilot's own sponsor key as the fee payer. A new folder, `evidence/pilot/`, with the feedback log and the call notes summarised without names (the full notes go to the chapter lead directly). A recording of one demo session, as an unlisted video link. |

### 6.2 Evidence Verification Checklist (For Ambassador Use)

For each deliverable, the Ambassador Chapter Lead will assess whether evidence is present and sufficient.

| Deliverable | Evidence Present | Evidence Partial | Evidence Missing | Comments |
|---|---|---|---|---|
| Deliverable 1: Wallet signing | ☐ | ☐ | ☐ | |
| Deliverable 2: Sponsor limits and 0.2.0 | ☐ | ☐ | ☐ | |
| Deliverable 3: Pilot and customer discovery | ☐ | ☐ | ☐ | |
| Documentation, 60-second video and evidence package | ☐ | ☐ | ☐ | |

The fourth row follows the fourth line of the budget, as in the first SOW. Its evidence (the video and the evidence package) is described in rows 1 and 3 of section 6.1.

## 7. Next-Step Alignment

### 7.1 Anticipated Next Step After Completion

After this Instaward, the most likely next step is:

- ☐ Apply to SCF Build Award
- ☐ Continue development independently
- ☐ Apply for a follow-on Instaward (if eligible)
- ☐ Seek other ecosystem support
- ☐ Other: ____________________

The box ticked in the signed SOW is not recorded in this public copy.

## 8. Instawards Constraints Acknowledgement

By submitting this SOW, the Builder acknowledges:

- ☐ This scope will be completed within 30 days or less.
- ☐ Instawards support execution, not open-ended exploration.
- ☐ A project may receive no more than two follow-on Instawards.
- ☐ Each Instaward is capped at $5,000.
- ☐ Total Instawards funding may not exceed $15,000.

## 9. Submission Confirmation

Once finalized, this Statement of Work will be submitted by the Ambassador Chapter Lead via the Instawards Airtable submission form for review and approval.

---

## Appendix A — Deliverable Tracker

### Sprint calendar

These dates are counted from the suggested start date of section 1. The work did not follow these weeks: it started on 2026-12-05, on the branch `instaward-2` ([hub](README.md#dates)), and the last column says when each week's work was actually done.

| Sprint week | Suggested dates | SOW planned work | Actual dates |
|---|---|---|---|
| Day 1 | 2026-11-10 | Sprint clock starts | Not recorded in this copy |
| Week 1 | 2026-11-10 to 2026-11-16 | Signer split, SEP-43 signing, unsigned-XDR export; ten teams listed, question list, first two calls | The code on 2026-12-05. The ten teams and the question list written on 2026-12-05; no call held |
| Week 2 | 2026-11-17 to 2026-11-23 | The execute path on the page; three more calls; pilot candidates picked | The code on 2026-12-05. No call held, no candidate picked |
| Week 3 | 2026-11-24 to 2026-11-30 | Sponsor limits, one matrix row per guard; pilot kit sent | The code and the kit on 2026-12-05. The kit was not sent |
| Week 4 | 2026-12-01 to 2026-12-07 | Pilot runs, feedback log, guide fixed, 0.2.0 with provenance, video, evidence package, Customer Development Plan | The evidence package and the Customer Development Plan on 2026-12-09. No pilot ran. The release and the video are the builder's, [tracked in the evidence package](../../evidence/instaward-2/README.md#pending-the-builders-actions) |
| Buffer | 2026-12-08 to 2026-12-09 | Buffer before the testnet reset of 2026-12-16 | 2026-12-09 to the reset of 2026-12-16 |

### Tracker

The tracker is kept in the evidence package ([`evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md#sow-appendix-a-the-deliverable-tracker)). There, each deliverable is marked done only when every piece of evidence section 6.1 lists for it is committed and linked.
