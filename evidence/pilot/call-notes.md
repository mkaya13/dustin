# Discovery call notes, summarised without names

One summary per discovery call of the second Instaward (SOW Deliverable 3: at least five teams across wallets, onboarding SDKs, anchors and bootcamp organisers, with the same questions each time). The questions and the procedure are in [`docs/discovery/README.md`](../../docs/discovery/README.md).

What a summary records, and what it leaves out:

- **It records** the call number, the week (not the date), the segment, the consent given, and the themes of the answers.
- **It leaves out** everything that identifies the team: names, roles, the team or the product, and numbers or details only that team would have.
- **The full notes are not committed.** They go to the chapter lead directly.
- **The list of candidate teams** ([`targets.md`](../../docs/discovery/targets.md)) is never linked to a call here.

**State on 2026-12-09: five conversations are summarised below (C-01 to C-05). None of them was a call with the fixed questions.**

What the five entries are, and what they are not:

- **They are** the five conversations the builder held in 2026-11 about Dustin 0.1.0 and the plan-only page. Their notes, with first names, are in the Customer Development Plan the builder submitted to the chapter lead; only the summaries below are in the repository.
- **They are not** the calls the SOW planned: the people were individuals, not teams of the four segments, and the conversations were held before the [fixed question list](../../docs/discovery/README.md#the-questions) was written, so the answers are grouped by what was said, not by question.
- **No team of the [candidate list](../../docs/discovery/targets.md) was called.** That part of Deliverable 3 was not done.

The same five conversations are counted as themes in the [customer development plan](../../docs/customer-development-plan.md#the-first-round-2026-11-themes).

## Calls

| Call | When | Segment | What they described | What they said about Dustin | What they asked for |
|---|---|---|---|---|---|
| C-01 | 2026-11, before the sprint's calls | other: an individual, not a team of the four segments | Users open many testnet accounts and abandon them, then ask support why their XLM is locked | An npm package can be embedded in an existing flow; plan steps that state their reason would lower the support load | Mainnet support; plan output that can be translated |
| C-02 | 2026-11, before the sprint's calls | other: an individual, not a team of the four segments | Test accounts pile up; the XLM taken from Friendbot is wasted and the test environment gets cluttered | The CLI fits as a cleanup step at the end of a test | A batch mode that closes many accounts in one run; a run without the typed confirmation, for CI |
| C-03 | 2026-11, before the sprint's calls | other: an individual, not a team of the four segments | Could not close an account: trustlines, open offers and the minimum balance were not clear | The reasons in the plan taught how the ledger works while cleaning up | A visual explanation of the steps on the page; simpler wording for beginners |
| C-04 | 2026-11, before the sprint's calls | other: an individual, not a team of the four segments | Any tool that touches a secret key is a risk | A page that never asks for a secret and plans read-only first is the right design; wants to see how the sponsor's key is protected | An independent security audit; signed npm releases; documentation for sponsor key management |
| C-05 | 2026-11, before the sprint's calls | other: an individual, not a team of the four segments | Dead testnet accounts pile up, and developers have no ready-made tool for them | A small but real problem; the sponsor paying, so that the closed account pays no fee, is a good idea | A mainnet roadmap; a list of the wallets that use it; usage metrics |

Consent, for all five: each person gave their feedback to the builder for the Customer Development Plan. The three questions of the [call procedure](../../docs/discovery/README.md#the-call-procedure) were not asked in that form, so the summaries above carry no quotation and nothing that identifies a person.

What each request met in this Instaward is in the [customer development plan](../../docs/customer-development-plan.md#the-first-round-2026-11-themes).

## The template of one summary

For a call held with the fixed questions. Copy it below this section for each call, then delete the guidance in angle brackets.

```markdown
### C-0n

- Week: <week of the sprint, not the date>
- Segment: <wallet | onboarding SDK | anchor | bootcamp organiser | other>
- Consent: <notes yes/no; summary here yes/no; quotes without attribution yes/no>
- Their accounts today (questions 1 to 3): <themes>
- Closing and leaving (questions 4 to 6): <themes>
- Keys and sponsors (questions 7 to 9): <themes>
- What it would take (questions 10 to 12): <themes>
- Value (questions 13 and 14): <themes>
- Referrals and follow-up (questions 15 to 17): <yes/no; nothing that names anyone>
- What surprised the builder: <one or two lines>
```
