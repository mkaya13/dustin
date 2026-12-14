import {
  DustinError,
  keypairSigner,
  type Signer,
  type SponsorAuditRecord,
  type SponsorService,
  type SponsorServiceOptions,
} from "@mkaya13/stellar-dustin";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { demoSponsor, FRIENDBOT_URL, toWorkerError } from "../src/execute/demo-sponsor";
import {
  SETUP_TIMINGS,
  SETUP_WORST_CASE_MS,
  type WorkerMessage,
} from "../src/execute/worker-protocol";
import { DEFAULT_SETUP_TIMEOUT_MS, workerSponsorTransport } from "../src/execute/worker-transport";

const HORIZON = "https://horizon-testnet.stellar.org";
// A secret seed in the clear: the letter S and 55 base32 characters (the CI scan's pattern).
const SECRET_SHAPE = /S[A-Z2-7]{55}/;

interface Ledger {
  /** How Friendbot answers each try, in order; the last one repeats. */
  friendbot: Array<number | "throw">;
  /** How many reads of the account answer 404 before Horizon shows it. */
  notShownReads: number;
  /** Whether a failed Friendbot try funded the account anyway. */
  fundedAnyway?: boolean;
}

function fakeNetwork(ledger: Ledger) {
  const calls: string[] = [];
  let friendbotTries = 0;
  let funded = false;
  let reads = 0;
  const fetch = (url: string): Promise<Response> => {
    calls.push(url);
    if (url.startsWith(`${FRIENDBOT_URL}/?addr=`)) {
      const outcome = ledger.friendbot[Math.min(friendbotTries++, ledger.friendbot.length - 1)];
      if (outcome === 200 || ledger.fundedAnyway) funded = true;
      if (outcome === "throw") return Promise.reject(new TypeError("network error"));
      return Promise.resolve(new Response("{}", { status: outcome ?? 500 }));
    }
    if (url.startsWith(`${HORIZON}/accounts/`)) {
      reads++;
      const shown = funded && reads > ledger.notShownReads;
      return Promise.resolve(
        new Response(shown ? "{}" : "not found", { status: shown ? 200 : 404 }),
      );
    }
    return Promise.reject(new Error(`unexpected request ${url}`));
  };
  return { fetch, calls, friendbotTries: () => friendbotTries };
}

class FakeService implements SponsorService {
  readonly publicKey: string;
  constructor(readonly options: SponsorServiceOptions) {
    this.publicKey = options.signer.publicKey();
  }
  signed: string[] = [];
  refuse: DustinError | null = null;
  info() {
    return Promise.resolve({
      protocol: 1 as const,
      sponsor: this.publicKey,
      networkPassphrase: "Test SDF Network ; September 2015",
      enabled: true,
      limits: {
        maxBaseFeeStroops: 10_000,
        maxFeePerTransactionStroops: 1_000_000,
        perCloseBudgetStroops: 2_000_000,
        perDayBudgetStroops: 100_000_000,
        windowSeconds: 86_400,
      },
      allowedOperations: [],
      spentInWindowStroops: 0,
    });
  }
  async sign(request: { feeBumpXdr: string }) {
    if (this.refuse) throw this.refuse;
    this.signed.push(request.feeBumpXdr);
    await this.options.audit?.(auditRecord(this.publicKey));
    return {
      signedFeeBumpXdr: `${request.feeBumpXdr}+sig`,
      hash: "aa",
      innerHash: "bb",
      feeStroops: 200,
    };
  }
}

function auditRecord(sponsor: string): SponsorAuditRecord {
  return {
    at: "2026-12-05T00:00:00.000Z",
    decision: "signed",
    guard: null,
    code: null,
    reason: null,
    sponsor,
    feeBumpHash: "aa",
    innerHash: "bb",
    account: "GACCOUNT",
    sequence: "1",
    operations: ["accountMerge"],
    feeStroops: 200,
    spentForAccountStroops: 200,
    spentInWindowStroops: 200,
  };
}

