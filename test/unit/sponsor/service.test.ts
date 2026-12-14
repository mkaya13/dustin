import {
  Account,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { DustinError } from "../../../src/errors/dustin-error.js";
import { hashHex } from "../../../src/sponsor/fee-bump.js";
import {
  ALLOWED_OPERATION_SHAPES,
  EXPIRY_CLOCK_ALLOWANCE_SECONDS,
} from "../../../src/sponsor/policy.js";
import type {
  SponsorAuditRecord,
  SponsorLimits,
  SponsorSignRequest,
} from "../../../src/sponsor/protocol.js";
import {
  DEFAULT_SPONSOR_LIMITS,
  createSponsorService,
  type SponsorServiceOptions,
} from "../../../src/sponsor/service.js";
import { isSignedBy } from "../../../src/sponsor/signatures.js";
import { keypairSigner, type Signer } from "../../../src/sponsor/signer.js";

// Story E6-S2, the service around the pure policy: the kill switch (G-06), the audit log (G-07),
// the counting of both budgets in the rolling window (G-04, G-05), restore, concurrency and info().
// The guards the policy decides alone are tested in test/unit/sponsor/policy.test.ts.

const TESTNET = Networks.TESTNET;
const START = Date.parse("2026-12-05T12:00:00Z");
const DAY_MS = DEFAULT_SPONSOR_LIMITS.windowSeconds * 1000;
const sponsor = Keypair.random();
const account = Keypair.random();
const second = Keypair.random();
const destination = Keypair.random();

interface RequestOptions {
  from?: Keypair;
  sequence?: string;
  ops?: xdr.Operation[];
  baseFee?: number;
  sign?: boolean;
  /** The inner transaction's upper time bound in seconds; default 120 s after the clock. */
  maxTime?: number;
}

/**
 * A sponsor service on a clock that moves only when the test says, with its audit records kept.
 * Requests are fee bumps of two operations (a data removal and the merge), so a fee bump's fee is
 * its base fee x 3, built around a transaction that expires 120 s after the clock.
 */
function setup(options: Partial<SponsorServiceOptions> = {}) {
  const clock = { t: START };
  const records: SponsorAuditRecord[] = [];
  const service = createSponsorService({
    signer: keypairSigner(sponsor),
    now: () => clock.t,
    audit: (r) => {
      records.push(r);
    },
    ...options,
  });
  const request = (o: RequestOptions = {}): SponsorSignRequest => {
    const from = o.from ?? account;
    const builder = new TransactionBuilder(new Account(from.publicKey(), o.sequence ?? "100"), {
      fee: "0",
      networkPassphrase: TESTNET,
      timebounds: { minTime: 0, maxTime: o.maxTime ?? Math.floor(clock.t / 1000) + 120 },
    });
    const ops = o.ops ?? [
      Operation.manageData({ name: "note", value: null }),
      Operation.accountMerge({ destination: destination.publicKey() }),
    ];
    for (const op of ops) builder.addOperation(op);
    const inner = builder.build();
    if (o.sign !== false) inner.sign(from);
    const bump = TransactionBuilder.buildFeeBumpTransaction(
      sponsor.publicKey(),
      String(o.baseFee ?? 100),
      inner,
      TESTNET,
    );
    return { feeBumpXdr: bump.toXDR() };
  };
  return { service, records, clock, request };
}

/** The error a promise rejects with. */
async function failure(promise: Promise<unknown>): Promise<DustinError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DustinError) return error;
    throw error;
  }
  throw new Error("expected a rejection");
}

const parse = (xdrText: string) => TransactionBuilder.fromXDR(xdrText, TESTNET);

