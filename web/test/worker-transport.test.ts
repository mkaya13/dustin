import { DustinError } from "@mkaya13/stellar-dustin";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SETUP_WORST_CASE_MS,
  type WorkerNotice,
  type WorkerRequest,
} from "../src/execute/worker-protocol";
import {
  DEFAULT_SETUP_TIMEOUT_MS,
  rebuildError,
  workerSponsorTransport,
  type WorkerPort,
} from "../src/execute/worker-transport";
import { describeError } from "../src/plan";

/** A stand-in for the Worker: records what the page sends and lets the test answer. */
class FakeWorker extends EventTarget implements WorkerPort {
  readonly sent: WorkerRequest[] = [];
  terminated = false;
  postMessage(message: WorkerRequest): void {
    // What a real postMessage does to the message: a structured clone.
    this.sent.push(structuredClone(message));
  }
  answer(data: unknown): void {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
  last(): WorkerRequest {
    const request = this.sent.at(-1);
    if (!request) throw new Error("nothing was sent");
    return request;
  }
}

const info = {
  protocol: 1,
  sponsor: "GSPONSOR",
  networkPassphrase: "Test SDF Network ; September 2015",
  enabled: true,
  limits: {},
  allowedOperations: [],
  spentInWindowStroops: 0,
};

afterEach(() => vi.useRealTimers());

describe("workerSponsorTransport", () => {
  it("sends each request with its own id and matches the answers by id, in any order", async () => {
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const first = transport.info();
    const second = transport.sign({ feeBumpXdr: "AAAA" });
    const [infoRequest, signRequest] = worker.sent;
    expect(infoRequest).toMatchObject({ type: "info" });
    expect(signRequest).toMatchObject({ type: "sign", request: { feeBumpXdr: "AAAA" } });
    expect(typeof signRequest?.id).toBe("number");
    expect(infoRequest?.id).not.toBe(signRequest?.id);
    const signed = { signedFeeBumpXdr: "BBBB", hash: "h", innerHash: "i", feeStroops: 200 };
    worker.answer({ id: signRequest?.id, ok: true, result: signed });
    worker.answer({ id: infoRequest?.id, ok: true, result: info });
    await expect(second).resolves.toEqual(signed);
    await expect(first).resolves.toEqual(info);
  });

  it("answers setup with the sponsor's public key", async () => {
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const setup = transport.setup();
    expect(worker.last()).toMatchObject({ type: "setup" });
    worker.answer({ id: worker.last().id, ok: true, result: { sponsor: "GSPONSOR" } });
    await expect(setup).resolves.toEqual({ sponsor: "GSPONSOR" });
  });

  it("gives up on a request without an answer as SPONSOR_UNREACHABLE, and drops a late answer", async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker, { timeoutMs: 1000, setupTimeoutMs: 5000 });
    const silent = transport.info();
    const caught = silent.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    const error = await caught;
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({ code: "SPONSOR_UNREACHABLE", stage: "sponsor" });
    expect((error as DustinError).message).toMatch(/did not answer within 1 s \(info\)/);
    // The answer that comes after the timeout belongs to no open request and changes nothing.
    worker.answer({ id: worker.last().id, ok: true, result: info });
    const next = transport.info();
    worker.answer({ id: worker.last().id, ok: true, result: { ...info, sponsor: "GNEXT" } });
    await expect(next).resolves.toMatchObject({ sponsor: "GNEXT" });
    // The setup waits longer: Friendbot, then Horizon.
    const setup = transport.setup().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(4999);
    worker.answer({ id: worker.last().id, ok: true, result: { sponsor: "GSPONSOR" } });
    await expect(setup).resolves.toEqual({ sponsor: "GSPONSOR" });
  });