function setUpSponsor(
  ledger: Ledger,
  signer: () => Signer = () => keypairSigner(Keypair.random()),
) {
  const posted: WorkerMessage[] = [];
  const services: FakeService[] = [];
  const network = fakeNetwork(ledger);
  const keys: string[] = [];
  const sponsor = demoSponsor({
    newSigner: () => {
      const made = signer();
      keys.push(made.publicKey());
      return made;
    },
    post: (message) => posted.push(structuredClone(message)),
    fetch: network.fetch,
    sleep: () => Promise.resolve(),
    createService: (options) => {
      const service = new FakeService(options);
      services.push(service);
      return service;
    },
  });
  const replies = () => posted.filter((m) => "id" in m);
  return { sponsor, posted, services, network, keys, replies };
}

describe("demoSponsor (the inside of the worker)", () => {
  it("makes a key, funds it from Friendbot, waits for Horizon, then starts the policy", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 2 });
    await run.sponsor.handle({ id: 1, type: "setup" });
    const sponsor = run.keys[0];
    expect(run.keys).toHaveLength(1);
    expect(run.posted.filter((m) => "type" in m && m.type === "progress")).toEqual(
      ["keypair", "friendbot", "horizon", "ready"].map((step) => ({
        type: "progress",
        step,
        sponsor,
      })),
    );
    expect(run.replies()).toEqual([{ id: 1, ok: true, result: { sponsor } }]);
    expect(run.network.calls[0]).toBe(`${FRIENDBOT_URL}/?addr=${sponsor}`);
    // Horizon answered 404 twice before it showed the account: three reads.
    expect(run.network.calls.filter((u) => u === `${HORIZON}/accounts/${sponsor}`)).toHaveLength(3);
    // The service runs the SDK's policy with the throwaway key and the default limits.
    expect(run.services).toHaveLength(1);
    expect(run.services[0]?.options.signer.publicKey()).toBe(sponsor);
    expect(run.services[0]?.options.limits).toBeUndefined();
  });

  it("answers info and sign with the policy's answers, and posts its audit records", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 0 });
    await run.sponsor.handle({ id: 1, type: "setup" });
    await run.sponsor.handle({ id: 2, type: "info" });
    await run.sponsor.handle({ id: 3, type: "sign", request: { feeBumpXdr: "AAAA" } });
    const [, info, sign] = run.replies();
    expect(info).toMatchObject({
      id: 2,
      ok: true,
      result: { sponsor: run.keys[0], enabled: true },
    });
    expect(sign).toMatchObject({ id: 3, ok: true, result: { signedFeeBumpXdr: "AAAA+sig" } });
    expect(run.services[0]?.signed).toEqual(["AAAA"]);
    expect(run.posted).toContainEqual({ type: "audit", record: auditRecord(run.keys[0] ?? "") });
  });

  it("refuses info and sign before the setup", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 0 });
    await run.sponsor.handle({ id: 7, type: "sign", request: { feeBumpXdr: "AAAA" } });
    expect(run.replies()).toEqual([
      {
        id: 7,
        ok: false,
        error: {
          code: "SPONSOR_UNREACHABLE",
          message: "The demo sponsor is not set up yet.",
          remedy: "Choose the demo sponsor again.",
        },
      },
    ]);
    expect(run.network.calls).toEqual([]);
  });

  it("sends a refusal of the policy as { code, message, guard, remedy }", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 0 });
    await run.sponsor.handle({ id: 1, type: "setup" });
    const service = run.services[0];
    if (!service) throw new Error("no service");
    service.refuse = new DustinError("SPONSOR_POLICY_REFUSED", "Over the per-close budget.", {
      stage: "sponsor",
      remedy: "Wait for the window to roll.",
      details: { guard: "per-close-budget" },
    });
    await run.sponsor.handle({ id: 2, type: "sign", request: { feeBumpXdr: "AAAA" } });
    expect(run.replies()[1]).toEqual({
      id: 2,
      ok: false,
      error: {
        code: "SPONSOR_POLICY_REFUSED",
        message: "Over the per-close budget.",
        guard: "per-close-budget",
        remedy: "Wait for the window to roll.",
      },
    });
  });

  it("answers two setups with one key, and answers a setup made again with the same key", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 1 });
    await Promise.all([
      run.sponsor.handle({ id: 1, type: "setup" }),
      run.sponsor.handle({ id: 2, type: "setup" }),
    ]);
    await run.sponsor.handle({ id: 3, type: "setup" });
    expect(run.keys).toHaveLength(1);
    expect(run.network.friendbotTries()).toBe(1);
    expect(run.replies().map((r) => ("ok" in r && r.ok ? r.result : null))).toEqual([
      { sponsor: run.keys[0] },
      { sponsor: run.keys[0] },
      { sponsor: run.keys[0] },
    ]);
  });

  it("fails as FRIENDBOT_FAILED after three tries, and starts over with a new key when asked again", async () => {
    const run = setUpSponsor({ friendbot: [503, "throw", 429], notShownReads: 0 });
    await run.sponsor.handle({ id: 1, type: "setup" });
    expect(run.network.friendbotTries()).toBe(3);
    const [failed] = run.replies();
    expect(failed).toMatchObject({
      id: 1,
      ok: false,
      error: {
        code: "FRIENDBOT_FAILED",
        message: /Friendbot could not fund G[A-Z2-7]{55} \(HTTP 429\)/,
      },
    });
    expect(failed && "error" in failed ? failed.error.remedy : "").toMatch(/wait a minute/);
    await run.sponsor.handle({ id: 2, type: "setup" });
    expect(run.keys).toHaveLength(2);
    expect(run.keys[1]).not.toBe(run.keys[0]);
  });

  it("counts a Friendbot try that failed but funded the account, once Horizon shows it", async () => {
    const run = setUpSponsor({ friendbot: [504], notShownReads: 0, fundedAnyway: true });
    await run.sponsor.handle({ id: 1, type: "setup" });
    expect(run.network.friendbotTries()).toBe(1);
    expect(run.replies()).toEqual([{ id: 1, ok: true, result: { sponsor: run.keys[0] } }]);
  });

  it("fails as FRIENDBOT_FAILED when Horizon does not show the funded account in time", async () => {
    let clock = 0;
    const posted: WorkerMessage[] = [];
    const network = fakeNetwork({ friendbot: [200], notShownReads: 1_000 });
    const sponsor = demoSponsor({
      newSigner: () => keypairSigner(Keypair.random()),
      post: (m) => posted.push(m),
      fetch: network.fetch,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
      fundedTimeoutMs: 5_000,
      createService: (options) => new FakeService(options),
    });
    await sponsor.handle({ id: 1, type: "setup" });
    expect(posted.at(-1)).toMatchObject({
      id: 1,
      ok: false,
      error: { code: "FRIENDBOT_FAILED", message: /Horizon did not show G[A-Z2-7]{55} within 5 s/ },
    });
  });

  it("answers its setup within SETUP_WORST_CASE_MS even when every request takes its whole timeout, before the page gives up", async () => {
    let clock = 0;
    let reads = 0;
    const posted: WorkerMessage[] = [];
    // How long each request takes, in order: Friendbot and the read after it, three times (the
    // third read finds the account funded after all), then the reads of the wait for Horizon, the
    // last of them begun just before the deadline.
    const { requestTimeoutMs: full } = SETUP_TIMINGS;
    const durations = [full, full, full, full, full, full, full, full - 1_001, full];
    const sponsor = demoSponsor({
      newSigner: () => keypairSigner(Keypair.random()),
      post: (m) => posted.push(m),
      fetch: (url) => {
        clock += durations.shift() ?? full;
        if (url.startsWith(FRIENDBOT_URL)) {
          return Promise.reject(new DOMException("The operation timed out.", "TimeoutError"));
        }
        reads++;
        return Promise.resolve(new Response("", { status: reads === 3 ? 200 : 404 }));
      },
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
      now: () => clock,
      createService: (options) => new FakeService(options),
    });
    await sponsor.handle({ id: 1, type: "setup" });
    expect(posted.at(-1)).toMatchObject({
      id: 1,
      ok: false,
      error: {
        code: "FRIENDBOT_FAILED",
        message: /Horizon did not show G[A-Z2-7]{55} within 60 s/,
      },
    });
    expect(durations).toEqual([]);
    // 186 s to fund (three tries of 30 + 30 s, 2 + 4 s of pauses), then 60 s of waiting, a pause
    // and a last read of 30 s begun 1 ms before the deadline.
    expect(clock).toBe(276_999);
    expect(SETUP_WORST_CASE_MS).toBe(277_000);
    expect(clock).toBeLessThanOrEqual(SETUP_WORST_CASE_MS);
    // The page waits longer than that, so the worker's own error reaches the reader.
    expect(DEFAULT_SETUP_TIMEOUT_MS).toBeGreaterThan(SETUP_WORST_CASE_MS);
  });

  it("never posts the key's secret: progress, answers and audit records carry the public key only", async () => {
    const keypair = Keypair.random();
    const run = setUpSponsor({ friendbot: [200], notShownReads: 0 }, () => keypairSigner(keypair));
    await run.sponsor.handle({ id: 1, type: "setup" });
    await run.sponsor.handle({ id: 2, type: "info" });
    await run.sponsor.handle({ id: 3, type: "sign", request: { feeBumpXdr: "AAAA" } });
    const everything = JSON.stringify(run.posted);
    expect(everything).toContain(keypair.publicKey());
    expect(everything).not.toContain(keypair.secret());
    expect(everything).not.toMatch(SECRET_SHAPE);
    expect(run.network.calls.join(" ")).not.toContain(keypair.secret());
  });

  it("ignores messages that are not requests", async () => {
    const run = setUpSponsor({ friendbot: [200], notShownReads: 0 });
    for (const message of [
      null,
      "setup",
      { type: "setup" },
      { id: 1, type: "sign" },
      { id: 1, type: "x" },
    ]) {
      await run.sponsor.handle(message);
    }
    expect(run.posted).toEqual([]);
  });

  it("redacts the message of an error that is not a DustinError", () => {
    const keypair = Keypair.random();
    const error = toWorkerError(new Error(`leaked ${keypair.secret()}`));
    expect(error.code).toBe("SPONSOR_UNREACHABLE");
    expect(error.message).not.toContain(keypair.secret());
  });
});

