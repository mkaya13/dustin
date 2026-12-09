import {
  FeeBumpTransaction,
  StrKey,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { assertTestnetPassphrase } from "../config/network.js";
import { DustinError } from "../errors/dustin-error.js";
import { hashHex } from "./fee-bump.js";
import { SEP43_USER_REJECTED, type Sep43Wallet } from "./protocol.js";
import { addSignatures, sameBytes, signaturesBy } from "./signatures.js";
import type { Signer } from "./signer.js";

export interface WalletSignerOptions {
  /** The closing account (G...): the wallet must sign as this address. */
  address: string;
  /** The network the transactions are for; only the testnet is accepted. */
  networkPassphrase: string;
}

/**
 * The account signer of the split (decision I2-02): a SEP-43 wallet, such as a module of the Stellar
 * Wallets Kit, signs each inner transaction; the secret never leaves the wallet. `sign(tx)` sends
 * `tx.toXDR()` with the network passphrase and the address, parses the wallet's `signedTxXdr`,
 * refuses an answer whose hash differs from the transaction asked for (WALLET_SIGNATURE_INVALID),
 * keeps only signatures that verify against `address`, refuses if there is none, and adds them to
 * `tx`. A wallet error with SEP-43 code -4 is WALLET_REJECTED, any other WALLET_ERROR. It signs
 * plain transactions only, never a fee bump. Implemented by story E6-S1.
 *
 * The details, for a caller that maps the errors (docs/stories/6-1-wallet-signer.md):
 * - Construction refuses any network but the testnet (MAINNET_REFUSED), an address that is not a
 *   classic G... account (INVALID_ADDRESS; a muxed or contract address cannot sign a close) and a
 *   wallet without `signTransaction` (CONFIG_INVALID), all at stage "config".
 * - A fee bump, or a transaction of another network, is refused before the wallet is asked:
 *   WRONG_SIGNER (the wallet signer was wired as `signers.feeSponsor`) and MAINNET_REFUSED.
 * - A wallet fails in one of two ways in SEP-43
 *   (https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md): the promise
 *   rejects, or it resolves with `error`. Both are read the same way: the kit's modules throw
 *   `parseError(e)`, a plain `{ code, message, ext? }` object; a raw provider error may nest it as
 *   `{ error: { code, message } }`; an `Error` or a string carries only a message. Code -4 (the user
 *   declined) is WALLET_REJECTED; every other failure, and an answer without `signedTxXdr`, is
 *   WALLET_ERROR. The SEP-43 code, when there is one, is in `details.sep43Code`, and the wallet's
 *   own error is the cause.
 * - An answer is accepted only when `signedTxXdr` parses (with the testnet passphrase) to a plain
 *   transaction with the same hash, so the wallet signed exactly what it was shown, when a
 *   `signerAddress` it names is `address`, and when at least one of its signatures verifies against
 *   `address`; otherwise WALLET_SIGNATURE_INVALID. The verified signatures are added with the
 *   address's own hint (src/sponsor/signatures.ts), a copy `tx` already carries is skipped, and
 *   every other signature of the answer is dropped.
 * - Signing errors carry stage "build": the executor is in its build stage while the account signs.
 */
export function walletSigner(wallet: Sep43Wallet, options: WalletSignerOptions): Signer {
  assertTestnetPassphrase(options.networkPassphrase);
  const { address, networkPassphrase } = options;
  if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
    throw new DustinError(
      "INVALID_ADDRESS",
      "The wallet signer's address is not a classic G... account.",
      {
        stage: "config",
        remedy:
          "Pass the G... address the wallet holds for the account being closed: a muxed M... address or a contract account cannot sign a close.",
      },
    );
  }
  if (typeof (wallet as Partial<Sep43Wallet> | null)?.signTransaction !== "function") {
    throw new DustinError(
      "CONFIG_INVALID",
      "The wallet has no signTransaction method; walletSigner needs a SEP-43 wallet, such as a module of the Stellar Wallets Kit.",
      { stage: "config" },
    );
  }

  return {
    publicKey: () => address,
    sign: async (tx) => {
      if (tx instanceof FeeBumpTransaction) {
        throw new DustinError(
          "WRONG_SIGNER",
          "The wallet signer signs the closing account's own transactions, never a fee bump; nothing was sent to the wallet.",
          {
            stage: "config",
            remedy:
              "Pass walletSigner() as signers.account, and the fee sponsor's signer (sponsorSigner() or keypairSigner()) as signers.feeSponsor.",
          },
        );
      }
      assertTestnetPassphrase(tx.networkPassphrase);
      await signWithWallet(wallet, tx, address, networkPassphrase);
    },
  };
}