describe("signing through the service", () => {
  it("signs a fee bump that passes every guard, adds only the sponsor's signature and answers its hashes and fee", async () => {
    const { service, request } = setup();
    const req = request({ baseFee: 250 });
    const asked = parse(req.feeBumpXdr) as FeeBumpTransaction;
    const result = await service.sign(req);
    const signed = parse(result.signedFeeBumpXdr) as FeeBumpTransaction;
    expect(signed).toBeInstanceOf(FeeBumpTransaction);
    expect(hashHex(signed)).toBe(hashHex(asked));
    expect(result).toMatchObject({
      hash: hashHex(asked),
      innerHash: hashHex(asked.innerTransaction),
      feeStroops: 750,
    });
    expect(signed.signatures).toHaveLength(1);
    expect(isSignedBy(signed, sponsor.publicKey())).toBe(true);
    expect(signed.innerTransaction.signatures).toHaveLength(1);
    expect(service.publicKey).toBe(sponsor.publicKey());
  });

  it("maps each policy refusal to SPONSOR_POLICY_REFUSED with details.guard at stage sponsor, and counts nothing", async () => {
    const { service, request } = setup({ limits: { maxBaseFeeStroops: 1000 } });
    const plain = TransactionBuilder.fromXDR(
      (parse(request().feeBumpXdr) as FeeBumpTransaction).innerTransaction.toXDR(),
      TESTNET,
    );
    const cases: Array<[string, SponsorSignRequest]> = [
      ["operation-allow-list", { feeBumpXdr: plain.toXDR() }],
      ["operation-allow-list", request({ ops: [Operation.setOptions({ homeDomain: "x.org" })] })],
      ["proof-of-control", request({ sign: false })],
      ["fee-cap", request({ baseFee: 1001 })],
    ];
    for (const [guard, req] of cases) {
      const error = await failure(service.sign(req));
      expect(error, guard).toMatchObject({
        code: "SPONSOR_POLICY_REFUSED",
        stage: "sponsor",
        details: { guard },
      });
      expect(error.message).toContain(`(${guard})`);
    }
    expect((await service.info()).spentInWindowStroops).toBe(0);
  });

  it("G-02: envelopes that can never apply (their time bound long passed) are refused and count nothing, so they cannot fill the budgets", async () => {
    const { service, records, request } = setup({
      limits: { perCloseBudgetStroops: 3000, perDayBudgetStroops: 3000 },
    });
    const expired = Math.floor(START / 1000) - EXPIRY_CLOCK_ALLOWANCE_SECONDS;
    for (const sequence of ["100", "101", "102"]) {
      const error = await failure(
        service.sign(request({ sequence, baseFee: 1000, maxTime: expired })),
      );
      expect(error).toMatchObject({
        code: "SPONSOR_POLICY_REFUSED",
        stage: "sponsor",
        details: { guard: "operation-allow-list" },
      });
      expect(error.message).toContain("so it can never apply");
    }
    expect((await service.info()).spentInWindowStroops).toBe(0);
    // Both budgets are still whole for a transaction that can apply.
    await expect(service.sign(request({ baseFee: 1000 }))).resolves.toMatchObject({
      feeStroops: 3000,
    });
    expect(records.map((r) => [r.decision, r.spentInWindowStroops])).toEqual([
      ["refused", 0],
      ["refused", 0],
      ["refused", 0],
      ["signed", 3000],
    ]);
  });

  it("refuses a request that is not one with CONFIG_INVALID at stage sponsor", async () => {
    const { service, records } = setup();
    const bad: unknown[] = [{}, { feeBumpXdr: "" }, { feeBumpXdr: "AAAA" }, null, "xdr"];
    for (const body of bad) {
      expect(await failure(service.sign(body as SponsorSignRequest))).toMatchObject({
        code: "CONFIG_INVALID",
        stage: "sponsor",
      });
    }
    expect(records.map((r) => [r.decision, r.guard, r.code, r.feeBumpHash])).toEqual(
      bad.map(() => ["refused", null, "CONFIG_INVALID", null]),
    );
  });
});

