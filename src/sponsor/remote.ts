import {
  FeeBumpTransaction,
  StrKey,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { TESTNET_PASSPHRASE, assertTestnetPassphrase } from "../config/network.js";
import { DustinError, type DustinErrorCode, type JsonScalar } from "../errors/dustin-error.js";
import type { FetchLike } from "../reader/horizon-json.js";
import { hashHex } from "./fee-bump.js";
import { ALLOWED_OPERATION_SHAPES } from "./policy.js";
import {
  SPONSOR_PROTOCOL_VERSION,
  type AllowedOperationShape,
  type SponsorGuard,
  type SponsorInfo,
  type SponsorLimits,
  type SponsorSignResult,
  type SponsorTransport,
} from "./protocol.js";
import { addSignatures, sameBytes, signaturesBy } from "./signatures.js";
import type { Signer } from "./signer.js";

/**
 * The sponsor seen from the closing side (decision I2-03): a `Signer` for `signers.feeSponsor` of
 * `executeClose()` whose `sign(feeBump)` sends the fee bump to the sponsor through `transport`,
 * checks that the answer is the same fee bump (same hash) with a valid signature of `info.sponsor`,
 * and adds that signature to `feeBump`. It refuses to sign anything but a fee bump. Implemented by
 * story E6-S2.
 *
 * The details (docs/stories/6-2-sponsor-policy-service.md): a plain transaction, or a fee bump whose
 * fee source is not `info.sponsor`, is refused with WRONG_SIGNER before anything is sent. A refusal
 * of the sponsor (a DustinError of the transport: SPONSOR_POLICY_REFUSED with `details.guard`,
 * SPONSOR_DISABLED, ...) is thrown as it is; any other failure of the transport, and an answer that
 * is not a fee bump with the same hash and a signature that verifies against `info.sponsor`, is
 * SPONSOR_UNREACHABLE. The signature is added with the sponsor key's own hint; nothing else of the
 * answer is taken.
 */
export function sponsorSigner(transport: SponsorTransport, info: SponsorInfo): Signer {
  const sponsor = (info as Partial<SponsorInfo> | undefined)?.sponsor;
  if (typeof sponsor !== "string" || !StrKey.isValidEd25519PublicKey(sponsor)) {
    throw new DustinError(
      "CONFIG_INVALID",
      "The sponsor info names no classic G... sponsor account.",
      {
        stage: "config",
        remedy: "Read the sponsor's info with connectSponsor() and pass it as it is.",
      },
    );
  }
  assertTestnetPassphrase(info.networkPassphrase);
  const networkPassphrase = info.networkPassphrase;
  return {
    publicKey: () => sponsor,
    sign: async (tx) => {
      if (!(tx instanceof FeeBumpTransaction)) {
        throw new DustinError(
          "WRONG_SIGNER",
          "The sponsor signer signs only fee bumps; the closing account signs its own transactions. Nothing was sent to the sponsor.",
          {
            stage: "sponsor",
            remedy:
              "Pass sponsorSigner() as signers.feeSponsor, and the account's signer (walletSigner() or keypairSigner()) as signers.account.",
          },
        );
      }
      if (tx.feeSource !== sponsor) {
        throw new DustinError(
          "WRONG_SIGNER",
          `The fee bump's fee source is ${tx.feeSource}, not the sponsor ${sponsor}; nothing was sent to the sponsor.`,
          {
            stage: "sponsor",
            remedy: `Plan with feeSponsor ${sponsor}, the sponsor connectSponsor() returned.`,
          },
        );
      }
      assertTestnetPassphrase(tx.networkPassphrase);
      let answer: unknown;
      try {
        answer = await transport.sign({ feeBumpXdr: tx.toXDR() });
      } catch (error) {
        if (error instanceof DustinError) throw error;
        throw unreachable(
          `The sponsor's transport failed (${messageOf(error)}); nothing was added to the fee bump`,
          error,
        );
      }
      const signedXdr = isRecord(answer) ? answer.signedFeeBumpXdr : undefined;
      if (typeof signedXdr !== "string" || signedXdr.trim() === "") {
        throw unreachable("The sponsor answered without a signed fee bump");
      }
      let signed: Transaction | FeeBumpTransaction;
      try {
        signed = TransactionBuilder.fromXDR(signedXdr, networkPassphrase);
      } catch (error) {
        throw unreachable("The sponsor's answer is not a transaction envelope", error);
      }
      if (!(signed instanceof FeeBumpTransaction) || !sameBytes(signed.hash(), tx.hash())) {
        throw unreachable(
          `The sponsor answered another transaction (hash ${hashHex(signed)}, not ${hashHex(tx)}); none of its signatures was added`,
        );
      }
      const valid = signaturesBy(sponsor, tx.hash(), signed.signatures);
      if (valid.length === 0) {
        throw unreachable(`The sponsor's answer carries no valid signature of ${sponsor}`);
      }
      addSignatures(tx, sponsor, valid);
    },
  };
}

/**
 * Reads the sponsor's `info()`, refuses a sponsor of another network (MAINNET_REFUSED), of another
 * protocol version or switched off (SPONSOR_DISABLED), and returns the info with its signer. The
 * caller plans with `feeSponsor: info.sponsor` and passes `budgetStroops` and `maxBaseFeeStroops`
 * from `info.limits` to `executeClose()`. Implemented by story E6-S2.
 *
 * The details: an info that is not the protocol, one of another protocol version included, is
 * SPONSOR_UNREACHABLE, and so is a transport failure that is not a DustinError; all are raised at
 * stage "sponsor". The info returned is a copy holding the protocol's fields only, its network
 * passphrase as `remoteText` gives it; the text of a transport's failure is too. Two limits bear
 * on the options of `executeClose()`: a transaction of 100 operations bid at
 * `limits.maxBaseFeeStroops` pays 101 times it, which may pass `limits.maxFeePerTransactionStroops`
 * (G-03), so `maxBaseFeeStroops` is best the smaller of the two figures
 * `limits.maxBaseFeeStroops` and `floor(limits.maxFeePerTransactionStroops / 101)`; and the
 * per-close budget counts every bid of the account in the sponsor's window, the bids of an earlier
 * run of the close included, where the executor's budget starts again at each run.
 */
export async function connectSponsor(
  transport: SponsorTransport,
): Promise<{ info: SponsorInfo; signer: Signer }> {
  let raw: unknown;
  try {
    raw = await transport.info();
  } catch (error) {
    if (error instanceof DustinError) throw error;
    throw unreachable(`The sponsor's transport failed (${messageOf(error)})`, error);
  }
  const info = readInfo(raw, "The sponsor");
  if (info.networkPassphrase !== TESTNET_PASSPHRASE) {
    throw new DustinError(
      "MAINNET_REFUSED",
      `The sponsor ${info.sponsor} signs for another network ("${info.networkPassphrase}"); Dustin is testnet-only in this release.`,
      {
        stage: "sponsor",
        remedy: `Use a sponsor that serves the testnet (network passphrase "${TESTNET_PASSPHRASE}").`,
      },
    );
  }
  if (!info.enabled) {
    throw new DustinError(
      "SPONSOR_DISABLED",
      `The sponsor ${info.sponsor} is switched off (its kill switch is on); nothing was signed.`,
      { stage: "sponsor", details: { guard: "kill-switch" } },
    );
  }
  return { info, signer: sponsorSigner(transport, info) };
}

export interface HttpSponsorTransportOptions {
  fetch?: FetchLike;
  /** Per-request timeout; default 30 s. */
  timeoutMs?: number;
}

/**
 * The HTTP client of the sponsor protocol: `GET <base>/info` and `POST <base>/sign` with JSON
 * bodies (docs/sponsor-policy.md, "The protocol"). A refusal body `{ error: { code, ... } }` is
 * raised as the DustinError of that code; anything else that is not the protocol (no answer, a
 * timeout, HTML, a 5xx without the body) is SPONSOR_UNREACHABLE. Browser-safe. Implemented by
 * story E6-S2.
 *
 * The details: the base URL must be http or https without credentials, a query or a fragment
 * (CONFIG_INVALID, stage "config"); trailing slashes are dropped, so `<base>/info` never doubles
 * one. A refusal is honoured only for the codes a sponsor sends (SPONSOR_POLICY_REFUSED,
 * SPONSOR_DISABLED, CONFIG_INVALID, MAINNET_REFUSED), whatever the HTTP status, with its message,
 * its remedy, its guard in `details.guard` and the HTTP status in `details.httpStatus`. Every text
 * of an answer that Dustin passes on (a refusal's message and remedy, the info's network passphrase
 * and protocol version, a signature's hashes) is `remoteText`: no control character, at most
 * 1,000 characters. Each
 * request is abandoned after `timeoutMs` through an AbortController. A network failure, a timeout,
 * a 429 or a 5xx without a refusal body is SPONSOR_UNREACHABLE marked retryable (verdict
 * "retry-same": the same fee bump asked again counts nothing new against the sponsor's budgets);
 * another HTTP error, or a 2xx answer of the wrong shape, is SPONSOR_UNREACHABLE that is not. It
 * uses only the global `fetch`, `AbortController` and timers: no Node API.
 */
export function httpSponsorTransport(
  baseUrl: string,
  options: HttpSponsorTransportOptions = {},
): SponsorTransport {
  const base = sponsorBaseUrl(baseUrl);
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMER_MS) {
    throw new DustinError(
      "CONFIG_INVALID",
      `The sponsor timeout must be a whole number of milliseconds from 1 to ${MAX_TIMER_MS}; got ${String(timeoutMs)}.`,
      { stage: "config" },
    );
  }
  const doFetch: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));

  async function call(path: "/info" | "/sign", init: RequestInit): Promise<unknown> {
    const url = `${base}${path}`;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await doFetch(url, { ...init, signal: controller.signal });
      text = await response.text();
    } catch (error) {
      throw unreachable(
        timedOut
          ? `The sponsor at ${url} did not answer within ${timeoutMs} ms${path === "/sign" ? ": a signature it may have made never arrived" : ""}`
          : `The sponsor at ${url} cannot be reached (${messageOf(error)})`,
        error,
        { url },
        true,
      );
    } finally {
      clearTimeout(timer);
    }
    let body: unknown;
    try {
      body = text.trim() === "" ? undefined : (JSON.parse(text) as unknown);
    } catch {
      body = undefined;
    }
    const refusal = refusalOf(body, response.status);
    if (refusal) throw refusal;
    if (!response.ok) {
      // As for Horizon (src/reader/horizon-json.ts): 429 and 5xx may pass, another 4xx will not.
      throw unreachable(
        `The sponsor at ${url} answered HTTP ${response.status} without a sponsor refusal`,
        undefined,
        { url, httpStatus: response.status },
        response.status === 429 || response.status >= 500,
      );
    }
    if (body === undefined) {
      throw unreachable(`The sponsor at ${url} answered with a body that is not JSON`, undefined, {
        url,
        httpStatus: response.status,
      });
    }
    return body;
  }

  return {
    info: async () =>
      readInfo(
        await call("/info", { method: "GET", headers: { accept: "application/json" } }),
        `The sponsor at ${base}`,
      ),
    sign: async (request) =>
      readSignResult(
        await call("/sign", {
          method: "POST",
          headers: { accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify({ feeBumpXdr: request.feeBumpXdr }),
        }),
        `The sponsor at ${base}`,
      ),
  };
}

