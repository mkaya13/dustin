import { notImplemented } from "../errors/dustin-error.js";
import type { SponsorAuditRecord, SponsorLimits, SponsorTransport } from "./protocol.js";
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
 */
export function createSponsorService(options: SponsorServiceOptions): SponsorService {
  void options;
  throw notImplemented("createSponsorService", "sponsor");
}
