import {
  FeeBumpTransaction,
  StrKey,
  type Asset,
  type LiquidityPoolAsset,
  type OperationRecord,
  type Transaction,
} from "@stellar/stellar-sdk";
import type { JsonScalar } from "../errors/dustin-error.js";
import type { AllowedOperationShape, SponsorGuard, SponsorLimits } from "./protocol.js";
import { isSignedBy } from "./signatures.js";

/**
 * The sponsor policy of decision I2-04 (docs/instaward-2/README.md, docs/sponsor-policy.md) as a
 * pure function: `evaluateSponsorPolicy()` reads a parsed envelope, the limits, the time and the
 * bids already counted, and says whether the sponsor may sign, or which guard refuses and why. It
 * holds no state, reads no clock and signs nothing; `createSponsorService()` (src/sponsor/service.ts)
 * adds what needs state or waiting around it: the kill switch (G-06) before it, the counting of
 * bids in the rolling window, the signature and the audit log (G-07) after it.
 */

/** The six operation shapes a close needs, in the order `SponsorInfo.allowedOperations` lists them. */
export const ALLOWED_OPERATION_SHAPES: readonly AllowedOperationShape[] = Object.freeze([
  "cancel-offer",
  "sell-balance-for-xlm",
  "return-or-send-balance",
  "remove-trustline",
  "remove-data-entry",
  "merge-account",
] as const);

/**
 * The bids the sponsor has counted in its rolling window, as they bear on one fee bump. Of all the
 * fee bumps signed for one inner source and sequence number at most one can ever be charged: the
 * inner sequence number is consumed when one of them applies, whatever envelope carries it
 * (https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#application),
 * so every sum counts the largest bid per sequence number, and a rebuild with a higher bid adds only
 * the difference, as `FeeSponsor` counts (src/sponsor/sponsor.ts).
 */
export interface CountedBids {
  /** The largest bid counted for the fee bump's inner source and sequence number; 0 if none. */
  sequenceStroops: number;
  /** All bids counted for the inner source (the closing account): the largest per sequence number, summed. */
  accountStroops: number;
  /** All bids counted for every account, the same way. */
  windowStroops: number;
}

export interface PolicyContext {
  /** The sponsor's account (G...): the fee source of every fee bump it signs. */
  sponsor: string;
  limits: SponsorLimits;
  /** The time of the decision, in milliseconds since the epoch (the expiry rule). */
  nowMs: number;
  counted: CountedBids;
}

/** The guards this function decides; the kill switch and the audit log belong to the service. */
export type PolicyGuard = Exclude<SponsorGuard, "kill-switch" | "audit-log">;

export interface PolicyRefusal {
  ok: false;
  guard: PolicyGuard;
  /** Why, as a clause that follows "The sponsor's policy refuses this fee bump: ". */
  reason: string;
  /** Figures for `DustinError.details`, beside `guard`. */
  details: Record<string, JsonScalar>;
}

export interface PolicyApproval {
  ok: true;
  feeBump: FeeBumpTransaction;
  /** The fee bump's total fee, its bid: what the sponsor pays at most for it. */
  feeStroops: number;
  /** The shape of each inner operation, in order. */
  shapes: AllowedOperationShape[];
  /** After a signature: the bids counted for this account, and for every account, in the window. */
  spentForAccountStroops: number;
  spentInWindowStroops: number;
}

export type PolicyDecision = PolicyApproval | PolicyRefusal;

/**
 * Decides one request, refusing at the first guard that fails, in the order of decision I2-04:
 * G-02 the operation allow-list with the envelope's own shape, G-01 proof of control, G-03 the fee
 * cap, G-04 the per-close budget and G-05 the per-day budget.
 */
export function evaluateSponsorPolicy(
  envelope: Transaction | FeeBumpTransaction,
  context: PolicyContext,
): PolicyDecision {
  const allowed = checkOperationAllowList(envelope, context);
  if (!allowed.ok) return allowed;
  const { feeBump, shapes } = allowed;
  const inner = feeBump.innerTransaction;
  // G-01: the closing account's own key signed the inner transaction, so the request comes from
  // its holder and the envelope is complete: the fee bump's hash covers the inner signatures.
  if (!isSignedBy(inner, inner.source)) {
    return refusal(
      "proof-of-control",
      `the inner transaction carries no valid signature of its source account ${inner.source}, so nothing shows the request comes from the account's holder`,
    );
  }
  const capped = checkFeeCap(feeBump, context.limits);
  if (capped) return capped;
  return checkBudgets(feeBump, shapes, context);
}