/** Node's timer limit, 2^31 - 1 ms (src/config/pauses.ts); browsers share it. */
const MAX_TIMER_MS = 2_147_483_647;

/** The codes a sponsor answers with (decision I2-05); any other is not the protocol. */
const SPONSOR_REFUSAL_CODES: ReadonlySet<string> = new Set<DustinErrorCode>([
  "SPONSOR_POLICY_REFUSED",
  "SPONSOR_DISABLED",
  "CONFIG_INVALID",
  "MAINNET_REFUSED",
]);

// Written as records so that a guard or a limit added to the protocol fails to compile here.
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

const SHAPES: ReadonlySet<string> = new Set(ALLOWED_OPERATION_SHAPES);

const LIMIT_NAMES = Object.keys({
  maxBaseFeeStroops: true,
  maxFeePerTransactionStroops: true,
  perCloseBudgetStroops: true,
  perDayBudgetStroops: true,
  windowSeconds: true,
} satisfies Record<keyof SponsorLimits, true>) as (keyof SponsorLimits)[];

function refusalOf(body: unknown, status: number): DustinError | null {
  if (!isRecord(body) || !isRecord(body.error)) return null;
  const { code, message, guard, remedy } = body.error;
  if (typeof code !== "string" || !SPONSOR_REFUSAL_CODES.has(code)) return null;
  const details: Record<string, JsonScalar> = { httpStatus: status };
  if (typeof guard === "string" && GUARDS.has(guard)) details.guard = guard;
  return new DustinError(
    code as DustinErrorCode,
    typeof message === "string" && message.trim() !== ""
      ? remoteText(message)
      : `The sponsor refused the request (${code}).`,
    {
      stage: "sponsor",
      details,
      ...(typeof remedy === "string" && remedy.trim() !== "" ? { remedy: remoteText(remedy) } : {}),
    },
  );
}

