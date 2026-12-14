import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import type { BundleEvent, SigningBundle } from "../../../src/bundle/model.js";
import { ExitCode, exitCodeForBundleReport } from "../../../src/cli/exit-codes.js";
import { submitSigningBundle } from "../../../src/bundle/submit.js";
import { horizonSubmitter } from "../../../src/execute/submit.js";
import { horizonJson, type FetchLike } from "../../../src/reader/horizon-json.js";
import { horizonReader } from "../../../src/reader/ledger-reader.js";
import type { Signer } from "../../../src/sponsor/signer.js";
import { TESTNET_HORIZON } from "../../helpers/recorded-horizon.js";
import { asFile, bundleWorld, signByHand, type BundleWorld } from "./bundle-world.js";

// The closing review of Epic 6 (E6 review) on `submitSigningBundle`: what the run does when Horizon
// lags behind it, when a lookup fails or finds a failure, when its own fee bump is the one found,
// and when the time bound runs out while it waits. Rows W-05b to W-05e of docs/test-matrix.md.

/**
 * `result_xdr` of a fee bump that failed on testnet: its changeTrust removed a trustline that still
 * held a balance (day-1 experiment 13, docs/research/day1-experiments-2026-09-26.json).
 */
const FAILED_RESULT =
  "AAAAAAAAAMj////zhfbLV2B8mAlqHfycU/Ovo4XZS7qgiTRnSRSJF/JjAcQAAAAAAAAAAP////8AAAABAAAAAAAAAAb////9AAAAAAAAAAA=";
const FAILED_CODES = {
  transaction: "tx_fee_bump_inner_failed",
  innerTransaction: "tx_failed",
  operations: ["op_invalid_limit"],
};
/** `result_xdr` of a fee bump whose merge applied (day-1, ledger 4874044): 3.0000007 XLM merged. */
const MERGE_RESULT =
  "AAAAAAAAASwAAAABcvugOt2ri2+SadyJqn10hq1DifXsFY37khyOXuW1HZQAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAYAAAAAAAAAAAAAAAgAAAAAAAAAAAHJw4cAAAAAAAAAAA==";

/** A three-transaction bundle (cleanup, convert, merge), signed by the account's own key. */
async function signedBundle(w: BundleWorld): Promise<SigningBundle> {
  return asFile(signByHand(await w.exported(), w.account));
}

/**
 * A Horizon behind the one that took the run's transactions (edge cases E3, E4): once transaction
 * `index` is confirmed, `reads` reads of the account, after `skip` fresh ones, answer with the
 * account as it was before that transaction.
 */
function lagAfter(w: BundleWorld, index: number, reads: number, skip = 0) {
  let copy: unknown = null;
  let skipped = 0;
  let left = 0;
  let served = 0;
  const fetch: FetchLike = (url, init) => {
    const reading = (init?.method ?? "GET") === "GET" && url.endsWith(`/accounts/${w.id}`);
    if (reading && left > 0) {
      if (skipped > 0) {
        skipped -= 1;
      } else {
        left -= 1;
        served += 1;
        return Promise.resolve(new Response(JSON.stringify(copy)));
      }
    }
    return w.fetch(url, init);
  };
  const onEvent = (event: BundleEvent) => {
    if (event.type === "tx:building" && event.index === index && copy === null) {
      copy = structuredClone(w.ledger.accounts.get(w.id));
    }
    if (event.type === "tx:confirmed" && event.index === index) {
      left = reads;
      skipped = skip;
    }
  };
  return {
    reader: horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 })),
    onEvent,
    served: () => served,
  };
}

