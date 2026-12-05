import {
  FeeBumpTransaction,
  Networks,
  TransactionBuilder,
  type Keypair,
  type Transaction,
} from "@stellar/stellar-sdk";
import { exportSigningBundle } from "../../../src/bundle/export.js";
import type { SigningBundle } from "../../../src/bundle/model.js";
import { submitSigningBundle } from "../../../src/bundle/submit.js";
import type { SubmitSigningBundleOptions } from "../../../src/bundle/submit.js";
import { horizonSubmitter } from "../../../src/execute/submit.js";
import { planClose } from "../../../src/plan/plan-close.js";
import { horizonJson, type FetchLike } from "../../../src/reader/horizon-json.js";
import { horizonReader } from "../../../src/reader/ledger-reader.js";
import { hashHex } from "../../../src/sponsor/fee-bump.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import { FakeLedger } from "../../helpers/fake-ledger.js";
import { TESTNET_HORIZON } from "../../helpers/recorded-horizon.js";
import { zeroSpendableWorld } from "../cli/close-world.js";
import { testClock, withLedgerClock } from "../execute/harness.js";

/**
 * Horizon finds a fee bump by its inner transaction's hash too
 * (https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions#replace-by-fee).
 * The fake ledger keys its records by the fee bump's hash only, so this fetch remembers the inner
 * hash of every fee bump posted and answers `GET /transactions/{inner hash}` with the record of the
 * fee bump that carried it, naming both hashes as Horizon's transaction resource does
 * (`fee_bump_transaction.hash`, `inner_transaction.hash`).
 */
export function innerHashLookups(ledger: FakeLedger, fetch: FetchLike): FetchLike {
  const outerOf = new Map<string, string>();
  return (url, init) => {
    if ((init?.method ?? "GET") === "POST" && url.endsWith("/transactions")) {
      const body = typeof init?.body === "string" ? init.body : "";
      try {
        const envelope = TransactionBuilder.fromXDR(
          decodeURIComponent(body.replace(/^tx=/, "")),
          Networks.TESTNET,
        );
        if (envelope instanceof FeeBumpTransaction) {
          outerOf.set(hashHex(envelope.innerTransaction), hashHex(envelope));
        }
      } catch {
        // Not an envelope: the fake ledger answers it.
      }
      return fetch(url, init);
    }
    const lookup = /\/transactions\/([0-9a-f]{64})$/.exec(url);
    const inner = lookup?.[1];
    if (inner && !ledger.transactions.has(inner)) {
      const outer = outerOf.get(inner);
      const record = outer ? ledger.transactions.get(outer) : undefined;
      if (outer && record) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...record,
              fee_bump_transaction: { hash: outer },
              inner_transaction: { hash: inner },
            }),
          ),
        );
      }
    }
    return fetch(url, init);
  };
}

/** Signs every transaction of the bundle with `key`, as a signer elsewhere would, by hand. */
export function signByHand(bundle: SigningBundle, key: Keypair): SigningBundle {
  return {
    ...bundle,
    transactions: bundle.transactions.map((entry) => {
      const tx = TransactionBuilder.fromXDR(entry.xdr, Networks.TESTNET) as Transaction;
      tx.sign(key);
      return { ...entry, signedXdr: tx.toXDR() };
    }),
  };
}

/** A JSON round trip: the bundle as a file would carry it. */
export const asFile = (bundle: SigningBundle): SigningBundle =>
  JSON.parse(JSON.stringify(bundle)) as SigningBundle;

/**
 * The zero-spendable account of the CLI tests on the fake ledger, with Horizon's ledger clock on a
 * test clock (so waits cost no real time and a bundle can be made to expire) and lookups by inner
 * hash. With `market`, the plan has three transactions (cleanup, convert, merge).
 */
export function bundleWorld(options: { market?: boolean; unauthorized?: boolean } = {}) {
  const world = zeroSpendableWorld(options);
  const clock = testClock();
  const fetch = innerHashLookups(world.ledger, withLedgerClock(world.ledger.fetch, clock));
  const reader = horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 }));
  const submitter = horizonSubmitter(TESTNET_HORIZON, { fetch });
  const plan = (extra: { feeSponsor?: string | null; memo?: string } = {}) =>
    planClose(
      {
        account: world.id,
        destination: world.destination,
        ...(extra.feeSponsor === null
          ? {}
          : { feeSponsor: extra.feeSponsor ?? world.sponsor.publicKey() }),
        ...(extra.memo !== undefined ? { memo: extra.memo } : {}),
      },
      { reader },
    );
  const exported = async (
    extra: { feeSponsor?: string | null; memo?: string; validForSeconds?: number } = {},
  ) =>
    exportSigningBundle(await plan(extra), {
      reader,
      now: clock.now,
      ...(extra.validForSeconds !== undefined ? { validForSeconds: extra.validForSeconds } : {}),
    });
  const submitOptions = (
    extra: Partial<SubmitSigningBundleOptions> = {},
  ): SubmitSigningBundleOptions => ({
    confirm: true,
    reader,
    submitter,
    sleep: clock.sleep,
    now: clock.now,
    ...extra,
  });
  const submit = (bundle: SigningBundle, extra: Partial<SubmitSigningBundleOptions> = {}) =>
    submitSigningBundle(bundle, keypairSigner(world.sponsor), submitOptions(extra));
  return {
    ...world,
    world,
    clock,
    fetch,
    reader,
    submitter,
    plan,
    exported,
    submitOptions,
    submit,
  };
}

export type BundleWorld = ReturnType<typeof bundleWorld>;
