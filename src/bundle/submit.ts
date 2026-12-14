import { StrKey, type Transaction } from "@stellar/stellar-sdk";
import { formatStroops } from "../amounts.js";
import { DEFAULT_MAX_BASE_FEE, MIN_BASE_FEE, baseFeeFromFeeStats } from "../config/fees.js";
import {
  assertTestnetPassphrase,
  resolveConfig,
  verifyHorizonIsTestnet,
  type DustinConfig,
  type ResolvedConfig,
} from "../config/network.js";
import { MAX_PAUSE_MS, timerSleep, type Sleep } from "../config/pauses.js";
import { DustinError, type ErrorStage } from "../errors/dustin-error.js";
import { remedyOf } from "../errors/remedies.js";
import { abortReason, interruptibleSleep } from "../execute/abort.js";
import { recordOutcome } from "../execute/attempt.js";
import { explainCodes, rejectionAction } from "../execute/classify.js";
import { validateExecuteOptions } from "../execute/options.js";
import {
  FRESH_ACCOUNT_READS,
  ledgerWaitLimitMs,
  mergePreflight,
  readAccountCaughtUp,
  usedSequence,
  waitForLedger,
} from "../execute/preflight.js";
import { mergeAmountFromResultXdr, type SubmittedTransaction } from "../execute/report.js";
import {
  horizonSubmitter,
  lookupTransaction,
  outcomeFromRecord,
  submitAndConfirm,
  type SubmitOutcome,
  type Submitter,
  type TransactionRecord,
} from "../execute/submit.js";
import { reportLinks } from "../execute/summary.js";
import { verifyClosed } from "../execute/verify.js";
import type { HorizonAccount } from "../inspect/horizon-types.js";
import { reserveFromHorizon } from "../inspect/reserve.js";
import { DEFAULT_BUDGET_STROOPS } from "../plan/fees.js";
import { SECONDS_PER_LEDGER } from "../plan/guard.js";
import { DEFAULT_MAX_WAIT_LEDGERS } from "../plan/plan.js";
import { horizonJson } from "../reader/horizon-json.js";
import { horizonReader, type LedgerReader } from "../reader/ledger-reader.js";
import { hashHex } from "../sponsor/fee-bump.js";
import type { Signer } from "../sponsor/signer.js";
import { FeeSponsor } from "../sponsor/sponsor.js";
import { carriesMerge, parseSigningBundle, signedInner } from "./check.js";
import {
  BUNDLE_EXPIRY_MARGIN_SECONDS,
  type AppliedEarlier,
  type BundleEvent,
  type BundleReport,
  type BundleStop,
  type BundleStopCode,
  type SigningBundle,
  type SigningBundleCheck,
  type SigningBundleTransaction,
} from "./model.js";

/**
 * How long one fee bump's outcome is waited for after a 504 or a lost answer, at most, before the
 * run stops with OUTCOME_UNKNOWN: two minutes plus the grace and the ledger wait twice over, as the
 * executor waits with its default validity. A bundle's own bound can be hours away; a run that
 * stops here is continued by submitting the bundle again, which finds the transaction by its inner
 * hash once it applied.
 */
const CONFIRM_WINDOW_SECONDS = 120;

export interface CheckSigningBundleOptions {
  config?: DustinConfig;
  /** Custom ledger reader; defaults to Horizon from `config`, checked to serve the testnet. */
  reader?: LedgerReader;
  /** Looks transactions up by hash (`GET /transactions/{hash}`); default Horizon from `config`. */
  submitter?: Submitter;
}

/**
 * What submitting a bundle would do now, read from the ledger (decision I2-08). Walks the
 * transactions in order: one whose sequence number the account has used is looked up by its inner
 * hash (the hash any fee bump around it is found by, whoever submitted it; see
 * https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#replace-by-fee)
 * and counts as applied earlier when Horizon has it as successful; the first one whose sequence
 * number is the account's next is the one to submit, if the bundle's time bound has not passed.
 * Following https://developers.stellar.org/docs/data/apis/horizon/api-reference/errors/error-handling#before-rebuilding-a-transaction,
 * a used sequence number whose transaction Horizon does not have was used by another transaction.
 *
 * Throws BUNDLE_INVALID for a bundle that is not one (see `parseSigningBundle`), BUNDLE_STALE when
 * the bundle can no longer complete (the account moved on without it, a transaction of it failed on
 * the ledger, the account is gone without its merge, or its time bound passed), and
 * HORIZON_UNAVAILABLE when a lookup it needs failed. Signatures are not required.
 */
export async function checkSigningBundle(
  bundle: SigningBundle,
  options: CheckSigningBundleOptions = {},
): Promise<SigningBundleCheck> {
  const checked = parseSigningBundle(bundle);
  const config = resolveConfig(options.config);
  const reader = options.reader ?? horizonReader(horizonJson(config.horizonUrl));
  if (!options.reader) assertTestnetPassphrase(await reader.networkPassphrase());
  const submitter = options.submitter ?? horizonSubmitter(config.horizonUrl);
  return assess(checked, reader, submitter, config.explorerBaseUrl);
}

function stale(message: string, details: { index?: number } = {}, remedy?: string): DustinError {
  return new DustinError("BUNDLE_STALE", message, {
    stage: "plan",
    ...(remedy !== undefined ? { remedy } : {}),
    ...(details.index !== undefined ? { details: { index: details.index } } : {}),
  });
}

const EXPORT_AGAIN =
  "Plan again, export a new bundle (dustin close --export-unsigned), sign it and submit that one.";

/**
 * An inner `tx_bad_auth`: the account's own signature no longer meets its thresholds. The bundle
 * carries that signature alone and its transactions cannot change, so signing again cannot help:
 * the account's signers or thresholds changed after the export, which the plan reports (E6 review).
 */
const ACCOUNT_AUTH_CHANGED =
  "The account's signers or thresholds changed since the bundle was exported: its own key no longer authorizes the bundle's transactions, and a bundle carries no other signature. Plan again: the plan names what blocks the close (MASTER_KEY_DISABLED or THRESHOLD_UNMET) and what can be done about it.";

/**
 * An outer `tx_bad_auth`: the fee bump's signature does not meet the fee sponsor account's
 * thresholds. The bundle's transactions were not used, so another fee bump can still carry them.
 */
const SPONSOR_AUTH_UNMET =
  "The fee sponsor's signature does not meet its account's thresholds, and nothing of the bundle was used: sponsor with a key that can sign for the fee sponsor account (with --sponsor-url, the server's operator has to fix its key), then submit the same bundle again.";

/** The fee bump that carried a transaction, when Horizon's record names one. */
function feeBumpHashOf(record: TransactionRecord): string | null {
  const named = (record as { fee_bump_transaction?: { hash?: unknown } }).fee_bump_transaction;
  return typeof named?.hash === "string" && /^[0-9a-f]{64}$/.test(named.hash) ? named.hash : null;
}

/** The account that paid a transaction's fee, when Horizon's record names one (`fee_account`). */
function feeAccountOf(record: TransactionRecord): string | null {
  const named = (record as { fee_account?: unknown }).fee_account;
  return typeof named === "string" && StrKey.isValidEd25519PublicKey(named) ? named : null;
}

