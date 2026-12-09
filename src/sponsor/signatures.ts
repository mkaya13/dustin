import { Keypair, xdr, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";

/**
 * Signature checks shared by the two signers of the split (decisions I2-02 and I2-03) and by the
 * sponsor's proof of control. A decorated signature is a hint, the last four bytes of the public
 * key, and the ed25519 signature of the transaction hash (`DecoratedSignature` in
 * Stellar-transaction.x of https://github.com/stellar/stellar-xdr, as the SDK's generated
 * `xdr/generated/decorated-signature.d.ts` quotes it); the network passphrase is part of the hash
 * each signer signs
 * (https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions#list-of-signatures).
 * In @stellar/stellar-sdk 17.1.0 the hint and the signature are properties holding the bytes in
 * `.value`, and `Keypair.verify()` throws on an argument of the wrong type instead of answering
 * false, so every check here catches it. No Node API: the SDK entry stays browser-safe.
 */

/** True when both arrays hold the same bytes. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function verifies(key: Keypair, hash: Uint8Array, signature: Uint8Array): boolean {
  try {
    return key.verify(hash, signature);
  } catch {
    return false;
  }
}

/**
 * The signature bytes among `signatures` that `publicKey` made over `hash`, whatever hint each one
 * carries; the caller adds them back with the key's own hint (`addSignatures`).
 */
export function signaturesBy(
  publicKey: string,
  hash: Uint8Array,
  signatures: readonly xdr.DecoratedSignature[],
): Uint8Array[] {
  const key = Keypair.fromPublicKey(publicKey);
  const found: Uint8Array[] = [];
  for (const decorated of signatures) {
    const bytes = decorated.signature.value;
    if (verifies(key, hash, bytes) && !found.some((known) => sameBytes(known, bytes))) {
      found.push(bytes);
    }
  }
  return found;
}

/**
 * True when `tx` carries a signature the network can match to `publicKey`: its hint is the key's
 * hint and it verifies over the transaction hash.
 */
export function isSignedBy(tx: Transaction | FeeBumpTransaction, publicKey: string): boolean {
  const key = Keypair.fromPublicKey(publicKey);
  const hint = key.signatureHint();
  const hash = tx.hash();
  return tx.signatures.some(
    (decorated) =>
      sameBytes(decorated.hint.value, hint) && verifies(key, hash, decorated.signature.value),
  );
}

/**
 * Adds each signature of `publicKey` to `tx`, decorated with the key's own hint, and skips one `tx`
 * already carries: ed25519 signatures are deterministic, so a second copy of the same signature
 * adds nothing.
 */
export function addSignatures(
  tx: Transaction | FeeBumpTransaction,
  publicKey: string,
  signatures: readonly Uint8Array[],
): void {
  const hint = Keypair.fromPublicKey(publicKey).signatureHint();
  for (const signature of signatures) {
    const present = tx.signatures.some(
      (decorated) =>
        sameBytes(decorated.hint.value, hint) && sameBytes(decorated.signature.value, signature),
    );
    if (!present) tx.addDecoratedSignature(new xdr.DecoratedSignature({ hint, signature }));
  }
}
