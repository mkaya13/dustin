import {
  DustinError,
  type DustinErrorCode,
  type SponsorGuard,
  type SponsorInfo,
  type SponsorSignRequest,
  type SponsorSignResult,
  type SponsorTransport,
} from "@mkaya13/stellar-dustin";
import {
  isWorkerNotice,
  isWorkerReply,
  SETUP_WORST_CASE_MS,
  type SetupResult,
  type WorkerError,
  type WorkerNotice,
  type WorkerRequest,
} from "./worker-protocol";

/**
 * The page's side of the demo sponsor (decision I2-06): a `SponsorTransport` over postMessage to
 * the worker that holds the throwaway key, so `connectSponsor()` and `sponsorSigner()` treat it as
 * they treat `httpSponsorTransport()`. Every request carries an id and waits for the answer with
 * the same id, at most `timeoutMs`; an error the worker sends back is raised as the DustinError
 * of its code, as the HTTP transport raises a refusal body; no answer in time, a worker that
 * failed or an answer that is not the protocol is SPONSOR_UNREACHABLE.
 */

/** The part of a Worker (or a MessagePort, in the tests) the transport uses. */
export interface WorkerPort {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: WorkerEventType, listener: (event: Event) => void): void;
  removeEventListener(type: WorkerEventType, listener: (event: Event) => void): void;
}

type WorkerEventType = "message" | "error" | "messageerror";

export interface WorkerTransportOptions {
  /** How long `info` and `sign` wait for an answer; default 30 s, as the HTTP transport. */
  timeoutMs?: number;
  /**
   * How long the setup waits: Friendbot, then Horizon showing the account; default
   * `DEFAULT_SETUP_TIMEOUT_MS`, longer than the worker's own worst case.
   */
  setupTimeoutMs?: number;
  /** Receives the worker's progress and audit notices. */
  onNotice?: (notice: WorkerNotice) => void;
  /** Ends the worker; called by `close()`. */
  terminate?: () => void;
}

export interface DemoSponsorTransport extends SponsorTransport {
  /** Makes the throwaway key in the worker, funds it from Friendbot and waits for Horizon. */
  setup(): Promise<SetupResult>;
  /** Rejects every open request and ends the worker; the transport answers nothing after it. */
  close(): void;
}

const DEFAULT_TIMEOUT_MS = 30_000;
/**
 * The page's wait for the setup: the worker's worst case (worker-protocol.ts, 277 s with its
 * timings) and 20 s for the timers and the messages, so that the worker's own answer, its
 * FRIENDBOT_FAILED with the remedy included, always comes first (E6 review).
 */
export const DEFAULT_SETUP_TIMEOUT_MS = SETUP_WORST_CASE_MS + 20_000;
const REMEDY =
  "Choose the demo sponsor again (a new worker, a new key), or use your own sponsor process.";

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: DustinError) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function workerSponsorTransport(
  port: WorkerPort,
  options: WorkerTransportOptions = {},
): DemoSponsorTransport {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const setupTimeoutMs = options.setupTimeoutMs ?? DEFAULT_SETUP_TIMEOUT_MS;
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let closed: DustinError | null = null;

  const failAll = (error: DustinError) => {
    for (const [id, open] of pending) {
      clearTimeout(open.timer);
      pending.delete(id);
      open.reject(error);
    }
  };

  const onMessage = (event: Event) => {
    const data: unknown = (event as MessageEvent).data;
    if (isWorkerNotice(data)) {
      options.onNotice?.(data);
      return;
    }
    if (!isWorkerReply(data)) return;
    const open = pending.get(data.id);
    // An answer after its timeout, or to a request this transport never sent, is dropped.
    if (!open) return;
    pending.delete(data.id);
    clearTimeout(open.timer);
    if (data.ok) open.resolve(data.result);
    else open.reject(rebuildError(data.error));
  };
  const onError = (event: Event) => {
    // A worker that failed to load fires a plain Event, one that threw an ErrorEvent with a message.
    const said = (event as { message?: unknown }).message;
    const detail = typeof said === "string" && said ? `: ${said}` : "";
    const error = unreachable(`The demo sponsor's worker stopped${detail}.`);
    closed = error;
    failAll(error);
  };
  port.addEventListener("message", onMessage);
  port.addEventListener("error", onError);
  port.addEventListener("messageerror", onError);

  function request(
    message: { type: "setup" } | { type: "info" } | { type: "sign"; request: SponsorSignRequest },
    waitMs: number,
  ): Promise<unknown> {
    if (closed) return Promise.reject(closed);
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(
          unreachable(
            `The demo sponsor in this tab did not answer within ${Math.round(waitMs / 1000)} s (${message.type}).`,
          ),
        );
      }, waitMs);
      pending.set(id, { resolve, reject, timer });
      try {
        port.postMessage({ id, ...message });
      } catch (error) {
        clearTimeout(timer);
        pending.delete(id);
        reject(
          unreachable(
            `The request could not be sent to the demo sponsor's worker: ${error instanceof Error ? error.message : String(error)}.`,
          ),
        );
      }
    });
  }

  return {
    async setup() {
      const result = await request({ type: "setup" }, setupTimeoutMs);
      if (!isRecord(result) || typeof result.sponsor !== "string") {
        throw notProtocol("setup");
      }
      return { sponsor: result.sponsor };
    },
    async info() {
      const result = await request({ type: "info" }, timeoutMs);
      if (!isRecord(result) || typeof result.sponsor !== "string") throw notProtocol("info");
      return result as unknown as SponsorInfo;
    },
    async sign(signRequest: SponsorSignRequest) {
      const result = await request({ type: "sign", request: signRequest }, timeoutMs);
      if (!isRecord(result) || typeof result.signedFeeBumpXdr !== "string") {
        throw notProtocol("sign");
      }
      return result as unknown as SponsorSignResult;
    },
    close() {
      if (!closed) closed = unreachable("The demo sponsor in this tab was closed.");
      failAll(closed);
      port.removeEventListener("message", onMessage);
      port.removeEventListener("error", onError);
      port.removeEventListener("messageerror", onError);
      options.terminate?.();
    },
  };
}

// A record, as in the SDK's HTTP transport, so that a guard added to the protocol fails to compile
// here until it is listed.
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

/**
 * The worker's error as the DustinError of its code, with the guard in `details.guard` and the
 * remedy, as the HTTP transport rebuilds a refusal body. Anything that is not that shape is
 * SPONSOR_UNREACHABLE.
 */
export function rebuildError(error: unknown): DustinError {
  if (
    !isRecord(error) ||
    typeof error.code !== "string" ||
    !/^[A-Z][A-Z_]*$/.test(error.code) ||
    typeof error.message !== "string"
  ) {
    return unreachable("The demo sponsor answered with an error that is not the sponsor protocol.");
  }
  const body = error as unknown as WorkerError;
  const guard = typeof body.guard === "string" && GUARDS.has(body.guard) ? body.guard : undefined;
  return new DustinError(body.code as DustinErrorCode, body.message, {
    stage: "sponsor",
    ...(typeof body.remedy === "string" ? { remedy: body.remedy } : {}),
    ...(guard ? { details: { guard } } : {}),
  });
}

function unreachable(message: string): DustinError {
  return new DustinError("SPONSOR_UNREACHABLE", message, { stage: "sponsor", remedy: REMEDY });
}

function notProtocol(what: string): DustinError {
  return unreachable(
    `The demo sponsor answered ${what} with something that is not the sponsor protocol.`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
