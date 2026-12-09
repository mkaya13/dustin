import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSigningBundle } from "../../../src/bundle/check.js";
import type { BundleReport, SigningBundle } from "../../../src/bundle/model.js";
import { bundleWorld, signByHand, type BundleWorld } from "../bundle/bundle-world.js";
import {
  dustin,
  failingTransport,
  inProcessSponsor,
  ndjson,
  type DustinDeps,
} from "./bundle-cli-world.js";
import { emptyDir, secretForms } from "./close-world.js";

// Story E6-S3, decision I2-08: `dustin close --export-unsigned` writes the plan's transactions,
// unsigned, for a signer elsewhere, and `dustin submit` submits the signed bundle in a sponsor's fee
// bumps. Neither ever reads the account's secret. Rows W-04 and W-05 of docs/test-matrix.md.

const exportArgs = (w: BundleWorld, file: string, ...extra: string[]) => [
  "close",
  w.id,
  "--to",
  w.destination,
  "--export-unsigned",
  file,
  ...extra,
];

/** Exports through the CLI with no secret at all, and returns the bundle the file holds. */
async function exported(w: BundleWorld, ...extra: string[]) {
  const dir = emptyDir();
  const file = join(dir, "bundle.json");
  const r = await dustin(exportArgs(w, file, ...extra), { fetch: w.fetch, cwd: dir });
  expect(r.code, r.err).toBe(0);
  return { r, dir, file, bundle: parseSigningBundle(readFileSync(file, "utf8")) };
}

/** Signs the bundle file in place with the account's key, as a signer elsewhere would. */
function signFile(w: BundleWorld, file: string): SigningBundle {
  const signed = signByHand(parseSigningBundle(readFileSync(file, "utf8")), w.account);
  writeFileSync(file, `${JSON.stringify(signed, null, 2)}\n`);
  return signed;
}

const sponsorOnly = (w: BundleWorld) => ({ DUSTIN_SPONSOR_SECRET: w.sponsor.secret() });
/** Text with every run of white space as one space: messages are wrapped at 120 columns. */
const flat = (text: string) => text.replace(/\s+/g, " ");
const tail = (w: BundleWorld) => w.destination.slice(-4);

function submit(w: BundleWorld, file: string, extra: string[] = [], deps: DustinDeps = {}) {
  return dustin(["submit", file, ...extra], {
    fetch: w.fetch,
    env: sponsorOnly(w),
    answer: tail(w),
    ...deps,
  });
}

