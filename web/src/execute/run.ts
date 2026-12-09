import {
  DustinError,
  executeClose,
  planClose,
  type ClosePlan,
  type CloseReport,
  type ErrorStage,
  type ExecuteOptions,
  type PlanCloseOptions,
  type Signer,
  type SponsorInfo,
  type SponsorLimits,
} from "@mkaya13/stellar-dustin";
import { xlm } from "../view";
import type { ProgressEvent, SignerEvent } from "./progress";

/**
 * The close itself (story E6-S4), the SDK's `executeClose()` as the CLI runs it, with two
 * differences: the account signs in the reader's wallet (`walletSigner()`), and the fee sponsor is
 * the one the reader connected, whose limits set the run's budget and fee cap. Everything the
 * executor promises holds as it is: a fresh read and plan before anything is signed, a stop when
 * the account changed since the approved plan (`onDrift: "abort"`), the ledger as the source of
 * truth, and the report with every hash.
 */

export interface Sponsorship {
  info: SponsorInfo;
  /** `sponsorSigner()` of the connected sponsor (from `connectSponsor()`). */
  signer: Signer;
}

/** The network's minimum bid per operation, in stroops (CAP-15 counts the fee bump as one more). */
export const MIN_BID_STROOPS = 100;

/**
 * The bid per operation the close may make with this sponsor: its own cap per operation, or less
 * when its cap per transaction is the tighter one. A transaction of 100 operations (the network's
 * most) in a fee bump pays for 101, so a bid above `maxFeePerTransactionStroops / 101` could be
 * refused by the sponsor's fee cap (G-03); this is the figure `connectSponsor()` documents.
 */
export function sponsorFeeCap(limits: SponsorLimits): number {
  return Math.min(limits.maxBaseFeeStroops, Math.floor(limits.maxFeePerTransactionStroops / 101));
}

/** The fee options of a close with this sponsor, the same for the approved plan and the run. */
export interface SponsorFeeLimits {
  /** The most the close bids in all: the sponsor's per-close budget, or what is left of its day. */
  budgetStroops: number;
  /** Which of the two the budget is: the day's remainder only when it is the smaller. */
  budget: "per-close" | "rest-of-day";
  /** The highest bid per operation: `sponsorFeeCap()`. */
  maxBaseFeeStroops: number;
}

/**
 * What a close may bid with this sponsor, as the CLI's `--sponsor-url` reads it
 * (src/cli/remote-sponsor.ts `remoteFeeLimits()`): the bid per operation within its two caps, and
 * the budget within its per-close budget and what is left of its per-day budget. A sponsor whose
 * caps leave less than the network's minimum bid, or whose day budget is spent, cannot pay for
 * any close: it is refused in words before anything is planned with it.
 */
export function sponsorFeeLimits(info: SponsorInfo): SponsorFeeLimits {
  const { limits } = info;
  const maxBaseFeeStroops = sponsorFeeCap(limits);
  if (maxBaseFeeStroops < MIN_BID_STROOPS) {
    const perOperation = limits.maxBaseFeeStroops < MIN_BID_STROOPS;
    throw new DustinError(
      "CONFIG_INVALID",
      perOperation
        ? `The sponsor's cap per operation is ${stroops(limits.maxBaseFeeStroops)}, less than the network's minimum of ${stroops(MIN_BID_STROOPS)} per operation, so it cannot pay for any transaction of a close; nothing was planned with it.`
        : `The sponsor's cap per transaction of ${stroops(limits.maxFeePerTransactionStroops)} allows at most ${stroops(maxBaseFeeStroops)} per operation for a transaction of 100 operations (a fee bump pays for 101), less than the network's minimum of ${stroops(MIN_BID_STROOPS)} per operation; nothing was planned with it.`,
      {
        stage: "sponsor",
        details: {
          sponsorLimit: perOperation ? "maxBaseFeeStroops" : "maxFeePerTransactionStroops",
        },
        remedy: `Choose another sponsor, or start yours with a cap per operation of at least ${stroops(MIN_BID_STROOPS)} (--max-base-fee) and a cap per transaction of at least ${stroops(MIN_BID_STROOPS * 101)} (--max-fee-per-tx).`,
      },
    );
  }
  const dayLeft = limits.perDayBudgetStroops - info.spentInWindowStroops;
  if (dayLeft <= 0) {
    const window = duration(limits.windowSeconds);
    throw new DustinError(
      "SPONSOR_BUDGET_EXCEEDED",
      `The sponsor has spent its budget for the day: ${xlm(info.spentInWindowStroops)} bid for all accounts in the last ${window}, and its budget is ${xlm(limits.perDayBudgetStroops)}; nothing was planned with it.`,
      {
        stage: "sponsor",
        remedy: `The budget frees up as earlier bids leave the sponsor's window of ${window}: connect it again later, or choose another sponsor.`,
      },
    );
  }
  return dayLeft < limits.perCloseBudgetStroops
    ? { budgetStroops: dayLeft, budget: "rest-of-day", maxBaseFeeStroops }
    : { budgetStroops: limits.perCloseBudgetStroops, budget: "per-close", maxBaseFeeStroops };
}

const stroops = (n: number) => `${n.toLocaleString("en-US")} stroops`;

