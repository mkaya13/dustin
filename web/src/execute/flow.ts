import type { ClosePlan } from "@mkaya13/stellar-dustin";

/**
 * When the panel lets the reader press "Close the account" (story E6-S4): a sponsor is connected
 * and the plan made with it is CLOSABLE, the wallet that holds the account is connected, the last
 * 4 characters of the destination are typed, as the CLI asks before `close --execute`
 * (src/cli/commands/close.ts), and no close is running or finished. Pure, for the unit tests.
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
}

export function closeGate(input: GateInput): Gate {
  if (input.running) return { enabled: false, why: "The close is running." };
  if (input.finished) {
    return { enabled: false, why: "This close has run. Plan again to close another account." };
  }
  if (!input.sponsorReady || !input.approved) {
    return { enabled: false, why: "Step 1 first: choose and connect a fee sponsor." };
  }
  if (input.approved.status !== "closable") {
    return {
      enabled: false,
      why: "The plan made with this sponsor is not CLOSABLE, so there is nothing this page can run.",
    };
  }
  if (!input.walletReady) {
    return { enabled: false, why: "Step 2 first: connect the wallet that holds the account." };
  }
  if (!isConfirmed(input.typed, input.approved.destination)) {
    return {
      enabled: false,
      why: `Type the last 4 characters of the destination (${destinationTail(input.approved.destination)}) to confirm.`,
    };
  }
  return {
    enabled: true,
    why: "Your wallet will ask you to sign each transaction; the sponsor signs the fee bumps.",
  };
}
