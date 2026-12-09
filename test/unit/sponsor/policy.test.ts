import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Account,
  Asset,
  Keypair,
  LiquidityPoolAsset,
  LiquidityPoolFeeV18,
  MuxedAccount,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  xdr,
  type FeeBumpTransaction,
  type Transaction,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { DustinError } from "../../../src/errors/dustin-error.js";
import type { ClosePlan, PlanOptions } from "../../../src/plan/model.js";
import { planClose } from "../../../src/plan/plan-close.js";
import { planFromSnapshot } from "../../../src/plan/plan.js";
import { horizonJson } from "../../../src/reader/horizon-json.js";
import { horizonReader } from "../../../src/reader/ledger-reader.js";
import {
  ALLOWED_OPERATION_SHAPES,
  checkOperationAllowList,
  evaluateSponsorPolicy,
  EXPIRY_CLOCK_ALLOWANCE_SECONDS,
  type CountedBids,
  type PolicyContext,
  type PolicyDecision,
} from "../../../src/sponsor/policy.js";
import type { AllowedOperationShape, SponsorLimits } from "../../../src/sponsor/protocol.js";
import { DEFAULT_SPONSOR_LIMITS } from "../../../src/sponsor/service.js";
import { buildInnerTransaction } from "../../../src/tx/build-inner.js";
import { EDGE_E4_DIR, edgeManifest, edgeRecordedReader } from "../../helpers/edge-ledger.js";
import { randomSnapshot } from "../../helpers/generate.js";
import {
  MESSY_DIR,
  TESTNET_HORIZON,
  loadRecorded,
  recordedFetch,
} from "../../helpers/recorded-horizon.js";
import { messy } from "../../helpers/snapshots.js";

// Story E6-S2, the pure policy (src/sponsor/policy.ts, decision I2-04): the matrix rows G-01 to
// G-05 cite these describe blocks; the kill switch (G-06) and the audit log (G-07) belong to the
// service (test/unit/sponsor/service.test.ts).

const TESTNET = Networks.TESTNET;
const sponsor = Keypair.random();
const account = Keypair.random();
const issuer = Keypair.random();
const destination = Keypair.random();
const stranger = Keypair.random();
const DUSTA = new Asset("DUSTA", issuer.publicKey());
const DUSTB = new Asset("DUSTB", issuer.publicKey());
const POOL = new LiquidityPoolAsset(Asset.native(), DUSTA, LiquidityPoolFeeV18);
const NOW_MS = Date.parse("2026-12-05T12:00:00Z");
const NOW_S = NOW_MS / 1000;

const cancel = (offerId = "7781", amount = "0") =>
  Operation.manageSellOffer({
    selling: DUSTA,
    buying: Asset.native(),
    amount,
    price: "1",
    offerId,
  });
const sell = (asset = DUSTA, to = account.publicKey()) =>
  Operation.pathPaymentStrictSend({
    sendAsset: asset,
    sendAmount: "10",
    destination: to,
    destAsset: Asset.native(),
    destMin: "0.0000001",
    path: [],
  });
const pay = (asset: Asset = DUSTB, to = issuer.publicKey()) =>
  Operation.payment({ destination: to, asset, amount: "3" });
const removeLine = (asset: Asset | LiquidityPoolAsset = DUSTA) =>
  Operation.changeTrust({ asset, limit: "0" });
const removeData = (name = "note") => Operation.manageData({ name, value: null });
const merge = () => Operation.accountMerge({ destination: destination.publicKey() });

interface InnerOptions {
  source?: string;
  sequence?: string;
  maxTime?: number;
  signers?: Keypair[];
}

function innerTx(ops: xdr.Operation[], options: InnerOptions = {}): Transaction {
  const builder = new TransactionBuilder(
    new Account(options.source ?? account.publicKey(), options.sequence ?? "100"),
    {
      fee: "0",
      networkPassphrase: TESTNET,
      timebounds: { minTime: 0, maxTime: options.maxTime ?? NOW_S + 120 },
    },
  );
  for (const op of ops) builder.addOperation(op);
  const tx = builder.build();
  for (const key of options.signers ?? [account]) tx.sign(key);
  return tx;
}

