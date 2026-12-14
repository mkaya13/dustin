import type { ClosePlan, CloseReport } from "@mkaya13/stellar-dustin";
import { describe, expect, it } from "vitest";
import {
  applyProgress,
  endProgress,
  initialProgress,
  outcomeOf,
  rowSentence,
  rowTitle,
  type ProgressEvent,
} from "../src/execute/progress";

const HASH_1 = "a".repeat(64);
const HASH_2 = "b".repeat(64);
const HASH_3 = "c".repeat(64);
const planOf = (count: number) =>
  ({
    transactions: Array.from({ length: count }, (_, index) => ({
      index,
      phase: index === count - 1 ? "merge" : "cleanup",
      opCount: index === count - 1 ? 1 : 4,
    })),
  }) as unknown as ClosePlan;

function run(events: ProgressEvent[]) {
  const state = initialProgress();
  for (const event of events) applyProgress(state, event);
  return state;
}

describe("applyProgress", () => {
  it("follows each envelope from building to applied, with the signer events in between", () => {
    const state = run([
      { type: "plan", plan: planOf(2), round: 0 },
      { type: "tx:building", index: 0, phase: "cleanup", opCount: 3, attempt: 1, round: 0 },
      { type: "wallet:asked" },
    ]);
    expect(state.total).toBe(2);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]?.state).toBe("wallet");
    expect(rowSentence(state.rows[0]!, "Varial")).toBe("waiting for your signature in Varial");

    applyProgress(state, { type: "wallet:signed" });
    expect(rowSentence(state.rows[0]!, "Varial")).toBe("signed in Varial; asking the sponsor");
    applyProgress(state, { type: "sponsor:asked" });
    expect(state.rows[0]?.state).toBe("sponsor");
    applyProgress(state, { type: "sponsor:signed" });
    applyProgress(state, {
      type: "tx:submitted",
      index: 0,
      hash: HASH_1,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${HASH_1}`,
      attempt: 1,
      round: 0,
    });
    expect(state.rows[0]).toMatchObject({ state: "submitted", hash: HASH_1 });
    applyProgress(state, {
      type: "tx:confirmed",
      index: 0,
      hash: HASH_1,
      ledger: 1234,
      feeChargedStroops: 400,
    });
    expect(rowSentence(state.rows[0]!, "Varial")).toBe(
      "applied in ledger 1234; the sponsor paid 0.0000400 XLM",
    );
    expect(rowTitle(state.rows[0]!)).toBe("Transaction 1 of 2 (cleanup, 3 operations)");
  });

  it("gives a rebuilt envelope a row of its own, and a failure its result codes", () => {
    const state = run([
      { type: "plan", plan: planOf(1) },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1 },
      { type: "tx:submitted", index: 0, hash: HASH_1, explorerUrl: "x", attempt: 1 },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 2 },
      { type: "tx:submitted", index: 0, hash: HASH_2, explorerUrl: "y", attempt: 2 },
      {
        type: "tx:failed",
        index: 0,
        hash: HASH_2,
        result: "failed",
        detail: "tx_failed / op_underfunded: The account cannot pay.",
      },
    ]);
    expect(state.rows.map((r) => [r.key, r.state, r.hash])).toEqual([
      ["0-0-1", "submitted", HASH_1],
      ["0-0-2", "failed", HASH_2],
    ]);
    expect(rowTitle(state.rows[1]!)).toBe("Transaction 1 of 1 (merge, 1 operation, envelope 2)");
    expect(rowSentence(state.rows[1]!, "Albedo")).toBe(
      "failed on the ledger (tx_failed / op_underfunded: The account cannot pay.)",
    );
  });

  it("words a failure from the executor's result: failed on the ledger, refused before it, or unknown", () => {
    const failed = (result: string, detail: string) =>
      run([
        { type: "plan", plan: planOf(1) },
        { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1 },
        { type: "tx:submitted", index: 0, hash: HASH_1, explorerUrl: "x", attempt: 1 },
        { type: "tx:failed", index: 0, hash: HASH_1, result, detail },
      ]).rows[0]!;
    const rejected = failed("rejected", "HTTP 429: Horizon's rate limit refused the request.");
    expect(rejected).toMatchObject({ state: "failed", result: "rejected" });
    expect(rowSentence(rejected, "Varial")).toBe(
      "refused before the ledger (HTTP 429: Horizon's rate limit refused the request.)",
    );
    const unknown = failed("unknown", "It was not found by hash; it may still apply.");
    expect(rowSentence(unknown, "Varial")).toBe(
      "outcome unknown: It was not found by hash; it may still apply.",
    );
    expect(rowSentence(failed("failed", ""), "Varial")).toBe("failed on the ledger");
    expect(rowSentence(failed("unknown", ""), "Varial")).toBe("outcome unknown");
  });

  it("settles the envelope the outcome names, an earlier one found on the ledger after all", () => {
    // The executor looks up an earlier envelope whose outcome was unknown (findEarlier) and
    // confirms it by its own hash, while a later envelope of the same transaction was refused.
    const state = run([
      { type: "plan", plan: planOf(1) },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1 },
      { type: "tx:submitted", index: 0, hash: HASH_1, explorerUrl: "x", attempt: 1 },
      { type: "tx:failed", index: 0, hash: HASH_1, result: "unknown", detail: "Not found." },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 2 },
      { type: "tx:submitted", index: 0, hash: HASH_2, explorerUrl: "y", attempt: 2 },
      { type: "tx:failed", index: 0, hash: HASH_2, result: "rejected", detail: "tx_bad_seq." },
      { type: "tx:confirmed", index: 0, hash: HASH_1, ledger: 77, feeChargedStroops: 200 },
    ]);
    expect(state.rows.map((r) => [r.hash, r.state, r.result])).toEqual([
      [HASH_1, "applied", null],
      [HASH_2, "failed", "rejected"],
    ]);
    expect(rowSentence(state.rows[0]!, "Varial")).toBe(
      "applied in ledger 77; the sponsor paid 0.0000200 XLM",
    );
  });

  it("titles each row with the total of its own round", () => {
    const state = run([
      { type: "plan", plan: planOf(3), round: 0 },
      { type: "tx:building", index: 2, phase: "merge", opCount: 1, attempt: 1, round: 0 },
      { type: "tx:submitted", index: 2, hash: HASH_1, explorerUrl: "x", attempt: 1, round: 0 },
      { type: "tx:failed", index: 2, hash: HASH_1, result: "failed", detail: "" },
      { type: "plan", plan: planOf(1), round: 1 },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1, round: 1 },
    ]);
    expect(state.rows.map((row) => rowTitle(row))).toEqual([
      "Transaction 3 of 3 (merge, 1 operation)",
      "Transaction 1 of 1 (re-plan 1, merge, 1 operation)",
    ]);
  });

  it("says that an envelope never posted was not submitted once the run ends", () => {
    const state = run([
      { type: "plan", plan: planOf(3) },
      { type: "tx:building", index: 0, phase: "cleanup", opCount: 4, attempt: 1 },
      { type: "tx:submitted", index: 0, hash: HASH_1, explorerUrl: "x", attempt: 1 },
      { type: "tx:confirmed", index: 0, hash: HASH_1, ledger: 5, feeChargedStroops: 500 },
      { type: "tx:building", index: 1, phase: "cleanup", opCount: 4, attempt: 1 },
      { type: "wallet:asked" },
    ]);
    // The wallet declined, or the reader pressed Stop: the run ends with the row still waiting.
    expect(rowSentence(state.rows[1]!, "Varial")).toBe("waiting for your signature in Varial");
    endProgress(state);
    expect(state.rows.map((r) => r.state)).toEqual(["applied", "unsent"]);
    expect(rowSentence(state.rows[1]!, "Varial")).toBe(
      "not submitted: the close ended before it was sent",
    );
    // So does every other state before the POST, and a posted one that got no outcome says so.
    for (const signer of ["wallet:signed", "sponsor:asked", "sponsor:signed"] as const) {
      const one = run([
        { type: "plan", plan: planOf(1) },
        { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1 },
        { type: signer },
      ]);
      expect(endProgress(one).rows[0]?.state).toBe("unsent");
    }
    const posted = run([
      { type: "plan", plan: planOf(1) },
      { type: "tx:building", index: 0, phase: "merge", opCount: 1, attempt: 1 },
      { type: "tx:submitted", index: 0, hash: HASH_3, explorerUrl: "z", attempt: 1 },
    ]);
    endProgress(posted);
    expect(posted.rows[0]?.state).toBe("unsettled");
    expect(rowSentence(posted.rows[0]!, "Varial")).toMatch(/^submitted; the close ended before/);
  });

  it("notes the sequence guard's wait, which comes before the merge is built, a re-plan, a drift and the final check", () => {
    // The executor's order: the merge's preflight waits for the guard, then the merge is built.
    const state = run([
      { type: "plan", plan: planOf(2), round: 0 },
      {
        type: "wait",
        reason: "sequence",
        state: "start",
        index: 1,
        untilLedger: 900,
        currentLedger: 898,
      },
    ]);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ index: 1, state: "pending", phase: "merge" });
    expect(rowTitle(state.rows[0]!)).toBe("Transaction 2 of 2 (merge, 1 operation)");
    expect(rowSentence(state.rows[0]!, "Varial")).toBe(
      "waiting for ledger 900: a merge may not run before it",
    );
    applyProgress(state, {
      type: "wait",
      reason: "sequence",
      state: "end",
      index: 1,
      untilLedger: 900,
      currentLedger: 899,
    });
    applyProgress(state, { type: "tx:building", index: 1, phase: "merge", opCount: 1 });
    // The same row goes on: it is the merge's first envelope.
    expect(state.rows.map((r) => [r.key, r.state])).toEqual([["0-1-1", "building"]]);
    expect(rowSentence(state.rows[0]!, "Varial")).toBe("being built");
    // A wait that ends the run (the guard's bound ran out) leaves a row that was never sent.
    const stopped = run([
      { type: "plan", plan: planOf(1), round: 0 },
      {
        type: "wait",
        reason: "sequence",
        state: "start",
        index: 0,
        untilLedger: 900,
        currentLedger: 898,
      },
    ]);
    expect(endProgress(stopped).rows[0]).toMatchObject({ state: "unsent", waitingForLedger: null });
    applyProgress(state, { type: "plan", plan: planOf(1), round: 1 });
    expect(state.notes).toEqual([
      "Re-plan 1: an operation failed on the ledger, so the close was planned again from the account as it is now (1 transaction left).",
    ]);
    applyProgress(state, {
      type: "drift",
      action: "abort",
      previousPlanHash: "p",
      planHash: "q",
    });
    expect(state.drift).toMatchObject({ action: "abort" });
    applyProgress(state, { type: "verified", accountExists: false });
    expect(state.accountExists).toBe(false);
  });
});

const report = (over: Partial<CloseReport>): CloseReport =>
  ({
    account: "GACCOUNT",
    status: "closed",
    message: null,
    stop: null,
    transactions: [],
    verification: null,
    ...over,
  }) as CloseReport;

describe("outcomeOf", () => {
  it("names a closed account by Horizon's 404", () => {
    const outcome = outcomeOf(
      report({
        status: "closed",
        transactions: [{ attempts: 1 }] as CloseReport["transactions"],
        verification: { accountExists: false } as CloseReport["verification"],
      }),
    );
    expect(outcome).toEqual({
      word: "CLOSED",
      drift: false,
      nothingSubmitted: false,
      sentence: "The account is closed: Horizon answers 404 for GACCOUNT.",
    });
  });

  it("explains a drift stop before signing, for a changed account and for a worse quote", () => {
    const changed = outcomeOf(
      report({
        status: "aborted",
        stop: { code: "PLAN_CHANGED", stage: "plan", verdict: "replan", detail: "" },
      }),
    );
    expect(changed).toMatchObject({ word: "ABORTED", drift: true, nothingSubmitted: true });
    expect(changed.sentence).toMatch(/the account changed since the plan you approved/);
    const worse = outcomeOf(
      report({
        status: "aborted",
        stop: { code: "XLM_TO_DESTINATION_FELL", stage: "plan", verdict: "replan", detail: "" },
      }),
    );
    expect(worse.drift).toBe(true);
    expect(worse.sentence).toMatch(/less XLM to the destination/);
  });

  it("counts an envelope signed but stopped before its POST as nothing submitted", () => {
    const stopped = outcomeOf(
      report({
        status: "aborted",
        transactions: [{ attempts: 0 }] as CloseReport["transactions"],
        stop: { code: "EXECUTION_INTERRUPTED", stage: "submit", verdict: "stop", detail: "" },
      }),
    );
    expect(stopped).toMatchObject({ drift: false, nothingSubmitted: true });
  });

  it("says what a failed or partial run means, with the report's message", () => {
    expect(
      outcomeOf(report({ status: "failed", message: "The merge was rejected." })).sentence,
    ).toBe(
      "Stopped part-way. The merge was rejected. Running the close again continues from the ledger.",
    );
    expect(outcomeOf(report({ status: "partial" })).sentence).toBe(
      "The cleanup ran, but the account was not merged.",
    );
    expect(
      outcomeOf(report({ status: "aborted", message: "Over budget.", stop: null })),
    ).toMatchObject({
      drift: false,
      sentence: "Stopped before anything was submitted. Over budget.",
    });
  });
});
