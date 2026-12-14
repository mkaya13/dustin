import { expect, test, type Page } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";
import { FakeLedger } from "../../test/helpers/fake-ledger";
import { EXAMPLE } from "../src/example";
import { loadRecorded, messyAccounts } from "../test/helpers/recorded";
import { serveNetworks, type Traffic } from "./helpers/network";
import { installVarial, PUBLIC, TESTNET, type EmulatedWallet } from "./helpers/wallet";

/**
 * The execute panel (story E6-S4), offline: Horizon answered from the recorded messy fixture or
 * from the repository's fake ledger, Friendbot and the sponsor process answered in the test, every
 * other host refused. The wallet is an emulated Varial extension whose key lives in the test's
 * Node process; the demo sponsor is the build's own worker running the SDK's policy-guarded sponsor
 * (stories E6-S1 and E6-S2).
 */

const recorded = loadRecorded();
const messy = messyAccounts();
const SECRET_SHAPE = /\bS[A-Z2-7]{55}\b/;
const VARIAL = "Varial (formerly Freighter)";

const planButton = (page: Page) => page.getByRole("button", { name: "Plan", exact: true });
const openButton = (page: Page) =>
  page.getByRole("button", { name: "Close this account from your wallet" });
const closeButton = (page: Page) =>
  page.getByRole("button", { name: "Close the account", exact: true });
const sponsorStatus = (page: Page) => page.locator("#sponsor-status");
const walletStatus = (page: Page) => page.locator("#wallet-status");

async function planExample(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Load the example account" }).click();
  await planButton(page).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
}

async function planAccount(page: Page, account: string, destination: string): Promise<void> {
  await page.goto("/");
  await page.getByLabel("Account to close").fill(account);
  await page.getByLabel(/^Destination \(/).fill(destination);
  await planButton(page).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
}

async function openPanel(page: Page): Promise<void> {
  await openButton(page).click();
  await expect(page.locator("#sponsor-step-heading")).toBeVisible();
}

async function startDemoSponsor(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Start the demo sponsor" }).click();
  await expect(sponsorStatus(page)).toContainText("Connected: the demo sponsor", {
    timeout: 20_000,
  });
}

async function connectVarial(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: `Connect ${VARIAL}` });
  await expect(button).toBeEnabled({ timeout: 10_000 });
  await button.click();
  await expect(walletStatus(page)).toContainText(`Connected: ${VARIAL} holds`);
}

async function stored(page: Page) {
  const inPage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
    cookie: document.cookie,
  }));
  return { ...inPage, cookies: (await page.context().cookies()).length };
}

const NOTHING_STORED = { local: 0, session: 0, cookie: "", cookies: 0 };

