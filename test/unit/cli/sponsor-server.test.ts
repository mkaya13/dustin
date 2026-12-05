import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Account,
  FeeBumpTransaction,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import {
  handleSponsorRequest,
  startSponsorServer,
  type RunningSponsorServer,
  type SponsorHandlerOptions,
  type SponsorHttpRequest,
} from "../../../src/cli/sponsor-server.js";
import { DustinError } from "../../../src/errors/dustin-error.js";
import type {
  SponsorAuditRecord,
  SponsorInfo,
  SponsorSignResult,
  SponsorTransport,
} from "../../../src/sponsor/protocol.js";
import { connectSponsor, httpSponsorTransport } from "../../../src/sponsor/remote.js";
import { createSponsorService } from "../../../src/sponsor/service.js";
import { isSignedBy } from "../../../src/sponsor/signatures.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import {
  FakeSignals,
  dustin,
  loopbackFetch,
  rawRequest,
  sponsorInfoOf,
  type DustinDeps,
} from "./bundle-cli-world.js";
import { emptyDir, secretForms } from "./close-world.js";

// Story E6-S3, row S-HTTP: `dustin sponsor serve`, the sponsor protocol over HTTP in front of the
// policy-guarded service of story E6-S2 (decision I2-05, docs/sponsor-policy.md). The request
// handler is tested as a pure function, the node:http layer on a loopback port, and the command
// through run() with a fake signal source; the unit tier allows loopback sockets, not the network.

const ORIGIN = "https://dustin-pebk.onrender.com";
const sponsorKey = Keypair.random();
const flat = (text: string) => text.replace(/\s+/g, " ");

const SIGNED: SponsorSignResult = {
  signedFeeBumpXdr: "AAAA",
  hash: "a".repeat(64),
  innerHash: "b".repeat(64),
  feeStroops: 300,
};

/** A service that answers the protocol's shapes and records what it was asked. */
function fakeService(overrides: Partial<SponsorTransport> = {}) {
  const requests: unknown[] = [];
  const service: SponsorTransport = {
    info: () => Promise.resolve(sponsorInfoOf(sponsorKey)),
    sign: (request) => {
      requests.push(request);
      return Promise.resolve(SIGNED);
    },
    ...overrides,
  };
  return { service, requests };
}

function request(
  method: string,
  path: string,
  extra: { headers?: Record<string, string>; body?: string } = {},
): SponsorHttpRequest {
  return {
    method,
    path,
    headers: { host: "127.0.0.1:8787", ...extra.headers },
    body: extra.body ?? "",
  };
}

const handle = (
  r: SponsorHttpRequest,
  service: SponsorTransport,
  options: Partial<SponsorHandlerOptions> = {},
) =>
  handleSponsorRequest(r, {
    service,
    allowedOrigins: [ORIGIN],
    loopbackOnly: true,
    ...options,
  });

const json = { "content-type": "application/json" };
const bodyOf = (text: string) => JSON.parse(text) as { error?: Record<string, unknown> };

/**
 * A fee bump of a close, as the CLI builds one: an inner transaction of `account` that removes a
 * data entry and merges, signed by the account, expiring in two minutes, with `sponsor` as fee
 * source at 100 stroops per operation (300 in all).
 */
function closeFeeBump(account: Keypair, sponsor: string, sequence = "100"): FeeBumpTransaction {
  const inner = new TransactionBuilder(new Account(account.publicKey(), sequence), {
    fee: "0",
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: Math.floor(Date.now() / 1000) + 120 },
  })
    .addOperation(Operation.manageData({ name: "note", value: null }))
    .addOperation(Operation.accountMerge({ destination: Keypair.random().publicKey() }))
    .build();
  inner.sign(account);
  return TransactionBuilder.buildFeeBumpTransaction(sponsor, "100", inner, Networks.TESTNET);
}

const servers: RunningSponsorServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

