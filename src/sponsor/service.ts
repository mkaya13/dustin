import {
  FeeBumpTransaction,
  StrKey,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { MIN_BASE_FEE } from "../config/fees.js";
import { TESTNET_PASSPHRASE, assertTestnetPassphrase } from "../config/network.js";
import { DustinError } from "../errors/dustin-error.js";
import { MAX_OPERATIONS } from "../plan/grouping.js";
import { hashHex } from "./fee-bump.js";
import { ALLOWED_OPERATION_SHAPES, evaluateSponsorPolicy, type CountedBids } from "./policy.js";
import {
  SPONSOR_PROTOCOL_VERSION,
  type SponsorAuditRecord,
  type SponsorGuard,
  type SponsorInfo,
  type SponsorLimits,
  type SponsorSignRequest,
  type SponsorSignResult,
  type SponsorTransport,
} from "./protocol.js";
import type { Signer } from "./signer.js";

/** The published defaults of docs/sponsor-policy.md. */
export const DEFAULT_SPONSOR_LIMITS: Readonly<SponsorLimits> = {
  maxBaseFeeStroops: 10_000,
  maxFeePerTransactionStroops: 1_000_000,
  perCloseBudgetStroops: 2_000_000,
  perDayBudgetStroops: 100_000_000,
  windowSeconds: 86_400,
};

export interface SponsorServiceOptions {
  /** The sponsor's own signer: its key never leaves this process. */
  signer: Signer;
  /** Only the testnet passphrase is accepted (the default). */
  networkPassphrase?: string;
  /** Overrides of the defaults; each must be a positive whole number. */
  limits?: Partial<SponsorLimits>;
  /** Checked before every decision; true switches the sponsor off (SPONSOR_DISABLED). */
  killSwitch?: () => boolean | Promise<boolean>;
  /** Receives one record per decision, signed or refused, before the answer goes out. */
  audit?: (record: SponsorAuditRecord) => void | Promise<void>;
  /** Earlier records (an audit log read back) whose signed bids still count in the window. */
  restore?: readonly SponsorAuditRecord[];
  /** Clock in milliseconds; default Date.now. */
  now?: () => number;
}

/** A sponsor that applies the policy before it signs; it is its own in-process transport. */
export interface SponsorService extends SponsorTransport {
  readonly publicKey: string;
}

/**
 * The policy-guarded fee sponsor (decisions I2-03 and I2-04, docs/sponsor-policy.md). `sign()`
 * parses the request as a fee bump and signs it only when every guard passes, in this order: the
 * kill switch (SPONSOR_DISABLED), the operation allow-list with the envelope's own shape (the fee
 * source is this sponsor, the inner source is not, every operation acts for the inner source, each
 * is one of the close shapes, and a balance leaves only together with the removal of its trustline
 * in the same transaction), proof of control (a valid signature of the inner source's key on the
 * inner transaction), the fee cap, the per-close budget and the per-day budget (rolling windows,
 * counted by the largest bid per inner source and sequence number, since only one envelope per
 * sequence number can ever be charged). A refusal is SPONSOR_POLICY_REFUSED with `details.guard`.
 * Every decision goes to `audit` first. Implemented by story E6-S2.
 *
 * The details (docs/stories/6-2-sponsor-policy-service.md):
 * - Construction refuses any network but the testnet (MAINNET_REFUSED), a limit that is not a
 *   positive whole number or limits that do not fit together (`resolveSponsorLimits`), a restored
 *   record it cannot read (CONFIG_INVALID) and a signer without a classic G... key
 *   (INVALID_ADDRESS), all at stage "config".
 * - A request that is not `{ feeBumpXdr: string }` with a transaction envelope in it is refused
 *   with CONFIG_INVALID at stage "sponsor" and audited with the guard null; while the kill switch
 *   is on every request is refused with SPONSOR_DISABLED (`details.guard` "kill-switch"), malformed
 *   or not. A kill switch that throws counts as on, and anything but `false` switches it on.
 * - The policy itself is `evaluateSponsorPolicy()` (src/sponsor/policy.ts), a pure function; the
 *   inner transaction must also expire within the budget window, so every fee a signature may cost
 *   falls in a window that counts it, and must still be able to apply by this service's clock (an
 *   upper time bound not yet reached, a lower bound not after the upper one), so no bid is counted
 *   for an envelope that can never be charged.
 * - Concurrency: the kill switch is the only wait before the decision. After it, every check and
 *   the reservation of the bid happen without awaiting anything, so two requests that arrive
 *   together cannot both pass a budget that fits one; the bid is taken back if the signer throws.
 * - The audit log is awaited before the answer goes out, for a refusal as for a signature. It fails
 *   closed: when `audit` throws, a signature already made is withheld, its bid taken back, and the
 *   request refused with SPONSOR_POLICY_REFUSED and the guard "audit-log"; a refusal becomes that
 *   refusal too, its own reason in the message.
 * - A signer that throws leaves the request refused (audited with the guard null) and its error is
 *   thrown as it is: the sponsor's own key failed, not the client's request.
 * - `restore` counts the signed records of this sponsor; at every decision, and at `info()`, a bid
 *   older than `windowSeconds` leaves the window. Refusals and other sponsors' records are skipped
 *   only when whole: a record whose decision is neither "signed" nor "refused", that names no
 *   sponsor's G... key, or a signature without a valid time, account, sequence number or fee stops
 *   the construction (CONFIG_INVALID, naming the record).
 */
export function createSponsorService(options: SponsorServiceOptions): SponsorService {
  const networkPassphrase = options.networkPassphrase ?? TESTNET_PASSPHRASE;
  assertTestnetPassphrase(networkPassphrase);
  const limits = resolveSponsorLimits(options.limits);
  const signer = options.signer as Partial<Signer> | undefined;
  if (typeof signer?.publicKey !== "function" || typeof signer.sign !== "function") {
    throw new DustinError(
      "CONFIG_INVALID",
      "The sponsor service needs a signer with publicKey() and sign().",
      { stage: "config" },
    );
  }
  const sponsorSigner = options.signer;
  const publicKey = sponsorSigner.publicKey();
  if (typeof publicKey !== "string" || !StrKey.isValidEd25519PublicKey(publicKey)) {
    throw new DustinError("INVALID_ADDRESS", "The sponsor's signer has no classic G... key.", {
      stage: "config",
      remedy: "Give the sponsor service the signer of a funded testnet account (G...).",
    });
  }
  const now = options.now ?? (() => Date.now());
  const window = new BidWindow(limits.windowSeconds * 1000);
  restoreInto(window, options.restore ?? [], publicKey);

  const switchedOff = async (): Promise<boolean> => {
    if (!options.killSwitch) return false;
    try {
      return (await options.killSwitch()) !== false;
    } catch {
      return true;
    }
  };
  const record = async (entry: SponsorAuditRecord): Promise<void> => {
    if (options.audit) await options.audit(entry);
  };

  /** Audits a refusal, then throws it; an audit that fails turns it into the audit-log refusal. */
  async function refuse(
    at: number,
    facts: Facts,
    error: DustinError,
    guard: SponsorGuard | null,
  ): Promise<never> {
    try {
      await record(refusedRecord(at, facts, error.code, guard, error.message));
    } catch (cause) {
      throw auditRefusal(cause, `the request was refused: ${error.message}`);
    }
    throw error;
  }

  function refusedRecord(
    at: number,
    facts: Facts,
    code: string | null,
    guard: SponsorGuard | null,
    reason: string,
  ): SponsorAuditRecord {
    const counted = window.counted(facts.account, facts.sequence);
    return {
      at: new Date(at).toISOString(),
      decision: "refused",
      guard,
      code,
      reason,
      sponsor: publicKey,
      ...facts,
      spentForAccountStroops: counted.accountStroops,
      spentInWindowStroops: counted.windowStroops,
    };
  }

  async function sign(request: SponsorSignRequest): Promise<SponsorSignResult> {
    const parsed = parseRequest(request, networkPassphrase);
    const off = await switchedOff();
    // Nothing is awaited from here until the signer: the checks and the reservation see one state.
    const at = now();
    window.prune(at);
    const facts = factsOf(parsed);
    if (off) {
      return refuse(
        at,
        facts,
        new DustinError(
          "SPONSOR_DISABLED",
          "The sponsor is switched off (its kill switch is on); nothing was signed.",
          { stage: "sponsor", details: { guard: "kill-switch" } },
        ),
        "kill-switch",
      );
    }
    if (parsed.kind === "invalid") {
      return refuse(
        at,
        facts,
        new DustinError("CONFIG_INVALID", `${parsed.reason}; nothing was signed.`, {
          stage: "sponsor",
          remedy:
            'Send { "feeBumpXdr": "<base64 fee bump envelope>" }, the fee bump built around a transaction the closing account signed (docs/sponsor-policy.md).',
          ...(parsed.cause !== undefined ? { cause: parsed.cause } : {}),
        }),
        null,
      );
    }
    const decision = evaluateSponsorPolicy(parsed.envelope, {
      sponsor: publicKey,
      limits,
      nowMs: at,
      counted: window.counted(facts.account, facts.sequence),
    });
    if (!decision.ok) {
      return refuse(
        at,
        facts,
        new DustinError(
          "SPONSOR_POLICY_REFUSED",
          `The sponsor's policy refuses this fee bump (${decision.guard}): ${decision.reason}.`,
          { stage: "sponsor", details: { guard: decision.guard, ...decision.details } },
        ),
        decision.guard,
      );
    }
    const { feeBump, feeStroops } = decision;
    const inner = feeBump.innerTransaction;
    const bid = window.reserve(inner.source, inner.sequence, feeStroops, at);
    try {
      await sponsorSigner.sign(feeBump);
    } catch (error) {
      window.takeBack(bid);
      const code = error instanceof DustinError ? error.code : null;
      const why = error instanceof Error ? error.message : String(error);
      try {
        await record(refusedRecord(at, facts, code, null, `The sponsor's signer failed: ${why}`));
      } catch (cause) {
        throw auditRefusal(cause, `the sponsor's signer failed: ${why}`);
      }
      throw error;
    }
    const signed: SponsorAuditRecord = {
      at: new Date(at).toISOString(),
      decision: "signed",
      guard: null,
      code: null,
      reason: null,
      sponsor: publicKey,
      ...facts,
      spentForAccountStroops: decision.spentForAccountStroops,
      spentInWindowStroops: decision.spentInWindowStroops,
    };
    try {
      await record(signed);
    } catch (cause) {
      // Fail closed (G-07): a signature the log cannot hold is never handed out.
      window.takeBack(bid);
      throw auditRefusal(cause, "its signature was withheld");
    }
    return {
      signedFeeBumpXdr: feeBump.toXDR(),
      hash: hashHex(feeBump),
      innerHash: hashHex(inner),
      feeStroops,
    };
  }

  async function info(): Promise<SponsorInfo> {
    const enabled = !(await switchedOff());
    window.prune(now());
    return {
      protocol: SPONSOR_PROTOCOL_VERSION,
      sponsor: publicKey,
      networkPassphrase,
      enabled,
      limits: { ...limits },
      allowedOperations: [...ALLOWED_OPERATION_SHAPES],
      spentInWindowStroops: window.total,
    };
  }

  return { publicKey, info, sign };
}

/** What a request turned out to be: a parsed envelope, or not a request at all. */
type Parsed =
  | { kind: "envelope"; envelope: Transaction | FeeBumpTransaction }
  | { kind: "invalid"; reason: string; cause?: unknown };

function parseRequest(request: unknown, networkPassphrase: string): Parsed {
  const xdrText =
    typeof request === "object" && request !== null
      ? (request as Partial<SponsorSignRequest>).feeBumpXdr
      : undefined;
  if (typeof xdrText !== "string" || xdrText.trim() === "") {
    return {
      kind: "invalid",
      reason: "The request is not a sponsor request: it has no feeBumpXdr string",
    };
  }
  try {
    return { kind: "envelope", envelope: TransactionBuilder.fromXDR(xdrText, networkPassphrase) };
  } catch (cause) {
    return {
      kind: "invalid",
      reason: "The request's feeBumpXdr is not a transaction envelope",
      cause,
    };
  }
}

/** The fields of an audit record that describe the request itself. */
type Facts = Pick<
  SponsorAuditRecord,
  "feeBumpHash" | "innerHash" | "account" | "sequence" | "operations" | "feeStroops"
>;

function factsOf(parsed: Parsed): Facts {
  if (parsed.kind === "invalid") {
    return {
      feeBumpHash: null,
      innerHash: null,
      account: null,
      sequence: null,
      operations: [],
      feeStroops: null,
    };
  }
  const { envelope } = parsed;
  // A plain transaction is described as the inner transaction it would have been.
  const inner = envelope instanceof FeeBumpTransaction ? envelope.innerTransaction : envelope;
  return {
    feeBumpHash: envelope instanceof FeeBumpTransaction ? hashHex(envelope) : null,
    innerHash: hashHex(inner),
    account: inner.source,
    sequence: inner.sequence,
    operations: inner.operations.map((op) => op.type),
    feeStroops: envelope instanceof FeeBumpTransaction ? Number(envelope.fee) : null,
  };
}

function auditRefusal(cause: unknown, outcome: string): DustinError {
  const why = cause instanceof Error ? cause.message : String(cause);
  return new DustinError(
    "SPONSOR_POLICY_REFUSED",
    `The sponsor's audit log could not record its decision (${why}), so it refuses the request: ${outcome}.`,
    {
      stage: "sponsor",
      details: { guard: "audit-log" },
      remedy:
        "The sponsor's operator must make its audit log writable again (docs/sponsor-policy.md); the sponsor signs nothing it cannot record. Try again later.",
      cause,
    },
  );
}

const LIMIT_NAMES: ReadonlyArray<keyof SponsorLimits> = [
  "maxBaseFeeStroops",
  "maxFeePerTransactionStroops",
  "perCloseBudgetStroops",
  "perDayBudgetStroops",
  "windowSeconds",
];

/** How a message names each limit: the service's options; `dustin sponsor serve` names its flags. */
export type SponsorLimitNames = Readonly<Record<keyof SponsorLimits, string>>;

const OPTION_NAMES: SponsorLimitNames = {
  maxBaseFeeStroops: "maxBaseFeeStroops",
  maxFeePerTransactionStroops: "maxFeePerTransactionStroops",
  perCloseBudgetStroops: "perCloseBudgetStroops",
  perDayBudgetStroops: "perDayBudgetStroops",
  windowSeconds: "windowSeconds",
};

/**
 * The limits of a sponsor: the defaults with `overrides`, each a positive whole number, and checked
 * against each other, since a sponsor whose limits do not fit would refuse what it was started for:
 * the cap per operation is at least the network's minimum bid (100 stroops), the cap per fee bump at
 * least the least a fee bump bids (200: one operation and the fee bump itself, 100 each), and the
 * per-close budget is not above the per-day budget. Anything else is CONFIG_INVALID, the limit named
 * as `names` says.
 */
export function resolveSponsorLimits(
  overrides: Partial<SponsorLimits> | undefined,
  names: SponsorLimitNames = OPTION_NAMES,
): SponsorLimits {
  const limits: SponsorLimits = { ...DEFAULT_SPONSOR_LIMITS };
  for (const name of LIMIT_NAMES) {
    const value = overrides?.[name];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new DustinError(
        "CONFIG_INVALID",
        `The sponsor limit ${names[name]} must be a positive whole number; got ${String(value)}.`,
        {
          stage: "config",
          remedy: "Leave the limit out for its default (docs/sponsor-policy.md).",
        },
      );
    }
    limits[name] = value;
  }
  // The value of a limit as a message shows it, marked when it is the default.
  const shown = (name: keyof SponsorLimits) =>
    `${names[name]} (${limits[name]} stroops${overrides?.[name] === undefined ? ", its default" : ""})`;
  const unfit = (message: string, remedy: string) =>
    new DustinError("CONFIG_INVALID", message, { stage: "config", remedy });
  if (limits.maxBaseFeeStroops < MIN_BASE_FEE) {
    throw unfit(
      `The sponsor limit ${shown("maxBaseFeeStroops")} is below ${MIN_BASE_FEE} stroops, the network's minimum bid per operation, so the sponsor would refuse every fee bump.`,
      `Give ${names.maxBaseFeeStroops} at least ${MIN_BASE_FEE}, or leave it out for its default (docs/sponsor-policy.md).`,
    );
  }
  const leastFeeBump = 2 * MIN_BASE_FEE;
  if (limits.maxFeePerTransactionStroops < leastFeeBump) {
    throw unfit(
      `The sponsor limit ${shown("maxFeePerTransactionStroops")} is below ${leastFeeBump} stroops, the least a fee bump bids (${MIN_BASE_FEE} for its one operation and ${MIN_BASE_FEE} for the fee bump itself), so the sponsor would refuse every fee bump.`,
      `Give ${names.maxFeePerTransactionStroops} at least ${leastFeeBump}, or leave it out for its default (docs/sponsor-policy.md); a transaction of ${MAX_OPERATIONS} operations needs ${(MAX_OPERATIONS + 1) * MIN_BASE_FEE} at the minimum bid.`,
    );
  }
  if (limits.perCloseBudgetStroops > limits.perDayBudgetStroops) {
    throw unfit(
      `The sponsor limit ${shown("perCloseBudgetStroops")} is above ${shown("perDayBudgetStroops")}: no close can spend more than every close together.`,
      `Lower ${names.perCloseBudgetStroops} or raise ${names.perDayBudgetStroops} (docs/sponsor-policy.md).`,
    );
  }
  return limits;
}

