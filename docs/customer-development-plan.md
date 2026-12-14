# Customer development plan: the second Instaward

Who might use Dustin, what we believe about them, what is already known from public sources, and what this Instaward's conversations and pilot are meant to test (SOW Deliverable 3, [`instaward-2/sow.md`](instaward-2/sow.md)).

- Written on 2026-12-05, before any call or pilot of this round.
- The last section was filled in on 2026-12-09, from the [call notes](../evidence/pilot/call-notes.md) and the [feedback log](../evidence/pilot/feedback-log.md).
- The tools of the round are [the questions and the call procedure](discovery/README.md), [the candidate teams](discovery/targets.md) and [the pilot guide](pilot/README.md).

## Segments

| Segment | Who | The problem they may have | What Dustin offers them | Public sign that the problem exists |
|---|---|---|---|---|
| Wallets | Non-custodial wallets, in the browser and on phones | Users leave accounts behind with locked reserves, dust and trustlines. A wallet cannot send its users to a web form that asks for a secret key | A read-only plan to show before signing; signing in the wallet itself (D1); fees paid by the wallet's own sponsor under published limits (D2) | LOBSTR runs its own merge tool; the Freighter merge request was closed without a feature (the [market memo](analysis/market-and-integrators.md), section 3) |
| Onboarding and embedded-wallet SDKs | SDKs that create and sponsor accounts for apps | The reserves they sponsor come back only when the sponsored entries are removed, and a user who leaves strands them | Sponsored-trustline unwinding (the reserve goes back to the sponsor); a library that runs in their own process | Pollar's letter of intent for an account closure path, and Authline's sponsored-reserve case ([targets](discovery/targets.md), rows 5 and 6) |
| Anchors and ramps | Anchors with SEP-6, SEP-24 or SEP-31 | Users who leave keep trustlines and dust of the anchor's assets | Return to the issuer and trustline removal, with an auditable plan | Anchors may create their users' accounts ([account creation strategies](https://developers.stellar.org/docs/build/apps/application-design-considerations)) |
| Bootcamp organisers | Courses and hackathons on Stellar | Many throwaway accounts per cohort, built and torn down by hand | A CLI and a fixture builder for scripted, sponsored teardown | Developer education programmes in the ecosystem directory ([targets](discovery/targets.md), rows 9 and 10) |

Exchanges and custodians are not in this round. Their destinations usually reject an account merge, and the mediator account they would need is out of scope.

## Hypotheses

| # | We believe | We are wrong if | Tested by |
|---|---|---|---|
| H1 | Key handling blocks adoption: wallets and onboarding SDKs will not use a close flow that needs the user's secret outside the wallet, and wallet signing removes that block | Most teams say the secret in a process is acceptable to them, or that wallet signing does not change their answer | Questions 7 and 9; the path each pilot developer chooses |
| H2 | No team puts a fee-paying key behind a button without published limits | Teams that sponsor fees say limits do not matter to them, or none of them sponsors fees | Question 8; form questions 13 and 14 |
| H3 | Accounts left with dust and locked reserves are a recurring cost, handled by hand today | Fewer than two of the teams describe a case in the last year | Questions 3 to 6 |
| H4 | A developer outside the project can close a messy testnet account with their own sponsor from the guide alone | No pilot developer closes an account without the builder's live help | The pilot; the support questions logged in the feedback log |
| H5 | Someone would pay for a part of it: support, a hosted sponsor, an audit | No team names a payer or a thing worth paying for | Question 14 |
| H6 | Bootcamp organisers want a scripted teardown of throwaway accounts | Organisers say the testnet resets make it unnecessary | Questions 4 to 6 in that segment |

The "wrong if" lines are this plan's own thresholds, set before the round so that they cannot be fitted to the answers afterwards.

## What is known

### The public figures behind the SOW

| The SOW says | What the source says | Source | Read on | Status |
|---|---|---|---|---|
| "about 58,000 closures through StellarExpert's tool" | 58,388 payments from the Demolisher's mediator account over its life. They are read as closures on the market memo's assumption 4: each close sends one payment through the mediator, so refunds or manual payments would inflate the count. The same memo counts 1,116 merges into the mediator between 2025-08-04 and 2026-09-25, about 81 a month | StellarExpert's account API, recorded in [the market memo](analysis/market-and-integrators.md#sources) as S4 and S5. The API address is `https://api.stellar.expert/explorer/public/account/GA4C3WUE7TL7GNXHF27B6Z54VMRCPTW2JH2OQRHH4U2EHPI6CCLMERGE`, given as text because it is a mainnet address, which the evidence check refuses as a link | 2026-09-25 | Sourced, as a dated reading with a stated assumption. On 2026-12-05 the same API answered HTTP 402 (Payment Required), so the figure could not be read again |
| "an SCF RFP on this exact topic" | The SCF published an RFP named "Account Demolisher", now closed, as a past round. In SCF #44 two submissions to it were awarded, Account Demolisher and LumenWipe, and three more were not | [The RFP](https://stellarlight.xyz/ideas/account-demolisher); the awarded [Account Demolisher](https://communityfund.stellar.org/submissions/recqvIs2iRu34ESGo) and [LumenWipe](https://communityfund.stellar.org/submissions/recuKWaSdUL8Lkw9o); not awarded: [one](https://communityfund.stellar.org/submissions/rect9rVnOcTCWyUGk), [two](https://communityfund.stellar.org/submissions/recD9LdHbtPhADPlp), [three](https://communityfund.stellar.org/submissions/recY6KLjvnveEB9m2) | 2026-12-05 | Sourced |
| "wallets writing their own merge tools" | LOBSTR runs a separate merge tool: "Our system will merge your Stellar wallet and send your funds to any destination you'll set" (help article, modified 2024-04-26). The Account Demolisher submission cites "LOBSTR's Merge Tool and Scopuly's per-trustline cleanup" as serving the same need | [LOBSTR Merge Tool](https://merge.lobstr.co/), [its help article](https://lobstr.freshdesk.com/support/solutions/articles/151000001099-lobstr-merge-tool); [the Account Demolisher submission](https://communityfund.stellar.org/submissions/recqvIs2iRu34ESGo) | 2026-12-05 | Sourced for one wallet's merge tool (LOBSTR) and one wallet's per-trustline cleanup (Scopuly, as a third party describes it) |

No figure in the SOW is left as the builder's own: each has a source above. "About 58,000 closures" rests on an assumption the source does not state itself, and it can no longer be re-read for free.

### The first round (2026-11): themes

Five conversations held by the builder in 2026-11, before this Instaward's calls. This table is the builder's summary as themes. No names, roles or notes from that round are in the repository, and its notes are not part of this Instaward's evidence.

| Theme | People | What this Instaward answers | Not answered |
|---|---|---|---|
| Liked: every plan step states its reason | 2 | Kept: the page's execute path shows the plan with its reasons before anything is signed (D1) | |
| Liked: the page never asks for a secret, and plans read-only first | 1 | Kept in D1: the wallet signs, and the page still never asks for a secret (decision I2-06 of the [hub](instaward-2/README.md#decisions)) | |
| Liked: the sponsor pays, so the closed account pays no fee | 1 | Made safe to run in D2: the [sponsor policy](sponsor-policy.md) | |
| Liked: an npm package and a CLI that fit an existing flow | 2 | 0.2.0 on npm; the unsigned-XDR export for any signer that reads XDR (D1) | |
| Asked for: mainnet support, or a mainnet roadmap | 2 | | Not answered: mainnet is out of scope. The existing [mainnet readiness gate](next-steps/mainnet-readiness.md) lists what must change first, but it is not a roadmap with dates |
| Asked for: a batch mode, and a run without the typed confirmation for CI | 1 | The run without confirmation exists already: `--yes` with `--execute`, and `--json` for machines | Batch mode is not answered |
| Asked for: translatable plan output | 1 | | Not answered |
| Asked for: a visual walk-through and simpler wording for beginners | 1 | In part: the page's execute path (D1), the 60-second video of the wallet close, and the sponsor policy written for readers who do not read code | The wording of the plan itself is not changed |
| Asked for: an independent security audit, signed npm releases, documentation for sponsor key management | 1 | Signed releases: 0.2.0 is published with npm provenance ([release runbook](runbooks/release-0.2.0.md)). Sponsor key management: the [sponsor policy](sponsor-policy.md) and the [custody design](sponsor-key-custody.md) | An independent audit is not answered |
| Asked for: a list of the wallets that use it, and usage metrics | 1 | | Not answered: no wallet uses Dustin yet. The pilot's feedback log will be the first record of outside use |

## What this round tests

- **The same questions with at least five teams,** across the four segments, in weeks 1 and 2 of the sprint.
- **A pilot by at least one developer outside the project,** with their own sponsor key, aiming for 10 accounts, in week 4. It tests H4, and what is missing from the guide.
- **Which answers of the first round hold up** with a new set of teams: the requests for mainnet, a batch mode and an audit especially.
- **Whether wallet signing and the published limits change the answer** to "would you integrate it?" (H1 and H2).

## Measures

| Measure | Target | Where it is recorded |
|---|---|---|
| Teams talked to with the fixed questions | at least 5 (SOW D3) | [call notes](../evidence/pilot/call-notes.md) |
| Segments covered | 4 (SOW D3) | call notes |
| Developers outside the project who ran Dustin with their own sponsor key | at least 1 (SOW objective) | [feedback log](../evidence/pilot/feedback-log.md) |
| Accounts closed with the pilot's own sponsor as `fee_account` | aiming for 10 (SOW D3) | [the pilot's closes](../evidence/pilot/README.md#the-pilots-closes) |
| Written feedback received | at least 1 (SOW objective) | feedback log |
| Fixes to the guide, the integration notes or the code made from the feedback | no target; counted | feedback log, "What changed" |
| Time from the start to the first closed account, as reported | no target; first measurement | feedback form, question 5 |
| Questions the builder had to answer live during a pilot | no target; first measurement | feedback log |
| Teams that say they would try an integration, and what they would need first | no target; counted | call notes, questions 10 to 12 |
| Teams that name a payer or a thing worth paying for | no target; counted | call notes, question 14 |

## What this round taught us (week 4)

Written on 2026-12-09 from the [call notes](../evidence/pilot/call-notes.md) and the [feedback log](../evidence/pilot/feedback-log.md), and from nothing else. Updated on 2026-12-10 with the pilot (P1) and the invitations to the ten candidate teams.

**What the round was, against what it planned.** The plan was five calls with teams, on fixed questions, and a pilot by an outside developer. The pilot ran; the calls did not:

| Measure | Target | Result on 2026-12-10 |
|---|---|---|
| Teams talked to with the fixed questions | at least 5 | 0. The ten candidate teams were invited on 2026-12-10, and none replied. Five individuals gave feedback in 2026-11, before the questions were written (C-01 to C-05) |
| Segments covered | 4 | 0 of the four: none of the five spoke for a wallet, an onboarding SDK, an anchor or a bootcamp organiser |
| Developers outside the project who ran Dustin with their own sponsor key | at least 1 | 1, P1 ([feedback log](../evidence/pilot/feedback-log.md)) |
| Accounts closed with a pilot's own sponsor as `fee_account` | aiming for 10 | 10 ([the closes](../evidence/pilot/README.md#the-pilots-closes)) |
| Written feedback from a pilot | at least 1 | 1, P1's feedback form |
| Recorded sessions with an outside developer | 1 | 2, both on 0.1.0 and the plan-only page ([links](../evidence/pilot/README.md#the-recorded-demo-sessions)) |

So one hypothesis below, H4, was tested, once. The rest is what five conversations and one pilot suggest, and no more.

### Hypotheses held or refuted

| # | Verdict | What the notes say |
|---|---|---|
| H1, key handling blocks adoption | Not tested; one voice for it | C-04 called any tool that touches a secret key a risk and named the page's refusal to ask for one as the right design. No team was asked questions 7 and 9. The pilot developer used the CLI path, with each key in its command's environment |
| H2, no fee-paying key without limits | Not tested; one voice for it | C-04 asked how the sponsor's key is protected and for documentation of its management. Nobody who sponsors fees was asked |
| H3, leftover accounts are a recurring cost | Not tested against its threshold | C-01, C-02 and C-05 described abandoned accounts piling up, and C-01 named the support questions they cause. All three spoke of testnet accounts, where nothing of value is locked, and none spoke for a team |
| H4, an outside developer can close an account from the guide alone | Held once, on the CLI path | P1 closed 10 accounts with their own sponsor key, following the guide and the run instructions sent with it. The run met three faults in the guide, none of which stopped it; all three are fixed ([feedback log](../evidence/pilot/feedback-log.md), row 1). One developer and one path: the page with a wallet was not part of the pilot |
| H5, someone would pay for a part of it | Not tested | Nobody was asked question 14, and nobody raised payment unasked |
| H6, bootcamp organisers want a scripted teardown | Not tested | No organiser was asked. C-02's wish for a cleanup step at the end of a test run points the same way, from a different seat |

Nothing was refuted. H4 held once.

### What surprised us

- **Nobody asked for wallet signing.** The two things this Instaward built, signing in the wallet and the sponsor's limits, answer one person's concern (C-04). The other four asked for things outside its scope.
- **Mainnet came up twice in five conversations** (C-01, C-05), unprompted, as the first request. Testnet-only reads as a demo to the people asked.
- **The requests were about running it at scale:** a batch mode and a run without prompts (C-02), usage metrics and a list of users (C-05). These are an operator's needs, not a single user's.
- **The plan's reasons taught someone the ledger** (C-03). The plan output works as documentation for a beginner, which nobody designed it for.
- **The pilot's hardest step was getting 0.2.0, not closing.** P1 named the npm installation as the longest and most confusing part, and the run met an npm path failure before Dustin ran at all. Every close then ran without a failure.
- **The pilot developer wants a front end.** To P1, Dustin looks like an npm package only, which is what would stop an integration, and it is "a hard project to explain". P1 would use it again, mostly because they hold many wallets.
- **Every problem described was a testnet problem.** A testnet reset removes it without any tool. Whether the same people would describe a mainnet cost was not asked.

### What changes next

- **Hold the round that was planned.** The fixed questions are written and unused. The ten candidate teams were invited on 2026-12-10, and none has replied; the invitations stay open. Nothing else on this list should be built on five conversations and one pilot alone.
- **Widen the pilot.** P1 ran the CLI path only. The next pilots should take the page with a wallet, and more developers. Publishing 0.2.0 on npm removes the step P1 found hardest. The testnet reset of 2026-12-16 means a pilot after that day starts from new fixtures, which one command builds.
- **A batch mode is the most concrete request not yet met** (C-02), and it is hypothesis H6's product. It waits for one organiser or operator to confirm it.
- **Mainnet stays behind its [readiness gate](next-steps/mainnet-readiness.md).** Two requests do not change what must be true first, but they say what a wallet will ask before anything else.
- **No hosted relay.** Nobody asked for one, and the SOW's rule stands: it is not built before someone does.