async function started(service: SponsorTransport, log: string[] = []) {
  const server = await startSponsorServer({
    service,
    host: "127.0.0.1",
    port: 0,
    allowedOrigins: [ORIGIN],
    loopbackOnly: true,
    log: (line) => void log.push(line),
  });
  servers.push(server);
  return server;
}

/**
 * Runs `dustin sponsor serve --port 0 <args>` until the test stops it: resolves once it listens,
 * with its URL, its output so far, and `stop()`, which sends SIGINT and resolves with the run.
 */
async function serve(args: string[], deps: DustinDeps = {}) {
  const signals = new FakeSignals();
  let out = "";
  let resolveUrl: (url: string) => void = () => undefined;
  const listening = new Promise<string>((resolve) => {
    resolveUrl = resolve;
  });
  const running = dustin(["sponsor", "serve", "--port", "0", ...args], {
    env: { DUSTIN_SPONSOR_SECRET: sponsorKey.secret() },
    signals,
    exit: () => undefined,
    onStdout: (text) => {
      out += text;
      const match = /listening\s+(http:\S+)/.exec(out);
      if (match) resolveUrl(match[1]!);
    },
    ...deps,
  });
  const url = await Promise.race([
    listening,
    running.then((r) => {
      throw new Error(`sponsor serve exited ${r.code}: ${r.err}`);
    }),
  ]);
  return {
    url,
    out: () => out,
    signals,
    stop: async () => {
      signals.send("SIGINT");
      return running;
    },
    running,
  };
}

