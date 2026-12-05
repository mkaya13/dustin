import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import {
  HORIZON,
  WRITE_EVIDENCE,
  accountLinks,
  commitOf,
  horizonGet,
  json,
  secretScan,
  transactionLinks,
  writeRun,
  type EvidenceFile,
  type SecretScan,
} from "./helpers/evidence";
import { installVarial, type EmulatedWallet } from "./helpers/wallet";

/**
 * The execute panel on the live testnet (stories E6-S4 and E6-S6), skipped unless DUSTIN_TESTNET=1;
 * the three tests run in order, and one that fails does not stop the next:
 *
 *   npm run build            (at the repository root: dist/testing.js builds the fixtures and
 *                             dist/cli/main.js is the sponsor process)
 *   cd web && npm run build && DUSTIN_TESTNET=1 npx playwright test e2e/live.spec.ts --project=desktop
 *
 * Each test builds a fresh messy fixture in the test's Node process with the SDK's own builder
 * (Friendbot funding only; its keys stay in memory), opens the built page, plans the close against
 * the real Horizon and runs it from the panel with the emulated Varial extension holding the
 * fixture's key:
 *
 * 1. with the demo sponsor, a throwaway key in the page's worker funded by the real Friendbot;
 * 2. with the reader's own sponsor process, `dustin sponsor serve` started here with the fixture's
 *    fee sponsor key and this page's origin allowed;
 * 3. with the account changed after the plan: the close stops before anything is signed, and
 *    after "Plan again" it closes.
 *
 * Each test then asks Horizon itself that the account is gone and that every applied envelope is a
 * fee bump the sponsor paid. With DUSTIN_EVIDENCE=1 each also writes its run directory under
 * evidence/runs/ (web/e2e/helpers/evidence.ts).
 */

const LIVE = process.env.DUSTIN_TESTNET === "1";
const PAGE_ORIGIN = "http://127.0.0.1:4173";
const ALLOWED_HOSTS = new Set(["horizon-testnet.stellar.org", "friendbot.stellar.org"]);
const CLI = fileURLToPath(new URL("../../dist/cli/main.js", import.meta.url));

interface ReportJson {
  status: string;
  account: string;
  destination: string;
  feeSponsor: string;
  planHash: string;
  stop: { code: string } | null;
  transactions: Array<{
    phase: string;
    result: string;
    hash: string;
    innerHash: string;
    ledger: number | null;
    attempts: number;
    feeChargedStroops: number | null;
  }>;
  verification: { accountExists: boolean; horizonStatus: number } | null;
  recovery: { mergedXlm: string | null; feesPaidBySponsorStroops: number };
}

type Built = Awaited<ReturnType<(typeof import("../../dist/testing.js"))["buildMessyFixture"]>>;

/** A fixture built before any page exists: the build takes minutes, a page waits for none of it. */
async function buildFixture(): Promise<Built> {
  const { buildMessyFixture } = await import("../../dist/testing.js");
  return buildMessyFixture({ log: (line) => console.log(line) });
}

interface Traffic {
  /** Every request the page made, `METHOD url`. */
  requests: string[];
  /** Requests to any other host, refused. */
  leaks: string[];
}

/** Records every request and refuses every host but Horizon, Friendbot, the page and `origins`. */
async function watchTraffic(page: Page, origins: readonly string[] = []): Promise<Traffic> {
  const traffic: Traffic = { requests: [], leaks: [] };
  page.on("request", (request) => traffic.requests.push(`${request.method()} ${request.url()}`));
  await page.route(
    (url) =>
      !ALLOWED_HOSTS.has(url.hostname) &&
      url.origin !== PAGE_ORIGIN &&
      !origins.includes(url.origin),
    (route) => {
      traffic.leaks.push(route.request().url());
      return route.abort("blockedbyclient");
    },
  );
  return traffic;
}

