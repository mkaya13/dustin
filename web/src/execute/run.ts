import {
  executeClose,
  planClose,
  type ClosePlan,
  type CloseReport,
  type ExecuteOptions,
  type PlanCloseOptions,
  type Signer,
  type SponsorInfo,
} from "@mkaya13/stellar-dustin";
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

/**
 * The plan the reader approves: the plan on the page made again with the connected sponsor as the
 * fee payer and within its limits (`budgetStroops` and `maxBaseFeeStroops` from `info.limits`), the
 * same inputs `executeClose()` gives its own fresh plan, so the two compare as they should.
 */
export function planWithSponsor(
  shown: ClosePlan,
  info: SponsorInfo,
  options: PlanCloseOptions = {},
): Promise<ClosePlan> {
  return planClose(
    {
      account: shown.account,
      destination: shown.destination,
      feeSponsor: info.sponsor,
      ...(shown.memo ? { memo: shown.memo } : {}),
      ...(shown.ladderOrder === "prefer-destination" ? { preferDestination: true } : {}),
      maxBaseFeeStroops: info.limits.maxBaseFeeStroops,
      budgetStroops: info.limits.perCloseBudgetStroops,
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
  /** Stops the run at the executor's next safe point. */
  signal?: AbortSignal;
  executor?: ExecutorSettings;
}

export function runClose(options: RunOptions): Promise<CloseReport> {
  const say = (event: SignerEvent) => options.onProgress(event);
  const account = observed(
    options.account,
    async () => {
      say({ type: "wallet:asked" });
      await options.beforeWalletSignature?.();
    },
    () => say({ type: "wallet:signed" }),
  );
  const feeSponsor = observed(
    options.sponsor.signer,
    () => say({ type: "sponsor:asked" }),
    () => say({ type: "sponsor:signed" }),
  );
  const { limits } = options.sponsor.info;
  return executeClose(
    options.plan,
    { account, feeSponsor },
    {
      ...options.executor,
      confirm: true,
      onDrift: "abort",
      budgetStroops: limits.perCloseBudgetStroops,
      maxBaseFeeStroops: limits.maxBaseFeeStroops,
      onEvent: options.onProgress,
      ...(options.onReport ? { onReport: options.onReport } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
}

/** A signer that says when it is asked and when it has signed; it signs exactly as `inner`. */
function observed(inner: Signer, before: () => void | Promise<void>, after: () => void): Signer {
  return {
    publicKey: () => inner.publicKey(),
    async sign(tx) {
      await before();
      await inner.sign(tx);
      after();
    },
  };
}
