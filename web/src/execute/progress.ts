import type { CloseEvent, ClosePlan, CloseReport } from "@mkaya13/stellar-dustin";
import { xlm } from "../view";

/**
 * The progress of a close in the panel, one row per envelope (story E6-S4): built, waiting for the
 * wallet, signed by the wallet, waiting for the sponsor, signed by the sponsor, submitted with its
 * hash, then applied, failed, refused or of an unknown outcome. The executor's events (`onEvent`)
 * say what it builds, submits and learns from the ledger; it has no event for signatures, so the
 * panel wraps both signers and adds the four signer events below. Pure: the panel renders the rows
 * this file computes.
 */

export type SignerEvent =
  | { type: "wallet:asked" }
  | { type: "wallet:signed" }
  | { type: "sponsor:asked" }
  | { type: "sponsor:signed" };

export type ProgressEvent = CloseEvent | SignerEvent;

export type RowState =
  /** Not built yet: the merge waits for a ledger (the sequence guard) before it is built. */
  | "pending"
  | "building"
  | "wallet"
  | "wallet-signed"
  | "sponsor"
  | "sponsor-signed"
  | "submitted"
  | "applied"
  /**
   * Posted and not applied: `result` says whether the ledger failed it, Horizon refused it, or
   * whether it applied is not known.
   */
  | "failed"
  /** The run ended before the envelope was posted. */
  | "unsent"
  /** Posted, and the run ended before the executor learnt its outcome. */
  | "unsettled";

export interface TxRow {
  /** Unique per envelope: the re-plan round, the transaction's index and the attempt. */
  key: string;
  round: number;
  index: number;
  /** The envelope's attempt, from 1; 0 for a row made before its transaction was built. */
  attempt: number;
  /** Transactions in the plan of the row's round, when the row was made. */
  total: number | null;
  phase: string;
  opCount: number;
  state: RowState;
  hash: string | null;
  explorerUrl: string | null;
  ledger: number | null;
  feeChargedStroops: number | null;
  /**
   * For a failed row, the executor's word for it: "failed" (included in a ledger and failed),
   * "rejected" (refused before reaching a ledger) or "unknown" (whether it applied is not known).
   */
  result: string | null;
  /** Why it failed, from the ledger's result codes, or what the executor knows of it. */
  detail: string | null;
  /** The merge waits for a ledger (the sequence guard): the ledger it waits for. */
  waitingForLedger: number | null;
}

export interface ProgressState {
  /** Transactions in the plan of the current round; null before the executor's first plan. */
  total: number | null;
  round: number;
  /** The transactions of the current round's plan, for a row made before its envelope is built. */
  planned: ReadonlyArray<{ phase: string; opCount: number }>;
  rows: TxRow[];
  /** The executor's re-plans after a failed operation, in words. */
  notes: string[];
  /** Set by the "drift" event: the account changed since the approved plan. */
  drift: Extract<CloseEvent, { type: "drift" }> | null;
  /** Horizon's answer after the merge: false when the account is gone. */
  accountExists: boolean | null;
}

export function initialProgress(): ProgressState {
  return {
    total: null,
    round: 0,
    planned: [],
    rows: [],
    notes: [],
    drift: null,
    accountExists: null,
  };
}

/** The row the latest signer event belongs to: the envelope being built most recently. */
function current(state: ProgressState): TxRow | undefined {
  return state.rows.at(-1);
}

/** The latest row of a transaction index in a round: the one later events of that index update. */
function latest(state: ProgressState, index: number, round: number): TxRow | undefined {
  for (let i = state.rows.length - 1; i >= 0; i--) {
    const row = state.rows[i];
    if (row && row.index === index && row.round === round) return row;
  }
  return undefined;
}

/**
 * The row of an outcome: the envelope with the event's hash, which may be an earlier envelope of
 * the transaction that the executor found on the ledger after all; else the latest row of the index.
 */
function rowOf(state: ProgressState, event: { index: number; hash: string }): TxRow | undefined {
  return (
    state.rows.find((row) => row.hash === event.hash) ?? latest(state, event.index, state.round)
  );
}

/** A row for a transaction of the current round, before its envelope is built. */
function pendingRow(state: ProgressState, index: number): TxRow {
  const planned = state.planned[index];
  return {
    key: `${state.round}-${index}-0`,
    round: state.round,
    index,
    attempt: 0,
    total: state.total,
    phase: planned?.phase ?? "merge",
    opCount: planned?.opCount ?? 1,
    state: "pending",
    hash: null,
    explorerUrl: null,
    ledger: null,
    feeChargedStroops: null,
    result: null,
    detail: null,
    waitingForLedger: null,
  };
}