async function planOnPage(page: Page, account: string, destination: string): Promise<string> {
  await page.goto("/");
  await page.getByLabel("Account to close").fill(account);
  await page.getByLabel(/^Destination \(/).fill(destination);
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE", { timeout: 60_000 });
  return page.locator("#result").innerText();
}

async function connectDemoSponsor(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Close this account from your wallet" }).click();
  await page.getByRole("button", { name: "Start the demo sponsor" }).click();
  await expect(page.locator("#sponsor-status")).toContainText("Connected: the demo sponsor", {
    timeout: 180_000,
  });
}

async function connectSponsorProcess(page: Page, url: string): Promise<void> {
  await page.getByRole("button", { name: "Close this account from your wallet" }).click();
  await page.getByLabel(/Your sponsor process/).check();
  await page.getByLabel("Sponsor process URL").fill(url);
  await page.getByRole("button", { name: "Connect to the sponsor process" }).click();
  await expect(page.locator("#sponsor-status")).toContainText("Connected: your sponsor process", {
    timeout: 60_000,
  });
}

/** Connects the emulated wallet and types the confirmation: the panel is ready to close. */
async function connectWalletAndConfirm(page: Page, destination: string): Promise<void> {
  const connect = page.getByRole("button", { name: "Connect Varial (formerly Freighter)" });
  await expect(connect).toBeEnabled({ timeout: 10_000 });
  await connect.click();
  await expect(page.locator("#wallet-status")).toContainText("is set to the testnet.");
  await page
    .getByLabel("Type the last 4 characters of the destination to confirm")
    .fill(destination.slice(-4));
  await expect(page.getByRole("button", { name: "Close the account", exact: true })).toBeEnabled();
}

/** Presses "Close the account" and waits for the outcome; the status line. */
async function runClose(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Close the account", exact: true }).click();
  const status = page.locator("#run-status");
  await expect(status).toContainText(/^(CLOSED|FAILED|ABORTED|PARTIAL):/, { timeout: 15 * 60_000 });
  return (await status.textContent()) ?? "";
}

interface Receipt {
  report: ReportJson;
  /** The receipt as the CLI prints it. */
  text: string;
  /** The demo sponsor's audit log as the receipt lists it; empty for a sponsor process. */
  audit: string[];
}

async function readReceipt(page: Page): Promise<Receipt> {
  const receipt = page.locator("#receipt");
  const report = JSON.parse(
    (await receipt.locator("pre.json").textContent()) ?? "null",
  ) as ReportJson;
  const text = (await receipt.locator("pre.cli").textContent()) ?? "";
  const audit = await receipt.locator("ol.audit li").allTextContents();
  return { report, text, audit };
}

interface LedgerView {
  accountAfter: { status: number; body: unknown };
  /** Horizon's record of each transaction of the report, null for one never posted. */
  records: Array<{ hash: string; horizon: unknown }>;
}

/** Everything is read before any assertion, so that a failed check still leaves the record. */
async function readLedger(report: ReportJson): Promise<LedgerView> {
  const accountAfter = await horizonGet(`/accounts/${report.account}`);
  const records: LedgerView["records"] = [];
  for (const tx of report.transactions) {
    if (tx.attempts === 0) {
      records.push({ hash: tx.hash, horizon: null });
      continue;
    }
    const answer = await horizonGet(`/transactions/${tx.hash}`);
    records.push({ hash: tx.hash, horizon: answer.status === 200 ? answer.body : null });
  }
  return { accountAfter, records };
}

/** The checks every closed run makes of the ledger, the wallet and the page. */
async function expectClosed(
  page: Page,
  built: Built,
  receipt: Receipt,
  ledger: LedgerView,
  wallet: EmulatedWallet,
  traffic: Traffic,
  holdsSecret: SecretScan,
): Promise<void> {
  const { report } = receipt;
  const account = built.manifest.accounts.fixture;
  await expect(page.locator("#run-status")).toContainText(
    `CLOSED: The account is closed: Horizon answers 404 for ${account}.`,
  );
  expect(report.status).toBe("closed");
  expect(report.verification).toMatchObject({ accountExists: false, horizonStatus: 404 });
  expect(ledger.accountAfter.status).toBe(404);
  const applied = report.transactions.filter((tx) => tx.result === "applied");
  expect(applied.length).toBeGreaterThan(0);
  report.transactions.forEach((tx, i) => {
    if (tx.result === "applied") {
      expect(ledger.records[i]?.horizon).toMatchObject({
        fee_account: report.feeSponsor,
        source_account: account,
      });
    }
  });
  // The wallet signed every envelope that was posted, and the page shows no secret of the fixture:
  // the evidence's own scan, whose failure names no secret.
  expect(wallet.signed.length).toBeGreaterThanOrEqual(applied.length);
  expect(holdsSecret(await page.content()), "the page shows a secret of the fixture").toBe(false);
  expect(traffic.leaks).toEqual([]);
}

function printSummary(label: string, report: ReportJson, ledger: LedgerView): void {
  console.log(
    JSON.stringify(
      {
        run: label,
        account: report.account,
        destination: report.destination,
        sponsor: report.feeSponsor,
        status: report.status,
        horizonForTheAccount: ledger.accountAfter.status,
        transactions: report.transactions.map((tx) => ({
          phase: tx.phase,
          result: tx.result,
          ledger: tx.ledger,
          hash: tx.hash,
        })),
      },
      null,
      2,
    ),
  );
}

interface Story {
  label: string;
  title: string;
  /** What ran, in a few sentences of the summary. */
  what: string;
  /** The reviewer's checks, in order; the transaction checks are added after them. */
  checks: string[];
  built: Built;
  receipt: Receipt;
  ledger: LedgerView;
  wallet: EmulatedWallet;
  traffic: Traffic;
  planText: string;
  screenshots: EvidenceFile[];
  extra?: EvidenceFile[];
  /** Extra rows of the run table. */
  rows?: Array<[string, string]>;
}

/** Where every run of this file happens: the built page served here, not the hosted site. */
const WHERE =
  "the production build of `web/`, the build the host serves, served here by `vite preview` at `http://127.0.0.1:4173` and driven by Playwright in Chromium; not the hosted site, which serves this build once the builder deploys it";

/** The origins of the page's requests, in the order first seen. */
function originsOf(requests: readonly string[]): string[] {
  const seen: string[] = [];
  for (const line of requests) {
    const url = line.slice(line.indexOf(" ") + 1);
    try {
      const origin = new URL(url).origin;
      if (!seen.includes(origin)) seen.push(origin);
    } catch {
      // A request line without a URL is not an origin.
    }
  }
  return seen;
}

const PURPOSE: Record<string, string> = {
  cleanup: "cleanup: offers cancelled, data entries and trustlines removed",
  convert: "convert: the leftover balances sold or returned, their trustlines removed",
  merge: "merge: the account merged into the destination",
};

/** Writes the run directory of a closed run (DUSTIN_EVIDENCE=1 only); its path, or null. */
async function recordRun(story: Story): Promise<string | null> {
  if (!WRITE_EVIDENCE) return null;
  const { report } = story.receipt;
  const a = story.built.manifest.accounts;
  const at = new Date();
  const txRows = report.transactions.map((tx, i) =>
    tx.attempts === 0
      ? `| ${i + 1} | ${tx.phase}, signed and never submitted | \`${tx.hash}\` | | | | \`tx-${i + 1}.json\` (null) |`
      : `| ${i + 1} | ${PURPOSE[tx.phase] ?? tx.phase} | \`${tx.hash}\` | ${tx.ledger ?? ""} | ${tx.feeChargedStroops ?? ""} | ${transactionLinks(tx.hash)} | \`tx-${i + 1}.json\` |`,
  );
  const summary = [
    `# ${story.title}`,
    "",
    story.what,
    "",
    `Written by \`web/e2e/live.spec.ts\` with \`DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1\`, on the release candidate 0.2.0 at commit \`${commitOf()}\`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's \`redact()\` and for each of those keys, and each screenshot was taken only once the page's text and fields had passed the same scan.`,
    "",
    "## What the reviewer should see",
    "",
    ...[
      ...story.checks,
      `Every transaction below names the closed account \`${a.fixture}\` as its source and the sponsor \`${report.feeSponsor}\` as its fee account: Horizon's records are \`tx-<n>.json\`.`,
      `Horizon answers HTTP 404 for the account afterwards (\`account-after.json\`; [Horizon](${HORIZON}/accounts/${a.fixture})).`,
      `The page's requests went to ${originsOf(story.traffic.requests)
        .map((origin) => `\`${origin}\``)
        .join(", ")} only (\`requests.txt\`); the test refused any other host, and ${
        story.traffic.leaks.length === 0
          ? "the page tried none"
          : `the page tried ${story.traffic.leaks.length}: ${story.traffic.leaks.join(", ")}`
      }.`,
    ].map((line, i) => `${i + 1}. ${line}`),
    "",
    "## Run",
    "",
    "| Field | Value |",
    "|---|---|",
    `| Captured (UTC) | ${at.toISOString()} |`,
    "| Network passphrase | `Test SDF Network ; September 2015` |",
    `| Horizon | ${HORIZON} |`,
    `| Fixture | ${story.built.manifest.id} (profile messy) |`,
    `| Account (closed) | \`${a.fixture}\`: ${accountLinks(a.fixture)} |`,
    `| Destination | \`${a.destination}\`: ${accountLinks(a.destination)} |`,
    `| Fee sponsor (fee account of every transaction) | \`${report.feeSponsor}\`: ${accountLinks(report.feeSponsor)} |`,
    ...(story.rows ?? []).map(([field, value]) => `| ${field} | ${value} |`),
    `| Report status | ${report.status} |`,
    `| Plan hash of the run | \`${report.planHash}\` |`,
    `| Merged XLM (from the merge result) | ${report.recovery.mergedXlm ?? "none"} |`,
    `| Fees paid by the account / by the sponsor | 0 / ${report.recovery.feesPaidBySponsorStroops} stroops |`,
    `| Horizon for the account afterwards | HTTP ${story.ledger.accountAfter.status} |`,
    `| Signatures the wallet made | ${story.wallet.signed.length} |`,
    "",
    "## Transactions",
    "",
    "| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |",
    "|---|---|---|---|---|---|---|",
    ...txRows,
    "",
    "## Files",
    "",
    "| File | Content |",
    "|---|---|",
    "| `summary.md` | This page |",
    "| `fixture-manifest.json` | The fixture's public manifest: public keys, assets, offers, data entries and the hashes of its construction transactions |",
    "| `plan.txt` | The plan as the page showed it before the panel was opened |",
    "| `report.json` | The close report from the page's receipt (Report JSON): every transaction with its outer and inner hash, ledger, fee and both envelopes |",
    '| `receipt.txt` | The same receipt as the CLI prints it (the receipt\'s "As the CLI prints it") |',
    "| `tx-<n>.json` | Horizon `GET /transactions/{hash}` for the n-th transaction of the report, as `{ hash, horizon }` |",
    "| `account-after.json` | Horizon `GET /accounts/{account}` after the close: status and body |",
    "| `wallet-signatures.json` | The hashes of the inner transactions the emulated wallet signed, in order |",
    "| `requests.txt` | Every request the page made, method and URL, in order |",
    ...(story.extra ?? []).map((file) => `| \`${file.name}\` | ${describeExtra(file.name)} |`),
    ...story.screenshots.map(
      (file) =>
        `| \`${file.name}\` | A screenshot of the page's execute section: ${describeShot(file.name)} |`,
    ),
    "",
  ].join("\n");
  const files: EvidenceFile[] = [
    { name: "summary.md", content: summary },
    { name: "fixture-manifest.json", content: json(story.built.manifest) },
    { name: "plan.txt", content: `${story.planText.trim()}\n` },
    { name: "report.json", content: json(report) },
    { name: "receipt.txt", content: `${story.receipt.text.trim()}\n` },
    ...story.ledger.records.map((record, i) => ({
      name: `tx-${i + 1}.json`,
      content: json(record),
    })),
    { name: "account-after.json", content: json(story.ledger.accountAfter) },
    { name: "wallet-signatures.json", content: json(story.wallet.signed) },
    { name: "requests.txt", content: `${story.traffic.requests.join("\n")}\n` },
    ...(story.extra ?? []),
    ...story.screenshots,
  ];
  const dir = await writeRun(story.label, files, Object.values(story.built.keys.secrets), at);
  console.log(`[live] evidence written to ${dir}`);
  return dir;
}