function collectCsp(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

/** A testnet on the fake ledger: an account with a data entry and its destination. */
function fakeTestnet() {
  const holder = Keypair.random();
  const destination = Keypair.random().publicKey();
  const ledger = new FakeLedger(3_000_000);
  const account = FakeLedger.plainAccount(holder.publicKey(), "10.0000000", ledger.ledgerSeq);
  account.data = { "dustin.web": Buffer.from("panel").toString("base64") };
  account.subentry_count += 1;
  ledger.accounts.set(holder.publicKey(), account);
  ledger.accounts.set(
    destination,
    FakeLedger.plainAccount(destination, "1.0000000", ledger.ledgerSeq),
  );
  return { holder, destination, ledger, account };
}

test("offers the panel after a CLOSABLE plan only, and loads none of its code until it is opened", async ({
  page,
}) => {
  const traffic = await serveNetworks(page, { horizon: { recorded } });
  const csp = collectCsp(page);
  const scripts: string[] = [];
  page.on("request", (request) => {
    if (/\.(js|css)$/.test(new URL(request.url()).pathname)) scripts.push(request.url());
  });
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await page.goto("/");

  // A BLOCKED plan offers nothing.
  await page.getByLabel("Account to close").fill(EXAMPLE.account);
  await planButton(page).click();
  await expect(page.locator("#result .status-word")).toHaveText("BLOCKED");
  await expect(page.locator("#execute")).toBeHidden();

  // A CLOSABLE plan offers the panel, and the page has loaded none of the panel's code.
  await page.getByRole("button", { name: "Load the example account" }).click();
  await planButton(page).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
  await expect(page.locator("#execute")).toBeVisible();
  await expect(openButton(page)).toBeVisible();
  expect(scripts.filter((u) => /\/(panel|sponsor-worker)-/.test(u))).toEqual([]);
  expect(workers).toEqual([]);
  expect(await stored(page)).toEqual(NOTHING_STORED);

  // Opened, its chunk and stylesheet load; no worker starts and nothing is stored.
  await openPanel(page);
  expect(scripts.some((u) => /\/assets\/panel-[\w-]+\.js$/.test(u))).toBe(true);
  expect(scripts.some((u) => /\/assets\/panel-[\w-]+\.css$/.test(u))).toBe(true);
  await expect(page.locator(".panel-warning")).toContainText(
    "This is a real close on the testnet.",
  );
  await expect(closeButton(page)).toBeDisabled();
  await expect(page.locator("#close-why")).toHaveText(
    "Step 1 first: choose and connect a fee sponsor.",
  );
  expect(workers).toEqual([]);
  expect(await stored(page)).toEqual(NOTHING_STORED);

  // The panel's controls pass the copy check the form passes: no secret is ever asked for.
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  const controls = await page.locator("#execute input").evaluateAll((nodes) =>
    nodes.map((node) => {
      const element = node as HTMLInputElement;
      const labels = Array.from(element.labels ?? [])
        .map((l) => l.textContent ?? "")
        .join(" ");
      return [element.type, element.name, element.id, element.placeholder, labels].join(" | ");
    }),
  );
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) {
    expect(control).not.toMatch(/secret|seed|private|mnemonic|passphrase|password/i);
  }

  // A changed input hides the panel: it would close the plan's account, not the inputs'.
  await page.getByRole("textbox", { name: "Fee sponsor (G..., optional)" }).fill("");
  await expect(page.locator("#execute")).toBeHidden();

  expect(traffic.horizon.map((r) => r.method())).toEqual(traffic.horizon.map(() => "GET"));
  expect(traffic.friendbot).toEqual([]);
  expect(traffic.leaks).toEqual([]);
  expect(csp).toEqual([]);
});

const walletCases: Array<{
  name: string;
  address: () => string;
  network?: { name: string; passphrase: string };
  declineAccess?: boolean;
  expect: (page: Page) => Promise<void>;
}> = [
  {
    name: "connects the wallet that holds the account on the testnet",
    address: () => messy.fixture,
    expect: async (page) => {
      await expect(walletStatus(page)).toHaveText(
        `Connected: ${VARIAL} holds ${messy.fixture.slice(0, 4)}...${messy.fixture.slice(-4)} and is set to the testnet.`,
      );
      await expect(page.getByRole("button", { name: "Use another wallet" })).toBeVisible();
      await expect(page.locator("#close-why")).toHaveText(
        "Step 1 first: choose and connect a fee sponsor.",
      );
    },
  },
  {
    name: "refuses a wallet that holds another account",
    address: () => messy.destination,
    expect: async (page) => {
      const alert = walletStatus(page).getByRole("alert");
      await expect(alert).toContainText("The signer is not the one the plan names");
      await expect(alert).toContainText(
        `Varial holds ${messy.destination}, but the plan closes ${messy.fixture}.`,
      );
      await expect(alert).toContainText("Switch the wallet to the account being closed");
    },
  },
  {
    name: "refuses a wallet set to the public network",
    address: () => messy.fixture,
    network: { name: "PUBLIC", passphrase: PUBLIC },
    expect: async (page) => {
      const alert = walletStatus(page).getByRole("alert");
      await expect(alert).toContainText("Not the testnet");
      await expect(alert).toContainText(
        "Varial is set to the public network (mainnet), not the Stellar testnet.",
      );
    },
  },
  {
    name: "says so when the user declines the connection",
    address: () => messy.fixture,
    declineAccess: true,
    expect: async (page) => {
      await expect(walletStatus(page).getByRole("alert")).toContainText(
        "You declined in the wallet",
      );
    },
  },
];

for (const scenario of walletCases) {
  test(`wallet: ${scenario.name}`, async ({ page }) => {
    const traffic = await serveNetworks(page, { horizon: { recorded } });
    await installVarial(page, {
      address: scenario.address(),
      ...(scenario.network ? { network: scenario.network } : {}),
      ...(scenario.declineAccess ? { declineAccess: true } : {}),
    });
    await planExample(page);
    await openPanel(page);
    const button = page.getByRole("button", { name: `Connect ${VARIAL}` });
    await expect(button).toBeEnabled({ timeout: 10_000 });
    // Wallets the browser does not have are listed, and cannot be pressed.
    await expect(page.getByRole("button", { name: "Connect Rabet" })).toBeDisabled();
    await button.click();
    await scenario.expect(page);
    expect(await stored(page)).toEqual(NOTHING_STORED);
    expect(traffic.leaks).toEqual([]);
  });
}