/** Applies one event; returns the same state object, changed. */
export function applyProgress(state: ProgressState, event: ProgressEvent): ProgressState {
  switch (event.type) {
    case "plan":
      state.total = event.plan.transactions.length;
      state.round = event.round ?? 0;
      state.planned = plannedOf(event.plan);
      if (state.round > 0) {
        state.notes.push(
          `Re-plan ${state.round}: an operation failed on the ledger, so the close was planned again from the account as it is now (${event.plan.transactions.length} transaction${event.plan.transactions.length === 1 ? "" : "s"} left).`,
        );
      }
      break;
    case "drift":
      state.drift = event;
      break;
    case "tx:building": {
      const round = event.round ?? state.round;
      const attempt = event.attempt ?? 1;
      const key = `${round}-${event.index}-${attempt}`;
      // The merge's wait for the sequence guard comes before it is built: its row is already there.
      const waiting = latest(state, event.index, round);
      if (waiting?.state === "pending") {
        waiting.key = key;
        waiting.attempt = attempt;
        waiting.phase = event.phase;
        waiting.opCount = event.opCount;
        waiting.state = "building";
        break;
      }
      state.rows.push({
        key,
        round,
        index: event.index,
        attempt,
        total: state.total,
        phase: event.phase,
        opCount: event.opCount,
        state: "building",
        hash: null,
        explorerUrl: null,
        ledger: null,
        feeChargedStroops: null,
        result: null,
        detail: null,
        waitingForLedger: null,
      });
      break;
    }
    case "wallet:asked":
    case "wallet:signed":
    case "sponsor:asked":
    case "sponsor:signed": {
      const row = current(state);
      if (row) row.state = SIGNER_STATES[event.type];
      break;
    }
    case "tx:submitted": {
      const row = latest(state, event.index, event.round ?? state.round);
      if (row) {
        row.state = "submitted";
        row.hash = event.hash;
        row.explorerUrl = event.explorerUrl;
      }
      break;
    }
    case "tx:confirmed": {
      const row = rowOf(state, event);
      if (row) {
        row.state = "applied";
        row.hash = event.hash;
        row.ledger = event.ledger;
        row.feeChargedStroops = event.feeChargedStroops;
        row.result = null;
        row.detail = null;
        row.waitingForLedger = null;
      }
      break;
    }
    case "tx:failed": {
      const row = rowOf(state, event);
      if (row) {
        row.state = "failed";
        row.hash = event.hash;
        row.result = event.result;
        row.detail = event.detail || null;
        row.waitingForLedger = null;
      }
      break;
    }
    case "wait": {
      // The executor waits for the sequence guard before it builds the merge's envelope, so the
      // row of the envelope to come is made here when there is none yet.
      let row = latest(state, event.index, state.round);
      if (!row || !WAITS_ON_ROW.has(row.state)) {
        if (event.state !== "start") break;
        row = pendingRow(state, event.index);
        state.rows.push(row);
      }
      row.waitingForLedger = event.state === "start" ? event.untilLedger : null;
      break;
    }
    case "verified":
      state.accountExists = event.accountExists;
      break;
    case "preflight":
    case "done":
      break;
  }
  return state;
}

/**
 * The run ended (with its report or without): a row still waiting for the ledger, the wallet, the
 * sponsor or its own building was never posted, and one posted without an outcome never got one
 * from this run, so neither keeps its waiting sentence. Returns the same state object, changed.
 */
export function endProgress(state: ProgressState): ProgressState {
  for (const row of state.rows) {
    if (row.state === "submitted") row.state = "unsettled";
    else if (UNSENT_AT_THE_END.has(row.state)) row.state = "unsent";
    row.waitingForLedger = null;
  }
  return state;
}

function plannedOf(plan: ClosePlan): ProgressState["planned"] {
  const planned: Array<{ phase: string; opCount: number }> = [];
  for (const tx of plan.transactions) planned[tx.index] = { phase: tx.phase, opCount: tx.opCount };
  return planned;
}

const SIGNER_STATES: Record<SignerEvent["type"], RowState> = {
  "wallet:asked": "wallet",
  "wallet:signed": "wallet-signed",
  "sponsor:asked": "sponsor",
  "sponsor:signed": "sponsor-signed",
};

/** The states of a row a wait may still apply to: its envelope is not posted yet. */
const WAITS_ON_ROW: ReadonlySet<RowState> = new Set(["pending", "building"]);

