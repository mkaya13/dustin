import {
  Account,
  FeeBumpTransaction,
  Keypair,
  MuxedAccount,
  Networks,
  Operation,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DustinError } from "../../../src/errors/dustin-error.js";
import type { FetchLike } from "../../../src/reader/horizon-json.js";
import { hashHex } from "../../../src/sponsor/fee-bump.js";
import type {
  SponsorAuditRecord,
  SponsorInfo,
  SponsorSignRequest,
  SponsorSignResult,
  SponsorTransport,
} from "../../../src/sponsor/protocol.js";
import {
  connectSponsor,
  httpSponsorTransport,
  sponsorSigner,
} from "../../../src/sponsor/remote.js";
import {
  DEFAULT_SPONSOR_LIMITS,
  createSponsorService,
  type SponsorServiceOptions,
} from "../../../src/sponsor/service.js";
import { isSignedBy } from "../../../src/sponsor/signatures.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";

// Story E6-S2, the closing side of the sponsor: sponsorSigner() (the Signer for
// signers.feeSponsor), connectSponsor() and httpSponsorTransport(). The sponsor behind them is the
// in-process service of test/unit/sponsor/service.test.ts, reached directly or through a fetch that
// serves the protocol as `dustin sponsor serve` does (decision I2-05).

const TESTNET = Networks.TESTNET;
const BASE = "http://127.0.0.1:8787";
const NOW = Date.parse("2026-12-05T12:00:00Z");
const sponsor = Keypair.random();
const account = Keypair.random();
const other = Keypair.random();
const destination = Keypair.random();

afterEach(() => {
  vi.useRealTimers();
});

function setupService(options: Partial<SponsorServiceOptions> = {}) {
  const records: SponsorAuditRecord[] = [];
  const service = createSponsorService({
    signer: keypairSigner(sponsor),
    now: () => NOW,
    audit: (r) => {
      records.push(r);
    },
    ...options,
  });
  return { service, records };
}

/** A fee bump as the executor builds one: the sponsor's, around a signed removal and merge. */
function feeBump(
  o: { feeSource?: string; baseFee?: number; sign?: boolean; network?: string } = {},
): FeeBumpTransaction {
  const network = o.network ?? TESTNET;
  const inner = new TransactionBuilder(new Account(account.publicKey(), "100"), {
    fee: "0",
    networkPassphrase: network,
    timebounds: { minTime: 0, maxTime: Math.floor(NOW / 1000) + 120 },
  })
    .addOperation(Operation.manageData({ name: "note", value: null }))
    .addOperation(Operation.accountMerge({ destination: destination.publicKey() }))
    .build();
  if (o.sign !== false) inner.sign(account);
  return TransactionBuilder.buildFeeBumpTransaction(
    o.feeSource ?? sponsor.publicKey(),
    String(o.baseFee ?? 100),
    inner,
    network,
  );
}

const INFO: SponsorInfo = {
  protocol: 1,
  sponsor: sponsor.publicKey(),
  networkPassphrase: TESTNET,
  enabled: true,
  limits: { ...DEFAULT_SPONSOR_LIMITS },
  allowedOperations: [
    "cancel-offer",
    "sell-balance-for-xlm",
    "return-or-send-balance",
    "remove-trustline",
    "remove-data-entry",
    "merge-account",
  ],
  spentInWindowStroops: 0,
};

/** A transport that must not be asked anything, and one that answers `answer` to every sign. */
function answering(answer: unknown) {
  return {
    info: vi.fn(() => Promise.resolve(INFO)),
    sign: vi.fn(() => Promise.resolve(answer as SponsorSignResult)),
  };
}

/** The error a promise rejects with. */
async function failure(promise: Promise<unknown>): Promise<DustinError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DustinError) return error;
    throw error;
  }
  throw new Error("expected a rejection");
}

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
  signal: boolean;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/**
 * A fetch that serves the sponsor protocol from `transport` as `dustin sponsor serve` does
 * (decision I2-05: refusals with status 403 for a guard, 503 for the kill switch, 400 for a
 * request that is not one), and records every call.
 */
