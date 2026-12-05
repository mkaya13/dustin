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
import { applyProgress, initialProgress, type ProgressEvent } from "../src/execute/progress";
import { planWithSponsor, runClose, sponsorFeeCap } from "../src/execute/run";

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
});