function bump(inner: Transaction, baseFee = 100, feeSource = sponsor.publicKey()) {
  return TransactionBuilder.buildFeeBumpTransaction(feeSource, String(baseFee), inner, TESTNET);
}

const NOTHING: CountedBids = { sequenceStroops: 0, accountStroops: 0, windowStroops: 0 };

function context(counted: Partial<CountedBids> = {}, limits: Partial<SponsorLimits> = {}) {
  return {
    sponsor: sponsor.publicKey(),
    limits: { ...DEFAULT_SPONSOR_LIMITS, ...limits },
    nowMs: NOW_MS,
    counted: { ...NOTHING, ...counted },
  } satisfies PolicyContext;
}

const evaluate = (
  envelope: Transaction | FeeBumpTransaction,
  counted: Partial<CountedBids> = {},
  limits: Partial<SponsorLimits> = {},
) => evaluateSponsorPolicy(envelope, context(counted, limits));

/** The guard of a refusal, or "signed". */
const verdict = (decision: PolicyDecision) => (decision.ok ? "signed" : decision.guard);

/** A whole close in one transaction: every shape once, each balance with its trustline after it. */
const fullClose = () => [
  cancel(),
  sell(DUSTA),
  removeLine(DUSTA),
  pay(DUSTB),
  removeLine(DUSTB),
  removeLine(POOL),
  removeData(),
  merge(),
];