function appliedEarlier(
  entry: SigningBundleTransaction,
  record: TransactionRecord,
  explorerBaseUrl: string,
): AppliedEarlier {
  const hash = feeBumpHashOf(record);
  return {
    index: entry.index,
    phase: entry.phase,
    sequence: entry.sequence,
    innerHash: entry.hash,
    ledger: record.ledger,
    hash,
    feeAccount: feeAccountOf(record),
    explorerUrl: `${explorerBaseUrl}/tx/${hash ?? entry.hash}`,
  };
}

/** Why a transaction that was included failed, in words, from its record. */
function failedWords(record: TransactionRecord, hash: string): string {
  const outcome = outcomeFromRecord(hash, record);
  return outcome.kind === "failed" ? explainCodes(outcome.codes, 200, true) : "it failed";
}

async function assess(
  bundle: SigningBundle,
  reader: LedgerReader,
  submitter: Submitter,
  explorerBaseUrl: string,
): Promise<SigningBundleCheck> {
  const [account, ledger] = await Promise.all([
    reader.account(bundle.account),
    reader.latestLedger(),
  ]);
  const closeTime = Math.floor(Date.parse(ledger.closed_at) / 1000);
  if (!Number.isFinite(closeTime)) {
    throw new DustinError(
      "LEDGER_DATA_INVALID",
      `Horizon reported a latest ledger without a valid close time (${String(ledger.closed_at)}), so the bundle's time bound cannot be judged.`,
      { stage: "inspect" },
    );
  }
  const secondsLeft = bundle.maxTime - closeTime;
  const applied: AppliedEarlier[] = [];
  const result = (next: number | null): SigningBundleCheck => ({
    ledger: { sequence: ledger.sequence, closedAt: ledger.closed_at },
    accountSequence: account ? account.sequence : null,
    appliedEarlier: applied,
    next,
    secondsLeft,
  });
  for (const entry of bundle.transactions) {
    const n = entry.index + 1;
    const sequence = BigInt(entry.sequence);
    if (account && BigInt(account.sequence) < sequence) {
      if (BigInt(account.sequence) + 1n < sequence) {
        throw stale(
          `The account's sequence number is ${account.sequence}, but transaction ${n} of the bundle uses ${entry.sequence}: the bundle was made for another state of the account (a testnet reset recreates accounts).`,
          { index: entry.index },
          EXPORT_AGAIN,
        );
      }
      if (secondsLeft < BUNDLE_EXPIRY_MARGIN_SECONDS) {
        throw stale(
          secondsLeft < 0
            ? `The bundle's time bound (${bundle.validUntil}) has passed by the ledger's clock, so transaction ${n} and the ones after it can never apply.`
            : `The bundle's time bound (${bundle.validUntil}) is ${secondsLeft} s away by the ledger's clock, too close for transaction ${n} to land before it.`,
          { index: entry.index },
          "Export a new bundle, sign it and submit that one; give it a longer validity (--valid-for) if signing takes long.",
        );
      }
      return result(entry.index);
    }
    // The sequence number is used, or the account is gone: the transaction applied, failed, or
    // another transaction took its number.
    const lookup = await lookupTransaction(submitter, entry.hash);
    if (lookup.kind === "error") {
      throw new DustinError(
        "HORIZON_UNAVAILABLE",
        `Transaction ${n} of the bundle may already be on the ledger (the account has used its sequence number), but looking it up by its hash failed (${lookup.detail}).`,
        { stage: "inspect", retryable: true, remedy: "Run the same command again in a moment." },
      );
    }
    if (lookup.kind === "missing") {
      throw stale(
        account
          ? `Transaction ${n} of the bundle can never apply: the account's sequence number (${account.sequence}) has passed it, and Horizon has no transaction with its hash (${entry.hash}), so another transaction used the number.`
          : `The account ${bundle.account} no longer exists on the testnet ledger, and transaction ${n} of the bundle is not on it (hash ${entry.hash}): the account was closed by another transaction.`,
        { index: entry.index },
        account
          ? EXPORT_AGAIN
          : "Nothing is left to close with this bundle; look the account up on the explorer to see what closed it.",
      );
    }
    if (!lookup.record.successful) {
      throw stale(
        `Transaction ${n} of the bundle was included in ledger ${lookup.record.ledger} and failed (${failedWords(lookup.record, entry.hash)}); none of it applied, so the rest of the bundle, planned on top of it, cannot complete.`,
        { index: entry.index },
        EXPORT_AGAIN,
      );
    }
    applied.push(appliedEarlier(entry, lookup.record, explorerBaseUrl));
  }
  return result(null);
}

export interface SubmitSigningBundleOptions {
  /** The literal `true`: submitting is irreversible, so the caller must say so. */
  confirm: true;
  config?: DustinConfig;
  reader?: LedgerReader;
  /**
   * Custom submitter. The default posts to `config.horizonUrl` after checking that it serves the
   * testnet; an injected submitter is the caller's responsibility.
   */
  submitter?: Submitter;
  /**
   * The most the sponsor bids for this bundle in all, counted as the executor counts a close
   * budget (the largest bid per sequence number); default 50,000,000 stroops (5 XLM). The sponsor
   * must be able to spend it.
   */
  budgetStroops?: number;
  /** Cap on the bid per operation; default 1,000,000 stroops. */
  maxBaseFeeStroops?: number;
  /**
   * The first bid per operation instead of the fee_stats estimate; at most the cap. A fee bump
   * refused for its fee (`tx_insufficient_fee`) is wrapped again with the bid doubled, within the
   * cap and the budget; the signed inner transaction stays the same.
   */
  baseFeeStroops?: number;
  /** The longest wait for the merge's sequence guard, in ledgers; default 120. */
  maxWaitLedgers?: number;
  onEvent?: (event: BundleEvent) => void;
  /** Called with a copy of the report whenever it changes, as `executeClose` does. */
  onReport?: (report: BundleReport) => void;
  /** Pause between lookups by hash; default 2000 ms, at least 200. */
  pollIntervalMs?: number;
  /** How long to keep looking for a fee bump after its time bound; default 10 s. */
  graceSeconds?: number;
  /** How long to wait beyond the bound and the grace for a ledger that closed after it; default 60 s. */
  ledgerWaitSeconds?: number;
  /** Fee bumps per bundle transaction, the first included; default 5. */
  maxAttemptsPerTransaction?: number;
  /** Posts of one fee bump after HTTP 429; default 5. */
  maxRateLimitRetries?: number;
  /** First pause after a 429, doubled each time; default 1000 ms. */
  backoffMs?: number;
  /** How long the final check waits for Horizon to answer 404 after the merge; default 30 s. */
  verifyTimeoutMs?: number;
  sleep?: Sleep;
  /** Local clock in milliseconds; time bounds are judged by ledger close times. */
  now?: () => number;
  /** Stops the run at the next safe point, as for `executeClose` (review finding CL-1). */
  signal?: AbortSignal;
}