test("the demo sponsor: a worker of the build funds a throwaway key from Friendbot and waits for Horizon", async ({
  page,
}) => {
  const traffic = await serveNetworks(page, { horizon: { recorded } });
  const csp = collectCsp(page);
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await planExample(page);
  await openPanel(page);
  await page.getByRole("button", { name: "Start the demo sponsor" }).click();

  await expect.poll(() => traffic.friendbot.length).toBe(1);
  const key = traffic.friendbot[0] ?? "";
  expect(key).toMatch(/^G[A-Z2-7]{55}$/);
  // The worker is a file of the build, under worker-src 'self', never a blob: URL.
  expect(workers).toHaveLength(1);
  expect(workers[0]).toMatch(/^http:\/\/127\.0\.0\.1:4173\/assets\/sponsor-worker-[\w-]+\.js$/);
  // It waited for Horizon to show the funded account.
  await expect
    .poll(() => traffic.horizon.some((r) => r.url().endsWith(`/accounts/${key}`)))
    .toBe(true);

  await expect(sponsorStatus(page)).toContainText(
    `Connected: the demo sponsor ${key.slice(0, 4)}...${key.slice(-4)} pays the fees.`,
    { timeout: 20_000 },
  );
  const details = page.locator("#sponsor-details");
  await expect(details).toContainText(key);
  await expect(details).toContainText("bid at most 10,000 stroops per operation");
  await expect(details).toContainText("at most 0.2000000 XLM per closing account");
  await expect(details.locator(".status-word")).toHaveText("CLOSABLE");
  // The plan made with the sponsor: its bid within the sponsor's caps (9,900 = 1,000,000 / 101).
  const summary = page.locator("#close-summary");
  await expect(summary).toContainText("(9,900 stroops per operation)");
  await expect(summary).toContainText("within its per-close budget of 0.2000000 XLM");
  expect(await page.content()).not.toMatch(SECRET_SHAPE);
  expect(await stored(page)).toEqual(NOTHING_STORED);
  expect(traffic.leaks).toEqual([]);
  expect(csp).toEqual([]);
});

test("the demo sponsor says so in plain words when Friendbot does not fund it", async ({
  page,
}) => {
  test.slow();
  const traffic = await serveNetworks(page, { horizon: { recorded }, friendbot: "fail" });
  await planExample(page);
  await openPanel(page);
  await page.getByRole("button", { name: "Start the demo sponsor" }).click();
  const alert = sponsorStatus(page).getByRole("alert");
  await expect(alert).toContainText("Friendbot could not fund the demo sponsor", {
    timeout: 30_000,
  });
  await expect(alert).toContainText("(HTTP 503)");
  await expect(alert).toContainText("wait a minute and choose the demo sponsor again");
  // Three tries, one key.
  expect(traffic.friendbot).toHaveLength(3);
  expect(new Set(traffic.friendbot).size).toBe(1);
  await expect(page.getByRole("button", { name: "Start the demo sponsor" })).toBeEnabled();
});

test("your sponsor process: the URL must be on this computer, and nothing is sent otherwise", async ({
  page,
}) => {
  const traffic = await serveNetworks(page, { horizon: { recorded } });
  await planExample(page);
  await openPanel(page);
  await page.getByLabel("Your sponsor process.").check();
  const url = page.getByLabel("Sponsor process URL");
  await expect(url).toHaveValue("http://127.0.0.1:8787");
  await url.fill("https://sponsor.example.org");
  await page.getByRole("button", { name: "Connect to the sponsor process" }).click();
  const alert = sponsorStatus(page).getByRole("alert");
  await expect(alert).toContainText("An option is not valid");
  await expect(alert).toContainText(
    "this page reaches a sponsor process on this computer only (127.0.0.1 or localhost)",
  );
  expect(traffic.sponsorProcess).toEqual([]);
  expect(traffic.leaks).toEqual([]);
});