function serving(transport: SponsorTransport) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({
      url,
      method: init.method ?? "GET",
      headers: { ...(init.headers as Record<string, string>) },
      body: init.body as string | undefined,
      signal: init.signal instanceof AbortSignal,
    });
    const path = new URL(url).pathname;
    try {
      if (path.endsWith("/info") && init.method === "GET") return json(200, await transport.info());
      if (path.endsWith("/sign") && init.method === "POST") {
        return json(
          200,
          await transport.sign(JSON.parse(init.body as string) as SponsorSignRequest),
        );
      }
      return new Response("Not Found", { status: 404 });
    } catch (error) {
      if (!(error instanceof DustinError)) throw error;
      const status =
        error.code === "SPONSOR_DISABLED" ? 503 : error.code === "CONFIG_INVALID" ? 400 : 403;
      const guard = error.details?.guard;
      return json(status, {
        error: {
          code: error.code,
          message: error.message,
          ...(typeof guard === "string" ? { guard } : {}),
          ...(error.remedy !== undefined ? { remedy: error.remedy } : {}),
        },
      });
    }
  };
  return { fetch, calls };
}

/** A fetch that answers every request with `respond()`, for the answers a sponsor should not give. */
function replying(respond: () => Response | Promise<Response>): FetchLike {
  return () => Promise.resolve(respond());
}

