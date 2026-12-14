# Candidate teams for the discovery calls

Ten candidate **teams**, not people, across the four segments the SOW names: wallets, onboarding SDKs, anchors and bootcamp organisers. Each row cites the public pages it rests on and says why the team fits. The calls themselves follow [the question list and the procedure](README.md).

**Status: all ten contacted.** Each team was invited through its public contact channel in the sprint's buffer week, with the [invitation's terms](README.md#before-the-call), and none has replied. This list makes no claim that any team has agreed to anything, uses Dustin, or would. A status changes only as the [call procedure](README.md#after-the-call-the-same-day) says, and a team that asks to leave the list is removed.

## How the list was made

The list was built on 2026-12-05 from public sources, found through the Raven MCP:

- the Stellar ecosystem directory pages on stellarlight.xyz;
- the Stellar Community Fund (SCF) submission pages;
- the Stellar developer documentation.

Every link below answered HTTP 200 on that day. Third parties are named by their project name and a URL, never by a person or a handle ([canonical decision 15](../README.md#canonical-decisions)). Week 1 of the SOW also names the chapter network and the Stellar developer Discord as sources. Teams found there are added only when they have a public page.

## The ten teams

| # | Team (project) | Segment | Public sources | Why it fits | Status |
|---|---|---|---|---|---|
| 1 | LOBSTR | Wallet | [directory](https://stellarlight.xyz/project/lobstr); [LOBSTR Merge Tool](https://merge.lobstr.co/) and [its help article](https://lobstr.freshdesk.com/support/solutions/articles/151000001099-lobstr-merge-tool) | Runs its own, separate merge tool, which withdraws the whole balance including the reserve and merges the wallet (help article). A team that already maintains a tool for this knows what closing costs and where it fails. | contacted |
| 2 | xBull Wallet and the Stellar Wallets Kit (one team) | Wallet | [xBull in the directory](https://stellarlight.xyz/project/xbull); [the kit in the directory](https://stellarlight.xyz/project/stellar-wallets-kit); [the kit's repository](https://github.com/Creit-Tech/Stellar-Wallets-Kit) | The kit is how Dustin's page reaches every wallet (decision I2-07 of the [hub](../instaward-2/README.md#decisions)). Its team can say whether a close flow belongs in the kit, in each wallet, or in the app. | contacted |
| 3 | Varial (formerly Freighter), the Stellar Development Foundation's wallet | Wallet | [directory](https://stellarlight.xyz/project/freighter); [the rename](https://stellar.org/blog/foundation-news/freighter-is-now-varial); [merge request, issue 180](https://github.com/stellar/freighter/issues/180) | The wallet the SOW names for the browser close. A merge feature was requested in its repository and the issue was closed without one. | contacted |
| 4 | Scopuly | Wallet | [directory](https://stellarlight.xyz/project/scopuly); [Account Demolisher, SCF #44 submission](https://communityfund.stellar.org/submissions/recqvIs2iRu34ESGo) | Named in that submission's traction evidence for its per-trustline cleanup: a wallet that already removes trustlines one by one, and could plan the whole close. | contacted |
| 5 | Pollar | Onboarding SDK | [directory](https://stellarlight.xyz/project/pollar); [LumenWipe, SCF #44 submission](https://communityfund.stellar.org/submissions/recuKWaSdUL8Lkw9o); [Pollar, SCF #42 submission](https://communityfund.stellar.org/submissions/recBnWnfqsTqvJZVM) | An onboarding SDK with sponsored fees and reserve handling (directory). The LumenWipe submission reports a signed letter of intent to integrate LumenWipe into Pollar's account closure path, so closure is already on its list. Caveat: its SCF #42 submission describes smart (contract) accounts, which Dustin does not handle; the call would find out which account types it creates. | contacted |
| 6 | Authline | Onboarding SDK | [directory](https://stellarlight.xyz/project/authline); [SCF #44 submission](https://communityfund.stellar.org/submissions/recVyBmi9h4ycsMy6) | A trustline onboarding SDK for wallets and exchanges (directory). Its submission describes a case where the platform sponsors the account and the trustline reserve. Those reserves return to the sponsor only when the entries are removed, which is what Dustin's sponsored-trustline unwinding does. | contacted |
| 7 | Anclap | Anchor | [partner page](https://stellarlight.xyz/partners/anchor-anclap); [stellar.toml](https://api.anclap.com/.well-known/stellar.toml) | An anchor with SEP-6 and SEP-24 for ARS and PEN (partner page). Its users hold trustlines to its assets. Dustin sends leftover balances back to their issuer and removes the trustlines, and anchors may create their users' accounts ([account creation strategies](https://developers.stellar.org/docs/build/apps/application-design-considerations)). | contacted |
| 8 | MYKOBO | Anchor | [partner page](https://stellarlight.xyz/partners/anchor-mykobo); [directory](https://stellarlight.xyz/project/mykobo) | A EURC anchor with SEP-6, SEP-24 and SEP-31 (partner page). The same reasons as Anclap, for a stablecoin anchor in another region. | contacted |
| 9 | Rise In | Bootcamp organiser | [directory](https://stellarlight.xyz/project/rise-in) | Runs developer education courses with in-person workshops (directory). A programme creates many throwaway testnet accounts, and a scripted, sponsored close of messy accounts is also teaching material. | contacted |
| 10 | Encode Club | Bootcamp organiser | [directory](https://stellarlight.xyz/project/encode-club) | Ran a four-week Stellar and Soroban education series (directory). The same reasons as Rise In. | contacted |

## Considered and not listed

| Project | Why not now |
|---|---|
| HOT Wallet | Its free account activation fits the sponsor segment, but no closer public link to account closure was found. |
| The TypeScript Wallet SDK and Stellar Quest | Both are SDF projects; one SDF team (Varial, row 3) is enough for the first round. |
| Other anchors in the directory | Two anchors are enough for the first round; more can come from the chapter network. |
| LumenWipe and Account Demolisher (the SCF #44 awardees) | Competitors on the same RFP ([market memo](../analysis/market-and-integrators.md)), not customers. |
