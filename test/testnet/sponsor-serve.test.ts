import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import type { BundleReport, SigningBundle } from "../../src/bundle/model.js";
import type { HandledSignal, SignalSource } from "../../src/cli/commands/close.js";
import { run } from "../../src/cli/run.js";
import { DEFAULT_HORIZON_URL } from "../../src/config/network.js";
import type { CloseReport } from "../../src/execute/report.js";
import { buildMessyFixture } from "../../src/fixture/builder.js";
import { horizonJson } from "../../src/reader/horizon-json.js";
import type { SponsorAuditRecord } from "../../src/sponsor/protocol.js";
import { describeTestnet } from "./gate.js";

// Story E6-S3 on the live testnet: `dustin sponsor serve` runs on a loopback port with a fresh
// messy fixture's sponsor key, and the account is closed through it: `close --execute
// --sponsor-url` with only the account's secret, then (a second fixture) the signing bundle:
// `close --export-unsigned` with no secret at all, signed by hand as the Stellar Lab or the
// Stellar CLI would, and `submit --sponsor-url`. Every key comes from the fixture build, funded by
// Friendbot; none is written anywhere.
//   DUSTIN_TESTNET=1 npx vitest run --project testnet test/testnet/sponsor-serve.test.ts

class Signals extends EventEmitter implements SignalSource {
  send(signal: HandledSignal): void {
    this.emit(signal);
  }
}

interface CliRun {
  code: number;
  out: string;
  err: string;
}

/** `dustin <args>` as the binary runs it, against the live testnet (the real fetch and pauses). */
async function cli(
  args: string[],
  env: Record<string, string>,
  cwd: string,
  extra: { signals?: SignalSource; onStdout?: (text: string) => void } = {},
): Promise<CliRun> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(
    ["node", "dustin", ...args],
    {
      stdout: (s) => {
        out.push(s);
        extra.onStdout?.(s);
      },
      stderr: (s) => void err.push(s),
    },
    "0.0.0",
    {
      env,
      cwd,
      ...(extra.signals ? { signals: extra.signals, exit: () => undefined } : {}),
    },
  );
  return { code, out: out.join(""), err: err.join("") };
}

/** Starts `dustin sponsor serve` on a free loopback port with the sponsor's key. */
async function serve(sponsorSecret: string, dir: string) {
  const signals = new Signals();
  const auditLog = join(dir, "sponsor-audit.jsonl");
  let out = "";
  let found: (url: string) => void = () => undefined;
  const listening = new Promise<string>((resolve) => {
    found = resolve;
  });
  const running = cli(
    ["sponsor", "serve", "--port", "0", "--audit-log", auditLog],
    { DUSTIN_SPONSOR_SECRET: sponsorSecret },
    dir,
    {
      signals,
      onStdout: (text) => {
        out += text;
        const match = /listening\s+(http:\S+)/.exec(out);
        if (match) found(match[1]!);
      },
    },
  );
  const url = await Promise.race([
    listening,
    running.then((r) => {
      throw new Error(`sponsor serve exited ${r.code}: ${r.err}`);
    }),
  ]);
  return {
    url,
    auditLog,
    records: () =>
      readFileSync(auditLog, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as SponsorAuditRecord),
    stop: async () => {
      signals.send("SIGINT");
      return running;
    },
  };
}

/** Every form a secret of the fixture could take in what was written. */
function secretForms(secrets: Record<string, string>): string[] {
  return Object.values(secrets).flatMap((secret) => {
    const raw = Buffer.from(Keypair.fromSecret(secret).rawSecretKey());
    return [secret, raw.toString("hex"), raw.toString("base64")];
  });
}

const client = horizonJson(DEFAULT_HORIZON_URL);