/**
 * Submits a signed bundle (decision I2-08). Before anything is posted it checks the bundle
 * (`parseSigningBundle`, with every transaction signed by the account: BUNDLE_INVALID), the
 * sponsor (not the account; the bundle's `feeSponsor` when it names one: WRONG_SIGNER), the Horizon
 * (testnet only), the ledger (`checkSigningBundle`: BUNDLE_STALE), the bids against the budget
 * (SPONSOR_BUDGET_EXCEEDED) and the sponsor's funds (SPONSOR_UNDERFUNDED); each of these is thrown.
 *
 * Then, in order from the first transaction the ledger does not have: fresh facts (the account's
 * sequence number, the time bound, for the merge the preflight and the sequence guard's wait), the
 * sponsor's fee bump (`feeSponsor` signs it: a local key, or a remote sponsor through
 * `sponsorSigner`; the bid from fee_stats as the executor bids, raised after `tx_insufficient_fee`
 * within the cap and the budget), the submit engine's post and confirmation. The run stops at the
 * first transaction that does not apply: a failure on the ledger means the rest of the bundle, made
 * on top of it, is not submitted. Once the merge applied the account is checked gone
 * (`verifyClosed`). From the start of the run every outcome, an error included, is in the returned
 * report (`stop`); nothing is thrown, so no hash is lost. Submitting the same bundle again
 * continues where it stopped: transactions already applied are found by their inner hash.
 */
export async function submitSigningBundle(
  bundle: SigningBundle,
  feeSponsor: Signer,
  options: SubmitSigningBundleOptions,
): Promise<BundleReport> {
  if (options?.confirm !== true) {
    throw new DustinError(
      "CONFIRMATION_REQUIRED",
      "submitSigningBundle needs `confirm: true`; nothing was submitted.",
      {
        stage: "config",
        remedy:
          "Show the bundle's transactions to the account holder and pass confirm: true only after they approve them.",
      },
    );
  }
  validateExecuteOptions(options);
  const cap = options.maxBaseFeeStroops ?? DEFAULT_MAX_BASE_FEE;
  if (
    options.baseFeeStroops !== undefined &&
    !(
      Number.isSafeInteger(options.baseFeeStroops) &&
      options.baseFeeStroops >= MIN_BASE_FEE &&
      options.baseFeeStroops <= cap
    )
  ) {
    throw new DustinError(
      "CONFIG_INVALID",
      `Invalid option: baseFeeStroops must be a whole number from ${MIN_BASE_FEE} to the cap of ${cap}; got ${String(options.baseFeeStroops)}.`,
      { stage: "config" },
    );
  }
  if (
    options.maxWaitLedgers !== undefined &&
    !(Number.isSafeInteger(options.maxWaitLedgers) && options.maxWaitLedgers >= 0)
  ) {
    throw new DustinError(
      "CONFIG_INVALID",
      `Invalid option: maxWaitLedgers must be a whole number of at least 0; got ${String(options.maxWaitLedgers)}.`,
      { stage: "config" },
    );
  }
  const checked = parseSigningBundle(bundle);
  const inners = checked.transactions.map((entry) => signedInner(checked.account, entry));
  const sponsorKey = feeSponsor.publicKey();
  if (sponsorKey === checked.account) {
    throw new DustinError(
      "INVALID_ADDRESS",
      "The fee sponsor must be a different account from the one being closed.",
      { stage: "config" },
    );
  }
  if (checked.feeSponsor !== null && checked.feeSponsor !== sponsorKey) {
    throw new DustinError(
      "WRONG_SIGNER",
      `The sponsor signer is ${sponsorKey}, but the bundle names ${checked.feeSponsor} as its fee sponsor.`,
      {
        stage: "config",
        remedy: `Submit with the fee sponsor the bundle names (${checked.feeSponsor}), or export a bundle that names this one.`,
      },
    );
  }
  const config = resolveConfig(options.config);
  const reader = options.reader ?? horizonReader(horizonJson(config.horizonUrl));
  if (!options.submitter) {
    // The fee bumps go to config.horizonUrl: it must prove it serves the testnet first (review
    // finding R6), with the injected pause between its retries.
    await verifyHorizonIsTestnet(
      config.horizonUrl,
      undefined,
      options.sleep ? { sleep: options.sleep } : {},
    );
  } else if (!options.reader) {
    assertTestnetPassphrase(await reader.networkPassphrase());
  }
  const submitter = options.submitter ?? horizonSubmitter(config.horizonUrl);
  const check = await assess(checked, reader, submitter, config.explorerBaseUrl);
  const budget = options.budgetStroops ?? DEFAULT_BUDGET_STROOPS;
  let bid = 0;
  if (check.next !== null) {
    bid = options.baseFeeStroops ?? baseFeeFromFeeStats(await reader.feeStats(), cap);
    const left = checked.transactions.slice(check.next);
    const total = left.reduce((sum, entry) => sum + bid * (entry.operations.length + 1), 0);
    if (total > budget) {
      throw new DustinError(
        "SPONSOR_BUDGET_EXCEEDED",
        `The fee bids for the ${left.length} transaction(s) left total ${total} stroops (${formatStroops(BigInt(total))} XLM) at ${bid} stroops per operation, above the budget of ${budget} stroops (${formatStroops(BigInt(budget))} XLM); nothing was submitted.`,
        {
          stage: "sponsor",
          remedy:
            "Wait for network fees to fall, or lower the bid (with the CLI, --base-fee), then submit again.",
        },
      );
    }
    const [ledger, sponsorAccount] = await Promise.all([
      reader.latestLedger(),
      reader.account(sponsorKey),
    ]);
    const spendable = sponsorAccount
      ? reserveFromHorizon(sponsorAccount, BigInt(ledger.base_reserve_in_stroops)).spendable
      : -1n;
    if (spendable < BigInt(budget)) {
      throw new DustinError(
        "SPONSOR_UNDERFUNDED",
        sponsorAccount
          ? `The fee sponsor ${sponsorKey} can spend ${formatStroops(spendable)} XLM, less than the budget of ${formatStroops(BigInt(budget))} XLM.`
          : `The fee sponsor ${sponsorKey} does not exist.`,
        {
          stage: "sponsor",
          remedy: "Fund the fee sponsor (on testnet, from Friendbot) and submit again.",
        },
      );
    }
  }
  return new BundleRun({
    bundle: checked,
    inners,
    sponsor: new FeeSponsor(feeSponsor, {
      networkPassphrase: checked.networkPassphrase,
      budgetStroops: budget,
      maxBaseFeeStroops: cap,
    }),
    sponsorKey,
    cap,
    bid,
    options,
    config,
    reader,
    submitter,
  }).execute(check);
}

interface RunInput {
  bundle: SigningBundle;
  /** Each bundle transaction with the account's signatures, ready for a fee bump. */
  inners: Transaction[];
  sponsor: FeeSponsor;
  sponsorKey: string;
  cap: number;
  /** The first bid per operation. */
  bid: number;
  options: SubmitSigningBundleOptions;
  config: ResolvedConfig;
  reader: LedgerReader;
  submitter: Submitter;
}