describe("G-02 operation allow-list", () => {
  it("G-02: signs the six shapes a close needs, with the exact parameters Dustin builds", () => {
    const decision = evaluate(bump(innerTx(fullClose())));
    expect(decision).toMatchObject({
      ok: true,
      feeStroops: 900,
      shapes: [
        "cancel-offer",
        "sell-balance-for-xlm",
        "remove-trustline",
        "return-or-send-balance",
        "remove-trustline",
        "remove-trustline",
        "remove-data-entry",
        "merge-account",
      ],
    });
    expect([...ALLOWED_OPERATION_SHAPES]).toEqual([
      "cancel-offer",
      "sell-balance-for-xlm",
      "return-or-send-balance",
      "remove-trustline",
      "remove-data-entry",
      "merge-account",
    ]);
    // An operation may name the inner source as its own source.
    const named = Operation.manageData({ name: "k", value: null, source: account.publicKey() });
    expect(verdict(evaluate(bump(innerTx([named]))))).toBe("signed");
    // A send to the destination, a muxed one included, is a send of a balance like a return.
    const muxed = new MuxedAccount(new Account(destination.publicKey(), "0"), "9").accountId();
    expect(verdict(evaluate(bump(innerTx([pay(DUSTB, muxed), removeLine(DUSTB), merge()]))))).toBe(
      "signed",
    );
  });

  it("G-02: refuses a plain transaction, another fee source, and an inner transaction the sponsor or a muxed account sources", () => {
    const plain = evaluate(innerTx([removeData()]));
    expect(plain).toMatchObject({ ok: false, guard: "operation-allow-list" });
    expect(!plain.ok && plain.reason).toContain("not a fee bump");

    const foreign = evaluate(bump(innerTx([removeData()]), 100, stranger.publicKey()));
    expect(!foreign.ok && foreign.reason).toContain(`fee source is ${stranger.publicKey()}`);

    const own = innerTx([removeData()], { source: sponsor.publicKey(), signers: [sponsor] });
    const sponsored = evaluate(bump(own));
    expect(sponsored).toMatchObject({ ok: false, guard: "operation-allow-list" });
    expect(!sponsored.ok && sponsored.reason).toContain("sourced by the sponsor itself");

    const muxedSource = new MuxedAccount(new Account(account.publicKey(), "100"), "3");
    const muxedTx = new TransactionBuilder(muxedSource, {
      fee: "0",
      networkPassphrase: TESTNET,
      timebounds: { minTime: 0, maxTime: NOW_S + 60 },
    })
      .addOperation(removeData())
      .build();
    muxedTx.sign(account);
    const muxed = evaluate(bump(muxedTx));
    expect(!muxed.ok && muxed.reason).toContain("is not a classic G... account");
  });

  it("G-02: refuses an operation that acts for another account", () => {
    const op = Operation.manageData({ name: "k", value: null, source: sponsor.publicKey() });
    const decision = evaluate(bump(innerTx([op])));
    expect(decision).toMatchObject({ ok: false, guard: "operation-allow-list" });
    expect(!decision.ok && decision.reason).toContain(`acts for ${sponsor.publicKey()}`);
  });

  it("G-02: refuses every operation outside the six shapes, and each shape with other parameters", () => {
    const contract = StrKey.encodeContract(new Uint8Array(32).fill(7));
    const refused: Array<[string, xdr.Operation]> = [
      [
        "an XLM payment",
        Operation.payment({
          destination: stranger.publicKey(),
          asset: Asset.native(),
          amount: "1",
        }),
      ],
      ["a new offer", cancel("0", "5")],
      ["a changed offer", cancel("7781", "5")],
      ["a cancellation without an offer id", cancel("0", "0")],
      [
        "a buy offer, even a cancellation",
        Operation.manageBuyOffer({
          selling: DUSTA,
          buying: Asset.native(),
          buyAmount: "0",
          price: "1",
          offerId: "7781",
        }),
      ],
      [
        "a passive offer",
        Operation.createPassiveSellOffer({
          selling: DUSTA,
          buying: Asset.native(),
          amount: "1",
          price: "1",
        }),
      ],
      [
        "a sale of XLM",
        Operation.pathPaymentStrictSend({
          sendAsset: Asset.native(),
          sendAmount: "1",
          destination: account.publicKey(),
          destAsset: DUSTA,
          destMin: "1",
          path: [],
        }),
      ],
      [
        "a sale for another asset",
        Operation.pathPaymentStrictSend({
          sendAsset: DUSTA,
          sendAmount: "1",
          destination: account.publicKey(),
          destAsset: DUSTB,
          destMin: "1",
          path: [],
        }),
      ],
      ["a sale whose XLM goes elsewhere", sell(DUSTA, stranger.publicKey())],
      [
        "a strict-receive path payment",
        Operation.pathPaymentStrictReceive({
          sendAsset: DUSTA,
          sendMax: "1",
          destination: account.publicKey(),
          destAsset: Asset.native(),
          destAmount: "1",
          path: [],
        }),
      ],
      ["a new trustline", Operation.changeTrust({ asset: DUSTA })],
      ["a lowered trustline limit", Operation.changeTrust({ asset: DUSTA, limit: "5" })],
      ["a data entry set", Operation.manageData({ name: "k", value: "v" })],
      ["options", Operation.setOptions({ homeDomain: "example.com" })],
      [
        "a new account",
        Operation.createAccount({ destination: stranger.publicKey(), startingBalance: "1" }),
      ],
      ["a clawback", Operation.clawback({ asset: DUSTA, amount: "1", from: stranger.publicKey() })],
      ["a sequence bump", Operation.bumpSequence({ bumpTo: "999999" })],
      [
        "a sponsorship",
        Operation.beginSponsoringFutureReserves({ sponsoredId: stranger.publicKey() }),
      ],
      [
        "a Soroban invocation",
        Operation.invokeContractFunction({ contract, function: "f", args: [] }),
      ],
      ["a Soroban restore", Operation.restoreFootprint({})],
      ["inflation", Operation.inflation({})],
    ];
    for (const [what, op] of refused) {
      const decision = evaluate(bump(innerTx([op])));
      expect(verdict(decision), what).toBe("operation-allow-list");
    }
    // The six shapes around one of them do not make it pass.
    const mixed = [
      ...fullClose().slice(0, -1),
      Operation.setOptions({ homeDomain: "x.org" }),
      merge(),
    ];
    expect(verdict(evaluate(bump(innerTx(mixed))))).toBe("operation-allow-list");
  });

  it("G-02: a balance leaves only with the removal of its own trustline later in the same transaction", () => {
    const cases: Array<[string, xdr.Operation[], string]> = [
      ["a return, then its removal", [pay(DUSTB), removeLine(DUSTB)], "signed"],
      ["a sale, then its removal", [sell(DUSTA), removeLine(DUSTA)], "signed"],
      ["a return without a removal", [pay(DUSTB)], "operation-allow-list"],
      ["a sale without a removal", [sell(DUSTA)], "operation-allow-list"],
      ["the removal before the return", [removeLine(DUSTB), pay(DUSTB)], "operation-allow-list"],
      ["another asset's removal", [pay(DUSTB), removeLine(DUSTA)], "operation-allow-list"],
      ["a pool share's removal", [sell(DUSTA), removeLine(POOL)], "operation-allow-list"],
      [
        "the same code from another issuer",
        [pay(DUSTB), removeLine(new Asset("DUSTB", stranger.publicKey()))],
        "operation-allow-list",
      ],
      [
        "a second return after the removal",
        [pay(DUSTB), removeLine(DUSTB), pay(DUSTB)],
        "operation-allow-list",
      ],
    ];
    for (const [what, ops, expected] of cases) {
      expect(verdict(evaluate(bump(innerTx(ops)))), what).toBe(expected);
    }
    const decision = evaluate(bump(innerTx([pay(DUSTB)])));
    expect(!decision.ok && decision.reason).toContain(`DUSTB:${issuer.publicKey()}`);
  });

  it("G-02: a merge comes last, and a transaction has at least one operation", () => {
    expect(verdict(evaluate(bump(innerTx([merge(), removeData()]))))).toBe("operation-allow-list");
    expect(verdict(evaluate(bump(innerTx([merge(), merge()]))))).toBe("operation-allow-list");
    expect(verdict(evaluate(bump(innerTx([removeData(), merge()]))))).toBe("signed");
    const empty = evaluate(bump(innerTx([])));
    expect(!empty.ok && empty.reason).toContain("no operation");
  });

  it("G-02: the inner transaction expires within the budget window, so every fee it may cost is counted in one", () => {
    const window = DEFAULT_SPONSOR_LIMITS.windowSeconds;
    expect(verdict(evaluate(bump(innerTx([removeData()], { maxTime: NOW_S + window }))))).toBe(
      "signed",
    );
    const late = evaluate(bump(innerTx([removeData()], { maxTime: NOW_S + window + 1 })));
    expect(verdict(late)).toBe("operation-allow-list");
    expect(!late.ok && late.reason).toContain("more than the budget window (24 hours)");
    const unbounded = new TransactionBuilder(new Account(account.publicKey(), "100"), {
      fee: "0",
      networkPassphrase: TESTNET,
    })
      .addOperation(removeData())
      .setTimeout(0)
      .build();
    unbounded.sign(account);
    const forever = evaluate(bump(unbounded));
    expect(!forever.ok && forever.reason).toContain("no upper time bound");
  });

  it("G-02: refuses an inner transaction whose upper time bound passed five minutes or more before the sponsor's clock: it can never apply, and its bid would fill the budgets for a whole window", () => {
    const at = (maxTime: number, nowMs = NOW_MS) =>
      evaluateSponsorPolicy(bump(innerTx([removeData()], { maxTime })), {
        ...context(),
        nowMs,
      });
    expect(EXPIRY_CLOCK_ALLOWANCE_SECONDS).toBe(300);
    expect(verdict(at(NOW_S + 1))).toBe("signed");
    // A clock that runs ahead of the network's must not refuse a fresh transaction: Dustin sets
    // its bound from the last ledger's close time plus two minutes.
    expect(verdict(at(NOW_S))).toBe("signed");
    expect(verdict(at(NOW_S - 299))).toBe("signed");
    const dead = at(NOW_S - 300);
    expect(dead).toMatchObject({ ok: false, guard: "operation-allow-list" });
    expect(!dead.ok && dead.reason).toBe(
      `the inner transaction's upper time bound (${NOW_S - 300}, 2026-12-05T11:55:00.000Z) passed at least 5 minutes before the sponsor's clock (${NOW_S}, 2026-12-05T12:00:00.000Z), the allowance for a clock that runs ahead of the network's, so it can never apply; the sponsor signs only transactions that can still apply, since every bid counts against its budgets for the whole window (24 hours)`,
    );
    expect(verdict(at(NOW_S - 3600))).toBe("operation-allow-list");
    expect(verdict(at(1))).toBe("operation-allow-list");
    // The clock counts whole seconds: 999 ms into the second it is still that second.
    expect(verdict(at(NOW_S - 299, NOW_MS + 999))).toBe("signed");
    expect(verdict(at(NOW_S - 299, NOW_MS + 1000))).toBe("operation-allow-list");
  });

  it("G-02: refuses an inner transaction whose lower time bound is after its upper one, since it can never apply", () => {
    /** Signed by the account, with time bounds the SDK's builder refuses to make. */
    const bounded = (minTime: number, maxTime: number) => {
      const tx = innerTx([removeData()], { maxTime, signers: [] });
      // The lower bound is the uint64 after the envelope type (4 bytes), the source (4 + 32), the
      // fee (4), the sequence number (8) and the preconditions' type (4) in the XDR.
      const bytes = Buffer.from(tx.toXDR(), "base64");
      bytes.writeBigUInt64BE(BigInt(minTime), 56);
      const patched = TransactionBuilder.fromXDR(bytes.toString("base64"), TESTNET) as Transaction;
      patched.sign(account);
      return patched;
    };
    const inverted = bounded(NOW_S + 100, NOW_S + 50);
    expect(inverted.timeBounds).toEqual({
      minTime: String(NOW_S + 100),
      maxTime: String(NOW_S + 50),
    });
    const decision = evaluate(bump(inverted));
    expect(decision).toMatchObject({ ok: false, guard: "operation-allow-list" });
    expect(!decision.ok && decision.reason).toContain(
      `the inner transaction's lower time bound (${NOW_S + 100}, 2026-12-05T12:01:40.000Z) is after its upper time bound (${NOW_S + 50}, 2026-12-05T12:00:50.000Z), so it can never apply`,
    );
    // A lower bound up to the upper one leaves a second to apply in; one in the future is fine.
    expect(verdict(evaluate(bump(bounded(NOW_S + 50, NOW_S + 50))))).toBe("signed");
    expect(verdict(evaluate(bump(bounded(NOW_S + 60, NOW_S + 120))))).toBe("signed");
  });
});