describe("G-06 kill switch", () => {
  it("G-06: while the switch is on, every request is refused with SPONSOR_DISABLED, a malformed one too, and info() says the sponsor is off", async () => {
    let on = true;
    const { service, records, request } = setup({ killSwitch: () => on });
    const error = await failure(service.sign(request()));
    expect(error).toMatchObject({
      code: "SPONSOR_DISABLED",
      stage: "sponsor",
      details: { guard: "kill-switch" },
    });
    expect(await failure(service.sign({ feeBumpXdr: "garbage" }))).toMatchObject({
      code: "SPONSOR_DISABLED",
    });
    expect((await service.info()).enabled).toBe(false);
    expect(records.map((r) => [r.decision, r.guard, r.code])).toEqual([
      ["refused", "kill-switch", "SPONSOR_DISABLED"],
      ["refused", "kill-switch", "SPONSOR_DISABLED"],
    ]);
    // The refused request is still described: its hashes, account and operations.
    expect(records[0]).toMatchObject({
      account: account.publicKey(),
      operations: ["manageData", "accountMerge"],
      feeStroops: 300,
    });
    on = false;
    await expect(service.sign(request())).resolves.toMatchObject({ feeStroops: 300 });
    expect((await service.info()).enabled).toBe(true);
  });

  it("G-06: an asynchronous switch is awaited; one that throws or answers anything but false counts as on", async () => {
    const switches: Array<() => boolean | Promise<boolean>> = [
      () => Promise.resolve(true),
      () => {
        throw new Error("the switch file cannot be read");
      },
      () => Promise.reject(new Error("unreachable")),
      () => undefined as unknown as boolean,
    ];
    for (const killSwitch of switches) {
      const { service, request } = setup({ killSwitch });
      expect(await failure(service.sign(request()))).toMatchObject({ code: "SPONSOR_DISABLED" });
      expect((await service.info()).enabled).toBe(false);
    }
    const { service, request } = setup({ killSwitch: () => Promise.resolve(false) });
    await expect(service.sign(request())).resolves.toBeDefined();
  });
});

describe("G-07 audit log", () => {
  it("G-07: records every decision before the answer goes out, with the hash of what it signed", async () => {
    const order: string[] = [];
    const records: SponsorAuditRecord[] = [];
    const { service, request } = setup({
      audit: async (r) => {
        await Promise.resolve();
        order.push(`audit ${r.decision}`);
        records.push(r);
      },
    });
    const req = request({ sequence: "4294967296" });
    const asked = parse(req.feeBumpXdr) as FeeBumpTransaction;
    const result = await service.sign(req).then((r) => {
      order.push("answer signed");
      return r;
    });
    await service.sign(request({ sign: false })).catch(() => order.push("answer refused"));
    expect(order).toEqual(["audit signed", "answer signed", "audit refused", "answer refused"]);
    expect(records[0]).toEqual({
      at: new Date(START).toISOString(),
      decision: "signed",
      guard: null,
      code: null,
      reason: null,
      sponsor: sponsor.publicKey(),
      feeBumpHash: result.hash,
      innerHash: hashHex(asked.innerTransaction),
      account: account.publicKey(),
      sequence: "4294967297",
      operations: ["manageData", "accountMerge"],
      feeStroops: 300,
      spentForAccountStroops: 300,
      spentInWindowStroops: 300,
    });
    expect(records[1]).toMatchObject({
      decision: "refused",
      guard: "proof-of-control",
      code: "SPONSOR_POLICY_REFUSED",
      spentForAccountStroops: 300,
      spentInWindowStroops: 300,
    });
    expect(records[1]!.reason).toContain("no valid signature");
  });

  it("G-07: fails closed: an audit log that cannot record a signature withholds it, takes back its bid and refuses with the guard audit-log", async () => {
    let broken = true;
    const records: SponsorAuditRecord[] = [];
    const { service, request } = setup({
      limits: { perCloseBudgetStroops: 300 },
      audit: (r) => {
        if (broken) throw new Error("disk full");
        records.push(r);
      },
    });
    const error = await failure(service.sign(request()));
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      stage: "sponsor",
      details: { guard: "audit-log" },
    });
    expect(error.message).toContain("disk full");
    expect(error.message).toContain("its signature was withheld");
    expect((await service.info()).spentInWindowStroops).toBe(0);
    // The bid was taken back: the whole per-close budget is there for the next request.
    broken = false;
    await expect(service.sign(request())).resolves.toMatchObject({ feeStroops: 300 });
    expect(records.map((r) => r.decision)).toEqual(["signed"]);
  });

  it("G-07: an audit log that cannot record a refusal turns it into the audit-log refusal, with the reason it had", async () => {
    const { service, request } = setup({
      audit: () => Promise.reject(new Error("log server down")),
    });
    const error = await failure(service.sign(request({ sign: false })));
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      details: { guard: "audit-log" },
    });
    expect(error.message).toContain("log server down");
    expect(error.message).toContain("no valid signature");
  });

  it("G-07: a signer that throws is audited as a refusal, its bid taken back, and its error thrown as it is", async () => {
    let fail = true;
    const failing: Signer = {
      publicKey: () => sponsor.publicKey(),
      sign: (tx) => {
        if (fail) throw new Error("hardware key unplugged");
        tx.sign(sponsor);
      },
    };
    const { service, records, request } = setup({
      signer: failing,
      limits: { perCloseBudgetStroops: 300 },
    });
    await expect(service.sign(request())).rejects.toThrow("hardware key unplugged");
    expect(records.at(-1)).toMatchObject({ decision: "refused", guard: null, code: null });
    expect(records.at(-1)!.reason).toContain("hardware key unplugged");
    fail = false;
    await expect(service.sign(request())).resolves.toMatchObject({ feeStroops: 300 });
  });
});

