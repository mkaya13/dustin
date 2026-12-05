import type { CloseEvent, CloseReport } from "@mkaya13/stellar-dustin";
import { xlm } from "../view";

/**
 * The progress of a close in the panel, one row per envelope (story E6-S4): built, waiting for the
 * wallet, signed by the wallet, waiting for the sponsor, signed by the sponsor, submitted with its
 * hash, then applied or failed. The executor's events (`onEvent`) say what it builds, submits and
 * learns from the ledger; it has no event for signatures, so the panel wraps both signers and adds
 * the four signer events below. Pure: the panel renders the rows this file computes.
 */

export type SignerEvent =
  | { type: "wallet:asked" }
  | { type: "wallet:signed" }
  | { type: "sponsor:asked" }
  | { type: "sponsor:signed" };

export type ProgressEvent = CloseEvent | SignerEvent;

export type RowState =
  | "building"
  | "wallet"
  | "wallet-signed"
  | "sponsor"
  | "sponsor-signed"
  | "submitted"
  | "applied"
  | "failed";

export interface TxRow {
  /** Unique per envelope: the re-plan round, the transaction's index and the attempt. */
  key: string;
  round: number;
  index: number;
  attempt: number;
  phase: string;
  opCount: number;
  state: RowState;
  hash: string | null;
  explorerUrl: string | null;
  ledger: number | null;
  feeChargedStroops: number | null;
  /** Why it failed, from the ledger's result codes. */
  detail: string | null;
  /** The merge waits for a ledger (the sequence guard): the ledger it waits for. */
  waitingForLedger: number | null;
}

export interface ProgressState {
  /** Transactions in the plan of the current round; null before the executor's first plan. */
  total: number | null;
  round: number;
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

/** The latest row of a transaction index, the one later events of that index update. */
function latest(state: ProgressState, index: number): TxRow | undefined {
  for (let i = state.rows.length - 1; i >= 0; i--) {
    const row = state.rows[i];
    if (row && row.index === index) return row;
  }
  return undefined;
}

/** Applies one event; returns the same state object, changed. */
export function applyProgress(state: ProgressState, event: ProgressEvent): ProgressState {
  switch (event.type) {
    case "plan":
      state.total = event.plan.transactions.length;
      state.round = event.round ?? 0;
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
      state.rows.push({
        key: `${round}-${event.index}-${attempt}`,
        round,
        index: event.index,
        attempt,
        phase: event.phase,
        opCount: event.opCount,
        state: "building",
        hash: null,
        explorerUrl: null,
        ledger: null,
        feeChargedStroops: null,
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
      const row = latest(state, event.index);
      if (row) {
        row.state = "submitted";
        row.hash = event.hash;
        row.explorerUrl = event.explorerUrl;
      }
      break;
    }
    case "tx:confirmed": {
      const row = latest(state, event.index);
      if (row) {
        row.state = "applied";
        row.hash = event.hash;
        row.ledger = event.ledger;
        row.feeChargedStroops = event.feeChargedStroops;
        row.waitingForLedger = null;
      }
      break;
    }
    case "tx:failed": {
      const row = latest(state, event.index);
      if (row) {
        row.state = "failed";
        row.hash = event.hash;
        row.detail = [event.result, event.detail].filter(Boolean).join(": ");
      }
      break;
    }
    case "wait": {
      const row = latest(state, event.index);
      if (row) row.waitingForLedger = event.state === "start" ? event.untilLedger : null;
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

const SIGNER_STATES: Record<SignerEvent["type"], RowState> = {
  "wallet:asked": "wallet",
  "wallet:signed": "wallet-signed",
  "sponsor:asked": "sponsor",
  "sponsor:signed": "sponsor-signed",
};

/** A row in words, for the progress list: what happened to the envelope last. */
export function rowSentence(row: TxRow, wallet: string): string {
  switch (row.state) {
    case "building":
      return row.waitingForLedger !== null
        ? `waiting for ledger ${row.waitingForLedger}: a merge may not run before it`
        : "being built";
    case "wallet":
      return `waiting for your signature in ${wallet}`;
    case "wallet-signed":
      return `signed in ${wallet}; asking the sponsor`;
    case "sponsor":
      return "waiting for the sponsor's signature on the fee bump";
    case "sponsor-signed":
      return "the sponsor signed the fee bump; submitting";
    case "submitted":
      return row.waitingForLedger !== null
        ? `submitted; waiting for ledger ${row.waitingForLedger}`
        : "submitted; waiting for the ledger";
    case "applied":
      return `applied in ledger ${row.ledger ?? "?"}; the sponsor paid ${xlm(row.feeChargedStroops ?? Number.NaN)}`;
    case "failed":
      return `failed on the ledger${row.detail ? ` (${row.detail})` : ""}`;
  }
}

/** The row's title: "Transaction 2 of 3, cleanup, 4 operations", with the attempt after the first. */
export function rowTitle(row: TxRow, total: number | null): string {
  const of = total === null ? "" : ` of ${total}`;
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