const sponsorKey = Keypair.random().publicKey();
const sponsorInfo = (over: Record<string, unknown> = {}) => ({
  protocol: 1,
  sponsor: sponsorKey,
  networkPassphrase: TESTNET,
  enabled: true,
  limits: {
    maxBaseFeeStroops: 10_000,
    maxFeePerTransactionStroops: 1_000_000,
    perCloseBudgetStroops: 2_000_000,
    perDayBudgetStroops: 100_000_000,
    windowSeconds: 86_400,
  },
  allowedOperations: [
    "cancel-offer",
    "sell-balance-for-xlm",
    "return-or-send-balance",
    "remove-trustline",
    "remove-data-entry",
    "merge-account",
  ],
  spentInWindowStroops: 1_500,
  ...over,
});

test("your sponsor process: the page asks /info and shows the sponsor, its limits and the plan made with it", async ({
  page,
}) => {
  const traffic = await serveNetworks(page, {
    horizon: { recorded },
    sponsorProcess: (request) =>
      Promise.resolve(
        new URL(request.url()).pathname === "/info"
          ? { status: 200, body: sponsorInfo() }
          : { status: 404, body: { error: { code: "SPONSOR_UNREACHABLE", message: "No route." } } },
      ),
  });
  await planExample(page);
  await openPanel(page);
  await page.getByLabel("Your sponsor process.").check();
  await page.getByRole("button", { name: "Connect to the sponsor process" }).click();
  await expect(sponsorStatus(page)).toContainText(
    `Connected: your sponsor process ${sponsorKey.slice(0, 4)}...${sponsorKey.slice(-4)} pays the fees.`,
  );
  const details = page.locator("#sponsor-details");
  await expect(details).toContainText(sponsorKey);
  await expect(details).toContainText("your sponsor process at http://127.0.0.1:8787");
  await expect(details).toContainText("yes, the kill switch is off");
  await expect(details).toContainText("0.0001500 XLM bid so far");
  await expect(details.locator(".status-word")).toHaveText("CLOSABLE");
  expect(traffic.sponsorProcess.map((r) => `${r.method()} ${new URL(r.url()).pathname}`)).toContain(
    "GET /info",
  );
  expect(traffic.leaks).toEqual([]);
});

test("your sponsor process: a sponsor switched off, or on another network, is refused", async ({
  page,
}) => {
  let info = sponsorInfo({ enabled: false });
  await serveNetworks(page, {
    horizon: { recorded },
    sponsorProcess: () => Promise.resolve({ status: 200, body: info }),
  });
  await planExample(page);
  await openPanel(page);
  await page.getByLabel("Your sponsor process.").check();
  const connect = page.getByRole("button", { name: "Connect to the sponsor process" });
  await connect.click();
  await expect(sponsorStatus(page).getByRole("alert")).toContainText("The sponsor is switched off");
  info = sponsorInfo({ networkPassphrase: PUBLIC });
  await connect.click();
  await expect(sponsorStatus(page).getByRole("alert")).toContainText("Not the testnet");
  await expect(closeButton(page)).toBeDisabled();
});

test("your sponsor process: a sponsor whose details could not be shown is not kept, and Close stays off", async ({
  page,
}) => {
  await serveNetworks(page, {
    horizon: { recorded },
    sponsorProcess: () => Promise.resolve({ status: 200, body: sponsorInfo() }),
  });
  await installVarial(page, { address: messy.fixture });
  await planExample(page);
  await openPanel(page);
  await page.getByLabel("Your sponsor process.").check();
  // A fault injected into this one element: showing the sponsor's details fails after the sponsor
  // answered and the plan was made with it. Emptying the element still works.
  await page.locator("#sponsor-details").evaluate((element) => {
    const replace = element.replaceChildren.bind(element);
    element.replaceChildren = (...nodes: Array<Node | string>) => {
      if (nodes.length > 0) throw new Error("The sponsor's details could not be shown.");
      replace();
    };
  });
  await page.getByRole("button", { name: "Connect to the sponsor process" }).click();
  await expect(sponsorStatus(page).getByRole("alert")).toContainText(
    "The sponsor's details could not be shown.",
  );
  await connectVarial(page);
  await page
    .getByLabel("Type the last 4 characters of the destination to confirm")
    .fill(messy.destination.slice(-4));
  // The panel kept neither the sponsor nor its plan: the gate still asks for step 1.
  await expect(page.locator("#close-why")).toHaveText(
    "Step 1 first: choose and connect a fee sponsor.",
  );
  await expect(closeButton(page)).toBeDisabled();
});