/** A stop's detail and remedy, before the run adds the transactions left out. */
type Stopping = Omit<BundleStop, "notSubmitted">;

/**
 * The account as a run read it. `behind` is set when Horizon still had it below a sequence number
 * the run knows used after `FRESH_ACCOUNT_READS` reads: it answered from an instance behind the
 * ledger (edge cases E3, E4).
 */
interface AccountRead {
  account: HorizonAccount | null;
  behind: { sequence: string; used: bigint } | null;
}

/** One submission of a bundle: its report and what it has done so far. */
class BundleRun {
  private readonly report: BundleReport;
  private readonly sleep: Sleep;
  private readonly now: () => number;
  private readonly failedObservers = new Set<string>();
  private stage: ErrorStage = "submit";
  /** True once this run posted a fee bump. */
  private posted = false;
  private mergeApplied = false;
  /** The highest sequence number of the account Horizon reported to this run (E6 review). */
  private seenSequence = 0n;

  constructor(private readonly input: RunInput) {
    const { bundle, sponsorKey, config, options } = input;
    this.now = options.now ?? (() => Date.now());
    this.sleep = interruptibleSleep(options.sleep ?? timerSleep, options.signal);
    this.report = {
      schemaVersion: 1,
      kind: "dustin-bundle-report",
      network: { passphrase: bundle.networkPassphrase, horizon: config.horizonUrl },
      account: bundle.account,
      destination: bundle.destination,
      feeSponsor: sponsorKey,
      planHash: bundle.planHash,
      bundle: {
        createdAt: bundle.createdAt,
        validUntil: bundle.validUntil,
        maxTime: bundle.maxTime,
        sequenceStart: bundle.sequenceStart,
        innerHashes: bundle.transactions.map((t) => t.hash),
      },
      links: reportLinks(config.explorerBaseUrl, config.horizonUrl, bundle),
      status: "running",
      message: null,
      stop: null,
      startedAt: this.timestamp(),
      finishedAt: null,
      appliedEarlier: [],
      transactions: [],
      recovery: { mergedXlm: null, feesPaidByAccount: "0", feesPaidBySponsorStroops: 0 },
      verification: null,
      warnings: [],
    };
  }

  async execute(check: SigningBundleCheck): Promise<BundleReport> {
    const { bundle } = this.input;
    if (check.accountSequence !== null) this.seenSequence = BigInt(check.accountSequence);
    for (const applied of check.appliedEarlier) this.appliedElsewhere(applied);
    if (this.mergeOf(check.appliedEarlier)) this.mergeApplied = true;
    this.publish();
    try {
      if (check.next !== null) {
        for (let i = check.next; i < bundle.transactions.length; i++) {
          const stop = await this.submitOne(bundle.transactions[i]!, this.input.inners[i]!);
          if (stop) return this.stopped(stop);
        }
      }
      return await this.complete();
    } catch (error) {
      return this.stopped(this.stopFromError(error));
    }
  }

  private mergeOf(applied: readonly AppliedEarlier[]): boolean {
    return applied.some((a) => carriesMerge(this.input.bundle.transactions[a.index]!));
  }

  private timestamp(): string {
    return new Date(this.now()).toISOString();
  }

  private appliedElsewhere(applied: AppliedEarlier): void {
    this.report.appliedEarlier.push(applied);
    this.emit({
      type: "tx:applied-earlier",
      index: applied.index,
      innerHash: applied.innerHash,
      ledger: applied.ledger,
    });
  }

  private publish(): void {
    this.report.recovery.feesPaidBySponsorStroops = this.report.transactions.reduce(
      (sum, t) =>
        t.result === "applied" || t.result === "failed" ? sum + (t.feeChargedStroops ?? 0) : sum,
      0,
    );
    const { onReport } = this.input.options;
    if (onReport) this.observe("onReport", () => onReport(structuredClone(this.report)));
  }

  private emit(event: BundleEvent): void {
    const { onEvent } = this.input.options;
    if (onEvent) this.observe("onEvent", () => onEvent(event));
  }

  /** An observer that throws, or whose promise rejects, becomes a warning, once per callback. */
  private observe(name: "onReport" | "onEvent", call: () => unknown): void {
    const failed = (error: unknown) => {
      if (this.failedObservers.has(name)) return;
      this.failedObservers.add(name);
      this.report.warnings.push(
        `The caller's ${name} callback threw (${error instanceof Error ? error.message : String(error)}); the run went on without it.`,
      );
    };
    try {
      const result = call();
      if (typeof (result as PromiseLike<unknown> | undefined)?.then === "function") {
        void (result as PromiseLike<unknown>).then(undefined, failed);
      }
    } catch (error) {
      failed(error);
    }
  }

  /** The INTERRUPTED stop once the caller's signal is aborted, null before. */
  private interruption(
    where: string,
    txIndex: number,
    entry?: SubmittedTransaction,
  ): Stopping | null {
    const { signal } = this.input.options;
    if (!signal?.aborted) return null;
    const open = entry && entry.result === "unknown" && entry.mayStillApply === true;
    return {
      code: "INTERRUPTED",
      stage: this.stage,
      detail: `The run was interrupted (${abortReason(signal)}) ${where}; nothing was posted after the interruption.${open ? ` The fee bump ${entry.hash} may still apply until a ledger closes after ${new Date(entry.maxTime * 1000).toISOString()}.` : ""}`,
      remedy:
        "Submit the same bundle again to continue: transactions already applied are found by their hash and skipped.",
      txIndex,
      ...(open ? { hash: entry.hash, maxTime: entry.maxTime } : {}),
    };
  }

  private stopFromError(error: unknown): Stopping {
    if (error instanceof DustinError) {
      return {
        code: error.code,
        stage: error.stage,
        detail: error.message,
        remedy: remedyOf(error),
      };
    }
    return {
      code: "UNEXPECTED_ERROR",
      stage: this.stage,
      detail: `unexpected error: ${error instanceof Error ? error.message : String(error)}`,
      remedy:
        "Submit the same bundle again: transactions already applied are found by their hash and skipped. If this keeps happening, report it with this report.",
    };
  }

  private finish(status: BundleReport["status"], stop: BundleStop | null): BundleReport {
    this.report.status = status;
    this.report.stop = stop;
    this.report.message = stop ? stop.detail : null;
    this.report.finishedAt = this.timestamp();
    this.publish();
    const warnings = this.report.warnings.length;
    this.emit({ type: "done", status });
    if (this.report.warnings.length > warnings) this.publish();
    return this.report;
  }

  private stopped(stopping: Stopping): BundleReport {
    // What the stop leaves out: from its transaction on, every one neither applied nor posted in a
    // fee bump that may have reached the ledger (a refused one never did).
    const from = stopping.txIndex ?? 0;
    const reached = new Set([
      ...this.report.appliedEarlier.map((a) => a.index),
      ...this.report.transactions.filter((t) => t.result !== "rejected").map((t) => t.index),
    ]);
    const notSubmitted = this.input.bundle.transactions
      .map((t) => t.index)
      .filter((i) => i >= from && !reached.has(i));
    const stop: BundleStop = {
      ...stopping,
      ...(notSubmitted.length > 0 ? { notSubmitted } : {}),
    };
    if (this.mergeApplied) return this.finish("closed", stop);
    return this.finish(this.posted ? "failed" : "aborted", stop);
  }