function describeExtra(name: string): string {
  switch (name) {
    case "audit-log.txt":
      return "The demo sponsor's audit log as the receipt lists it: one line per decision, the fee bump's hash shortened";
    case "audit-log.jsonl":
      return "The sponsor process's audit log file (`--audit-log`): one JSON line per decision, with the full hashes";
    case "serve.txt":
      return "`dustin sponsor serve`: its command, start-up text, one line per decision on standard error, and its stop; the run's temporary directory shown as `<run>`";
    case "setup.json":
      return "The payment the test made after the plan, to change the account: its envelope and Horizon's record";
    case "plan-again.txt":
      return 'The plan the page showed after "Plan again", from the ledger as the change left it; the second close ran from this one';
    case "report-stopped.json":
      return "The report of the close that stopped before signing (`PLAN_CHANGED`)";
    case "receipt-stopped.txt":
      return "The same, as the CLI prints it";
    case "audit-log-stopped.json":
      return "The first demo sponsor's audit log as the stopped receipt lists it, one string per decision";
    default:
      return "";
  }
}

function describeShot(name: string): string {
  switch (name) {
    case "page-ready.png":
      return "the panel with the sponsor and the wallet connected and the confirmation typed, before the close";
    case "page-stopped.png":
      return "the receipt of the close that stopped before signing";
    case "page-receipt.png":
      return "the receipt after the close";
    default:
      return name;
  }
}

