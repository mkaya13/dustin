# Pilot feedback form

For the pilot developer, after running the [pilot guide](README.md). Answer at any length and skip what does not apply. Short answers are fine.

Copy the questions into your reply and send it to the builder on the channel you were invited through.

Rules for your answers:

- Write no names: not yours, not your team's, not your product's.
- Include no secret keys.
- Addresses and hashes are public testnet data and are welcome.

The builder keeps your reply off-repository. With your consent (section F), a summary without names goes into the [feedback log](../../evidence/pilot/feedback-log.md).

## A. Your run

1. Which paths did you use?
   - the CLI with `--sponsor-url`;
   - the hosted page with a wallet (which wallet?);
   - the unsigned export with `dustin submit`.
2. How many accounts did you close? How many did not close, and where did they stop (the code and the exit code)?
3. Your sponsor's address, and for each closed account the hashes or the `close-<id>.json` report.
4. Your environment: operating system, Node version, and for the page path, the browser and the wallet with their versions.

## B. Getting set up

5. About how long did it take from the start to your first closed account?
6. Which step took longest, or confused you? Building the fixture, making the sponsor key, running `dustin sponsor serve`, the CLI close, the page, or the explorer check.
7. What in the guide was wrong, missing or in the wrong order?

## C. The plan and the close

8. Before anything was signed, did the plan tell you what would happen? Which step's reason was unclear?
9. With a wallet: did each signing prompt make sense? Could you tell what you were approving?
10. Did anything happen that the plan had not said would happen?
11. Did you check on the explorer that your sponsor paid? Was that check easy to make?

## D. The sponsor and its limits

12. Did the sponsor refuse anything? Which code and guard, and did the message tell you what to do?
13. The default caps are 0.1 XLM per transaction, 0.2 XLM per closing account and 10 XLM per day ([sponsor policy](../sponsor-policy.md)). Would they suit your use? What would you set instead, and why?
14. Before you put a sponsor key of your own behind a button for your users, what would you need? For example: custody, monitoring, limits, a hosted service, an audit.

## E. Fit

15. Where, if anywhere, would this fit in your product or workflow?
16. What would have to be true for you to integrate it?
17. What is missing that would stop you?
18. Would you run it again, or suggest it to someone? Why, or why not?
19. Anything else?

## F. Consent

20. May the builder publish a summary of this feedback in the repository's feedback log, without your name, your team's name or your product's name? (yes / no)
21. May the builder quote a sentence of it there, without saying who wrote it? (yes / no)
22. May the hashes and addresses of your closes appear in the evidence package as the pilot's transactions? They are public testnet data and carry no name. (yes / no)