describe("W-05b dustin submit waits out a Horizon behind its own transactions (E6 review)", () => {
  it.each([1, 2])(
    "W-05b: an account read %i time(s) behind the transaction the run just applied is read again; the next one is submitted once and the close completes",
    async (reads) => {
      const w = bundleWorld({ market: true });
      const bundle = await signedBundle(w);
      const lag = lagAfter(w, 0, reads);
      const report = await w.submit(bundle, { reader: lag.reader, onEvent: lag.onEvent });
      expect(report.stop).toBeNull();
      expect(report.status).toBe("closed");
      expect(lag.served()).toBe(reads);
      // One pause of pollIntervalMs (2000 ms by default) per stale read, then a fresh one.
      expect(w.clock.sleeps.filter((ms) => ms === 2000)).toHaveLength(reads);
      expect(report.transactions.map((t) => [t.index, t.result])).toEqual([
        [0, "applied"],
        [1, "applied"],
        [2, "applied"],
      ]);
      expect(w.ledger.submissions).toHaveLength(3);
    },
  );

  it("W-05b: the merge's preflight reads the account again too, so leftovers a lagging read still shows do not refuse it", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    // After the convert (transaction 2), the run's own read is fresh and the preflight's first one
    // comes from before it, when the account still held the trustline.
    const lag = lagAfter(w, 1, 1, 1);
    const events: BundleEvent[] = [];
    const report = await w.submit(bundle, {
      reader: lag.reader,
      onEvent: (event) => {
        lag.onEvent(event);
        events.push(event);
      },
    });
    expect(lag.served()).toBe(1);
    expect(report.stop).toBeNull();
    expect(report.status).toBe("closed");
    expect(events.find((e) => e.type === "preflight")).toMatchObject({ ok: true });
  });

  it("W-05b: a Horizon that never catches up stops the run with HORIZON_UNAVAILABLE after 5 reads, nothing decided on it; the same bundle finishes later", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const lag = lagAfter(w, 0, 5);
    const report = await w.submit(bundle, { reader: lag.reader, onEvent: lag.onEvent });
    expect(lag.served()).toBe(5);
    expect(report.status).toBe("failed");
    expect(report.stop).toMatchObject({
      code: "HORIZON_UNAVAILABLE",
      stage: "submit",
      txIndex: 1,
      notSubmitted: [1, 2],
    });
    expect(report.stop?.detail).toContain("after 5 reads");
    expect(report.stop?.detail).toContain("transaction 2 (convert) was not submitted");
    expect(report.stop?.remedy).toContain("Submit the same bundle again");
    // Transaction 1 was posted in this run, so the CLI exits 5.
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.STOPPED);
    expect(w.ledger.submissions).toHaveLength(1);

    const again = await w.submit(bundle);
    expect(again.status).toBe("closed");
    expect(again.appliedEarlier.map((a) => a.index)).toEqual([0]);
  });

  it("W-05b: before anything is posted, a read behind the run's own check stops it aborted with HORIZON_UNAVAILABLE (exit 6)", async () => {
    const w = bundleWorld();
    const bundle = await signedBundle(w);
    // The check reads the account fresh; every later read answers one sequence number behind.
    let reads = 0;
    const fetch: FetchLike = async (url, init) => {
      const response = await w.fetch(url, init);
      if ((init?.method ?? "GET") !== "GET" || !url.endsWith(`/accounts/${w.id}`)) return response;
      reads += 1;
      if (reads === 1) return response;
      const account = (await response.json()) as { sequence: string };
      account.sequence = (BigInt(account.sequence) - 1n).toString();
      return new Response(JSON.stringify(account));
    };
    const reader = horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 }));
    const report = await w.submit(bundle, { reader });
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "HORIZON_UNAVAILABLE", txIndex: 0 });
    expect(report.transactions).toHaveLength(0);
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.HORIZON_UNREACHABLE);
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05b: an interruption during the reads stops the run as interrupted, not as a Horizon failure", async () => {
    const w = bundleWorld({ market: true });
    const bundle = await signedBundle(w);
    const lag = lagAfter(w, 0, 5);
    const controller = new AbortController();
    const report = await w.submit(bundle, {
      reader: lag.reader,
      onEvent: lag.onEvent,
      signal: controller.signal,
      sleep: (ms) => {
        controller.abort("SIGINT");
        return w.clock.sleep(ms);
      },
    });
    // One stale read, one pause that the interruption ended, and no read after it.
    expect(lag.served()).toBe(1);
    expect(report.stop).toMatchObject({ code: "INTERRUPTED", txIndex: 1 });
    expect(w.ledger.submissions).toHaveLength(1);
  });
});