describe("W-04 unsigned export", () => {
  it("W-04: close --export-unsigned writes the bundle without any secret, prints each hash and how to sign it elsewhere", async () => {
    const w = bundleWorld({ market: true });
    const { r, file, bundle } = await exported(w, "--sponsor", w.sponsor.publicKey());
    expect(bundle.account).toBe(w.id);
    expect(bundle.destination).toBe(w.destination);
    expect(bundle.feeSponsor).toBe(w.sponsor.publicKey());
    expect(bundle.transactions.length).toBeGreaterThan(1);
    expect(bundle.transactions.every((t) => t.signedXdr === undefined)).toBe(true);
    // The plan first, then the summary: every hash, the time bound, the signers, the next command.
    expect(r.out).toContain("Dustin plan  (exported for signing elsewhere");
    expect(r.out).toContain(`Signing bundle written to ${file}`);
    for (const t of bundle.transactions) expect(r.out).toContain(`hash  ${t.hash}`);
    expect(r.out).toContain(bundle.validUntil);
    expect(r.out).toContain("https://lab.stellar.org/transaction/sign");
    expect(r.out).toContain("stellar tx sign --network testnet --sign-with-ledger <xdr>");
    expect(r.out).toContain(`dustin submit ${file} --sponsor-url <url>`);
    expect(r.out).toContain("Dustin never needs the account's secret key for a bundle.");
    // Nothing was signed or submitted.
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-04: with --json the bundle is the one document on standard output, the same as the file", async () => {
    const w = bundleWorld();
    const dir = emptyDir();
    const file = join(dir, "b.json");
    const r = await dustin(exportArgs(w, file, "--json"), { fetch: w.fetch, cwd: dir });
    expect(r.code, r.err).toBe(0);
    expect(JSON.parse(r.out)).toEqual(JSON.parse(readFileSync(file, "utf8")));
    const lines = ndjson(r.err);
    expect(lines.at(-1)).toMatchObject({ type: "notice" });
    expect(String(lines.at(-1)!.message)).toContain(file);
  });

  it("W-04: --export-unsigned cannot be combined with --execute or --sponsor-url (usage error, exit 2)", async () => {
    const w = bundleWorld();
    const file = join(emptyDir(), "b.json");
    for (const extra of [["--execute"], ["--sponsor-url", "http://127.0.0.1:8787"]]) {
      const r = await dustin([...exportArgs(w, file), ...extra], { fetch: w.fetch });
      expect(r.code).toBe(2);
      expect(r.err).toContain("USAGE_ERROR");
      expect(r.err).toContain("cannot be used with option");
    }
    expect(existsSync(file)).toBe(false);
  });

  it("W-04: --valid-for sets the time bound from the ledger's clock, 60 s to 24 hours; outside it, exit 2", async () => {
    const w = bundleWorld();
    const { bundle } = await exported(w, "--valid-for", "7200");
    expect(bundle.maxTime).toBe(Math.floor(w.clock.now() / 1000) + 7200);
    for (const bad of ["59", "86401", "1.5", "an hour"]) {
      const r = await dustin(exportArgs(w, join(emptyDir(), "b.json"), "--valid-for", bad), {
        fetch: w.fetch,
      });
      expect(r.code).toBe(2);
      expect(r.err).toContain("CONFIG_INVALID: --valid-for must be a whole number of seconds");
    }
    // Without --export-unsigned it is a dry run, and the flag is named as having no effect.
    const dry = await dustin(
      ["close", w.id, "--to", w.destination, "--valid-for", "600", "--yes"],
      { fetch: w.fetch },
    );
    expect(dry.code).toBe(0);
    expect(flat(dry.err)).toContain(
      "--yes has no effect without --execute; --valid-for has no effect without --export-unsigned; this is a dry run.",
    );
  });

  it("W-04: a plan that cannot merge is not exported (exit 3, nothing written) unless --partial", async () => {
    const w = bundleWorld({ unauthorized: true });
    const dir = emptyDir();
    const file = join(dir, "b.json");
    const refused = await dustin(exportArgs(w, file, "--json"), { fetch: w.fetch, cwd: dir });
    expect(refused.code).toBe(3);
    expect(existsSync(file)).toBe(false);
    // The refused plan is the one document; the error line says why.
    expect(JSON.parse(refused.out)).toMatchObject({ kind: "dustin-close-plan" });
    expect(ndjson(refused.err).at(-1)).toMatchObject({ type: "error", code: "PLAN_NOT_CLOSABLE" });
    const partial = await dustin(exportArgs(w, file, "--partial"), { fetch: w.fetch, cwd: dir });
    expect(partial.code, partial.err).toBe(0);
    const bundle = parseSigningBundle(readFileSync(file, "utf8"));
    expect(bundle.transactions.flatMap((t) => t.operations)).not.toContain("accountMerge");
  });

  it("W-04: an earlier file is kept aside, never overwritten; a .env path is refused before Horizon is read", async () => {
    const w = bundleWorld();
    const { dir, file } = await exported(w);
    const first = readFileSync(file, "utf8");
    const again = await dustin(exportArgs(w, file), { fetch: w.fetch, cwd: dir });
    expect(again.code).toBe(0);
    expect(flat(again.err)).toContain(`the earlier signing bundle ${file} was kept as`);
    const aside = readdirSync(dir).filter((name) => name.startsWith("bundle.json."));
    expect(aside).toHaveLength(1);
    expect(readFileSync(join(dir, aside[0]!), "utf8")).toBe(first);

    let reads = 0;
    const counting: typeof w.fetch = (url, init) => {
      reads += 1;
      return w.fetch(url, init);
    };
    const env = await dustin(exportArgs(w, join(dir, ".env")), { fetch: counting, cwd: dir });
    expect(env.code).toBe(2);
    expect(env.err).toContain("Cannot write the signing bundle file");
    expect(env.err).toContain("it is a .env file");
    expect(reads).toBe(0);
  });

  it("W-04: a secret on the command line is refused before anything runs (SECRET_IN_ARGV, exit 2)", async () => {
    const w = bundleWorld();
    const r = await dustin(exportArgs(w, w.account.secret()), { fetch: w.fetch });
    expect(r.code).toBe(2);
    expect(r.err).toContain("SECRET_IN_ARGV");
    for (const form of secretForms(w.account)) expect(r.err + r.out).not.toContain(form);
  });
});

