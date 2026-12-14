import { keypairSigner } from "@mkaya13/stellar-dustin";
import { Keypair } from "@stellar/stellar-sdk";
import { demoSponsor } from "./demo-sponsor";
import type { WorkerMessage } from "./worker-protocol";

/**
 * The demo sponsor's worker (decision I2-06, story E6-S4): a dedicated module worker the page starts
 * only when the reader chooses "Demo sponsor in this tab". The throwaway key is made here, with the
 * browser's random source, and lives only in this worker's memory, inside the signer: it is never
 * posted to the page, stored or shown, and it is gone when the page ends the worker or the tab
 * closes. The page talks to it through worker-transport.ts.
 */

// The worker's global scope, typed by the two members this file uses: the page's tsconfig has the
// DOM library, not the WebWorker one.
const scope = globalThis as unknown as {
  postMessage(message: WorkerMessage): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

const sponsor = demoSponsor({
  newSigner: () => keypairSigner(Keypair.random()),
  post: (message) => scope.postMessage(message),
});

scope.addEventListener("message", (event) => {
  void sponsor.handle(event.data);
});