describe("G-01 proof of control", () => {
  it("G-01: refuses an inner transaction its source did not sign", () => {
    const decision = evaluate(bump(innerTx(fullClose(), { signers: [] })));
    expect(decision).toMatchObject({ ok: false, guard: "proof-of-control" });
    expect(!decision.ok && decision.reason).toContain(account.publicKey());
    expect(verdict(evaluate(bump(innerTx(fullClose(), { signers: [stranger] }))))).toBe(
      "proof-of-control",
    );
  });

  it("G-01: a signature counts only with the key's hint and over the testnet hash", () => {
    const wrongHint = innerTx([removeData()], { signers: [] });
    wrongHint.addDecoratedSignature(
      new xdr.DecoratedSignature({
        hint: new Uint8Array([9, 9, 9, 9]),
        signature: account.sign(wrongHint.hash()),
      }),
    );
    expect(verdict(evaluate(bump(wrongHint)))).toBe("proof-of-control");

    const otherNetwork = innerTx([removeData()], { signers: [] });
    const elsewhere = TransactionBuilder.fromXDR(otherNetwork.toXDR(), Networks.PUBLIC);
    otherNetwork.addDecoratedSignature(account.signDecorated(elsewhere.hash()));
    expect(verdict(evaluate(bump(otherNetwork)))).toBe("proof-of-control");
  });

  it("G-01: signs when the source's key signed, beside other signatures", () => {
    expect(verdict(evaluate(bump(innerTx(fullClose(), { signers: [stranger, account] }))))).toBe(
      "signed",
    );
  });
});

