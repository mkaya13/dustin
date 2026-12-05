import { describe, expect, it } from "vitest";
import type { BundleEvent, SigningBundle } from "../../../src/bundle/model.js";
import { ExitCode, exitCodeForBundleReport } from "../../../src/cli/exit-codes.js";
import { horizonJson, type FetchLike } from "../../../src/reader/horizon-json.js";
import { horizonReader } from "../../../src/reader/ledger-reader.js";
import { TESTNET_HORIZON } from "../../helpers/recorded-horizon.js";
import { asFile, bundleWorld, signByHand, type BundleWorld } from "./bundle-world.js";

// The closing review of Epic 6 (E6 review) on `submitSigningBundle`: what the run does when Horizon
// lags behind it, when a lookup fails or finds a failure, when its own fee bump is the one found,
// and when the time bound runs out while it waits. Rows W-05b to W-05e of docs/test-matrix.md.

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