/**
 * G-02, the operation allow-list with the envelope's own shape. The envelope must be a fee bump
 * whose fee source is this sponsor, around an inner transaction from a classic account that is not
 * the sponsor, with at least one operation and time bounds it can still apply within, its upper
 * bound inside the budget window; every operation acts for the inner source (no source of its own,
 * or the inner source) and has one of the six shapes of a close (`shapeOf`); a balance leaves only
 * together with the removal of its trustline later in the same transaction, and a merge comes last.
 *
 * The expiry rule is this module's reading of the budgets: a fee bump can be charged until its inner
 * transaction's upper time bound passes, so a bound within one window of the signature keeps every
 * fee the sponsor may pay inside the window that counts it. The rule also refuses a transaction that
 * can never apply: an upper bound that has passed by the sponsor's clock, or a lower bound after the
 * upper one. Such an envelope costs nothing, but its bid would count against both budgets for a whole
 * window, so anyone who reaches the sponsor could fill them with envelopes that can never be charged.
 * Dustin's inner transactions expire 120 s after the latest ledger by default (`timeoutSeconds`, at
 * most 3600).
 */
export function checkOperationAllowList(
  envelope: Transaction | FeeBumpTransaction,
  context: Pick<PolicyContext, "sponsor" | "nowMs"> & {
    limits: Pick<SponsorLimits, "windowSeconds">;
  },
): { ok: true; feeBump: FeeBumpTransaction; shapes: AllowedOperationShape[] } | PolicyRefusal {
  const refuse = (reason: string) => refusal("operation-allow-list", reason);
  if (!(envelope instanceof FeeBumpTransaction)) {
    return refuse(
      "it is a plain transaction, not a fee bump; the sponsor signs only the fee bump around a transaction the closing account signed",
    );
  }
  if (envelope.feeSource !== context.sponsor) {
    return refuse(`its fee source is ${envelope.feeSource}, not this sponsor (${context.sponsor})`);
  }
  const inner = envelope.innerTransaction;
  const source = inner.source;
  if (!StrKey.isValidEd25519PublicKey(source)) {
    return refuse(`the inner transaction's source ${source} is not a classic G... account`);
  }
  if (source === context.sponsor) {
    return refuse(
      "the inner transaction is sourced by the sponsor itself, so the sponsor's signature would authorise its operations",
    );
  }
  const ops = inner.operations;
  if (ops.length === 0) return refuse("the inner transaction has no operation");
  const expiry = expiryProblem(inner, context.nowMs, context.limits.windowSeconds);
  if (expiry) return refuse(expiry);
  const shapes: AllowedOperationShape[] = [];
  for (const [i, op] of ops.entries()) {
    const where = `operation ${i + 1} of ${ops.length} (${op.type})`;
    if (op.source !== undefined && op.source !== source) {
      return refuse(`${where} acts for ${op.source}, not for the inner source ${source}`);
    }
    const shape = shapeOf(op, source);
    if ("reason" in shape) return refuse(`${where} ${shape.reason}`);
    if (shape.shape === "merge-account" && i !== ops.length - 1) {
      return refuse(
        `${where} merges the account before the last operation; a merge can only come last`,
      );
    }
    if (shape.leaves) {
      const asset = shape.leaves;
      const removed = ops
        .slice(i + 1)
        .some(
          (later) =>
            later.type === "changeTrust" && isZero(later.limit) && sameCredit(later.line, asset),
        );
      if (!removed) {
        return refuse(
          `${where} moves the ${assetLabel(asset)} balance out of the account without removing its trustline later in the same transaction; a balance may leave only together with its trustline`,
        );
      }
    }
    shapes.push(shape.shape);
  }
  return { ok: true, feeBump: envelope, shapes };
}

/**
 * The shape of one operation, with the exact parameters Dustin builds (src/tx/operations.ts): an
 * offer is cancelled with amount 0 and its id, a trustline removed with limit 0, a data entry with
 * no value (https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations).
 * A sale is a strict-send path payment of a credit asset for XLM to the account itself; a return or
 * a send is a payment of a credit asset to anyone. Anything else is refused: an XLM payment, an
 * offer that is not a cancellation, a buy offer, options, a new account, a clawback, Soroban.
 */
