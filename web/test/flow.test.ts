import type { ClosePlan } from "@mkaya13/stellar-dustin";
import { describe, expect, it } from "vitest";
import { closeGate, destinationTail, isConfirmed, type GateInput } from "../src/execute/flow";

const DESTINATION = "GBQGXZ5VXYZ5Q7MUZPNO6NY7W54RV4Q7SB4KT6H6U7MH7ZNZXV3VDH2C";

const plan = (status: ClosePlan["status"]): ClosePlan =>
  ({ status, destination: DESTINATION }) as unknown as ClosePlan;

const ready: GateInput = {
  sponsorReady: true,
  approved: plan("closable"),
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
  it("is on only with a sponsor, a CLOSABLE plan, the wallet and the confirmation", () => {
    expect(closeGate(ready)).toMatchObject({ enabled: true });
  });

  it("says what is missing, in the order the panel asks for it", () => {
    expect(closeGate({ ...ready, sponsorReady: false })).toEqual({
      enabled: false,
      why: "Step 1 first: choose and connect a fee sponsor.",
    });
    expect(closeGate({ ...ready, approved: null }).enabled).toBe(false);
    expect(closeGate({ ...ready, approved: plan("blocked") })).toMatchObject({
      enabled: false,
      why: expect.stringMatching(/not CLOSABLE/) as string,
    });
    expect(closeGate({ ...ready, walletReady: false })).toEqual({
      enabled: false,
      why: "Step 2 first: connect the wallet that holds the account.",
    });
    expect(closeGate({ ...ready, typed: "DH2" })).toEqual({
      enabled: false,
      why: "Type the last 4 characters of the destination (DH2C) to confirm.",
    });
  });

  it("is off while a close runs and after it ran", () => {
    expect(closeGate({ ...ready, running: true })).toEqual({
      enabled: false,
      why: "The close is running.",
    });
    expect(closeGate({ ...ready, finished: true }).enabled).toBe(false);
  });
});