describe("S-HTTP sponsor server", () => {
  it("S-HTTP: GET /info and POST /sign answer 200 with the protocol's JSON; the body reaches the service as sent", async () => {
    const { service, requests } = fakeService();
    const info = await handle(request("GET", "/info"), service);
    expect(info.status).toBe(200);
    expect(info.headers["content-type"]).toBe("application/json; charset=utf-8");
    expect(info.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(info.body)).toEqual(sponsorInfoOf(sponsorKey));
    const sign = await handle(
      request("POST", "/sign", { headers: json, body: '{"feeBumpXdr":"AAAA"}' }),
      service,
    );
    expect(sign.status).toBe(200);
    expect(JSON.parse(sign.body)).toEqual(SIGNED);
    expect(requests).toEqual([{ feeBumpXdr: "AAAA" }]);
    expect(sign.note).toBeNull();
  });

  it("S-HTTP: the service's refusals keep their code, guard and remedy: 403, 503, 400; the signer failing is 500 without a body", async () => {
    const refusing = (error: Error) => fakeService({ sign: () => Promise.reject(error) }).service;
    const post = request("POST", "/sign", { headers: json, body: "{}" });
    const policy = await handle(
      post,
      refusing(
        new DustinError("SPONSOR_POLICY_REFUSED", "The policy refuses this fee bump (fee-cap).", {
          stage: "sponsor",
          details: { guard: "fee-cap" },
          remedy: "Bid lower.",
        }),
      ),
    );
    expect(policy.status).toBe(403);
    expect(bodyOf(policy.body).error).toEqual({
      code: "SPONSOR_POLICY_REFUSED",
      message: "The policy refuses this fee bump (fee-cap).",
      guard: "fee-cap",
      remedy: "Bid lower.",
    });
    const off = await handle(
      post,
      refusing(
        new DustinError("SPONSOR_DISABLED", "Switched off.", {
          stage: "sponsor",
          details: { guard: "kill-switch" },
        }),
      ),
    );
    expect(off.status).toBe(503);
    expect(bodyOf(off.body).error).toMatchObject({
      code: "SPONSOR_DISABLED",
      guard: "kill-switch",
    });
    // Every refusal has a remedy: its own, else its code's (docs/errors.md).
    expect(typeof bodyOf(off.body).error!.remedy).toBe("string");
    for (const code of ["CONFIG_INVALID", "MAINNET_REFUSED"] as const) {
      const bad = await handle(post, refusing(new DustinError(code, "No.", { stage: "sponsor" })));
      expect(bad.status).toBe(400);
      expect(bodyOf(bad.body).error).toMatchObject({ code });
    }
    const failed = await handle(post, refusing(new Error("the HSM is down")));
    expect(failed.status).toBe(500);
    expect(failed.body).toBe("");
    expect(failed.note).toContain("the HSM is down");
    // A code outside the protocol is not passed on either.
    const other = await handle(
      post,
      refusing(new DustinError("WRONG_SIGNER", "x", { stage: "sponsor" })),
    );
    expect(other.status).toBe(500);
    expect(other.body).toBe("");
  });

  it("S-HTTP: the server's own refusals are CONFIG_INVALID: 404 for another path, 405 with Allow for another method, 415 for a body that is not JSON", async () => {
    const { service, requests } = fakeService();
    const missing = await handle(request("GET", "/sign/extra"), service);
    expect(missing.status).toBe(404);
    expect(bodyOf(missing.body).error).toMatchObject({ code: "CONFIG_INVALID" });
    const wrongMethod = await handle(request("GET", "/sign"), service);
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.allow).toBe("POST, OPTIONS");
    const postInfo = await handle(request("POST", "/info", { headers: json, body: "{}" }), service);
    expect(postInfo.status).toBe(405);
    expect(postInfo.headers.allow).toBe("GET, OPTIONS");
    const form = await handle(
      request("POST", "/sign", {
        headers: { "content-type": "text/plain" },
        body: '{"feeBumpXdr":"AAAA"}',
      }),
      service,
    );
    expect(form.status).toBe(415);
    expect(bodyOf(form.body).error).toMatchObject({ code: "CONFIG_INVALID" });
    expect(form.note).toContain("415");
    // None of them reached the sponsor.
    expect(requests).toHaveLength(0);
  });

  it("S-HTTP: CORS for the exact origins given: the origin echoed with Vary, a preflight with private network access only when asked, another origin 403", async () => {
    const { service, requests } = fakeService();
    const allowed = await handle(request("GET", "/info", { headers: { origin: ORIGIN } }), service);
    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe(ORIGIN);
    expect(allowed.headers.vary).toBe("Origin");
    const preflight = await handle(
      request("OPTIONS", "/sign", {
        headers: {
          origin: ORIGIN,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      }),
      service,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers).toMatchObject({
      "access-control-allow-origin": ORIGIN,
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "Content-Type, Accept",
      vary: "Origin",
    });
    expect(preflight.headers["access-control-allow-private-network"]).toBeUndefined();
    const privateNetwork = await handle(
      request("OPTIONS", "/sign", {
        headers: { origin: ORIGIN, "access-control-request-private-network": "true" },
      }),
      service,
    );
    expect(privateNetwork.headers["access-control-allow-private-network"]).toBe("true");
    for (const method of ["GET", "OPTIONS", "POST"]) {
      const other = await handle(
        request(method, method === "GET" ? "/info" : "/sign", {
          headers: { origin: "https://evil.example", ...json },
          body: '{"feeBumpXdr":"AAAA"}',
        }),
        service,
      );
      expect(other.status).toBe(403);
      expect(other.headers["access-control-allow-origin"]).toBeUndefined();
      expect(bodyOf(other.body).error!.remedy).toContain("--allow-origin https://evil.example");
    }
    // A client without an Origin (the CLI, curl) gets no CORS headers.
    const cli = await handle(request("GET", "/info"), service);
    expect(Object.keys(cli.headers).some((h) => h.startsWith("access-control-"))).toBe(false);
    expect(requests).toHaveLength(0);
  });

  it("S-HTTP: on loopback a Host that is not a loopback name is refused (DNS rebinding); with --allow-remote any Host", async () => {
    const { service } = fakeService();
    for (const host of ["127.0.0.1:8787", "localhost:8787", "[::1]:8787", "127.0.0.2"]) {
      expect((await handle(request("GET", "/info", { headers: { host } }), service)).status).toBe(
        200,
      );
    }
    const rebound = await handle(
      request("GET", "/info", { headers: { host: "attacker.example:8787" } }),
      service,
    );
    expect(rebound.status).toBe(403);
    expect(rebound.note).toContain("attacker.example");
    const remote = await handle(
      request("GET", "/info", { headers: { host: "sponsor.example:8787" } }),
      service,
      { loopbackOnly: false },
    );
    expect(remote.status).toBe(200);
  });

  it("S-HTTP: every POST /sign with a JSON content type reaches the service, a body that is not JSON included: the kill switch answers it (503)", async () => {
    const records: SponsorAuditRecord[] = [];
    const service = createSponsorService({
      signer: keypairSigner(sponsorKey),
      killSwitch: () => true,
      audit: (r) => void records.push(r),
    });
    const r = await handle(request("POST", "/sign", { headers: json, body: "not json" }), service);
    expect(r.status).toBe(503);
    expect(bodyOf(r.body).error).toMatchObject({ code: "SPONSOR_DISABLED", guard: "kill-switch" });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ decision: "refused", guard: "kill-switch" });
  });

  it("S-HTTP: over a socket a body over 64 KiB is answered 413 and never reaches the service", async () => {
    const { service, requests } = fakeService();
    const log: string[] = [];
    const server = await started(service, log);
    const big = await rawRequest(`${server.url}/sign`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ feeBumpXdr: "A".repeat(70 * 1024) }),
    });
    expect(big.status).toBe(413);
    expect(bodyOf(big.body).error).toMatchObject({ code: "CONFIG_INVALID" });
    expect(requests).toHaveLength(0);
    expect(log.join("\n")).toContain("413");
    const small = await rawRequest(`${server.url}/sign`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ feeBumpXdr: "AAAA" }),
    });
    expect(small.status).toBe(200);
    expect(requests).toEqual([{ feeBumpXdr: "AAAA" }]);
  });

  it("S-HTTP: the real transport and the real service over a socket: connectSponsor reads /info and a close's fee bump comes back signed", async () => {
    const service = createSponsorService({ signer: keypairSigner(sponsorKey) });
    const server = await started(service);
    const { info, signer } = await connectSponsor(
      httpSponsorTransport(server.url, { fetch: loopbackFetch }),
    );
    expect(info.sponsor).toBe(sponsorKey.publicKey());
    const account = Keypair.random();
    const feeBump = closeFeeBump(account, sponsorKey.publicKey());
    await signer.sign(feeBump);
    expect(isSignedBy(feeBump, sponsorKey.publicKey())).toBe(true);
  });

  it("S-HTTP: sponsor serve prints where it listens, the sponsor, its limits and how to use it, never the secret; SIGINT stops it (exit 0)", async () => {
    const s = await serve(["--allow-origin", ORIGIN, "--max-base-fee", "5000"]);
    const info = (await (await loopbackFetch(`${s.url}/info`)).json()) as SponsorInfo;
    expect(info.sponsor).toBe(sponsorKey.publicKey());
    expect(info.limits.maxBaseFeeStroops).toBe(5000);
    const r = await s.stop();
    expect(r.code).toBe(0);
    const out = flat(r.out);
    expect(out).toContain(`listening ${s.url} GET /info, POST /sign`);
    expect(out).toContain(`sponsor ${sponsorKey.publicKey()}`);
    expect(out).toContain("at most 5,000 stroops per operation");
    expect(out).toContain(`pages ${ORIGIN}`);
    expect(out).toContain(
      `dustin close <account> --to <destination> --execute --sponsor-url ${s.url}`,
    );
    expect(out).toContain("Sponsor server stopped.");
    expect(r.err).toContain("SIGINT received: the sponsor server stops");
    for (const form of secretForms(sponsorKey)) expect(r.out + r.err).not.toContain(form);
    // The signal handlers were removed, and the port is closed.
    expect(s.signals.handlerCount()).toBe(0);
    await expect(loopbackFetch(`${s.url}/info`)).rejects.toThrow();
  });

  it("S-HTTP: the audit log gets one JSON line per decision, on disk before the answer, and a restart reads it back", async () => {
    const dir = emptyDir();
    const log = join(dir, "logs", "audit.jsonl");
    const first = await serve(["--audit-log", log]);
    const transport = httpSponsorTransport(first.url, { fetch: loopbackFetch });
    const { signer } = await connectSponsor(transport);
    const account = Keypair.random();
    await signer.sign(closeFeeBump(account, sponsorKey.publicKey()));
    const refused = await rawRequest(`${first.url}/sign`, {
      method: "POST",
      headers: json,
      body: "{}",
    });
    expect(refused.status).toBe(400);
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(lines).toHaveLength(2);
    const records = lines.map((line) => JSON.parse(line) as SponsorAuditRecord);
    expect(records[0]).toMatchObject({
      decision: "signed",
      account: account.publicKey(),
      feeStroops: 300,
    });
    expect(records[1]).toMatchObject({ decision: "refused", code: "CONFIG_INVALID" });
    const stopped = await first.stop();
    expect(stopped.code).toBe(0);
    // One line per decision on standard error too, public data only.
    // The builder bumps the account's sequence number: the transaction's is 101.
    expect(stopped.err).toContain(`signed   ${account.publicKey()} seq 101, fee 300 stroops`);
    expect(stopped.err).toContain("refused  a request that is not a fee bump, CONFIG_INVALID");

    // The restart counts the signature again: the window keeps what was spent.
    const second = await serve(["--audit-log", log]);
    const info = (await (await loopbackFetch(`${second.url}/info`)).json()) as SponsorInfo;
    expect(info.spentInWindowStroops).toBe(300);
    const again = await second.stop();
    expect(flat(again.out)).toContain(`audit log ${log} (2 earlier records read back)`);
  });

  it("S-HTTP: a damaged audit log line stops the start before the secret is read (CONFIG_INVALID, exit 2)", async () => {
    const dir = emptyDir();
    const log = join(dir, "audit.jsonl");
    writeFileSync(log, '{"decision":"signed"\n');
    const r = await dustin(["sponsor", "serve", "--port", "0", "--audit-log", log], {
      env: {},
      signals: new FakeSignals(),
    });
    expect(r.code).toBe(2);
    expect(flat(r.err)).toContain(`Line 1 of the audit log ${log} is not a JSON record`);
    expect(r.err).not.toContain("MISSING_SPONSOR_SECRET");
    // A signed record the service cannot count stops it too, with the secret present.
    writeFileSync(
      log,
      `${JSON.stringify({ decision: "signed", sponsor: sponsorKey.publicKey() })}\n`,
    );
    const bad = await dustin(["sponsor", "serve", "--port", "0", "--audit-log", log], {
      env: { DUSTIN_SPONSOR_SECRET: sponsorKey.secret() },
      signals: new FakeSignals(),
    });
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("CONFIG_INVALID");
    // The log a .env would be is refused outright.
    const env = await dustin(["sponsor", "serve", "--audit-log", join(dir, ".env")], {
      env: { DUSTIN_SPONSOR_SECRET: sponsorKey.secret() },
    });
    expect(env.code).toBe(2);
    expect(env.err).toContain("it is a .env file");
  });

  it("S-HTTP: the kill switch file: while it exists /info says enabled false and every request is SPONSOR_DISABLED (503)", async () => {
    const dir = emptyDir();
    const off = join(dir, "sponsor-off");
    const s = await serve(["--kill-switch-file", off]);
    const sign = () =>
      rawRequest(`${s.url}/sign`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          feeBumpXdr: closeFeeBump(Keypair.random(), sponsorKey.publicKey()).toXDR(),
        }),
      });
    expect((await sign()).status).toBe(200);
    writeFileSync(off, "");
    const refused = await sign();
    expect(refused.status).toBe(503);
    expect(bodyOf(refused.body).error).toMatchObject({
      code: "SPONSOR_DISABLED",
      guard: "kill-switch",
    });
    const info = (await (await loopbackFetch(`${s.url}/info`)).json()) as SponsorInfo;
    expect(info.enabled).toBe(false);
    const r = await s.stop();
    expect(flat(r.out)).toContain(
      `kill switch ${off}: while this file exists every request is refused`,
    );
    expect(existsSync(off)).toBe(true);
  });

  it("S-HTTP: refused flags exit 2: a host other machines reach without --allow-remote, inexact origins, bad ports and limits", async () => {
    const env = { DUSTIN_SPONSOR_SECRET: sponsorKey.secret() };
    const cases: Array<[string[], string]> = [
      [["--host", "0.0.0.0"], "--allow-remote"],
      [["--allow-origin", `${ORIGIN}/`], `Pass --allow-origin ${ORIGIN}.`],
      [["--allow-origin", "*"], "--allow-origin takes an exact origin"],
      [["--port", "70000"], "--port must be a whole number from 0 to 65535"],
      [["--per-close-budget", "0"], "--per-close-budget must be a positive whole number"],
      [["--max-fee-per-tx", "1e6"], "--max-fee-per-tx must be a positive whole number"],
    ];
    for (const [args, words] of cases) {
      const r = await dustin(["sponsor", "serve", ...args], { env, signals: new FakeSignals() });
      expect(r.code, args.join(" ")).toBe(2);
      expect(flat(r.err)).toContain(words);
    }
    // With --allow-remote it starts, and says what that means.
    const remote = await serve(["--host", "0.0.0.0", "--allow-remote"]);
    const r = await remote.stop();
    expect(r.code).toBe(0);
    expect(flat(r.err)).toContain(
      "warning: the sponsor listens on 0.0.0.0, so other machines can reach it",
    );
  });

  it("S-HTTP: DUSTIN_SPONSOR_SECRET from .env works; missing, it exits 2 naming sponsor serve; on argv it is refused", async () => {
    const dir = emptyDir(`DUSTIN_SPONSOR_SECRET=${sponsorKey.secret()}\n`);
    const fromFile = await serve([], { env: {}, cwd: dir });
    expect(flat((await fromFile.stop()).out)).toContain(
      "the secret key in DUSTIN_SPONSOR_SECRET (from .env",
    );
    const missing = await dustin(["sponsor", "serve", "--port", "0"], { env: {} });
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("MISSING_SPONSOR_SECRET");
    expect(flat(missing.err)).toContain(
      "run sponsor serve in a terminal to type it at a hidden prompt",
    );
    const argv = await dustin(["sponsor", "serve", "--audit-log", sponsorKey.secret()], {
      env: {},
    });
    expect(argv.code).toBe(2);
    expect(argv.err).toContain("SECRET_IN_ARGV");
    expect(argv.err).not.toContain(sponsorKey.secret());
  });

  it("S-HTTP: sponsor info prints what a sponsor says about itself; --json prints it as one document", async () => {
    const s = await serve([]);
    const deps = {
      sponsor: { transport: (url: string) => httpSponsorTransport(url, { fetch: loopbackFetch }) },
    };
    const human = await dustin(["sponsor", "info", s.url], deps);
    expect(human.code, human.err).toBe(0);
    expect(flat(human.out)).toContain(`sponsor ${sponsorKey.publicKey()}`);
    expect(flat(human.out)).toContain("enabled yes");
    expect(flat(human.out)).toContain(`--sponsor-url ${s.url}`);
    const machine = await dustin(["sponsor", "info", s.url, "--json"], deps);
    expect(machine.code).toBe(0);
    expect(JSON.parse(machine.out)).toMatchObject({ protocol: 1, sponsor: sponsorKey.publicKey() });
    await s.stop();
    // Nothing listens any more: SPONSOR_UNREACHABLE, exit 3, as an NDJSON error line with --json.
    const gone = await dustin(["sponsor", "info", s.url, "--json"], deps);
    expect(gone.code).toBe(3);
    expect(gone.out).toBe("");
    expect(JSON.parse(gone.err.trim().split("\n").at(-1)!)).toMatchObject({
      type: "error",
      code: "SPONSOR_UNREACHABLE",
    });
  });
});