/** The states of a row whose envelope was never posted. */
const UNSENT_AT_THE_END: ReadonlySet<RowState> = new Set([
  "pending",
  "building",
  "wallet",
  "wallet-signed",
  "sponsor",
  "sponsor-signed",
]);

/** A row in words, for the progress list: what happened to the envelope last. */
export function rowSentence(row: TxRow, wallet: string): string {
  const waiting =
    row.waitingForLedger !== null
      ? `waiting for ledger ${row.waitingForLedger}: a merge may not run before it`
      : null;
  switch (row.state) {
    case "pending":
      return waiting ?? "next to be built";
    case "building":
      return waiting ?? "being built";
    case "wallet":
      return `waiting for your signature in ${wallet}`;
    case "wallet-signed":
      return `signed in ${wallet}; asking the sponsor`;
    case "sponsor":
      return "waiting for the sponsor's signature on the fee bump";
    case "sponsor-signed":
      return "the sponsor signed the fee bump; submitting";
    case "submitted":
      return "submitted; waiting for the ledger";
    case "applied":
      return `applied in ledger ${row.ledger ?? "?"}; the sponsor paid ${xlm(row.feeChargedStroops ?? Number.NaN)}`;
    case "failed":
      return failedSentence(row);
    case "unsent":
      return "not submitted: the close ended before it was sent";
    case "unsettled":
      return "submitted; the close ended before its outcome was known (the receipt has the report)";
  }
}

/** A failed row in the executor's terms: on the ledger, before it, or not known. */
function failedSentence(row: TxRow): string {
  const detail = row.detail ? ` (${row.detail})` : "";
  switch (row.result) {
    case "failed":
      return `failed on the ledger${detail}`;
    case "rejected":
      return `refused before the ledger${detail}`;
    case "unknown":
      return `outcome unknown${row.detail ? `: ${row.detail}` : ""}`;
    default:
      return `not applied${row.result ? ` (${row.result})` : ""}${detail}`;
  }
}

/**
 * The row's title: "Transaction 2 of 3 (cleanup, 4 operations)", with the re-plan before the phase
 * and the attempt after the first; the total is the one of the row's own round.
 */
export function rowTitle(row: TxRow): string {
  const of = row.total === null ? "" : ` of ${row.total}`;
  const ops = `${row.opCount} operation${row.opCount === 1 ? "" : "s"}`;
  const attempt = row.attempt > 1 ? `, envelope ${row.attempt}` : "";
  const round = row.round > 0 ? `re-plan ${row.round}, ` : "";
  return `Transaction ${row.index + 1}${of} (${round}${row.phase}, ${ops}${attempt})`;
}

export interface Outcome {
  /** The report's status in capitals, as the CLI prints it. */
  word: string;
  sentence: string;
  /** The run stopped before signing because the account or the quotes changed since the plan. */
  drift: boolean;
  /**
   * Nothing was sent to the ledger: the report holds no envelope that was posted (one signed but
   * stopped before its POST counts no attempt).
   */
  nothingSubmitted: boolean;
}

/** What the run ended in, for the receipt's first line. */
export function outcomeOf(report: CloseReport): Outcome {
  const word = report.status.toUpperCase();
  const nothingSubmitted = report.transactions.every((tx) => tx.attempts === 0);
  const code = report.stop?.code;
  const drift = code === "PLAN_CHANGED" || code === "XLM_TO_DESTINATION_FELL";
  const message = report.message ? ` ${report.message}` : "";
  switch (report.status) {
    case "closed":
      return {
        word,
        drift: false,
        nothingSubmitted,
        sentence:
          report.verification?.accountExists === false
            ? `The account is closed: Horizon answers 404 for ${report.account}.`
            : `The merge applied.${message}`,
      };
    case "aborted":
      return {
        word,
        drift,
        nothingSubmitted,
        sentence: drift
          ? code === "XLM_TO_DESTINATION_FELL"
            ? "Stopped before anything was signed: planned again just now, the close would send less XLM to the destination than the plan you approved (a quote got worse). Nothing was submitted; plan again to see the new figures."
            : "Stopped before anything was signed: the account changed since the plan you approved. Nothing was submitted; plan again to see what the close would do now."
          : `Stopped before anything was submitted.${message}`,
      };
    case "partial":
      return {
        word,
        drift: false,
        nothingSubmitted,
        sentence: `The cleanup ran, but the account was not merged.${message}`,
      };
    case "failed":
      return {
        word,
        drift: false,
        nothingSubmitted,
        sentence: `Stopped part-way.${message} Running the close again continues from the ledger.`,
      };
    case "running":
      return { word, drift: false, nothingSubmitted, sentence: "The close is still running." };
  }
}
