import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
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
  runStamp,
  secretScan,
  transactionLinks,
  writeRun,
  type EvidenceFile,
  type SecretScan,
} from "./helpers/evidence";
import { installVarial } from "./helpers/wallet";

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
 * fee bump the sponsor paid, and checks the wallet's signatures against the report's inner hashes.
 * With DUSTIN_EVIDENCE=1 each also writes its run directory under evidence/runs/
 * (web/e2e/helpers/evidence.ts), only once its checks ran: a run whose checks all passed is evidence
 * of its case; a run whose check failed is written for diagnosis, with FAILED.md naming the check
 * and a summary that claims nothing, and is never committed (evidence/runs/README.md).
 */

const LIVE = process.env.DUSTIN_TESTNET === "1";
const PAGE_ORIGIN = "http://127.0.0.1:4173";
const ALLOWED_HOSTS = new Set(["horizon-testnet.stellar.org", "friendbot.stellar.org"]);
const CLI = fileURLToPath(new URL("../../dist/cli/main.js", import.meta.url));
const ROOT = fileURLToPath(new URL("../../", import.meta.url));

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
    /** Times the envelope was posted: after a 429 the same envelope is posted again. */
    attempts: number;
    /** Which envelope of its planned transaction this is: 1, and one more for each rebuild. */
    attempt: number;
    /** The plan the envelope belongs to: 0 for the approved one, n for the n-th re-plan. */
    round: number;
    feeChargedStroops: number | null;
  }>;
  replans: unknown[];
  verification: { accountExists: boolean; horizonStatus: number } | null;
  recovery: {
    mergedXlm: string | null;
    feesPaidByAccount: string;
    feesPaidBySponsorStroops: number;
  };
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

/** The page's requests as they stand: what the checks see is what the record holds. */
const snapshot = (traffic: Traffic): Traffic => ({
  requests: [...traffic.requests],
  leaks: [...traffic.leaks],
});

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
  /** The status word the receipt shows (CLOSED, ABORTED, ...), which the summary repeats. */
  word: string;
}