/** The sum of two amounts with at most seven decimals, as Horizon and the plan write them. */
function addAmounts(a: string, b: string): string {
  const stroops = (amount: string): bigint => {
    const [whole = "0", fraction = ""] = amount.split(".");
    return BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, "0").slice(0, 7));
  };
  const sum = stroops(a) + stroops(b);
  return `${sum / 10_000_000n}.${(sum % 10_000_000n).toString().padStart(7, "0")}`;
}

/**
 * Refuses a page that shows a secret before a screenshot of it is taken: the scan of the files
 * cannot read pixels, so the execute section's text, the values of its fields (which neither that
 * text nor the HTML holds) and the whole page's HTML get the same scan first (secretScan()).
 */
async function refuseSecretOnPage(
  page: Page,
  holdsSecret: SecretScan,
  name: string,
): Promise<void> {
  const section = page.locator("#execute");
  const shown = [
    await section.innerText(),
    ...(await section.evaluate((root) =>
      Array.from(
        root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          "input, textarea, select",
        ),
        (field) => field.value,
      ),
    )),
    await page.content(),
  ];
  if (shown.some((text) => holdsSecret(text))) {
    throw new Error(`The page shows a secret, so ${name} was not taken.`);
  }
}

/**
 * A screenshot of the execute section only (the panel and its receipt), not the whole page, taken
 * once the page passed refuseSecretOnPage().
 */
async function shot(page: Page, name: string, holdsSecret: SecretScan): Promise<EvidenceFile> {
  await refuseSecretOnPage(page, holdsSecret, name);
  return { name, content: await page.locator("#execute").screenshot() };
}