describeTestnet("sponsor serve (live testnet)", () => {
  it("closes a fresh messy fixture with close --execute --sponsor-url: only the account's secret is read, the server signs every fee bump", async () => {
    const { manifest, keys } = await buildMessyFixture();
    const a = manifest.accounts;
    const dir = mkdtempSync(join(tmpdir(), "dustin-sponsor-serve-"));
    const server = await serve(keys.secrets.sponsor, dir);
    let close: CliRun;
    let stopped: CliRun;
    try {
      close = await cli(
        [
          "close",
          a.fixture,
          "--to",
          a.destination,
          "--execute",
          "--sponsor-url",
          server.url,
          "--yes",
          "--json",
        ],
        { DUSTIN_ACCOUNT_SECRET: keys.secrets.fixture },
        dir,
      );
    } finally {
      stopped = await server.stop();
    }
    const records = server.records();
    const report = JSON.parse(close.out || "null") as CloseReport | null;
    const gone = await client.get(`/accounts/${a.fixture}`);
    // Everything is collected before any assertion, so a failed check still prints the hashes.
    console.log(
      JSON.stringify(
        {
          account: a.fixture,
          sponsor: a.sponsor,
          destination: a.destination,
          server: server.url,
          exit: close.code,
          status: report?.status,
          transactions: report?.transactions.map((t) => ({
            phase: t.phase,
            result: t.result,
            hash: t.hash,
            ledger: t.ledger,
          })),
          audit: records.map((r) => ({
            decision: r.decision,
            guard: r.guard,
            hash: r.feeBumpHash,
          })),
          stderr: close.code === 0 ? undefined : close.err,
        },
        null,
        2,
      ),
    );

    expect(close.code, close.err).toBe(0);
    expect(report).toMatchObject({
      status: "closed",
      feeSponsor: a.sponsor,
      verification: { accountExists: false, horizonStatus: 404 },
    });
    expect(gone).toBeNull();
    // The sponsor wrote every fee bump it signed to its audit log before it answered.
    const signed = new Set(
      records.filter((r) => r.decision === "signed").map((r) => r.feeBumpHash),
    );
    for (const t of report!.transactions) expect(signed.has(t.hash)).toBe(true);
    expect(records.every((r) => r.decision === "signed" && r.account === a.fixture)).toBe(true);
    expect(stopped.code).toBe(0);
    const forbidden = secretForms(keys.secrets);
    for (const text of [
      close.out,
      close.err,
      stopped.out,
      stopped.err,
      readFileSync(server.auditLog, "utf8"),
    ]) {
      for (const secret of forbidden) expect(text).not.toContain(secret);
    }
  }, 600_000);

  it("closes a fresh messy fixture with a signing bundle: exported with no secret, signed elsewhere, submitted through the server; found again by inner hash", async () => {
    const { manifest, keys } = await buildMessyFixture();
    const a = manifest.accounts;
    const dir = mkdtempSync(join(tmpdir(), "dustin-sponsor-bundle-"));
    const file = join(dir, "bundle.json");
    const exported = await cli(
      [
        "close",
        a.fixture,
        "--to",
        a.destination,
        "--export-unsigned",
        file,
        "--sponsor",
        a.sponsor,
      ],
      {},
      dir,
    );
    expect(exported.code, exported.err).toBe(0);
    // Signed by hand with the account's key, as the Stellar Lab or `stellar tx sign` would.
    const bundle = JSON.parse(readFileSync(file, "utf8")) as SigningBundle;
    const accountKey = Keypair.fromSecret(keys.secrets.fixture);
    const signedBundle: SigningBundle = {
      ...bundle,
      transactions: bundle.transactions.map((entry) => {
        const tx = TransactionBuilder.fromXDR(entry.xdr, Networks.TESTNET) as Transaction;
        tx.sign(accountKey);
        return { ...entry, signedXdr: tx.toXDR() };
      }),
    };
    writeFileSync(file, JSON.stringify(signedBundle, null, 2));

    const server = await serve(keys.secrets.sponsor, dir);
    let submitted: CliRun;
    let again: CliRun;
    let stopped: CliRun;
    try {
      submitted = await cli(
        ["submit", file, "--sponsor-url", server.url, "--yes", "--json"],
        {},
        dir,
      );
      again = await cli(["submit", file, "--sponsor-url", server.url, "--yes", "--json"], {}, dir);
    } finally {
      stopped = await server.stop();
    }
    const records = server.records();
    const report = JSON.parse(submitted.out || "null") as BundleReport | null;
    const second = JSON.parse(again.out || "null") as BundleReport | null;
    const gone = await client.get(`/accounts/${a.fixture}`);
    console.log(
      JSON.stringify(
        {
          account: a.fixture,
          sponsor: a.sponsor,
          destination: a.destination,
          bundle: { transactions: bundle.transactions.length, validUntil: bundle.validUntil },
          exit: submitted.code,
          status: report?.status,
          transactions: report?.transactions.map((t) => ({
            index: t.index,
            result: t.result,
            hash: t.hash,
            ledger: t.ledger,
          })),
          again: {
            exit: again.code,
            status: second?.status,
            appliedEarlier: second?.appliedEarlier.map((t) => ({
              index: t.index,
              innerHash: t.innerHash,
              hash: t.hash,
              ledger: t.ledger,
            })),
          },
          audit: records.map((r) => ({
            decision: r.decision,
            guard: r.guard,
            hash: r.feeBumpHash,
          })),
          stderr: submitted.code === 0 ? undefined : submitted.err,
        },
        null,
        2,
      ),
    );

    expect(submitted.code, submitted.err).toBe(0);
    expect(report).toMatchObject({
      kind: "dustin-bundle-report",
      status: "closed",
      feeSponsor: a.sponsor,
      verification: { accountExists: false, horizonStatus: 404 },
    });
    expect(gone).toBeNull();
    const signed = new Set(
      records.filter((r) => r.decision === "signed").map((r) => r.feeBumpHash),
    );
    for (const t of report!.transactions) expect(signed.has(t.hash)).toBe(true);
    // The second submission posts nothing: Horizon finds every transaction by its inner hash.
    expect(again.code, again.err).toBe(0);
    expect(second?.transactions).toHaveLength(0);
    expect(second?.appliedEarlier.map((t) => t.innerHash)).toEqual(
      bundle.transactions.map((t) => t.hash),
    );
    expect(stopped.code).toBe(0);
    const forbidden = secretForms(keys.secrets);
    for (const text of [
      exported.out,
      submitted.out,
      submitted.err,
      again.out,
      readFileSync(file, "utf8"),
    ]) {
      for (const secret of forbidden) expect(text).not.toContain(secret);
    }
  }, 600_000);
});
