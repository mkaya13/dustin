import { describe, expect, it, afterEach } from "vitest";
import type { CloseReport } from "../../../src/execute/report.js";
import { remoteFeeLimits } from "../../../src/cli/remote-sponsor.js";
import { startSponsorServer, type RunningSponsorServer } from "../../../src/cli/sponsor-server.js";
import { DustinError } from "../../../src/errors/dustin-error.js";
import type {
  SponsorAuditRecord,
  SponsorInfo,
  SponsorTransport,
} from "../../../src/sponsor/protocol.js";
import { httpSponsorTransport } from "../../../src/sponsor/remote.js";
import { DEFAULT_SPONSOR_LIMITS, createSponsorService } from "../../../src/sponsor/service.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import {
  dustin,
  failingTransport,
  inProcessSponsor,
  loopbackFetch,
  ndjson,
  sponsorInfoOf,
  type DustinDeps,
} from "./bundle-cli-world.js";
import { secretForms, zeroSpendableWorld, type World } from "./close-world.js";

// Story E6-S3, decision I2-05: `dustin close --execute --sponsor-url <url>` takes the fee sponsor
// from a sponsor server (`dustin sponsor serve`, or any server of the sponsor protocol): the CLI
// reads only the account's secret, plans with the server's sponsor and limits, and the server signs
// each fee bump its policy allows. The sponsor's key never reaches the CLI.

const URL_ = "http://127.0.0.1:8787";
/** Text with every run of white space as one space: messages are wrapped at 120 columns. */
const flat = (text: string) => text.replace(/\s+/g, " ");
const accountOnly = (w: World) => ({ DUSTIN_ACCOUNT_SECRET: w.account.secret() });

function closeArgs(w: World, ...extra: string[]) {
  return ["close", w.id, "--to", w.destination, "--execute", "--sponsor-url", URL_, ...extra];
}

function closeRemote(
  w: World,
  sponsor: DustinDeps["sponsor"],
  extra: string[] = [],
  deps: DustinDeps = {},
) {
  return dustin(closeArgs(w, ...extra), {
    fetch: w.ledger.fetch,
    env: accountOnly(w),
    answer: w.destination.slice(-4),
    ...(sponsor ? { sponsor } : {}),
    ...deps,
  });
}

/** The real service as the transport, with its sign call failing as `fail(call)` says. */
function failingOnSign(
  service: SponsorTransport,
  fail: (call: number) => Error | null,
): { transport: (url: string) => SponsorTransport; calls: () => number } {
  let calls = 0;
  return {
    transport: () => ({
      info: () => service.info(),
      sign: (request) => {
        calls += 1;
        const error = fail(calls);
        return error ? Promise.reject(error) : service.sign(request);
      },
    }),
    calls: () => calls,
  };
}

const servers: RunningSponsorServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