/**
 * Another client uses the sequence number of the bundle's first transaction while the run reads the
 * account before submitting it ("read") or posts its fee bump ("post"); Horizon answers the lookup
 * of that transaction by its inner hash with `answer`.
 */
function usedByAnother(
  w: BundleWorld,
  bundle: SigningBundle,
  when: "read" | "post",
  answer: () => Response,
) {
  const inner = bundle.transactions[0]!.hash;
  let reads = 0;
  let posts = 0;
  const useNumber = () => {
    const account = w.ledger.accounts.get(w.id)!;
    account.sequence = (BigInt(account.sequence) + 1n).toString();
  };
  const fetch: FetchLike = (url, init) => {
    const method = init?.method ?? "GET";
    // The run's second read of the account is its own, right before the transaction.
    if (method === "GET" && url.endsWith(`/accounts/${w.id}`) && ++reads === 2 && when === "read")
      useNumber();
    if (method === "POST" && ++posts === 1 && when === "post") useNumber();
    if (method === "GET" && url.endsWith(`/transactions/${inner}`))
      return Promise.resolve(answer());
    return w.fetch(url, init);
  };
  return {
    reader: horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 })),
    submitter: horizonSubmitter(TESTNET_HORIZON, { fetch }),
  };
}

const unavailable = () => new Response(JSON.stringify({ status: 503 }), { status: 503 });
const OTHER_FEE_BUMP = "ab".repeat(32);
/** Horizon's record of the transaction, included and failed in another client's fee bump. */
const failedElsewhere = (w: BundleWorld, bundle: SigningBundle) => () =>
  new Response(
    JSON.stringify({
      id: OTHER_FEE_BUMP,
      hash: OTHER_FEE_BUMP,
      ledger: 4_874_055,
      successful: false,
      fee_charged: "200",
      result_xdr: FAILED_RESULT,
      fee_account: Keypair.random().publicKey(),
      source_account: w.id,
      fee_bump_transaction: { hash: OTHER_FEE_BUMP },
      inner_transaction: { hash: bundle.transactions[0]!.hash },
    }),
  );

describe("W-05c a used sequence number is settled by the lookup of its transaction (E6 review)", () => {
  it("W-05c: a lookup that fails stops the run with HORIZON_UNAVAILABLE instead of calling the bundle stale (exit 6 before a post)", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    const horizon = usedByAnother(w, bundle, "read", unavailable);
    const report = await w.submit(bundle, horizon);
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "HORIZON_UNAVAILABLE", stage: "submit", txIndex: 0 });
    expect(report.stop?.detail).toContain("looking the transaction up by its hash");
    expect(report.stop?.detail).toContain("failed (HTTP 503)");
    expect(report.stop?.remedy).toContain("Submit the same bundle again");
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.HORIZON_UNREACHABLE);
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05c: a transaction found included and failed in another fee bump stops the run with TRANSACTION_FAILED, its fee bump and result codes", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    const horizon = usedByAnother(w, bundle, "read", failedElsewhere(w, bundle));
    const report = await w.submit(bundle, horizon);
    // This run posted nothing, so nothing of it was submitted (exit 3).
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({
      code: "TRANSACTION_FAILED",
      txIndex: 0,
      hash: OTHER_FEE_BUMP,
      resultCodes: FAILED_CODES,
    });
    expect(report.stop?.detail).toContain(`in the fee bump ${OTHER_FEE_BUMP} and failed`);
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.NOTHING_EXECUTED);
    expect(report.appliedEarlier).toHaveLength(0);
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05c: after a tx_bad_seq refusal the same lookup decides: HORIZON_UNAVAILABLE when it fails, TRANSACTION_FAILED when it finds a failure (exit 5)", async () => {
    for (const [answer, code] of [
      [unavailable, "HORIZON_UNAVAILABLE"],
      ["failed", "TRANSACTION_FAILED"],
    ] as const) {
      const w = bundleWorld();
      const bundle = asFile(signByHand(await w.exported(), w.account));
      const horizon = usedByAnother(
        w,
        bundle,
        "post",
        answer === "failed" ? failedElsewhere(w, bundle) : answer,
      );
      const report = await w.submit(bundle, horizon);
      expect(report.status, code).toBe("failed");
      expect(report.stop).toMatchObject({ code, txIndex: 0 });
      expect(report.transactions).toHaveLength(1);
      expect(report.transactions[0]).toMatchObject({
        result: "rejected",
        resultCodes: { innerTransaction: "tx_bad_seq" },
      });
      if (code === "TRANSACTION_FAILED") {
        expect(report.stop).toMatchObject({ hash: OTHER_FEE_BUMP, resultCodes: FAILED_CODES });
      }
      expect(exitCodeForBundleReport(report)).toBe(ExitCode.STOPPED);
    }
  });
});

