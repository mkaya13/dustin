import {
  chmodSync,
  existsSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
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
  killSwitchOn,
  openAuditLog,
  readAuditLog,
  type AuditLogFs,
} from "../../../src/cli/commands/sponsor.js";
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
    expect(flat(bad.err)).toContain(
      `Line 1 of the audit log ${log} is a signature without a valid time, account, sequence number or fee`,
    );
    // The log a .env would be is refused outright.
    const env = await dustin(["sponsor", "serve", "--audit-log", join(dir, ".env")], {
      env: { DUSTIN_SPONSOR_SECRET: sponsorKey.secret() },
    });
    expect(env.code).toBe(2);
    expect(env.err).toContain("it is a .env file");
  });

  it("S-HTTP: a line of the audit log that is not a whole record stops the start, naming the line: a decision neither signed nor refused, no sponsor's G... key, a signature without its fee; a whole record of another sponsor is read back and costs nothing", async () => {
    const dir = emptyDir();
    const log = join(dir, "audit.jsonl");
    const whole = auditRecord("signed", 1);
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ ...whole, decision: "approved" }, 'has a decision that is neither "signed" nor "refused"'],
      [{ ...whole, sponsor: "nobody" }, "names no sponsor's G... key"],
      [{ ...whole, decision: "refused", sponsor: null }, "names no sponsor's G... key"],
      [
        { ...whole, feeStroops: null },
        "is a signature without a valid time, account, sequence number or fee",
      ],
    ];
    for (const [record, words] of cases) {
      // Line 2 is blank: the line named is the file's own.
      writeFileSync(log, `${JSON.stringify(whole)}\n\n${JSON.stringify(record)}\n`);
      const r = await dustin(["sponsor", "serve", "--port", "0", "--audit-log", log], {
        env: {},
        signals: new FakeSignals(),
      });
      expect(r.code, words).toBe(2);
      expect(flat(r.err)).toContain(
        `Line 3 of the audit log ${log} ${words}, so the sponsor cannot tell what it already spent; it does not start.`,
      );
      expect(r.err).not.toContain("MISSING_SPONSOR_SECRET");
    }
    writeFileSync(log, `${JSON.stringify({ ...whole, sponsor: Keypair.random().publicKey() })}\n`);
    const s = await serve(["--audit-log", log]);
    const info = (await (await loopbackFetch(`${s.url}/info`)).json()) as SponsorInfo;
    expect(info.spentInWindowStroops).toBe(0);
    const r = await s.stop();
    expect(flat(r.out)).toContain(`audit log ${log} (1 earlier record read back)`);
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

  it("G-06: the kill switch file is off only while nothing is at its path; a check that fails (a path through a file, a loop of links, a directory it may not read) throws, which the service counts as on", () => {
    const dir = emptyDir();
    const off = join(dir, "sponsor-off");
    expect(killSwitchOn(off)).toBe(false);
    writeFileSync(off, "");
    expect(killSwitchOn(off)).toBe(true);
    mkdirSync(join(dir, "a-directory"));
    expect(killSwitchOn(join(dir, "a-directory"))).toBe(true);
    // existsSync reads each of these as "no file", which switched the sponsor on.
    const throughAFile = join(off, "sponsor-off");
    expect(existsSync(throughAFile)).toBe(false);
    expect(() => killSwitchOn(throughAFile)).toThrow("ENOTDIR");
    const loop = join(dir, "loop");
    symlinkSync(loop, loop);
    expect(existsSync(loop)).toBe(false);
    expect(() => killSwitchOn(loop)).toThrow("ELOOP");
    // A link to nothing is no file: off, as before.
    const dangling = join(dir, "dangling");
    symlinkSync(join(dir, "nothing"), dangling);
    expect(killSwitchOn(dangling)).toBe(false);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "G-06: a kill switch file in a directory the server may not read counts as on",
    () => {
      const dir = join(emptyDir(), "locked");
      mkdirSync(dir);
      chmodSync(dir, 0o000);
      try {
        expect(existsSync(join(dir, "sponsor-off"))).toBe(false);
        expect(() => killSwitchOn(join(dir, "sponsor-off"))).toThrow("EACCES");
      } finally {
        chmodSync(dir, 0o700);
      }
    },
  );

  it("G-06: when sponsor serve cannot check its kill switch file, the sponsor is off (503, /info enabled false), says why once on standard error, and works again once the file can be checked", async () => {
    const dir = emptyDir();
    const blocker = join(dir, "state");
    writeFileSync(blocker, "");
    const off = join(blocker, "sponsor-off");
    const s = await serve(["--kill-switch-file", off]);
    const sign = () =>
      rawRequest(`${s.url}/sign`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          feeBumpXdr: closeFeeBump(Keypair.random(), sponsorKey.publicKey()).toXDR(),
        }),
      });
    for (let i = 0; i < 2; i++) {
      const refused = await sign();
      expect(refused.status).toBe(503);
      expect(bodyOf(refused.body).error).toMatchObject({
        code: "SPONSOR_DISABLED",
        guard: "kill-switch",
      });
    }
    const info = (await (await loopbackFetch(`${s.url}/info`)).json()) as SponsorInfo;
    expect(info.enabled).toBe(false);
    // The path becomes a directory: nothing at the switch's path, so the sponsor is on again.
    rmSync(blocker);
    mkdirSync(blocker);
    expect((await sign()).status).toBe(200);
    const r = await s.stop();
    expect(r.code).toBe(0);
    expect(flat(r.out)).toContain(
      `kill switch ${off}: while this file exists every request is refused (SPONSOR_DISABLED); it cannot be checked now, which counts as on, so the sponsor is OFF`,
    );
    const notes = r.err
      .split("\n")
      .filter(
        (line) => line.includes("the kill switch file") && line.includes("cannot be checked"),
      );
    expect(notes).toEqual([
      `dustin sponsor: the kill switch file ${off} cannot be checked (ENOTDIR: not a directory, stat '${off}'), which counts as on: every request is refused (SPONSOR_DISABLED) until it can be checked`,
    ]);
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
      // Limits that do not fit together, the flags named.
      [
        ["--max-base-fee", "99"],
        "The sponsor limit --max-base-fee (99 stroops) is below 100 stroops, the network's minimum bid per operation",
      ],
      [
        ["--max-fee-per-tx", "150"],
        "The sponsor limit --max-fee-per-tx (150 stroops) is below 200 stroops, the least a fee bump bids",
      ],
      [
        ["--per-day-budget", "1000000"],
        "The sponsor limit --per-close-budget (2000000 stroops, its default) is above --per-day-budget (1000000 stroops)",
      ],
    ];
    for (const [args, words] of cases) {
      const r = await dustin(["sponsor", "serve", ...args], { env, signals: new FakeSignals() });
      expect(r.code, args.join(" ")).toBe(2);
      expect(flat(r.err)).toContain(words);
    }
    // Checked before the secret is asked for.
    const early = await dustin(["sponsor", "serve", "--per-close-budget", "200000000"], {
      env: {},
      signals: new FakeSignals(),
    });
    expect(early.code).toBe(2);
    expect(flat(early.err)).toContain(
      "--per-close-budget (200000000 stroops) is above --per-day-budget (100000000 stroops, its default)",
    );
    expect(early.err).not.toContain("MISSING_SPONSOR_SECRET");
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

  it("S-HTTP: sponsor info shows a sponsor's own text without its control characters: no escape sequence of a sponsor reaches the terminal", async () => {
    const answering = (status: number, body: unknown) => ({
      sponsor: {
        transport: (url: string) =>
          httpSponsorTransport(url, {
            fetch: () =>
              Promise.resolve(
                new Response(JSON.stringify(body), {
                  status,
                  headers: { "content-type": "application/json" },
                }),
              ),
          }),
      },
    });
    const escapes = ["\u001b", "\u0007", "\u009b", "\u007f"];
    const url = "http://127.0.0.1:8787";
    const passphrase = "\u001b]0;owned\u0007\u001b[2JOther network\u009b31m";
    const info = answering(200, { ...sponsorInfoOf(sponsorKey), networkPassphrase: passphrase });
    const human = await dustin(["sponsor", "info", url], info);
    expect(human.code, human.err).toBe(0);
    expect(flat(human.out)).toContain(
      "network �]0;owned��[2JOther network�31m (NOT the testnet: Dustin refuses this sponsor)",
    );
    const machine = await dustin(["sponsor", "info", url, "--json"], info);
    expect((JSON.parse(machine.out) as SponsorInfo).networkPassphrase).toBe(
      "�]0;owned��[2JOther network�31m",
    );
    const off = await dustin(
      ["sponsor", "info", url],
      answering(503, {
        error: { code: "SPONSOR_DISABLED", message: "\u001b[2JOff.", remedy: "\u009b31mWait." },
      }),
    );
    expect(off.code).toBe(3);
    expect(off.err).toContain("�[2JOff.");
    for (const r of [human, machine, off]) {
      for (const escape of escapes) expect(r.out + r.err).not.toContain(escape);
    }
  });
});

