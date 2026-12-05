import {
  FeeBumpTransaction,
  Keypair,
  StrKey,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { TESTNET_PASSPHRASE } from "../config/network.js";
import { DustinError, type JsonScalar } from "../errors/dustin-error.js";
import { destinationBaseAccount } from "../inspect/address.js";
import { MAX_OPERATIONS } from "../plan/grouping.js";
import type { PlanStatus, TransactionPhase } from "../plan/model.js";
import { hashHex } from "../sponsor/fee-bump.js";
import {
  SIGNING_BUNDLE_FORMAT,
  SIGNING_BUNDLE_VERSION,
  type SigningBundle,
  type SigningBundleTransaction,
} from "./model.js";

/**
 * The checks a bundle passes before anything is read from the ledger (decision I2-08): it is a
 * bundle of this version for the testnet, every transaction is the one the bundle names (its XDR
 * has the bundle's hash, source, sequence number, fee 0, time bounds, memo, operations and merge
 * destination), and every signed transaction is that same transaction (same hash) with a valid
 * signature of the account's key. A signature is checked as the network checks it: an ed25519
 * signature of the transaction hash, which covers the network passphrase
 * (https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions#list-of-signatures).
 * In @stellar/stellar-sdk 17.1.0 a decorated signature holds its bytes in `.value`. No Node API:
 * this runs in a browser bundle as it does in Node.
 */

const PHASES: ReadonlySet<string> = new Set<TransactionPhase>(["cleanup", "convert", "merge"]);
const STATUSES: ReadonlySet<string> = new Set<PlanStatus>(["closable", "partial", "blocked"]);
/** More transactions than any plan has: a plan of 1,000 steps needs at most 10 or so. */
const MAX_TRANSACTIONS = 1000;

const REMEDY =
  "Pass the bundle that dustin close --export-unsigned (or exportSigningBundle) wrote, with each signed transaction added in its signedXdr and nothing else changed; when in doubt, export a new one.";

export function invalid(message: string, details?: Record<string, JsonScalar>): DustinError {
  return new DustinError("BUNDLE_INVALID", message, {
    stage: "config",
    remedy: REMEDY,
    ...(details ? { details } : {}),
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

/**
 * Reads a signing bundle: its JSON text or the parsed value. Checks everything a bundle carries
 * except the ledger (see `checkSigningBundle` for that): the shape, the network (testnet only), and
 * each transaction's XDR against the bundle; a `signedXdr`, where present, must be the same
 * transaction with a valid signature of the account. Signatures are not required here (a bundle
 * can be read before it is signed); `submitSigningBundle` requires one on every transaction.
 * Anything else is BUNDLE_INVALID. Returns the bundle, typed.
 */
export function parseSigningBundle(input: unknown): SigningBundle {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      throw invalid("The signing bundle is not JSON.");
    }
  }
  if (!isRecord(value)) throw invalid("The signing bundle is not a JSON object.");
  if (value.format !== SIGNING_BUNDLE_FORMAT) {
    throw invalid(
      `This is not a Dustin signing bundle: its "format" is ${JSON.stringify(value.format ?? null)}, not "${SIGNING_BUNDLE_FORMAT}".`,
    );
  }
  if (value.version !== SIGNING_BUNDLE_VERSION) {
    throw invalid(
      `The signing bundle has version ${JSON.stringify(value.version ?? null)}; this release reads version ${SIGNING_BUNDLE_VERSION}.`,
    );
  }
  if (value.networkPassphrase !== TESTNET_PASSPHRASE) {
    throw invalid(
      "The signing bundle is for another network; Dustin is testnet-only in this release, and a bundle it wrote names the testnet passphrase.",
    );
  }
  const account = value.account;
  if (typeof account !== "string" || !StrKey.isValidEd25519PublicKey(account)) {
    throw invalid('The signing bundle\'s "account" is not a G... address.');
  }
  const destination = value.destination;
  if (typeof destination !== "string") {
    throw invalid('The signing bundle\'s "destination" is not a G... or M... address.');
  }
  try {
    if (destinationBaseAccount(destination) === account) {
      throw invalid("The signing bundle merges the account into itself.");
    }
  } catch (error) {
    if (error instanceof DustinError && error.code === "BUNDLE_INVALID") throw error;
    throw invalid('The signing bundle\'s "destination" is not a G... or M... address.');
  }
  const memo = value.memo;
  if (memo !== null && typeof memo !== "string") {
    throw invalid('The signing bundle\'s "memo" is neither text nor null.');
  }
  const feeSponsor = value.feeSponsor;
  if (
    feeSponsor !== null &&
    (typeof feeSponsor !== "string" || !StrKey.isValidEd25519PublicKey(feeSponsor))
  ) {
    throw invalid('The signing bundle\'s "feeSponsor" is neither a G... address nor null.');
  }
  if (feeSponsor === account) {
    throw invalid("The signing bundle names the account itself as its fee sponsor.");
  }
  if (typeof value.planHash !== "string" || value.planHash === "") {
    throw invalid('The signing bundle has no "planHash".');
  }
  if (typeof value.planStatus !== "string" || !STATUSES.has(value.planStatus)) {
    throw invalid('The signing bundle\'s "planStatus" is not a plan status.');
  }
  if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt))) {
    throw invalid('The signing bundle\'s "createdAt" is not a date.');
  }
  const maxTime = value.maxTime;
  if (typeof maxTime !== "number" || !Number.isSafeInteger(maxTime) || maxTime <= 0) {
    throw invalid('The signing bundle\'s "maxTime" is not a time in Unix seconds.');
  }
  if (value.validUntil !== new Date(maxTime * 1000).toISOString()) {
    throw invalid('The signing bundle\'s "validUntil" does not match its "maxTime".');
  }
  const sequenceStart = value.sequenceStart;
  if (typeof sequenceStart !== "string" || !/^[1-9]\d{0,18}$/.test(sequenceStart)) {
    throw invalid('The signing bundle\'s "sequenceStart" is not a sequence number.');
  }
  if (value.instructions !== undefined && typeof value.instructions !== "string") {
    throw invalid('The signing bundle\'s "instructions" is not text.');
  }
  const transactions = value.transactions;
  if (
    !Array.isArray(transactions) ||
    transactions.length === 0 ||
    transactions.length > MAX_TRANSACTIONS
  ) {
    throw invalid("The signing bundle has no transactions.");
  }
  const bundle = {
    format: SIGNING_BUNDLE_FORMAT,
    version: SIGNING_BUNDLE_VERSION,
    networkPassphrase: TESTNET_PASSPHRASE,
    account,
    destination,
    memo,
    feeSponsor,
    planHash: value.planHash,
    planStatus: value.planStatus as PlanStatus,
    createdAt: value.createdAt,
    validUntil: value.validUntil,
    maxTime,
    sequenceStart,
    ...(value.instructions !== undefined ? { instructions: value.instructions } : {}),
    transactions: [] as SigningBundleTransaction[],
  } satisfies SigningBundle;
  transactions.forEach((raw: unknown, i) => {
    bundle.transactions.push(readTransaction(bundle, raw, i, transactions.length));
  });
  return bundle;
}