/**
 * A fee bump of the run that Horizon never finds by its own hash (a 504 on the post, then an
 * instance behind the one that took it), while the lookup by inner hash names it, with `result`
 * as its result_xdr. The bundle is valid for 60 s, so the wait ends once a ledger closed past it.
 */
function ownFeeBumpUnseen(w: BundleWorld, bundle: SigningBundle, result: string) {
  const inner = bundle.transactions[0]!.hash;
  const fetch: FetchLike = (url, init) => {
    const hash = /\/transactions\/([0-9a-f]{64})$/.exec(url)?.[1];
    if ((init?.method ?? "GET") === "GET" && hash !== undefined) {
      if (w.ledger.transactions.has(hash)) {
        return Promise.resolve(new Response(JSON.stringify({ status: 404 }), { status: 404 }));
      }
      if (hash === inner) {
        for (const record of w.ledger.transactions.values()) record.result_xdr = result;
      }
    }
    return w.fetch(url, init);
  };
  w.ledger.faults.push("504-applied");
  return {
    reader: horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 })),
    submitter: horizonSubmitter(TESTNET_HORIZON, { fetch }),
  };
}

describe("W-05d a fee bump of the run found by inner hash settles the run's own record (E6 review)", () => {
  it("W-05d: applied: the record is the run's, with its fee and the merged amount, not a transaction applied elsewhere", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported({ validForSeconds: 60 }), w.account));
    const horizon = ownFeeBumpUnseen(w, bundle, MERGE_RESULT);
    const events: BundleEvent[] = [];
    const report = await w.submit(bundle, { ...horizon, onEvent: (e) => events.push(e) });
    expect(report.stop).toBeNull();
    expect(report.status).toBe("closed");
    expect(report.appliedEarlier).toHaveLength(0);
    expect(report.transactions).toHaveLength(1);
    const own = report.transactions[0]!;
    expect(own.result).toBe("applied");
    expect(own.feeChargedStroops).toBe(600);
    expect(own.sequenceUsed).toBeUndefined();
    expect(report.recovery.feesPaidBySponsorStroops).toBe(600);
    expect(report.recovery.mergedXlm).toBe("3.0000007");
    expect(events.map((e) => e.type)).toEqual([
      "preflight",
      "tx:building",
      "tx:submitted",
      "tx:failed",
      "tx:confirmed",
      "verified",
      "done",
    ]);
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.OK);
  });

  it("W-05d: failed: the run's record is settled failed with its fee, and the stop names that fee bump and its result codes", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported({ validForSeconds: 60 }), w.account));
    // The offer the transaction cancels is gone: it fails on the ledger.
    w.ledger.offers.set(w.id, []);
    const horizon = ownFeeBumpUnseen(w, bundle, FAILED_RESULT);
    const report = await w.submit(bundle, horizon);
    expect(report.status).toBe("failed");
    const own = report.transactions[0]!;
    expect(own).toMatchObject({
      result: "failed",
      feeChargedStroops: 600,
      resultCodes: FAILED_CODES,
    });
    expect(report.stop).toMatchObject({
      code: "TRANSACTION_FAILED",
      txIndex: 0,
      hash: own.hash,
      resultCodes: FAILED_CODES,
    });
    expect(report.stop?.detail).toContain(`in this run's fee bump ${own.hash}`);
    expect(report.recovery.feesPaidBySponsorStroops).toBe(600);
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.STOPPED);
  });
});

