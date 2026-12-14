import type { ErrorStage, DustinErrorCode } from "../errors/dustin-error.js";
import type { CloseEvent } from "../execute/events.js";
import type { AccountLinks, CloseStatus, SubmittedTransaction } from "../execute/report.js";
import type { ResultCodes } from "../execute/result-codes.js";
import type { PlanStatus, TransactionPhase } from "../plan/model.js";

/**
 * The unsigned-XDR export of the second Instaward (docs/instaward-2/README.md, decision I2-08):
 * `exportSigningBundle()` writes the plan's inner transactions, unsigned, for any signer that reads
 * XDR (a hardware wallet's tool, the Stellar Lab, the Stellar CLI); the signer puts each signed
 * transaction back into the bundle; `submitSigningBundle()` checks every signed transaction against
 * the bundle and the account's current state, wraps each in the sponsor's fee bump and submits them
 * in order. This file holds the shapes and the constants only.
 */

/** The `format` of every signing bundle. */
export const SIGNING_BUNDLE_FORMAT = "dustin-signing-bundle";

/** The version of the bundle shape below; another version is refused (BUNDLE_INVALID). */
export const SIGNING_BUNDLE_VERSION = 1;

/** How long the transactions of a bundle stay valid by default: one hour of ledger time. */
export const DEFAULT_BUNDLE_VALID_FOR_SECONDS = 3600;

/** The longest validity a bundle may ask for: 24 hours of ledger time. */
export const MAX_BUNDLE_VALID_FOR_SECONDS = 86_400;

/** The shortest validity a bundle may ask for: one minute, time enough to sign elsewhere. */
export const MIN_BUNDLE_VALID_FOR_SECONDS = 60;

/**
 * Seconds before its time bound in which a transaction is no longer submitted: about two ledgers.
 * A fee bump included in a ledger that closes after the inner time bound fails there, and the
 * sponsor pays its fee (`tx_too_late` at apply time), so a transaction this close to its bound is
 * treated as expired (BUNDLE_STALE).
 */
export const BUNDLE_EXPIRY_MARGIN_SECONDS = 10;

/** One transaction of a bundle, in the order it must be submitted. */
export interface SigningBundleTransaction {
  /** Its position in `transactions`, from 0; also its index in the plan. */
  index: number;
  phase: TransactionPhase;
  /** The plan steps it carries out. */
  stepIds: string[];
  /** The type of each operation, in order: manageSellOffer, changeTrust, accountMerge, ... */
  operations: string[];
  /** The inner transaction's sequence number: `sequenceStart` + `index`. */
  sequence: string;
  /**
   * Hex hash of the inner transaction on the testnet: what the account's key signs, and what
   * Horizon finds the transaction by once it applied, inside whatever fee bump carried it.
   */
  hash: string;
  /** The unsigned inner transaction (TransactionEnvelope XDR, base64): fee 0, time bounds set. */
  xdr: string;
  /**
   * Added by the signer: the same transaction with the account's signature (base64 envelope XDR).
   * Nothing else may change; a transaction with another hash is refused (BUNDLE_INVALID).
   */
  signedXdr?: string;
}

/**
 * A signing bundle: JSON, safe to share (public keys, hashes and unsigned or signed transactions;
 * never a secret). Every transaction is sourced by `account`, has fee 0 (only ever submitted inside
 * a fee bump that pays the whole fee, CAP-15) and the upper time bound `maxTime`.
 */
export interface SigningBundle {
  format: typeof SIGNING_BUNDLE_FORMAT;
  version: typeof SIGNING_BUNDLE_VERSION;
  /** Only the testnet passphrase is accepted. */
  networkPassphrase: string;
  /** The closing account: the source of every transaction, whose key signs each one. */
  account: string;
  /** Where the merge sends the account's XLM (G... or M...). */
  destination: string;
  /** The memo of every transaction (SEP-29), or null. */
  memo: string | null;
  /** The fee sponsor the plan named, or null when any sponsor may pay. */
  feeSponsor: string | null;
  /** The plan the transactions come from. */
  planHash: string;
  /** The plan's status: a bundle of a plan that is not `closable` has no merge. */
  planStatus: PlanStatus;
  /** When the bundle was made (local clock). */
  createdAt: string;
  /** `maxTime` as an ISO date: no transaction applies in a ledger that closes later. */
  validUntil: string;
  /** The upper time bound of every transaction, in Unix seconds of ledger time. */
  maxTime: number;
  /** The sequence number of the first transaction; the account's own is one lower at export. */
  sequenceStart: string;
  /** How to sign the bundle, for a person who opens the file. */
  instructions?: string;
  transactions: SigningBundleTransaction[];
}

/** A transaction of the bundle that the ledger already has, found by its inner hash. */
export interface AppliedEarlier {
  index: number;
  phase: TransactionPhase;
  sequence: string;
  innerHash: string;
  ledger: number;
  /** The fee bump that carried it, when Horizon's record names one. */
  hash: string | null;
  /**
   * The account that paid its fee, when Horizon's record names one (`fee_account`): the sponsor
   * of the fee bump that carried it, whoever submitted it.
   */
  feeAccount: string | null;
  /** The transaction on the explorer, by the hash Horizon's record carries. */
  explorerUrl: string;
}