/**
 * What is wrong with a record read back for `restore`, or null for a record as this service writes
 * it: an object whose decision is "signed" or "refused" and whose sponsor is a G... key, and for a
 * signature, a valid time, account, sequence number and fee. Any other record may be a signature
 * whose bid still counts, so it is never skipped: the service does not start (CONFIG_INVALID).
 */
export function auditRecordProblem(entry: unknown): string | null {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
    return "is not a JSON record";
  }
  const r = entry as Partial<Record<keyof SponsorAuditRecord, unknown>>;
  if (r.decision !== "signed" && r.decision !== "refused") {
    return 'has a decision that is neither "signed" nor "refused"';
  }
  if (typeof r.sponsor !== "string" || !StrKey.isValidEd25519PublicKey(r.sponsor)) {
    return "names no sponsor's G... key";
  }
  if (r.decision === "refused") return null;
  const { at, account, sequence, feeStroops } = r;
  if (
    typeof at !== "string" ||
    !Number.isFinite(Date.parse(at)) ||
    typeof account !== "string" ||
    !StrKey.isValidEd25519PublicKey(account) ||
    typeof sequence !== "string" ||
    !/^\d+$/.test(sequence) ||
    typeof feeStroops !== "number" ||
    !Number.isSafeInteger(feeStroops) ||
    feeStroops <= 0
  ) {
    return "is a signature without a valid time, account, sequence number or fee";
  }
  return null;
}