  /** Every transaction applied: the account is checked gone when the bundle merged it. */
  private async complete(): Promise<BundleReport> {
    const { bundle, options, reader, config } = this.input;
    const merges = bundle.transactions.some((t) => carriesMerge(t));
    if (!merges) return this.finish("partial", null);
    this.stage = "merge";
    const verification = await verifyClosed(bundle.account, {
      reader,
      config: {
        horizonUrl: config.horizonUrl,
        networkPassphrase: config.networkPassphrase,
        explorerBaseUrl: config.explorerBaseUrl,
      },
      timeoutMs: options.verifyTimeoutMs ?? 30_000,
      ...(options.pollIntervalMs !== undefined ? { intervalMs: options.pollIntervalMs } : {}),
      sleep: this.sleep,
      now: this.now,
    });
    this.report.verification = verification;
    this.emit({ type: "verified", accountExists: verification.accountExists });
    if (!verification.accountExists) return this.finish("closed", null);
    return this.finish("closed", {
      code: "ACCOUNT_STILL_EXISTS",
      stage: "merge",
      detail: `The merge applied, but Horizon still returned the account ${bundle.account} when it was checked (ledger ${verification.ledger}).`,
      remedy: `Look the account up on the explorer (${verification.accountUrl}) in a moment; submitting the bundle again checks it once more and submits nothing.`,
    });
  }

  /**
   * The highest sequence number this run knows used: the account's own as Horizon reported it to
   * the run, the transactions found applied, and the run's fee bumps (`usedSequence`, as the
   * executor counts them).
   */
  private knownUsed(): bigint {
    let most = this.seenSequence;
    for (const applied of this.report.appliedEarlier) {
      if (BigInt(applied.sequence) > most) most = BigInt(applied.sequence);
    }
    const own = usedSequence(this.report.transactions);
    return own > most ? own : most;
  }

  /**
   * The account, read again while Horizon has it behind what this run knows used, as the executor
   * reads it (`readAccountCaughtUp`; edge cases E3, E4). Before, a Horizon behind the run's own
   * transactions made the next one look stale (E6 review).
   */
  private async freshAccount(): Promise<AccountRead> {
    const { reader, bundle, options } = this.input;
    const used = this.knownUsed();
    const account = await readAccountCaughtUp(() => reader.account(bundle.account), used, {
      pollIntervalMs: options.pollIntervalMs ?? 2000,
      sleep: this.sleep,
      ...(options.signal ? { aborted: () => options.signal!.aborted } : {}),
    });
    if (account && BigInt(account.sequence) < used) {
      return { account, behind: { sequence: account.sequence, used } };
    }
    if (account && BigInt(account.sequence) > this.seenSequence) {
      this.seenSequence = BigInt(account.sequence);
    }
    return { account, behind: null };
  }

  /**
   * The stop for a Horizon that stayed behind the run: nothing is decided on its answer. An
   * interrupted run ended the reads early, so it stops as interrupted instead.
   */
  private behindStop(
    entry: SigningBundleTransaction,
    behind: NonNullable<AccountRead["behind"]>,
  ): Stopping {
    const label = `transaction ${entry.index + 1} (${entry.phase})`;
    return (
      this.interruption(
        `while Horizon caught up with the account, before ${label}`,
        entry.index,
      ) ?? {
        code: "HORIZON_UNAVAILABLE",
        stage: this.stage,
        detail: `Horizon still reported the account's sequence number as ${behind.sequence} after ${FRESH_ACCOUNT_READS} reads, behind ${behind.used}, a number this run saw used: it answers from an instance behind the ledger, so ${label} was not submitted.`,
        remedy:
          "Submit the same bundle again in a moment: transactions already applied are found by their hash and skipped.",
        txIndex: entry.index,
      }
    );
  }

  /** A bundle transaction applied in a fee bump of this run: a merge makes the run a close. */
  private landed(entry: SigningBundleTransaction, resultXdr: string): void {
    if (!carriesMerge(entry)) return;
    this.mergeApplied = true;
    const merged = mergeAmountFromResultXdr(resultXdr);
    if (merged !== null) this.report.recovery.mergedXlm = formatStroops(merged);
    this.publish();
  }

  /**
   * A bundle transaction whose sequence number the account has used, looked up by its inner hash
   * (the hash any fee bump around it is found by). Applied in a fee bump of this run, its record is
   * settled from Horizon's, the fee and the merged amount included; applied in another fee bump, it
   * applied elsewhere (E6 review). Included and failed, it stops the run (TRANSACTION_FAILED, with
   * its result codes, and this run's record settled when the fee bump was its own). A lookup that
   * failed, or found nothing, is left to the caller.
   */
  private async lookUpUsed(
    entry: SigningBundleTransaction,
    label: string,
  ): Promise<
    | { kind: "applied" }
    | { kind: "failed"; stop: Stopping }
    | { kind: "missing" }
    | { kind: "error"; detail: string }
  > {
    const lookup = await lookupTransaction(this.input.submitter, entry.hash);
    if (lookup.kind === "missing") return { kind: "missing" };
    if (lookup.kind === "error") return { kind: "error", detail: lookup.detail };
    const found = lookup.record;
    const feeBump = feeBumpHashOf(found);
    const own =
      feeBump === null ? undefined : this.report.transactions.find((t) => t.hash === feeBump);
    if (own) {
      const settled = outcomeFromRecord(own.hash, found);
      recordOutcome(own, settled);
      this.publish();
      if (settled.kind === "applied") {
        this.emit({
          type: "tx:confirmed",
          index: entry.index,
          hash: own.hash,
          ledger: settled.ledger,
          feeChargedStroops: settled.feeChargedStroops,
        });
        this.landed(entry, settled.resultXdr);
        return { kind: "applied" };
      }
      this.emit({
        type: "tx:failed",
        index: entry.index,
        hash: own.hash,
        result: settled.kind,
        detail: own.explanation ?? "",
      });
    } else if (found.successful) {
      this.appliedElsewhere(appliedEarlier(entry, found, this.input.config.explorerBaseUrl));
      if (carriesMerge(entry)) this.mergeApplied = true;
      this.publish();
      return { kind: "applied" };
    }
    const failed = outcomeFromRecord(feeBump ?? entry.hash, found);
    const codes = failed.kind === "failed" ? failed.codes : {};
    return {
      kind: "failed",
      stop: {
        code: "TRANSACTION_FAILED",
        stage: this.stage,
        detail: `${capital(label)} was included in ledger ${found.ledger}${own ? ` in this run's fee bump ${own.hash}` : feeBump !== null ? ` in the fee bump ${feeBump}` : ""} and failed (${failedWords(found, entry.hash)}); none of it applied, so the rest of the bundle, planned on top of it, was not submitted.`,
        remedy: EXPORT_AGAIN,
        txIndex: entry.index,
        ...(feeBump !== null ? { hash: feeBump } : {}),
        ...(Object.keys(codes).length > 0 ? { resultCodes: codes } : {}),
      },
    };
  }