describe("sponsorSigner", () => {
  it("asks an in-process sponsor service for its signature and adds only that signature", async () => {
    const { service, records } = setupService();
    const signer = sponsorSigner(service, await service.info());
    const bump = feeBump();
    await signer.sign(bump);
    expect(signer.publicKey()).toBe(sponsor.publicKey());
    expect(bump.signatures).toHaveLength(1);
    expect(isSignedBy(bump, sponsor.publicKey())).toBe(true);
    expect(bump.innerTransaction.signatures).toHaveLength(1);
    expect(records.map((r) => [r.decision, r.feeBumpHash])).toEqual([["signed", hashHex(bump)]]);
  });

  it("refuses a plain transaction, a fee bump of another fee source and one of another network before it asks the sponsor", async () => {
    const transport = answering({});
    const signer = sponsorSigner(transport, INFO);
    const cases: Array<[string, FeeBumpTransaction | FeeBumpTransaction["innerTransaction"]]> = [
      ["WRONG_SIGNER", feeBump().innerTransaction],
      ["WRONG_SIGNER", feeBump({ feeSource: other.publicKey() })],
      ["MAINNET_REFUSED", feeBump({ network: Networks.PUBLIC })],
    ];
    for (const [code, tx] of cases) {
      const error = await failure(Promise.resolve(signer.sign(tx)));
      expect(error.code).toBe(code);
      expect(tx.signatures).toHaveLength(tx instanceof FeeBumpTransaction ? 0 : 1);
    }
    const wrongSource = await failure(
      Promise.resolve(signer.sign(feeBump({ feeSource: other.publicKey() }))),
    );
    expect(wrongSource).toMatchObject({ stage: "sponsor" });
    expect(wrongSource.message).toContain(other.publicKey());
    expect(transport.sign).not.toHaveBeenCalled();
  });

  it("refuses an info without a classic sponsor account or of another network", () => {
    const muxed = new MuxedAccount(new Account(sponsor.publicKey(), "1"), "7").accountId();
    for (const bad of ["", "GABC", muxed, sponsor.secret()]) {
      let thrown: unknown;
      try {
        sponsorSigner(answering({}), { ...INFO, sponsor: bad });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toMatchObject({ code: "CONFIG_INVALID", stage: "config" });
      expect(JSON.stringify(thrown)).not.toContain(sponsor.secret());
    }
    expect(() =>
      sponsorSigner(answering({}), { ...INFO, networkPassphrase: Networks.PUBLIC }),
    ).toThrow(expect.objectContaining({ code: "MAINNET_REFUSED" }));
  });

  it("throws the sponsor's refusals as they are and adds nothing", async () => {
    const off = setupService({ killSwitch: () => true });
    const disabled = await failure(
      Promise.resolve(sponsorSigner(off.service, INFO).sign(feeBump())),
    );
    expect(disabled).toMatchObject({ code: "SPONSOR_DISABLED", details: { guard: "kill-switch" } });

    const { service } = setupService();
    const unsigned = feeBump({ sign: false });
    const refused = await failure(Promise.resolve(sponsorSigner(service, INFO).sign(unsigned)));
    expect(refused).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      stage: "sponsor",
      details: { guard: "proof-of-control" },
    });
    expect(unsigned.signatures).toHaveLength(0);
  });

  it("turns a transport failure that is not a DustinError into SPONSOR_UNREACHABLE and keeps it as the cause", async () => {
    const transport = {
      info: () => Promise.resolve(INFO),
      sign: () => Promise.reject(new Error("socket hang up")),
    };
    const error = await failure(Promise.resolve(sponsorSigner(transport, INFO).sign(feeBump())));
    expect(error).toMatchObject({ code: "SPONSOR_UNREACHABLE", stage: "sponsor" });
    expect(error.message).toBe(
      "The sponsor's transport failed (socket hang up); nothing was added to the fee bump.",
    );
    expect((error.cause as Error).message).toBe("socket hang up");
  });

  it("accepts only the same fee bump with a valid signature of the sponsor, and adds nothing otherwise", async () => {
    const asked = feeBump();
    const copy = () => TransactionBuilder.fromXDR(asked.toXDR(), TESTNET) as FeeBumpTransaction;
    const signedBy = (...keys: Keypair[]) => {
      const c = copy();
      for (const key of keys) c.sign(key);
      return c.toXDR();
    };
    const higherBid = feeBump({ baseFee: 200 });
    higherBid.sign(sponsor);
    const otherNetwork = copy();
    otherNetwork.addDecoratedSignature(
      sponsor.signDecorated(
        (TransactionBuilder.fromXDR(asked.toXDR(), Networks.PUBLIC) as FeeBumpTransaction).hash(),
      ),
    );
    const cases: Array<[unknown, string]> = [
      [null, "The sponsor answered without a signed fee bump"],
      [{}, "The sponsor answered without a signed fee bump"],
      [{ signedFeeBumpXdr: " " }, "The sponsor answered without a signed fee bump"],
      [{ signedFeeBumpXdr: "not xdr" }, "The sponsor's answer is not a transaction envelope"],
      [
        { signedFeeBumpXdr: asked.innerTransaction.toXDR() },
        `The sponsor answered another transaction (hash ${hashHex(asked.innerTransaction)}, not ${hashHex(asked)}); none of its signatures was added.`,
      ],
      [
        { signedFeeBumpXdr: higherBid.toXDR() },
        `The sponsor answered another transaction (hash ${hashHex(higherBid)}, not ${hashHex(asked)}); none of its signatures was added.`,
      ],
      [{ signedFeeBumpXdr: signedBy() }, "carries no valid signature of"],
      [{ signedFeeBumpXdr: signedBy(other) }, "carries no valid signature of"],
      [{ signedFeeBumpXdr: otherNetwork.toXDR() }, "carries no valid signature of"],
    ];
    for (const [answer, why] of cases) {
      const error = await failure(
        Promise.resolve(sponsorSigner(answering(answer), INFO).sign(asked)),
      );
      expect(error, why).toMatchObject({
        code: "SPONSOR_UNREACHABLE",
        stage: "sponsor",
        retryable: false,
        verdict: "stop",
      });
      expect(error.message, why).toContain(why);
      expect(asked.signatures).toHaveLength(0);
    }
  });

  it("keeps the sponsor's own signature once, under the sponsor key's hint, from an answer that carries others", async () => {
    const asked = feeBump();
    const answer = TransactionBuilder.fromXDR(asked.toXDR(), TESTNET) as FeeBumpTransaction;
    answer.sign(other);
    answer.sign(sponsor);
    answer.sign(sponsor);
    await sponsorSigner(answering({ signedFeeBumpXdr: answer.toXDR() }), INFO).sign(asked);
    expect(asked.signatures).toHaveLength(1);
    expect(isSignedBy(asked, sponsor.publicKey())).toBe(true);

    const misHinted = feeBump();
    const reply = TransactionBuilder.fromXDR(misHinted.toXDR(), TESTNET) as FeeBumpTransaction;
    reply.addDecoratedSignature(
      new xdr.DecoratedSignature({
        hint: other.signatureHint(),
        signature: sponsor.sign(misHinted.hash()),
      }),
    );
    await sponsorSigner(answering({ signedFeeBumpXdr: reply.toXDR() }), INFO).sign(misHinted);
    expect(misHinted.signatures).toHaveLength(1);
    expect(isSignedBy(misHinted, sponsor.publicKey())).toBe(true);
  });
});