test("your sponsor process: the budget is what is left of its day when that is less, a plan over it cannot run, and a spent day or a cap below the minimum bid is refused", async ({
  page,
}) => {
  const day = 100_000_000;
  let info = sponsorInfo({ spentInWindowStroops: day - 1_000_000 });
  const traffic = await serveNetworks(page, {
    horizon: { recorded },
    sponsorProcess: () => Promise.resolve({ status: 200, body: info }),
  });
  await planExample(page);
  await openPanel(page);
  await page.getByLabel("Your sponsor process.").check();
  const connect = page.getByRole("button", { name: "Connect to the sponsor process" });
  const another = page.getByRole("button", { name: "Choose another sponsor" });
  const summary = page.locator("#close-summary");
  const why = page.locator("#close-why");

  // 0.1 XLM left of its day, less than its per-close budget of 0.2 XLM: the plan is made within it.
  await connect.click();
  await expect(sponsorStatus(page)).toContainText("Connected: your sponsor process");
  await expect(summary).toContainText(
    "(9,900 stroops per operation), within what is left of its budget for the day, 0.1000000 XLM.",
  );
  await expect(why).toHaveText("Step 2 first: connect the wallet that holds the account.");

  // 0.0001 XLM left: the plan's bids are over it, and the button stays off, saying why.
  await another.click();
  info = sponsorInfo({ spentInWindowStroops: day - 1_000 });
  await connect.click();
  await expect(sponsorStatus(page)).toContainText("Connected: your sponsor process");
  await expect(summary).toContainText(
    "are over what is left of its budget for the day, 0.0001000 XLM: this sponsor cannot pay for the close.",
  );
  await expect(why).toContainText("over the sponsor's budget of 0.0001000 XLM for this close");
  await expect(closeButton(page)).toBeDisabled();

  // Its day spent: refused before anything is planned with it.
  await another.click();
  info = sponsorInfo({ spentInWindowStroops: day });
  await connect.click();
  const alert = sponsorStatus(page).getByRole("alert");
  await expect(alert).toContainText("Over the sponsor's budget");
  await expect(alert).toContainText("The sponsor has spent its budget for the day");
  await expect(alert).toContainText("as earlier bids leave the sponsor's window of 24 hours");
  await expect(page.locator("#sponsor-details")).toBeEmpty();

  // A cap per transaction that leaves less than the network's minimum bid: refused, in words.
  info = sponsorInfo({
    limits: {
      maxBaseFeeStroops: 10_000,
      maxFeePerTransactionStroops: 5_000,
      perCloseBudgetStroops: 2_000_000,
      perDayBudgetStroops: day,
      windowSeconds: 86_400,
    },
  });
  await connect.click();
  await expect(alert).toContainText("The sponsor's limits do not allow a close");
  await expect(alert).toContainText(
    "The sponsor's cap per transaction of 5,000 stroops allows at most 49 stroops per operation",
  );
  await expect(closeButton(page)).toBeDisabled();
  expect(traffic.horizon.map((r) => r.method())).toEqual(traffic.horizon.map(() => "GET"));
  expect(traffic.leaks).toEqual([]);
});

test("Close the account waits for the sponsor, the wallet and the typed confirmation", async ({
  page,
}) => {
  const traffic = await serveNetworks(page, { horizon: { recorded } });
  await installVarial(page, { address: messy.fixture });
  await planExample(page);
  await openPanel(page);
  const why = page.locator("#close-why");
  await expect(closeButton(page)).toBeDisabled();
  await expect(why).toHaveText("Step 1 first: choose and connect a fee sponsor.");
  await startDemoSponsor(page);
  await expect(why).toHaveText("Step 2 first: connect the wallet that holds the account.");
  await connectVarial(page);
  const tail = messy.destination.slice(-4);
  // The hint does not give the answer away: the destination is in full in the summary above it.
  await expect(why).toHaveText("Type the last 4 characters of the destination to confirm.");
  await expect(page.locator("#close-summary")).toContainText(messy.destination);
  const typed = page.getByLabel("Type the last 4 characters of the destination to confirm");
  await typed.fill(tail.toLowerCase() === tail ? "ZZZZ" : tail.toLowerCase());
  await expect(closeButton(page)).toBeDisabled();
  // Pasted with spaces around it, the tail keeps its four characters, and the comparison trims.
  await typed.fill(` ${tail} `);
  await expect(typed).toHaveValue(` ${tail} `);
  await expect(closeButton(page)).toBeEnabled();
  await typed.fill(tail);
  await expect(closeButton(page)).toBeEnabled();
  await expect(why).toHaveText(
    "Your wallet will ask you to sign each transaction; the sponsor signs the fee bumps.",
  );
  await expect(page.locator("#gate-plan-again")).toBeHidden();
  // Nothing was signed or submitted on the way here.
  expect(traffic.horizon.map((r) => r.method())).toEqual(traffic.horizon.map(() => "GET"));
});