export function shapeOf(
  op: OperationRecord,
  source: string,
): { shape: AllowedOperationShape; leaves?: Asset } | { reason: string } {
  switch (op.type) {
    case "manageSellOffer":
      return isZero(op.amount) && op.offerId !== "0"
        ? { shape: "cancel-offer" }
        : {
            reason:
              "creates or changes an offer; only the cancellation of an existing offer (amount 0 with its offer id) is allowed",
          };
    case "pathPaymentStrictSend":
      if (op.sendAsset.isNative()) {
        return { reason: "sells XLM; a sale may only sell a credit balance, for XLM" };
      }
      if (!op.destAsset.isNative()) {
        return { reason: "buys an asset other than XLM; a balance may only be sold for XLM" };
      }
      if (op.destination !== source) {
        return {
          reason: `sends the proceeds to ${op.destination}; a sale's XLM must go to the account itself, which the merge then sends on`,
        };
      }
      return { shape: "sell-balance-for-xlm", leaves: op.sendAsset };
    case "payment":
      if (op.asset.isNative()) {
        return { reason: "sends XLM; only the merge moves the account's XLM" };
      }
      return { shape: "return-or-send-balance", leaves: op.asset };
    case "changeTrust":
      return isZero(op.limit)
        ? { shape: "remove-trustline" }
        : { reason: "opens or changes a trustline; only a removal (limit 0) is allowed" };
    case "manageData":
      return op.value === undefined || op.value === null
        ? { shape: "remove-data-entry" }
        : { reason: "sets a data entry; only a removal (no value) is allowed" };
    case "accountMerge":
      return { shape: "merge-account" };
    default:
      return {
        reason:
          "is not one of the six operations of a close (cancel an offer, sell a balance for XLM, return or send a balance, remove a trustline, remove a data entry, merge)",
      };
  }
}

/**
 * G-03: the bid per operation (the fee / (inner operations + 1), the fee-bump fee rule of
 * https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#validity-of-a-fee-bump-transaction)
 * and the total fee stay under the caps. Integer arithmetic: a fee not divisible by the operation
 * count is compared as fee <= cap x (operations + 1).
 */
function checkFeeCap(feeBump: FeeBumpTransaction, limits: SponsorLimits): PolicyRefusal | null {
  const fee = BigInt(feeBump.fee);
  const slots = feeBump.innerTransaction.operations.length + 1;
  if (fee > BigInt(limits.maxBaseFeeStroops) * BigInt(slots)) {
    const each = Number(fee) / slots;
    return refusal(
      "fee-cap",
      `its bid of ${Number.isInteger(each) ? each : each.toFixed(2)} stroops per operation (${fee} stroops for ${slots - 1} operations + 1) is above the cap of ${limits.maxBaseFeeStroops} stroops per operation`,
      { feeStroops: Number(fee), capStroops: limits.maxBaseFeeStroops },
    );
  }
  if (fee > BigInt(limits.maxFeePerTransactionStroops)) {
    return refusal(
      "fee-cap",
      `its total fee of ${fee} stroops is above the cap of ${limits.maxFeePerTransactionStroops} stroops per transaction`,
      { feeStroops: Number(fee), capStroops: limits.maxFeePerTransactionStroops },
    );
  }
  return null;
}

/** G-04 and G-05: the bids counted in the window, with this one, stay within both budgets. */
function checkBudgets(
  feeBump: FeeBumpTransaction,
  shapes: AllowedOperationShape[],
  context: PolicyContext,
): PolicyDecision {
  const { limits, counted } = context;
  const account = feeBump.innerTransaction.source;
  const feeStroops = Number(feeBump.fee);
  const raise = Math.max(0, feeStroops - counted.sequenceStroops);
  const window = windowWords(limits.windowSeconds);
  const forAccount = counted.accountStroops + raise;
  if (forAccount > limits.perCloseBudgetStroops) {
    return refusal(
      "per-close-budget",
      `signing it (bid ${feeStroops} stroops) would bring the bids counted for ${account} in the last ${window} from ${counted.accountStroops} to ${forAccount} stroops, above the per-close budget of ${limits.perCloseBudgetStroops} stroops`,
      {
        bidStroops: feeStroops,
        spentStroops: counted.accountStroops,
        budgetStroops: limits.perCloseBudgetStroops,
      },
    );
  }
  const forWindow = counted.windowStroops + raise;
  if (forWindow > limits.perDayBudgetStroops) {
    return refusal(
      "per-day-budget",
      `signing it (bid ${feeStroops} stroops) would bring the bids counted for all accounts in the last ${window} from ${counted.windowStroops} to ${forWindow} stroops, above the per-day budget of ${limits.perDayBudgetStroops} stroops`,
      {
        bidStroops: feeStroops,
        spentStroops: counted.windowStroops,
        budgetStroops: limits.perDayBudgetStroops,
      },
    );
  }
  return {
    ok: true,
    feeBump,
    feeStroops,
    shapes,
    spentForAccountStroops: forAccount,
    spentInWindowStroops: forWindow,
  };
}