describe("G-03 fee cap", () => {
  const ops = [removeData(), merge()]; // 2 operations: the fee covers 3

  it("G-03: signs a bid at the cap per operation and refuses one stroop more", () => {
    const cap = DEFAULT_SPONSOR_LIMITS.maxBaseFeeStroops;
    expect(evaluate(bump(innerTx(ops), cap))).toMatchObject({ ok: true, feeStroops: cap * 3 });
    const over = evaluate(bump(innerTx(ops), cap + 1));
    expect(over).toMatchObject({
      ok: false,
      guard: "fee-cap",
      details: { feeStroops: (cap + 1) * 3, capStroops: cap },
    });
    expect(!over.ok && over.reason).toContain(`${cap + 1} stroops per operation`);
  });

  it("G-03: refuses a total fee above the cap per transaction, even with a bid under the cap per operation", () => {
    const limits = { maxBaseFeeStroops: 10_000, maxFeePerTransactionStroops: 20_000 };
    expect(verdict(evaluate(bump(innerTx(ops), 6_666), {}, limits))).toBe("signed"); // 19,998
    const total = evaluate(bump(innerTx(ops), 6_667), {}, limits); // 20,001
    expect(total).toMatchObject({ ok: false, guard: "fee-cap" });
    expect(!total.ok && total.reason).toContain("20001 stroops is above the cap of 20000");
  });

  it("G-03: compares a fee that does not divide evenly as fee <= cap x (operations + 1)", () => {
    // The SDK's builder always multiplies; a client may not. The fee is the int64 after the fee
    // bump's envelope type (4 bytes) and its fee source (4 + 32 bytes) in the XDR.
    const withFee = (fee: number) => {
      const bytes = Buffer.from(bump(innerTx(ops), 100).toXDR(), "base64");
      bytes.writeBigInt64BE(BigInt(fee), 40);
      return TransactionBuilder.fromXDR(bytes.toString("base64"), TESTNET) as FeeBumpTransaction;
    };
    expect(withFee(29_999).fee).toBe("29999");
    expect(verdict(evaluate(withFee(29_999)))).toBe("signed"); // 9,999.67 per operation
    expect(verdict(evaluate(withFee(30_000)))).toBe("signed");
    const over = evaluate(withFee(30_001));
    expect(over).toMatchObject({ ok: false, guard: "fee-cap" });
    expect(!over.ok && over.reason).toContain("10000.33 stroops per operation");
  });
});