/** The same, for a screenshot the run can do without: if taking it fails, it is left out. */
async function optionalShot(
  page: Page,
  name: string,
  holdsSecret: SecretScan,
): Promise<EvidenceFile | null> {
  await refuseSecretOnPage(page, holdsSecret, name);
  return page
    .locator("#execute")
    .screenshot()
    .then(
      (content) => ({ name, content }),
      () => null,
    );
}

/** The receipt's short form of a hash, as the demo sponsor's audit lines show it. */
const shortHash = (hash: string): string => `${hash.slice(0, 8)}...${hash.slice(-8)}`;

/** Every test of this file needs the live testnet and runs once, in the desktop project. */
function liveOnly(projectName: string): void {
  test.skip(!LIVE, "live testnet run: set DUSTIN_TESTNET=1 to build a fixture and close it");
  test.skip(projectName !== "desktop", "one live close per run: the desktop project");
}

/** Every posted fee bump of the report has a `signed` line in the demo sponsor's audit log. */
function expectDemoSigned(receipt: Receipt): void {
  const signed = receipt.audit.filter((line) => /: signed/.test(line));
  for (const tx of receipt.report.transactions) {
    if (tx.attempts === 0) continue;
    expect(signed.some((line) => line.includes(`fee bump ${shortHash(tx.hash)}`))).toBe(true);
  }
}

test.describe("the demo sponsor", () => {
  let built: Built | null = null;
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this pattern
  test.beforeAll(async ({}, testInfo) => {
    if (!LIVE || testInfo.project.name !== "desktop") return;
    testInfo.setTimeout(10 * 60_000);
    built = await buildFixture();
  });

  test("closes a fresh messy fixture on the testnet from the page, with the demo sponsor and a wallet", async ({
    page,
  }, testInfo) => {
    liveOnly(testInfo.project.name);
    test.setTimeout(20 * 60_000);
    expect(built).not.toBeNull();
    const fixture = built as Built;
    const a = fixture.manifest.accounts;
    const holder = Keypair.fromSecret(fixture.keys.secrets.fixture);
    const holdsSecret = await secretScan(Object.values(fixture.keys.secrets));
    expect(holder.publicKey()).toBe(a.fixture);

    const traffic = await watchTraffic(page);
    const wallet = await installVarial(page, { address: a.fixture, keypair: holder });
    const planText = await planOnPage(page, a.fixture, a.destination);
    await connectDemoSponsor(page);
    await connectWalletAndConfirm(page, a.destination);
    const ready = await optionalShot(page, "page-ready.png", holdsSecret);
    await runClose(page);
    const receipt = await readReceipt(page);
    const ledger = await readLedger(receipt.report);
    printSummary("demo sponsor", receipt.report, ledger);
    const screenshots = [
      ...(ready ? [ready] : []),
      await shot(page, "page-receipt.png", holdsSecret),
    ];
    await recordRun({
      label: "e6-page-demo",
      title: "The page's execute path: a close with the demo sponsor",
      what: `A fresh messy fixture closed from the page: ${WHERE}. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. The fee sponsor is the page's demo sponsor: a throwaway key made in a worker of the page, funded by Friendbot, signing each fee bump under the sponsor policy (decision I2-06).`,
      checks: [
        "The page planned the close (`plan.txt`), started the demo sponsor, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).",
        "The wallet signed each inner transaction (`wallet-signatures.json`, the inner hashes of `report.json`), and the demo sponsor signed each fee bump: its audit log has a `signed` line for every fee bump of the report (`audit-log.txt`).",
      ],
      built: fixture,
      receipt,
      ledger,
      wallet,
      traffic,
      planText,
      screenshots,
      extra: [{ name: "audit-log.txt", content: `${receipt.audit.join("\n")}\n` }],
    });

    await expectClosed(page, fixture, receipt, ledger, wallet, traffic, holdsSecret);
    expectDemoSigned(receipt);
  });
});

interface SponsorProcess {
  url: string;
  dir: string;
  child: ChildProcessWithoutNullStreams;
  output: string[];
  /** Settles once the process has ended and its output has been read to the end. */
  closed: Promise<void>;
  /** The stop, once one was asked for: the test's own and the afterAll hook's are the same. */
  stopping?: Promise<string>;
}

/** How long the sponsor process may take to end after SIGINT, and again after SIGKILL. */
const STOP_WAIT_MS = 10_000;

/** The run's temporary directory is not this repository's business: shown as <run>. */
const shownOutput = (output: readonly string[], dir: string): string =>
  output.join("\n").split(dir).join("<run>");

/**
 * Starts `dustin sponsor serve` on a free port with the key in its environment only. A start that
 * fails (the process ends, or prints no address within 30 s) ends the process and removes its
 * temporary directory before it throws.
 */