  it("waits for the setup longer than the worker's worst case, so the worker's own error comes first", async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const setup = transport.setup().catch((e: unknown) => e);
    // The worker's longest setup has passed, and the page is still waiting for its answer.
    await vi.advanceTimersByTimeAsync(SETUP_WORST_CASE_MS);
    worker.answer({
      id: worker.last().id,
      ok: false,
      error: {
        code: "FRIENDBOT_FAILED",
        message: "Friendbot answered, but Horizon did not show GSPONSOR within 60 s.",
        remedy: "Wait a minute and choose the demo sponsor again.",
      },
    });
    await expect(setup).resolves.toMatchObject({
      code: "FRIENDBOT_FAILED",
      remedy: "Wait a minute and choose the demo sponsor again.",
    });
    // Without any answer, the page gives up after its own wait, and says how long it waited.
    const silent = transport.setup().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(DEFAULT_SETUP_TIMEOUT_MS);
    await expect(silent).resolves.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
      message: `The demo sponsor in this tab did not answer within ${Math.round(DEFAULT_SETUP_TIMEOUT_MS / 1000)} s (setup).`,
    });
  });

  it("rebuilds the worker's refusal as the DustinError of its code, with the guard and the remedy", async () => {
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const signing = transport.sign({ feeBumpXdr: "AAAA" });
    worker.answer({
      id: worker.last().id,
      ok: false,
      error: {
        code: "SPONSOR_POLICY_REFUSED",
        message: "The fee bump bids 2000 stroops per operation; the cap is 1000.",
        guard: "fee-cap",
        remedy: "Plan again with a lower base fee.",
      },
    });
    const error = await signing.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({
      code: "SPONSOR_POLICY_REFUSED",
      stage: "sponsor",
      message: "The fee bump bids 2000 stroops per operation; the cap is 1000.",
      remedy: "Plan again with a lower base fee.",
      details: { guard: "fee-cap" },
    });
    expect(describeError(error).title).toBe(
      "The sponsor's policy refused the fee bump: the fee cap",
    );
  });

  it("keeps the code of a refusal without a guard, and the SDK's remedy when none is sent", () => {
    const disabled = rebuildError({ code: "SPONSOR_DISABLED", message: "Switched off." });
    expect(disabled).toMatchObject({ code: "SPONSOR_DISABLED", message: "Switched off." });
    expect(disabled.details).toBeUndefined();
    expect(describeError(disabled).remedy).not.toMatch(/See docs\/errors\.md/);
    // A guard this page does not know is not carried.
    const odd = rebuildError({ code: "SPONSOR_POLICY_REFUSED", message: "No.", guard: "other" });
    expect(odd.details).toBeUndefined();
  });

  it("treats an answer that is not the sponsor protocol as SPONSOR_UNREACHABLE", async () => {
    for (const body of [
      null,
      "boom",
      { code: "lower", message: "x" },
      { code: "SPONSOR_DISABLED" },
    ]) {
      expect(rebuildError(body)).toMatchObject({ code: "SPONSOR_UNREACHABLE" });
    }
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const infoAsked = transport.info();
    worker.answer({ id: worker.last().id, ok: true, result: { hello: "world" } });
    await expect(infoAsked).rejects.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
      message: /not the sponsor protocol/,
    });
    const signAsked = transport.sign({ feeBumpXdr: "AAAA" });
    worker.answer({ id: worker.last().id, ok: true, result: "signed" });
    await expect(signAsked).rejects.toMatchObject({ code: "SPONSOR_UNREACHABLE" });
  });

  it("passes the worker's notices to onNotice, never to a request", async () => {
    const worker = new FakeWorker();
    const notices: WorkerNotice[] = [];
    const transport = workerSponsorTransport(worker, { onNotice: (n) => notices.push(n) });
    const asked = transport.info();
    worker.answer({ type: "progress", step: "friendbot", sponsor: "GSPONSOR" });
    worker.answer({ unrelated: true });
    worker.answer({ id: worker.last().id, ok: true, result: info });
    await expect(asked).resolves.toEqual(info);
    expect(notices).toEqual([{ type: "progress", step: "friendbot", sponsor: "GSPONSOR" }]);
  });

  it("rejects every open request when the worker fails, and refuses new ones", async () => {
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker);
    const a = transport.info();
    const b = transport.sign({ feeBumpXdr: "AAAA" });
    const failure = new Event("error");
    Object.defineProperty(failure, "message", { value: "SyntaxError: bad module" });
    worker.dispatchEvent(failure);
    await expect(a).rejects.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
      message: "The demo sponsor's worker stopped: SyntaxError: bad module.",
    });
    await expect(b).rejects.toMatchObject({ code: "SPONSOR_UNREACHABLE" });
    await expect(transport.info()).rejects.toMatchObject({ code: "SPONSOR_UNREACHABLE" });
  });

  it("close() rejects what is open, stops listening and ends the worker", async () => {
    const worker = new FakeWorker();
    const transport = workerSponsorTransport(worker, {
      terminate: () => {
        worker.terminated = true;
      },
    });
    const open = transport.info();
    transport.close();
    await expect(open).rejects.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
      message: "The demo sponsor in this tab was closed.",
    });
    expect(worker.terminated).toBe(true);
    await expect(transport.sign({ feeBumpXdr: "AAAA" })).rejects.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
    });
    expect(worker.sent).toHaveLength(1);
  });

  it("turns a postMessage that throws into SPONSOR_UNREACHABLE", async () => {
    const worker = new FakeWorker();
    worker.postMessage = () => {
      throw new Error("DataCloneError");
    };
    await expect(workerSponsorTransport(worker).info()).rejects.toMatchObject({
      code: "SPONSOR_UNREACHABLE",
      message: /could not be sent.*DataCloneError/,
    });
  });
});