/** A `SponsorInfo` of protocol 1, copied field by field, or SPONSOR_UNREACHABLE. */
function readInfo(raw: unknown, who: string): SponsorInfo {
  const notProtocol = (why: string) =>
    unreachable(`${who} answered an info that is not the sponsor protocol (${why})`);
  if (!isRecord(raw)) throw notProtocol("not a JSON object");
  const version = raw.protocol;
  if (typeof version !== "number" && typeof version !== "string") {
    throw notProtocol("no protocol version");
  }
  if (version !== SPONSOR_PROTOCOL_VERSION) {
    const shown = typeof version === "string" ? remoteText(version) : version;
    throw new DustinError(
      "SPONSOR_UNREACHABLE",
      `${who} speaks sponsor protocol ${JSON.stringify(shown)}; this Dustin speaks protocol ${SPONSOR_PROTOCOL_VERSION}, so nothing was asked of it.`,
      {
        stage: "sponsor",
        remedy: `Use a sponsor and a Dustin of the same sponsor protocol (${SPONSOR_PROTOCOL_VERSION}).`,
        details: { protocol: shown },
      },
    );
  }
  const { sponsor, networkPassphrase, enabled, limits, allowedOperations } = raw;
  if (typeof sponsor !== "string" || !StrKey.isValidEd25519PublicKey(sponsor)) {
    throw notProtocol("no classic G... sponsor account");
  }
  if (typeof networkPassphrase !== "string") throw notProtocol("no network passphrase");
  if (typeof enabled !== "boolean") throw notProtocol("no enabled flag");
  if (!isRecord(limits)) throw notProtocol("no limits");
  const copied = {} as SponsorLimits;
  for (const name of LIMIT_NAMES) {
    const value = limits[name];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
      throw notProtocol(`limit ${name} is not a positive whole number`);
    }
    copied[name] = value;
  }
  if (
    !Array.isArray(allowedOperations) ||
    !allowedOperations.every((s) => typeof s === "string" && SHAPES.has(s))
  ) {
    throw notProtocol("allowedOperations is not a list of the protocol's operation shapes");
  }
  const spent = raw.spentInWindowStroops;
  if (typeof spent !== "number" || !Number.isSafeInteger(spent) || spent < 0) {
    throw notProtocol("spentInWindowStroops is not a whole number of stroops");
  }
  return {
    protocol: SPONSOR_PROTOCOL_VERSION,
    sponsor,
    // Shown as it is by messages and `dustin sponsor info`; the testnet's own passphrase is kept
    // whole, and no other one becomes it (a control character is replaced, not dropped).
    networkPassphrase: remoteText(networkPassphrase),
    enabled,
    limits: copied,
    allowedOperations: [...(allowedOperations as AllowedOperationShape[])],
    spentInWindowStroops: spent,
  };
}

