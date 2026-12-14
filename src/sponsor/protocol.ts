/**
 * The split signer of the second Instaward (docs/instaward-2/README.md, decisions I2-01 to I2-05):
 * the account being closed signs each inner transaction in its own wallet (SEP-43), and a separate
 * sponsor process signs the fee bump around it under a published policy (docs/sponsor-policy.md).
 * This file holds only the shapes both sides share; it has no runtime code beyond constants, so
 * the browser entry, the CLI's sponsor server and an integrator's backend all read the same words.
 */

/** The version of the sponsor protocol below; `SponsorInfo.protocol` carries it. */
export const SPONSOR_PROTOCOL_VERSION = 1;

/**
 * A wallet as SEP-43 (Standard Web Wallet API Interface) describes its signing method, which is
 * also what every module of the Stellar Wallets Kit implements
 * (https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md). Only
 * `signTransaction` is needed: the page reads the address itself before it asks for signatures.
 * A wallet that fails rejects with, or returns, an error `{ code, message }`; code -4 means the
 * user declined.
 */
export interface Sep43Wallet {
  signTransaction(
    xdr: string,
    opts?: { networkPassphrase?: string; address?: string },
  ): Promise<{ signedTxXdr: string; signerAddress?: string; error?: Sep43Error }>;
}

/** The error shape of SEP-43. */
export interface Sep43Error {
  code: number;
  message: string;
  ext?: string | string[];
}

/** SEP-43's code for "the user declined the request". */
export const SEP43_USER_REJECTED = -4;

/**
 * The guards of the sponsor policy, one row each in the test matrix (docs/test-matrix.md, rows
 * G-01 to G-07). The seventh, the audit log, records every decision; it refuses only when it
 * cannot record one: the sponsor then fails closed, withholds a signature it made and answers
 * SPONSOR_POLICY_REFUSED with the guard "audit-log" (story E6-S2).
 */
export type SponsorGuard =
  | "proof-of-control"
  | "operation-allow-list"
  | "fee-cap"
  | "per-close-budget"
  | "per-day-budget"
  | "kill-switch"
  | "audit-log";

/** The numbers of the policy, in stroops and seconds (docs/sponsor-policy.md). */
export interface SponsorLimits {
  /** The highest fee bid per operation the sponsor signs (the fee bump's fee / (operations + 1)). */
  maxBaseFeeStroops: number;
  /** The highest total fee of one fee-bump envelope: the fee cap per transaction. */
  maxFeePerTransactionStroops: number;
  /** The most the sponsor bids for one closing account within the window. */
  perCloseBudgetStroops: number;
  /** The most the sponsor bids for all accounts together within the window. */
  perDayBudgetStroops: number;
  /** The rolling window of both budgets, in seconds; 86,400 (24 hours). */
  windowSeconds: number;
}

/** The operation shapes a close needs, by name; the policy signs nothing else. */
export type AllowedOperationShape =
  | "cancel-offer"
  | "sell-balance-for-xlm"
  | "return-or-send-balance"
  | "remove-trustline"
  | "remove-data-entry"
  | "merge-account";

/** What `GET /info` answers: who the sponsor is and what it signs. */
export interface SponsorInfo {
  protocol: typeof SPONSOR_PROTOCOL_VERSION;
  /** The sponsor's account (G...), the fee source of every fee bump it signs. */
  sponsor: string;
  networkPassphrase: string;
  /** False while the kill switch is on: every request is refused with SPONSOR_DISABLED. */
  enabled: boolean;
  limits: SponsorLimits;
  allowedOperations: AllowedOperationShape[];
  /** Bids counted in the current window, all accounts together. */
  spentInWindowStroops: number;
}

/** What `POST /sign` takes: a fee bump the client built, its inner transaction already signed. */
export interface SponsorSignRequest {
  feeBumpXdr: string;
}

/** What `POST /sign` answers when the policy lets the fee bump through. */
export interface SponsorSignResult {
  /** The same fee bump with the sponsor's signature added; nothing else changed. */
  signedFeeBumpXdr: string;
  /** Hex hash of the fee bump, as Horizon and the explorer show it. */
  hash: string;
  /** Hex hash of the inner transaction. */
  innerHash: string;
  /** The fee bump's total fee (its bid), what the sponsor pays at most for it. */
  feeStroops: number;
}

/** The body of every refusal over HTTP; the transport turns it back into a DustinError. */
export interface SponsorErrorBody {
  error: {
    code: string;
    message: string;
    guard?: SponsorGuard;
    remedy?: string;
  };
}

/**
 * One line of the audit log: every request the sponsor decided, signed or refused. The log is the
 * sponsor's record of every hash it paid for, or could pay for: a signed fee bump costs its fee
 * only if someone submits it, and at most once per inner sequence number.
 */
export interface SponsorAuditRecord {
  /** ISO 8601 time of the decision. */
  at: string;
  decision: "signed" | "refused";
  /** The guard that refused, or null for a signature. */
  guard: SponsorGuard | null;
  /** The error code of a refusal (SPONSOR_POLICY_REFUSED or SPONSOR_DISABLED), or null. */
  code: string | null;
  reason: string | null;
  sponsor: string;
  /** Hex hash of the fee bump, when the request parsed as one. */
  feeBumpHash: string | null;
  innerHash: string | null;
  /** The closing account: the inner transaction's source. */
  account: string | null;
  sequence: string | null;
  /** The inner operations' types, in order. */
  operations: string[];
  feeStroops: number | null;
  /** After this decision: bids counted for this account, and for all accounts, in the window. */
  spentForAccountStroops: number;
  spentInWindowStroops: number;
}

/**
 * How a client reaches a sponsor: over HTTP (`httpSponsorTransport`), in a worker of the page, or
 * in the same process (a `SponsorService` is itself a transport).
 */
export interface SponsorTransport {
  info(): Promise<SponsorInfo>;
  sign(request: SponsorSignRequest): Promise<SponsorSignResult>;
}