/**
 * What submitting the bundle would do now, from the ledger (`checkSigningBundle`): the transactions
 * already applied, and the first one to submit.
 */
export interface SigningBundleCheck {
  /** The latest ledger Horizon reported, and its close time. */
  ledger: { sequence: number; closedAt: string };
  /** The account's sequence number, or null when Horizon has no such account. */
  accountSequence: string | null;
  /** Transactions of the bundle already on the ledger, in order. */
  appliedEarlier: AppliedEarlier[];
  /** The index of the first transaction to submit, or null when every one has applied. */
  next: number | null;
  /** Seconds of ledger time left before the bundle's time bound (negative once it passed). */
  secondsLeft: number;
}

/**
 * Why a submission stopped. The code is a stop of the bundle run, or the code of the DustinError
 * that stopped it (a sponsor that refused, a Horizon that could not be read, BUNDLE_STALE for a
 * bundle that expired while it ran).
 */
export type BundleStopCode =
  /** A transaction was included and failed: its fee was charged and none of it applied. */
  | "TRANSACTION_FAILED"
  /** Horizon refused a transaction before inclusion for a reason no retry can fix. */
  | "TRANSACTION_REJECTED"
  /** A fee bump's fate is not known yet: it may still apply until a ledger closes past its bound. */
  | "OUTCOME_UNKNOWN"
  /** The network wanted a higher bid than the fee cap or the close budget allows. */
  | "FEE_LIMIT"
  /** Horizon kept answering 429, or a transaction needed more fee bumps than allowed. */
  | "RETRY_LIMIT"
  | "MERGE_PREFLIGHT_FAILED"
  /** The merge could not land within the wait the bundle allows (ACCOUNT_MERGE_SEQNUM_TOO_FAR). */
  | "SEQNUM_TOO_FAR"
  | "ACCOUNT_MISSING"
  /** The merge applied, but Horizon still returned the account at the final check. */
  | "ACCOUNT_STILL_EXISTS"
  | "INTERRUPTED"
  | "UNEXPECTED_ERROR"
  | DustinErrorCode;

export interface BundleStop {
  code: BundleStopCode;
  stage: ErrorStage;
  detail: string;
  /** What to do next. */
  remedy: string;
  /** The bundle transaction the stop concerns. */
  txIndex?: number;
  /** The fee bump the stop concerns. */
  hash?: string;
  resultCodes?: ResultCodes;
  /** For OUTCOME_UNKNOWN: the time bound (Unix seconds) after which the fee bump cannot apply. */
  maxTime?: number;
  /** Bundle transactions not submitted because of the stop, by index. */
  notSubmitted?: number[];
}

/**
 * The report of one `submitSigningBundle()` run: safe to publish (public keys, hashes and
 * envelopes; never a secret). `status` uses the words of a close report: `closed` once the bundle's
 * merge applied (in this run or an earlier one; `verification` says whether Horizon still has the
 * account), `partial` when every transaction of a bundle without a merge applied, `aborted` when the
 * run stopped before it posted anything, and `failed` when it stopped after a post. `running`
 * appears only in the copies published while the run goes on.
 */
export interface BundleReport {
  schemaVersion: 1;
  kind: "dustin-bundle-report";
  network: { passphrase: string; horizon: string };
  account: string;
  destination: string;
  /** The account that signed the fee bumps of this run and paid their fees. */
  feeSponsor: string;
  planHash: string;
  bundle: {
    createdAt: string;
    validUntil: string;
    maxTime: number;
    sequenceStart: string;
    /** The inner hash of every bundle transaction, in order. */
    innerHashes: string[];
  };
  links: { account: AccountLinks; destination: AccountLinks };
  status: CloseStatus;
  message: string | null;
  stop: BundleStop | null;
  startedAt: string;
  finishedAt: string | null;
  /** Bundle transactions the ledger already had before this run posted anything. */
  appliedEarlier: AppliedEarlier[];
  /**
   * Every fee bump this run posted, in order (a higher bid after `tx_insufficient_fee` is a new fee
   * bump around the same signed inner transaction). `index` is the bundle transaction's.
   */
  transactions: SubmittedTransaction[];
  recovery: {
    /** The merged balance read from the merge result of this run; null if none applied here. */
    mergedXlm: string | null;
    feesPaidByAccount: "0";
    /** Fees charged to the sponsor by every fee bump of this run that was included. */
    feesPaidBySponsorStroops: number;
  };
  verification: {
    accountExists: boolean;
    horizonStatus: 200 | 404;
    checkedAt: string;
    accountUrl: string;
    ledger: number;
  } | null;
  warnings: string[];
}

/** Progress of a bundle submission; the shapes of a close's events where they mean the same. */
export type BundleEvent =
  | { type: "tx:applied-earlier"; index: number; innerHash: string; ledger: number }
  | Extract<
      CloseEvent,
      {
        type:
          | "preflight"
          | "wait"
          | "tx:building"
          | "tx:submitted"
          | "tx:confirmed"
          | "tx:failed"
          | "verified"
          | "done";
      }
    >;