/** A `SponsorSignResult`, copied field by field, or SPONSOR_UNREACHABLE. */
function readSignResult(raw: unknown, who: string): SponsorSignResult {
  if (
    !isRecord(raw) ||
    typeof raw.signedFeeBumpXdr !== "string" ||
    raw.signedFeeBumpXdr.trim() === "" ||
    typeof raw.hash !== "string" ||
    typeof raw.innerHash !== "string" ||
    typeof raw.feeStroops !== "number"
  ) {
    throw unreachable(`${who} answered a signature that is not the sponsor protocol`);
  }
  return {
    signedFeeBumpXdr: raw.signedFeeBumpXdr,
    hash: remoteText(raw.hash),
    innerHash: remoteText(raw.innerHash),
    feeStroops: raw.feeStroops,
  };
}

/** The base URL without its trailing slashes, refused unless it is plain http or https. */
function sponsorBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new DustinError("CONFIG_INVALID", "The sponsor URL is not a valid URL.", {
      stage: "config",
      remedy:
        "Pass the sponsor's base URL, such as http://127.0.0.1:8787 for dustin sponsor serve.",
    });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new DustinError("CONFIG_INVALID", "The sponsor URL must be an http or https URL.", {
      stage: "config",
    });
  }
  // Credentials would be echoed in messages and fetch rejects them; a query or a fragment would
  // break the paths appended to the base.
  if (url.username || url.password || url.search || url.hash) {
    throw new DustinError(
      "CONFIG_INVALID",
      "The sponsor URL must not contain credentials, a query string or a fragment.",
      { stage: "config" },
    );
  }
  // Origin and path only: a bare "?" or "#" leaves no search or hash but would stay in the text.
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

