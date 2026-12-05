import type {
  SponsorAuditRecord,
  SponsorErrorBody,
  SponsorSignRequest,
} from "@mkaya13/stellar-dustin";

/**
 * The messages between the page and the demo sponsor's worker (decision I2-06, story E6-S4): the
 * sponsor protocol of docs/instaward-2/README.md (I2-05) carried over postMessage instead of HTTP.
 * The page asks; the worker answers each request by its id, and tells the page on its own how its
 * setup goes and what its audit log records. Nothing in either direction is a secret: the worker's
 * key stays in the worker, and only its public key crosses.
 */

/** What the page asks the worker. `setup` makes the throwaway key, funds it and starts the policy. */
export type WorkerRequest =
  | { id: number; type: "setup" }
  | { id: number; type: "info" }
  | { id: number; type: "sign"; request: SponsorSignRequest };

/** A refusal or a failure, in the shape of the protocol's error body (`SponsorErrorBody.error`). */
export type WorkerError = SponsorErrorBody["error"];

/** The answer to one request: the result, or the error the sponsor raised. */
export type WorkerReply =
  { id: number; ok: true; result: unknown } | { id: number; ok: false; error: WorkerError };

/** The steps of the setup, in order. */
export type SetupStep = "keypair" | "friendbot" | "horizon" | "ready";

/** What the worker says without being asked. */
export type WorkerNotice =
  | { type: "progress"; step: SetupStep; sponsor: string }
  | { type: "audit"; record: SponsorAuditRecord };

export type WorkerMessage = WorkerReply | WorkerNotice;

/** What `setup` answers: the sponsor's account, the fee source of every fee bump it signs. */
export interface SetupResult {
  sponsor: string;
}

/**
 * The timings of the worker's setup (demo-sponsor.ts), here so that the page's wait for the setup
 * (worker-transport.ts) is derived from the same figures and outlasts it: the worker's own error,
 * such as FRIENDBOT_FAILED with its remedy, must reach the reader before the page gives up.
 */
export const SETUP_TIMINGS = {
  /** Requests to Friendbot, each followed, when it fails, by a read of the account. */
  friendbotTries: 3,
  /** The longest one request to Friendbot or Horizon may take. */
  requestTimeoutMs: 30_000,
  /** The pause before the n-th try again of Friendbot: 2 s, then 4 s. */
  friendbotPauseMs: 2_000,
  /** How long the worker waits for Horizon to show the funded account. */
  fundedTimeoutMs: 60_000,
  /** The pause between two reads of the account while it waits. */
  shownPollMs: 1_000,
} as const;

/**
 * The longest the worker's setup can take before it answers, with the default timings: every try
 * of Friendbot and the read after it take their whole timeout, with the pauses between (the last
 * read may still find the account funded); then the wait for Horizon runs to its deadline, and its
 * last read, begun just before it after a pause, takes its whole timeout. 277 s.
 */
export const SETUP_WORST_CASE_MS = (() => {
  const t = SETUP_TIMINGS;
  let pauses = 0;
  for (let retry = 1; retry < t.friendbotTries; retry++) pauses += t.friendbotPauseMs * retry;
  const funding = t.friendbotTries * 2 * t.requestTimeoutMs + pauses;
  const shown = t.fundedTimeoutMs + t.shownPollMs + t.requestTimeoutMs;
  return funding + shown;
})();

export function isWorkerReply(message: unknown): message is WorkerReply {
  if (typeof message !== "object" || message === null) return false;
  const m = message as { id?: unknown; ok?: unknown };
  return typeof m.id === "number" && typeof m.ok === "boolean";
}

export function isWorkerNotice(message: unknown): message is WorkerNotice {
  if (typeof message !== "object" || message === null) return false;
  const type = (message as { type?: unknown }).type;
  return type === "progress" || type === "audit";
}