describe("G-04 per-close budget", () => {
  const ops = [removeData(), merge()];
  const budget = DEFAULT_SPONSOR_LIMITS.perCloseBudgetStroops;

  it("G-04: counts this account's bids in the window with this one, up to the budget exactly", () => {
    expect(
      evaluate(bump(innerTx(ops), 1000), {
        accountStroops: budget - 3000,
        windowStroops: budget - 3000,
      }),
    ).toMatchObject({
      ok: true,
      spentForAccountStroops: budget,
      spentInWindowStroops: budget,
    });
    const over = evaluate(bump(innerTx(ops), 1000), {
      accountStroops: budget - 2999,
      windowStroops: budget,
    });
    expect(over).toMatchObject({
      ok: false,
      guard: "per-close-budget",
      details: { bidStroops: 3000, spentStroops: budget - 2999, budgetStroops: budget },
    });
    expect(!over.ok && over.reason).toContain(account.publicKey());
  });

  it("G-04: a rebuild for the same sequence number with a higher bid counts only the difference, a lower one nothing", () => {
    // 1,000 stroops counted for this sequence number already; the new envelope bids 1,500.
    const counted = {
      sequenceStroops: 1000,
      accountStroops: budget - 500,
      windowStroops: budget - 500,
    };
    expect(evaluate(bump(innerTx(ops), 500), counted)).toMatchObject({
      ok: true,
      feeStroops: 1500,
      spentForAccountStroops: budget,
    });
    expect(verdict(evaluate(bump(innerTx(ops), 501), counted))).toBe("per-close-budget");
    // A lower bid than the one counted adds nothing, even with the budget spent.
    const spent = { sequenceStroops: 3000, accountStroops: budget, windowStroops: budget };
    expect(evaluate(bump(innerTx(ops), 200), spent)).toMatchObject({
      ok: true,
      spentForAccountStroops: budget,
    });
  });
});