/**
 * How far an inner transaction's upper time bound may lie behind the sponsor's clock before G-02
 * refuses it as one that can never apply: five minutes, for a clock that runs ahead of the
 * network's.
 */
export const EXPIRY_CLOCK_ALLOWANCE_SECONDS = 300;

function expiryProblem(inner: Transaction, nowMs: number, windowSeconds: number): string | null {
  const maxTime = BigInt(inner.timeBounds?.maxTime ?? "0");
  const minTime = BigInt(inner.timeBounds?.minTime ?? "0");
  const window = windowWords(windowSeconds);
  if (maxTime === 0n) {
    return `the inner transaction has no upper time bound, so the fee bump could be charged at any time; the sponsor signs only transactions that expire within its budget window (${window})`;
  }
  const never = `so it can never apply; the sponsor signs only transactions that can still apply, since every bid counts against its budgets for the whole window (${window})`;
  if (minTime > maxTime) {
    return `the inner transaction's lower time bound (${minTime}, ${isoSeconds(minTime)}) is after its upper time bound (${maxTime}, ${isoSeconds(maxTime)}), ${never}`;
  }
  // A bound at or before the sponsor's current second leaves no later ledger to apply it in, but
  // the sponsor's clock may run ahead of the network's: the page's demo sponsor runs on the
  // visitor's clock, and Dustin sets each upper bound from the last ledger's close time plus two
  // minutes. So a bound is dead only once it is EXPIRY_CLOCK_ALLOWANCE_SECONDS behind the clock;
  // the allowance costs little, since an envelope from an account that does not exist can never
  // apply either and no clock can see that (docs/sponsor-policy.md, "Residual risks").
  const now = BigInt(Math.floor(nowMs / 1000));
  if (maxTime + BigInt(EXPIRY_CLOCK_ALLOWANCE_SECONDS) <= now) {
    return `the inner transaction's upper time bound (${maxTime}, ${isoSeconds(maxTime)}) passed at least ${EXPIRY_CLOCK_ALLOWANCE_SECONDS / 60} minutes before the sponsor's clock (${now}, ${isoSeconds(now)}), the allowance for a clock that runs ahead of the network's, ${never}`;
  }
  const latest = now + BigInt(windowSeconds);
  if (maxTime > latest) {
    return `the inner transaction's upper time bound (${maxTime}, ${isoSeconds(maxTime)}) is more than the budget window (${window}) after now; the sponsor signs only transactions that expire within it, so every fee it may pay is counted in a window`;
  }
  return null;
}

/** A trustline amount or offer amount of zero, as the SDK prints it ("0.0000000"). */
function isZero(amount: string): boolean {
  return /^0+(\.0+)?$/.test(amount);
}

function sameCredit(line: Asset | LiquidityPoolAsset, asset: Asset): boolean {
  if (line.getAssetType() === "liquidity_pool_shares") return false;
  const credit = line as Asset;
  return (
    !credit.isNative() &&
    credit.getCode() === asset.getCode() &&
    credit.getIssuer() === asset.getIssuer()
  );
}

function assetLabel(asset: Asset): string {
  return asset.isNative() ? "XLM" : `${asset.getCode()}:${asset.getIssuer()}`;
}

function refusal(
  guard: PolicyGuard,
  reason: string,
  details: Record<string, JsonScalar> = {},
): PolicyRefusal {
  return { ok: false, guard, reason, details };
}

/** "24 hours", "90 minutes" or "45 seconds": the window as the messages name it. */
export function windowWords(seconds: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (seconds % 3600 === 0) return unit(seconds / 3600, "hour");
  if (seconds % 60 === 0) return unit(seconds / 60, "minute");
  return unit(seconds, "second");
}

function isoSeconds(seconds: bigint): string {
  const ms = Number(seconds) * 1000;
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? new Date(ms).toISOString() : "far away";
}