async function readReceipt(page: Page): Promise<Receipt> {
  const receipt = page.locator("#receipt");
  const report = JSON.parse(
    (await receipt.locator("pre.json").textContent()) ?? "null",
  ) as ReportJson;
  const text = (await receipt.locator("pre.cli").textContent()) ?? "";
  const audit = await receipt.locator("ol.audit li").allTextContents();
  const [word = ""] = await receipt.locator(".status-line .status-word").allTextContents();
  return { report, text, audit, word: word.trim() };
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

/** Whether every envelope was posted once at most, and none was rebuilt or planned again. */
const withoutRetries = (report: ReportJson): boolean =>
  report.replans.length === 0 &&
  report.transactions.every((tx) => tx.attempts <= 1 && tx.attempt === 1 && tx.round === 0);

/** The envelopes of the report that were posted. */
const posted = (report: ReportJson): ReportJson["transactions"] =>
  report.transactions.filter((tx) => tx.attempts > 0);

/**
 * The checks every closed run makes of the ledger, the wallet and the page. `signed` and `traffic`
 * are what the run captured for its record.
 */
async function expectClosed(
  page: Page,
  built: Built,
  receipt: Receipt,
  ledger: LedgerView,
  signed: readonly string[],
  traffic: Traffic,
  holdsSecret: SecretScan,
): Promise<void> {
  const { report } = receipt;
  const account = built.manifest.accounts.fixture;
  await expect(page.locator("#run-status"), "the page's status line").toContainText(
    `CLOSED: The account is closed: Horizon answers 404 for ${account}.`,
  );
  expect(receipt.word, "the receipt's status word").toBe("CLOSED");
  expect(report.status, "the report's status").toBe("closed");
  expect(report.verification, "the report's verification").toMatchObject({
    accountExists: false,
    horizonStatus: 404,
  });
  expect(ledger.accountAfter.status, "Horizon's status for the account afterwards").toBe(404);
  const applied = report.transactions.filter((tx) => tx.result === "applied");
  expect(applied.length, "the applied transactions").toBeGreaterThan(0);
  report.transactions.forEach((tx, i) => {
    if (tx.result === "applied") {
      expect(ledger.records[i]?.horizon, `Horizon's record of transaction ${i + 1}`).toMatchObject({
        fee_account: report.feeSponsor,
        source_account: account,
      });
    }
  });
  // The wallet signed the inner transaction of every envelope that applied (wallet-signatures.json
  // against the inner hashes of report.json); when every envelope was posted once, and none was
  // rebuilt or planned again, it signed exactly the report's inner transactions, in their order.
  for (const tx of applied) {
    expect(signed, `the wallet's signature of the inner transaction ${tx.innerHash}`).toContain(
      tx.innerHash,
    );
  }
  if (withoutRetries(report)) {
    expect(signed, "the wallet's signatures, against the report's inner hashes in order").toEqual(
      report.transactions.map((tx) => tx.innerHash),
    );
  }
  // The page shows no secret of the fixture: the evidence's own scan, whose failure names none.
  expect(holdsSecret(await page.content()), "the page shows a secret of the fixture").toBe(false);
  expect(traffic.leaks, "the requests the test refused").toEqual([]);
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
  /** The title of a run whose checks passed. */
  title: string;
  /** The case in a few neutral words, after "the page's execute path", for a failed run. */
  attempt: string;
  /** What ran, in a few sentences of the summary of a run whose checks passed. */
  what: string;
  /**
   * The reviewer's checks, in order, worded from what the run captured; the transaction checks are
   * added after them.
   */
  checks: string[];
  built: Built;
  receipt: Receipt;
  ledger: LedgerView;
  /** The hashes of the inner transactions the wallet had signed when the run was captured. */
  signed: readonly string[];
  /** The page's requests when the run was captured (snapshot()). */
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

/** "the receipt says CLOSED": the word the receipt showed, so that the summary claims no other. */
const receiptSays = (receipt: Receipt): string =>
  receipt.word ? `the receipt says ${receipt.word}` : "the receipt shows no status word";

/** The wallet's signatures against the inner transactions of the report, for the summary. */
function walletLine(report: ReportJson, signed: readonly string[]): string {
  const inner = report.transactions.map((tx) => tx.innerHash);
  const found = inner.filter((hash) => signed.includes(hash)).length;
  return inner.length > 0 && found === inner.length
    ? "The wallet signed each inner transaction (`wallet-signatures.json`, the inner hashes of `report.json`)"
    : `The wallet signed ${found} of the ${inner.length} inner transactions of \`report.json\` (\`wallet-signatures.json\`)`;
}

/** A local path is nobody's business in a run directory: the checkout, temp and home cut out. */
function withoutLocalPaths(text: string): string {
  const paths: Array<[string, string]> = [
    [ROOT, ""],
    [realpathSync(tmpdir()), "<tmp>"],
    [tmpdir(), "<tmp>"],
    [homedir(), "~"],
  ];
  return paths.reduce((out, [path, shown]) => out.split(path).join(shown), text);
}

/** FAILED.md: the check that failed, as Playwright reported it, with no local path or secret. */
async function failedNote(story: Story, name: string, error: unknown): Promise<string> {
  const holdsSecret = await secretScan(Object.values(story.built.keys.secrets));
  const message = withoutLocalPaths(
    stripVTControlCharacters(error instanceof Error ? error.message : String(error)),
  ).trim();
  const line = error instanceof Error ? /live\.spec\.ts:(\d+)/.exec(error.stack ?? "")?.[1] : null;
  return [
    `# FAILED: ${name}`,
    "",
    `A check of \`web/e2e/live.spec.ts\`${line ? ` (line ${line} at commit \`${commitOf()}\`)` : ""} failed after the close, so this run did not meet its expectations. It is not evidence of its case, and it is never committed (\`evidence/runs/README.md\`).`,
    "",
    ...(holdsSecret(message)
      ? ["The failure's message holds a secret of the fixture, so it is not written here."]
      : [
          "The failure, as Playwright reported it:",
          "",
          ...message.split("\n").map((text) => `    ${text}`.trimEnd()),
        ]),
    "",
    `Everything the run gathered up to that check is in this directory, for diagnosis. The fixture ${story.built.manifest.id} was built for this run alone and is not used again: run the test again, which builds a fresh fixture.`,
    "",
  ].join("\n");
}

/**
 * Writes the run directory (DUSTIN_EVIDENCE=1 only); its path, or null. Every sentence of the
 * summary that could be false is worded from what the run captured (the receipt's status word, the
 * report, Horizon's answers, the wallet's signatures), never assumed. Without `failure`, every
 * check of the run passed and the directory is evidence of its case; with it, a check failed: the
 * directory is written for diagnosis, with FAILED.md naming the check and a title and introduction
 * that claim nothing, and is never committed (evidence/runs/README.md).
 */
async function recordRun(story: Story, failure?: { error: unknown }): Promise<string | null> {
  if (!WRITE_EVIDENCE) return null;
  const failed = failure !== undefined;
  const { report } = story.receipt;
  const a = story.built.manifest.accounts;
  const at = new Date();
  const name = `${runStamp(at)}-${story.label}`;
  const closed = story.ledger.accountAfter.status === 404;
  const recorded = story.ledger.records.flatMap(({ horizon }) =>
    horizon === null ? [] : [horizon as { fee_account?: unknown; source_account?: unknown }],
  );
  const named = recorded.filter(
    (record) => record.fee_account === report.feeSponsor && record.source_account === a.fixture,
  ).length;
  const everyNamed =
    recorded.length > 0 &&
    recorded.length === report.transactions.length &&
    named === recorded.length;
  const txRows = report.transactions.map((tx, i) =>
    tx.attempts === 0
      ? `| ${i + 1} | ${tx.phase}, signed and never submitted | \`${tx.hash}\` | | | | \`tx-${i + 1}.json\` (null) |`
      : `| ${i + 1} | ${tx.result === "applied" ? (PURPOSE[tx.phase] ?? tx.phase) : `${tx.phase}, submitted and not applied (${tx.result})`} | \`${tx.hash}\` | ${tx.ledger ?? ""} | ${tx.feeChargedStroops ?? ""} | ${transactionLinks(tx.hash)} | \`tx-${i + 1}.json\` |`,
  );
  const summary = [
    failed ? `# FAILED: the page's execute path ${story.attempt}` : `# ${story.title}`,
    "",
    failed
      ? `The test ran the page's execute path ${story.attempt}: ${WHERE}. The lines below say what the files show, not what the test expected.`
      : story.what,
    "",
    `Written by \`web/e2e/live.spec.ts\` with \`DUSTIN_TESTNET=1 DUSTIN_EVIDENCE=1\`, on the release candidate 0.2.0 at commit \`${commitOf()}\`. Public data only: public keys, hashes, envelopes and Horizon JSON. The fixture's secret keys stayed in the test's memory; every file here was scanned before it was written, for a secret seed by either rule of the SDK's \`redact()\` and for each of those keys, and each screenshot was taken only once the page's text and fields had passed the same scan.`,
    "",
    ...(failed
      ? [
          "**This run did not meet its expectations: see `FAILED.md`. It is not evidence of the case.**",
          "",
        ]
      : []),
    "## What the reviewer should see",
    "",
    ...[
      ...story.checks,
      report.transactions.length === 0
        ? "The report holds no transaction, so Horizon has no record of one."
        : everyNamed
          ? `Every transaction below names ${closed ? "the closed account" : "the account"} \`${a.fixture}\` as its source and the sponsor \`${report.feeSponsor}\` as its fee account: Horizon's records are \`tx-<n>.json\`.`
          : `Of the ${report.transactions.length} transactions below, Horizon has a record of ${recorded.length} (\`tx-<n>.json\`), and ${named} of those name the account \`${a.fixture}\` as their source and the sponsor \`${report.feeSponsor}\` as their fee account.`,
      `Horizon answers HTTP ${story.ledger.accountAfter.status} for the account afterwards (\`account-after.json\`; [Horizon](${HORIZON}/accounts/${a.fixture})).`,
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
    `| Account${closed ? " (closed)" : ""} | \`${a.fixture}\`: ${accountLinks(a.fixture)} |`,
    `| Destination | \`${a.destination}\`: ${accountLinks(a.destination)} |`,
    `| Fee sponsor${everyNamed ? " (fee account of every transaction)" : ""} | \`${report.feeSponsor}\`: ${accountLinks(report.feeSponsor)} |`,
    ...(story.rows ?? []).map(([field, value]) => `| ${field} | ${value} |`),
    `| Report status | ${report.status} |`,
    `| Plan hash of the run | \`${report.planHash}\` |`,
    `| Merged XLM (from the merge result) | ${report.recovery.mergedXlm ?? "none"} |`,
    `| Fees paid by the account / by the sponsor | ${report.recovery.feesPaidByAccount} / ${report.recovery.feesPaidBySponsorStroops} stroops |`,
    `| Horizon for the account afterwards | HTTP ${story.ledger.accountAfter.status} |`,
    `| Signatures the wallet made | ${story.signed.length} |`,
    "",
    "## Transactions",
    "",
    ...(txRows.length > 0
      ? [
          "| # | Purpose | Fee bump hash | Ledger | Fee charged (stroops) | Links | Record |",
          "|---|---|---|---|---|---|---|",
          ...txRows,
        ]
      : ["None: the report holds no transaction."]),
    "",
    "## Files",
    "",
    "| File | Content |",
    "|---|---|",
    "| `summary.md` | This page |",
    ...(failed
      ? ["| `FAILED.md` | Why the run did not meet its expectations: the check that failed |"]
      : []),
    "| `fixture-manifest.json` | The fixture's public manifest: public keys, assets, offers, data entries and the hashes of its construction transactions |",
    "| `plan.txt` | The plan as the page showed it before the panel was opened |",
    "| `report.json` | The close report from the page's receipt (Report JSON): every transaction with its outer and inner hash, ledger, fee and both envelopes |",
    '| `receipt.txt` | The same receipt as the CLI prints it (the receipt\'s "As the CLI prints it") |',
    ...(story.ledger.records.length > 0
      ? [
          "| `tx-<n>.json` | Horizon `GET /transactions/{hash}` for the n-th transaction of the report, as `{ hash, horizon }` |",
        ]
      : []),
    "| `account-after.json` | Horizon `GET /accounts/{account}` after the close: status and body |",
    "| `wallet-signatures.json` | The hashes of the inner transactions the emulated wallet signed, in order |",
    "| `requests.txt` | Every request the page made, method and URL, in order |",
    ...(story.extra ?? []).map(
      (file) => `| \`${file.name}\` | ${describeExtra(file.name, failed)} |`,
    ),
    ...story.screenshots.map(
      (file) =>
        `| \`${file.name}\` | A screenshot of the page's execute section: ${describeShot(file.name, failed)} |`,
    ),
    "",
  ].join("\n");
  const files: EvidenceFile[] = [
    { name: "summary.md", content: summary },
    ...(failure
      ? [{ name: "FAILED.md", content: await failedNote(story, name, failure.error) }]
      : []),
    { name: "fixture-manifest.json", content: json(story.built.manifest) },
    { name: "plan.txt", content: `${story.planText.trim()}\n` },
    { name: "report.json", content: json(report) },
    { name: "receipt.txt", content: `${story.receipt.text.trim()}\n` },
    ...story.ledger.records.map((record, i) => ({
      name: `tx-${i + 1}.json`,
      content: json(record),
    })),
    { name: "account-after.json", content: json(story.ledger.accountAfter) },
    { name: "wallet-signatures.json", content: json(story.signed) },
    { name: "requests.txt", content: `${story.traffic.requests.join("\n")}\n` },
    ...(story.extra ?? []),
    ...story.screenshots,
  ];
  const dir = await writeRun(story.label, files, Object.values(story.built.keys.secrets), at);
  console.log(
    failed
      ? `[live] the failed run, for diagnosis only (FAILED.md), written to ${dir}`
      : `[live] evidence written to ${dir}`,
  );
  return dir;
}

/**
 * Runs the checks of a run before anything of it is written. When one fails, the run is written for
 * diagnosis (recordRun() with the failure) from what `story` gathered so far, and the failure is
 * thrown again; a run that cannot be written then is said on the console, and the failure stays the
 * test's error.
 */
async function checkOrRecordFailure(
  story: () => Story | Promise<Story>,
  checks: () => void | Promise<void>,
): Promise<void> {
  try {
    await checks();
  } catch (error) {
    if (WRITE_EVIDENCE) {
      try {
        await recordRun(await story(), { error });
      } catch (writeError) {
        console.log(
          `[live] the failed run was not written: ${writeError instanceof Error ? writeError.message : String(writeError)}`,
        );
      }
    }
    throw error;
  }
}

/** The checks first; the run directory only once every one of them passed (DUSTIN_EVIDENCE=1). */
async function checkThenRecord(story: Story, checks: () => void | Promise<void>): Promise<void> {
  await checkOrRecordFailure(() => story, checks);
  await recordRun(story);
}

/** What a file of the run holds; in a failed run, nothing that only a passed check would show. */
function describeExtra(name: string, failed: boolean): string {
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
      return failed
        ? "The report of the first close, the one run from the plan of `plan.txt`"
        : "The report of the close that stopped before signing (`PLAN_CHANGED`)";
    case "receipt-stopped.txt":
      return "The same, as the CLI prints it";
    case "audit-log-stopped.json":
      return failed
        ? "The first demo sponsor's audit log as the first close's receipt lists it, one string per decision"
        : "The first demo sponsor's audit log as the stopped receipt lists it, one string per decision";
    default:
      return "";
  }
}

function describeShot(name: string, failed: boolean): string {
  switch (name) {
    case "page-ready.png":
      return "the panel with the sponsor and the wallet connected and the confirmation typed, before the close";
    case "page-stopped.png":
      return failed
        ? "the receipt of the first close"
        : "the receipt of the close that stopped before signing";
    case "page-receipt.png":
      return "the receipt after the close";
    default:
      return name;
  }
}

/** An amount with at most seven decimals, as Horizon and the plan write it, in stroops. */
function stroopsOf(amount: string): bigint {
  const [whole = "0", fraction = ""] = amount.split(".");
  return BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, "0").slice(0, 7));
}

/** The sum of two amounts with at most seven decimals, as Horizon and the plan write them. */
function addAmounts(a: string, b: string): string {
  const sum = stroopsOf(a) + stroopsOf(b);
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

/** Whether the demo sponsor's audit log, as the receipt lists it, signed the fee bump. */
const demoSigned = (receipt: Receipt, hash: string): boolean =>
  receipt.audit.some(
    (line) => /: signed/.test(line) && line.includes(`fee bump ${shortHash(hash)}`),
  );

/** Every posted fee bump of the report has a `signed` line in the demo sponsor's audit log. */
function expectDemoSigned(receipt: Receipt): void {
  for (const tx of posted(receipt.report)) {
    expect(demoSigned(receipt, tx.hash), `the demo sponsor's signed line for ${tx.hash}`).toBe(
      true,
    );
  }
}

/** The demo sponsor's audit log against the posted fee bumps of the report, for the summary. */
function demoAuditLine(receipt: Receipt): string {
  const fees = posted(receipt.report);
  const found = fees.filter((tx) => demoSigned(receipt, tx.hash)).length;
  return fees.length > 0 && found === fees.length
    ? "the demo sponsor signed each fee bump: its audit log has a `signed` line for every fee bump of the report (`audit-log.txt`)"
    : `the demo sponsor's audit log has a \`signed\` line for ${found} of the ${fees.length} fee bumps the report posted (\`audit-log.txt\`)`;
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
    // Everything the record holds is captured before any check, so that a failed check keeps it.
    const receipt = await readReceipt(page);
    const ledger = await readLedger(receipt.report);
    const signed = [...wallet.signed];
    const seen = snapshot(traffic);
    printSummary("demo sponsor", receipt.report, ledger);
    const screenshots = [
      ...(ready ? [ready] : []),
      await shot(page, "page-receipt.png", holdsSecret),
    ];
    await checkThenRecord(
      {
        label: "e6-page-demo",
        title: "The page's execute path: a close with the demo sponsor",
        attempt: "with the demo sponsor",
        what: `A fresh messy fixture closed from the page: ${WHERE}. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook. The fee sponsor is the page's demo sponsor: a throwaway key made in a worker of the page, funded by Friendbot, signing each fee bump under the sponsor policy (decision I2-06).`,
        checks: [
          `The page planned the close (\`plan.txt\`), started the demo sponsor, connected the wallet, took the typed confirmation and ran the close; ${receiptSays(receipt)} (\`page-receipt.png\`, \`receipt.txt\`).`,
          `${walletLine(receipt.report, signed)}, and ${demoAuditLine(receipt)}.`,
        ],
        built: fixture,
        receipt,
        ledger,
        signed,
        traffic: seen,
        planText,
        screenshots,
        extra: [{ name: "audit-log.txt", content: `${receipt.audit.join("\n")}\n` }],
      },
      async () => {
        await expectClosed(page, fixture, receipt, ledger, signed, seen, holdsSecret);
        expectDemoSigned(receipt);
      },
    );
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

/** The fee bump hashes the sponsor process's audit log says it signed; null if a line is not JSON. */
function signedFeeBumps(audit: string): string[] | null {
  try {
    return audit
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as { decision: string; feeBumpHash: string | null })
      .filter((record) => record.decision === "signed")
      .flatMap((record) => (record.feeBumpHash === null ? [] : [record.feeBumpHash]));
  } catch {
    return null;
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
      // Everything the record holds is captured before any check, so that a failed check keeps it:
      // the process is stopped first, so that its audit log is complete when it is read, and both
      // are in memory before its directory goes.
      const receipt = await readReceipt(page);
      const ledger = await readLedger(receipt.report);
      const signed = [...wallet.signed];
      const seen = snapshot(traffic);
      printSummary("sponsor process", receipt.report, ledger);
      const serve = await stopSponsorProcess(sponsor);
      const auditFile = join(sponsor.dir, "audit-log.jsonl");
      const audit = existsSync(auditFile) ? readFileSync(auditFile, "utf8") : "";
      const logged = signedFeeBumps(audit);
      const screenshots = [
        ...(ready ? [ready] : []),
        await shot(page, "page-receipt.png", holdsSecret),
      ];
      const fees = posted(receipt.report);
      const inLog = fees.filter((tx) => logged?.includes(tx.hash) ?? false).length;
      await checkThenRecord(
        {
          label: "e6-page-serve",
          title: "The page's execute path: a close with the reader's sponsor process",
          attempt: "with the reader's sponsor process",
          what: `A fresh messy fixture closed from the page: ${WHERE}. The fee sponsor is the one the pilot guide's step 4b uses: \`dustin sponsor serve\`, started by the test on a free loopback port with the fixture's fee sponsor key in its environment only and this page's origin allowed (\`--allow-origin ${PAGE_ORIGIN}\`). The page reached it across origins, so the browser's CORS checks ran against the server's own answers. The wallet is an emulated Varial extension: the test answers the extension's own messages and signs each inner transaction with the fixture account's key in the test's process; the page carries no test hook.`,
          checks: [
            `The page planned the close (\`plan.txt\`), connected to the sponsor process at its loopback URL, connected the wallet, took the typed confirmation and ran the close; ${receiptSays(receipt)} (\`page-receipt.png\`, \`receipt.txt\`).`,
            fees.length > 0 && inLog === fees.length
              ? "The sponsor process signed each fee bump under its policy and wrote each one to its audit log before answering: every fee bump hash of `report.json` is a `signed` line of `audit-log.jsonl`; `serve.txt` shows its start-up text and one line per decision."
              : `The sponsor process's audit log has a \`signed\` line for ${inLog} of the ${fees.length} fee bumps \`report.json\` posted (\`audit-log.jsonl\`); \`serve.txt\` shows its start-up text and one line per decision.`,
          ],
          built: fixture,
          receipt,
          ledger,
          signed,
          traffic: seen,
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
        },
        async () => {
          await expectClosed(page, fixture, receipt, ledger, signed, seen, holdsSecret);
          expect(receipt.report.feeSponsor, "the report's fee sponsor").toBe(a.sponsor);
          expect(logged, "the lines of audit-log.jsonl, each a JSON record").not.toBeNull();
          for (const tx of fees) {
            expect(logged, `the audit log's signed line for ${tx.hash}`).toContain(tx.hash);
          }
        },
      );
    } finally {
      await cleanUpSponsorProcess(sponsor);
    }
  });
});