describe("close --sponsor-url", () => {
  it("close --sponsor-url: only DUSTIN_ACCOUNT_SECRET is read; the sponsor server signs every fee bump under its policy; closed and verified (exit 0)", async () => {
    const w = zeroSpendableWorld({ market: true });
    const records: SponsorAuditRecord[] = [];
    const sponsor = inProcessSponsor(w.sponsor, { audit: (r) => void records.push(r) });
    const r = await closeRemote(w, sponsor.deps);
    expect(r.code, r.err).toBe(0);
    expect(sponsor.urls).toEqual([URL_]);
    // The plan names the server's sponsor; the summary says who signs and whose limits apply.
    expect(r.out).toContain(w.sponsor.publicKey());
    const out = flat(r.out);
    expect(out).toContain(
      `the sponsor server at ${URL_}, which signs each fee bump its policy allows`,
    );
    expect(out).toContain("Budget 0.2000000 XLM per close for the sponsor");
    expect(out).toContain("0.2000000 XLM, the close budget (the sponsor's limits)");
    expect(out).toContain("CLOSED");
    expect(w.ledger.accounts.has(w.id)).toBe(false);
    // One signed record per fee bump posted, each for the account; nothing refused.
    expect(records.length).toBeGreaterThan(1);
    expect(records.every((x) => x.decision === "signed" && x.account === w.id)).toBe(true);
    expect(records).toHaveLength(w.ledger.submissions.length);
    for (const form of secretForms(w.account, w.sponsor)) expect(r.out + r.err).not.toContain(form);
  });

  it("close --sponsor-url: --sponsor must name the server's sponsor (WRONG_SIGNER, exit 2); the account as its own sponsor is refused (INVALID_ADDRESS)", async () => {
    const w = zeroSpendableWorld();
    const sponsor = inProcessSponsor(w.sponsor);
    const wrong = await closeRemote(w, sponsor.deps, ["--sponsor", w.issuer]);
    expect(wrong.code).toBe(2);
    expect(flat(wrong.err)).toContain(
      `WRONG_SIGNER: --sponsor names ${w.issuer}, but the sponsor at ${URL_} is ${w.sponsor.publicKey()}.`,
    );
    const same = await closeRemote(w, sponsor.deps, ["--sponsor", w.sponsor.publicKey(), "--yes"]);
    expect(same.code, same.err).toBe(0);

    const v = zeroSpendableWorld();
    const itself = await closeRemote(v, inProcessSponsor(v.account).deps);
    expect(itself.code).toBe(2);
    expect(itself.err).toContain("INVALID_ADDRESS");
    expect(v.ledger.submissions).toHaveLength(0);
  });

  it("close --sponsor-url: a sponsor switched off or unreachable submits nothing (exit 3); one of another network (MAINNET_REFUSED) or a URL with credentials (CONFIG_INVALID) is refused (exit 2)", async () => {
    const w = zeroSpendableWorld();
    const off = inProcessSponsor(w.sponsor, { killSwitch: () => true });
    const disabled = await closeRemote(w, off.deps);
    expect(disabled.code).toBe(3);
    expect(disabled.err).toContain("SPONSOR_DISABLED");
    const down = await closeRemote(w, {
      transport: () =>
        failingTransport(
          new DustinError("SPONSOR_UNREACHABLE", "No answer from the sponsor.", {
            stage: "sponsor",
          }),
        ),
    });
    expect(down.code).toBe(3);
    expect(down.err).toContain("SPONSOR_UNREACHABLE");
    const mainnet = await closeRemote(w, {
      transport: () => ({
        info: () =>
          Promise.resolve(
            sponsorInfoOf(w.sponsor, {
              networkPassphrase: "Public Global Stellar Network ; September 2015",
            }),
          ),
        sign: () => Promise.reject(new Error("never asked")),
      }),
    });
    expect(mainnet.code).toBe(2);
    expect(mainnet.err).toContain("MAINNET_REFUSED");
    const credentials = await dustin(
      [
        "close",
        w.id,
        "--to",
        w.destination,
        "--execute",
        "--sponsor-url",
        "http://user:pw@127.0.0.1:8787",
      ],
      {
        fetch: w.ledger.fetch,
        env: accountOnly(w),
        sponsor: { transport: (url) => httpSponsorTransport(url, { fetch: loopbackFetch }) },
      },
    );
    expect(credentials.code).toBe(2);
    expect(credentials.err).toContain("CONFIG_INVALID");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("close --sponsor-url: the fee limits come from the server: --base-fee above its cap is refused before Horizon is read (exit 2); a spent day budget is SPONSOR_BUDGET_EXCEEDED (exit 3)", async () => {
    const w = zeroSpendableWorld();
    let reads = 0;
    const counting: typeof w.ledger.fetch = (url, init) => {
      reads += 1;
      return w.ledger.fetch(url, init);
    };
    const sponsor = inProcessSponsor(w.sponsor);
    // The default limits: 10,000 stroops per operation and 1,000,000 per fee bump, so a
    // transaction of 100 operations (101 with the fee bump) bids at most 9,900 per operation.
    const high = await closeRemote(w, sponsor.deps, ["--base-fee", "9901"], { fetch: counting });
    expect(high.code).toBe(2);
    expect(flat(high.err)).toContain(
      `CONFIG_INVALID: --base-fee 9901 is above what the sponsor at ${URL_} signs: at most 9900 stroops per operation`,
    );
    expect(reads).toBe(0);
    const spent = await closeRemote(w, {
      transport: () => ({
        info: () =>
          Promise.resolve(sponsorInfoOf(w.sponsor, { spentInWindowStroops: 100_000_000 })),
        sign: () => Promise.reject(new Error("never asked")),
      }),
    });
    expect(spent.code).toBe(3);
    expect(spent.err).toContain("SPONSOR_BUDGET_EXCEEDED");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("close --sponsor-url: a sponsor whose limits cannot pay the network's minimum bid for the largest transaction is refused before Horizon is read, naming the limits its operator must raise (CONFIG_INVALID, exit 2)", async () => {
    const w = zeroSpendableWorld();
    let reads = 0;
    const counting: typeof w.ledger.fetch = (url, init) => {
      reads += 1;
      return w.ledger.fetch(url, init);
    };
    const publishing = (limits: Partial<SponsorInfo["limits"]>) => ({
      transport: () => ({
        info: () =>
          Promise.resolve(
            sponsorInfoOf(w.sponsor, { limits: { ...DEFAULT_SPONSOR_LIMITS, ...limits } }),
          ),
        sign: () => Promise.reject(new Error("never asked")),
      }),
    });
    // 10,000 stroops per fee bump of 100 operations and itself: at most 99 per operation.
    const perTx = await closeRemote(w, publishing({ maxFeePerTransactionStroops: 10_000 }), [], {
      fetch: counting,
    });
    expect(perTx.code).toBe(2);
    expect(flat(perTx.err)).toContain(
      `CONFIG_INVALID: The sponsor at ${URL_} cannot pay the network's minimum bid of 100 stroops per operation for the run's largest transaction, of 100 operations: its limits (10000 stroops per operation, 10000 stroops per fee bump, which bids for those operations and itself) allow at most 99 stroops per operation; nothing was signed.`,
    );
    expect(flat(perTx.err)).toContain(
      "The sponsor's operator must raise --max-fee-per-tx to at least 10100 (101 × 100) (dustin sponsor serve), or use another sponsor.",
    );
    // A sponsor of another make may publish a cap per operation below the minimum too.
    const both = await closeRemote(
      w,
      publishing({ maxBaseFeeStroops: 50, maxFeePerTransactionStroops: 5_000 }),
      [],
      { fetch: counting },
    );
    expect(both.code).toBe(2);
    expect(flat(both.err)).toContain(
      "must raise --max-base-fee to at least 100 and --max-fee-per-tx to at least 10100 (101 × 100)",
    );
    // Neither run read Horizon.
    expect(reads).toBe(0);
    // At 10,100 per fee bump, a transaction of 100 operations can bid the minimum: the cap is 100.
    expect(
      remoteFeeLimits(
        {
          url: URL_,
          info: sponsorInfoOf(w.sponsor, {
            limits: { ...DEFAULT_SPONSOR_LIMITS, maxFeePerTransactionStroops: 10_100 },
          }),
        },
        undefined,
      ),
    ).toEqual({ budgetStroops: 2_000_000, maxBaseFeeStroops: 100 });
    // For a bundle, the cap is for its own largest transaction: 3 operations bid 4 × 100 at least.
    const small = {
      url: URL_,
      info: sponsorInfoOf(w.sponsor, {
        limits: { ...DEFAULT_SPONSOR_LIMITS, maxFeePerTransactionStroops: 400 },
      }),
    };
    expect(remoteFeeLimits(small, undefined, 3).maxBaseFeeStroops).toBe(100);
    expect(() => remoteFeeLimits(small, undefined, 4)).toThrow(
      expect.objectContaining({
        code: "CONFIG_INVALID",
        stage: "config",
        remedy:
          "The sponsor's operator must raise --max-fee-per-tx to at least 500 (5 × 100) (dustin sponsor serve), or use another sponsor.",
      }),
    );
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("close --sponsor-url: a sponsor account without the budget's spendable balance is SPONSOR_UNDERFUNDED (exit 3), nothing signed", async () => {
    const w = zeroSpendableWorld();
    w.ledger.accounts.get(w.sponsor.publicKey())!.balances[0]!.balance = "1.0000000";
    const records: SponsorAuditRecord[] = [];
    const sponsor = inProcessSponsor(w.sponsor, { audit: (r) => void records.push(r) });
    const r = await closeRemote(w, sponsor.deps, ["--yes"]);
    expect(r.code).toBe(3);
    expect(r.err).toContain("SPONSOR_UNDERFUNDED");
    expect(records).toHaveLength(0);
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("close --sponsor-url: the policy refusing the first fee bump stops the close before anything is submitted (exit 3); refusing a later one after a submission (exit 5)", async () => {
    const refusal = () =>
      new DustinError("SPONSOR_POLICY_REFUSED", "The sponsor's policy refuses this fee bump.", {
        stage: "sponsor",
        details: { guard: "per-close-budget" },
      });
    const w = zeroSpendableWorld({ market: true });
    const first = failingOnSign(createSponsorService({ signer: keypairSigner(w.sponsor) }), () =>
      refusal(),
    );
    const r = await closeRemote(w, { transport: first.transport }, ["--json", "--yes"]);
    expect(r.code).toBe(3);
    expect(first.calls()).toBe(1);
    expect(w.ledger.submissions).toHaveLength(0);
    const report = JSON.parse(r.out) as CloseReport;
    expect(report.status).toBe("aborted");
    expect(report.stop).toMatchObject({ code: "SPONSOR_POLICY_REFUSED", stage: "sponsor" });
    expect(ndjson(r.err).at(-1)).toMatchObject({ type: "error", code: "SPONSOR_POLICY_REFUSED" });

    const v = zeroSpendableWorld({ market: true });
    const later = failingOnSign(createSponsorService({ signer: keypairSigner(v.sponsor) }), (n) =>
      n === 2 ? refusal() : null,
    );
    const stopped = await closeRemote(v, { transport: later.transport }, ["--json", "--yes"]);
    expect(stopped.code).toBe(5);
    expect(v.ledger.submissions).toHaveLength(1);
    expect(v.ledger.accounts.has(v.id)).toBe(true);
    const partial = JSON.parse(stopped.out) as CloseReport;
    expect(partial.status).toBe("failed");
    expect(partial.transactions).toHaveLength(1);
  });

  it("close --sponsor-url: end to end over HTTP, a loopback sponsor server and the real transport close the account (exit 0)", async () => {
    const w = zeroSpendableWorld({ market: true });
    const records: SponsorAuditRecord[] = [];
    const server = await startSponsorServer({
      service: createSponsorService({
        signer: keypairSigner(w.sponsor),
        audit: (r) => void records.push(r),
      }),
      host: "127.0.0.1",
      port: 0,
      allowedOrigins: [],
      loopbackOnly: true,
    });
    servers.push(server);
    const r = await dustin(
      ["close", w.id, "--to", w.destination, "--execute", "--sponsor-url", server.url, "--yes"],
      {
        fetch: w.ledger.fetch,
        env: accountOnly(w),
        sponsor: { transport: (url) => httpSponsorTransport(url, { fetch: loopbackFetch }) },
      },
    );
    expect(r.code, r.err).toBe(0);
    expect(w.ledger.accounts.has(w.id)).toBe(false);
    expect(records.length).toBe(w.ledger.submissions.length);
    expect(records.every((x) => x.decision === "signed")).toBe(true);
  });

  it("close --sponsor-url: in a dry run it has no effect, and says so; the server is not asked", async () => {
    const w = zeroSpendableWorld();
    const sponsor = inProcessSponsor(w.sponsor);
    const r = await dustin(["close", w.id, "--to", w.destination, "--sponsor-url", URL_], {
      fetch: w.ledger.fetch,
      sponsor: sponsor.deps,
    });
    expect(r.code, r.err).toBe(0);
    expect(flat(r.err)).toContain(
      "--sponsor-url has no effect without --execute; this is a dry run.",
    );
    expect(sponsor.urls).toHaveLength(0);
  });
});
