# Customer discovery: the questions and the call procedure

SOW Deliverable 3 asks for conversations with at least five teams: wallets, onboarding SDKs, anchors and bootcamp organisers. Each conversation uses the same questions, so that the answers can be compared. This page holds:

- the question list, which is the same every time;
- the procedure for a call: consent, notes, anonymisation.

Other pages it works with:

- the candidate teams: [`targets.md`](targets.md);
- the summaries of the calls, without names: [`evidence/pilot/call-notes.md`](../../evidence/pilot/call-notes.md);
- what the round is meant to learn: the [customer development plan](../customer-development-plan.md).

**State on 2026-12-05: no call of this Instaward has been held.**

## The questions

Ask them in this order, with this wording, in every call. They are open on purpose: they ask about what the team did and what happened, not whether they like an idea. Follow any answer with "tell me about the last time" or "why". Do not describe Dustin before question 10.

**A. Their accounts today**

1. Tell me about the Stellar accounts your product creates or touches. Who creates them, and who pays their reserves?
2. Roughly how many of those accounts are no longer used? A range is enough, and the number is not written down with your name.
3. When did someone, a user or your own team, last want to close or empty an account? What happened?

**B. Closing and leaving**

4. What do you do today when a user leaves, or an account has to be emptied? Walk me through the last time.
5. Which tools or scripts have you tried for it: a wallet's merge tool, a web form, your own code? What happened?
6. What does it cost you today: support time, reserves you cannot get back, sponsored reserves, something else?

**C. Keys and sponsors**

7. Where do your users' keys live, and who could sign a close?
8. Do you pay fees or reserves for your users? If so, how is that key held, and what limits does it have?
9. What would stop you from putting a "close account" button in your product?

**D. What it would take** (show the plan of a messy testnet account first, or the hosted page)

10. What would you need to see before you tried it: documentation, a demo, an audit, mainnet, something else?
11. If you used it, where would it run: in a wallet in the browser, on a server, in a script?
12. From what you have just seen, what would you change first?

**E. Value**

13. If this problem went away, what would change for you?
14. Is it worth paying for? If so, who would pay, and for what: support, a hosted sponsor, an audit, something else?

**F. Closing questions**

15. Who else should I talk to about this? Only whether you would introduce us; no names go into the notes.
16. May I follow up when 0.2.0 and the pilot are ready? Would someone on your team run the pilot?
17. What should I have asked that I did not?

## The call procedure

### Before the call

- **Invite the team through its public contact channel**, from [`targets.md`](targets.md), the chapter network or the Stellar developer Discord. Say in two sentences what Dustin is, and that the call takes 30 minutes.
- **Say in the invitation what happens to the notes:**
  - the full notes go to the chapter lead of the Stellar Türkiye ambassador chapter, directly;
  - a summary without names may be published in the project's public repository;
  - nothing is recorded unless the team agrees separately.

### At the start of the call

Ask for three consents, and write the answers down first:

1. May I take notes?
2. May a summary without names go into the public repository?
3. May I quote a sentence without saying who said it?

If the answer to the first question is no, hold the call without notes. The summary then says only "held, no notes", with the segment and the week.

### During the call

- Ask the 17 questions in order, with the same wording.
- Note their words, not your reading of them.
- Do not argue, and do not pitch before question 10.
- If they ask about something Dustin does not do (mainnet, for example), say so plainly and write the question down.

### After the call, the same day

1. **The full notes:** send them to the chapter lead directly. Keep them out of the repository, and out of any document the repository links to.
2. **The summary:** write it in [`evidence/pilot/call-notes.md`](../../evidence/pilot/call-notes.md) with the template there, and check it against the anonymisation list below before committing it.
3. **The target list:** in [`targets.md`](targets.md), change the team's status to "contacted" or "declined". Add no date and no call number. A team that asks to leave the list is removed.
4. **Follow-up:** if the team would run the pilot, send the [pilot guide](../pilot/README.md) in week 3, after the kit is ready.

### Anonymisation: what a committed summary never contains

- **Who:** the name, email, handle, role or title of anyone on the call.
- **Which team:** the name of the team, company or product.
- **What would point to them:** the exact date (write the sprint week), and numbers only that team would have, such as user counts or volumes (write a rough range, or leave them out).
- **Their data:** account addresses, URLs, or details of their systems that only they have.
- **Quotes:** none without the third consent, and none that would point to the team.

The segment, one of wallet, onboarding SDK, anchor, bootcamp organiser or other, is the only description of the team.

### A recorded demo session (SOW 6.1, Deliverable 3)

One demo session is recorded and shared as an unlisted video link.

- **Consent first:** before recording, ask everyone who will be seen or heard, in the call itself, and note the answer in the summary.
- **If anyone says no:** record only the screen and the builder's voice.
- **Where the link goes:** [`evidence/pilot/README.md`](../../evidence/pilot/README.md#the-recorded-demo-sessions).