  /** The stop for a lookup by inner hash that failed: nothing is decided without it (E6 review). */
  private lookupStop(entry: SigningBundleTransaction, label: string, detail: string): Stopping {
    return {
      code: "HORIZON_UNAVAILABLE",
      stage: this.stage,
      detail: `The account has used the sequence number of ${label}, but looking the transaction up by its hash (${entry.hash}) failed (${detail}), so whether it applied is not known and nothing more was submitted.`,
      remedy:
        "Submit the same bundle again in a moment: it looks the transaction up again, skips it if it applied and stops if it did not.",
      txIndex: entry.index,
    };
  }

  /**
   * The BUNDLE_STALE stop once the bundle's time bound has passed, or is closer than
   * BUNDLE_EXPIRY_MARGIN_SECONDS, by the ledger's clock (`closeTime`, else the latest ledger's): a
   * fee bump included after it would still be charged, and its transaction would fail. `what` says
   * what was held back. A latest ledger that cannot be read leaves the bound unjudged, so nothing
   * is posted then either (HORIZON_UNAVAILABLE). Null while there is time.
   */
  private async expiryStop(
    entry: SigningBundleTransaction,
    what: string,
    closeTime?: number,
  ): Promise<Stopping | null> {
    const { bundle, reader } = this.input;
    let close = closeTime;
    if (close === undefined) {
      try {
        close = Math.floor(Date.parse((await reader.latestLedger()).closed_at) / 1000);
      } catch (error) {
        const why =
          error instanceof DustinError
            ? `${error.code}: ${error.message}`
            : error instanceof Error
              ? error.message
              : String(error);
        return {
          code: "HORIZON_UNAVAILABLE",
          stage: "submit",
          detail: `The latest ledger could not be read (${why}), so the bundle's time bound could not be judged and ${what}.`,
          remedy:
            "Submit the same bundle again in a moment: transactions already applied are found by their hash and skipped.",
          txIndex: entry.index,
        };
      }
    }
    if (Number.isFinite(close) && bundle.maxTime - close >= BUNDLE_EXPIRY_MARGIN_SECONDS) {
      return null;
    }
    return {
      code: "BUNDLE_STALE",
      stage: "submit",
      detail: `The bundle's time bound (${bundle.validUntil}) has passed, or is too close, by the ledger's clock, so ${what}.`,
      remedy: `Export a new bundle for what is left, sign it and submit that one. ${EXPORT_AGAIN}`,
      txIndex: entry.index,
    };
  }

  /** Submits one bundle transaction; null once it applied, else the stop. */
  private async submitOne(
    entry: SigningBundleTransaction,
    inner: Transaction,
  ): Promise<Stopping | null> {
    const { bundle, reader } = this.input;
    const n = entry.index + 1;
    const label = `transaction ${n} (${entry.phase})`;
    const halted = this.interruption(`before ${label} was submitted`, entry.index);
    if (halted) return halted;
    this.stage = "submit";
    const [read, ledger] = await Promise.all([this.freshAccount(), reader.latestLedger()]);
    if (read.behind) return this.behindStop(entry, read.behind);
    const { account } = read;
    if (!account || BigInt(account.sequence) + 1n !== BigInt(entry.sequence)) {
      // The account moved on without this run: someone may have submitted the same signed
      // transaction in a fee bump of their own, which applies it all the same, or fails it.
      if (account === null || BigInt(account.sequence) >= BigInt(entry.sequence)) {
        const used = await this.lookUpUsed(entry, label);
        if (used.kind === "applied") return null;
        if (used.kind === "failed") return used.stop;
        if (used.kind === "error") return this.lookupStop(entry, label, used.detail);
      }
      return {
        code: account ? "BUNDLE_STALE" : "ACCOUNT_MISSING",
        stage: "submit",
        detail: account
          ? `The account's sequence number is ${account.sequence}, so ${label} (sequence number ${entry.sequence}) can no longer apply: another transaction used the account's sequence numbers while the bundle was submitted.`
          : `The account ${bundle.account} no longer exists, so ${label} was not submitted.`,
        remedy: account
          ? `Stop the other client that uses the account, then: ${EXPORT_AGAIN}`
          : "Look the account up on the explorer to see what closed it.",
        txIndex: entry.index,
      };
    }
    const closeTime = Math.floor(Date.parse(ledger.closed_at) / 1000);
    const expired = await this.expiryStop(entry, `${label} was not submitted`, closeTime);
    if (expired) return expired;
    if (carriesMerge(entry)) {
      const blocked = await this.mergeReady(entry, ledger.sequence, closeTime);
      if (blocked) return blocked;
    }
    return this.feeBumped(entry, inner, label);
  }