describe("G-05 per-day budget", () => {
  const ops = [removeData(), merge()];
  const budget = DEFAULT_SPONSOR_LIMITS.perDayBudgetStroops;

  it("G-05: counts every account's bids in the window with this one, up to the budget exactly", () => {
    expect(evaluate(bump(innerTx(ops), 100), { windowStroops: budget - 300 })).toMatchObject({
      ok: true,
      spentInWindowStroops: budget,
      spentForAccountStroops: 300,
    });
    const over = evaluate(bump(innerTx(ops), 100), { windowStroops: budget - 299 });
    expect(over).toMatchObject({
      ok: false,
      guard: "per-day-budget",
      details: { bidStroops: 300, spentStroops: budget - 299, budgetStroops: budget },
    });
    expect(!over.ok && over.reason).toContain("all accounts in the last 24 hours");
  });

  it("refuses at the first guard that fails, in the order G-02, G-01, G-03, G-04, G-05", () => {
    const tight = { perCloseBudgetStroops: 1000, perDayBudgetStroops: 1000 };
    const spent = { accountStroops: 1000, windowStroops: 1000 };
    const wrong = [removeData(), Operation.setOptions({ homeDomain: "x.org" })];
    expect(verdict(evaluate(bump(innerTx(wrong, { signers: [] }), 20_000), spent, tight))).toBe(
      "operation-allow-list",
    );
    expect(verdict(evaluate(bump(innerTx(ops, { signers: [] }), 20_000), spent, tight))).toBe(
      "proof-of-control",
    );
    expect(verdict(evaluate(bump(innerTx(ops), 20_000), spent, tight))).toBe("fee-cap");
    expect(verdict(evaluate(bump(innerTx(ops), 100), spent, tight))).toBe("per-close-budget");
    expect(verdict(evaluate(bump(innerTx(ops), 100), { windowStroops: 1000 }, tight))).toBe(
      "per-day-budget",
    );
  });
});

/**
 * The property behind G-02: the policy never refuses a close Dustin builds. Every transaction the
 * planner groups for the recorded fixtures, and for generated snapshots, is built as the executor
 * builds it (`buildInnerTransaction`, inner fee 0, a time bound 120 s ahead) and wrapped in a fee
 * bump of the plan's sponsor. A generated pool share whose made-up id does not hash from its assets
 * cannot be built at all (LEDGER_DATA_INVALID, src/tx/operations.ts), so it never reaches a sponsor.
 */
