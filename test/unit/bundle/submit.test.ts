import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseSigningBundle } from "../../../src/bundle/check.js";
import { signSigningBundle } from "../../../src/bundle/export.js";
import type { BundleEvent, SigningBundle } from "../../../src/bundle/model.js";
import { checkSigningBundle, submitSigningBundle } from "../../../src/bundle/submit.js";
import { DustinError } from "../../../src/errors/dustin-error.js";
import { keypairSigner, type Signer } from "../../../src/sponsor/signer.js";
import { asFile, bundleWorld, signByHand, type BundleWorld } from "./bundle-world.js";

const errorOf = async (promise: Promise<unknown>): Promise<DustinError> => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof DustinError))
    throw new Error(`expected a DustinError, got ${String(error)}`);
  return error;
};

/** A three-transaction bundle (cleanup, convert, merge), signed by the account's own key. */
async function signedBundle(w: BundleWorld): Promise<SigningBundle> {
  return asFile(signByHand(await w.exported(), w.account));
}

describe("W-05 signed bundle submitted", () => {
  it("W-05: export, sign offline, submit: every transaction applies in the sponsor's fee bump and the account is gone", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const sponsorBefore = w.ledger.native(w.sponsor.publicKey());
    const events: BundleEvent[] = [];
    const report = await w.submit(bundle, { onEvent: (e) => events.push(e) });

    expect(report.kind).toBe("dustin-bundle-report");
    expect(report.status).toBe("closed");
    expect(report.stop).toBeNull();
    expect(report.verification).toMatchObject({ accountExists: false, horizonStatus: 404 });
    expect(w.ledger.accounts.has(w.id)).toBe(false);
    expect(report.transactions.map((t) => t.index)).toEqual(
      bundle.transactions.map((t) => t.index),
    );
    for (const [i, t] of report.transactions.entries()) {
      expect(t.result).toBe("applied");
      // The fee bump wraps the bundle's own transaction: same inner hash, the sponsor pays.
      expect(t.innerHash).toBe(bundle.transactions[i]!.hash);
      expect(t.feeAccount).toBe(w.sponsor.publicKey());
      expect(t.explorerUrl).toContain(t.hash);
    }
    expect(report.recovery.feesPaidByAccount).toBe("0");
    expect(report.recovery.feesPaidBySponsorStroops).toBeGreaterThan(0);
    const charged = BigInt(report.recovery.feesPaidBySponsorStroops);
    expect(w.ledger.native(w.sponsor.publicKey())).toBe(sponsorBefore - charged);
    const expected = bundle.transactions.flatMap((t) => [
      // The merge's preflight comes right before its fee bump is built.
      ...(t.operations.includes("accountMerge") ? ["preflight"] : []),
      "tx:building",
      "tx:submitted",
      "tx:confirmed",
    ]);
    expect(events.map((e) => e.type)).toEqual([...expected, "verified", "done"]);
  });

  it("W-05: signSigningBundle signs with any Signer, and a signer of another account is refused", async () => {
    const w = bundleWorld();
    const bundle = await w.exported();
    const signed = await signSigningBundle(bundle, keypairSigner(w.account));
    expect(signed.transactions.every((t) => typeof t.signedXdr === "string")).toBe(true);
    expect((await errorOf(signSigningBundle(bundle, keypairSigner(Keypair.random())))).code).toBe(
      "WRONG_SIGNER",
    );
    const report = await w.submit(asFile(signed));
    expect(report.status).toBe("closed");
  });

  it("W-05: a tampered transaction is refused before anything is read or submitted (BUNDLE_INVALID)", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const first = bundle.transactions[0]!;
    const other = new TransactionBuilder(
      new Account(w.id, (BigInt(first.sequence) - 1n).toString()),
      {
        fee: "0",
        networkPassphrase: Networks.TESTNET,
        timebounds: { minTime: 0, maxTime: bundle.maxTime },
      },
    )
      .addOperation(
        Operation.payment({
          destination: Keypair.random().publicKey(),
          asset: Asset.native(),
          amount: "1",
        }),
      )
      .build();
    const cases: Array<[string, SigningBundle]> = [];
    // Another transaction in xdr (its hash no longer matches the bundle's).
    cases.push([
      "xdr replaced",
      {
        ...bundle,
        transactions: [{ ...first, xdr: other.toXDR() }, ...bundle.transactions.slice(1)],
      },
    ]);
    // A signed transaction that is another one: same source and sequence number, other time
    // bounds and operation, signed by the account.
    const changed = new TransactionBuilder(
      new Account(w.id, (BigInt(first.sequence) - 1n).toString()),
      {
        fee: "0",
        networkPassphrase: Networks.TESTNET,
        timebounds: { minTime: 0, maxTime: bundle.maxTime + 60 },
      },
    );
    const changedTx = changed
      .addOperation(Operation.manageData({ name: "dustin.note.0", value: null }))
      .build();
    changedTx.sign(w.account);
    cases.push([
      "signedXdr of another transaction",
      {
        ...bundle,
        transactions: [{ ...first, signedXdr: changedTx.toXDR() }, ...bundle.transactions.slice(1)],
      },
    ]);
    cases.push([
      "operations list edited",
      {
        ...bundle,
        transactions: [{ ...first, operations: ["payment"] }, ...bundle.transactions.slice(1)],
      },
    ]);
    cases.push(["destination edited", { ...bundle, destination: Keypair.random().publicKey() }]);
    cases.push(["another network", { ...bundle, networkPassphrase: Networks.PUBLIC }]);
    cases.push(["another format", { ...bundle, format: "something-else" as never }]);
    cases.push(["another version", { ...bundle, version: 2 as never }]);
    cases.push([
      "sequence edited",
      { ...bundle, sequenceStart: (BigInt(bundle.sequenceStart) + 1n).toString() },
    ]);
    cases.push([
      "a fee bump in signedXdr",
      {
        ...bundle,
        transactions: [
          {
            ...first,
            signedXdr: TransactionBuilder.buildFeeBumpTransaction(
              w.sponsor.publicKey(),
              "200",
              TransactionBuilder.fromXDR(first.signedXdr!, Networks.TESTNET) as Transaction,
              Networks.TESTNET,
            ).toXDR(),
          },
          ...bundle.transactions.slice(1),
        ],
      },
    ]);
    for (const [name, tampered] of cases) {
      const error = await errorOf(w.submit(tampered));
      expect(error.code, name).toBe("BUNDLE_INVALID");
    }
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: a missing or invalid signature is refused (BUNDLE_INVALID), and nothing is submitted", async () => {
    const w = bundleWorld({ market: true });
    const exported = await w.exported();
    const signed = await signedBundle(w);
    const unsigned = {
      ...signed,
      transactions: signed.transactions.map((t, i) => (i === 1 ? exported.transactions[1]! : t)),
    };
    const missing = await errorOf(w.submit(asFile(unsigned)));
    expect(missing.code).toBe("BUNDLE_INVALID");
    expect(missing.message).toContain("Transaction 2 of the signing bundle is not signed");

    const byOther = signByHand(exported, Keypair.random());
    const other = await errorOf(w.submit(asFile(byOther)));
    expect(other.code).toBe("BUNDLE_INVALID");
    expect(other.message).toContain(`no valid signature of ${w.id}`);

    // The account's hint with the bytes of a signature over another network's hash.
    const wrongNetwork = TransactionBuilder.fromXDR(
      exported.transactions[0]!.xdr,
      Networks.PUBLIC,
    ) as Transaction;
    wrongNetwork.sign(w.account);
    const forged = TransactionBuilder.fromXDR(
      exported.transactions[0]!.xdr,
      Networks.TESTNET,
    ) as Transaction;
    forged.addDecoratedSignature(wrongNetwork.signatures[0]!);
    const badSignature = {
      ...signed,
      transactions: [
        { ...signed.transactions[0]!, signedXdr: forged.toXDR() },
        ...signed.transactions.slice(1),
      ],
    };
    expect((await errorOf(w.submit(asFile(badSignature)))).code).toBe("BUNDLE_INVALID");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: an account that moved on since the export makes the bundle stale (BUNDLE_STALE), nothing submitted", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const account = w.ledger.accounts.get(w.id)!;
    account.sequence = (BigInt(account.sequence) + 1n).toString();
    const error = await errorOf(w.submit(bundle));
    expect(error.code).toBe("BUNDLE_STALE");
    expect(error.message).toContain("another transaction used the number");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: a bundle whose time bound passed by the ledger's clock is stale (BUNDLE_STALE)", async () => {
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    w.clock.advance(3600 * 1000 + 1000);
    const error = await errorOf(w.submit(bundle));
    expect(error.code).toBe("BUNDLE_STALE");
    expect(error.message).toContain("has passed by the ledger's clock");
    expect(w.ledger.submissions).toHaveLength(0);
    // Too close to its bound is refused too: a fee bump included after it would still be charged.
    const close = bundleWorld();
    const almost = await signedBundle(close);
    close.clock.advance((3600 - 5) * 1000);
    expect((await errorOf(close.submit(almost))).code).toBe("BUNDLE_STALE");
  });

  it("W-05: a resumed submission skips what applied, found by inner hash, and finishes the close", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const controller = new AbortController();
    const first = await w.submit(bundle, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "tx:confirmed" && event.index === 0) controller.abort("SIGINT");
      },
    });
    expect(first.status).toBe("failed");
    expect(first.stop).toMatchObject({ code: "INTERRUPTED", txIndex: 1, notSubmitted: [1, 2] });
    expect(first.transactions).toHaveLength(1);
    expect(w.ledger.accounts.has(w.id)).toBe(true);

    const check = await checkSigningBundle(bundle, { reader: w.reader, submitter: w.submitter });
    expect(check.next).toBe(1);
    expect(check.appliedEarlier.map((a) => a.index)).toEqual([0]);
    expect(check.appliedEarlier[0]!.hash).toBe(first.transactions[0]!.hash);
    // Who paid for it, from Horizon's record (fee_account): a finished bundle names it (E6 review).
    expect(check.appliedEarlier[0]!.feeAccount).toBe(w.sponsor.publicKey());

    const second = await w.submit(bundle);
    expect(second.status).toBe("closed");
    expect(second.verification?.accountExists).toBe(false);
    expect(second.appliedEarlier.map((a) => a.index)).toEqual([0]);
    expect(second.transactions.map((t) => t.index)).toEqual([1, 2]);

    // A third run finds everything applied, posts nothing, and confirms the close again.
    const posts = w.ledger.submissions.length;
    const third = await w.submit(bundle);
    expect(third.status).toBe("closed");
    expect(third.transactions).toHaveLength(0);
    expect(third.appliedEarlier.map((a) => a.index)).toEqual([0, 1, 2]);
    expect(third.verification?.accountExists).toBe(false);
    expect(w.ledger.submissions).toHaveLength(posts);
  });

  it("W-05: a transaction that fails on the ledger stops the run and voids the rest (TRANSACTION_FAILED)", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    // The offer the first transaction cancels is gone: its operation fails on the ledger.
    w.ledger.offers.set(w.id, []);
    const report = await w.submit(bundle);
    expect(report.status).toBe("failed");
    expect(report.stop).toMatchObject({
      code: "TRANSACTION_FAILED",
      txIndex: 0,
      notSubmitted: [1, 2],
    });
    expect(report.stop?.detail).toContain("the rest of the bundle");
    expect(report.transactions).toHaveLength(1);
    expect(report.transactions[0]).toMatchObject({ result: "failed" });
    // Submitting again finds the failure by inner hash: the bundle can no longer complete.
    expect((await errorOf(w.submit(bundle))).code).toBe("BUNDLE_STALE");
  });

  it("W-05: a bundle that names another fee sponsor is refused (WRONG_SIGNER); the account cannot sponsor itself", async () => {
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    const other = Keypair.random();
    const refused = await errorOf(
      submitSigningBundle(bundle, keypairSigner(other), w.submitOptions()),
    );
    expect(refused.code).toBe("WRONG_SIGNER");
    const self = await errorOf(
      submitSigningBundle(bundle, keypairSigner(w.account), w.submitOptions()),
    );
    expect(self.code).toBe("INVALID_ADDRESS");
    // A bundle without a fee sponsor takes any funded one.
    const open = asFile(signByHand(await w.exported({ feeSponsor: null }), w.account));
    expect(open.feeSponsor).toBeNull();
    expect((await w.submit(open)).status).toBe("closed");
  });

  it("W-05: the budget and the sponsor's funds are checked before anything is submitted", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    expect((await errorOf(w.submit(bundle, { budgetStroops: 500 }))).code).toBe(
      "SPONSOR_BUDGET_EXCEEDED",
    );
    w.ledger.accounts.get(w.sponsor.publicKey())!.balances[0]!.balance = "1.0000000";
    expect((await errorOf(w.submit(bundle))).code).toBe("SPONSOR_UNDERFUNDED");
    expect(w.ledger.submissions).toHaveLength(0);
    expect((await errorOf(w.submit(bundle, { confirm: false as never }))).code).toBe(
      "CONFIRMATION_REQUIRED",
    );
  });

  it("W-05: a fee bump refused for its fee is wrapped again with a higher bid around the same signed transaction", async () => {
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    w.ledger.faults.push({
      status: 400,
      body: { extras: { result_codes: { transaction: "tx_insufficient_fee" } } },
    });
    const report = await w.submit(bundle);
    expect(report.status).toBe("closed");
    expect(report.transactions).toHaveLength(2);
    const [refused, landed] = report.transactions;
    expect(refused).toMatchObject({ result: "rejected", attempt: 1 });
    expect(landed).toMatchObject({ result: "applied", attempt: 2 });
    expect(landed!.baseFeeStroops).toBe(refused!.baseFeeStroops * 2);
    expect(landed!.innerHash).toBe(refused!.innerHash);
    expect(landed!.hash).not.toBe(refused!.hash);
  });

  it("W-05: a refusal for the account's own signature says its signers changed since the export and to plan again; one for the sponsor's names the sponsor's key (E6 review)", async () => {
    const refusal = (codes: Record<string, string>) => ({
      status: 400,
      body: { extras: { result_codes: codes } },
    });
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    w.ledger.faults.push(
      refusal({ transaction: "tx_fee_bump_inner_failed", inner_transaction: "tx_bad_auth" }),
    );
    const account = await w.submit(bundle);
    expect(account.stop).toMatchObject({ code: "TRANSACTION_REJECTED", txIndex: 0 });
    // Signing again cannot help: the bundle carries the account's own signature only.
    expect(account.stop?.remedy).toContain(
      "The account's signers or thresholds changed since the bundle was exported",
    );
    expect(account.stop?.remedy).toContain("Plan again");
    expect(account.stop?.remedy).toContain("MASTER_KEY_DISABLED or THRESHOLD_UNMET");
    expect(account.stop?.remedy).not.toMatch(/sign with the key/i);

    w.ledger.faults.push(refusal({ transaction: "tx_bad_auth" }));
    const sponsor = await w.submit(bundle);
    expect(sponsor.stop).toMatchObject({ code: "TRANSACTION_REJECTED", txIndex: 0 });
    expect(sponsor.stop?.remedy).toContain("The fee sponsor's signature does not meet");
    expect(sponsor.stop?.remedy).toContain("submit the same bundle again");
    // Neither refusal used the bundle: it still closes the account.
    expect((await w.submit(bundle)).status).toBe("closed");
  });

  it("W-05: a remote sponsor's refusal before the first post ends the run aborted with its code", async () => {
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    const refusing: Signer = {
      publicKey: () => w.sponsor.publicKey(),
      sign: () => {
        throw new DustinError("SPONSOR_POLICY_REFUSED", "The sponsor's fee cap refused it.", {
          stage: "sponsor",
          details: { guard: "fee-cap" },
        });
      },
    };
    const report = await submitSigningBundle(bundle, refusing, w.submitOptions());
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "SPONSOR_POLICY_REFUSED", stage: "sponsor" });
    expect(report.transactions).toHaveLength(0);
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: parseSigningBundle reads the file's text and keeps a bundle as it was exported", async () => {
    const w = bundleWorld();
    const bundle = await w.exported();
    expect(parseSigningBundle(JSON.stringify(bundle))).toEqual(asFile(bundle));
    expect(() => parseSigningBundle("not json")).toThrow(DustinError);
  });

  it("W-05: a maxTime later than a date can hold is refused (BUNDLE_INVALID), not thrown as a RangeError (E6 review)", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    for (const maxTime of [8_640_000_000_001, Number.MAX_SAFE_INTEGER]) {
      const huge = { ...bundle, maxTime };
      let parsed: unknown = null;
      try {
        parseSigningBundle(huge);
      } catch (error) {
        parsed = error;
      }
      expect(parsed, String(maxTime)).toBeInstanceOf(DustinError);
      expect((parsed as DustinError).code).toBe("BUNDLE_INVALID");
      expect((parsed as DustinError).message).toContain('"maxTime"');
      expect((await errorOf(w.submit(huge))).code).toBe("BUNDLE_INVALID");
    }
    expect(w.ledger.submissions).toHaveLength(0);
  });
});