/** An audit record of the test's sponsor, as the service writes one. */
function auditRecord(decision: "signed" | "refused", second: number): SponsorAuditRecord {
  const signed = decision === "signed";
  return {
    at: new Date(Date.UTC(2026, 11, 5, 12, 0, second)).toISOString(),
    decision,
    guard: signed ? null : "fee-cap",
    code: signed ? null : "SPONSOR_POLICY_REFUSED",
    reason: signed ? null : "its bid is above the cap",
    sponsor: sponsorKey.publicKey(),
    feeBumpHash: "ab".repeat(32),
    innerHash: "cd".repeat(32),
    account: Keypair.random().publicKey(),
    sequence: String(100 + second),
    operations: ["manageData", "accountMerge"],
    feeStroops: 300,
    spentForAccountStroops: signed ? 300 : 0,
    spentInWindowStroops: signed ? 300 : 0,
  };
}

const NODE_FS: AuditLogFs = {
  write: (fd, bytes, offset, length) => writeSync(fd, bytes, offset, length),
  fsync: (fd) => fsyncSync(fd),
  size: (fd) => fstatSync(fd).size,
  truncate: (fd, length) => ftruncateSync(fd, length),
};

/** An audit log in a new directory whose operations fail as `fault` says while `state.broken`. */
function faultyLog(fault: Partial<AuditLogFs>) {
  const path = join(emptyDir(), "audit.jsonl");
  const state = { broken: false };
  const log = openAuditLog(path, {
    write: (fd, bytes, offset, length) =>
      (state.broken && fault.write ? fault.write : NODE_FS.write)(fd, bytes, offset, length),
    fsync: (fd) => (state.broken && fault.fsync ? fault.fsync : NODE_FS.fsync)(fd),
    truncate: (fd, length) =>
      (state.broken && fault.truncate ? fault.truncate : NODE_FS.truncate)(fd, length),
  });
  return { log, path, state };
}

