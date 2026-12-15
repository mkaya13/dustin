# Demo take 20261210T193210Z: the close from a wallet

This take is behind the 60-second wallet-close video, Deliverable 1 of the second Instaward. It was made on the Stellar testnet on 2026-12-10 from the hosted page at <https://dustin-pebk.onrender.com>. The real Varial Wallet 5.53.1 extension (formerly Freighter) signed each transaction, and the page's demo sponsor paid every fee.

The close itself, with its accounts, hashes, fees and Horizon records, is in [the run's summary](../../runs/20261210T193210Z-e6-wallet-close/summary.md).

## How it was made

**It is not a screen recording of a person.**

- **The run.** A script drove Chromium with Playwright (headless). The browser loaded the official Varial Wallet 5.53.1 extension. The wallet's set-up was done off camera: a new wallet with a random password, set to the testnet, and the fixture's key imported. The script then clicked what a person would click and saved a screenshot at each step: 68 in the run, and three explorer frames after it.
- **The log.** [`take.json`](take.json) is the script's log: each screenshot, each wallet window's text and buttons, each signature and the page's final status.
- **The video.** The video is a cut of those screenshots: crops of the page frames at 1.5x, the wallet's windows laid over the page, crossfades of 0.35 s and burned-in captions, put together with ffmpeg.
- **The explorer frames.** One minute after the close, at 19:33 UTC, StellarExpert still showed the account's old balances. So the explorer's "after" frames (11 and 12) were taken again at 19:35 UTC, once it showed "Account (deleted)".
- **On screen.** The end card names the method.

## The video

| Field | Value |
|---|---|
| File | `dustin-wallet-close.mp4`, not in git (`evidence/demo/*.mp4`); it stays on the machine that made it until it is uploaded |
| Duration | 60.00 s |
| Size | 1920 x 1080, H.264, 30 frames per second, no sound; 12,926,317 bytes |
| SHA-256 | `65f810b3b81ba2dd3eaa47b455ce674542dbd26659f6f205264c63061b9baf42` |
| Captions | burned in on a band at the bottom, and [`dustin-wallet-close.srt`](dustin-wallet-close.srt) |
| YouTube | <https://www.youtube.com/watch?v=fs1WzzXedf8>, the voiced version (below), uploaded by the builder on 2026-12-15 to the first video's channel; public, 60 s. The link is also in Deliverable 1 of [`evidence/instaward-2/README.md`](../../instaward-2/README.md) and in [`evidence/demo/README.md`](../README.md#the-second-video-the-close-from-a-wallet) |

## The cut

| Time | Shot | Frame | Caption |
|---|---|---|---|
| 0.0 to 5.0 s | title | card | Close a Stellar testnet account from the browser. The wallet signs; a sponsor pays. |
| 5.0 to 12.0 s | explorer before | [01](frames/01-explorer-before.png) | Zero spendable XLM: this account cannot pay a single fee. |
| 12.0 to 22.0 s | plan, scrolled | [02](frames/02-plan.png), plan-scroll-2, [03](frames/03-plan-steps.png) | Plan first. Every step says why. Nothing is signed yet. |
| 22.0 to 28.0 s | demo sponsor connected, its limits | [04](frames/04-sponsor.png) | A sponsor pays every fee, under published limits. |
| 28.0 to 30.5 s | the wallet's connection window | [05](frames/05-wallet-connect.png) | The wallet connects on the testnet. The page never sees a key. |
| 30.5 to 32.5 s | the destination's last 4 characters typed | confirm-typed | Type the destination's last 4 characters, then close. |
| 32.5 to 35.5 s | the wallet's warning before signature 1 | [06](frames/06-wallet-fee-warning.png) | Varial warns that the account has no XLM for fees. It needs none: |
| 35.5 to 38.5 s | signature 1: Fee 0 XLM, Test Net | [07](frames/07-wallet-sign-1.png) | the fee is 0 XLM for the account. The sponsor's fee bump pays it. |
| 38.5 to 41.0 s | the page: transaction 1 applied, 2 submitted | progress-12 | The key never leaves the wallet. It signs each transaction. |
| 41.0 to 44.0 s | signature 3, the merge | [08](frames/08-wallet-sign-3-merge.png) | Three signatures in all; the third is the merge. |
| 44.0 to 46.5 s | the receipt | [10](frames/10-receipt.png) | Closed. The sponsor paid; the account paid nothing. |
| 46.5 to 49.5 s | explorer after: "Account (deleted)" | [11](frames/11-explorer-after.png) | (the caption above continues) |
| 49.5 to 52.0 s | the merge's page: the fee source is the sponsor | [12](frames/12-explorer-merge-tx.png) | The merge's fee source account is the sponsor, GAJQ...Y7VE. |
| 52.0 to 60.0 s | end card: `npx @mkaya13/stellar-dustin`, the repository, the three hashes, the method | card | Testnet only. Dustin 0.2.0. |

[Frame 09](frames/09-closed.png) (the page's close list with the three hashes) is kept for the record; the cut uses the receipt instead.

## The voiced version

The builder recorded a voice-over on 2026-12-14, reading one line per shot. It was laid over the video on the same day; the picture, the cut and the captions are unchanged (the video stream is copied, not encoded again).

| Field | Value |
|---|---|
| File | `dustin-wallet-close-voiced.mp4`, not in git; this is the file that was uploaded |
| Duration | 60.00 s; H.264 as above, with one AAC sound track |
| SHA-256 | `2a9ac000616172e819d6994a7f9f3302a5c3d58a30cb23ff40c66efd5037df90` |
| The recording | One take of 65.2 s. Its first 33 s are used as recorded. After that the take ran 1 to 3 s behind the picture and ended 2 s after it, so the pauses between the later lines were shortened and each line was moved to its shot. No line was sped up, slowed down or cut |
| Loudness | Normalised to -16 LUFS, true peak -1.5 dB |

Where each line falls in the voiced file, from a transcript of the final sound track:

| Time | Shot | Spoken |
|---|---|---|
| 0.8 to 4.9 s | title | This is Dustin: closing a Stellar testnet account from the browser |
| 6.1 to 11.4 s | explorer before | This account holds four XLM, all locked as reserve; it can't pay a single fee |
| 12.8 to 21.0 s | plan, scrolled | Dustin plans first; every step comes with its reason, and nothing is signed yet, as the screen shows |
| 22.7 to 26.2 s | the sponsor and its limits | A sponsor pays every fee, under limits that are published |
| 28.6 to 32.8 s | the wallet connects; the last 4 characters | I connect my wallet and confirm the destination on the screen |
| 33.2 to 38.5 s | the wallet's warning; Fee 0 XLM | The wallet warns there's no XLM for fees; none is needed: the sponsor pays |
| 38.6 to 43.3 s | progress; signature 3 | The key stays in the wallet; three signatures, the last is the merge |
| 44.1 to 48.2 s | the receipt; "Account (deleted)" | Closed; the sponsor paid, the account paid nothing, and it's gone |
| 49.6 to 51.3 s | the merge's page | The fee source is the sponsor |
| 52.0 to 59.8 s | end card | Dustin 0.2.0, on npm; testnet only; read the plan, then close the account |

## Where it differs from the storyboard

The storyboard is in [`docs/runbooks/wallet-close-recording.md`](../../../docs/runbooks/wallet-close-recording.md) section 7.

| Storyboard | This cut | Why |
|---|---|---|
| 0:28 to 0:44, one caption | Six shots with their own captions | The wallet warned before signatures 1 and 2 (see the run's summary). The cut shows the warning and the window after it, with Fee 0 XLM, so that a viewer does not read the warning as a refusal. |
| Each of the three signing requests | Signatures 1 and 3 shown; signature 2 only in the log | 16 seconds hold five wallet windows at most; signature 2's windows are the same as signature 1's |
| A screen recording | Screenshots of a scripted run | The run was automated; the title card and the end card say so |

## Checked before it was saved

- **What is not on screen:**
  - no secret key and no recovery phrase;
  - no account in the wallet other than `GAHZ...5JMA`;
  - no browser profile name: the frames are the page and the wallet's windows only;
  - no notification.
- **The frames** were checked against the cut above, from frames taken out of the MP4 at 2.5, 8, 13.5, 25, 29.3, 34, 37, 43, 48, 51 and 56 s.
- **The log** has three browser console errors, all expected 404s: Horizon's answer for the closed account during the page's check, and StellarExpert's own lookup of the deleted account.

## Before the upload

1. Watch it once with the sound off.
2. Compare the file's SHA-256 with the one above.
3. Publish 0.2.0 to npm first: the end card says `npx @mkaya13/stellar-dustin` and "Dustin 0.2.0", and npm still served 0.1.0 on 2026-12-10.
