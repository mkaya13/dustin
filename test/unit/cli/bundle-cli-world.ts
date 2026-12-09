import { EventEmitter } from "node:events";
import { request } from "node:http";
import { Keypair } from "@stellar/stellar-sdk";
import type { HandledSignal, SignalSource } from "../../../src/cli/commands/close.js";
import type { CliDeps } from "../../../src/cli/program.js";
import { run } from "../../../src/cli/run.js";
import { DustinError } from "../../../src/errors/dustin-error.js";
import type { FetchLike } from "../../../src/reader/horizon-json.js";
import type { SponsorInfo, SponsorTransport } from "../../../src/sponsor/protocol.js";
import { DEFAULT_SPONSOR_LIMITS, createSponsorService } from "../../../src/sponsor/service.js";
import { keypairSigner } from "../../../src/sponsor/signer.js";
import { TESTNET_PASSPHRASE } from "../../../src/config/network.js";
import { noSleep } from "../../helpers/no-sleep.js";
import { emptyDir } from "./close-world.js";

/** A fake `process` for SIGINT and SIGTERM (as in signals.test.ts). */
export class FakeSignals extends EventEmitter implements SignalSource {
  send(signal: HandledSignal): void {
    this.emit(signal);
  }
  handlerCount(): number {
    return this.listenerCount("SIGINT") + this.listenerCount("SIGTERM");
  }
}

export interface DustinRun {
  code: number;
  out: string;
  err: string;
  prompts: string[];
}

export interface DustinDeps extends Partial<CliDeps> {
  /** The typed confirmation's answer; without it the input counts as non-interactive. */
  answer?: string | null;
  /** Receives every text written to standard output, as it is written. */
  onStdout?: (text: string) => void;
}

/**
 * Runs `dustin <args>` as the binary would, with test defaults: no secret in the environment, an
 * empty working directory, no Horizon retries, pauses that return at once.
 */
export async function dustin(args: string[], deps: DustinDeps = {}): Promise<DustinRun> {
  const out: string[] = [];
  const err: string[] = [];
  const prompts: string[] = [];
  const { answer, onStdout, ...rest } = deps;
  const code = await run(
    ["node", "dustin", ...args],
    {
      stdout: (s) => {
        out.push(s);
        onStdout?.(s);
      },
      stderr: (s) => void err.push(s),
    },
    "0.0.0",
    {
      env: {},
      cwd: emptyDir(),
      horizon: { retries: 0 },
      execute: { sleep: noSleep },
      ...rest,
      ...(answer === undefined
        ? {}
        : {
            prompt: (question: string) => {
              prompts.push(question);
              return Promise.resolve(answer);
            },
          }),
    },
  );
  return { code, out: out.join(""), err: err.join(""), prompts };
}

/** The NDJSON lines of a machine-mode standard error; throws if any line is not one. */
export function ndjson(err: string): Array<{ type: string } & Record<string, unknown>> {
  return err
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const value = JSON.parse(line) as { type?: unknown };
      if (typeof value.type !== "string") throw new Error(`not an NDJSON line: ${line}`);
      return value as { type: string } & Record<string, unknown>;
    });
}

/**
 * A fetch over node:http for the loopback sponsor server of a test (the unit tier replaces the
 * global fetch, test/setup/no-network.ts). Loopback URLs only.
 */
export const loopbackFetch: FetchLike = (url, init) => {
  const target = new URL(url);
  if (target.hostname !== "127.0.0.1") {
    return Promise.reject(new Error(`loopbackFetch reaches 127.0.0.1 only, not ${url}`));
  }
  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, name) => {
    headers[name] = value;
  });
  return new Promise((resolve, reject) => {
    const req = request(
      target,
      { method: init?.method ?? "GET", headers, signal: init?.signal ?? undefined },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const responseHeaders = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (typeof value === "string") responseHeaders.set(name, value);
          }
          const status = res.statusCode ?? 500;
          const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
          resolve(new Response(body, { status, headers: responseHeaders }));
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    if (typeof init?.body === "string") req.write(init.body);
    req.end();
  });
};

/** A raw request to a loopback server: any method, headers (Host included) and body. */
export function rawRequest(
  url: string,
  options: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {},
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      new URL(url),
      { method: options.method ?? "GET", headers: options.headers ?? {} },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const headers: Record<string, string> = {};
          for (const [name, value] of Object.entries(res.headers)) {
            if (typeof value === "string") headers[name] = value;
          }
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

/** The info a sponsor of `key` answers with the default limits, changed by `overrides`. */
export function sponsorInfoOf(key: Keypair, overrides: Partial<SponsorInfo> = {}): SponsorInfo {
  return {
    protocol: 1,
    sponsor: key.publicKey(),
    networkPassphrase: TESTNET_PASSPHRASE,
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
    ...overrides,
  };
}

/**
 * `CliDeps.sponsor` for a sponsor that runs in the test's process: the real policy-guarded service
 * (`createSponsorService`) as the transport of every sponsor URL, reached through the real
 * `connectSponsor`. `urls` records the URLs the CLI connected to.
 */
export function inProcessSponsor(
  key: Keypair,
  options: Parameters<typeof createSponsorService>[0] extends infer O
    ? Omit<O, "signer">
    : never = {},
) {
  const service = createSponsorService({ signer: keypairSigner(key), ...options });
  const urls: string[] = [];
  return {
    service,
    urls,
    deps: {
      transport: (url: string): SponsorTransport => {
        urls.push(url);
        return service;
      },
    },
  };
}

/** A transport whose every call fails with `error`. */
export function failingTransport(error: DustinError | Error): SponsorTransport {
  return {
    info: () => Promise.reject(error),
    sign: () => Promise.reject(error),
  };
}

/** A throwaway testnet key, made at run time (no secret is ever committed). */
export const freshKey = () => Keypair.random();