/**
 * Counts the signed records of this sponsor; refusals and other sponsors' records cost nothing and
 * are skipped, but only when whole (`auditRecordProblem`): any other record stops the start.
 */
function restoreInto(
  window: BidWindow,
  records: readonly SponsorAuditRecord[],
  sponsor: string,
): void {
  if (!Array.isArray(records)) {
    throw new DustinError("CONFIG_INVALID", "The restored audit records must be an array.", {
      stage: "config",
    });
  }
  records.forEach((entry: unknown, i) => {
    const problem = auditRecordProblem(entry);
    if (problem !== null) {
      throw new DustinError(
        "CONFIG_INVALID",
        `Restored audit record ${i + 1} ${problem}, so the sponsor cannot tell what it already spent.`,
        {
          stage: "config",
          remedy:
            "Restore the records exactly as the audit log wrote them; a damaged line must be fixed, not dropped, or its bid would leave the budget.",
        },
      );
    }
    const r = entry as SponsorAuditRecord;
    if (r.decision !== "signed" || r.sponsor !== sponsor) return;
    window.reserve(r.account!, r.sequence!, r.feeStroops!, Date.parse(r.at));
  });
}

/** One bid counted in the window; an object, so that a take-back removes exactly this one. */
interface Bid {
  readonly account: string;
  readonly key: string;
  readonly stroops: number;
  readonly at: number;
}

