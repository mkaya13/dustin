import { FeeBumpTransaction, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { DustinError } from "../../../src/errors/dustin-error.js";
import { executeClose } from "../../../src/execute/executor.js";
import { horizonSubmitter } from "../../../src/execute/submit.js";
import { planClose } from "../../../src/plan/plan-close.js";
import { horizonJson } from "../../../src/reader/horizon-json.js";
import { horizonReader } from "../../../src/reader/ledger-reader.js";
import type {
  Sep43Wallet,
  SponsorAuditRecord,
  SponsorLimits,
} from "../../../src/sponsor/protocol.js";
import { connectSponsor } from "../../../src/sponsor/remote.js";
import { DEFAULT_SPONSOR_LIMITS, createSponsorService } from "../../../src/sponsor/service.js";
import { isSignedBy } from "../../../src/sponsor/signatures.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import { walletSigner } from "../../../src/sponsor/wallet-signer.js";
import { FakeLedger } from "../../helpers/fake-ledger.js";
import { noSleep } from "../../helpers/no-sleep.js";
import { TESTNET_HORIZON } from "../../helpers/recorded-horizon.js";
import { messy } from "../../helpers/snapshots.js";

// Stories E6-S1 and E6-S2 together (decision I2-03): the executor closes the recorded messy
// fixture with a SEP-43 wallet as signers.account (walletSigner) and the policy-guarded sponsor
// service as signers.feeSponsor (sponsorSigner through connectSponsor, the service being its own
// transport). The fake ledger does not check signatures, so every envelope it receives is checked
// here: the inner transaction signed by the account, the fee bump by the sponsor, which pays.

const TESTNET = Networks.TESTNET;

/**
 * The recorded messy fixture on the fake ledger, its closing account re-keyed to `key` so that a
 * wallet can really sign for it (the recording holds public keys only), and `sponsor` funded.
 */
function messyLedgerFor(key: Keypair, sponsor: Keypair): FakeLedger {
  const ledger = FakeLedger.messy();
  const rekey = <T>(value: T): T =>
    JSON.parse(JSON.stringify(value).replaceAll(messy.fixture, key.publicKey())) as T;
  ledger.accounts.set(key.publicKey(), rekey(ledger.accounts.get(messy.fixture)!));
  ledger.accounts.delete(messy.fixture);
  ledger.offers.set(key.publicKey(), rekey(ledger.offers.get(messy.fixture) ?? []));
  ledger.offers.delete(messy.fixture);
  ledger.accounts.set(
    sponsor.publicKey(),
    FakeLedger.plainAccount(sponsor.publicKey(), "10000.0000000", ledger.ledgerSeq),
  );
  return ledger;
}

/** A SEP-43 wallet holding `key`; `answer(n)` may refuse its n-th request (from 1). */
function keypairWallet(key: Keypair, answer?: (n: number) => Promise<never> | undefined) {
  const requests: string[] = [];
  const wallet: Sep43Wallet = {
    signTransaction: (xdrText, opts) => {
      requests.push(xdrText);
      const refusal = answer?.(requests.length);
      if (refusal) return refusal;
      const tx = TransactionBuilder.fromXDR(xdrText, opts?.networkPassphrase ?? TESTNET);
      tx.sign(key);
      return Promise.resolve({ signedTxXdr: tx.toXDR(), signerAddress: key.publicKey() });
    },
  };
  return { wallet, requests };
}

interface SetupOptions {
  limits?: Partial<SponsorLimits>;
  /** Bids the sponsor counted before this run (an earlier run of the close), as its audit log has them. */
  earlier?: (who: { account: string; sponsor: string; bids: number[] }) => SponsorAuditRecord[];
  killSwitch?: (records: readonly SponsorAuditRecord[]) => boolean;
  refuse?: (n: number) => Promise<never> | undefined;
}

async function setup(options: SetupOptions = {}) {
  const accountKey = Keypair.random();
  const sponsorKey = Keypair.random();
  const ledger = messyLedgerFor(accountKey, sponsorKey);
  const reader = horizonReader(horizonJson(TESTNET_HORIZON, { fetch: ledger.fetch, retries: 0 }));
  const submitter = horizonSubmitter(TESTNET_HORIZON, { fetch: ledger.fetch });
  const plan = await planClose(
    {
      account: accountKey.publicKey(),
      destination: messy.destination,
      feeSponsor: sponsorKey.publicKey(),
    },
    { reader },
  );
  const records: SponsorAuditRecord[] = [];
  const service = createSponsorService({
    signer: keypairSigner(sponsorKey),
    limits: options.limits ?? {},
    restore:
      options.earlier?.({
        account: accountKey.publicKey(),
        sponsor: sponsorKey.publicKey(),
        bids: plan.transactions.map((t) => t.feeBumpFeeStroops),
      }) ?? [],
    ...(options.killSwitch ? { killSwitch: () => options.killSwitch!(records) } : {}),
    audit: (record) => {
      records.push(record);
    },
  });
  const { info, signer: feeSponsor } = await connectSponsor(service);
  const { wallet, requests } = keypairWallet(accountKey, options.refuse);
  const account = walletSigner(wallet, {
    address: accountKey.publicKey(),
    networkPassphrase: TESTNET,
  });
  const run = () =>
    executeClose(
      plan,
      { account, feeSponsor },
      {
        confirm: true,
        reader,
        submitter,
        sleep: noSleep,
        budgetStroops: info.limits.perCloseBudgetStroops,
        maxBaseFeeStroops: Math.min(
          info.limits.maxBaseFeeStroops,
          Math.floor(info.limits.maxFeePerTransactionStroops / 101),
        ),
      },
    );
  /** Every envelope the ledger received, checked for both signatures. */
  const submitted = () =>
    ledger.submissions.map((text) => {
      const envelope = TransactionBuilder.fromXDR(text, TESTNET);
      if (!(envelope instanceof FeeBumpTransaction)) throw new Error("not a fee bump");
      return envelope;
    });
  return {
    ledger,
    plan,
    records,
    requests,
    run,
    submitted,
    account: accountKey.publicKey(),
    sponsor: sponsorKey.publicKey(),
  };
}

/** The DustinError a promise rejects with. */
async function failure(promise: Promise<unknown>): Promise<DustinError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DustinError) return error;
    throw error;
  }
  throw new Error("expected a rejection");
}