/** The amount of DUSTB a plan, as the page shows it, returns to its issuer; null when none. */
const dustbReturned = (plan: string): string | null =>
  /return (\d+\.\d+) DUSTB to issuer/.exec(plan)?.[1] ?? null;

interface DriftRun {
  paymentHash: string;
  planText: string;
  stopped: Receipt;
  signedBeforeReplan: number;
  /** The close after "Plan again"; null when the run stopped before it. */
  second: { receipt: Receipt; planAgainText: string } | null;
}

/** The drift run's own checks for the summary, worded from what it captured. */
function driftChecks(run: DriftRun): string[] {
  const { report } = run.stopped;
  const before = dustbReturned(run.planText);
  const after = run.second ? dustbReturned(run.second.planAgainText) : null;
  const grew = before !== null && after !== null && stroopsOf(after) > stroopsOf(before);
  const submitted = posted(report).length;
  const stoppedClean =
    report.status === "aborted" && submitted === 0 && run.signedBeforeReplan === 0;
  return [
    `The payment of \`setup.json\` (\`${run.paymentHash}\`) changed the account after the plan of \`plan.txt\`: ${
      grew
        ? `the plan's return of DUSTB to its issuer grew from ${before} (\`plan.txt\`) to ${after} (\`plan-again.txt\`)`
        : `the plan's return of DUSTB to its issuer is ${before ?? "missing"} in \`plan.txt\`${run.second ? ` and ${after ?? "missing"} in \`plan-again.txt\`` : ", and the page did not plan again"}`
    }.`,
    `${stoppedClean ? "The first close stopped before anything was signed or submitted" : `The first close did not stop before signing as the test expected, and ${receiptSays(run.stopped)}`}: \`report-stopped.json\` has status \`${report.status}\`, stop \`${report.stop?.code ?? "none"}\` and ${submitted === 0 ? "no submitted transaction" : `${submitted} submitted transactions`}; the wallet had signed ${run.signedBeforeReplan} transactions at that point, and the first demo sponsor's audit log held ${run.stopped.audit.length} decisions (\`page-stopped.png\`, \`receipt-stopped.txt\`, \`audit-log-stopped.json\`).`,
    run.second
      ? `After "Plan again", the second close ran with a new demo sponsor and ${receiptSays(run.second.receipt)} (\`page-receipt.png\`, \`receipt.txt\`).`
      : 'The run stopped there: the page was not asked to "Plan again", and no second close ran.',
  ];
}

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
    const dustBefore = dustb?.dust ?? "";
    const dustAfter = addAmounts(dustBefore, "0.0000002");

    await connectWalletAndConfirm(page, a.destination);
    const stoppedLine = await runClose(page);
    const stopped = await readReceipt(page);
    const stoppedShot = await shot(page, "page-stopped.png", holdsSecret);
    const signedBeforeReplan = wallet.signed.length;

    /** The run's record: with the second close, or with the first alone when it stopped there. */
    const driftStory = async (
      second: {
        receipt: Receipt;
        ledger: LedgerView;
        planAgainText: string;
        shot: EvidenceFile;
      } | null,
      signed: readonly string[],
      seen: Traffic,
    ): Promise<Story> => ({
      label: "e6-page-drift",
      title:
        "The page's execute path: the account changed after the plan, the close stopped before signing, then closed",
      attempt: "with the account changed after the plan",
      what: `The SOW's week-2 plan says the page refuses to run if the account changed since the plan. The page: ${WHERE}. A fresh messy fixture was planned there and the demo sponsor connected; then the test changed the account on the ledger (its issuer sent 0.0000002 more DUSTB, \`setup.json\`). The close read the account again and planned again before signing, found a plan other than the one approved, and stopped with \`PLAN_CHANGED\` before the wallet was asked for anything. After "Plan again" the page planned from the ledger as it was, and the second close ran to the end. The wallet is an emulated Varial extension, signing in the test's process; the page carries no test hook.`,
      checks: driftChecks({ paymentHash, planText, stopped, signedBeforeReplan, second }),
      built: fixture,
      receipt: second?.receipt ?? stopped,
      ledger: second?.ledger ?? (await readLedger(stopped.report)),
      signed,
      traffic: seen,
      planText,
      screenshots: second ? [stoppedShot, second.shot] : [stoppedShot],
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
        ...(second
          ? [{ name: "plan-again.txt", content: `${second.planAgainText.trim()}\n` }]
          : []),
        { name: "report-stopped.json", content: json(stopped.report) },
        { name: "receipt-stopped.txt", content: `${stopped.text.trim()}\n` },
        { name: "audit-log-stopped.json", content: json(stopped.audit) },
        ...(second
          ? [{ name: "audit-log.txt", content: `${second.receipt.audit.join("\n")}\n` }]
          : []),
      ],
    });

    // The first close must have stopped before signing, or "Plan again" never comes: checked here,
    // and a failure is recorded with what the run has so far.
    const signedAtStop = [...wallet.signed];
    const seenAtStop = snapshot(traffic);
    await checkOrRecordFailure(
      () => driftStory(null, signedAtStop, seenAtStop),
      () => {
        expect(planText, "the return of DUSTB in plan.txt").toContain(
          `return ${dustBefore} DUSTB to issuer`,
        );
        expect(stoppedLine, "the first close's status line").toContain(
          "ABORTED: Stopped before anything was signed: the account changed since the plan you approved.",
        );
        expect(stopped.report.status, "the first close's report status").toBe("aborted");
        expect(stopped.report.stop?.code, "the first close's stop code").toBe("PLAN_CHANGED");
        expect(posted(stopped.report), "the first close's submitted transactions").toEqual([]);
        expect(signedBeforeReplan, "the wallet's signatures before Plan again").toBe(0);
        expect(stopped.audit, "the first demo sponsor's audit log").toEqual([]);
      },
    );

    // "Plan again" hides the old plan and ends the panel at once; the new plan shows when it comes.
    await page.getByRole("button", { name: "Plan again" }).click();
    await expect(page.locator("#plan-again")).toHaveCount(0);
    await expect(page.locator("#result")).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
    const planAgainText = await page.locator("#result").innerText();
    await connectDemoSponsor(page);
    await connectWalletAndConfirm(page, a.destination);
    await runClose(page);
    const receipt = await readReceipt(page);
    const ledger = await readLedger(receipt.report);
    const signed = [...wallet.signed];
    const seen = snapshot(traffic);
    printSummary("after a change", receipt.report, ledger);
    const receiptShot = await shot(page, "page-receipt.png", holdsSecret);
    await checkThenRecord(
      await driftStory({ receipt, ledger, planAgainText, shot: receiptShot }, signed, seen),
      async () => {
        expect(planAgainText, "the return of DUSTB in plan-again.txt").toContain(
          `return ${dustAfter} DUSTB to issuer`,
        );
        await expectClosed(page, fixture, receipt, ledger, signed, seen, holdsSecret);
        expectDemoSigned(receipt);
      },
    );
  });
});
