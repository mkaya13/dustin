import {
  createSponsorService,
  DEFAULT_HORIZON_URL,
  DustinError,
  redact,
  type Signer,
  type SponsorGuard,
  type SponsorService,
  type SponsorServiceOptions,
} from "@mkaya13/stellar-dustin";
import {
  SETUP_TIMINGS,
  type SetupStep,
  type WorkerError,
  type WorkerMessage,
  type WorkerRequest,
} from "./worker-protocol";

/**
 * The demo sponsor of the page (decision I2-06, story E6-S4): the inside of the worker
 * (sponsor-worker.ts), written against injected parts so the unit tests run it in Node. On `setup`
 * it makes a throwaway testnet key, funds it from Friendbot, waits until Horizon shows the account
 * and starts the SDK's policy-guarded sponsor (`createSponsorService`, the defaults of
 * docs/sponsor-policy.md); `info` and `sign` are then the service's answers. The key is held by the
 * signer `newSigner()` returns and nowhere else: every message this file sends carries the public
 * key, hashes and the policy's decisions, never the secret.
 */

export const FRIENDBOT_URL = "https://friendbot.stellar.org";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface DemoSponsorOptions {
  /** Makes the throwaway key and the signer that holds it; called once per setup. */
  newSigner: () => Signer;
  /** Sends a message to the page. */
  post: (message: WorkerMessage) => void;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<unknown>;
  /** The SDK's `createSponsorService`, unless a test passes its own. */
  createService?: (options: SponsorServiceOptions) => SponsorService;
  friendbotUrl?: string;
  horizonUrl?: string;
  /** How long to wait until Horizon shows the funded account; default 60 s (`SETUP_TIMINGS`). */
  fundedTimeoutMs?: number;
  /** Clock in milliseconds; default Date.now. */
  now?: () => number;
}

export interface DemoSponsor {
  /** Handles one message from the page and answers it by its id; never throws. */
  handle(message: unknown): Promise<void>;
}

// Shared with the page, whose wait for the setup outlasts these (worker-protocol.ts).
const {
  friendbotTries: FRIENDBOT_TRIES,
  requestTimeoutMs: REQUEST_TIMEOUT_MS,
  friendbotPauseMs: FRIENDBOT_PAUSE_MS,
  fundedTimeoutMs: DEFAULT_FUNDED_TIMEOUT_MS,
  shownPollMs: SHOWN_POLL_MS,
} = SETUP_TIMINGS;
const FRIENDBOT_REMEDY =
  "Friendbot may be rate-limited or down: wait a minute and choose the demo sponsor again, or use your own sponsor process.";