describe("split signer: a wallet signs for the account, the policy-guarded sponsor pays", () => {
  it("closes the messy fixture with every fee paid by the sponsor and every hash in its audit log", async () => {
    const { ledger, plan, records, requests, run, submitted, account, sponsor } = await setup();
    const report = await run();
    expect(report.status).toBe("closed");
    expect(report.transactions.map((t) => [t.phase, t.result])).toEqual([
      ["cleanup", "applied"],
      ["convert", "applied"],
      ["merge", "applied"],
    ]);
    expect(ledger.accounts.has(account)).toBe(false);
    expect(report.verification).toMatchObject({ accountExists: false, horizonStatus: 404 });
    expect(report.transactions.every((t) => t.feeAccount === sponsor)).toBe(true);
    expect(report.recovery.feesPaidByAccount).toBe("0");

    // The wallet saw each inner transaction once; the ledger got each as a fee bump of the sponsor.
    expect(requests).toHaveLength(plan.transactions.length);
    const envelopes = submitted();
    expect(envelopes).toHaveLength(3);
    for (const envelope of envelopes) {
      expect(envelope.feeSource).toBe(sponsor);
      expect(isSignedBy(envelope, sponsor)).toBe(true);
      expect(envelope.signatures).toHaveLength(1);
      expect(envelope.innerTransaction.source).toBe(account);
      expect(isSignedBy(envelope.innerTransaction, account)).toBe(true);
      expect(envelope.innerTransaction.signatures).toHaveLength(1);
    }

    // One audit record per decision; every hash the report lists was signed and recorded first.
    expect(records.map((r) => r.decision)).toEqual(["signed", "signed", "signed"]);
    expect(records.map((r) => r.feeBumpHash)).toEqual(report.transactions.map((t) => t.hash));
    expect(records.map((r) => r.feeStroops)).toEqual(
      plan.transactions.map((t) => t.feeBumpFeeStroops),
    );
    expect(records.every((r) => r.account === account && r.guard === null)).toBe(true);
  });

  it("stops the run when the wallet refuses mid-run: WALLET_REJECTED, the report failed after one envelope", async () => {
    const { ledger, records, requests, run, submitted, account } = await setup({
      // As the Stellar Wallets Kit rejects: a plain { code, message } object.
      refuse: (n) =>
        n === 2
          ? // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test
            Promise.reject({ code: -4, message: "The user declined." })
          : undefined,
    });
    const error = await failure(run());
    expect(error).toMatchObject({
      code: "WALLET_REJECTED",
      stage: "build",
      details: { sep43Code: -4 },
    });
    expect(error.report).toMatchObject({
      status: "failed",
      stop: { code: "WALLET_REJECTED", stage: "build", verdict: "stop" },
    });
    expect(error.report!.transactions.map((t) => [t.phase, t.result])).toEqual([
      ["cleanup", "applied"],
    ]);
    expect(requests).toHaveLength(2);
    expect(submitted()).toHaveLength(1);
    expect(records.map((r) => r.decision)).toEqual(["signed"]);
    expect(ledger.accounts.has(account)).toBe(true);
  });

  it("stops the run when the sponsor's policy refuses mid-run: SPONSOR_POLICY_REFUSED with its guard", async () => {
    // An earlier run of this close left bids in the sponsor's window, so its per-close budget (G-04)
    // has room for the first fee bump only. The executor's own budget starts again at each run.
    const { ledger, records, requests, run, submitted, account } = await setup({
      earlier: ({ account, sponsor, bids }) => [
        {
          at: new Date().toISOString(),
          decision: "signed",
          guard: null,
          code: null,
          reason: null,
          sponsor,
          feeBumpHash: "ab".repeat(32),
          innerHash: "cd".repeat(32),
          account,
          sequence: "1",
          operations: ["accountMerge"],
          feeStroops: DEFAULT_SPONSOR_LIMITS.perCloseBudgetStroops - bids[0]!,
          spentForAccountStroops: DEFAULT_SPONSOR_LIMITS.perCloseBudgetStroops - bids[0]!,
          spentInWindowStroops: DEFAULT_SPONSOR_LIMITS.perCloseBudgetStroops - bids[0]!,
        },
      ],
    });
    const error = await failure(run());
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      stage: "sponsor",
      details: { guard: "per-close-budget" },
    });
    expect(error.report).toMatchObject({
      status: "failed",
      stop: { code: "SPONSOR_POLICY_REFUSED", stage: "sponsor", verdict: "stop" },
    });
    expect(error.report!.transactions.map((t) => [t.phase, t.result])).toEqual([
      ["cleanup", "applied"],
    ]);
    // The wallet signed the second inner transaction; the sponsor refused to pay for it.
    expect(requests).toHaveLength(2);
    expect(submitted()).toHaveLength(1);
    expect(records.map((r) => [r.decision, r.guard])).toEqual([
      ["signed", null],
      ["refused", "per-close-budget"],
    ]);
    expect(ledger.accounts.has(account)).toBe(true);
  });

  it("lets the executor stop first when the plan's bids pass the per-close budget it was given from the info", async () => {
    const { records, requests, run, submitted } = await setup({
      limits: { perCloseBudgetStroops: 1000 },
    });
    const report = await run();
    expect(report).toMatchObject({
      status: "aborted",
      stop: { code: "OVER_BUDGET", stage: "sponsor", verdict: "stop" },
    });
    expect(report.message).toContain("above the close budget of 1000 stroops");
    expect(requests).toHaveLength(0);
    expect(submitted()).toHaveLength(0);
    expect(records).toHaveLength(0);
  });

  it("stops the run when the sponsor is switched off mid-run: SPONSOR_DISABLED", async () => {
    const { records, run, submitted } = await setup({
      killSwitch: (seen) => seen.some((r) => r.decision === "signed"),
    });
    const error = await failure(run());
    expect(error).toMatchObject({
      code: "SPONSOR_DISABLED",
      stage: "sponsor",
      details: { guard: "kill-switch" },
    });
    expect(error.report).toMatchObject({
      status: "failed",
      stop: { code: "SPONSOR_DISABLED", stage: "sponsor" },
    });
    expect(submitted()).toHaveLength(1);
    expect(records.map((r) => [r.decision, r.guard])).toEqual([
      ["signed", null],
      ["refused", "kill-switch"],
    ]);
  });
});
