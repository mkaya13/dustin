import {
  Account,
  Keypair,
  MuxedAccount,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  xdr,
  type FeeBumpTransaction,
  type Transaction,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { DustinError } from "../../../src/errors/dustin-error.js";
import { hashHex } from "../../../src/sponsor/fee-bump.js";
import type { Sep43Wallet } from "../../../src/sponsor/protocol.js";
import { isSignedBy } from "../../../src/sponsor/signatures.js";
import { walletSigner } from "../../../src/sponsor/wallet-signer.js";
import { buildInnerTransaction } from "../../../src/tx/build-inner.js";

// Story E6-S1 (decision I2-02): the matrix rows W-01 to W-03 cite these describe blocks.

const TESTNET = Networks.TESTNET;
const account = Keypair.random();
const other = Keypair.random();
const sponsor = Keypair.random();

function inner(sequence = "100", memo: string | null = null): Transaction {
  return buildInnerTransaction({
    account: account.publicKey(),
    sequence,
    operations: [
      { type: "manageData", name: "k", value: null },
      { type: "accountMerge", destination: other.publicKey() },
    ],
    networkPassphrase: TESTNET,
    maxTime: 1_800_000_000,
    memo,
  });
}

interface Call {
  xdr: string;
  opts: { networkPassphrase?: string; address?: string } | undefined;
}

/**
 * A SEP-43 wallet backed by a keypair, as a module of the Stellar Wallets Kit answers: it parses
 * the XDR, signs with its key for the passphrase it is given and returns the envelope. `answer`
 * replaces the answer for the error cases.
 */
function keypairWallet(
  key: Keypair,
  answer?: (tx: Transaction, opts: Call["opts"]) => unknown,
): Sep43Wallet & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    signTransaction(xdrText, opts) {
      calls.push({ xdr: xdrText, opts });
      const tx = TransactionBuilder.fromXDR(xdrText, opts?.networkPassphrase ?? TESTNET);
      if (answer) return Promise.resolve(answer(tx as Transaction, opts)) as never;
      tx.sign(key);
      return Promise.resolve({ signedTxXdr: tx.toXDR(), signerAddress: key.publicKey() });
    },
  };
}

/** A wallet whose promise rejects: the kit's modules throw `parseError(e)`, a plain object. */
const rejecting = (reason: unknown): Sep43Wallet => ({
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test
  signTransaction: () => Promise.reject(reason),
});

const signer = (wallet: Sep43Wallet, address = account.publicKey()) =>
  walletSigner(wallet, { address, networkPassphrase: TESTNET });

/** The error a promise rejects with. */
async function failure(promise: unknown): Promise<DustinError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DustinError) return error;
    throw error;
  }
  throw new Error("expected a rejection");
}