describe("connectSponsor", () => {
  it("returns a sponsor's info, a copy holding only the protocol's fields, and a signer for it", async () => {
    const { service, records } = setupService();
    const raw = await service.info();
    const transport: SponsorTransport = {
      info: () => Promise.resolve({ ...raw, operator: "someone" } as SponsorInfo),
      sign: (request) => service.sign(request),
    };
    const { info, signer } = await connectSponsor(transport);
    expect(info).toEqual(raw);
    expect(info).not.toHaveProperty("operator");
    expect(info.limits).not.toBe(raw.limits);
    expect(info.allowedOperations).not.toBe(raw.allowedOperations);
    expect(signer.publicKey()).toBe(sponsor.publicKey());
    const bump = feeBump();
    await signer.sign(bump);
    expect(isSignedBy(bump, info.sponsor)).toBe(true);
    expect(records).toHaveLength(1);
  });

  it("refuses a sponsor of another network with MAINNET_REFUSED and one switched off with SPONSOR_DISABLED", async () => {
    const mainnet = await failure(
      connectSponsor({
        info: () => Promise.resolve({ ...INFO, networkPassphrase: Networks.PUBLIC }),
        sign: vi.fn(),
      }),
    );
    expect(mainnet).toMatchObject({ code: "MAINNET_REFUSED", stage: "sponsor" });

    const { service } = setupService({ killSwitch: () => true });
    const disabled = await failure(connectSponsor(service));
    expect(disabled).toMatchObject({
      code: "SPONSOR_DISABLED",
      stage: "sponsor",
      details: { guard: "kill-switch" },
    });
  });

  it("answers SPONSOR_UNREACHABLE for another protocol version and for an info that is not the protocol", async () => {
    const secret = sponsor.secret();
    const muxed = new MuxedAccount(new Account(sponsor.publicKey(), "1"), "7").accountId();
    const cases: Array<[string, unknown]> = [
      ["no info", null],
      ["a list", [INFO]],
      ["a text", "ok"],
      ["no protocol version", { ...INFO, protocol: undefined }],
      ["protocol 2", { ...INFO, protocol: 2 }],
      ['protocol "1"', { ...INFO, protocol: "1" }],
      ["no sponsor", { ...INFO, sponsor: undefined }],
      ["a muxed sponsor", { ...INFO, sponsor: muxed }],
      ["a secret key as the sponsor", { ...INFO, sponsor: secret }],
      ["no network", { ...INFO, networkPassphrase: 7 }],
      ["enabled as text", { ...INFO, enabled: "true" }],
      ["no limits", { ...INFO, limits: null }],
      ["a limit of 0", { ...INFO, limits: { ...INFO.limits, windowSeconds: 0 } }],
      ["a fractional limit", { ...INFO, limits: { ...INFO.limits, perDayBudgetStroops: 1.5 } }],
      ["a limit as text", { ...INFO, limits: { ...INFO.limits, maxBaseFeeStroops: "100" } }],
      [
        "a missing limit",
        { ...INFO, limits: { ...INFO.limits, perCloseBudgetStroops: undefined } },
      ],
      ["an unknown shape", { ...INFO, allowedOperations: [...INFO.allowedOperations, "payment"] }],
      ["shapes as text", { ...INFO, allowedOperations: "all" }],
      ["a negative spend", { ...INFO, spentInWindowStroops: -1 }],
    ];
    for (const [name, answer] of cases) {
      const transport = { info: () => Promise.resolve(answer as SponsorInfo), sign: vi.fn() };
      const error = await failure(connectSponsor(transport));
      expect(error, name).toMatchObject({ code: "SPONSOR_UNREACHABLE", stage: "sponsor" });
      expect(JSON.stringify(error), name).not.toContain(secret);
      expect(transport.sign).not.toHaveBeenCalled();
    }
    const newer = await failure(
      connectSponsor({
        info: () => Promise.resolve({ ...INFO, protocol: 2 } as unknown as SponsorInfo),
        sign: vi.fn(),
      }),
    );
    expect(newer.message).toBe(
      "The sponsor speaks sponsor protocol 2; this Dustin speaks protocol 1, so nothing was asked of it.",
    );
    expect(newer.details).toEqual({ protocol: 2 });
  });

  it("passes the transport's DustinErrors through and turns its other failures into SPONSOR_UNREACHABLE", async () => {
    const refusal = new DustinError("SPONSOR_DISABLED", "off", { stage: "sponsor" });
    expect(
      await failure(connectSponsor({ info: () => Promise.reject(refusal), sign: vi.fn() })),
    ).toBe(refusal);
    const error = await failure(
      connectSponsor({ info: () => Promise.reject(new TypeError("boom")), sign: vi.fn() }),
    );
    expect(error).toMatchObject({ code: "SPONSOR_UNREACHABLE", stage: "sponsor" });
    expect(error.message).toBe("The sponsor's transport failed (boom).");
  });
});