async function readyToClose(
  page: Page,
  world: ReturnType<typeof fakeTestnet>,
  options: {
    declineSign?: boolean;
    sponsorProcess?: Parameters<typeof serveNetworks>[1]["sponsorProcess"];
  } = {},
): Promise<{ traffic: Traffic; wallet: EmulatedWallet }> {
  const traffic = await serveNetworks(page, {
    horizon: { ledger: world.ledger },
    ...(options.sponsorProcess ? { sponsorProcess: options.sponsorProcess } : {}),
  });
  const wallet = await installVarial(page, {
    address: world.holder.publicKey(),
    keypair: world.holder,
    ...(options.declineSign ? { declineSign: true } : {}),
  });
  await planAccount(page, world.holder.publicKey(), world.destination);
  await openPanel(page);
  if (options.sponsorProcess) {
    await page.getByLabel("Your sponsor process.").check();
    await page.getByRole("button", { name: "Connect to the sponsor process" }).click();
    await expect(sponsorStatus(page)).toContainText("Connected: your sponsor process");
  } else {
    await startDemoSponsor(page);
  }
  await connectVarial(page);
  await page
    .getByLabel("Type the last 4 characters of the destination to confirm")
    .fill(world.destination.slice(-4));
  await expect(closeButton(page)).toBeEnabled();
  return { traffic, wallet };
}

test("a drift stops the close before anything is signed, and offers to plan again", async ({
  page,
}) => {
  const world = fakeTestnet();
  const { traffic, wallet } = await readyToClose(page, world);
  // The account changes after the reader approved the plan.
  world.account.data = {
    ...world.account.data,
    "dustin.later": Buffer.from("drift").toString("base64"),
  };
  world.account.subentry_count += 1;
  await closeButton(page).click();
  const status = page.locator("#run-status");
  await expect(status).toContainText("ABORTED: Stopped before anything was signed", {
    timeout: 20_000,
  });
  await expect(status).toContainText("the account changed since the plan you approved");
  expect(wallet.signed).toEqual([]);
  expect(world.ledger.submissions).toEqual([]);
  expect(traffic.horizon.filter((r) => r.method() === "POST")).toEqual([]);
  await expect(page.locator("#receipt")).toContainText("No transaction was submitted.");
  await page.getByRole("button", { name: "Plan again" }).click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
  await expect(openButton(page)).toBeVisible();
});

test("an account changed between the plan on the page and the sponsor's plan: the close does not run, and planning again is offered", async ({
  page,
}) => {
  const world = fakeTestnet();
  const traffic = await serveNetworks(page, { horizon: { ledger: world.ledger } });
  const wallet = await installVarial(page, {
    address: world.holder.publicKey(),
    keypair: world.holder,
  });
  await planAccount(page, world.holder.publicKey(), world.destination);
  // The account changes after the reader read the plan, before the sponsor's plan is made.
  world.account.data = {
    ...world.account.data,
    "dustin.later": Buffer.from("drift").toString("base64"),
  };
  world.account.subentry_count += 1;
  await openPanel(page);
  await startDemoSponsor(page);
  await expect(page.locator("#sponsor-details")).toContainText(
    "The account changed since the plan above was made, so the close will not run: plan again to see what it would do now.",
  );
  await connectVarial(page);
  await page
    .getByLabel("Type the last 4 characters of the destination to confirm")
    .fill(world.destination.slice(-4));
  await expect(closeButton(page)).toBeDisabled();
  await expect(page.locator("#close-why")).toHaveText(
    "The account changed since the plan above was made: plan again to see what the close would do now.",
  );
  const again = page.getByRole("button", { name: "Plan again" });
  await expect(again).toBeVisible();
  expect(wallet.signed).toEqual([]);
  expect(world.ledger.submissions).toEqual([]);
  expect(traffic.horizon.filter((r) => r.method() === "POST")).toEqual([]);

  // Planning again shows the account as it is now, with its new data entry, and offers the panel.
  await again.click();
  await expect(page.locator("#result .status-word")).toHaveText("CLOSABLE");
  await expect(page.locator("#result")).toContainText("dustin.later");
  await expect(openButton(page)).toBeVisible();
});

