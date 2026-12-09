import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { DustinError } from "../errors/dustin-error.js";
import { redact } from "../errors/redact.js";
import { remedyOf } from "../errors/remedies.js";
import type {
  SponsorErrorBody,
  SponsorGuard,
  SponsorSignRequest,
  SponsorTransport,
} from "../sponsor/protocol.js";
import { textOf } from "./channel.js";

/**
 * The HTTP face of `dustin sponsor serve` (story E6-S3; decision I2-05, docs/sponsor-policy.md
 * "The protocol"): `GET /info` and `POST /sign` with JSON bodies, in front of a policy-guarded
 * sponsor service (`createSponsorService`, story E6-S2). The request handler is a pure function
 * (`handleSponsorRequest`) that the node:http layer (`startSponsorServer`) feeds; tests call either.
 *
 * Answers: 200 with the protocol's body; a refusal of the service with its body
 * `{ error: { code, message, guard?, remedy? } }`, 403 for SPONSOR_POLICY_REFUSED, 503 for
 * SPONSOR_DISABLED, 400 for CONFIG_INVALID and MAINNET_REFUSED; 500 without a body when the
 * sponsor's own signer failed (the client counts it as SPONSOR_UNREACHABLE, retryable). Before a
 * request reaches the service, the server itself refuses, with CONFIG_INVALID and a status that
 * says why: 404 for another path, 405 for another method, 415 for a POST /sign body that is not
 * JSON, 413 for a body over 64 KiB, and 403 for a browser origin it was not given or, while it
 * listens on loopback only, a Host that is not a loopback name (a DNS rebinding page). Every POST
 * /sign with a JSON body reaches the service, which audits it, a malformed one included.
 *
 * Browsers (https://fetch.spec.whatwg.org/#http-cors-protocol): a page's POST with
 * `content-type: application/json` is preceded by a preflight, answered only for the exact origins
 * given, with `Access-Control-Allow-Origin` set to the origin itself and `Vary: Origin` on every
 * answer; a preflight that asks `Access-Control-Request-Private-Network: true` (Chrome's Private
 * Network Access, https://wicg.github.io/private-network-access/) is answered
 * `Access-Control-Allow-Private-Network: true`. Requests without an `Origin` header (the CLI, curl)
 * get no CORS headers.
 */

/** The largest request body the server reads: a fee bump of 100 operations is far smaller. */
export const SPONSOR_BODY_LIMIT_BYTES = 64 * 1024;

/** A request as the handler sees it: header names in lower case, the body read in full. */
export interface SponsorHttpRequest {
  method: string;
  /** The URL's path, without its query. */
  path: string;
  headers: Readonly<Record<string, string | undefined>>;
  body: string;
}

export interface SponsorHttpResponse {
  status: number;
  headers: Record<string, string>;
  /** JSON text, or empty. */
  body: string;
  /**
   * One line for the operator's log when the request ended without a decision of the service (a
   * refusal of the server itself, or the sponsor's signer failing); null otherwise, since the
   * service's audit hook reports every decision.
   */
  note: string | null;
}

export interface SponsorHandlerOptions {
  /** The policy-guarded sponsor: `createSponsorService()`, or anything with its `info` and `sign`. */
  service: SponsorTransport;
  /** The exact browser origins allowed, such as `https://dustin-pebk.onrender.com`. */
  allowedOrigins: readonly string[];
  /**
   * True when the server listens on a loopback address only: a request whose Host is not a
   * loopback name is then refused, so a page that rebinds its own domain to 127.0.0.1 cannot reach
   * the sponsor.
   */
  loopbackOnly: boolean;
}

/** The HTTP status of each refusal code of the sponsor protocol (decision I2-05). */
const STATUS_OF: Readonly<Record<string, number>> = {
  SPONSOR_POLICY_REFUSED: 403,
  SPONSOR_DISABLED: 503,
  CONFIG_INVALID: 400,
  MAINNET_REFUSED: 400,
};

const GUARDS: ReadonlySet<string> = new Set(
  Object.keys({
    "proof-of-control": true,
    "operation-allow-list": true,
    "fee-cap": true,
    "per-close-budget": true,
    "per-day-budget": true,
    "kill-switch": true,
    "audit-log": true,
  } satisfies Record<SponsorGuard, true>),
);

/** True for a host name that only this machine reaches: localhost, 127.0.0.0/8 and ::1. */
export function isLoopbackName(host: string): boolean {
  const name = host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
  return (
    name === "localhost" ||
    name === "::1" ||
    name === "0:0:0:0:0:0:0:1" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name)
  );
}

/** The host name of a Host header: `[::1]:8787` is `::1`, `127.0.0.1:8787` is `127.0.0.1`. */
function hostName(header: string): string {
  const bracketed = /^\[([^\]]*)\](?::\d+)?$/.exec(header.trim());
  if (bracketed) return bracketed[1]!;
  return header.trim().replace(/:\d+$/, "");
}

const baseHeaders = (): Record<string, string> => ({
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  vary: "Origin",
});

