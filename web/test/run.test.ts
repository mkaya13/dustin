import {
  DEFAULT_SPONSOR_LIMITS,
  DustinError,
  keypairSigner,
  planClose,
  type CloseReport,
  type Signer,
  type SponsorInfo,
} from "@mkaya13/stellar-dustin";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
// The repository's in-memory testnet, the one the SDK's own executor tests close accounts on: it
// answers Horizon's reads and applies posted fee bumps (it does not check signatures).
import { FakeLedger } from "../../test/helpers/fake-ledger";
import { describeError } from "../src/plan";
import { applyProgress, initialProgress, type ProgressEvent } from "../src/execute/progress";
import {
  duration,
  planWithSponsor,
  runClose,
  sponsorFeeCap,
  sponsorFeeLimits,
} from "../src/execute/run";

const TESTNET = "Test SDF Network ; September 2015";
const LEDGER = 2_000_000;
const noSleep = () => Promise.resolve();

/** A testnet with an account to close (one data entry), its destination and a funded sponsor. */
function world() {
  const holder = Keypair.random();
  const destination = Keypair.random();
  const sponsor = Keypair.random();
  const ledger = new FakeLedger(LEDGER);
  const account = FakeLedger.plainAccount(holder.publicKey(), "10.0000000", LEDGER);
  account.data = { "dustin.web": btoa("panel") };
  account.subentry_count += 1;
  ledger.accounts.set(holder.publicKey(), account);
  for (const [key, balance] of [
    [destination.publicKey(), "1.0000000"],
    [sponsor.publicKey(), "100.0000000"],
  ] as const) {
    ledger.accounts.set(key, FakeLedger.plainAccount(key, balance, LEDGER));
  }
  // executeClose() and planClose() read and submit with the global fetch by default, as on the page.
  vi.stubGlobal("fetch", ledger.fetch);
  const info: SponsorInfo = {
    protocol: 1,
    sponsor: sponsor.publicKey(),
    networkPassphrase: TESTNET,
    enabled: true,
    limits: { ...DEFAULT_SPONSOR_LIMITS },
    allowedOperations: [],
    spentInWindowStroops: 0,
  };
  return { ledger, holder, destination, sponsor, info, account };
}

/** A signer that records each call in `calls` and signs as `inner`. */
function recording(inner: Signer, name: string, calls: string[]): Signer {
  return {
    publicKey: () => inner.publicKey(),
    async sign(tx) {
      calls.push(name);
      await inner.sign(tx);
    },
  };
}

async function approvedPlan(w: ReturnType<typeof world>) {
  const shown = await planClose({
    account: w.holder.publicKey(),
    destination: w.destination.publicKey(),
  });
  return planWithSponsor(shown, w.info);
}

afterEach(() => vi.unstubAllGlobals());

describe("planWithSponsor", () => {
  it("plans again with the sponsor as the fee payer, within its limits", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    expect(approved.status).toBe("closable");
    expect(approved.feeSponsor).toBe(w.info.sponsor);
    // 1,000,000 / 101 = 9,900 is below the 10,000 per operation: a 100-operation transaction
    // bid at 10,000 would pay 1,010,000 and pass the sponsor's cap per transaction.
    expect(approved.fees.maxBaseFeeStroops).toBe(9_900);
    expect(approved.fees.budgetStroops).toBe(DEFAULT_SPONSOR_LIMITS.perCloseBudgetStroops);
  });

  it("plans within what is left of the sponsor's day when that is less than its per-close budget", async () => {
    const w = world();
    const { perDayBudgetStroops } = DEFAULT_SPONSOR_LIMITS;
    // 100 stroops left: less than any bid, at least 100 stroops for each operation and the fee bump.
    w.info.spentInWindowStroops = perDayBudgetStroops - 100;
    const approved = await approvedPlan(w);
    expect(approved.fees.budgetStroops).toBe(100);
    // The plan's bids are over it, which the panel's gate refuses before anything is signed.
    expect(approved.fees.withinBudget).toBe(false);
  });

  it("refuses a sponsor whose day budget is spent, or whose caps leave less than the minimum bid, before planning", async () => {
    const w = world();
    w.info.spentInWindowStroops = DEFAULT_SPONSOR_LIMITS.perDayBudgetStroops;
    const reads = vi.fn(w.ledger.fetch);
    vi.stubGlobal("fetch", reads);
    const shown = { account: w.holder.publicKey(), destination: w.destination.publicKey() };
    await expect(planWithSponsor(shown as never, w.info)).rejects.toMatchObject({
      code: "SPONSOR_BUDGET_EXCEEDED",
    });
    w.info.spentInWindowStroops = 0;
    w.info.limits = { ...DEFAULT_SPONSOR_LIMITS, maxFeePerTransactionStroops: 5_000 };
    await expect(planWithSponsor(shown as never, w.info)).rejects.toMatchObject({
      code: "CONFIG_INVALID",
    });
    expect(reads).not.toHaveBeenCalled();
  });
});