describe("httpSponsorTransport", () => {
  it("speaks the protocol: GET <base>/info, then POST <base>/sign with the fee bump's XDR as JSON", async () => {
    const { service, records } = setupService();
    const server = serving(service);
    const before = await service.info();
    const { info, signer } = await connectSponsor(
      httpSponsorTransport(`${BASE}/`, { fetch: server.fetch }),
    );
    expect(info).toEqual(before);
    const bump = feeBump();
    const unsigned = bump.toXDR();
    await signer.sign(bump);
    expect(isSignedBy(bump, sponsor.publicKey())).toBe(true);
    expect(server.calls).toEqual([
      {
        url: `${BASE}/info`,
        method: "GET",
        headers: { accept: "application/json" },
        body: undefined,
        signal: true,
      },
      {
        url: `${BASE}/sign`,
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ feeBumpXdr: unsigned }),
        signal: true,
      },
    ]);
    expect(records.map((r) => r.feeBumpHash)).toEqual([hashHex(bump)]);
  });

  it("uses the global fetch when none is given", async () => {
    const server = serving(setupService().service);
    vi.stubGlobal("fetch", server.fetch);
    expect(await httpSponsorTransport(BASE).info()).toMatchObject({ sponsor: sponsor.publicKey() });
    expect(server.calls.map((c) => c.url)).toEqual([`${BASE}/info`]);
  });

  it("drops trailing slashes and keeps the base path", async () => {
    const cases: Array<[string, string]> = [
      [BASE, `${BASE}/info`],
      [`${BASE}///`, `${BASE}/info`],
      [`${BASE}/?`, `${BASE}/info`],
      [`${BASE}/#`, `${BASE}/info`],
      ["https://sponsor.example.org/dustin/", "https://sponsor.example.org/dustin/info"],
    ];
    for (const [base, url] of cases) {
      const server = serving(setupService().service);
      await httpSponsorTransport(base, { fetch: server.fetch }).info();
      expect(
        server.calls.map((c) => c.url),
        base,
      ).toEqual([url]);
    }
  });

  it("refuses a base URL that is not plain http or https, and a timeout that is not a whole number of milliseconds", () => {
    const badUrls = [
      "",
      "127.0.0.1:8787",
      "ftp://127.0.0.1/",
      "javascript:alert(1)",
      "http://builder:hunter2@127.0.0.1:8787",
      `${BASE}/?key=1`,
      `${BASE}/#top`,
    ];
    for (const url of badUrls) {
      let thrown: unknown;
      try {
        httpSponsorTransport(url);
      } catch (error) {
        thrown = error;
      }
      expect(thrown, url).toMatchObject({ code: "CONFIG_INVALID", stage: "config" });
      expect(JSON.stringify(thrown)).not.toContain("hunter2");
    }
    for (const timeoutMs of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 31]) {
      expect(() => httpSponsorTransport(BASE, { timeoutMs }), String(timeoutMs)).toThrow(
        expect.objectContaining({ code: "CONFIG_INVALID", stage: "config" }),
      );
    }
    expect(() => httpSponsorTransport(BASE, { timeoutMs: 1 })).not.toThrow();
    expect(() => httpSponsorTransport(BASE, { timeoutMs: 2 ** 31 - 1 })).not.toThrow();
  });

  it("raises a refusal body as the DustinError of its code whatever the status, with its guard, its remedy and the status", async () => {
    const cases: Array<[number, Record<string, unknown>, Record<string, unknown>]> = [
      [
        403,
        {
          code: "SPONSOR_POLICY_REFUSED",
          message: "Too dear.",
          guard: "fee-cap",
          remedy: "Bid less.",
        },
        {
          code: "SPONSOR_POLICY_REFUSED",
          message: "Too dear.",
          remedy: "Bid less.",
          details: { guard: "fee-cap", httpStatus: 403 },
        },
      ],
      [
        503,
        { code: "SPONSOR_DISABLED", message: "Off.", guard: "kill-switch" },
        { code: "SPONSOR_DISABLED", details: { guard: "kill-switch", httpStatus: 503 } },
      ],
      [
        400,
        { code: "CONFIG_INVALID", message: "Not a request." },
        { code: "CONFIG_INVALID", message: "Not a request.", details: { httpStatus: 400 } },
      ],
      [
        403,
        { code: "MAINNET_REFUSED", message: "Testnet only." },
        { code: "MAINNET_REFUSED", details: { httpStatus: 403 } },
      ],
      [
        200,
        { code: "SPONSOR_POLICY_REFUSED", message: "Not recorded.", guard: "audit-log" },
        { code: "SPONSOR_POLICY_REFUSED", details: { guard: "audit-log", httpStatus: 200 } },
      ],
      [
        403,
        { code: "SPONSOR_POLICY_REFUSED", guard: "made-up", remedy: 7 },
        {
          code: "SPONSOR_POLICY_REFUSED",
          message: "The sponsor refused the request (SPONSOR_POLICY_REFUSED).",
          remedy: undefined,
          details: { httpStatus: 403 },
        },
      ],
    ];
    for (const [status, body, expected] of cases) {
      const transport = httpSponsorTransport(BASE, {
        fetch: replying(() => json(status, { error: body })),
      });
      const signing = await failure(transport.sign({ feeBumpXdr: "AAAA" }));
      expect(signing, JSON.stringify(body)).toMatchObject({ ...expected, stage: "sponsor" });
      expect(signing.details).toEqual(expected.details);
      const reading = await failure(transport.info());
      expect(reading.code).toBe(expected.code);
    }
  });

  it("carries a sponsor's text into its messages, errors and info without control characters, and at most 1,000 characters of it", async () => {
    const controls = (text: string) =>
      [...text].filter((c) => {
        const code = c.codePointAt(0)!;
        return code < 0x20 || (code >= 0x7f && code <= 0x9f);
      });
    // A title change (OSC ... BEL), a screen clear, a C1 CSI, DEL and a line break.
    const hostile = "Refused.\u001b]0;owned\u0007\u001b[2J\u009b31m\u007f\n";
    const clean = "Refused.�]0;owned��[2J�31m��";
    const refusing = (body: Record<string, unknown>, status = 403) =>
      httpSponsorTransport(BASE, { fetch: replying(() => json(status, { error: body })) });
    const refused = await failure(
      refusing({
        code: "SPONSOR_POLICY_REFUSED",
        message: hostile,
        remedy: hostile,
        guard: "fee-cap",
      }).sign({ feeBumpXdr: "AAAA" }),
    );
    expect(refused).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      message: clean,
      remedy: clean,
      details: { guard: "fee-cap", httpStatus: 403 },
    });
    // Cut after 1,000 characters (an emoji is one), an ellipsis marking the cut.
    const long = await failure(
      refusing({ code: "SPONSOR_DISABLED", message: `${"🙂".repeat(1000)}x` }, 503).info(),
    );
    expect(long.message).toBe(`${"🙂".repeat(1000)}…`);
    const exact = await failure(
      refusing({ code: "SPONSOR_DISABLED", message: "é".repeat(1000) }, 503).info(),
    );
    expect(exact.message).toBe("é".repeat(1000));

    // The info: its network passphrase, shown by messages and `dustin sponsor info`.
    const withInfo = (fields: Record<string, unknown>) =>
      httpSponsorTransport(BASE, { fetch: replying(() => json(200, { ...INFO, ...fields })) });
    const info = await withInfo({ networkPassphrase: `\u001b[31m${TESTNET}` }).info();
    expect(info.networkPassphrase).toBe(`�[31m${TESTNET}`);
    const mainnet = await failure(
      connectSponsor(withInfo({ networkPassphrase: `\u001b[31m${TESTNET}` })),
    );
    expect(mainnet.code).toBe("MAINNET_REFUSED");
    expect(mainnet.message).toContain(`signs for another network ("�[31m${TESTNET}")`);
    // Replaced, never dropped: no other passphrase becomes the testnet's.
    const hidden = TESTNET.replace(" ", "\u0000 ");
    expect(await failure(connectSponsor(withInfo({ networkPassphrase: hidden })))).toMatchObject({
      code: "MAINNET_REFUSED",
    });
    expect((await connectSponsor(withInfo({}))).info.networkPassphrase).toBe(TESTNET);
    const version = await failure(withInfo({ protocol: "2\u001b[2J" }).info());
    expect(version.message).toContain('speaks sponsor protocol "2�[2J"');
    expect(version.details).toMatchObject({ protocol: "2�[2J" });

    // A signature's hashes, and a transport's own failure.
    const signed = await httpSponsorTransport(BASE, {
      fetch: replying(() =>
        json(200, {
          signedFeeBumpXdr: "AAAA",
          hash: "\u001b[1m",
          innerHash: "\u009b1m",
          feeStroops: 300,
        }),
      ),
    }).sign({ feeBumpXdr: "AAAA" });
    expect(signed).toMatchObject({ hash: "�[1m", innerHash: "�1m" });
    const broken = await failure(
      connectSponsor({
        info: () => Promise.reject(new Error("\u001b[31mdown")),
        sign: () => Promise.reject(new Error("never asked")),
      }),
    );
    expect(broken.message).toBe("The sponsor's transport failed (�[31mdown).");
    for (const error of [refused, long, mainnet, version, broken]) {
      expect(controls(`${error.message}${error.remedy ?? ""}`)).toEqual([]);
    }
  });

  it("carries a refusal of the service through HTTP with its guard and its message", async () => {
    const { service } = setupService();
    const { signer } = await connectSponsor(
      httpSponsorTransport(BASE, { fetch: serving(service).fetch }),
    );
    const unsigned = feeBump({ sign: false });
    const error = await failure(Promise.resolve(signer.sign(unsigned)));
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      stage: "sponsor",
      details: { guard: "proof-of-control", httpStatus: 403 },
    });
    expect(error.message).toMatch(
      /^The sponsor's policy refuses this fee bump \(proof-of-control\)/,
    );
    expect(unsigned.signatures).toHaveLength(0);

    const off = setupService({ killSwitch: () => true });
    const disabled = await failure(
      httpSponsorTransport(BASE, { fetch: serving(off.service).fetch }).sign({
        feeBumpXdr: feeBump().toXDR(),
      }),
    );
    expect(disabled).toMatchObject({
      code: "SPONSOR_DISABLED",
      details: { guard: "kill-switch", httpStatus: 503 },
    });
  });

  it("turns what is not the protocol into SPONSOR_UNREACHABLE, retryable only when another try may pass", async () => {
    const brokenBody = {
      status: 200,
      ok: true,
      text: () => Promise.reject(new Error("terminated")),
    } as unknown as Response;
    const cases: Array<[string, "info" | "sign", FetchLike, boolean, string]> = [
      [
        "no connection",
        "sign",
        () => Promise.reject(new TypeError("fetch failed")),
        true,
        `The sponsor at ${BASE}/sign cannot be reached (fetch failed)`,
      ],
      [
        "a body cut off",
        "sign",
        replying(() => brokenBody),
        true,
        "cannot be reached (terminated)",
      ],
      [
        "HTTP 500",
        "sign",
        replying(() => new Response("Internal Server Error", { status: 500 })),
        true,
        `The sponsor at ${BASE}/sign answered HTTP 500 without a sponsor refusal`,
      ],
      ["HTTP 429", "info", replying(() => new Response(null, { status: 429 })), true, "HTTP 429"],
      [
        "HTTP 502 with an unknown code",
        "sign",
        replying(() => json(502, { error: { code: "INTERNAL", message: "x" } })),
        true,
        "HTTP 502",
      ],
      [
        "HTTP 404",
        "info",
        replying(() => new Response("Not Found", { status: 404 })),
        false,
        "HTTP 404",
      ],
      [
        "HTTP 401 with an unknown code",
        "sign",
        replying(() => json(401, { error: { code: "UNAUTHORIZED", message: "x" } })),
        false,
        "HTTP 401",
      ],
      [
        "HTML",
        "info",
        replying(() => new Response("<html></html>", { status: 200 })),
        false,
        "with a body that is not JSON",
      ],
      [
        "an empty body",
        "sign",
        replying(() => new Response("", { status: 200 })),
        false,
        "not JSON",
      ],
      [
        "an empty object",
        "sign",
        replying(() => json(200, {})),
        false,
        `The sponsor at ${BASE} answered a signature that is not the sponsor protocol`,
      ],
      [
        "a hash that is not text",
        "sign",
        replying(() =>
          json(200, { signedFeeBumpXdr: "AAAA", hash: 1, innerHash: "x", feeStroops: 300 }),
        ),
        false,
        "a signature that is not the sponsor protocol",
      ],
      [
        "a list",
        "info",
        replying(() => json(200, [INFO])),
        false,
        `The sponsor at ${BASE} answered an info that is not the sponsor protocol (not a JSON object)`,
      ],
      [
        "protocol 2",
        "info",
        replying(() => json(200, { ...INFO, protocol: 2 })),
        false,
        `The sponsor at ${BASE} speaks sponsor protocol 2`,
      ],
    ];
    for (const [name, route, fetch, retryable, why] of cases) {
      const transport = httpSponsorTransport(BASE, { fetch });
      const error = await failure(
        route === "info" ? transport.info() : transport.sign({ feeBumpXdr: "AAAA" }),
      );
      expect(error, name).toMatchObject({
        code: "SPONSOR_UNREACHABLE",
        stage: "sponsor",
        retryable,
        verdict: retryable ? "retry-same" : "stop",
      });
      expect(error.message, name).toContain(why);
    }
  });

  it("abandons a request that gets no answer within timeoutMs (default 30 s) with a retryable SPONSOR_UNREACHABLE", async () => {
    vi.useFakeTimers();
    for (const [timeoutMs, wait] of [
      [undefined, 30_000],
      [50, 50],
    ] as const) {
      let signal: AbortSignal | undefined;
      const hanging: FetchLike = (_url, init) =>
        new Promise((_resolve, reject) => {
          signal = init?.signal ?? undefined;
          signal?.addEventListener("abort", () => {
            reject(new DOMException("This operation was aborted", "AbortError"));
          });
        });
      const transport = httpSponsorTransport(BASE, {
        fetch: hanging,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
      });
      const pending = failure(transport.sign({ feeBumpXdr: "AAAA" }));
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const error = await pending;
      expect(signal?.aborted).toBe(true);
      expect(error).toMatchObject({
        code: "SPONSOR_UNREACHABLE",
        stage: "sponsor",
        retryable: true,
        verdict: "retry-same",
        details: { url: `${BASE}/sign` },
      });
      expect(error.message).toBe(
        `The sponsor at ${BASE}/sign did not answer within ${wait} ms: a signature it may have made never arrived.`,
      );
    }
  });

  it("clears its timer once the sponsor answers or fails", async () => {
    vi.useFakeTimers();
    const answer = (status: number, text: string) =>
      ({ status, ok: status < 300, text: () => Promise.resolve(text) }) as unknown as Response;
    const transport = (fetch: FetchLike) => httpSponsorTransport(BASE, { fetch });
    await transport(replying(() => answer(200, JSON.stringify(INFO)))).info();
    expect(vi.getTimerCount()).toBe(0);
    await failure(transport(replying(() => answer(500, ""))).info());
    expect(vi.getTimerCount()).toBe(0);
    await failure(transport(() => Promise.reject(new TypeError("fetch failed"))).info());
    expect(vi.getTimerCount()).toBe(0);
  });
});