function jsonResponse(
  status: number,
  headers: Record<string, string>,
  value: unknown,
  note: string | null = null,
): SponsorHttpResponse {
  const text = JSON.stringify(value);
  return {
    status,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
    // A protocol answer holds public data only and is sent exactly; a refusal's text is redacted.
    body: status === 200 ? text : redact(text),
    note,
  };
}

/** A refusal of the server itself, before the request reached the sponsor's policy. */
function refusal(
  status: number,
  headers: Record<string, string>,
  message: string,
  remedy: string,
  note: string,
): SponsorHttpResponse {
  const body: SponsorErrorBody = { error: { code: "CONFIG_INVALID", message, remedy } };
  return jsonResponse(status, headers, body, note);
}

/** The answer to an error of the service: its refusal body, or 500 without a body. */
function errorResponse(
  error: unknown,
  headers: Record<string, string>,
  what: string,
): SponsorHttpResponse {
  const status = error instanceof DustinError ? STATUS_OF[error.code] : undefined;
  if (error instanceof DustinError && status !== undefined) {
    const guard = error.details?.guard;
    const body: SponsorErrorBody = {
      error: {
        code: error.code,
        message: error.message,
        ...(typeof guard === "string" && GUARDS.has(guard) ? { guard: guard as SponsorGuard } : {}),
        remedy: remedyOf(error),
      },
    };
    return jsonResponse(status, headers, body);
  }
  // The sponsor's own signer failed, or something else that is not a refusal: no body, so the
  // client reads it as an unreachable sponsor it may ask again; the operator's log says why.
  return {
    status: 500,
    headers,
    body: "",
    note: `${what} failed: ${redact(textOf(error))}`,
  };
}

/**
 * Answers one request (see the module comment). Never throws: whatever the service throws ends as
 * an answer.
 */
export async function handleSponsorRequest(
  request: SponsorHttpRequest,
  options: SponsorHandlerOptions,
): Promise<SponsorHttpResponse> {
  const headers = baseHeaders();
  const method = request.method.toUpperCase();
  const what = `${method} ${request.path}`;
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (options.loopbackOnly && host !== undefined && !isLoopbackName(hostName(host))) {
    return refusal(
      403,
      headers,
      `This sponsor listens on loopback only and answers requests made to 127.0.0.1, localhost or [::1]; the request was made to ${hostName(host)}.`,
      "Use the sponsor's loopback URL, such as http://127.0.0.1:8787.",
      `refused ${what}: Host ${hostName(host)} is not a loopback name (403)`,
    );
  }
  if (origin !== undefined) {
    if (!options.allowedOrigins.includes(origin)) {
      return refusal(
        403,
        headers,
        `Browser pages from ${origin} may not use this sponsor.`,
        `Start dustin sponsor serve with --allow-origin ${origin} to let that page use it.`,
        `refused ${what} from origin ${origin}: not an allowed origin (403)`,
      );
    }
    headers["access-control-allow-origin"] = origin;
  }
  const allow = request.path === "/info" ? "GET" : request.path === "/sign" ? "POST" : null;
  if (allow === null) {
    return refusal(
      404,
      headers,
      `This sponsor has no ${request.path}; its routes are GET /info and POST /sign.`,
      "Pass the sponsor's base URL, such as http://127.0.0.1:8787, without a path.",
      `refused ${what}: no such route (404)`,
    );
  }
  if (method === "OPTIONS") {
    // A preflight (or a plain OPTIONS without an Origin): what the route allows.
    headers.allow = `${allow}, OPTIONS`;
    if (origin !== undefined) {
      headers["access-control-allow-methods"] = "GET, POST, OPTIONS";
      headers["access-control-allow-headers"] = "Content-Type, Accept";
      headers["access-control-max-age"] = "600";
      if (request.headers["access-control-request-private-network"]?.toLowerCase() === "true") {
        headers["access-control-allow-private-network"] = "true";
      }
    }
    return { status: 204, headers, body: "", note: null };
  }
  if (method !== allow) {
    headers.allow = `${allow}, OPTIONS`;
    return refusal(
      405,
      headers,
      `${request.path} answers ${allow} only.`,
      `Send ${allow} ${request.path}.`,
      `refused ${what}: method not allowed (405)`,
    );
  }
  if (allow === "GET") {
    try {
      return jsonResponse(200, headers, await options.service.info());
    } catch (error) {
      return errorResponse(error, headers, what);
    }
  }
  const type = (request.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") {
    return refusal(
      415,
      headers,
      "POST /sign takes a JSON body: send it with Content-Type: application/json.",
      'Send { "feeBumpXdr": "<base64 fee bump envelope>" } as application/json.',
      `refused ${what}: content type ${type || "none"} is not application/json (415)`,
    );
  }
  // Whatever the body is, the service decides and audits it: a body that is not JSON reaches it as
  // its text, which is no sponsor request (CONFIG_INVALID), or SPONSOR_DISABLED while switched off.
  let body: unknown;
  try {
    body = JSON.parse(request.body) as unknown;
  } catch {
    body = request.body;
  }
  try {
    return jsonResponse(200, headers, await options.service.sign(body as SponsorSignRequest));
  } catch (error) {
    return errorResponse(error, headers, what);
  }
}