/** One transaction of the bundle, checked against its XDR and the bundle. */
function readTransaction(
  bundle: Omit<SigningBundle, "transactions">,
  raw: unknown,
  i: number,
  count: number,
): SigningBundleTransaction {
  const n = i + 1;
  if (!isRecord(raw)) throw invalid(`Transaction ${n} of the signing bundle is not an object.`);
  if (raw.index !== i)
    throw invalid(
      `Transaction ${n} of the signing bundle has index ${String(raw.index)}, not ${i}.`,
    );
  if (typeof raw.phase !== "string" || !PHASES.has(raw.phase)) {
    throw invalid(`Transaction ${n} of the signing bundle has no phase.`);
  }
  if (!isStringArray(raw.stepIds) || !isStringArray(raw.operations)) {
    throw invalid(`Transaction ${n} of the signing bundle has no step ids or operation types.`);
  }
  const sequence = (BigInt(bundle.sequenceStart) + BigInt(i)).toString();
  if (raw.sequence !== sequence) {
    throw invalid(
      `Transaction ${n} of the signing bundle has sequence number ${String(raw.sequence)}, not ${sequence}: the transactions must follow each other from sequenceStart.`,
    );
  }
  if (typeof raw.hash !== "string" || !/^[0-9a-f]{64}$/.test(raw.hash)) {
    throw invalid(`Transaction ${n} of the signing bundle has no hex hash.`);
  }
  if (typeof raw.xdr !== "string")
    throw invalid(`Transaction ${n} of the signing bundle has no xdr.`);
  if (raw.signedXdr !== undefined && typeof raw.signedXdr !== "string") {
    throw invalid(`The signedXdr of transaction ${n} is not text.`);
  }
  const entry: SigningBundleTransaction = {
    index: i,
    phase: raw.phase as TransactionPhase,
    stepIds: raw.stepIds,
    operations: raw.operations,
    sequence,
    hash: raw.hash,
    xdr: raw.xdr,
    ...(raw.signedXdr !== undefined ? { signedXdr: raw.signedXdr } : {}),
  };
  const inner = parseInner(entry.xdr, `the xdr of transaction ${n}`);
  if (inner.signatures.length > 0) {
    throw invalid(
      `The xdr of transaction ${n} carries a signature; the bundle keeps each xdr unsigned: put the signed transaction in the same transaction's signedXdr instead.`,
      { index: i },
    );
  }
  if (hashHex(inner) !== entry.hash) {
    throw invalid(
      `The xdr of transaction ${n} does not have the hash the bundle names (${entry.hash}): the bundle was changed.`,
      { index: i },
    );
  }
  checkContent(bundle, entry, inner, n, i === count - 1);
  if (entry.signedXdr !== undefined) signedInner(bundle.account, entry);
  return entry;
}