  /**
   * The merge's fresh facts before it is submitted (architecture rule R7): the account sponsors
   * nothing, the destination exists and gets a memo when it requires one (SEP-29), leftovers when
   * the merge runs alone, and the sequence guard, waited for within `maxWaitLedgers` and the
   * bundle's time bound (story E3-S4).
   */
  private async mergeReady(
    entry: SigningBundleTransaction,
    ledgerNow: number,
    closeTime: number,
  ): Promise<Stopping | null> {
    const { bundle, reader, options } = this.input;
    this.stage = "merge";
    const mergeOnly = entry.operations.every((t) => t === "accountMerge");
    // The preflight reads the account as submitOne does, waiting out a Horizon behind the run: a
    // read from before the cleanup would show what it removed (E6 review).
    const reads: AccountRead[] = [];
    const check = (knownLedger?: number) =>
      mergePreflight(reader, bundle, {
        mergeOnly,
        readAccount: async () => {
          const read = await this.freshAccount();
          reads.push(read);
          return read.account;
        },
        ...(knownLedger !== undefined ? { knownLedger } : {}),
      });
    const lagged = (): Stopping | null => {
      const behind = reads.at(-1)?.behind;
      return behind ? this.behindStop(entry, behind) : null;
    };
    let preflight = await check(ledgerNow);
    const behindFirst = lagged();
    if (behindFirst) return behindFirst;
    const until = preflight.unblocksAtLedger;
    if (!preflight.ok && until !== undefined) {
      const current = preflight.currentLedger ?? ledgerNow;
      const ahead = until - current;
      const maxWait = options.maxWaitLedgers ?? DEFAULT_MAX_WAIT_LEDGERS;
      const seconds = ahead * SECONDS_PER_LEDGER;
      const guardStop = (detail: string): Stopping => ({
        code: "SEQNUM_TOO_FAR",
        stage: "merge",
        detail: `The merge (transaction ${entry.index + 1}) was not submitted: ${detail}`,
        remedy: `Submit the same bundle again once ledger ${until} has closed (about ${seconds} s), within its time bound (${bundle.validUntil}).`,
        txIndex: entry.index,
      });
      if (ahead > maxWait) {
        return guardStop(
          `the sequence guard holds it until ledger ${until}, ${ahead} ledgers after the latest ledger ${current}, more than the wait allows (maxWaitLedgers ${maxWait}).`,
        );
      }
      if (seconds + BUNDLE_EXPIRY_MARGIN_SECONDS >= bundle.maxTime - closeTime) {
        return guardStop(
          `the sequence guard holds it until ledger ${until}, about ${seconds} s away, and the bundle's time bound comes first.`,
        );
      }
      this.emit({
        type: "wait",
        reason: "sequence",
        state: "start",
        index: entry.index,
        untilLedger: until,
        currentLedger: current,
      });
      const waited = await waitForLedger(reader, until - 1, {
        pollIntervalMs: options.pollIntervalMs ?? 2000,
        limitMs: ledgerWaitLimitMs(until - 1 - current),
        sleep: this.sleep,
        now: this.now,
        knownLedger: current,
        ...(options.signal ? { aborted: () => options.signal!.aborted } : {}),
      });
      if (waited.interrupted) {
        const stop = this.interruption(
          `while the merge waited for the sequence guard (it can land from ledger ${until})`,
          entry.index,
        );
        if (stop) return stop;
      }
      if (!waited.reached) {
        return guardStop(
          `the run waited ${Math.round(waited.waitedMs / 1000)} s for ledger ${until - 1} to close, but Horizon still reported ledger ${waited.ledger}${waited.readError ? ` (${waited.readError})` : ""}.`,
        );
      }
      this.emit({
        type: "wait",
        reason: "sequence",
        state: "end",
        index: entry.index,
        untilLedger: until,
        currentLedger: waited.ledger,
      });
      preflight = await check(waited.ledger);
      const behindAfter = lagged();
      if (behindAfter) return behindAfter;
      if (!preflight.ok && preflight.unblocksAtLedger !== undefined) {
        return guardStop(
          `the account's sequence number moved on while the run waited, so the merge now has to wait until ledger ${preflight.unblocksAtLedger}.`,
        );
      }
    }
    this.emit({
      type: "preflight",
      index: entry.index,
      ok: preflight.ok,
      detail: preflight.detail,
    });
    if (preflight.ok) return null;
    return {
      code: "MERGE_PREFLIGHT_FAILED",
      stage: "merge",
      detail: `Merge preflight failed: ${preflight.detail}. The merge (transaction ${entry.index + 1}) was not submitted.`,
      remedy: `Fix what the preflight names, then submit the same bundle again; if the account changed, ${EXPORT_AGAIN.charAt(0).toLowerCase()}${EXPORT_AGAIN.slice(1)}`,
      txIndex: entry.index,
    };
  }

  /** The sponsor's fee bumps around one signed transaction, posted until it applies or stops. */
  private async feeBumped(
    entry: SigningBundleTransaction,
    inner: Transaction,
    label: string,
  ): Promise<Stopping | null> {
    const { bundle, sponsor, cap, options, config } = this.input;
    const ops = entry.operations.length;
    const maxAttempts = options.maxAttemptsPerTransaction ?? 5;
    let bid = this.input.bid;
    let rebuiltBecause: string | undefined;
    const stop = (
      code: BundleStopCode,
      detail: string,
      remedy: string,
      extra: Partial<BundleStop> = {},
    ): Stopping => ({ code, stage: this.stage, detail, remedy, txIndex: entry.index, ...extra });
    // The highest bid the cap and the budget allow for this sequence number.
    const ceiling = () =>
      Math.min(
        cap,
        Math.floor(sponsor.headroomStroops(bundle.account, entry.sequence) / (ops + 1)),
      );
    for (let attempt = 1; ; attempt++) {
      if (attempt > 1) {
        const halted = this.interruption(`before ${label} was wrapped again`, entry.index);
        if (halted) return halted;
      }
      if (attempt > maxAttempts) {
        return stop(
          "RETRY_LIMIT",
          `${capital(label)} got ${maxAttempts} fee bumps without landing (last: ${rebuiltBecause ?? "unknown"}).`,
          "Submit the same bundle again later; it continues from the ledger.",
        );
      }
      if (ceiling() < bid) {
        return stop(
          "FEE_LIMIT",
          `${capital(label)} needs a bid of ${bid} stroops per operation, but the budget allows at most ${ceiling()} for it; nothing more was signed.`,
          "Wait for network fees to fall, then submit the same bundle again.",
        );
      }
      this.stage = "sponsor";
      this.emit({
        type: "tx:building",
        index: entry.index,
        phase: entry.phase,
        opCount: ops,
        attempt,
      });
      const bump = await sponsor.wrap(inner, bid);
      // The sponsor may take its time to sign (a remote sponsor, a wallet), and the merge may have
      // waited for its ledger: the time bound is judged again right before the post (E6 review).
      const expired = await this.expiryStop(entry, `the fee bump of ${label} was not posted`);
      if (expired) {
        sponsor.release([bump]);
        return expired;
      }
      const unposted = this.interruption(`before the fee bump of ${label} was posted`, entry.index);
      if (unposted) {
        sponsor.release([bump]);
        return unposted;
      }
      const hash = hashHex(bump);
      const record: SubmittedTransaction = {
        index: entry.index,
        phase: entry.phase,
        stepIds: entry.stepIds,
        attempts: 0,
        attempt,
        round: 0,
        sequence: entry.sequence,
        baseFeeStroops: Number(bump.fee) / (ops + 1),
        maxTime: bundle.maxTime,
        ...(rebuiltBecause ? { rebuiltBecause } : {}),
        hash,
        innerHash: entry.hash,
        result: "pending",
        ledger: null,
        feeChargedStroops: null,
        feeAccount: bump.feeSource,
        innerEnvelopeXdr: inner.toXDR(),
        feeBumpEnvelopeXdr: bump.toXDR(),
        explorerUrl: `${config.explorerBaseUrl}/tx/${hash}`,
        horizonUrl: `${config.horizonUrl}/transactions/${hash}`,
      };
      this.report.transactions.push(record);
      this.publish();
      this.emit({
        type: "tx:submitted",
        index: entry.index,
        hash,
        explorerUrl: record.explorerUrl,
        attempt,
      });
      this.stage = "submit";
      const { outcome, expired: repostExpired } = await this.post(record, entry, label);
      recordOutcome(record, outcome);
      this.publish();
      if (outcome.kind === "applied") {
        this.emit({
          type: "tx:confirmed",
          index: entry.index,
          hash,
          ledger: outcome.ledger,
          feeChargedStroops: outcome.feeChargedStroops,
        });
        this.landed(entry, outcome.resultXdr);
        return null;
      }
      this.emit({
        type: "tx:failed",
        index: entry.index,
        hash,
        result: outcome.kind,
        detail: record.explanation ?? "",
      });
      if (repostExpired) return { ...repostExpired, hash };
      if (outcome.kind === "failed") {
        return stop(
          "TRANSACTION_FAILED",
          `${capital(label)} was included in a ledger and failed (${record.explanation ?? "see its result codes"}); the sponsor paid its fee and none of it applied, so the rest of the bundle, planned on top of it, was not submitted.`,
          EXPORT_AGAIN,
          { hash, resultCodes: outcome.codes },
        );
      }
      const interrupted = this.interruption(
        outcome.kind === "unknown"
          ? `while the fee bump ${hash} of ${label} waited for its outcome`
          : `after the fee bump ${hash} of ${label} was refused`,
        entry.index,
        record,
      );
      if (interrupted) return interrupted;
      if (outcome.kind === "unknown") return this.unknownOutcome(entry, record, outcome, label);
      const rejection = rejectionAction(outcome);
      switch (rejection.action) {
        case "backoff":
          return stop(
            "RETRY_LIMIT",
            `Horizon kept answering HTTP 429 for ${label}; nothing was accepted.`,
            "Submit the same bundle again later.",
            { hash },
          );
        case "raise-fee": {
          const raised = Math.min(bid * 2, ceiling());
          if (raised <= bid) {
            return stop(
              "FEE_LIMIT",
              `The network wants more than ${bid} stroops per operation for ${label}, and ${bid >= cap ? `the cap of ${cap} stroops per operation` : "the budget"} allows no more.`,
              "Wait for network fees to fall, then submit the same bundle again.",
              { hash, resultCodes: outcome.codes },
            );
          }
          // The budget counts the largest bid per sequence number, so the higher bid adds only the
          // difference, as for the executor's rebuilds.
          rebuiltBecause = `fee bump ${hash.slice(0, 8)}... was refused with tx_insufficient_fee at ${bid} stroops per operation`;
          bid = raised;
          continue;
        }
        case "rebuild":
          return stop(
            "BUNDLE_STALE",
            `${capital(label)} was refused with tx_too_late: its time bound (${bundle.validUntil}) has passed, and a signed transaction cannot get new time bounds.`,
            EXPORT_AGAIN,
            { hash, resultCodes: outcome.codes },
          );
        case "resequence":
        case "source-missing": {
          // Someone else may have submitted the same signed transaction, which applies it all the
          // same, or fails it: look it up by its inner hash before calling the bundle stale.
          const used = await this.lookUpUsed(entry, label);
          if (used.kind === "applied") return null;
          if (used.kind === "failed") return used.stop;
          if (used.kind === "error") return this.lookupStop(entry, label, used.detail);
          return rejection.action === "resequence"
            ? stop(
                "BUNDLE_STALE",
                `${capital(label)} was refused with tx_bad_seq: another transaction used the account's sequence numbers, so the bundle can no longer apply.`,
                `Stop the other client that uses the account, then: ${EXPORT_AGAIN}`,
                { hash, resultCodes: outcome.codes },
              )
            : stop(
                "ACCOUNT_MISSING",
                `${capital(label)} was refused because the account ${bundle.account} no longer exists (tx_no_source_account).`,
                "Look the account up on the explorer to see what closed it.",
                { hash, resultCodes: outcome.codes },
              );
        }
        case "stop":
          return stop(
            "TRANSACTION_REJECTED",
            `${capital(label)} was refused: ${rejection.reason}`,
            outcome.codes.innerTransaction === "tx_bad_auth"
              ? ACCOUNT_AUTH_CHANGED
              : outcome.codes.transaction === "tx_bad_auth"
                ? SPONSOR_AUTH_UNMET
                : EXPORT_AGAIN,
            { hash, resultCodes: outcome.codes },
          );
      }
    }
  }