export interface SponsorServerOptions extends SponsorHandlerOptions {
  host: string;
  port: number;
  /** Default 64 KiB. */
  bodyLimitBytes?: number;
  /** One line per request the server refused itself, and per failure of the sponsor's signer. */
  log?: (line: string) => void;
}

export interface RunningSponsorServer {
  /** The base URL clients use: `http://127.0.0.1:8787`, an IPv6 address in brackets. */
  url: string;
  /** Stops accepting requests, lets the ones in flight finish, and resolves once closed. */
  close(): Promise<void>;
}

/** A body past this many bytes is not read at all: the connection is closed. */
const HARD_BODY_LIMIT_BYTES = 1024 * 1024;

/**
 * Starts the HTTP server on `host` and `port` (0 picks a free port). Resolves once it listens;
 * rejects with CONFIG_INVALID when it cannot (a port in use, an address this machine does not
 * have). A body over the limit is answered 413 without reaching the handler.
 */
export function startSponsorServer(options: SponsorServerOptions): Promise<RunningSponsorServer> {
  const limit = options.bodyLimitBytes ?? SPONSOR_BODY_LIMIT_BYTES;
  const log = options.log ?? (() => undefined);
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, (req, res) => {
    void serve(req, res, options, limit, log);
  });
  return new Promise((resolve, reject) => {
    const failed = (error: NodeJS.ErrnoException) => {
      reject(
        new DustinError(
          "CONFIG_INVALID",
          `The sponsor server cannot listen on ${options.host}:${options.port} (${error.code ?? error.message}).`,
          {
            stage: "config",
            remedy:
              error.code === "EADDRINUSE"
                ? "Choose another --port, or stop the process that uses this one."
                : "Check --host and --port.",
            cause: error,
          },
        ),
      );
    };
    server.once("error", failed);
    server.listen(options.port, options.host, () => {
      server.off("error", failed);
      const address = server.address() as AddressInfo;
      const shown = address.family === "IPv6" ? `[${address.address}]` : address.address;
      resolve({
        url: `http://${shown}:${address.port}`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeIdleConnections();
            // Requests in flight get a few seconds to finish; then their connections are cut.
            const timer = setTimeout(() => server.closeAllConnections(), 5000);
            timer.unref();
          }),
      });
    });
  });
}

async function serve(
  req: IncomingMessage,
  res: ServerResponse,
  options: SponsorHandlerOptions,
  limit: number,
  log: (line: string) => void,
): Promise<void> {
  res.on("error", () => undefined);
  const path = pathOf(req.url);
  const method = req.method ?? "GET";
  const send = (response: Omit<SponsorHttpResponse, "note">, close = false) => {
    if (close) response.headers.connection = "close";
    res.writeHead(response.status, response.headers);
    res.end(response.body);
  };
  const tooLarge = () => {
    log(`refused ${method} ${path}: the body is larger than ${limit} bytes (413)`);
    const headers: Record<string, string> = { ...baseHeaders() };
    const origin = req.headers.origin;
    if (typeof origin === "string" && options.allowedOrigins.includes(origin)) {
      headers["access-control-allow-origin"] = origin;
    }
    send(
      jsonResponse(413, headers, {
        error: {
          code: "CONFIG_INVALID",
          message: `The request body is larger than ${limit} bytes; a sponsor request is far smaller.`,
          remedy: 'Send { "feeBumpXdr": "<base64 fee bump envelope>" } only.',
        },
      } satisfies SponsorErrorBody),
      true,
    );
  };
  const declared = Number(req.headers["content-length"] ?? "0");
  if (Number.isFinite(declared) && declared > HARD_BODY_LIMIT_BYTES) {
    tooLarge();
    req.destroy();
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  let over = false;
  try {
    for await (const chunk of req) {
      const bytes = chunk as Buffer;
      size += bytes.length;
      if (size > HARD_BODY_LIMIT_BYTES) {
        req.destroy();
        return;
      }
      if (size > limit) over = true;
      if (!over) chunks.push(bytes);
    }
  } catch {
    // The client went away; there is no one to answer.
    return;
  }
  if (over) {
    tooLarge();
    return;
  }
  const headers: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
  }
  let response: SponsorHttpResponse;
  try {
    response = await handleSponsorRequest(
      { method, path, headers, body: Buffer.concat(chunks).toString("utf8") },
      options,
    );
  } catch (error) {
    response = {
      status: 500,
      headers: baseHeaders(),
      body: "",
      note: `${method} ${path} failed: ${redact(textOf(error))}`,
    };
  }
  if (response.note !== null) log(response.note);
  send(response);
}

/** The path of a request target: `/sign?x=1` is `/sign`; an absolute URL keeps only its path. */
function pathOf(target: string | undefined): string {
  try {
    return new URL(target ?? "/", "http://sponsor.invalid").pathname;
  } catch {
    return "/";
  }
}