async function startSponsorProcess(secret: string): Promise<SponsorProcess> {
  // The real path, so that the process's own view of it is the one replaced in serve.txt.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "dustin-page-sponsor-")));
  const args = [
    "sponsor",
    "serve",
    "--port",
    "0",
    "--allow-origin",
    PAGE_ORIGIN,
    "--audit-log",
    join(dir, "audit-log.jsonl"),
  ];
  const output = [`$ dustin ${args.join(" ")}`];
  // The working directory is the run's own, so that no .env can supply anything; the secret is in
  // the child's environment only.
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("DUSTIN_")) env[name] = value;
  }
  env.DUSTIN_SPONSOR_SECRET = secret;
  let started: Pick<SponsorProcess, "child" | "closed"> | null = null;
  try {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: dir, env });
    const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
    started = { child, closed };
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => output.push(chunk.trimEnd()));
    child.stderr.on("data", (chunk: string) => output.push(`(standard error) ${chunk.trimEnd()}`));
    // Without a listener, an error of the child (a failed spawn or kill) would end the worker.
    child.on("error", (error) => output.push(`(child process error: ${error.message})`));
    const url = await listeningUrl(child, output, dir);
    return { url, dir, child, output, closed };
  } catch (error) {
    if (started) await endProcess(started.child, started.closed, output);
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** The address the process prints once it listens; refused if it ends first, or after 30 s. */
function listeningUrl(
  child: ChildProcessWithoutNullStreams,
  output: readonly string[],
  dir: string,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () => fail(`the sponsor process did not start within 30 s:\n${shownOutput(output, dir)}`),
      30_000,
    );
    function finish(): void {
      clearTimeout(timer);
      child.stdout.off("data", look);
      child.stderr.off("data", look);
      child.off("exit", onExit);
      child.off("error", onError);
    }
    function fail(message: string): void {
      finish();
      reject(new Error(message));
    }
    function look(): void {
      const url = /listening\s+(http:\/\/127\.0\.0\.1:\d+)/.exec(output.join("\n"))?.[1];
      if (url) {
        finish();
        resolve(url);
      }
    }
    function onExit(code: number | null, signal: NodeJS.Signals | null): void {
      fail(`the sponsor process ended (${String(code ?? signal)}):\n${shownOutput(output, dir)}`);
    }
    function onError(error: Error): void {
      fail(`the sponsor process could not start: ${error.message}`);
    }
    child.stdout.on("data", look);
    child.stderr.on("data", look);
    child.on("exit", onExit);
    child.on("error", onError);
  });
}

/** Whether the process has ended: with a code, or by a signal (then its exit code stays null). */
const ended = (child: ChildProcessWithoutNullStreams): boolean =>
  child.exitCode !== null || child.signalCode !== null;