/** A write that lands half of what it is given the first time, then answers `then()`. */
function halfThen(then: () => number): AuditLogFs["write"] {
  let calls = 0;
  return (fd, bytes, offset, length) => {
    calls += 1;
    return calls === 1 ? writeSync(fd, bytes, offset, Math.ceil(length / 2)) : then();
  };
}

const failure = (message: string, code: string) => Object.assign(new Error(message), { code });

describe("G-07 the audit log of sponsor serve", () => {
  it("G-07: a write that comes up short is continued until the whole record is written, then flushed: every record is one whole line", () => {
    const path = join(emptyDir(), "audit.jsonl");
    const calls: string[] = [];
    const log = openAuditLog(path, {
      // At most 7 bytes per write, as a disk may take.
      write: (fd, bytes, offset, length) => {
        const n = writeSync(fd, bytes, offset, Math.min(length, 7));
        calls.push(`write ${n}`);
        return n;
      },
      fsync: (fd) => {
        calls.push("fsync");
        fsyncSync(fd);
      },
    });
    const records = [auditRecord("signed", 1), auditRecord("refused", 2)];
    for (const record of records) log.append(record);
    log.close();
    expect(readFileSync(path, "utf8")).toBe(records.map((r) => `${JSON.stringify(r)}\n`).join(""));
    expect(readAuditLog(path)).toEqual(records);
    // One flush per record, after its last byte.
    expect(calls.filter((c) => c === "fsync")).toHaveLength(2);
    expect(calls.indexOf("fsync")).toBeGreaterThan(10);
    expect(calls.at(-1)).toBe("fsync");
  });

  it("G-07: a write of no byte, a write or a flush that fails throws, and the log keeps no part of the record: it is cut back, and the next record is a line of its own", () => {
    const cases: Array<[string, Partial<AuditLogFs>, string]> = [
      [
        "a write of no byte after half the record",
        { write: halfThen(() => 0) },
        "the write stopped after",
      ],
      [
        "a write that fails after half the record",
        {
          write: halfThen(() => {
            throw failure("ENOSPC: no space left on device, write", "ENOSPC");
          }),
        },
        "ENOSPC",
      ],
      [
        "a flush that fails after the whole record",
        {
          fsync: () => {
            throw failure("EIO: i/o error, fsync", "EIO");
          },
        },
        "EIO",
      ],
    ];
    for (const [what, fault, why] of cases) {
      const { log, path, state } = faultyLog(fault);
      const first = auditRecord("signed", 1);
      log.append(first);
      const size = statSync(path).size;
      state.broken = true;
      expect(() => log.append(auditRecord("signed", 2)), what).toThrow(why);
      expect(statSync(path).size, what).toBe(size);
      state.broken = false;
      const third = auditRecord("refused", 3);
      log.append(third);
      log.close();
      expect(readAuditLog(path), what).toEqual([first, third]);
    }
  });

  it("G-07: cutting the log back is best effort: when that fails too, the write's own error is thrown", () => {
    const { log, path, state } = faultyLog({
      fsync: () => {
        throw failure("EIO: i/o error, fsync", "EIO");
      },
      truncate: () => {
        throw failure("EROFS: read-only file system, ftruncate", "EROFS");
      },
    });
    state.broken = true;
    expect(() => log.append(auditRecord("signed", 1))).toThrow("EIO: i/o error, fsync");
    log.close();
    // The record was written whole before its flush failed: it counts again at a start, which
    // overstates what was spent rather than understate it.
    expect(readAuditLog(path)).toHaveLength(1);
  });

  it("G-07: when part of a record stays because the log cannot be cut back, the next record starts a line of its own, and a start refuses the part left, naming its line", () => {
    const { log, path, state } = faultyLog({
      write: halfThen(() => {
        throw failure("ENOSPC: no space left on device, write", "ENOSPC");
      }),
      truncate: () => {
        throw failure("EROFS: read-only file system, ftruncate", "EROFS");
      },
    });
    const first = auditRecord("signed", 1);
    log.append(first);
    state.broken = true;
    expect(() => log.append(auditRecord("signed", 2))).toThrow("ENOSPC");
    state.broken = false;
    const third = auditRecord("refused", 3);
    log.append(third);
    const fourth = auditRecord("signed", 4);
    log.append(fourth);
    log.close();
    const lines = readFileSync(path, "utf8").split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe(JSON.stringify(first));
    expect(JSON.stringify(auditRecord("signed", 2)).startsWith(lines[1]!.slice(0, 20))).toBe(true);
    expect(() => JSON.parse(lines[1]!) as unknown).toThrow();
    expect(lines.slice(2)).toEqual([JSON.stringify(third), JSON.stringify(fourth), ""]);
    expect(() => readAuditLog(path)).toThrow(`Line 2 of the audit log ${path}`);
  });

  it("G-07: when sponsor serve cannot write its audit log, it answers 403 audit-log, says why on standard error, keeps no part of the record, and signs again once it can", async () => {
    const log = join(emptyDir(), "audit.jsonl");
    let broken = false;
    const s = await serve(["--audit-log", log], {
      sponsor: {
        auditLogFs: {
          fsync: (fd) => {
            if (broken) throw failure("ENOSPC: no space left on device, fsync", "ENOSPC");
            fsyncSync(fd);
          },
        },
      },
    });
    const account = Keypair.random();
    const feeBumps: string[] = [];
    const sign = (sequence: string) => {
      const feeBumpXdr = closeFeeBump(account, sponsorKey.publicKey(), sequence).toXDR();
      feeBumps.push(feeBumpXdr);
      return rawRequest(`${s.url}/sign`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({ feeBumpXdr }),
      });
    };
    broken = true;
    const withheld = await sign("100");
    expect(withheld.status).toBe(403);
    expect(bodyOf(withheld.body).error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      guard: "audit-log",
    });
    expect(bodyOf(withheld.body).error!.message).toContain("its signature was withheld");
    const notOne = await rawRequest(`${s.url}/sign`, { method: "POST", headers: json, body: "{}" });
    expect(notOne.status).toBe(403);
    expect(readFileSync(log, "utf8")).toBe("");
    broken = false;
    expect((await sign("101")).status).toBe(200);
    const r = await s.stop();
    expect(r.code).toBe(0);
    expect(readAuditLog(log).map((record) => [record.decision, record.sequence])).toEqual([
      ["signed", "102"],
    ]);
    // One line each on standard error, the refusals' as the others: public data only.
    const lines = r.err.split("\n").filter((line) => line.startsWith("dustin sponsor: "));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^dustin sponsor: \S+ refused {2}/);
    expect(
      lines[0]!.endsWith(
        `refused  ${account.publicKey()} seq 101, audit-log: the audit log ${log} could not be written (ENOSPC: no space left on device, fsync), so the signature was withheld`,
      ),
    ).toBe(true);
    expect(lines[1]).toContain(
      `refused  a request that is not a fee bump, audit-log: the audit log ${log} could not be written (ENOSPC: no space left on device, fsync); the request was refused anyway (CONFIG_INVALID: The request is not a sponsor request`,
    );
    expect(lines[2]).toContain(`signed   ${account.publicKey()} seq 102, fee 300 stroops`);
    for (const form of secretForms(sponsorKey)) expect(r.out + r.err).not.toContain(form);
    for (const feeBumpXdr of feeBumps) expect(r.err).not.toContain(feeBumpXdr);
  });
});
