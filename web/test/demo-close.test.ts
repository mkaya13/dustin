import {
  connectSponsor,
  keypairSigner,
  planClose,
  type CloseReport,
  type SponsorAuditRecord,
} from "@mkaya13/stellar-dustin";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
// The repository's in-memory testnet (see run.test.ts): Horizon's reads, and posted fee bumps applied.
import { FakeLedger } from "../../test/helpers/fake-ledger";
import { demoSponsor, FRIENDBOT_URL } from "../src/execute/demo-sponsor";
import { planWithSponsor, runClose } from "../src/execute/run";
import { workerSponsorTransport, type DemoSponsorTransport } from "../src/execute/worker-transport";
import { describeError, isDustinError } from "../src/plan";

/**
 * The demo sponsor end to end, without a browser (story E6-S4): the inside of the worker with the
 * SDK's real policy-guarded sponsor (`createSponsorService`, its published defaults), reached over
 * a real MessageChannel by `workerSponsorTransport()`, connected with `connectSponsor()` and used
 * by `executeClose()` to close an account on the fake ledger. A refusal of the policy crosses the
 * channel as `{ code, message, guard, remedy }` and comes back as the DustinError the HTTP
 * transport would raise, which `sponsorSigner()` passes on as it is.
 */

const LEDGER = 2_500_000;
const noSleep = () => Promise.resolve();

function world() {
  const holder = Keypair.random();
  const destination = Keypair.random().publicKey();
  const ledger = new FakeLedger(LEDGER);
  const account = FakeLedger.plainAccount(holder.publicKey(), "10.0000000", LEDGER);
  account.data = { "dustin.web": btoa("demo") };
  account.subentry_count += 1;
  ledger.accounts.set(holder.publicKey(), account);
  ledger.accounts.set(destination, FakeLedger.plainAccount(destination, "1.0000000", LEDGER));
  vi.stubGlobal("fetch", ledger.fetch);
  return { holder, destination, ledger };
}

/** Starts the demo sponsor behind a MessageChannel; Friendbot funds it on the fake ledger. */
async function startDemo(ledger: FakeLedger) {
  const channel = new MessageChannel();
  const audit: SponsorAuditRecord[] = [];
  const sponsor = demoSponsor({
    newSigner: () => keypairSigner(Keypair.random()),
    post: (message) => channel.port2.postMessage(message),
    fetch: (url, init) => {
      const friendbot = `${FRIENDBOT_URL}/?addr=`;
      if (url.startsWith(friendbot)) {
        const address = decodeURIComponent(url.slice(friendbot.length));
        ledger.accounts.set(
          address,
          FakeLedger.plainAccount(address, "10000.0000000", ledger.ledgerSeq),
        );
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      return ledger.fetch(url, init);
    },
    sleep: noSleep,
  });
  channel.port2.addEventListener("message", (event) => void sponsor.handle(event.data));
  channel.port2.start();
  const transport: DemoSponsorTransport = workerSponsorTransport(channel.port1, {
    onNotice: (notice) => {
      if (notice.type === "audit") audit.push(notice.record);
    },
    terminate: () => {
      channel.port1.close();
      channel.port2.close();
    },
  });
  channel.port1.start();
  await transport.setup();
  return { transport, audit, ...(await connectSponsor(transport)) };
}

afterEach(() => vi.unstubAllGlobals());

describe("a close with the demo sponsor over a MessageChannel", () => {
  it("closes the account: the real policy signs each fee bump, and audits it", async () => {
    const w = world();
    const demo = await startDemo(w.ledger);
    try {
      expect(demo.info).toMatchObject({ protocol: 1, enabled: true, spentInWindowStroops: 0 });
      const shown = await planClose({ account: w.holder.publicKey(), destination: w.destination });
      const approved = await planWithSponsor(shown, demo.info);
      expect(approved.status).toBe("closable");
      const report = await runClose({
        plan: approved,
        account: keypairSigner(w.holder),
        sponsor: { info: demo.info, signer: demo.signer },
        onProgress: () => undefined,
        executor: { sleep: noSleep },
      });
      expect(report.status).toBe("closed");
      expect(w.ledger.accounts.has(w.holder.publicKey())).toBe(false);
      const posted = report.transactions.filter((tx) => tx.attempts > 0);
      expect(posted.length).toBeGreaterThan(0);
      // One signed decision per envelope, for the fee bump the ledger applied.
      expect(demo.audit.map((r) => r.decision)).toEqual(posted.map(() => "signed"));
      expect(demo.audit.map((r) => r.feeBumpHash)).toEqual(posted.map((tx) => tx.hash));
      const after = await demo.transport.info();
      expect(after.spentInWindowStroops).toBeGreaterThan(0);
    } finally {
      demo.transport.close();
    }
  });

  it("brings a refusal of the policy back as SPONSOR_POLICY_REFUSED with its guard, and submits nothing", async () => {
    const w = world();
    const demo = await startDemo(w.ledger);
    try {
      const shown = await planClose({ account: w.holder.publicKey(), destination: w.destination });
      const approved = await planWithSponsor(shown, demo.info);
      // An account signer that signs nothing: the sponsor sees no proof that the account asked.
      const unsigned = { publicKey: () => w.holder.publicKey(), sign: () => Promise.resolve() };
      let report: CloseReport | undefined;
      const error = await runClose({
        plan: approved,
        account: unsigned,
        sponsor: { info: demo.info, signer: demo.signer },
        onProgress: () => undefined,
        onReport: (copy) => {
          report = copy;
        },
        executor: { sleep: noSleep },
      }).catch((e: unknown) => e);
      expect(isDustinError(error)).toBe(true);
      expect(error).toMatchObject({
        code: "SPONSOR_POLICY_REFUSED",
        stage: "sponsor",
        details: { guard: "proof-of-control" },
      });
      expect(describeError(error).title).toBe(
        "The sponsor's policy refused the fee bump: proof of control",
      );
      expect(report?.status).toBe("aborted");
      expect(w.ledger.submissions).toEqual([]);
      expect(w.ledger.accounts.has(w.holder.publicKey())).toBe(true);
      expect(demo.audit.map((r) => [r.decision, r.guard])).toEqual([
        ["refused", "proof-of-control"],
      ]);
    } finally {
      demo.transport.close();
    }
  });
});