/** Whether `closed` settles within `ms`. */
function settlesWithin(closed: Promise<void>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    void closed.then(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/**
 * Ends the process: SIGINT, on which it stops cleanly, then SIGKILL if it is still running
 * STOP_WAIT_MS later. Each step, and how the process ended, is a line of `output`.
 */
async function endProcess(
  child: ChildProcessWithoutNullStreams,
  closed: Promise<void>,
  output: string[],
): Promise<void> {
  if (!ended(child)) {
    output.push("(the test sends SIGINT)");
    child.kill("SIGINT");
    if (!(await settlesWithin(closed, STOP_WAIT_MS))) {
      output.push(`(still running ${STOP_WAIT_MS / 1000} s later: the test sends SIGKILL)`);
      child.kill("SIGKILL");
    }
  }
  if (!(await settlesWithin(closed, STOP_WAIT_MS))) {
    output.push("(the process did not end)");
    return;
  }
  output.push(
    child.exitCode !== null
      ? `(the process exited with code ${child.exitCode})`
      : `(ended by ${child.signalCode})`,
  );
}

/** Stops the process (endProcess()), once however often it is asked; its output, for serve.txt. */
function stopSponsorProcess(sponsor: SponsorProcess): Promise<string> {
  sponsor.stopping ??= endProcess(sponsor.child, sponsor.closed, sponsor.output).then(
    () => `${shownOutput(sponsor.output, sponsor.dir)}\n`,
  );
  return sponsor.stopping;
}

/**
 * Stops the process and removes its temporary directory, whatever happened before: the test's
 * finally and the afterAll hook call it, so that neither a failed test nor a timeout leaves the
 * process running with the sponsor's key, or its directory behind.
 */
async function cleanUpSponsorProcess(sponsor: SponsorProcess): Promise<void> {
  try {
    await stopSponsorProcess(sponsor);
  } finally {
    rmSync(sponsor.dir, { recursive: true, force: true });
  }
}

test.describe("the reader's sponsor process", () => {
  let built: Built | null = null;
  /** The test's sponsor process once it started; afterAll ends it even when the test failed. */
  let started: SponsorProcess | null = null;
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this pattern
  test.beforeAll(async ({}, testInfo) => {
    if (!LIVE || testInfo.project.name !== "desktop") return;
    testInfo.setTimeout(10 * 60_000);
    built = await buildFixture();
  });
  test.afterAll(async () => {
    if (started) await cleanUpSponsorProcess(started);
  });

  test("closes a fresh messy fixture from the page with dustin sponsor serve paying the fees", async ({
    page,
  }, testInfo) => {
    liveOnly(testInfo.project.name);
    test.setTimeout(20 * 60_000);
    expect(built).not.toBeNull();
    const fixture = built as Built;
    const a = fixture.manifest.accounts;
    const holder = Keypair.fromSecret(fixture.keys.secrets.fixture);
    const holdsSecret = await secretScan(Object.values(fixture.keys.secrets));

    const sponsor = await startSponsorProcess(fixture.keys.secrets.sponsor);
    started = sponsor;
    try {
      const traffic = await watchTraffic(page, [new URL(sponsor.url).origin]);
      const wallet = await installVarial(page, { address: a.fixture, keypair: holder });
      const planText = await planOnPage(page, a.fixture, a.destination);
      await connectSponsorProcess(page, sponsor.url);
      await connectWalletAndConfirm(page, a.destination);
      const ready = await optionalShot(page, "page-ready.png", holdsSecret);
      await runClose(page);
      const receipt = await readReceipt(page);
      const ledger = await readLedger(receipt.report);
      printSummary("sponsor process", receipt.report, ledger);
      const serve = await stopSponsorProcess(sponsor);
      const audit = readFileSync(join(sponsor.dir, "audit-log.jsonl"), "utf8");
      const signed = audit
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as { decision: string; feeBumpHash: string | null })
        .filter((record) => record.decision === "signed")
        .map((record) => record.feeBumpHash);
      const screenshots = [
        ...(ready ? [ready] : []),
        await shot(page, "page-receipt.png", holdsSecret),
      ];
      await recordRun({
        label: "e6-page-serve",
        title: "The page's execute path: a close with the reader's sponsor process",
        what: `A fresh messy fixture closed from the page: ${WHERE}. The fee sponsor is the one the pilot guide's step 4b uses: \`dustin sponsor serve\`, started by the test on a free loopback port with the fixture's fee sponsor key in its environment only and this page's origin allowed (\`--allow-origin ${PAGE_ORIGIN}\`). The page reached it across origins, so the browser's CORS checks ran against the server's own answers. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook.`,
        checks: [
          "The page planned the close (`plan.txt`), connected to the sponsor process at its loopback URL, connected the wallet, took the typed confirmation and ran the close; the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).",
          "The sponsor process signed each fee bump under its policy and wrote each one to its audit log before answering: every fee bump hash of `report.json` is a `signed` line of `audit-log.jsonl`; `serve.txt` shows its start-up text and one line per decision.",
        ],
        built: fixture,
        receipt,
        ledger,
        wallet,
        traffic,
        planText,
        screenshots,
        rows: [
          [
            "Sponsor process",
            `\`dustin sponsor serve\` of this commit's build (\`dist/cli/main.js\`) at \`${sponsor.url}\`, a free loopback port`,
          ],
        ],
        extra: [
          { name: "audit-log.jsonl", content: audit },
          { name: "serve.txt", content: serve },
        ],
      });

      await expectClosed(page, fixture, receipt, ledger, wallet, traffic, holdsSecret);
      expect(receipt.report.feeSponsor).toBe(a.sponsor);
      for (const tx of receipt.report.transactions) {
        if (tx.attempts > 0) expect(signed).toContain(tx.hash);
      }
    } finally {
      await cleanUpSponsorProcess(sponsor);
    }
  });
});

test.describe("a change after the plan", () => {
  let built: Built | null = null;
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this pattern
  test.beforeAll(async ({}, testInfo) => {
    if (!LIVE || testInfo.project.name !== "desktop") return;
    testInfo.setTimeout(10 * 60_000);
    built = await buildFixture();
  });

  test("stops before anything is signed when the account changed after the plan, then closes after planning again", async ({
    page,
  }, testInfo) => {
    liveOnly(testInfo.project.name);
    test.setTimeout(25 * 60_000);
    expect(built).not.toBeNull();
    const fixture = built as Built;
    const a = fixture.manifest.accounts;
    const holder = Keypair.fromSecret(fixture.keys.secrets.fixture);
    const holdsSecret = await secretScan(Object.values(fixture.keys.secrets));

    const traffic = await watchTraffic(page);
    const wallet = await installVarial(page, { address: a.fixture, keypair: holder });
    const planText = await planOnPage(page, a.fixture, a.destination);
    await connectDemoSponsor(page);

    // The account changes after the plan the reader approves: the issuer of DUSTB sends 0.0000002
    // more of it, so the plan made again before signing differs from the approved one.
    const dustb = fixture.manifest.assets.find((asset) => asset.code === "DUSTB");
    expect(dustb).toBeDefined();
    const issuerSecret = Object.values(fixture.keys.secrets).find(
      (secret) => Keypair.fromSecret(secret).publicKey() === dustb?.issuer,
    );
    expect(issuerSecret).toBeDefined();
    const issuer = Keypair.fromSecret(issuerSecret as string);
    const server = new Horizon.Server(HORIZON);
    const payment = new TransactionBuilder(await server.loadAccount(issuer.publicKey()), {
      fee: "1000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(
        Operation.payment({
          destination: a.fixture,
          asset: new Asset("DUSTB", issuer.publicKey()),
          amount: "0.0000002",
        }),
      )
      .setTimeout(120)
      .build();
    payment.sign(issuer);
    const submitted = await server.submitTransaction(payment);
    const paymentHash = submitted.hash;
    const setupRecord = await horizonGet(`/transactions/${paymentHash}`);

    await connectWalletAndConfirm(page, a.destination);
    const stoppedLine = await runClose(page);
    const stopped = await readReceipt(page);
    const stoppedShot = await shot(page, "page-stopped.png", holdsSecret);
    const signedBeforeReplan = wallet.signed.length;

    // "Plan again" hides the old plan and ends the panel at once; the new plan shows when it comes.
    await page.getByRole("button", { name: "Plan again" }).click();
    await expect(page.locator("#plan-again")).toHaveCount(0);
    await expect(page.locator("#result")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
    const planAgainText = await page.locator("#result").innerText();
    const dustBefore = dustb?.dust ?? "";
    const dustAfter = addAmounts(dustBefore, "0.0000002");
    await connectDemoSponsor(page);
    await connectWalletAndConfirm(page, a.destination);
    await runClose(page);
    const receipt = await readReceipt(page);
    const ledger = await readLedger(receipt.report);
    printSummary("after a change", receipt.report, ledger);
    await recordRun({
      label: "e6-page-drift",
      title:
        "The page's execute path: the account changed after the plan, the close stopped before signing, then closed",
      what: `The SOW's week-2 plan says the page refuses to run if the account changed since the plan. The page: ${WHERE}. A fresh messy fixture was planned there and the demo sponsor connected; then the test changed the account on the ledger (its issuer sent 0.0000002 more DUSTB, \`setup.json\`). The close read the account again and planned again before signing, found a plan other than the one approved, and stopped with \`PLAN_CHANGED\` before the wallet was asked for anything. After "Plan again" the page planned from the ledger as it was, and the second close ran to the end. The wallet is an emulated Varial extension, signing in the test's process; the page carries no test hook.`,
      checks: [
        `The payment of \`setup.json\` (\`${paymentHash}\`) changed the account after the plan of \`plan.txt\`: the plan's return of DUSTB to its issuer grew from ${dustBefore} (\`plan.txt\`) to ${dustAfter} (\`plan-again.txt\`).`,
        `The first close stopped before anything was signed or submitted: \`report-stopped.json\` has status \`${stopped.report.status}\`, stop \`${stopped.report.stop?.code ?? "none"}\` and no submitted transaction; the wallet had signed ${signedBeforeReplan} transactions at that point, and the first demo sponsor's audit log held ${stopped.audit.length} decisions (\`page-stopped.png\`, \`receipt-stopped.txt\`, \`audit-log-stopped.json\`).`,
        'After "Plan again", the second close ran with a new demo sponsor and the receipt says CLOSED (`page-receipt.png`, `receipt.txt`).',
      ],
      built: fixture,
      receipt,
      ledger,
      wallet,
      traffic,
      planText,
      screenshots: [stoppedShot, await shot(page, "page-receipt.png", holdsSecret)],
      rows: [["Change after the plan", `${transactionLinks(paymentHash)} (\`${paymentHash}\`)`]],
      extra: [
        {
          name: "setup.json",
          content: json({
            purpose: "the issuer sends 0.0000002 DUSTB to the account after the plan",
            hash: paymentHash,
            envelopeXdr: payment.toXDR(),
            horizon: setupRecord.body,
          }),
        },
        { name: "plan-again.txt", content: `${planAgainText.trim()}\n` },
        { name: "report-stopped.json", content: json(stopped.report) },
        { name: "receipt-stopped.txt", content: `${stopped.text.trim()}\n` },
        { name: "audit-log-stopped.json", content: json(stopped.audit) },
        { name: "audit-log.txt", content: `${receipt.audit.join("\n")}\n` },
      ],
    });

    expect(planText).toContain(`return ${dustBefore} DUSTB to issuer`);
    expect(planAgainText).toContain(`return ${dustAfter} DUSTB to issuer`);
    expect(stoppedLine).toContain(
      "ABORTED: Stopped before anything was signed: the account changed since the plan you approved.",
    );
    expect(stopped.report.status).toBe("aborted");
    expect(stopped.report.stop?.code).toBe("PLAN_CHANGED");
    expect(stopped.report.transactions.filter((tx) => tx.attempts > 0)).toEqual([]);
    expect(signedBeforeReplan).toBe(0);
    expect(stopped.audit).toEqual([]);
    await expectClosed(page, fixture, receipt, ledger, wallet, traffic, holdsSecret);
    expectDemoSigned(receipt);
  });
});