/** A plain transaction from base64 XDR on the testnet; a fee bump or anything else is refused. */
function parseInner(text: string, what: string): Transaction {
  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(text, TESTNET_PASSPHRASE);
  } catch {
    throw invalid(`${capital(what)} is not a transaction envelope (base64 XDR).`);
  }
  if (parsed instanceof FeeBumpTransaction) {
    throw invalid(
      `${capital(what)} is a fee bump; the bundle carries the inner transactions only, and the sponsor adds the fee bump when they are submitted.`,
    );
  }
  return parsed;
}

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** The text of a memo, or null for none; any other memo type is reported as such. */
function memoText(tx: Transaction): string | null | { other: string } {
  const memo = tx.memo;
  if (memo.type === "none") return null;
  if (memo.type !== "text") return { other: memo.type };
  const value: unknown = memo.value;
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  return { other: "text" };
}

/** The XDR says what the bundle says of it: source, sequence, fee, bounds, memo, operations. */
function checkContent(
  bundle: Omit<SigningBundle, "transactions">,
  entry: SigningBundleTransaction,
  inner: Transaction,
  n: number,
  last: boolean,
): void {
  const fail = (what: string) =>
    invalid(`Transaction ${n} of the signing bundle ${what}: the bundle was changed.`, {
      index: entry.index,
    });
  if (inner.source !== bundle.account)
    throw fail(`is sourced by ${inner.source}, not by ${bundle.account}`);
  if (inner.sequence !== entry.sequence) throw fail(`uses sequence number ${inner.sequence}`);
  if (inner.fee !== "0") throw fail(`bids a fee of ${inner.fee} stroops instead of 0`);
  const bounds = inner.timeBounds;
  if (!bounds || bounds.minTime !== "0" || bounds.maxTime !== String(bundle.maxTime)) {
    throw fail(`does not have the bundle's time bounds (0 to ${bundle.maxTime})`);
  }
  const memo = memoText(inner);
  if (memo !== bundle.memo) {
    throw fail(
      typeof memo === "object" && memo !== null
        ? `carries a ${memo.other} memo`
        : `carries the memo ${JSON.stringify(memo)}, not ${JSON.stringify(bundle.memo)}`,
    );
  }
  const types = inner.operations.map((op) => op.type);
  if (types.length === 0 || types.length > MAX_OPERATIONS) throw fail("has no operations");
  if (types.length !== entry.operations.length || types.some((t, k) => t !== entry.operations[k])) {
    throw fail(`has the operations ${types.join(", ")}, not ${entry.operations.join(", ")}`);
  }
  inner.operations.forEach((op, k) => {
    if (op.source !== undefined && op.source !== bundle.account) {
      throw fail(`has an operation that acts for ${op.source}`);
    }
    if (op.type !== "accountMerge") return;
    // The merge removes the account (and with it every later sequence number): only the last
    // operation of the last transaction may be one, into the bundle's destination.
    if (!last || k !== inner.operations.length - 1) throw fail("merges the account before its end");
    if (op.destination !== bundle.destination) {
      throw fail(`merges into ${op.destination}, not into ${bundle.destination}`);
    }
  });
}