  /** A fee bump whose outcome the wait could not settle. */
  private async unknownOutcome(
    entry: SigningBundleTransaction,
    record: SubmittedTransaction,
    outcome: Extract<SubmitOutcome, { kind: "unknown" }>,
    label: string,
  ): Promise<Stopping | null> {
    const { bundle } = this.input;
    if (outcome.sequenceUsed) {
      // Horizon did not find the fee bump, but the account used its number: the inner transaction
      // may have applied in this or another fee bump, which a lookup by inner hash settles. A
      // lookup that fails leaves the outcome unknown, as below.
      const used = await this.lookUpUsed(entry, label);
      if (used.kind === "applied") return null;
      if (used.kind === "failed") return used.stop;
    }
    if (outcome.mayStillApply || outcome.lookupError || outcome.readError || outcome.sequenceUsed) {
      return {
        code: "OUTCOME_UNKNOWN",
        stage: "submit",
        detail: `${capital(label)} (fee bump ${record.hash}) was posted, but its outcome is not known yet: ${record.explanation ?? "it was not found by hash"}`,
        remedy: `Submit the same bundle again in a few minutes: it looks the transaction up by its hash and continues. Until a ledger closes after ${bundle.validUntil} it may still apply.`,
        txIndex: entry.index,
        hash: record.hash,
        maxTime: bundle.maxTime,
      };
    }
    return {
      code: "BUNDLE_STALE",
      stage: "submit",
      detail: `${capital(label)} (fee bump ${record.hash}) was not found after the bundle's time bound (${bundle.validUntil}) passed, so it can never apply.`,
      remedy: EXPORT_AGAIN,
      txIndex: entry.index,
      hash: record.hash,
    };
  }

  /**
   * Posts a fee bump and learns its fate through the submit engine (`submitAndConfirm`), posting
   * the same fee bump again after a 429, with the pause doubled each time, but only while the
   * bundle's time bound allows it (E6 review): otherwise `expired` is the stop, with the 429.
   */
  private async post(
    record: SubmittedTransaction,
    entry: SigningBundleTransaction,
    label: string,
  ): Promise<{ outcome: SubmitOutcome; expired?: Stopping }> {
    const { options, reader, submitter, bundle } = this.input;
    const grace = options.graceSeconds ?? 10;
    const ledgerWait = options.ledgerWaitSeconds ?? 60;
    const retries = options.maxRateLimitRetries ?? 5;
    const backoff = options.backoffMs ?? 1000;
    const aborted = options.signal ? () => options.signal!.aborted : undefined;
    for (let retry = 0; ; retry++) {
      record.attempts += 1;
      this.posted = true;
      this.publish();
      const outcome = await submitAndConfirm(
        submitter,
        { xdr: record.feeBumpEnvelopeXdr, hash: record.hash, maxTime: record.maxTime },
        {
          pollIntervalMs: options.pollIntervalMs ?? 2000,
          graceSeconds: grace,
          ledgerWaitSeconds: ledgerWait,
          maxWaitSeconds: CONFIRM_WINDOW_SECONDS + 2 * (grace + ledgerWait),
          now: () => this.now() / 1000,
          sleep: this.sleep,
          sequenceUsed: async () => {
            const account = await reader.account(bundle.account);
            return account === null || BigInt(account.sequence) >= BigInt(entry.sequence);
          },
          ledgerCloseTime: async () => Date.parse((await reader.latestLedger()).closed_at) / 1000,
          ...(aborted ? { aborted } : {}),
        },
      );
      const limited = outcome.kind === "rejected" && outcome.status === 429;
      if (!limited || retry >= retries || aborted?.()) return { outcome };
      await this.sleep(Math.min(backoff * 2 ** retry, MAX_PAUSE_MS));
      if (aborted?.()) return { outcome };
      const expired = await this.expiryStop(
        entry,
        `the fee bump ${record.hash} of ${label}, refused with HTTP 429, was not posted again`,
      );
      if (expired) return { outcome, expired };
    }
  }
}

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