async function signWithWallet(
  wallet: Sep43Wallet,
  tx: Transaction,
  address: string,
  networkPassphrase: string,
): Promise<void> {
  const hash = tx.hash();
  let answer: unknown;
  try {
    answer = await wallet.signTransaction(tx.toXDR(), { networkPassphrase, address });
  } catch (error) {
    throw walletFailure(error);
  }
  const reply = isRecord(answer) ? answer : {};
  if (reply.error !== undefined && reply.error !== null) throw walletFailure(reply.error);
  const signedXdr = reply.signedTxXdr;
  if (typeof signedXdr !== "string" || signedXdr.trim() === "") {
    throw new DustinError(
      "WALLET_ERROR",
      "The wallet answered without a signed transaction (no signedTxXdr), so the transaction was not signed.",
      { stage: "build" },
    );
  }
  let signed: Transaction | FeeBumpTransaction;
  try {
    signed = TransactionBuilder.fromXDR(signedXdr, networkPassphrase);
  } catch (error) {
    throw invalid("The wallet's answer is not a transaction envelope", error);
  }
  if (signed instanceof FeeBumpTransaction) {
    throw invalid("The wallet returned a fee bump instead of the transaction it was asked to sign");
  }
  if (!sameBytes(signed.hash(), hash)) {
    throw invalid(
      `The wallet returned another transaction (hash ${hashHex(signed)}, not ${hashHex(tx)}): it did not sign the transaction it was shown`,
    );
  }
  const signerAddress = reply.signerAddress;
  if (
    signerAddress !== undefined &&
    signerAddress !== null &&
    signerAddress !== "" &&
    signerAddress !== address
  ) {
    throw invalid(
      `The wallet says it signed as ${typeof signerAddress === "string" ? signerAddress : "another address"}, not as ${address}`,
    );
  }
  const valid = signaturesBy(address, hash, signed.signatures);
  if (valid.length === 0) {
    throw invalid(`None of the signatures the wallet returned is a valid signature of ${address}`);
  }
  addSignatures(tx, address, valid);
}

function invalid(why: string, cause?: unknown): DustinError {
  return new DustinError(
    "WALLET_SIGNATURE_INVALID",
    `${why}; nothing the wallet returned was added to the transaction.`,
    { stage: "build", ...(cause !== undefined ? { cause } : {}) },
  );
}

/** The SEP-43 error behind any way a wallet fails, as WALLET_REJECTED (code -4) or WALLET_ERROR. */
function walletFailure(raw: unknown): DustinError {
  const { code, message } = sep43Error(raw);
  const details = code === null ? {} : { details: { sep43Code: code } };
  if (code === SEP43_USER_REJECTED) {
    return new DustinError(
      "WALLET_REJECTED",
      `The wallet declined to sign (SEP-43 code -4: ${message}), so the transaction was not signed.`,
      { stage: "build", ...details, cause: raw },
    );
  }
  return new DustinError(
    "WALLET_ERROR",
    `The wallet could not sign the transaction${code === null ? "" : ` (SEP-43 code ${code})`}: ${message}.`,
    { stage: "build", ...details, cause: raw },
  );
}

function sep43Error(raw: unknown): { code: number | null; message: string } {
  const error = isRecord(raw) && isRecord(raw.error) ? raw.error : raw;
  const code = isRecord(error) ? sep43Code(error.code) : null;
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  const message =
    (isRecord(error) ? text(error.message) : text(error)) ??
    (raw instanceof Error ? text(raw.message) : null) ??
    "the wallet gave no reason";
  return { code, message: message.replace(/\.$/, "") };
}

/** SEP-43 codes are negative integers; a wallet may send one as a string. */
function sep43Code(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