export function demoSponsor(options: DemoSponsorOptions): DemoSponsor {
  const doFetch: FetchLike = options.fetch ?? ((url, init) => fetch(url, init));
  const pause = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const create = options.createService ?? createSponsorService;
  const friendbotUrl = options.friendbotUrl ?? FRIENDBOT_URL;
  const horizonUrl = (options.horizonUrl ?? DEFAULT_HORIZON_URL).replace(/\/+$/, "");
  const fundedTimeoutMs = options.fundedTimeoutMs ?? DEFAULT_FUNDED_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  let service: Promise<SponsorService> | null = null;

  const progress = (step: SetupStep, sponsor: string) =>
    options.post({ type: "progress", step, sponsor });

  async function accountShown(id: string): Promise<boolean> {
    try {
      const response = await doFetch(`${horizonUrl}/accounts/${encodeURIComponent(id)}`, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  /**
   * Funds the account from Friendbot, three tries. A try can fund the account and still fail here
   * (a timeout, a reset connection), and Friendbot refuses an account that exists, so after a
   * failed try Horizon is asked first (as the SDK's fixture builder does).
   */
  async function fund(id: string): Promise<void> {
    let problem = "";
    for (let attempt = 0; attempt < FRIENDBOT_TRIES; attempt++) {
      if (attempt > 0) await pause(FRIENDBOT_PAUSE_MS * attempt);
      try {
        const response = await doFetch(`${friendbotUrl}/?addr=${encodeURIComponent(id)}`, {
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) return;
        problem = `HTTP ${response.status}`;
      } catch {
        problem = "unreachable";
      }
      if (await accountShown(id)) return;
    }
    throw new DustinError("FRIENDBOT_FAILED", `Friendbot could not fund ${id} (${problem}).`, {
      stage: "sponsor",
      retryable: true,
      verdict: "retry-same",
      remedy: FRIENDBOT_REMEDY,
    });
  }

  /** Horizon instances behind one address can lag; one read after the funding proves nothing. */
  async function awaitShown(id: string): Promise<void> {
    const deadline = now() + fundedTimeoutMs;
    for (;;) {
      if (await accountShown(id)) return;
      if (now() >= deadline) break;
      await pause(SHOWN_POLL_MS);
    }
    throw new DustinError(
      "FRIENDBOT_FAILED",
      `Friendbot answered, but Horizon did not show ${id} within ${Math.round(fundedTimeoutMs / 1000)} s.`,
      { stage: "sponsor", retryable: true, verdict: "retry-same", remedy: FRIENDBOT_REMEDY },
    );
  }

  async function setUp(): Promise<SponsorService> {
    const signer = options.newSigner();
    const sponsor = signer.publicKey();
    progress("keypair", sponsor);
    progress("friendbot", sponsor);
    await fund(sponsor);
    progress("horizon", sponsor);
    await awaitShown(sponsor);
    const started = create({
      signer,
      audit: (record) => options.post({ type: "audit", record }),
    });
    progress("ready", sponsor);
    return started;
  }

  async function ready(): Promise<SponsorService> {
    if (!service) {
      throw new DustinError("SPONSOR_UNREACHABLE", "The demo sponsor is not set up yet.", {
        stage: "sponsor",
        remedy: "Choose the demo sponsor again.",
      });
    }
    return service;
  }

  async function answer(request: WorkerRequest): Promise<unknown> {
    switch (request.type) {
      case "setup": {
        if (!service) {
          const started = setUp();
          service = started;
          // A setup that failed is forgotten, so asking again starts over with a new key.
          started.catch(() => {
            if (service === started) service = null;
          });
        }
        return { sponsor: (await service).publicKey };
      }
      case "info":
        return (await ready()).info();
      case "sign":
        return (await ready()).sign(request.request);
    }
  }

  return {
    async handle(message) {
      if (!isRequest(message)) return;
      try {
        const result = await answer(message);
        options.post({ id: message.id, ok: true, result });
      } catch (error) {
        options.post({ id: message.id, ok: false, error: toWorkerError(error) });
      }
    },
  };
}

function isRequest(message: unknown): message is WorkerRequest {
  if (typeof message !== "object" || message === null) return false;
  const m = message as { id?: unknown; type?: unknown; request?: unknown };
  if (typeof m.id !== "number") return false;
  if (m.type === "setup" || m.type === "info") return true;
  return (
    m.type === "sign" &&
    typeof m.request === "object" &&
    m.request !== null &&
    typeof (m.request as { feeBumpXdr?: unknown }).feeBumpXdr === "string"
  );
}

/**
 * An error as the protocol's error body: a DustinError keeps its code, its message (redacted when
 * it was made), the guard that refused and its remedy; anything else is SPONSOR_UNREACHABLE with
 * its message redacted.
 */
export function toWorkerError(error: unknown): WorkerError {
  if (isDustinErrorLike(error)) {
    const guard = error.details?.guard;
    return {
      code: error.code,
      message: error.message,
      ...(typeof guard === "string" ? { guard: guard as SponsorGuard } : {}),
      ...(error.remedy ? { remedy: error.remedy } : {}),
    };
  }
  const text = error instanceof Error ? error.message : String(error);
  return {
    code: "SPONSOR_UNREACHABLE",
    message: redact(`The demo sponsor failed: ${text}`),
  };
}

function isDustinErrorLike(error: unknown): error is DustinError {
  return (
    error instanceof Error &&
    error.name === "DustinError" &&
    typeof (error as { code?: unknown }).code === "string"
  );
}