/** True when a transaction of the bundle carries the merge. */
export function carriesMerge(entry: Pick<SigningBundleTransaction, "operations">): boolean {
  return entry.operations.includes("accountMerge");
}

/** `Keypair.verify` answers false for a bad signature but may throw on a malformed one. */
function verifies(key: Keypair, hash: Uint8Array, signature: Uint8Array): boolean {
  try {
    return key.verify(hash, signature);
  } catch {
    return false;
  }
}

/**
 * The signatures of `tx` that `publicKey` made over its hash, decorated again with the key's own
 * hint (a signer that decorated one wrongly would leave the network unable to match it). A
 * malformed signature never verifies: `Keypair.verify` is asked inside a try.
 */
function signaturesOf(publicKey: string, tx: Transaction): xdr.DecoratedSignature[] {
  const key = Keypair.fromPublicKey(publicKey);
  const hint = key.signatureHint();
  const hash = tx.hash();
  const found: xdr.DecoratedSignature[] = [];
  const seen: string[] = [];
  for (const decorated of tx.signatures) {
    const bytes = decorated.signature.value;
    const id = bytes.join(",");
    const valid = verifies(key, hash, bytes);
    if (!valid || seen.includes(id)) continue;
    seen.push(id);
    found.push(new xdr.DecoratedSignature({ hint, signature: bytes }));
  }
  return found;
}

/**
 * The transaction to submit: the bundle's own XDR (so nothing a signer changed can slip in) with
 * the account's valid signatures from `signedXdr` added, and no other signature. BUNDLE_INVALID
 * when the signed transaction is missing, is not the bundle's (another hash), or carries no valid
 * signature of the account.
 */
export function signedInner(account: string, entry: SigningBundleTransaction): Transaction {
  const n = entry.index + 1;
  if (entry.signedXdr === undefined) {
    throw invalid(
      `Transaction ${n} of the signing bundle is not signed: sign its xdr with the key of ${account} and put the signed transaction in its signedXdr.`,
      { index: entry.index },
    );
  }
  const signed = parseInner(entry.signedXdr, `the signedXdr of transaction ${n}`);
  if (hashHex(signed) !== entry.hash) {
    throw invalid(
      `The signedXdr of transaction ${n} is another transaction (hash ${hashHex(signed)}, not ${entry.hash}): the signer changed it (its fee, time bounds, memo or sequence number), so its signature does not cover the bundle's transaction.`,
      { index: entry.index },
    );
  }
  const signatures = signaturesOf(account, signed);
  if (signatures.length === 0) {
    throw invalid(
      `The signedXdr of transaction ${n} carries no valid signature of ${account}, the account being closed: sign it with that account's key on the testnet.`,
      { index: entry.index },
    );
  }
  const inner = parseInner(entry.xdr, `the xdr of transaction ${n}`);
  for (const signature of signatures) inner.addDecoratedSignature(signature);
  return inner;
}