describe("G-04 per-close budget", () => {
  const limits: Partial<SponsorLimits> = { perCloseBudgetStroops: 3000 };

  it("G-04: counts this account's signed bids and refuses the one that would pass the budget", async () => {
    const { service, request } = setup({ limits });
    await service.sign(request({ sequence: "100", baseFee: 500 })); // 1,500
    await service.sign(request({ sequence: "101", baseFee: 500 })); // 3,000
    const error = await failure(service.sign(request({ sequence: "102", baseFee: 100 })));
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      details: { guard: "per-close-budget", spentStroops: 3000, budgetStroops: 3000 },
    });
    // Another account has its own per-close budget.
    await expect(service.sign(request({ from: second, baseFee: 100 }))).resolves.toBeDefined();
  });

  it("G-04: a rebuild for the same sequence number with a higher bid counts only the difference", async () => {
    const { service, records, request } = setup({ limits });
    await service.sign(request({ sequence: "100", baseFee: 500 })); // 1,500 for sequence 101
    await service.sign(request({ sequence: "100", baseFee: 1000 })); // rebuilt: 3,000, +1,500
    expect((await service.info()).spentInWindowStroops).toBe(3000);
    // A lower bid for the same sequence number adds nothing, even with the budget spent.
    await service.sign(request({ sequence: "100", baseFee: 200 }));
    expect(records.map((r) => r.spentForAccountStroops)).toEqual([1500, 3000, 3000]);
    expect(await failure(service.sign(request({ sequence: "101", baseFee: 100 })))).toMatchObject({
      details: { guard: "per-close-budget" },
    });
  });

  it("G-04: a bid leaves the window when it is windowSeconds old, not a millisecond before", async () => {
    const { service, clock, request } = setup({ limits });
    await service.sign(request({ sequence: "100", baseFee: 1000 })); // 3,000 at START
    clock.t = START + DAY_MS - 1;
    expect(await failure(service.sign(request({ sequence: "101" })))).toMatchObject({
      details: { guard: "per-close-budget" },
    });
    expect((await service.info()).spentInWindowStroops).toBe(3000);
    clock.t = START + DAY_MS;
    await expect(service.sign(request({ sequence: "101" }))).resolves.toBeDefined();
    expect((await service.info()).spentInWindowStroops).toBe(300);
  });
});