describe("W-05e the time bound is judged again right before each post (E6 review)", () => {
  it("W-05e: a sponsor that signs too close to the bound: its fee bump is not posted (BUNDLE_STALE), and nothing was submitted", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    // A remote sponsor, or a person at a wallet, signs while the ledger's clock runs on to 5 s
    // before the bound, past the margin of 10 s.
    const slow: Signer = {
      publicKey: () => w.sponsor.publicKey(),
      sign: (tx) => {
        w.clock.advance((3600 - 5) * 1000);
        tx.sign(w.sponsor);
      },
    };
    const report = await submitSigningBundle(bundle, slow, w.submitOptions());
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "BUNDLE_STALE", stage: "submit", txIndex: 0 });
    expect(report.stop?.detail).toContain("has passed, or is too close, by the ledger's clock");
    expect(report.stop?.detail).toContain("the fee bump of transaction 1 (cleanup) was not posted");
    expect(report.stop?.remedy).toContain("Export a new bundle for what is left");
    expect(report.transactions).toHaveLength(0);
    expect(w.ledger.submissions).toHaveLength(0);
    expect(exitCodeForBundleReport(report)).toBe(ExitCode.NOTHING_EXECUTED);
  });

  it("W-05e: after an HTTP 429 the same fee bump is posted again only within the bound: past it, BUNDLE_STALE with the refused fee bump", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    w.ledger.faults.push({ status: 429, body: { status: 429, title: "Rate Limit Exceeded" } });
    // The backoff's pause runs the ledger's clock past the bound.
    const report = await w.submit(bundle, {
      sleep: (ms) => {
        w.clock.advance(3600 * 1000);
        return w.clock.sleep(ms);
      },
    });
    expect(report.status).toBe("failed");
    expect(report.transactions).toHaveLength(1);
    const refused = report.transactions[0]!;
    expect(refused).toMatchObject({ result: "rejected", attempts: 1 });
    expect(report.stop).toMatchObject({ code: "BUNDLE_STALE", txIndex: 0, hash: refused.hash });
    expect(report.stop?.detail).toContain(
      `the fee bump ${refused.hash} of transaction 1 (cleanup), refused with HTTP 429, was not posted again`,
    );
    expect(w.ledger.submissions).toHaveLength(1);
  });

  it("W-05e: a latest ledger that cannot be read right before the post leaves the bound unjudged: nothing is posted (HORIZON_UNAVAILABLE)", async () => {
    const w = bundleWorld();
    const bundle = asFile(signByHand(await w.exported(), w.account));
    let signed = false;
    const fetch: FetchLike = (url, init) =>
      signed && url.includes("/ledgers")
        ? Promise.resolve(new Response(JSON.stringify({ status: 503 }), { status: 503 }))
        : w.fetch(url, init);
    const watching: Signer = {
      publicKey: () => w.sponsor.publicKey(),
      sign: (tx) => {
        signed = true;
        tx.sign(w.sponsor);
      },
    };
    const report = await submitSigningBundle(
      bundle,
      watching,
      w.submitOptions({
        reader: horizonReader(horizonJson(TESTNET_HORIZON, { fetch, retries: 0 })),
      }),
    );
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "HORIZON_UNAVAILABLE", txIndex: 0 });
    expect(report.stop?.detail).toContain("the bundle's time bound could not be judged");
    expect(w.ledger.submissions).toHaveLength(0);
  });
});