describe("W-01 wallet signing", () => {
  it("W-01: sends the transaction's XDR with the testnet passphrase and the address, checks the answer and adds the account's signature", async () => {
    const wallet = keypairWallet(account);
    const tx = inner();
    const hash = hashHex(tx);
    const unsigned = tx.toXDR();
    await signer(wallet).sign(tx);
    expect(wallet.calls).toEqual([
      { xdr: unsigned, opts: { networkPassphrase: TESTNET, address: account.publicKey() } },
    ]);
    expect(hashHex(tx)).toBe(hash);
    expect(tx.signatures).toHaveLength(1);
    expect(isSignedBy(tx, account.publicKey())).toBe(true);
    expect(signer(wallet).publicKey()).toBe(account.publicKey());
  });

  it("W-01: keeps only the account's signatures, adds them with the key's own hint and skips a copy the transaction already carries", async () => {
    const tx = inner();
    tx.sign(account);
    const wallet = keypairWallet(account, (asked) => {
      // A multisig-aware wallet that also signs with another key and decorates the account's
      // signature with a wrong hint.
      const signature = account.sign(asked.hash());
      asked.addDecoratedSignature(
        new xdr.DecoratedSignature({ hint: new Uint8Array([1, 2, 3, 4]), signature }),
      );
      asked.sign(other);
      return { signedTxXdr: asked.toXDR() };
    });
    await signer(wallet).sign(tx);
    // The account's signature was there already: the wallet's copy (same bytes) is not added twice,
    // and the other key's signature is dropped.
    expect(tx.signatures).toHaveLength(1);
    expect(isSignedBy(tx, account.publicKey())).toBe(true);
    expect(isSignedBy(tx, other.publicKey())).toBe(false);

    const fresh = inner("101");
    await signer(wallet).sign(fresh);
    expect(fresh.signatures).toHaveLength(1);
    expect(Array.from(fresh.signatures[0]!.hint.value)).toEqual(
      Array.from(account.signatureHint()),
    );
    expect(isSignedBy(fresh, account.publicKey())).toBe(true);
  });

  it("W-01: never asks the wallet for a fee bump (WRONG_SIGNER) or a transaction of another network (MAINNET_REFUSED)", async () => {
    const wallet = keypairWallet(account);
    const tx = inner();
    tx.sign(account);
    const bump: FeeBumpTransaction = TransactionBuilder.buildFeeBumpTransaction(
      sponsor.publicKey(),
      "100",
      tx,
      TESTNET,
    );
    expect(await failure(signer(wallet).sign(bump))).toMatchObject({
      code: "WRONG_SIGNER",
      stage: "config",
    });
    const mainnet = new TransactionBuilder(new Account(account.publicKey(), "5"), {
      fee: "0",
      networkPassphrase: Networks.PUBLIC,
    })
      .addOperation(Operation.manageData({ name: "k", value: null }))
      .setTimeout(60)
      .build();
    expect(await failure(signer(wallet).sign(mainnet))).toMatchObject({
      code: "MAINNET_REFUSED",
    });
    expect(wallet.calls).toHaveLength(0);
  });

  it("W-01: refuses a mainnet passphrase, an address that is not a classic account and a wallet without signTransaction when it is built", () => {
    const wallet = keypairWallet(account);
    expect(() =>
      walletSigner(wallet, { address: account.publicKey(), networkPassphrase: Networks.PUBLIC }),
    ).toThrow(expect.objectContaining({ code: "MAINNET_REFUSED", stage: "config" }));
    const muxed = new MuxedAccount(new Account(account.publicKey(), "0"), "7").accountId();
    const contract = StrKey.encodeContract(new Uint8Array(32).fill(7));
    for (const address of [muxed, contract, account.secret(), "", "G123"]) {
      let thrown: unknown;
      try {
        walletSigner(wallet, { address, networkPassphrase: TESTNET });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toMatchObject({ code: "INVALID_ADDRESS", stage: "config" });
      // A secret pasted by mistake is never echoed.
      expect(JSON.stringify(thrown)).not.toContain(account.secret());
    }
    expect(() =>
      walletSigner({} as Sep43Wallet, {
        address: account.publicKey(),
        networkPassphrase: TESTNET,
      }),
    ).toThrow(expect.objectContaining({ code: "CONFIG_INVALID" }));
  });

  it("W-01: holds no secret: the signer serialises to nothing that could sign", () => {
    const s = signer(keypairWallet(account));
    expect(JSON.stringify(s)).not.toContain(account.secret());
  });
});

describe("W-02 wallet refusal", () => {
  it("W-02: the user declining (SEP-43 code -4, thrown as the kit's parsed error) is WALLET_REJECTED at stage build, with the code and the wallet's error kept", async () => {
    const declined = { code: -4, message: "User declined access", ext: ["popup closed"] };
    const tx = inner();
    const error = await failure(signer(rejecting(declined)).sign(tx));
    expect(error).toMatchObject({
      code: "WALLET_REJECTED",
      stage: "build",
      details: { sep43Code: -4 },
    });
    expect(error.message).toContain("User declined access");
    expect(error.cause).toEqual(declined);
    expect(tx.signatures).toHaveLength(0);
  });

  it("W-02: a refusal the wallet resolves with ({ error }) is read like a rejected promise", async () => {
    const wallet = keypairWallet(account, () => ({
      signedTxXdr: "",
      error: { code: -4, message: "The user rejected this request." },
    }));
    expect(await failure(signer(wallet).sign(inner()))).toMatchObject({
      code: "WALLET_REJECTED",
      details: { sep43Code: -4 },
    });
    const broken = keypairWallet(account, () => ({
      signedTxXdr: "",
      error: { code: -2, message: "Horizon is unreachable" },
    }));
    expect(await failure(signer(broken).sign(inner()))).toMatchObject({
      code: "WALLET_ERROR",
      details: { sep43Code: -2 },
    });
  });

  it("W-02: every other SEP-43 code, an Error, a string, a nested provider error and a code sent as a string are WALLET_ERROR, or WALLET_REJECTED for -4", async () => {
    const cases: Array<[unknown, string, number | undefined]> = [
      [{ code: -1, message: "Internal wallet error" }, "WALLET_ERROR", -1],
      [{ code: -3, message: "Invalid XDR" }, "WALLET_ERROR", -3],
      [new Error("Wallet is locked"), "WALLET_ERROR", undefined],
      ["The wallet is not connected", "WALLET_ERROR", undefined],
      [{ error: { code: -4, message: "denied" } }, "WALLET_REJECTED", -4],
      [{ code: "-4", message: "denied" }, "WALLET_REJECTED", -4],
      [Object.assign(new Error("closed"), { code: -4 }), "WALLET_REJECTED", -4],
      [{}, "WALLET_ERROR", undefined],
      [null, "WALLET_ERROR", undefined],
    ];
    for (const [raw, code, sep43Code] of cases) {
      const error = await failure(signer(rejecting(raw)).sign(inner()));
      expect(error.code, JSON.stringify(raw)).toBe(code);
      expect(error.stage).toBe("build");
      expect(error.details?.sep43Code).toBe(sep43Code);
    }
    const lost = await failure(signer(rejecting({})).sign(inner()));
    expect(lost.message).toContain("the wallet gave no reason");
  });

  it("W-02: an answer without a signed transaction is WALLET_ERROR", async () => {
    for (const answer of [undefined, null, {}, { signedTxXdr: "" }, { signedTxXdr: 42 }]) {
      const wallet = keypairWallet(account, () => answer);
      expect(await failure(signer(wallet).sign(inner()))).toMatchObject({
        code: "WALLET_ERROR",
        stage: "build",
      });
    }
  });
});

describe("W-03 wallet answer checked", () => {
  it("W-03: another transaction (the wallet changed its memo, fee or time bounds before signing) is WALLET_SIGNATURE_INVALID", async () => {
    const tx = inner("100");
    const changed = inner("100", "wallet memo");
    changed.sign(account);
    const wallet = keypairWallet(account, () => ({
      signedTxXdr: changed.toXDR(),
      signerAddress: account.publicKey(),
    }));
    const error = await failure(signer(wallet).sign(tx));
    expect(error).toMatchObject({ code: "WALLET_SIGNATURE_INVALID", stage: "build" });
    expect(error.message).toContain("The wallet returned another transaction");
    expect(error.message).toContain(hashHex(tx));
    expect(error.message).toContain(hashHex(changed));
    expect(tx.signatures).toHaveLength(0);
  });

  it("W-03: a signature of another key, or none, is WALLET_SIGNATURE_INVALID", async () => {
    const wrongKey = keypairWallet(other, (asked) => {
      asked.sign(other);
      return { signedTxXdr: asked.toXDR() };
    });
    const tx = inner();
    const error = await failure(signer(wrongKey).sign(tx));
    expect(error).toMatchObject({ code: "WALLET_SIGNATURE_INVALID" });
    expect(error.message).toContain(account.publicKey());
    expect(tx.signatures).toHaveLength(0);

    const unsigned = keypairWallet(account, (asked) => ({ signedTxXdr: asked.toXDR() }));
    expect(await failure(signer(unsigned).sign(inner()))).toMatchObject({
      code: "WALLET_SIGNATURE_INVALID",
    });
  });

  it("W-03: a signature made for another network passphrase does not verify on the testnet hash", async () => {
    const wallet = keypairWallet(account, (asked) => {
      const elsewhere = TransactionBuilder.fromXDR(asked.toXDR(), Networks.PUBLIC);
      elsewhere.sign(account);
      return { signedTxXdr: elsewhere.toXDR() };
    });
    expect(await failure(signer(wallet).sign(inner()))).toMatchObject({
      code: "WALLET_SIGNATURE_INVALID",
    });
  });

  it("W-03: a signerAddress that is not the account is WALLET_SIGNATURE_INVALID, even with a valid signature", async () => {
    const wallet = keypairWallet(account, (asked) => {
      asked.sign(account);
      return { signedTxXdr: asked.toXDR(), signerAddress: other.publicKey() };
    });
    const tx = inner();
    const error = await failure(signer(wallet).sign(tx));
    expect(error).toMatchObject({ code: "WALLET_SIGNATURE_INVALID" });
    expect(error.message).toContain(other.publicKey());
    expect(tx.signatures).toHaveLength(0);
  });

  it("W-03: a fee bump or a body that is not an envelope is WALLET_SIGNATURE_INVALID", async () => {
    const bumped = keypairWallet(account, (asked) => {
      asked.sign(account);
      const bump = TransactionBuilder.buildFeeBumpTransaction(
        sponsor.publicKey(),
        "100",
        asked,
        TESTNET,
      );
      return { signedTxXdr: bump.toXDR(), signerAddress: account.publicKey() };
    });
    expect(await failure(signer(bumped).sign(inner()))).toMatchObject({
      code: "WALLET_SIGNATURE_INVALID",
    });
    const garbage = keypairWallet(account, () => ({ signedTxXdr: "not an envelope" }));
    const error = await failure(signer(garbage).sign(inner()));
    expect(error).toMatchObject({ code: "WALLET_SIGNATURE_INVALID" });
    expect(error.cause).toBeInstanceOf(Error);
  });
});
