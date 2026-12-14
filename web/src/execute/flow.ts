import type { ClosePlan } from "@mkaya13/stellar-dustin";
import { xlm } from "../view";

/**
 * When the panel lets the reader press "Close the account" (story E6-S4): a sponsor is connected,
 * the plan made with it is the plan the reader saw above (the same plan hash: the account has not
 * changed since), it is CLOSABLE and its fee bids fit the sponsor's budget, the wallet that holds
 * the account is connected, the last 4 characters of the destination are typed, as the CLI asks
 * before `close --execute` (src/cli/commands/close.ts), and no close is running or finished. Pure,
 * for the unit tests.
 */

/** The characters the reader types to confirm: the destination's last four, as the CLI asks. */
export function destinationTail(destination: string): string {
  return destination.slice(-4);
}

/** The CLI's rule: the answer, trimmed, equals the tail exactly. */
export function isConfirmed(typed: string, destination: string): boolean {
  return destination.length >= 4 && typed.trim() === destinationTail(destination);
}

export interface GateInput {
  /** The sponsor answered and its signer is ready. */
  sponsorReady: boolean;
  /** The plan made with the sponsor as the fee payer; null until it is made. */
  approved: ClosePlan | null;
  /** The hash of the plan on the page, the one the reader read and the panel was opened for. */
  shownPlanHash: string;
  walletReady: boolean;
  typed: string;
  running: boolean;
  /** A close ran in this panel; plan again for another. */
  finished: boolean;
}

export interface Gate {
  enabled: boolean;
  /** Why the button is off, or what it does when on. */
  why: string;
  /** Only planning again can help: the panel offers it beside the reason. */
  planAgain?: true;
}

export function closeGate(input: GateInput): Gate {
  if (input.running) return { enabled: false, why: "The close is running." };
  if (input.finished) {
    return { enabled: false, why: "This close has run. Plan again to close another account." };
  }
  const { approved } = input;
  if (!input.sponsorReady || !approved) {
    return { enabled: false, why: "Step 1 first: choose and connect a fee sponsor." };
  }
  // The SOW's rule: the page refuses to run if the account changed since the plan. The plan hash
  // covers the plan's structure only, not its fees or its fee payer, so the plan made with the
  // sponsor differs from the one on the page only when the account (or a route of its balances)
  // changed in between.
  if (approved.planHash !== input.shownPlanHash) {
    return {
      enabled: false,
      why: "The account changed since the plan above was made: plan again to see what the close would do now.",
      planAgain: true,
    };
  }
  if (approved.status !== "closable") {
    return {
      enabled: false,
      why: "The plan made with this sponsor is not CLOSABLE, so there is nothing this page can run.",
    };
  }
  if (!approved.fees.withinBudget) {
    return {
      enabled: false,
      why: `The fee bids total ${xlm(approved.fees.totalStroops)}, over the sponsor's budget of ${xlm(approved.fees.budgetStroops)} for this close: choose another sponsor, or connect this one again later.`,
    };
  }
  if (!input.walletReady) {
    return { enabled: false, why: "Step 2 first: connect the wallet that holds the account." };
  }
  if (!isConfirmed(input.typed, approved.destination)) {
    // The destination is in full in the summary above; the hint does not give the answer away.
    return {
      enabled: false,
      why: "Type the last 4 characters of the destination to confirm.",
    };
  }
  return {
    enabled: true,
    why: "Your wallet will ask you to sign each transaction; the sponsor signs the fee bumps.",
  };
}
