import { MIN_BASE_FEE } from "../config/fees.js";
import { DustinError } from "../errors/dustin-error.js";
import { MAX_OPERATIONS } from "../plan/grouping.js";
import type { SponsorInfo, SponsorTransport } from "../sponsor/protocol.js";
import { connectSponsor, httpSponsorTransport } from "../sponsor/remote.js";
import {
  createSponsorService,
  type SponsorService,
  type SponsorServiceOptions,
} from "../sponsor/service.js";
import type { Signer } from "../sponsor/signer.js";
import type { AuditLogFs } from "./commands/sponsor.js";

/**
 * How the CLI reaches a sponsor of the second Instaward (story E6-S3): a sponsor URL becomes a
 * transport, a transport is connected, and `dustin sponsor serve` makes its service. The binary
 * uses the library's functions; tests replace them (`CliDeps.sponsor`).
 */
export interface SponsorDeps {
  /** The transport of a sponsor URL; default `httpSponsorTransport(url)`, the global fetch. */
  transport?: (url: string) => SponsorTransport;
  /** Reads the sponsor's info and makes its signer; default `connectSponsor`. */
  connect?: (transport: SponsorTransport) => Promise<{ info: SponsorInfo; signer: Signer }>;
  /** The policy-guarded sponsor of `dustin sponsor serve`; default `createSponsorService`. */
  createService?: (options: SponsorServiceOptions) => SponsorService;
  /**
   * The file operations of the audit log of `dustin sponsor serve` (`openAuditLog`), each one
   * replaced only when given; default node:fs. Tests make a write come up short or fail.
   */
  auditLogFs?: Partial<AuditLogFs>;
}

/** A sponsor reached over HTTP: where, what it said about itself, and its signer. */
export interface RemoteSponsor {
  url: string;
  info: SponsorInfo;
  /** Sends each fee bump to the sponsor and adds its signature (`sponsorSigner`). */
  signer: Signer;
}

/** The transport of a sponsor URL. */
export function sponsorTransport(url: string, deps: SponsorDeps = {}): SponsorTransport {
  return deps.transport ? deps.transport(url) : httpSponsorTransport(url);
}

/**
 * Connects to the sponsor at `url` (`connectSponsor`): refused when it serves another network
 * (MAINNET_REFUSED), is switched off (SPONSOR_DISABLED) or cannot be reached or understood
 * (SPONSOR_UNREACHABLE). Nothing is signed.
 */
export async function connectRemoteSponsor(
  url: string,
  deps: SponsorDeps = {},
): Promise<RemoteSponsor> {
  const transport = sponsorTransport(url, deps);
  const { info, signer } = await (deps.connect ?? connectSponsor)(transport);
  return { url, info, signer };
}

/** The fee options of a run whose fee bumps a remote sponsor signs. */
export interface RemoteFeeLimits {
  /** The most the run bids in all: the sponsor's per-close budget, or what is left of its day. */
  budgetStroops: number;
  /** The highest bid per operation the sponsor signs for the largest transaction; --base-fee if lower. */
  maxBaseFeeStroops: number;
}

/**
 * The executor's fee options from a remote sponsor's published limits (docs/sponsor-policy.md), so
 * that the run never builds a fee bump the policy refuses for its fee: the bid per operation stays
 * within the sponsor's cap and within its fee cap per transaction for a transaction of
 * `largestOpCount` operations (a fee bump bids for its operations plus one, CAP-15), and the run's
 * budget within the sponsor's per-close budget and what is left of its per-day budget. The
 * per-close budget also counts the account's bids of an earlier run, which the info does not show,
 * so the sponsor may still refuse a later fee bump (SPONSOR_POLICY_REFUSED). `baseFee` (--base-fee)
 * may only lower the cap: a higher one is refused (CONFIG_INVALID). A sponsor whose limits leave a
 * cap below the network's minimum bid (100 stroops per operation) for the run's largest transaction
 * is refused too (CONFIG_INVALID), naming the limits its operator must raise: no fee bump of the
 * run could be both valid and within them.
 */
export function remoteFeeLimits(
  remote: Pick<RemoteSponsor, "url" | "info">,
  baseFee: number | undefined,
  largestOpCount: number = MAX_OPERATIONS,
): RemoteFeeLimits {
  const { limits, spentInWindowStroops } = remote.info;
  const cap = Math.min(
    limits.maxBaseFeeStroops,
    Math.floor(limits.maxFeePerTransactionStroops / (largestOpCount + 1)),
  );
  if (cap < MIN_BASE_FEE) {
    const raise: string[] = [];
    if (limits.maxBaseFeeStroops < MIN_BASE_FEE) {
      raise.push(`--max-base-fee to at least ${MIN_BASE_FEE}`);
    }
    const leastFeeBump = (largestOpCount + 1) * MIN_BASE_FEE;
    if (limits.maxFeePerTransactionStroops < leastFeeBump) {
      raise.push(
        `--max-fee-per-tx to at least ${leastFeeBump} (${largestOpCount + 1} × ${MIN_BASE_FEE})`,
      );
    }
    throw new DustinError(
      "CONFIG_INVALID",
      `The sponsor at ${remote.url} cannot pay the network's minimum bid of ${MIN_BASE_FEE} stroops per operation for the run's largest transaction, of ${largestOpCount} operations: its limits (${limits.maxBaseFeeStroops} stroops per operation, ${limits.maxFeePerTransactionStroops} stroops per fee bump, which bids for those operations and itself) allow at most ${cap} stroops per operation; nothing was signed.`,
      {
        stage: "config",
        remedy: `The sponsor's operator must raise ${raise.join(" and ")} (dustin sponsor serve), or use another sponsor.`,
      },
    );
  }
  if (baseFee !== undefined && baseFee > cap) {
    throw new DustinError(
      "CONFIG_INVALID",
      `--base-fee ${baseFee} is above what the sponsor at ${remote.url} signs: at most ${cap} stroops per operation for a transaction of ${largestOpCount} operations (its limits: ${limits.maxBaseFeeStroops} stroops per operation, ${limits.maxFeePerTransactionStroops} stroops per fee bump).`,
      { stage: "config", remedy: `Leave --base-fee out, or give at most ${cap}.` },
    );
  }
  const dayLeft = limits.perDayBudgetStroops - spentInWindowStroops;
  if (dayLeft <= 0) {
    throw new DustinError(
      "SPONSOR_BUDGET_EXCEEDED",
      `The sponsor at ${remote.url} has spent its per-day budget (${limits.perDayBudgetStroops} stroops in a window of ${limits.windowSeconds} s); nothing was signed.`,
      {
        stage: "sponsor",
        remedy: "Wait for earlier bids to leave the sponsor's window, or use another sponsor.",
      },
    );
  }
  return {
    budgetStroops: Math.min(limits.perCloseBudgetStroops, dayLeft),
    maxBaseFeeStroops: Math.min(cap, baseFee ?? cap),
  };
}

/** The sponsor service factory of `dustin sponsor serve`. */
export function sponsorServiceFactory(
  deps: SponsorDeps = {},
): (options: SponsorServiceOptions) => SponsorService {
  return deps.createService ?? createSponsorService;
}
