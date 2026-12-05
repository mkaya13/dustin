import { expect, test } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";
import { installVarial } from "./helpers/wallet";

/**
 * The execute panel on the live testnet (story E6-S4), skipped unless DUSTIN_TESTNET=1:
 *
 *   npm run build            (at the repository root: dist/testing.js builds the fixture)
 *   cd web && npm run build && DUSTIN_TESTNET=1 npx playwright test e2e/live.spec.ts --project=desktop
 *
 * A fresh messy fixture is built in the test's Node process with the SDK's own builder (Friendbot
 * funding only; its keys stay in memory). The built page plans its close against the real Horizon,
 * starts the demo sponsor (a throwaway key in the page's worker, funded by the real Friendbot),
 * connects the emulated Varial extension holding the fixture's key, takes the typed confirmation
 * and closes the account. The test then asks Horizon itself that the account is gone and that
 * every applied envelope is a fee bump the demo sponsor paid, and prints the hashes.
 */

const HORIZON = "https://horizon-testnet.stellar.org";
const ALLOWED_HOSTS = new Set(["horizon-testnet.stellar.org", "friendbot.stellar.org"]);

interface ReportJson {
  status: string;
  account: string;
  destination: string;
  feeSponsor: string;
  transactions: Array<{
    phase: string;
    result: string;
    hash: string;
    ledger: number | null;
    attempts: number;
  }>;
  verification: { accountExists: boolean; horizonStatus: number } | null;
}

const LIVE = process.env.DUSTIN_TESTNET === "1";

type Built = Awaited<ReturnType<(typeof import("../../dist/testing.js"))["buildMessyFixture"]>>;
let built: Built | null = null;

// eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this pattern
test.beforeAll(async ({}, testInfo) => {
  if (!LIVE || testInfo.project.name !== "desktop") return;
  testInfo.setTimeout(10 * 60_000);
  // The fixture, built in Node with the SDK's builder before any page exists; nothing of it is
  // written to disk.
  const { buildMessyFixture } = await import("../../dist/testing.js");
  built = await buildMessyFixture({ log: (line) => console.log(line) });
});

test("closes a fresh messy fixture on the testnet from the page, with the demo sponsor and a wallet", async ({
  page,
}, testInfo) => {
  test.skip(!LIVE, "live testnet run: set DUSTIN_TESTNET=1 to build a fixture and close it");
  test.skip(testInfo.project.name !== "desktop", "one live close per run: the desktop project");
  test.setTimeout(20 * 60_000);
  expect(built).not.toBeNull();
  const { manifest, keys } = built as Built;
  const a = manifest.accounts;
  const holder = Keypair.fromSecret(keys.secrets.fixture);
  expect(holder.publicKey()).toBe(a.fixture);
  const started = Date.now();
  page.on("close", () => console.log(`[live] page closed after ${Date.now() - started} ms`));
  page.on("crash", () => console.log(`[live] page crashed after ${Date.now() - started} ms`));

  const leaks: string[] = [];
  await page.route(
    (url) =>
      !ALLOWED_HOSTS.has(url.hostname) && !(url.hostname === "127.0.0.1" && url.port === "4173"),
    (route) => {
      leaks.push(route.request().url());
      return route.abort("blockedbyclient");
    },
  );
  const wallet = await installVarial(page, { address: a.fixture, keypair: holder });

  await page.goto("/");
  await page.getByLabel("Account to close").fill(a.fixture);
  await page.getByLabel(/^Destination \(/).fill(a.destination);
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE", { timeout: 60_000 });

  await page.getByRole("button", { name: "Close this account from your wallet" }).click();
  await page.getByRole("button", { name: "Start the demo sponsor" }).click();
  await expect(page.locator("#sponsor-status")).toContainText("Connected: the demo sponsor", {
    timeout: 180_000,
  });
  const connect = page.getByRole("button", { name: "Connect Varial (formerly Freighter)" });
  await expect(connect).toBeEnabled({ timeout: 10_000 });
  await connect.click();
  await expect(page.locator("#wallet-status")).toContainText("is set to the testnet.");
  await page
    .getByLabel("Type the last 4 characters of the destination to confirm")
    .fill(a.destination.slice(-4));
  await page.getByRole("button", { name: "Close the account", exact: true }).click();

  const status = page.locator("#run-status");
  await expect(status).toContainText(/^(CLOSED|FAILED|ABORTED|PARTIAL):/, { timeout: 15 * 60_000 });
  const report = JSON.parse(
    (await page.locator("#receipt pre.json").textContent()) ?? "null",
  ) as ReportJson;

  // Everything is collected before the assertions, so a failed check still prints the hashes.
  const accountAnswer = await fetch(`${HORIZON}/accounts/${a.fixture}`);
  const onLedger: Array<{ fee_account?: string; source_account?: string } | null> = [];
  for (const tx of report.transactions) {
    const answer = await fetch(`${HORIZON}/transactions/${tx.hash}`);
    onLedger.push(answer.ok ? ((await answer.json()) as { fee_account: string }) : null);
  }
  const summary = {
    account: a.fixture,
    destination: a.destination,
    demoSponsor: report.feeSponsor,
    status: report.status,
    horizonForTheAccount: accountAnswer.status,
    transactions: report.transactions.map((tx) => ({
      phase: tx.phase,
      result: tx.result,
      ledger: tx.ledger,
      hash: tx.hash,
    })),
  };
  console.log(JSON.stringify(summary, null, 2));
  await testInfo.attach("live-close.json", {
    body: JSON.stringify(summary, null, 2),
    contentType: "application/json",
  });

  await expect(status).toContainText(
    `CLOSED: The account is closed: Horizon answers 404 for ${a.fixture}.`,
  );
  expect(report.status).toBe("closed");
  expect(report.verification).toMatchObject({ accountExists: false, horizonStatus: 404 });
  expect(accountAnswer.status).toBe(404);
  const applied = report.transactions.filter((tx) => tx.result === "applied");
  expect(applied.length).toBeGreaterThan(0);
  report.transactions.forEach((tx, i) => {
    if (tx.result === "applied") {
      expect(onLedger[i]).toMatchObject({
        fee_account: report.feeSponsor,
        source_account: a.fixture,
      });
    }
  });
  // The wallet signed every envelope that was posted, and the page shows no secret of the fixture.
  expect(wallet.signed.length).toBeGreaterThanOrEqual(applied.length);
  const content = await page.content();
  for (const secret of Object.values(keys.secrets)) expect(content).not.toContain(secret);
  expect(leaks).toEqual([]);
});