describe("sponsorFeeLimits", () => {
  const info = (over: Partial<SponsorInfo> = {}): SponsorInfo => ({
    protocol: 1,
    sponsor: Keypair.random().publicKey(),
    networkPassphrase: TESTNET,
    enabled: true,
    limits: { ...DEFAULT_SPONSOR_LIMITS },
    allowedOperations: [],
    spentInWindowStroops: 0,
    ...over,
  });

  it("is the per-close budget, or what is left of the day when that is less, as the CLI's --sponsor-url", () => {
    const { perCloseBudgetStroops, perDayBudgetStroops } = DEFAULT_SPONSOR_LIMITS;
    expect(sponsorFeeLimits(info())).toEqual({
      budgetStroops: perCloseBudgetStroops,
      budget: "per-close",
      maxBaseFeeStroops: 9_900,
    });
    expect(
      sponsorFeeLimits(info({ spentInWindowStroops: perDayBudgetStroops - perCloseBudgetStroops })),
    ).toMatchObject({ budgetStroops: perCloseBudgetStroops, budget: "per-close" });
    expect(sponsorFeeLimits(info({ spentInWindowStroops: perDayBudgetStroops - 300_000 }))).toEqual(
      {
        budgetStroops: 300_000,
        budget: "rest-of-day",
        maxBaseFeeStroops: 9_900,
      },
    );
  });

  it("refuses a sponsor whose day budget is spent, in words, with when it frees up", () => {
    const spent = info({ spentInWindowStroops: DEFAULT_SPONSOR_LIMITS.perDayBudgetStroops + 5 });
    const error = (() => {
      try {
        sponsorFeeLimits(spent);
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({ code: "SPONSOR_BUDGET_EXCEEDED", stage: "sponsor" });
    const plain = describeError(error);
    expect(plain.title).toBe("Over the sponsor's budget");
    expect(plain.message).toBe(
      "The sponsor has spent its budget for the day: 10.0000005 XLM bid for all accounts in the last 24 hours, and its budget is 10.0000000 XLM; nothing was planned with it.",
    );
    expect(plain.remedy).toBe(
      "The budget frees up as earlier bids leave the sponsor's window of 24 hours: connect it again later, or choose another sponsor.",
    );
  });

  it("refuses a sponsor whose caps leave less than the network's minimum bid of 100 stroops, naming the cap", () => {
    const tight = (limits: Partial<SponsorInfo["limits"]>) => {
      try {
        sponsorFeeLimits(info({ limits: { ...DEFAULT_SPONSOR_LIMITS, ...limits } }));
      } catch (e) {
        return describeError(e);
      }
      return null;
    };
    const perTransaction = tight({ maxFeePerTransactionStroops: 10_000 });
    expect(perTransaction).toMatchObject({
      code: "CONFIG_INVALID",
      title: "The sponsor's limits do not allow a close",
      message:
        "The sponsor's cap per transaction of 10,000 stroops allows at most 99 stroops per operation for a transaction of 100 operations (a fee bump pays for 101), less than the network's minimum of 100 stroops per operation; nothing was planned with it.",
    });
    expect(perTransaction?.remedy).toMatch(/at least 10,100 stroops \(--max-fee-per-tx\)/);
    expect(tight({ maxBaseFeeStroops: 99 })).toMatchObject({
      title: "The sponsor's limits do not allow a close",
      message: expect.stringMatching(
        /^The sponsor's cap per operation is 99 stroops, less than the network's minimum of 100 stroops/,
      ) as string,
    });
    // 10,100 / 101 = 100: the minimum itself is enough.
    expect(tight({ maxFeePerTransactionStroops: 10_100 })).toBeNull();
  });
});

describe("duration", () => {
  it("says a sponsor's window in hours, minutes or seconds", () => {
    expect(duration(86_400)).toBe("24 hours");
    expect(duration(3_600)).toBe("1 hour");
    expect(duration(600)).toBe("10 minutes");
    expect(duration(90)).toBe("90 seconds");
  });
});

describe("sponsorFeeCap", () => {
  it("bids at most the sponsor's cap per operation, and at most a 101st of its cap per transaction", () => {
    const limits = { ...DEFAULT_SPONSOR_LIMITS };
    expect(sponsorFeeCap(limits)).toBe(9_900);
    expect(sponsorFeeCap({ ...limits, maxFeePerTransactionStroops: 5_000_000 })).toBe(10_000);
    expect(sponsorFeeCap({ ...limits, maxFeePerTransactionStroops: 10_100 })).toBe(100);
  });
});

describe("runClose", () => {
  it("closes the account: the wallet signs each transaction, then the sponsor its fee bump", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    const events: ProgressEvent[] = [];
    const calls: string[] = [];
    const reports: CloseReport[] = [];
    const report = await runClose({
      plan: approved,
      account: recording(keypairSigner(w.holder), "wallet", calls),
      sponsor: { info: w.info, signer: recording(keypairSigner(w.sponsor), "sponsor", calls) },
      onProgress: (event) => events.push(event),
      onReport: (copy) => reports.push(copy),
      executor: { sleep: noSleep },
    });
    expect(report.status).toBe("closed");
    expect(report.feeSponsor).toBe(w.info.sponsor);
    expect(report.verification?.accountExists).toBe(false);
    expect(w.ledger.accounts.has(w.holder.publicKey())).toBe(false);
    expect(w.ledger.submissions).toHaveLength(report.transactions.length);
    expect(reports.at(-1)?.status).toBe("closed");

    // For every envelope: the wallet, then the sponsor, then the submission.
    const n = report.transactions.length;
    expect(calls).toEqual(Array.from({ length: n }, () => ["wallet", "sponsor"]).flat());
    const signing = events
      .map((e) => e.type)
      .filter((t) => /^(wallet|sponsor):|^tx:(building|submitted)$/.test(t));
    expect(signing).toEqual(
      Array.from({ length: n }, () => [
        "tx:building",
        "wallet:asked",
        "wallet:signed",
        "sponsor:asked",
        "sponsor:signed",
        "tx:submitted",
      ]).flat(),
    );
    const progress = initialProgress();
    for (const event of events) applyProgress(progress, event);
    expect(progress.rows.map((r) => r.state)).toEqual(Array.from({ length: n }, () => "applied"));
    expect(progress.accountExists).toBe(false);
  });

  it("stops before anything is signed when the account changed since the approved plan", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    // Something new on the account after the reader approved the plan.
    w.account.data = { ...w.account.data, "dustin.later": btoa("drift") };
    w.account.subentry_count += 1;
    const events: ProgressEvent[] = [];
    const calls: string[] = [];
    const report = await runClose({
      plan: approved,
      account: recording(keypairSigner(w.holder), "wallet", calls),
      sponsor: { info: w.info, signer: recording(keypairSigner(w.sponsor), "sponsor", calls) },
      onProgress: (event) => events.push(event),
      executor: { sleep: noSleep },
    });
    expect(report.status).toBe("aborted");
    expect(report.stop?.code).toBe("PLAN_CHANGED");
    expect(calls).toEqual([]);
    expect(w.ledger.submissions).toEqual([]);
    expect(events.some((e) => e.type === "drift" && e.action === "abort")).toBe(true);
    expect(w.ledger.accounts.has(w.holder.publicKey())).toBe(true);
  });

  it("ends with the wallet's decline, its report attached, and nothing submitted", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    const declining: Signer = {
      publicKey: () => w.holder.publicKey(),
      sign: () => {
        throw new DustinError("WALLET_REJECTED", "The wallet declined to sign.", {
          stage: "build",
        });
      },
    };
    const error = await runClose({
      plan: approved,
      account: declining,
      sponsor: { info: w.info, signer: keypairSigner(w.sponsor) },
      onProgress: () => {},
      executor: { sleep: noSleep },
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({ code: "WALLET_REJECTED" });
    expect((error as DustinError).report?.transactions).toEqual([]);
    expect(w.ledger.submissions).toEqual([]);
  });

  it("asks the wallet only once beforeWalletSignature resolves (a click, for a wallet that opens a window)", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    const calls: string[] = [];
    const events: ProgressEvent[] = [];
    let click: () => void = () => {};
    let asked = 0;
    const running = runClose({
      plan: approved,
      account: recording(keypairSigner(w.holder), "wallet", calls),
      sponsor: { info: w.info, signer: keypairSigner(w.sponsor) },
      onProgress: (event) => events.push(event),
      beforeWalletSignature: () => {
        asked++;
        return new Promise<void>((resolve) => {
          click = resolve;
        });
      },
      executor: { sleep: noSleep },
    });
    await vi.waitFor(() => expect(asked).toBe(1));
    expect(events.at(-1)?.type).toBe("wallet:asked");
    expect(calls).toEqual([]);
    // Every later signature waits for its own click as well.
    const clicker = setInterval(() => click(), 5);
    try {
      await expect(running).resolves.toMatchObject({ status: "closed" });
    } finally {
      clearInterval(clicker);
    }
    expect(calls.length).toBe(asked);
  });

  it("closes within what is left of the sponsor's day, the budget its approved plan was made with", async () => {
    const w = world();
    // Enough for this small close, less than the per-close budget.
    w.info.spentInWindowStroops = DEFAULT_SPONSOR_LIMITS.perDayBudgetStroops - 500_000;
    const approved = await approvedPlan(w);
    expect(approved.fees.budgetStroops).toBe(500_000);
    const events: ProgressEvent[] = [];
    const report = await runClose({
      plan: approved,
      account: keypairSigner(w.holder),
      sponsor: { info: w.info, signer: keypairSigner(w.sponsor) },
      onProgress: (event) => events.push(event),
      executor: { sleep: noSleep },
    });
    expect(report.status).toBe("closed");
    // The executor's own fresh plan was made with the same budget.
    const fresh = events.find((e) => e.type === "plan");
    expect(fresh?.type === "plan" ? fresh.plan.fees.budgetStroops : null).toBe(500_000);
  });

  it("asks nothing of the wallet once the reader stopped, even when the stop comes after the executor's last safe point", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    const stop = new AbortController();
    const calls: string[] = [];
    let clicksAsked = 0;
    const error = await runClose({
      plan: approved,
      account: recording(keypairSigner(w.holder), "wallet", calls),
      sponsor: { info: w.info, signer: recording(keypairSigner(w.sponsor), "sponsor", calls) },
      // The executor reads the latest ledger and builds after this event, then asks the wallet:
      // a stop here reaches no safe point of the executor before the signature.
      onProgress: (event) => {
        if (event.type === "tx:building") stop.abort("stopped from the page");
      },
      beforeWalletSignature: () => {
        clicksAsked++;
        return Promise.resolve();
      },
      signal: stop.signal,
      executor: { sleep: noSleep },
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({ code: "EXECUTION_INTERRUPTED" });
    expect(calls).toEqual([]);
    expect(clicksAsked).toBe(0);
    expect(w.ledger.submissions).toEqual([]);
    const report = (error as DustinError).report;
    expect(report?.status).toBe("aborted");
    expect(report?.transactions.filter((tx) => tx.attempts > 0)).toEqual([]);
  });

  it("gives up a wallet signature that never comes once the reader stops (a closed wallet window)", async () => {
    const w = world();
    const approved = await approvedPlan(w);
    const stop = new AbortController();
    let asked = 0;
    // A wallet whose promise never settles, as Albedo's when its window is closed.
    const silent: Signer = {
      publicKey: () => w.holder.publicKey(),
      sign: () => {
        asked++;
        return new Promise<void>(() => {});
      },
    };
    const running = runClose({
      plan: approved,
      account: silent,
      sponsor: { info: w.info, signer: keypairSigner(w.sponsor) },
      onProgress: () => {},
      signal: stop.signal,
      executor: { sleep: noSleep },
    }).catch((e: unknown) => e);
    await vi.waitFor(() => expect(asked).toBe(1));
    stop.abort("stopped from the page");
    const error = await running;
    expect(error).toMatchObject({
      code: "EXECUTION_INTERRUPTED",
      message:
        "You stopped the close before the next transaction was signed; nothing more was submitted.",
    });
    expect((error as DustinError).report?.status).toBe("aborted");
    expect(w.ledger.submissions).toEqual([]);
    expect(w.ledger.accounts.has(w.holder.publicKey())).toBe(true);
  });
});