/**
 * The bids of the rolling window. Each sum counts the largest bid per inner source and sequence
 * number (`CountedBids`, src/sponsor/policy.ts); `prune` drops the bids older than the window.
 */
class BidWindow {
  /** In the order of their time. */
  private readonly bids: Bid[] = [];
  private readonly byKey = new Map<string, Set<Bid>>();
  private readonly byAccount = new Map<string, number>();
  private sum = 0;

  constructor(private readonly spanMs: number) {}

  get total(): number {
    return this.sum;
  }

  counted(account: string | null, sequence: string | null): CountedBids {
    return {
      sequenceStroops:
        account === null || sequence === null ? 0 : this.largest(`${account}:${sequence}`),
      accountStroops: account === null ? 0 : (this.byAccount.get(account) ?? 0),
      windowStroops: this.sum,
    };
  }

  /** Bids count while they are younger than the window. */
  prune(nowMs: number): void {
    while (this.bids.length > 0 && nowMs - this.bids[0]!.at >= this.spanMs) {
      this.remove(this.bids[0]!);
    }
  }

  reserve(account: string, sequence: string, stroops: number, at: number): Bid {
    const bid: Bid = { account, key: `${account}:${sequence}`, stroops, at };
    let i = this.bids.length;
    while (i > 0 && this.bids[i - 1]!.at > at) i--;
    this.bids.splice(i, 0, bid);
    const before = this.largest(bid.key);
    const set = this.byKey.get(bid.key) ?? new Set<Bid>();
    set.add(bid);
    this.byKey.set(bid.key, set);
    this.shift(account, this.largest(bid.key) - before);
    return bid;
  }

  /** Takes back a bid that was never handed out (the signer or the audit failed). */
  takeBack(bid: Bid): void {
    this.remove(bid);
  }

  private remove(bid: Bid): void {
    const at = this.bids.indexOf(bid);
    if (at < 0) return;
    this.bids.splice(at, 1);
    const set = this.byKey.get(bid.key);
    if (!set) return;
    const before = this.largest(bid.key);
    set.delete(bid);
    if (set.size === 0) this.byKey.delete(bid.key);
    this.shift(bid.account, this.largest(bid.key) - before);
  }

  private shift(account: string, delta: number): void {
    if (delta === 0) return;
    this.sum += delta;
    const next = (this.byAccount.get(account) ?? 0) + delta;
    if (next === 0) this.byAccount.delete(account);
    else this.byAccount.set(account, next);
  }

  private largest(key: string): number {
    let most = 0;
    for (const bid of this.byKey.get(key) ?? []) most = Math.max(most, bid.stroops);
    return most;
  }
}
