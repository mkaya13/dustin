# Runbook: recording the wallet close from the hosted page

For the builder. This runbook covers four things for SOW Deliverable 1:

- recording the close of a messy testnet account from the hosted page, signed in a browser wallet, with the page's demo sponsor paying every fee;
- capturing the hashes for the evidence (SOW 6.1);
- making the 60-second video;
- deciding where the files go.

The wallet is Varial, the new name of Freighter ([Stellar docs](https://developers.stellar.org/docs/build/guides/freighter)), or another wallet the page offers through the Stellar Wallets Kit (decision I2-07 of the [hub](../instaward-2/README.md#decisions)).

> **State on 2026-12-05: nothing is recorded yet.** The page's execute path is built on the release branch (story E6-S4), and the labels quoted below are the built page's; it reaches the hosted page when the builder deploys that branch. The same close, driven by a test with an emulated Varial instead of the real extension, ran on the testnet on 2026-12-05 ([story E6-S4](../stories/6-4-web-execute-path.md)); it shows the page works, and it is not this recording.

## Before the day

- **The page with the execute path is live** at <https://dustin-pebk.onrender.com> (`<pending: the date the execute path went live>`). A local build also works: [`docs/web-demo.md`](../web-demo.md#run-it-locally).
- **A clean desktop browser profile,** used for nothing else:
  - no other extensions;
  - no bookmarks bar;
  - no saved accounts;
  - notifications off.
- **Varial installed in that profile,** with a new, throwaway wallet set to **Testnet**. Its recovery phrase stays off screen. Never import a key that holds anything real into it, and never import this testnet key into a wallet that holds real keys.
- **The screen recorder** at 1920 x 1080 and 30 frames per second, as for the first video ([`evidence/demo/README.md`](../../evidence/demo/README.md)).
- **The date:** well before the testnet reset of 2026-12-16 17:00 UTC.

## 1. Build a messy fixture

In the repository's working copy (git ignores `.fixture/`):

```bash
npx @mkaya13/stellar-dustin fixture create --profile messy
```

Note the fixture id, the account and the destination it prints. The secret keys are in `.fixture/<id>/keys.json`; they never appear on screen and are never committed.

## 2. Import the account's key into the throwaway wallet (off camera)

1. Print the account's secret key: `node -p "require('./.fixture/<id>/keys.json').secrets.fixture"`.
2. Import it with the wallet's "import a secret key" function, then clear the terminal.
3. Check that the wallet shows the fixture account's G... address and that its network is Testnet.

This is the only step that touches a secret. It is not filmed.

## 3. Plan on the page

Open the page, enter the account and the destination, and press Plan. For a messy fixture the plan has the same shape as in the first Instaward: CLOSABLE, 12 steps in 3 transactions ([story E5-S1](../stories/5-1-web-demo-plan-only.md)). Read it once on screen; every step has its reason.

## 4. Pick the demo sponsor

Under the plan, press **Close this account from your wallet**. In **1. A fee sponsor**, keep **Demo sponsor in this tab.** and press **Start the demo sponsor**. It runs in a worker of the page, with a throwaway key funded by Friendbot, under the same policy as `dustin sponsor serve` (decision I2-06); the panel then shows its address, that it is on, and its limits.

Note the demo sponsor's address the panel shows. It is the fee account every transaction must name.

## 5. Sign each transaction in the wallet

1. Connect the wallet through the kit's wallet list, and approve the connection in Varial.
2. Start the close. For each of the three transactions, the wallet opens a signing request. Check that the network is Testnet and the source is the fixture account, then approve.
3. The page shows each hash as it lands, then the receipt and the account gone.

If you reject a request by mistake, the page stops with `WALLET_REJECTED` ([errors](../errors.md#error-codes-dustinerrorcode)). Start again: the close continues from the ledger.

## 6. Capture the hashes and Horizon's records

Copy the receipt before you leave the page: the page stores nothing. Under **Receipt**, open **Report JSON** and save its text as `report.json` in the run directory below, and open **The demo sponsor's audit log** and save its lines as `audit-log.txt`. Then store Horizon's records before the reset, in a run directory of the evidence package ([its layout](../../evidence/runs/README.md#layout)):

```bash
D="evidence/runs/$(date -u +%Y%m%dT%H%M%SZ)-e6-wallet-close" && mkdir -p "$D"
curl -s https://horizon-testnet.stellar.org/transactions/<hash 1> > "$D/tx-1.json"   # and so on, one file per hash, in order
curl -s https://horizon-testnet.stellar.org/accounts/<account> > "$D/account-after.json"   # Horizon's 404 after the close
grep -h -E '"(fee_account|source_account|successful)"' "$D"/tx-*.json   # fee_account: the demo sponsor; source_account: the fixture account
```

Give the agent the hashes, the fixture id and the demo sponsor's address. The agent then:

- writes the run's `summary.md`;
- fills the transaction table and the Deliverable 1 slots of [`evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md);
- runs `npm run evidence:check` on them while the testnet still holds the transactions.

## 7. The 60-second video: the storyboard

It mirrors the first video's ([`docs/demo-video-script.md`](../demo-video-script.md)): the same 1080p frame, burned-in captions, and a sidecar `.srt`. The voice-over is optional, as before.

| Time | On screen | Caption |
|---|---|---|
| 0:00 to 0:05 | Title card | "Close a Stellar testnet account from the browser. The wallet signs; a sponsor pays." |
| 0:05 to 0:12 | The account on StellarExpert's testnet explorer: its 4 XLM all locked as the minimum, four dust trustlines, two offers, a data entry | "Zero spendable XLM: this account cannot pay a single fee." |
| 0:12 to 0:22 | The page: account and destination pasted, Plan pressed, the steps scrolled with their reasons | "Plan first. Every step says why. Nothing is signed yet." |
| 0:22 to 0:28 | The execute panel: the demo sponsor chosen, its limits shown | "A sponsor pays every fee, under published limits." |
| 0:28 to 0:44 | The wallet's three signing requests, each checked and approved; the hashes appearing on the page | "The key never leaves the wallet. It signs each transaction." |
| 0:44 to 0:52 | The receipt; StellarExpert: "Account (deleted)"; one transaction's page with the sponsor as the fee account | "Closed. The sponsor paid; the account paid nothing." |
| 0:52 to 1:00 | End card: `npx @mkaya13/stellar-dustin`, the repository's address, the three hashes | "Testnet only. Dustin 0.2.0." |

**Never on screen:**

- a secret key, or the wallet's recovery phrase;
- another account in the wallet;
- the browser profile's name;
- a notification.

## 8. Where the files go

- **The take's record** goes in `evidence/demo/take-<stamp>-wallet/`:
  - a `summary.md` with the fixture, the accounts, the hashes and their links;
  - the captions;
  - the key frames;
  - the SHA-256 of the video file.

  The MP4 itself is ignored by git (`evidence/demo/*.mp4`) and stays on the machine that made it.
- **The video** goes on the same YouTube channel as the [first video](https://www.youtube.com/watch?v=JoTat4bXGR0). Its link goes into Deliverable 1 of [`evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md) and into a new section of [`evidence/demo/README.md`](../../evidence/demo/README.md).
- **Before the upload:**
  - watch it once with the sound off;
  - check the frames against the list above;
  - compare the file's SHA-256 with the one in the take's summary.

## Sources

- Varial, the Stellar Development Foundation's wallet (formerly Freighter): https://developers.stellar.org/docs/build/guides/freighter and https://docs.varialwallet.com
- The Stellar Wallets Kit: https://github.com/Creit-Tech/Stellar-Wallets-Kit
- The first video's script and storyboard: [`docs/demo-video-script.md`](../demo-video-script.md)