describe("G-05 per-day budget", () => {
  it("G-05: counts every account's bids together, each within its own per-close budget", async () => {
    const { service, request } = setup({
      limits: { perCloseBudgetStroops: 3000, perDayBudgetStroops: 4500 },
    });
    await service.sign(request({ from: account, baseFee: 1000 })); // 3,000
    const error = await failure(service.sign(request({ from: second, baseFee: 1000 })));
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      details: { guard: "per-day-budget", spentStroops: 3000, budgetStroops: 4500 },
    });
    await expect(service.sign(request({ from: second, baseFee: 500 }))).resolves.toBeDefined();
    expect((await service.info()).spentInWindowStroops).toBe(4500);
  });
});

describe("restore", () => {
  it("re-counts this sponsor's signed records that are still inside the window, and drops each when it leaves", async () => {
    const first = setup();
    await first.service.sign(first.request({ sequence: "100", baseFee: 1000 })); // 3,000
    await first.service.sign(first.request({ sequence: "100", baseFee: 2000 })); // 6,000 for 101
    await first.service.sign(first.request({ from: second, baseFee: 100 })); // 300
    await first.service.sign(first.request({ sign: false })).catch(() => undefined); // refused
    first.clock.t = START + 60_000;
    const other = Keypair.random();
    const foreign: SponsorAuditRecord = { ...first.records[0]!, sponsor: other.publicKey() };

    const restored = setup({
      restore: [...first.records, foreign],
      limits: { perCloseBudgetStroops: 6000 },
    });
    // An hour later, on the clock its requests are built with too: they expire 120 s after it.
    restored.clock.t = START + 3_600_000;
    expect((await restored.service.info()).spentInWindowStroops).toBe(6300);
    // The account's budget is spent by the restored signatures.
    expect(
      await failure(restored.service.sign(restored.request({ sequence: "101" }))),
    ).toMatchObject({ details: { guard: "per-close-budget" } });

    const later = setup({ restore: first.records, now: () => START + DAY_MS });
    expect((await later.service.info()).spentInWindowStroops).toBe(0);
  });

  /** A signature of this sponsor as the service writes it. */
  const wholeSignature = (): SponsorAuditRecord => ({
    at: new Date(START).toISOString(),
    decision: "signed",
    guard: null,
    code: null,
    reason: null,
    sponsor: sponsor.publicKey(),
    feeBumpHash: "ab".repeat(32),
    innerHash: "cd".repeat(32),
    account: account.publicKey(),
    sequence: "101",
    operations: ["accountMerge"],
    feeStroops: 300,
    spentForAccountStroops: 300,
    spentInWindowStroops: 300,
  });

  it("refuses a damaged signed record instead of leaving its bid out of the budget", () => {
    const signed = wholeSignature();
    expect(() => setup({ restore: [signed] })).not.toThrow();
    const damaged: unknown[] = [
      { ...signed, at: "yesterday" },
      { ...signed, feeStroops: -1 },
      { ...signed, feeStroops: "300" },
      { ...signed, account: null },
      { ...signed, sequence: "1e3" },
    ];
    for (const record of damaged) {
      expect(() => setup({ restore: [record as SponsorAuditRecord] })).toThrow(
        expect.objectContaining({ code: "CONFIG_INVALID", stage: "config" }),
      );
    }
    // A refusal costs nothing: its time, account and fee are not read.
    expect(() => setup({ restore: [{ ...signed, decision: "refused", at: "?" }] })).not.toThrow();
  });

  it("refuses, naming it, a record whose decision is neither signed nor refused, that names no sponsor's G... key, or that is not a record: only whole records of another sponsor are skipped", async () => {
    const signed = wholeSignature();
    const cases: Array<[unknown, string]> = [
      [{ ...signed, decision: "sign" }, 'has a decision that is neither "signed" nor "refused"'],
      [{ ...signed, decision: undefined }, 'has a decision that is neither "signed" nor "refused"'],
      [{ ...signed, sponsor: "GABC" }, "names no sponsor's G... key"],
      [{ ...signed, sponsor: null }, "names no sponsor's G... key"],
      [
        { ...signed, decision: "refused", sponsor: account.secret() },
        "names no sponsor's G... key",
      ],
      [null, "is not a JSON record"],
      ["a line", "is not a JSON record"],
      [[signed], "is not a JSON record"],
      // A signature of another sponsor that is not whole: the service never writes one.
      [
        { ...signed, sponsor: second.publicKey(), feeStroops: "300" },
        "is a signature without a valid time, account, sequence number or fee",
      ],
    ];
    for (const [record, words] of cases) {
      let thrown: unknown;
      try {
        setup({ restore: [signed, record as SponsorAuditRecord] });
      } catch (error) {
        thrown = error;
      }
      expect(thrown, words).toMatchObject({ code: "CONFIG_INVALID", stage: "config" });
      const message = (thrown as Error).message;
      expect(message).toBe(
        `Restored audit record 2 ${words}, so the sponsor cannot tell what it already spent.`,
      );
      expect(message).not.toContain(account.secret());
    }
    // Whole records of another sponsor, a signature and a refusal, cost this one nothing.
    const foreign = setup({
      restore: [
        { ...signed, sponsor: second.publicKey() },
        { ...signed, decision: "refused", sponsor: second.publicKey(), at: "?" },
      ],
    });
    expect((await foreign.service.info()).spentInWindowStroops).toBe(0);
    expect((await setup({ restore: [signed] }).service.info()).spentInWindowStroops).toBe(300);
  });
});