describe("the demo sponsor over a real MessageChannel", () => {
  it("sets up, answers info and signs through workerSponsorTransport", async () => {
    const channel = new MessageChannel();
    const network = fakeNetwork({ friendbot: [200], notShownReads: 0 });
    const notices: unknown[] = [];
    const sponsor = demoSponsor({
      newSigner: () => keypairSigner(Keypair.random()),
      post: (message) => channel.port2.postMessage(message),
      fetch: network.fetch,
      sleep: () => Promise.resolve(),
      createService: (options) => new FakeService(options),
    });
    channel.port2.addEventListener("message", (event) => void sponsor.handle(event.data));
    channel.port2.start();
    const transport = workerSponsorTransport(channel.port1, {
      onNotice: (n) => notices.push(n),
      terminate: () => channel.port1.close(),
    });
    channel.port1.start();
    try {
      const { sponsor: key } = await transport.setup();
      expect(key).toMatch(/^G[A-Z2-7]{55}$/);
      await expect(transport.info()).resolves.toMatchObject({ sponsor: key, enabled: true });
      await expect(transport.sign({ feeBumpXdr: "AAAA" })).resolves.toMatchObject({
        signedFeeBumpXdr: "AAAA+sig",
      });
      expect(notices).toContainEqual({ type: "progress", step: "ready", sponsor: key });
      expect(notices).toContainEqual(expect.objectContaining({ type: "audit" }));
    } finally {
      transport.close();
      channel.port2.close();
    }
  });
});