/** A sponsor's window in words: "24 hours", "10 minutes", "90 seconds". */
export function duration(seconds: number): string {
  const unit = (n: number, word: string) =>
    `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
  if (seconds % 3600 === 0) return unit(seconds / 3600, "hour");
  if (seconds % 60 === 0) return unit(seconds / 60, "minute");
  return unit(seconds, "second");
}

/**
 * The plan the reader approves: the plan on the page made again with the connected sponsor as the
 * fee payer and within its limits (`sponsorFeeLimits()`), the same inputs `executeClose()` gives
 * its own fresh plan, so the two compare as they should.
 */
export async function planWithSponsor(
  shown: ClosePlan,
  info: SponsorInfo,
  options: PlanCloseOptions = {},
): Promise<ClosePlan> {
  const limits = sponsorFeeLimits(info);
  return planClose(
    {
      account: shown.account,
      destination: shown.destination,
      feeSponsor: info.sponsor,
      ...(shown.memo ? { memo: shown.memo } : {}),
      ...(shown.ladderOrder === "prefer-destination" ? { preferDestination: true } : {}),
      maxBaseFeeStroops: limits.maxBaseFeeStroops,
      budgetStroops: limits.budgetStroops,
    },
    options,
  );
}

/** What a test may set of the executor: where it reads and submits, and how it waits. */
export type ExecutorSettings = Pick<
  ExecuteOptions,
  "reader" | "submitter" | "sleep" | "now" | "config" | "pollIntervalMs" | "verifyTimeoutMs"
>;

export interface RunOptions {
  /** The approved plan: `planWithSponsor()`'s. */
  plan: ClosePlan;
  /** The account's signer: `walletSigner()` of the connected wallet. */
  account: Signer;
  sponsor: Sponsorship;
  onProgress: (event: ProgressEvent) => void;
  onReport?: (report: CloseReport) => void;
  /**
   * Waited for before each request to the wallet: the panel resolves it on a click for a wallet
   * that opens a window, since a browser opens one only right after a click.
   */
  beforeWalletSignature?: () => Promise<void>;
  /**
   * Stops the run: the executor at its next safe point, and the signers at once. Neither the wallet
   * nor the sponsor is asked once it is aborted, and a signature still awaited is given up.
   */
  signal?: AbortSignal;
  executor?: ExecutorSettings;
}

/** The error of a close stopped from the page before the next signature; nothing more is sent. */
export function stoppedError(stage: ErrorStage = "build"): DustinError {
  return new DustinError(
    "EXECUTION_INTERRUPTED",
    "You stopped the close before the next transaction was signed; nothing more was submitted.",
    { stage },
  );
}

export async function runClose(options: RunOptions): Promise<CloseReport> {
  const say = (event: SignerEvent) => options.onProgress(event);
  const { signal } = options;
  const account = observed(
    options.account,
    {
      before: async () => {
        say({ type: "wallet:asked" });
        await options.beforeWalletSignature?.();
      },
      after: () => say({ type: "wallet:signed" }),
    },
    signal,
    "build",
  );
  const feeSponsor = observed(
    options.sponsor.signer,
    {
      before: () => say({ type: "sponsor:asked" }),
      after: () => say({ type: "sponsor:signed" }),
    },
    signal,
    "sponsor",
  );
  const limits = sponsorFeeLimits(options.sponsor.info);
  return executeClose(
    options.plan,
    { account, feeSponsor },
    {
      ...options.executor,
      confirm: true,
      onDrift: "abort",
      budgetStroops: limits.budgetStroops,
      maxBaseFeeStroops: limits.maxBaseFeeStroops,
      onEvent: options.onProgress,
      ...(options.onReport ? { onReport: options.onReport } : {}),
      ...(signal ? { signal } : {}),
    },
  );
}

/**
 * A signer that says when it is asked and when it has signed; it signs exactly as `inner`. Once
 * `signal` is aborted it asks nothing more: it refuses before `before()` and before `inner.sign()`,
 * and a `before()` or a signature still awaited ends at once (a wallet whose window was closed may
 * never answer), all with `stoppedError()`.
 */
function observed(
  inner: Signer,
  hooks: { before: () => void | Promise<void>; after: () => void },
  signal: AbortSignal | undefined,
  stage: ErrorStage,
): Signer {
  return {
    publicKey: () => inner.publicKey(),
    async sign(tx) {
      if (signal?.aborted) throw stoppedError(stage);
      await untilStopped(Promise.resolve().then(hooks.before), signal, stage);
      if (signal?.aborted) throw stoppedError(stage);
      await untilStopped(Promise.resolve(inner.sign(tx)), signal, stage);
      hooks.after();
    },
  };
}

/** `work`, or `stoppedError()` as soon as `signal` is aborted, whichever comes first. */
function untilStopped<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  stage: ErrorStage,
): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) {
    // The work goes on unobserved: its own failure must not become an unhandled rejection.
    work.catch(() => {});
    return Promise.reject(stoppedError(stage));
  }
  let onAbort = () => {};
  const stopped = new Promise<never>((_, reject) => {
    onAbort = () => reject(stoppedError(stage));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  // The race observes both: a work that fails after the stop is no unhandled rejection.
  return Promise.race([work, stopped]).finally(() => signal.removeEventListener("abort", onAbort));
}
