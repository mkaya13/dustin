import { notImplemented } from "../errors/dustin-error.js";
import type { Sep43Wallet } from "./protocol.js";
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
 */
export function walletSigner(wallet: Sep43Wallet, options: WalletSignerOptions): Signer {
  void wallet;
  void options;
  throw notImplemented("walletSigner", "build");
}