describe("W-05 signed bundle submitted", () => {
  it("W-05: export, sign elsewhere, submit with DUSTIN_SPONSOR_SECRET only: typed confirmation, closed and verified (exit 0)", async () => {
    const w = bundleWorld({ market: true });
    const { file } = await exported(w, "--sponsor", w.sponsor.publicKey());
    const signed = signFile(w, file);
    const r = await submit(w, file);
    expect(r.code, r.err).toBe(0);
    // The question names the destination; the summary came before it.
    expect(r.prompts).toHaveLength(1);
    expect(r.prompts[0]).toContain(
      `Type the last 4 characters of the destination ${w.destination}`,
    );
    expect(r.out).toContain("Dustin signing bundle  (checked against the ledger");
    expect(r.out).toContain(
      `You are about to submit ${signed.transactions.length} transactions of this bundle on testnet`,
    );
    expect(flat(r.out)).toContain("the secret key in DUSTIN_SPONSOR_SECRET (from the environment)");
    expect(r.out).toContain("CLOSED: the bundle's merge applied and the account no longer exists");
    // Every inner hash is in the receipt, and the account is gone from the ledger.
    for (const t of signed.transactions) expect(r.out).toContain(`inner hash  ${t.hash}`);
    expect(w.ledger.accounts.has(w.id)).toBe(false);
    expect(w.ledger.submissions).toHaveLength(signed.transactions.length);
    for (const form of secretForms(w.account, w.sponsor)) expect(r.out + r.err).not.toContain(form);
  });

  it("W-05: --json needs --yes (exit 3, nothing submitted); with it the report is the one document and standard error is NDJSON", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    const refused = await submit(w, file, ["--json"]);
    expect(refused.code).toBe(3);
    expect(refused.out).toBe("");
    expect(ndjson(refused.err).at(-1)).toMatchObject({
      type: "error",
      code: "CONFIRMATION_REQUIRED",
    });
    expect(w.ledger.submissions).toHaveLength(0);

    const r = await submit(w, file, ["--json", "--yes"]);
    expect(r.code, r.err).toBe(0);
    const report = JSON.parse(r.out) as BundleReport;
    expect(report).toMatchObject({
      kind: "dustin-bundle-report",
      status: "closed",
      account: w.id,
      feeSponsor: w.sponsor.publicKey(),
      verification: { accountExists: false, horizonStatus: 404 },
    });
    const types = ndjson(r.err).map((line) => line.type);
    expect(types).toContain("tx:submitted");
    expect(types).toContain("tx:confirmed");
    expect(types).toContain("verified");
    expect(types.at(-1)).toBe("done");
  });

  it("W-05: a bundle that is not signed, or was changed, is refused before anything is sent (BUNDLE_INVALID, exit 2)", async () => {
    const w = bundleWorld();
    const { file, bundle } = await exported(w);
    const unsigned = await submit(w, file);
    expect(unsigned.code).toBe(2);
    expect(unsigned.err).toContain("BUNDLE_INVALID");
    const signed = signFile(w, file);
    // Another destination: the merge in the transactions no longer matches the bundle.
    const tampered = { ...signed, destination: w.issuer };
    expect(bundle.destination).not.toBe(w.issuer);
    writeFileSync(file, JSON.stringify(tampered));
    const changed = await submit(w, file);
    expect(changed.code).toBe(2);
    expect(changed.err).toContain("BUNDLE_INVALID");
    const notJson = join(emptyDir(), "x.json");
    writeFileSync(notJson, "not json");
    expect((await submit(w, notJson)).err).toContain(
      "BUNDLE_INVALID: The signing bundle is not JSON.",
    );
    const missing = await submit(w, join(emptyDir(), "none.json"));
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("CONFIG_INVALID: Cannot read the bundle file");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: a declined confirmation submits nothing (exit 3)", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    const r = await submit(w, file, [], { answer: "nope" });
    expect(r.code).toBe(3);
    expect(r.err).toContain("CONFIRMATION_DECLINED");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: a declined confirmation's remedy fits the command: submit takes --yes as it is, close only with --execute (E6 review)", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    const runs = [
      // A wrong answer, no terminal to ask on, and a question that could not be asked.
      await submit(w, file, [], { answer: "nope" }),
      await submit(w, file, [], { answer: undefined }),
      await submit(w, file, [], {
        answer: undefined,
        prompt: () => Promise.resolve({ unasked: "standard output is not a terminal" }),
      }),
    ];
    for (const r of runs) {
      expect(r.code, r.err).toBe(3);
      expect(flat(r.err)).toContain("CONFIRMATION_DECLINED");
      expect(flat(r.err)).toContain("Nothing was submitted.");
      expect(flat(r.err)).toContain("add --yes to submit without the question");
      expect(r.err).not.toContain("--execute");
    }
    expect(w.ledger.submissions).toHaveLength(0);

    const close = await dustin(["close", w.id, "--to", w.destination, "--execute"], {
      fetch: w.fetch,
      env: { DUSTIN_ACCOUNT_SECRET: w.account.secret(), ...sponsorOnly(w) },
      answer: "nope",
    });
    expect(close.code).toBe(3);
    expect(flat(close.err)).toContain("Nothing was executed.");
    expect(flat(close.err)).toContain(
      "add --yes for a non-interactive run (it works only with --execute)",
    );
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: close --help says --sponsor may name the sponsor server's account with --sponsor-url (E6 review)", async () => {
    const r = await dustin(["close", "--help"]);
    expect(r.code).toBe(0);
    expect(flat(r.out)).toContain(
      "with --execute, it must own DUSTIN_SPONSOR_SECRET or, with --sponsor-url, be that server's sponsor",
    );
  });

  it("W-05: the sponsor must be the one the bundle names (WRONG_SIGNER, exit 2); without a secret, MISSING_SPONSOR_SECRET names dustin submit", async () => {
    const w = bundleWorld();
    const { file } = await exported(w, "--sponsor", w.issuer);
    signFile(w, file);
    const wrong = await submit(w, file);
    expect(wrong.code).toBe(2);
    expect(flat(wrong.err)).toContain(
      `WRONG_SIGNER: The bundle names ${w.issuer} as its fee sponsor, but the secret key in DUSTIN_SPONSOR_SECRET (from the environment) belongs to ${w.sponsor.publicKey()}.`,
    );
    const none = await submit(w, file, [], { env: { DUSTIN_ACCOUNT_SECRET: w.account.secret() } });
    expect(none.code).toBe(2);
    expect(none.err).toContain("MISSING_SPONSOR_SECRET");
    expect(flat(none.err)).toContain("run dustin submit in a terminal");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: submitting the bundle again after it closed finds every transaction by its hash, submits nothing and exits 0", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    expect((await submit(w, file)).code).toBe(0);
    const posted = w.ledger.submissions.length;
    const again = await submit(w, file);
    expect(again.code, again.err).toBe(0);
    expect(again.prompts).toHaveLength(0);
    expect(again.out).toContain("Every transaction of the bundle is on the ledger already");
    expect(again.out).toContain("Applied before this run");
    expect(w.ledger.submissions).toHaveLength(posted);
  });

  it("W-05f: a bundle the ledger has in full is checked without a sponsor: no secret, no sponsor server, exit 0 (E6 review)", async () => {
    for (const named of [true, false]) {
      const w = bundleWorld();
      const { file } = named
        ? await exported(w, "--sponsor", w.sponsor.publicKey())
        : await exported(w);
      signFile(w, file);
      expect((await submit(w, file)).code).toBe(0);
      const posted = w.ledger.submissions.length;
      const urls: string[] = [];
      const runs = [
        // No secret anywhere, and no terminal to ask for one.
        await submit(w, file, [], { env: {}, answer: undefined }),
        // A sponsor server that cannot be reached is never asked.
        await submit(w, file, ["--sponsor-url", "http://127.0.0.1:8787"], {
          env: {},
          sponsor: {
            transport: (url: string) => {
              urls.push(url);
              return failingTransport(new Error("connection refused"));
            },
          },
        }),
      ];
      for (const r of runs) {
        expect(r.code, r.err).toBe(0);
        expect(r.prompts).toHaveLength(0);
        expect(r.out).toContain("Every transaction of the bundle is on the ledger already");
        expect(flat(r.out)).toContain(
          "nothing is signed and neither a sponsor secret nor a sponsor server is needed",
        );
        expect(flat(r.out)).toContain(
          "every transaction is on the ledger already, so nothing is submitted.",
        );
        // The sponsor named is the bundle's, or the one that paid for its transactions.
        expect(flat(r.out)).toContain(`paid by the sponsor ${w.sponsor.publicKey()} in this run`);
        expect(r.out).toContain(
          "CLOSED: the bundle's merge applied and the account no longer exists",
        );
      }
      expect(urls).toHaveLength(0);
      expect(w.ledger.submissions).toHaveLength(posted);
    }
  });

  it("W-05f: should the run then find a transaction left (a Horizon behind the check), it stops before anything is signed (HORIZON_UNAVAILABLE, exit 6)", async () => {
    const w = bundleWorld();
    const { file } = await exported(w, "--sponsor", w.sponsor.publicKey());
    signFile(w, file);
    const before = structuredClone(w.ledger.accounts.get(w.id));
    expect((await submit(w, file)).code).toBe(0);
    const posted = w.ledger.submissions.length;
    // The command's check reads the ledger as it is; every later read of the account comes from
    // a Horizon that has not seen the close yet.
    let reads = 0;
    const behind: typeof w.fetch = (url, init) => {
      if ((init?.method ?? "GET") === "GET" && url.endsWith(`/accounts/${w.id}`) && ++reads > 1) {
        return Promise.resolve(new Response(JSON.stringify(before)));
      }
      return w.fetch(url, init);
    };
    const r = await submit(w, file, [], { env: {}, answer: undefined, fetch: behind });
    expect(r.code, r.err).toBe(6);
    expect(flat(r.out)).toContain("HORIZON_UNAVAILABLE");
    expect(flat(r.out)).toContain("Nothing was signed or submitted.");
    expect(w.ledger.submissions).toHaveLength(posted);
  });

  it("W-05f: submit --help says a bundle the ledger has in full needs no sponsor (E6 review)", async () => {
    const r = await dustin(["submit", "--help"]);
    expect(r.code).toBe(0);
    expect(flat(r.out)).toContain(
      "A bundle the ledger has in full needs no sponsor: no secret is read and no sponsor server asked.",
    );
  });

  it("W-05f: a bundle with a transaction left still needs its sponsor, read after the check", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    const none = await submit(w, file, [], { env: {}, answer: undefined });
    expect(none.code).toBe(2);
    expect(none.err).toContain("MISSING_SPONSOR_SECRET");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: a bundle the account has moved past is stale (BUNDLE_STALE, exit 3)", async () => {
    const w = bundleWorld();
    const { file } = await exported(w);
    signFile(w, file);
    const account = w.ledger.accounts.get(w.id)!;
    account.sequence = (BigInt(account.sequence) + 5n).toString();
    const r = await submit(w, file);
    expect(r.code).toBe(3);
    expect(r.err).toContain("BUNDLE_STALE");
    expect(w.ledger.submissions).toHaveLength(0);
  });

  it("W-05: --report keeps the bundle report in a file", async () => {
    const w = bundleWorld();
    const { file, dir } = await exported(w);
    signFile(w, file);
    const report = join(dir, "out", "report.json");
    const r = await submit(w, file, ["--yes", "--report", report]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain(`Report written to ${report}`);
    expect(JSON.parse(readFileSync(report, "utf8"))).toMatchObject({
      kind: "dustin-bundle-report",
      status: "closed",
    });
  });

  it("W-05: with --sponsor-url a sponsor server pays and signs under its policy: no secret at all is read", async () => {
    const w = bundleWorld();
    const { file } = await exported(w, "--sponsor", w.sponsor.publicKey());
    signFile(w, file);
    const records: string[] = [];
    const sponsor = inProcessSponsor(w.sponsor, {
      audit: (record) => void records.push(record.decision),
    });
    const r = await submit(w, file, ["--sponsor-url", "http://127.0.0.1:8787", "--yes"], {
      env: {},
      sponsor: sponsor.deps,
    });
    expect(r.code, r.err).toBe(0);
    expect(sponsor.urls).toEqual(["http://127.0.0.1:8787"]);
    expect(flat(r.out)).toContain("the sponsor server at http://127.0.0.1:8787");
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((d) => d === "signed")).toBe(true);
    expect(w.ledger.accounts.has(w.id)).toBe(false);
  });

  it("W-05: a secret on the command line is refused (SECRET_IN_ARGV, exit 2)", async () => {
    const w = bundleWorld();
    const r = await dustin(["submit", w.sponsor.secret()], { fetch: w.fetch });
    expect(r.code).toBe(2);
    expect(r.err).toContain("SECRET_IN_ARGV");
    expect(r.err).not.toContain(w.sponsor.secret());
  });
});
