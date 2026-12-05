import { Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { parseSigningBundle } from "../../../src/bundle/check.js";
import { exportSigningBundle, signSigningBundle } from "../../../src/bundle/export.js";
import {
  MAX_BUNDLE_VALID_FOR_SECONDS,
  SIGNING_BUNDLE_FORMAT,
  SIGNING_BUNDLE_VERSION,
} from "../../../src/bundle/model.js";
import { DustinError } from "../../../src/errors/dustin-error.js";
import { hashHex } from "../../../src/sponsor/fee-bump.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import { asFile, bundleWorld } from "./bundle-world.js";

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DustinError) return error.code;
    throw error;
  }
  return "resolved";
};

describe("W-04 unsigned export", () => {
  it("W-04: each planned transaction, unsigned, fee 0, consecutive sequence numbers, one time bound from Horizon's clock", async () => {
    const w = bundleWorld({ market: true });
    const plan = await w.plan();
    expect(plan.status).toBe("closable");
    expect(plan.transactions.length).toBeGreaterThan(1);
    const account = w.ledger.accounts.get(w.id)!;
    const bundle = await exportSigningBundle(plan, { reader: w.reader, now: w.clock.now });

    expect(bundle).toMatchObject({
      format: SIGNING_BUNDLE_FORMAT,
      version: SIGNING_BUNDLE_VERSION,
      networkPassphrase: Networks.TESTNET,
      account: w.id,
      destination: w.destination,
      feeSponsor: w.sponsor.publicKey(),
      planHash: plan.planHash,
      planStatus: "closable",
      memo: null,
      sequenceStart: (BigInt(account.sequence) + 1n).toString(),
    });
    // The time bound comes from the latest ledger's close time (the test clock), not the local one.
    const closeTime = Math.floor(w.clock.now() / 1000);
    expect(bundle.maxTime).toBe(closeTime + 3600);
    expect(bundle.validUntil).toBe(new Date(bundle.maxTime * 1000).toISOString());
    expect(bundle.transactions).toHaveLength(plan.transactions.length);
    bundle.transactions.forEach((entry, i) => {
      const tx = TransactionBuilder.fromXDR(entry.xdr, Networks.TESTNET) as Transaction;
      expect(entry.index).toBe(i);
      expect(entry.phase).toBe(plan.transactions[i]!.phase);
      expect(entry.stepIds).toEqual(plan.transactions[i]!.stepIds);
      expect(tx.signatures).toHaveLength(0);
      expect(tx.fee).toBe("0");
      expect(tx.source).toBe(w.id);
      expect(tx.sequence).toBe((BigInt(account.sequence) + 1n + BigInt(i)).toString());
      expect(entry.sequence).toBe(tx.sequence);
      expect(tx.timeBounds).toEqual({ minTime: "0", maxTime: String(bundle.maxTime) });
      expect(entry.hash).toBe(hashHex(tx));
      expect(entry.operations).toEqual(tx.operations.map((op) => op.type));
      expect(entry.signedXdr).toBeUndefined();
    });
    expect(bundle.transactions.at(-1)!.operations.at(-1)).toBe("accountMerge");
    // Nothing was signed or submitted, and the bundle reads back as it was written.
    expect(w.ledger.submissions).toHaveLength(0);
    expect(parseSigningBundle(JSON.stringify(bundle))).toEqual(asFile(bundle));
  });

  it("W-04: the validity is 60 s to 24 hours of ledger time; the default is one hour", async () => {
    const w = bundleWorld();
    const plan = await w.plan();
    const options = (validForSeconds: number) => ({ reader: w.reader, validForSeconds });
    expect(await code(exportSigningBundle(plan, options(59)))).toBe("CONFIG_INVALID");
    expect(await code(exportSigningBundle(plan, options(MAX_BUNDLE_VALID_FOR_SECONDS + 1)))).toBe(
      "CONFIG_INVALID",
    );
    expect(await code(exportSigningBundle(plan, options(1.5)))).toBe("CONFIG_INVALID");
    const longest = await exportSigningBundle(plan, options(MAX_BUNDLE_VALID_FOR_SECONDS));
    expect(longest.maxTime).toBe(Math.floor(w.clock.now() / 1000) + MAX_BUNDLE_VALID_FOR_SECONDS);
  });

  it("W-04: a plan without a fee sponsor exports feeSponsor null: any sponsor may pay", async () => {
    const w = bundleWorld();
    const bundle = await w.exported({ feeSponsor: null });
    expect(bundle.feeSponsor).toBeNull();
  });

  it("W-04: a plan that cannot merge is refused unless allowPartial, which exports it without a merge", async () => {
    const w = bundleWorld({ unauthorized: true });
    const plan = await w.plan();
    expect(plan.status).not.toBe("closable");
    expect(plan.transactions.length).toBeGreaterThan(0);
    expect(await code(exportSigningBundle(plan, { reader: w.reader }))).toBe("CONFIG_INVALID");
    const bundle = await exportSigningBundle(plan, { reader: w.reader, allowPartial: true });
    expect(bundle.planStatus).toBe(plan.status);
    expect(bundle.transactions.flatMap((t) => t.operations)).not.toContain("accountMerge");
  });

  it("W-04: a plan made before the account moved on is refused (BUNDLE_STALE): plan again", async () => {
    const w = bundleWorld();
    const plan = await w.plan();
    const account = w.ledger.accounts.get(w.id)!;
    account.sequence = (BigInt(account.sequence) + 1n).toString();
    const error = await exportSigningBundle(plan, { reader: w.reader }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DustinError);
    expect((error as DustinError).code).toBe("BUNDLE_STALE");
    expect((error as DustinError).remedy).toMatch(/plan again/i);
  });

  it("W-04: an account Horizon does not have exports nothing", async () => {
    const w = bundleWorld();
    const plan = await w.plan();
    w.ledger.accounts.delete(w.id);
    expect(await code(exportSigningBundle(plan, { reader: w.reader }))).toBe("BUNDLE_STALE");
    const gone = await w.plan();
    expect(await code(exportSigningBundle(gone, { reader: w.reader }))).toBe("CONFIG_INVALID");
  });

  it("W-04: a validity shorter than the merge's sequence guard is refused", async () => {
    const w = bundleWorld();
    // An account whose sequence number is ahead of the ledger (a BumpSequence): its merge waits
    // about 20 ledgers for the sequence guard (story E3-S4).
    const account = w.ledger.accounts.get(w.id)!;
    account.sequence = (BigInt(w.ledger.ledgerSeq + 20) << 32n).toString();
    const plan = await w.plan();
    expect(plan.sequenceGuard?.ok).toBe(false);
    expect(await code(exportSigningBundle(plan, { reader: w.reader, validForSeconds: 60 }))).toBe(
      "CONFIG_INVALID",
    );
    const bundle = await exportSigningBundle(plan, { reader: w.reader });
    expect(bundle.transactions.at(-1)!.operations).toContain("accountMerge");
  });

  it("W-04: the plan's memo goes into every transaction and the bundle; an empty memo is none, and its bundle reads back, signs and submits (E6 review)", async () => {
    for (const [memo, recorded] of [
      ["dustin close", "dustin close"],
      ["", null],
    ] as const) {
      const w = bundleWorld();
      const plan = await w.plan({ memo });
      expect(plan.memo).toBe(memo);
      const bundle = await exportSigningBundle(plan, { reader: w.reader, now: w.clock.now });
      expect(bundle.memo, JSON.stringify(memo)).toBe(recorded);
      for (const entry of bundle.transactions) {
        const tx = TransactionBuilder.fromXDR(entry.xdr, Networks.TESTNET) as Transaction;
        expect(tx.memo.type).toBe(recorded === null ? "none" : "text");
        if (recorded !== null) {
          // Read back from XDR, a text memo's value is its bytes.
          expect(new TextDecoder().decode(tx.memo.value as Uint8Array)).toBe(recorded);
        }
      }
      // The bundle's own parser takes it back, and it signs and submits as any other.
      expect(parseSigningBundle(JSON.stringify(bundle))).toEqual(asFile(bundle));
      const signed = await signSigningBundle(asFile(bundle), keypairSigner(w.account));
      const report = await w.submit(asFile(signed));
      expect(report.status, JSON.stringify(memo)).toBe("closed");
    }
  });

  it("W-04: only the testnet is exported", async () => {
    const w = bundleWorld();
    const plan = await w.plan();
    const mainnet = { ...plan, network: { ...plan.network, passphrase: Networks.PUBLIC } };
    expect(await code(exportSigningBundle(mainnet, { reader: w.reader }))).toBe("MAINNET_REFUSED");
  });
});