describe("concurrency", () => {
  it("two requests that arrive together cannot both pass a budget that fits one", async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow: Signer = {
      publicKey: () => sponsor.publicKey(),
      sign: async (tx) => {
        await gate;
        tx.sign(sponsor);
      },
    };
    const { service, records, request } = setup({
      signer: slow,
      killSwitch: () => Promise.resolve(false),
      limits: { perCloseBudgetStroops: 3000 },
    });
    const a = service.sign(request({ sequence: "100", baseFee: 1000 }));
    const b = service.sign(request({ sequence: "101", baseFee: 1000 }));
    // B is decided while A's signer still waits: A's bid is already reserved.
    const refused = await failure(b);
    expect(refused).toMatchObject({ details: { guard: "per-close-budget", spentStroops: 3000 } });
    release();
    await expect(a).resolves.toMatchObject({ feeStroops: 3000 });
    expect(records.map((r) => r.decision)).toEqual(["refused", "signed"]);
  });

  it("a reservation whose signer throws is taken back, so a request that waited for it can pass", async () => {
    let release = () => undefined as void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const flaky: Signer = {
      publicKey: () => sponsor.publicKey(),
      sign: async (tx) => {
        calls++;
        if (calls === 1) {
          await gate;
          throw new Error("signer crashed");
        }
        tx.sign(sponsor);
      },
    };
    const { service, request } = setup({ signer: flaky, limits: { perCloseBudgetStroops: 3000 } });
    const a = service.sign(request({ sequence: "100", baseFee: 1000 }));
    expect(await failure(service.sign(request({ sequence: "101", baseFee: 1000 })))).toMatchObject({
      details: { guard: "per-close-budget" },
    });
    release();
    await expect(a).rejects.toThrow("signer crashed");
    await expect(service.sign(request({ sequence: "101", baseFee: 1000 }))).resolves.toBeDefined();
  });
});