describe("G-02 operation allow-list: every close Dustin builds passes", () => {
  const seen = new Set<AllowedOperationShape>();

  function build(plan: ClosePlan, index: number): Transaction | null {
    const byId = new Map(plan.steps.map((s) => [s.id, s]));
    try {
      return buildInnerTransaction({
        account: plan.account,
        sequence: "4294967296",
        operations: plan.transactions[index]!.stepIds.map((id) => byId.get(id)!.operation),
        networkPassphrase: TESTNET,
        maxTime: NOW_S + 120,
        memo: plan.memo,
      });
    } catch (error) {
      if (error instanceof DustinError && error.code === "LEDGER_DATA_INVALID") return null;
      throw error;
    }
  }

  /** Checks every transaction of the plan that can be built; returns how many there were. */
  function expectAllowed(
    plan: ClosePlan,
    label: string,
    sponsorKey = plan.feeSponsor ?? sponsor.publicKey(),
  ): number {
    let built = 0;
    for (const planned of plan.transactions) {
      const inner = build(plan, planned.index);
      if (inner === null) continue;
      built++;
      const envelope = TransactionBuilder.buildFeeBumpTransaction(
        sponsorKey,
        "100",
        inner,
        TESTNET,
      );
      const checked = checkOperationAllowList(envelope, {
        sponsor: sponsorKey,
        nowMs: NOW_MS,
        limits: DEFAULT_SPONSOR_LIMITS,
      });
      expect(
        checked.ok ? "allowed" : checked.reason,
        `${label}, transaction ${planned.index + 1}`,
      ).toBe("allowed");
      if (checked.ok) for (const shape of checked.shapes) seen.add(shape);
    }
    return built;
  }

  it("G-02 (recorded): the messy fixture's close", async () => {
    const { fetch } = recordedFetch(loadRecorded(MESSY_DIR));
    const reader = horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 }));
    const plan = await planClose(
      { account: messy.fixture, destination: messy.destination, feeSponsor: messy.sponsor },
      { reader },
    );
    expect(plan.status).toBe("closable");
    expect(expectAllowed(plan, "messy")).toBeGreaterThan(0);
  });

  it("G-02 (recorded): every variant of the edge fixture (E4-S3)", async () => {
    const manifest = edgeManifest(EDGE_E4_DIR);
    let transactions = 0;
    for (const variant of manifest.variants) {
      const { reader } = edgeRecordedReader({}, EDGE_E4_DIR);
      const plan = await planClose(
        {
          account: variant.account,
          destination: manifest.accounts.destination,
          feeSponsor: manifest.accounts.sponsor,
        },
        { reader },
      );
      transactions += expectAllowed(plan, variant.name);
    }
    expect(transactions).toBeGreaterThan(5);
  });

  it("G-02 (recorded): the pool-share fixture's close", async () => {
    const dir = "test/fixtures/horizon/pool-share";
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as {
      accounts: { holder: string; destination: string; sponsor: string };
    };
    const { fetch } = recordedFetch(loadRecorded(dir));
    const reader = horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 }));
    const plan = await planClose(
      {
        account: manifest.accounts.holder,
        destination: manifest.accounts.destination,
        feeSponsor: manifest.accounts.sponsor,
      },
      { reader },
    );
    expect(expectAllowed(plan, "pool-share")).toBe(1);
  });

  it("G-02 (generated): 1,200 random snapshots, with and without the variety that makes plans partial or blocked", () => {
    let transactions = 0;
    for (let seed = 0; seed < 600; seed++) {
      for (const variety of [false, true]) {
        const snapshot = randomSnapshot(seed, { variety });
        const options: PlanOptions = {
          destination: snapshot.destination!.account,
          feeSponsor: sponsor.publicKey(),
          ...(seed % 3 === 0 ? { memo: "m" } : {}),
          ...(seed % 2 === 0 ? { preferDestination: true } : {}),
        };
        transactions += expectAllowed(
          planFromSnapshot(snapshot, options),
          `seed ${seed}${variety ? " (variety)" : ""}`,
          sponsor.publicKey(),
        );
      }
    }
    expect(transactions).toBeGreaterThan(1000);
    // 1,200 plans, each verified: about 3 s alone, past the default 5 s when the whole suite runs on few cores
  }, 30_000);

  it("G-02: the fixtures and the generated plans together use all six shapes", () => {
    expect([...seen].sort()).toEqual([...ALLOWED_OPERATION_SHAPES].sort());
  });
});
