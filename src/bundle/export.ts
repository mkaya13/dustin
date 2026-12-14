import { TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import {
  TESTNET_PASSPHRASE,
  assertTestnetPassphrase,
  resolveConfig,
  type DustinConfig,
} from "../config/network.js";
import { DustinError } from "../errors/dustin-error.js";
import { sequenceGuard } from "../plan/guard.js";
import type { ClosePlan, CloseStep } from "../plan/model.js";
import { horizonJson } from "../reader/horizon-json.js";
import { horizonReader, type LedgerReader } from "../reader/ledger-reader.js";
import { hashHex } from "../sponsor/fee-bump.js";
import type { Signer } from "../sponsor/signer.js";
import { buildInnerTransaction } from "../tx/build-inner.js";
import { parseSigningBundle, signedInner } from "./check.js";
import {
  BUNDLE_EXPIRY_MARGIN_SECONDS,
  DEFAULT_BUNDLE_VALID_FOR_SECONDS,
  MAX_BUNDLE_VALID_FOR_SECONDS,
  MIN_BUNDLE_VALID_FOR_SECONDS,
  SIGNING_BUNDLE_FORMAT,
  SIGNING_BUNDLE_VERSION,
  type SigningBundle,
  type SigningBundleTransaction,
} from "./model.js";

export interface ExportSigningBundleOptions {
  /**
   * Seconds of ledger time the transactions stay valid, counted from the latest ledger's close
   * time; default 3600 (one hour), from 60 to 86,400 (24 hours). Every transaction gets the same
   * upper time bound, so the signing and the submission must both happen within it.
   */
  validForSeconds?: number;
  /**
   * Export a plan that cannot end in a merge (status `partial` or `blocked`): its transactions run
   * and the account stays open. Default false, which refuses such a plan.
   */
  allowPartial?: boolean;
  config?: DustinConfig;
  /** Custom ledger reader; defaults to Horizon from `config`, checked to serve the testnet. */
  reader?: LedgerReader;
  /** Local clock in milliseconds for `createdAt`; default `Date.now`. */
  now?: () => number;
}

/** What a person who opens the file reads first. */
export const BUNDLE_INSTRUCTIONS =
  "Sign each transaction's xdr with the key of the account being closed, on the Stellar testnet, " +
  "and put the signed transaction (base64 XDR) in the same transaction's signedXdr; change nothing " +
  "else. Then submit the bundle with `dustin submit <file>`: a fee sponsor wraps each transaction in " +
  "a fee bump and pays every fee.";

const notExportable = (message: string, remedy: string) =>
  new DustinError("CONFIG_INVALID", message, { stage: "plan", remedy });

/**
 * The unsigned-XDR export (decision I2-08): the plan's inner transactions, unsigned, for any signer
 * that reads XDR. It reads the account's sequence number and the latest ledger from Horizon, then
 * builds every planned transaction as the executor would (src/tx/build-inner.ts): sourced by the
 * account, fee 0 (only ever submitted inside a fee bump, CAP-15), consecutive sequence numbers from
 * the account's next one, the plan's memo, and one upper time bound for all: the latest ledger's
 * close time plus `validForSeconds` (Horizon's clock, not the local one). Nothing is signed or
 * submitted, and no secret is needed.
 *
 * The plan should be fresh: the bundle carries the plan's operations at the account's current
 * sequence numbers. A plan that merges records the sequence number it was made at, and a plan made
 * before the account moved on is refused (BUNDLE_STALE: plan again). A plan with nothing to run, or
 * that cannot end in a merge without `allowPartial`, is refused (CONFIG_INVALID), as is a validity
 * too short for the merge's sequence guard (story E3-S4).
 */
export async function exportSigningBundle(
  plan: ClosePlan,
  options: ExportSigningBundleOptions = {},
): Promise<SigningBundle> {
  assertTestnetPassphrase(plan.network.passphrase);
  const validFor = options.validForSeconds ?? DEFAULT_BUNDLE_VALID_FOR_SECONDS;
  if (
    typeof validFor !== "number" ||
    !Number.isSafeInteger(validFor) ||
    validFor < MIN_BUNDLE_VALID_FOR_SECONDS ||
    validFor > MAX_BUNDLE_VALID_FOR_SECONDS
  ) {
    throw new DustinError(
      "CONFIG_INVALID",
      `validForSeconds must be a whole number of seconds from ${MIN_BUNDLE_VALID_FOR_SECONDS} to ${MAX_BUNDLE_VALID_FOR_SECONDS}; got ${String(validFor)}.`,
      { stage: "config" },
    );
  }
  if (plan.blockers.some((b) => b.code === "ACCOUNT_MISSING")) {
    throw notExportable(
      `The account ${plan.account} does not exist on the testnet ledger, so there is nothing to export.`,
      "If an earlier close merged the account, there is nothing left to close; otherwise check the address.",
    );
  }
  if (plan.transactions.length === 0) {
    throw notExportable(
      "The plan has no transaction to export.",
      "Resolve the blockers of the plan, then plan and export again.",
    );
  }
  if (plan.status !== "closable" && options.allowPartial !== true) {
    throw notExportable(
      `The plan cannot end in a merge (status ${plan.status}), so it is not exported.`,
      "Resolve the plan's unclosable items and blockers, or pass allowPartial (with the CLI, --partial) to export everything else; the account is not merged then.",
    );
  }
  const byId = new Map(plan.steps.map((step) => [step.id, step]));
  const stepsOf = plan.transactions.map((tx) =>
    tx.stepIds.map((id) => {
      const step = byId.get(id);
      if (!step) {
        throw notExportable(
          `The plan's transaction ${tx.index + 1} names a step (${id}) the plan does not have.`,
          "Pass the plan as planClose() returned it.",
        );
      }
      return step;
    }),
  );
  const mergeAt = stepsOf.findIndex((steps) => steps.some((s) => s.kind === "merge"));

  const config = resolveConfig(options.config);
  const reader = options.reader ?? horizonReader(horizonJson(config.horizonUrl));
  // With the default reader nothing else has proved which network Horizon serves; an injected
  // reader is the caller's responsibility, as for verifyClosed().
  if (!options.reader) assertTestnetPassphrase(await reader.networkPassphrase());
  const [account, ledger] = await Promise.all([
    reader.account(plan.account),
    reader.latestLedger(),
  ]);
  if (!account) {
    throw new DustinError(
      "BUNDLE_STALE",
      `The account ${plan.account} no longer exists on the testnet ledger, so there is nothing to export.`,
      {
        stage: "plan",
        remedy:
          "If an earlier close merged the account, there is nothing left to close; otherwise check the address and plan again.",
      },
    );
  }
  if (plan.sequenceGuard && mergeAt >= 0) {
    // The plan recorded the sequence number it was made at, through its merge's guard: the merge
    // uses the account's sequence number plus its transaction's position plus one.
    const planned = BigInt(plan.sequenceGuard.sequenceAtMerge) - BigInt(mergeAt) - 1n;
    if (planned !== BigInt(account.sequence)) {
      throw new DustinError(
        "BUNDLE_STALE",
        `The account's sequence number moved on since the plan was made (${planned} then, ${account.sequence} now), so the plan's transactions may no longer fit the account.`,
        { stage: "plan", remedy: "Plan again and export the fresh plan." },
      );
    }
  }
  const closeTime = Math.floor(Date.parse(ledger.closed_at) / 1000);
  if (!Number.isFinite(closeTime)) {
    throw new DustinError(
      "LEDGER_DATA_INVALID",
      `Horizon reported a latest ledger without a valid close time (${String(ledger.closed_at)}).`,
      { stage: "inspect" },
    );
  }
  if (mergeAt >= 0) {
    // Story E3-S4: the merge lands only once the ledger has caught up with the account's sequence
    // number. A bundle that expires before then could never complete.
    const guard = sequenceGuard({
      sequence: account.sequence,
      observedLedger: ledger.sequence,
      mergeTxIndex: mergeAt,
    });
    if (!guard.ok && guard.etaSeconds !== null) {
      if (guard.etaSeconds + BUNDLE_EXPIRY_MARGIN_SECONDS >= validFor) {
        throw new DustinError(
          "CONFIG_INVALID",
          `The merge can land only from ledger ${guard.unblocksAtLedger} (about ${guard.etaSeconds} s from now, the sequence guard), after the bundle's validity of ${validFor} s would end.`,
          {
            stage: "plan",
            remedy: `Export with a longer validity (at least ${guard.etaSeconds + 2 * BUNDLE_EXPIRY_MARGIN_SECONDS} s), or wait until that ledger and export then.`,
          },
        );
      }
    }
  }
  const maxTime = closeTime + validFor;
  const now = options.now ?? (() => Date.now());
  // The builder adds no memo for an empty one, so the bundle records none either: a bundle that
  // said "" would not match its own transactions (E6 review). The plan is left as it is.
  const memo = plan.memo || null;
  const transactions: SigningBundleTransaction[] = plan.transactions.map((tx, i) => {
    const steps: CloseStep[] = stepsOf[i]!;
    const inner = buildInnerTransaction({
      account: plan.account,
      // The builder uses the next sequence number: the account's own plus one for the first.
      sequence: (BigInt(account.sequence) + BigInt(i)).toString(),
      operations: steps.map((s) => s.operation),
      networkPassphrase: plan.network.passphrase,
      maxTime,
      memo,
    });
    return {
      index: i,
      phase: tx.phase,
      stepIds: [...tx.stepIds],
      operations: inner.operations.map((op) => op.type),
      sequence: inner.sequence,
      hash: hashHex(inner),
      xdr: inner.toXDR(),
    };
  });
  return {
    format: SIGNING_BUNDLE_FORMAT,
    version: SIGNING_BUNDLE_VERSION,
    networkPassphrase: TESTNET_PASSPHRASE,
    account: plan.account,
    destination: plan.destination,
    memo,
    feeSponsor: plan.feeSponsor,
    planHash: plan.planHash,
    planStatus: plan.status,
    createdAt: new Date(now()).toISOString(),
    validUntil: new Date(maxTime * 1000).toISOString(),
    maxTime,
    sequenceStart: (BigInt(account.sequence) + 1n).toString(),
    instructions: BUNDLE_INSTRUCTIONS,
    transactions,
  };
}

/**
 * Signs every transaction of a bundle with `signer` (a keypair, a SEP-43 wallet through
 * `walletSigner`, a device) and returns a copy with each `signedXdr` filled in: what a signer
 * elsewhere does by hand. The signer must be the account's (WRONG_SIGNER otherwise), and each
 * signed transaction is checked as `submitSigningBundle` checks it (same hash, a valid signature of
 * the account). Nothing is submitted.
 */
export async function signSigningBundle(
  bundle: SigningBundle,
  signer: Signer,
): Promise<SigningBundle> {
  const checked = parseSigningBundle(bundle);
  if (signer.publicKey() !== checked.account) {
    throw new DustinError(
      "WRONG_SIGNER",
      `The signer is ${signer.publicKey()}, not the account ${checked.account} the bundle closes.`,
      { stage: "config", remedy: `Sign with a signer of the account ${checked.account}.` },
    );
  }
  const transactions: SigningBundleTransaction[] = [];
  for (const entry of checked.transactions) {
    const tx = TransactionBuilder.fromXDR(entry.xdr, TESTNET_PASSPHRASE) as Transaction;
    await signer.sign(tx);
    const signed: SigningBundleTransaction = { ...entry, signedXdr: tx.toXDR() };
    signedInner(checked.account, signed);
    transactions.push(signed);
  }
  return { ...checked, transactions };
}