describe("info() and construction", () => {
  it("answers the protocol, the sponsor, the network, whether it is on, the limits, the six shapes and the window's spending", async () => {
    const { service, request } = setup({ limits: { perCloseBudgetStroops: 5000 } });
    await service.sign(request({ baseFee: 400 }));
    const info = await service.info();
    expect(info).toEqual({
      protocol: 1,
      sponsor: sponsor.publicKey(),
      networkPassphrase: TESTNET,
      enabled: true,
      limits: { ...DEFAULT_SPONSOR_LIMITS, perCloseBudgetStroops: 5000 },
      allowedOperations: [...ALLOWED_OPERATION_SHAPES],
      spentInWindowStroops: 1200,
    });
    // A copy: changing it changes nothing in the service.
    info.limits.perCloseBudgetStroops = 1;
    info.allowedOperations.pop();
    expect((await service.info()).limits.perCloseBudgetStroops).toBe(5000);
    expect((await service.info()).allowedOperations).toHaveLength(6);
  });

  it("refuses another network, a limit that is not a positive whole number and a signer without a G... key", () => {
    const signer = keypairSigner(sponsor);
    expect(() => createSponsorService({ signer, networkPassphrase: Networks.PUBLIC })).toThrow(
      expect.objectContaining({ code: "MAINNET_REFUSED", stage: "config" }),
    );
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60]) {
      expect(() => createSponsorService({ signer, limits: { windowSeconds: bad } })).toThrow(
        expect.objectContaining({ code: "CONFIG_INVALID", stage: "config" }),
      );
    }
    expect(() =>
      createSponsorService({ signer: { publicKey: () => "nope", sign: () => undefined } }),
    ).toThrow(expect.objectContaining({ code: "INVALID_ADDRESS" }));
    expect(() => createSponsorService({ signer: {} as Signer })).toThrow(
      expect.objectContaining({ code: "CONFIG_INVALID" }),
    );
    // The defaults are the published ones (docs/sponsor-policy.md).
    expect(DEFAULT_SPONSOR_LIMITS).toEqual({
      maxBaseFeeStroops: 10_000,
      maxFeePerTransactionStroops: 1_000_000,
      perCloseBudgetStroops: 2_000_000,
      perDayBudgetStroops: 100_000_000,
      windowSeconds: 86_400,
    });
  });

  it("refuses limits that do not fit together, naming them: a cap per operation below the network's minimum bid, a cap per fee bump below the least a fee bump bids, a per-close budget above the per-day budget", () => {
    const signer = keypairSigner(sponsor);
    const cases: Array<[Partial<SponsorLimits>, string]> = [
      [
        { maxBaseFeeStroops: 99 },
        "The sponsor limit maxBaseFeeStroops (99 stroops) is below 100 stroops, the network's minimum bid per operation, so the sponsor would refuse every fee bump.",
      ],
      [
        { maxFeePerTransactionStroops: 199 },
        "The sponsor limit maxFeePerTransactionStroops (199 stroops) is below 200 stroops, the least a fee bump bids (100 for its one operation and 100 for the fee bump itself), so the sponsor would refuse every fee bump.",
      ],
      [
        { perCloseBudgetStroops: 1001, perDayBudgetStroops: 1000 },
        "The sponsor limit perCloseBudgetStroops (1001 stroops) is above perDayBudgetStroops (1000 stroops): no close can spend more than every close together.",
      ],
      [
        { perDayBudgetStroops: 1_000_000 },
        "The sponsor limit perCloseBudgetStroops (2000000 stroops, its default) is above perDayBudgetStroops (1000000 stroops): no close can spend more than every close together.",
      ],
    ];
    for (const [limits, message] of cases) {
      expect(() => createSponsorService({ signer, limits })).toThrow(
        expect.objectContaining({ code: "CONFIG_INVALID", stage: "config", message }),
      );
    }
    // At the edges they fit: the least that signs a fee bump, a close that may spend the whole day.
    const edge = {
      maxBaseFeeStroops: 100,
      maxFeePerTransactionStroops: 200,
      perCloseBudgetStroops: 200,
      perDayBudgetStroops: 200,
    };
    expect(() => createSponsorService({ signer, limits: edge })).not.toThrow();
  });

  it("holds no secret a serialiser could reach", async () => {
    const { service } = setup();
    expect(JSON.stringify(service)).not.toContain(sponsor.secret());
    expect(JSON.stringify(await service.info())).not.toContain(sponsor.secret());
  });
});