test("a close that fails before its first report leaves the panel usable: nothing signed, and the button works again", async ({
  page,
}) => {
  test.slow();
  const world = fakeTestnet();
  const { traffic, wallet } = await readyToClose(page, world);
  // Horizon answers 503 to the run's first reads: the executor's check of the testnet retries
  // three times, then gives up before the run starts.
  let failing = true;
  await page.route(
    (url) => url.hostname === "horizon-testnet.stellar.org",
    (route) =>
      failing
        ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
        : route.fallback(),
  );
  await closeButton(page).click();
  const receipt = page.locator("#receipt");
  await expect(receipt.getByRole("alert")).toContainText("Horizon could not be reached", {
    timeout: 30_000,
  });
  await expect(page.locator("#run-status")).toHaveText(
    "The close did not start: nothing was signed or submitted.",
  );
  await expect(receipt).toContainText("Press “Close the account” to try again, or plan again");
  await expect(receipt.getByRole("button", { name: "Plan again" })).toBeVisible();
  expect(wallet.signed).toEqual([]);
  expect(world.ledger.submissions).toEqual([]);
  // Not finished: the gate is as before the press, and the form is unlocked.
  await expect(closeButton(page)).toBeEnabled();
  await expect(page.locator("#close-why")).toHaveText(
    "Your wallet will ask you to sign each transaction; the sponsor signs the fee bumps.",
  );
  await expect(page.getByLabel("Account to close")).toBeEnabled();

  // Horizon is back: the same panel closes the account.
  failing = false;
  await closeButton(page).click();
  await expect(page.locator("#run-status")).toContainText("CLOSED: The account is closed", {
    timeout: 30_000,
  });
  expect(world.ledger.accounts.has(world.holder.publicKey())).toBe(false);
  expect(traffic.leaks).toEqual([]);
});

test("the form is locked while a close runs, and unlocked with its status cleared once it ends", async ({
  page,
}) => {
  const world = fakeTestnet();
  await readyToClose(page, world);
  // Horizon holds its answers until the test lets them go: the close stays running meanwhile.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.hostname === "horizon-testnet.stellar.org",
    async (route) => {
      await held;
      await route.fallback();
    },
  );
  const controls = [
    page.getByLabel("Account to close"),
    page.getByLabel(/^Destination \(/),
    page.getByRole("textbox", { name: "Fee sponsor (G..., optional)" }),
    page.locator("#partial"),
    page.locator("#prefer-destination"),
    page.getByRole("button", { name: "Load the example account" }),
    planButton(page),
  ];
  await closeButton(page).click();
  for (const control of controls) await expect(control).toBeDisabled();
  await expect(page.locator("#status")).toHaveText(
    "A close is running in the panel below; the form is locked until it ends.",
  );
  release();
  await expect(page.locator("#run-status")).toContainText("CLOSED: The account is closed", {
    timeout: 30_000,
  });
  for (const control of controls) await expect(control).toBeEnabled();
  await expect(page.locator("#status")).toHaveText("");
  await expect(page.getByLabel("Account to close")).toHaveValue(world.holder.publicKey());
});

