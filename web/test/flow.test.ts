import type { ClosePlan } from "@mkaya13/stellar-dustin";
import { describe, expect, it } from "vitest";
import { closeGate, destinationTail, isConfirmed, type GateInput } from "../src/execute/flow";

const DESTINATION = "GBQGXZ5VXYZ5Q7MUZPNO6NY7W54RV4Q7SB4KT6H6U7MH7ZNZXV3VDH2C";
const SHOWN_HASH = "a".repeat(64);

const plan = (
  status: ClosePlan["status"],
  over: { planHash?: string; totalStroops?: number; budgetStroops?: number } = {},
): ClosePlan => {
  const totalStroops = over.totalStroops ?? 148_500;
  const budgetStroops = over.budgetStroops ?? 2_000_000;
  return {
    status,
    destination: DESTINATION,
    planHash: over.planHash ?? SHOWN_HASH,
    fees: { totalStroops, budgetStroops, withinBudget: totalStroops <= budgetStroops },
  } as unknown as ClosePlan;
};

const ready: GateInput = {
  sponsorReady: true,
  approved: plan("closable"),
  shownPlanHash: SHOWN_HASH,
  walletReady: true,
  typed: "DH2C",
  running: false,
  finished: false,
};

describe("the typed confirmation", () => {
  it("is the destination's last 4 characters, typed exactly, as the CLI asks", () => {
    expect(destinationTail(DESTINATION)).toBe("DH2C");
    expect(isConfirmed("DH2C", DESTINATION)).toBe(true);
    expect(isConfirmed("  DH2C ", DESTINATION)).toBe(true);
    expect(isConfirmed("dh2c", DESTINATION)).toBe(false);
    expect(isConfirmed("H2C", DESTINATION)).toBe(false);
    expect(isConfirmed("", DESTINATION)).toBe(false);
    expect(isConfirmed("", "")).toBe(false);
  });
});

describe("closeGate", () => {
  it("is on only with a sponsor, the plan on the page, CLOSABLE and within budget, the wallet and the confirmation", () => {
    expect(closeGate(ready)).toMatchObject({ enabled: true });
    expect(closeGate(ready).planAgain).toBeUndefined();
  });

  it("says what is missing, in the order the panel asks for it", () => {
    expect(closeGate({ ...ready, sponsorReady: false })).toEqual({
      enabled: false,
      why: "Step 1 first: choose and connect a fee sponsor.",
    });
    expect(closeGate({ ...ready, approved: null }).enabled).toBe(false);
    expect(closeGate({ ...ready, walletReady: false })).toEqual({
      enabled: false,
      why: "Step 2 first: connect the wallet that holds the account.",
    });
  });

  it("asks for the confirmation without giving the answer away", () => {
    const gate = closeGate({ ...ready, typed: "DH2" });
    expect(gate).toEqual({
      enabled: false,
      why: "Type the last 4 characters of the destination to confirm.",
    });
    expect(gate.why).not.toContain("DH2C");
  });

  it("refuses a plan made with the sponsor that is not the plan on the page, and offers to plan again", () => {
    // The plan hash leaves fees and the fee payer out: a new hash means the account changed.
    const changed = closeGate({
      ...ready,
      approved: plan("closable", { planHash: "b".repeat(64) }),
    });
    expect(changed).toEqual({
      enabled: false,
      why: "The account changed since the plan above was made: plan again to see what the close would do now.",
      planAgain: true,
    });
    // Before the wallet and the confirmation: nothing the reader does in the panel can help.
    expect(
      closeGate({
        ...ready,
        approved: plan("blocked", { planHash: "b".repeat(64) }),
        walletReady: false,
        typed: "",
      }),
    ).toMatchObject({ enabled: false, planAgain: true });
  });

  it("refuses a plan that is not CLOSABLE", () => {
    expect(closeGate({ ...ready, approved: plan("blocked") })).toMatchObject({
      enabled: false,
      why: expect.stringMatching(/not CLOSABLE/) as string,
    });
  });

  it("refuses a plan whose bids are over the sponsor's budget for the close", () => {
    const over = closeGate({
      ...ready,
      approved: plan("closable", { totalStroops: 148_500, budgetStroops: 50_000 }),
    });
    expect(over).toEqual({
      enabled: false,
      why: "The fee bids total 0.0148500 XLM, over the sponsor's budget of 0.0050000 XLM for this close: choose another sponsor, or connect this one again later.",
    });
    expect(over.planAgain).toBeUndefined();
    // Exactly the budget is within it.
    expect(
      closeGate({
        ...ready,
        approved: plan("closable", { totalStroops: 50_000, budgetStroops: 50_000 }),
      }).enabled,
    ).toBe(true);
  });

  it("is off while a close runs and after it ran", () => {
    expect(closeGate({ ...ready, running: true })).toEqual({
      enabled: false,
      why: "The close is running.",
    });
    expect(closeGate({ ...ready, finished: true }).enabled).toBe(false);
  });
});