function unreachable(
  why: string,
  cause?: unknown,
  details?: Record<string, JsonScalar>,
  retryable = false,
): DustinError {
  return new DustinError("SPONSOR_UNREACHABLE", `${why}.`, {
    stage: "sponsor",
    ...(retryable ? { retryable: true, verdict: "retry-same" as const } : {}),
    ...(details ? { details } : {}),
    ...(cause !== undefined ? { cause } : {}),
  });
}

/** The text of a transport's failure, as `remoteText` carries it. */
function messageOf(error: unknown): string {
  return remoteText(error instanceof Error ? error.message : String(error));
}

/** The most characters of a sponsor's text that a message carries. */
const MAX_REMOTE_TEXT = 1000;

/**
 * Text from a sponsor's answer as Dustin carries it into a message, an error or the info it
 * returns: each C0 and C1 control character and DEL replaced with U+FFFD, so that a sponsor's
 * answer cannot move a terminal's cursor, recolour or retitle it, and at most 1,000 characters,
 * an ellipsis marking the cut.
 */
function remoteText(text: string): string {
  let shown = "";
  let count = 0;
  for (const character of text) {
    if (count === MAX_REMOTE_TEXT) return `${shown}…`;
    const code = character.codePointAt(0) ?? 0;
    shown += code < 0x20 || (code >= 0x7f && code <= 0x9f) ? "\uFFFD" : character;
    count += 1;
  }
  return shown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