test("closes the account: the wallet signs each transaction, the demo sponsor its fee bump, and the ledger applies them", async ({
  page,
}) => {
  const csp = collectCsp(page);
  const world = fakeTestnet();
  const { traffic, wallet } = await readyToClose(page, world);
  await closeButton(page).click();
  const status = page.locator("#run-status");
  await expect(status).toContainText(
    `CLOSED: The account is closed: Horizon answers 404 for ${world.holder.publicKey()}.`,
    { timeout: 30_000 },
  );
  const n = world.ledger.submissions.length;
  expect(n).toBeGreaterThan(0);
  // Every envelope: signed in the wallet, wrapped and signed by the sponsor, applied.
  expect(wallet.signed).toHaveLength(n);
  const rows = page.locator("#run-rows li");
  await expect(rows).toHaveCount(n);
  for (let i = 0; i < n; i++) {
    await expect(rows.nth(i)).toHaveAttribute("data-state", "applied");
    await expect(rows.nth(i)).toContainText("applied in ledger");
  }
  expect(world.ledger.accounts.has(world.holder.publicKey())).toBe(false);
  const receipt = page.locator("#receipt");
  await expect(receipt.locator(".status-word")).toHaveText("CLOSED");
  await expect(
    receipt.locator('a[href^="https://stellar.expert/explorer/testnet/tx/"]'),
  ).toHaveCount(n);
  await expect(receipt).toContainText("Horizon answered 404 for");
  await receipt.getByText("As the CLI prints it", { exact: true }).click();
  await expect(receipt.locator("pre.cli")).toContainText(world.holder.publicKey());
  await expect(receipt.getByText(`The demo sponsor's audit log (${n})`)).toBeVisible();
  expect(traffic.horizon.filter((r) => r.method() === "POST")).toHaveLength(n);
  expect(await page.content()).not.toMatch(SECRET_SHAPE);
  expect(await stored(page)).toEqual(NOTHING_STORED);
  expect(traffic.leaks).toEqual([]);
  expect(csp).toEqual([]);
  // The panel is done: the close button stays off until the reader plans again.
  await expect(closeButton(page)).toBeDisabled();
});

test("a wallet that declines to sign stops the close in plain words, with nothing submitted", async ({
  page,
}) => {
  const world = fakeTestnet();
  const { wallet } = await readyToClose(page, world, { declineSign: true });
  await closeButton(page).click();
  const receipt = page.locator("#receipt");
  await expect(receipt.getByRole("alert")).toContainText("You declined in the wallet", {
    timeout: 20_000,
  });
  await expect(receipt.getByRole("alert")).toContainText("SEP-43 code -4");
  await expect(page.locator("#run-status")).toContainText(
    "ABORTED: Stopped before anything was submitted.",
  );
  await expect(receipt).toContainText("No transaction was submitted.");
  // The row asked of the wallet no longer waits for it: the close ended before it was sent.
  const row = page.locator("#run-rows li").first();
  await expect(row).toHaveAttribute("data-state", "unsent");
  await expect(row).toContainText("not submitted: the close ended before it was sent");
  expect(wallet.signed).toEqual([]);
  expect(world.ledger.submissions).toEqual([]);
  expect(world.ledger.accounts.has(world.holder.publicKey())).toBe(true);
  await expect(page.getByRole("button", { name: "Plan again" })).toBeVisible();
});

test("a refusal of the sponsor process's policy stops the close and names the guard", async ({
  page,
}) => {
  const world = fakeTestnet();
  const sponsor = Keypair.random().publicKey();
  world.ledger.accounts.set(
    sponsor,
    FakeLedger.plainAccount(sponsor, "100.0000000", world.ledger.ledgerSeq),
  );
  const signRequests: string[] = [];
  const { wallet } = await readyToClose(page, world, {
    sponsorProcess: (request) => {
      if (new URL(request.url()).pathname === "/info") {
        return Promise.resolve({ status: 200, body: sponsorInfo({ sponsor }) });
      }
      signRequests.push(request.postData() ?? "");
      return Promise.resolve({
        status: 403,
        body: {
          error: {
            code: "SPONSOR_POLICY_REFUSED",
            message: "The bid passes the sponsor's cap per transaction.",
            guard: "fee-cap",
            remedy: "Plan again within the sponsor's caps.",
          },
        },
      });
    },
  });
  await closeButton(page).click();
  const alert = page.locator("#receipt").getByRole("alert");
  await expect(alert).toContainText("The sponsor's policy refused the fee bump: the fee cap", {
    timeout: 20_000,
  });
  await expect(alert).toContainText("The bid passes the sponsor's cap per transaction.");
  await expect(alert).toContainText("Plan again within the sponsor's caps.");
  await expect(page.locator("#run-status")).toContainText("ABORTED:");
  // The wallet signed the first transaction; the sponsor saw its fee bump and refused it.
  expect(wallet.signed).toHaveLength(1);
  expect(signRequests).toHaveLength(1);
  expect(JSON.parse(signRequests[0] ?? "{}")).toHaveProperty("feeBumpXdr");
  expect(world.ledger.submissions).toEqual([]);
});
