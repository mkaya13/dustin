// Live evidence through the command line (stories E3-S2, E3-S4 and E3-S7; SOW week 3). Each case
// builds a fresh fixture on the Stellar testnet with `dustin fixture create`, drives the real CLI
// (`node dist/cli/main.js`) through the case and records what a reviewer needs to check it under
// evidence/runs/<UTC stamp>-<label>/ (the layout is in evidence/runs/README.md):
//
//   metric        label e3-cli        E3-S7, SOW Appendix B: a messy fixture closed end to end
//   edge-frozen   label edge-frozen   SOW week 3, canonical decision 3: the frozen, illiquid FRZ of
//                                     the edge fixture's auth-frozen account exits through the
//                                     unclosable path with a stated reason
//   memo-partial  label e3s2-partial  E3-S2: the issuer requires a memo (SEP-29); the partial close
//                                     and its receipt
//   seq-wait      label e3s4-wait     E3-S4: a bumped sequence number; the executor waits, then merges
//   baseline-zero   label b03-base1   matrix row B-03, after the recordings B-01 and B-02: the
//                                     baseline recipe rebuilt (FIX-base-1, zero spendable XLM)
//                                     and closed; its recipe hash is the baseline fixture's
//   baseline-plus1  label b03-base2   matrix row B-03: the same with 1 XLM added by the fee sponsor
//                                     (FIX-base-2); scripts/baseline-b03.mjs runs both
//   sponsor-url   label e6-sponsor-url  E6-S6, matrix row S-HTTP: `dustin sponsor serve` with the
//                                     fixture's fee sponsor key, then `dustin close --execute
//                                     --sponsor-url` with the account's secret alone
//   bundle        label e6-bundle     E6-S6, matrix rows W-04 and W-05: `close --export-unsigned`
//                                     with no secret, each transaction signed with `stellar tx
//                                     sign`, then `dustin submit --sponsor-url`, and again
//   guards        label e6-guards     E6-S6, matrix rows G-01 to G-07: one request per guard of the
//                                     sponsor policy through `dustin sponsor serve`, built here with
//                                     unfunded throwaway keys; nothing is submitted to the network
//                                     (macOS only: G-07 takes away the disk image of the audit log)
//
// Usage, after `npm run build`:  node scripts/evidence-cli.mjs <case> [label]
//
// Testnet only; every account is a throwaway funded by Friendbot, or never funded at all (guards).
// The fixture's secret keys stay in its keys file under .fixture/ (gitignored). Each reaches only
// the command that needs it, through that command's environment, never a command line: both
// `dustin close --execute`; the sponsor's alone `dustin sponsor serve`; the account's alone
// `dustin close --sponsor-url` and `stellar tx sign` (as STELLAR_SIGN_WITH_KEY); `close
// --export-unsigned` and `dustin submit` get none. This script signs its own setup transactions
// and the guards' requests in memory.
// Everything is staged in a temporary directory first: each transcript is written there while its
// command runs, and the CLI's --report and --snapshot files are written there. Before anything is
// moved into evidence/runs/, every staged file is scanned for a secret seed with both rules of
// containsSecretSeed (through the exported redact(), which changes a text exactly when it holds
// one) and for each of the run's secret keys as StrKey, raw hex and raw base64; one hit refuses
// the whole run. Once anything was submitted, a step that fails still leaves what was gathered,
// with FAILED.md naming the step, so the record of a spent fixture is never lost.
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

// 1. The case and the label, checked before anything else runs. Arguments are never echoed: a
// secret pasted in the wrong place must not reach the terminal.
const DEFAULT_LABELS = {
  metric: "e3-cli",
  "edge-frozen": "edge-frozen",
  "memo-partial": "e3s2-partial",
  "seq-wait": "e3s4-wait",
  "baseline-zero": "b03-base1",
  "baseline-plus1": "b03-base2",
  "sponsor-url": "e6-sponsor-url",
  bundle: "e6-bundle",
  guards: "e6-guards",
};
const LABEL_RULE = /^[a-z0-9][a-z0-9-]*$/;
const USAGE = [
  "usage: node scripts/evidence-cli.mjs <case> [label]",
  `  <case>   one of ${Object.entries(DEFAULT_LABELS)
    .map(([name, label]) => `${name} (default label ${label})`)
    .join(", ")}`,
  "  [label]  lower-case letters, digits and hyphens; the run is written to",
  "           evidence/runs/<UTC stamp>-<label>/",
].join("\n");

function refuse(problem, exitCode = 2) {
  process.stderr.write(`evidence-cli: ${problem}\n${exitCode === 2 ? `${USAGE}\n` : ""}`);
  process.exit(exitCode);
}

const [caseName, labelArgument, ...surplus] = process.argv.slice(2);
if (caseName === undefined) refuse("name a case");
if (!Object.hasOwn(DEFAULT_LABELS, caseName)) refuse("unknown case (the argument is not shown)");
if (surplus.length > 0) refuse("too many arguments");
const label = labelArgument ?? DEFAULT_LABELS[caseName];
if (!LABEL_RULE.test(label)) {
  refuse(
    "the label must be lower-case letters, digits and hyphens, starting with a letter or a digit",
  );
}

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CLI = join(ROOT, "dist", "cli", "main.js");
const LIB = join(ROOT, "dist", "index.js");
const RUNS = join(ROOT, "evidence", "runs");
if (!existsSync(CLI) || !existsSync(LIB)) refuse("dist/ is missing: run `npm run build` first", 1);
if (!existsSync(RUNS)) refuse("evidence/runs/ is missing from this checkout", 1);

const NAME = `${new Date()
  .toISOString()
  .replace(/[-:]/g, "")
  .replace(/\.\d+Z$/, "Z")}-${label}`;
const TARGET = join(RUNS, NAME);
const SHOWN = `evidence/runs/${NAME}`;
if (existsSync(TARGET)) refuse(`${SHOWN} exists; a run directory is never overwritten`, 1);

const require = createRequire(join(ROOT, "package.json"));
const {
  Account,
  Asset,
  Keypair,
  Operation,
  TimeoutInfinite,
  TransactionBuilder,
} = require("@stellar/stellar-sdk");
// The rules and the network constants of the build whose CLI runs here.
const lib = await import(pathToFileURL(LIB).href);
const { parseSigningBundle, redact, verifyHorizonIsTestnet } = lib;
const HORIZON = lib.DEFAULT_HORIZON_URL;
const EXPLORER = lib.DEFAULT_EXPLORER_BASE;
const PASSPHRASE = lib.TESTNET_PASSPHRASE;

const COMMAND_TIMEOUT_MS = 20 * 60_000;
const log = (line) => process.stderr.write(`evidence-cli: ${line}\n`);
const flat = (text) => text.replace(/\s+/g, " ");
const errorText = (error) =>
  (error instanceof Error ? error.message : String(error)).replace(/\.$/, "");

/** A step that did not go as the case expects; `step` names it on the console and in FAILED.md. */
class StepFailure extends Error {
  constructor(step, detail) {
    super(detail);
    this.step = step;
  }
}

/** Runs one step; any error it throws becomes a StepFailure that names the step. */
async function step(name, action) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof StepFailure) throw error;
    throw new StepFailure(name, errorText(error));
  }
}

// Everything one run knows. Secrets live in `keys` and `secrets` only, in memory; neither is ever
// written anywhere.
const run = {
  staging: "",
  commands: [],
  /** What may have reached the ledger, in order; empty means nothing was submitted. */
  changed: [],
  /** The step that stopped the run before its end, as { step, detail }; null when none did. */
  stop: null,
  /** What could not be recorded although the run went on (a Horizon read after the close). */
  failures: [],
  checks: [],
  forbidden: [],
  setup: [],
  records: new Map(),
  people: [],
  roles: [],
  manifest: null,
  keys: null,
  secrets: null,
  verification: null,
  plan: null,
  report: null,
  account: null,
  destination: null,
  sponsor: null,
  accountBefore: null,
  accountAfter: null,
  before: null,
  after: null,
  ledgerBefore: null,
  ledgerAfter: null,
  refusal: null,
  bump: null,
  topUp: null,
  gathered: false,
  /** The `dustin sponsor serve` processes of this run, running or stopped. */
  servers: [],
  /** What `dustin sponsor info --json` printed (sponsor-url, bundle). */
  sponsorInfo: null,
  /** The bundle case: the bundle as exported and signed, and the second submission. */
  bundle: null,
  /** The guards case: the sponsor, the accounts and every request with its answer. */
  guards: null,
};

// 2. The staging directory.
const stagePath = (name) => join(run.staging, name);
const staged = (name) => existsSync(stagePath(name));
const readStaged = (name) => (staged(name) ? readFileSync(stagePath(name), "utf8") : "");
const stageText = (name, text) => writeFileSync(stagePath(name), text);
const stageJson = (name, value) => stageText(name, `${JSON.stringify(value, null, 2)}\n`);

function readStagedJson(name, stepName) {
  try {
    return JSON.parse(readFileSync(stagePath(name), "utf8"));
  } catch (error) {
    throw new StepFailure(
      stepName,
      `${name} is missing or not JSON (${error.code ?? errorText(error)})`,
    );
  }
}

// 3. Secrets: what must never be written, and how a transcript is shown on the console.

/** Every form a leaked secret key could take: StrKey, and the raw 32-byte seed as hex and base64. */
function secretForms(secret) {
  const raw = Buffer.from(Keypair.fromSecret(secret).rawSecretKey());
  const hex = raw.toString("hex");
  return [
    secret,
    hex,
    hex.toUpperCase(),
    raw.toString("base64").replace(/=+$/, ""),
    raw.toString("base64url"),
  ];
}

/** What a text would leak: a secret seed by either rule of containsSecretSeed, or a fixture key. */
function leaks(text) {
  const found = [];
  if (redact(text) !== text) found.push("a secret seed");
  if (run.forbidden.some((form) => text.includes(form))) found.push("a secret key of the fixture");
  return found;
}

function scrub(text) {
  let out = redact(text);
  for (const form of run.forbidden) out = out.split(form).join("[secret removed]");
  return out;
}

/** Prints a staged transcript on the console, scanned: seeds and fixture keys are removed first. */
function showScrubbed(name) {
  if (!staged(name)) return;
  const text = readStaged(name);
  const found = leaks(text);
  const note = found.length > 0 ? ` (it held ${found.join(" and ")}; shown redacted)` : "";
  process.stderr.write(
    `\n----- ${name}${note} -----\n${scrub(text)}----- end of ${name} -----\n\n`,
  );
}

// 4. Amounts, as BigInt stroops.
function toStroops(amount) {
  const match = /^(-?)(\d+)(?:\.(\d{1,7}))?$/.exec(String(amount));
  if (!match) throw new Error(`${JSON.stringify(amount)} is not an amount`);
  const value = BigInt(match[2]) * 10_000_000n + BigInt((match[3] ?? "").padEnd(7, "0"));
  return match[1] === "-" ? -value : value;
}

function formatXlm(stroops) {
  const abs = stroops < 0n ? -stroops : stroops;
  const text = `${abs / 10_000_000n}.${(abs % 10_000_000n).toString().padStart(7, "0")}`;
  return stroops < 0n ? `-${text}` : text;
}

const signedXlm = (stroops) => (stroops >= 0n ? `+${formatXlm(stroops)}` : formatXlm(stroops));

// 5. Horizon: reads retried with pauses, and this script's own setup transactions.

/** GET with up to five tries, pausing 0.5, 1, 2 and 4 s; 404 and other 4xx answers are returned. */
async function horizonGet(path, tries = 5) {
  let problem = "no answer";
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    if (attempt > 1) await sleep(500 * 2 ** (attempt - 2));
    let response;
    try {
      response = await globalThis.fetch(`${HORIZON}${path}`, {
        headers: { accept: "application/json" },
        signal: globalThis.AbortSignal.timeout(30_000),
      });
    } catch (error) {
      problem = `no answer (${error?.cause?.code ?? error?.name ?? "network error"})`;
      continue;
    }
    if (response.status === 429 || response.status >= 500) {
      problem = `HTTP ${response.status}`;
      await response.body?.cancel().catch(() => undefined);
      continue;
    }
    try {
      return { status: response.status, body: await response.json() };
    } catch {
      problem = `HTTP ${response.status} with a body that is not JSON`;
    }
  }
  throw new Error(`Horizon GET ${path} failed ${tries} times; the last time: ${problem}`);
}

async function accountOf(id) {
  const answer = await horizonGet(`/accounts/${id}`);
  if (answer.status === 404) return null;
  if (answer.status !== 200) throw new Error(`Horizon answered HTTP ${answer.status} for ${id}`);
  return answer.body;
}

async function latestLedger() {
  const answer = await horizonGet("/ledgers?order=desc&limit=1");
  const record = answer.status === 200 ? answer.body?._embedded?.records?.[0] : undefined;
  if (!record) throw new Error(`Horizon answered HTTP ${answer.status} with no latest ledger`);
  return record;
}

/** The planner's bid rule (src/config/fees.ts): the ledger base fee or fee_charged p80, capped. */
async function feeBid() {
  const stats = (await horizonGet("/fee_stats")).body;
  const parse = (value) => {
    const n = Number.parseInt(value ?? "", 10);
    return Number.isFinite(n) ? n : 0;
  };
  const bid = Math.max(100, parse(stats?.last_ledger_base_fee), parse(stats?.fee_charged?.p80));
  return Math.min(bid, 1_000_000);
}

/**
 * Horizon's record of a transaction, or null. One that just reached the ledger can take a moment
 * to reach every Horizon behind the address, so a 404 is asked again for up to 10 s.
 */
async function transactionRecord(hash, onLedger) {
  for (let attempt = 1; ; attempt += 1) {
    const answer = await horizonGet(`/transactions/${hash}`);
    if (answer.status === 200) return answer.body;
    if (answer.status !== 404)
      throw new Error(`Horizon answered HTTP ${answer.status} for ${hash}`);
    if (!onLedger || attempt >= 10) return null;
    await sleep(1000);
  }
}

/** Posts a signed envelope; without an answer, looks its hash up until its time bound passed. */
async function submitEnvelope(tx) {
  const xdr = tx.toXDR();
  const hash = Buffer.from(tx.hash()).toString("hex");
  const maxTime = Number((tx.innerTransaction ?? tx).timeBounds.maxTime);
  let answer = null;
  try {
    const response = await globalThis.fetch(`${HORIZON}/transactions`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: `tx=${encodeURIComponent(xdr)}`,
      signal: globalThis.AbortSignal.timeout(60_000),
    });
    answer = { status: response.status, body: await response.json().catch(() => null) };
  } catch {
    // No answer at all: the outcome is looked up by hash below.
  }
  if (answer?.status === 200) {
    return { hash, xdr, result: "applied", ledger: answer.body?.ledger ?? null };
  }
  const codes = answer?.body?.extras?.result_codes;
  if (answer?.status === 400 && codes) {
    const onLedger = ["tx_failed", "tx_fee_bump_inner_failed"].includes(codes.transaction);
    return { hash, xdr, result: onLedger ? "failed" : "refused", ledger: null, codes };
  }
  for (;;) {
    const record = await transactionRecord(hash, false);
    if (record) {
      return { hash, xdr, result: record.successful ? "applied" : "failed", ledger: record.ledger };
    }
    const ledger = await latestLedger();
    if (Date.parse(ledger.closed_at) / 1000 > maxTime) {
      return { hash, xdr, result: "not included", ledger: null };
    }
    await sleep(2000);
  }
}

/** Keeps a setup transaction with its envelope and Horizon's record in setup.json. */
async function recordSetup(purpose, tx, outcome, feeAccount, source) {
  const onLedger = outcome.result === "applied" || outcome.result === "failed";
  run.setup.push({
    purpose,
    hash: outcome.hash,
    innerHash: tx.innerTransaction ? Buffer.from(tx.innerTransaction.hash()).toString("hex") : null,
    result: outcome.result,
    ledger: outcome.ledger,
    resultCodes: outcome.codes ?? null,
    feeAccount,
    source,
    envelopeXdr: outcome.xdr,
    horizon: onLedger ? await transactionRecord(outcome.hash, true) : null,
  });
  stageJson("setup.json", run.setup);
}

// 6. The CLI.
const shellWord = (word) =>
  /^[\w./=:@%+,-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

/**
 * A child's environment: this process's, without any DUSTIN_ or STELLAR_ variable (so the public
 * testnet defaults apply and no stray secret leaks in), plus `secrets`, the variables this one
 * command is given: DUSTIN_ACCOUNT_SECRET and DUSTIN_SPONSOR_SECRET for `dustin close --execute`,
 * DUSTIN_SPONSOR_SECRET alone for `dustin sponsor serve`, DUSTIN_ACCOUNT_SECRET alone for `dustin
 * close --sponsor-url`, none for `close --export-unsigned` and `dustin submit`.
 */
function childEnv(secrets = {}) {
  const env = { ...process.env, NO_COLOR: "1" };
  for (const key of Object.keys(env)) {
    if (key.startsWith("DUSTIN_") || key.startsWith("STELLAR_")) delete env[key];
  }
  return { ...env, ...secrets };
}

/** The names of the secrets a command was given, as the Commands table shows them; never values. */
const secretNames = (secrets = {}) =>
  Object.keys(secrets)
    .map((name) => `\`${name}\``)
    .join(", ") || "none";

/** Both secrets, for `dustin close --execute` with a local sponsor. */
const bothSecrets = () => ({
  DUSTIN_ACCOUNT_SECRET: run.secrets.account,
  DUSTIN_SPONSOR_SECRET: run.secrets.sponsor,
});

/**
 * Runs `dustin <args>`. Its standard output and standard error go straight into the staged
 * transcript, in the order a terminal shows them (standard output goes to `stdoutFile` instead when
 * it is a document), and the exit code is appended. An exit code this case does not expect stops
 * the run: the transcript is printed, scanned, on the console.
 */
function dustin({ step: stepName, args, transcript, stdoutFile, cwd, secrets, expected }) {
  const command = `dustin ${args.map(shellWord).join(" ")}`;
  const where = stdoutFile
    ? `(standard output is saved as ${stdoutFile}; standard error follows)\n`
    : "";
  stageText(transcript, `$ ${command}\n${where}`);
  const fd = openSync(stagePath(transcript), "a");
  const started = Date.now();
  let result;
  try {
    result = spawnSync(process.execPath, [CLI, ...args], {
      cwd: cwd ?? run.staging,
      env: childEnv(secrets ?? {}),
      stdio: ["ignore", stdoutFile ? "pipe" : fd, fd],
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      timeout: COMMAND_TIMEOUT_MS,
    });
  } finally {
    closeSync(fd);
  }
  const exit = result.status;
  let why = null;
  if (exit === null) {
    why =
      result.error?.code === "ETIMEDOUT"
        ? `timed out after ${COMMAND_TIMEOUT_MS / 60_000} minutes`
        : result.signal
          ? `ended by ${result.signal}`
          : `could not start (${result.error?.code ?? "unknown error"})`;
  }
  const newline = readStaged(transcript).endsWith("\n") ? "" : "\n";
  appendFileSync(stagePath(transcript), `${newline}[exit code ${exit ?? `none: ${why}`}]\n`);
  if (stdoutFile) stageText(stdoutFile, result.stdout ?? "");
  const seconds = Math.round((Date.now() - started) / 1000);
  run.commands.push({
    step: stepName,
    command,
    transcript,
    stdoutFile,
    expected,
    exit,
    why,
    secrets: secretNames(secrets),
  });
  log(`${command}: exit ${exit ?? why} (this case expects ${expected}), ${seconds} s`);
  if (exit !== expected) {
    showScrubbed(transcript);
    throw new StepFailure(
      stepName,
      `\`${command}\` ${exit === null ? why : `exited ${exit}`}, where this case expects exit ${expected}; its output is in ${transcript}`,
    );
  }
  return { stdout: result.stdout ?? "" };
}

// 6b. `dustin sponsor serve`, which runs until it is stopped.

/** Appends the exit code of a stopped server to its transcript, and to its row of commands. */
function settleServer(server, { code, signal, error }) {
  server.done = true;
  const why =
    code === null || code === undefined
      ? error
        ? `could not start (${error.code ?? "unknown error"})`
        : `ended by ${signal ?? "an unknown signal"}`
      : null;
  const newline = readStaged(server.transcript).endsWith("\n") ? "" : "\n";
  appendFileSync(
    stagePath(server.transcript),
    `${newline}[exit code ${why === null ? code : `none: ${why}`}]\n`,
  );
  server.entry.exit = why === null ? code : null;
  server.entry.why = why;
}

/**
 * Starts `dustin sponsor serve <args>` in the staging directory, with `secrets` in its environment
 * only. Its standard output and standard error go straight into the staged transcript, after its
 * command line, in the order a terminal shows them; a second run appends to the same transcript.
 * It is listed with the other commands and gets its exit code when it stops. Resolves once the
 * server printed where it listens ("listening    http://127.0.0.1:<port>"); `--port 0` lets it
 * pick a free port.
 */
async function startServer({ step: stepName, args, transcript, secrets }) {
  const all = ["sponsor", "serve", ...args];
  const command = `dustin ${all.map(shellWord).join(" ")}`;
  const earlier = readStaged(transcript);
  const gap = earlier === "" ? "" : "\n";
  appendFileSync(stagePath(transcript), `${gap}$ ${command}\n`);
  const from = readStaged(transcript).length;
  const fd = openSync(stagePath(transcript), "a");
  let child;
  try {
    child = spawn(process.execPath, [CLI, ...all], {
      cwd: run.staging,
      env: childEnv(secrets),
      stdio: ["ignore", fd, fd],
    });
  } finally {
    closeSync(fd);
  }
  const entry = {
    step: stepName,
    command,
    transcript,
    stdoutFile: null,
    expected: 0,
    exit: null,
    why: "still running",
    secrets: secretNames(secrets),
  };
  run.commands.push(entry);
  const server = { step: stepName, command, transcript, child, entry, url: null, done: false };
  server.exited = new Promise((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
    child.once("error", (error) => resolve({ code: null, signal: null, error }));
  });
  run.servers.push(server);
  const deadline = Date.now() + 60_000;
  for (;;) {
    const match = /listening\s+(http:\/\/\S+)/.exec(readStaged(transcript).slice(from));
    if (match) {
      server.url = match[1];
      break;
    }
    const ended = await Promise.race([server.exited, sleep(200).then(() => null)]);
    if (ended) {
      settleServer(server, ended);
      showScrubbed(transcript);
      throw new StepFailure(
        stepName,
        `\`${command}\` stopped before it listened (exit ${entry.exit ?? entry.why}); its output is in ${transcript}`,
      );
    }
    if (Date.now() > deadline) {
      child.kill("SIGKILL");
      settleServer(server, await server.exited);
      showScrubbed(transcript);
      throw new StepFailure(stepName, `\`${command}\` did not listen within 60 s`);
    }
  }
  log(`${command}: listening at ${server.url}`);
  return server;
}

/**
 * Stops a server with SIGINT, as Ctrl-C does: it stops accepting requests, lets the ones in flight
 * finish and exits 0. After 30 s without an exit it is killed, and the step fails.
 */
async function stopServer(server) {
  if (server.done) return;
  server.child.kill("SIGINT");
  let ended = await Promise.race([
    server.exited,
    sleep(30_000, null, { ref: false }).then(() => null),
  ]);
  if (!ended) {
    server.child.kill("SIGKILL");
    ended = await server.exited;
  }
  settleServer(server, ended);
  log(`${server.command}: stopped with SIGINT, exit ${server.entry.exit ?? server.entry.why}`);
  if (server.entry.exit !== 0) {
    showScrubbed(server.transcript);
    throw new StepFailure(
      `stop the sponsor server (${server.step})`,
      `\`${server.command}\` ${server.entry.exit === null ? server.entry.why : `exited ${server.entry.exit}`} after SIGINT, where this case expects exit 0; its output is in ${server.transcript}`,
    );
  }
}

/** Ends every server still running, whatever happened to the run; nothing is recorded. */
async function killServers() {
  for (const server of run.servers) {
    if (server.done) continue;
    server.child.kill("SIGKILL");
    await Promise.race([server.exited, sleep(5000, null, { ref: false })]);
    server.done = true;
  }
}

/** The audit log a server wrote, one record per line; `name` is its staged path. */
function auditRecords(name) {
  return readStaged(name)
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
}

/** `dustin sponsor info <url> --json`: what the server says about itself, kept as JSON. */
function sponsorInfoCommand(url) {
  const printed = dustin({
    step: "what the sponsor server says about itself",
    args: ["sponsor", "info", url, "--json"],
    transcript: "sponsor-info.txt",
    stdoutFile: "sponsor-info.json",
    expected: 0,
  });
  try {
    run.sponsorInfo = JSON.parse(printed.stdout);
  } catch {
    throw new StepFailure(
      "what the sponsor server says about itself",
      "`dustin sponsor info --json` printed no JSON",
    );
  }
}

// 7. The steps the cases share.

/** `dustin fixture create`, then `dustin fixture verify` on the manifest it printed. */
async function buildFixture(profile) {
  const stepName = `build a fresh ${profile} fixture`;
  const created = dustin({
    step: stepName,
    args: ["fixture", "create", "--profile", profile, "--dir", ".fixture", "--json"],
    transcript: "fixture-create.txt",
    stdoutFile: "fixture-manifest.json",
    cwd: ROOT,
    expected: 0,
  });
  let manifest = null;
  try {
    manifest = JSON.parse(created.stdout);
  } catch {
    // Checked below.
  }
  if (
    manifest?.kind !== "dustin-fixture" ||
    manifest.profile !== profile ||
    !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(manifest.id ?? "")
  ) {
    throw new StepFailure(stepName, "its standard output is not the manifest of a new fixture");
  }
  run.manifest = manifest;
  let keys = null;
  try {
    const read = JSON.parse(readFileSync(join(ROOT, ".fixture", manifest.id, "keys.json"), "utf8"));
    run.forbidden = Object.values(read.secrets).flatMap(secretForms);
    keys = read;
  } catch {
    // Checked below.
  }
  if (keys?.kind !== "dustin-fixture-keys" || keys.id !== manifest.id || !run.forbidden.length) {
    throw new StepFailure(
      stepName,
      `the keys file .fixture/${manifest.id}/keys.json is unreadable`,
    );
  }
  run.keys = keys;
  log(`fixture ${manifest.id}; its keys stay in .fixture/${manifest.id}/ (gitignored)`);
  dustin({
    step: "verify the fixture",
    args: ["fixture", "verify", "fixture-manifest.json", "--snapshot", "fixture-verification.json"],
    transcript: "fixture-verify.txt",
    expected: 0,
  });
  run.verification = readStagedJson("fixture-verification.json", "verify the fixture");
}

/** The accounts of a `messy` fixture; `roles` are the ones whose balances are recorded. */
function useMessyFixture(roles) {
  const a = run.manifest.accounts;
  run.account = a.fixture;
  run.destination = a.destination;
  run.sponsor = a.sponsor;
  run.secrets = { account: run.keys.secrets.fixture, sponsor: run.keys.secrets.sponsor };
  const ids = {
    Account: a.fixture,
    Destination: a.destination,
    "Reserve sponsor": a.reserveSponsor,
    "Fee sponsor": a.sponsor,
  };
  run.roles = roles.map((role) => [role, ids[role]]);
  run.people = [
    ["Account", a.fixture],
    ["Destination", a.destination],
    ["Fee sponsor (fee account of every transaction of the close)", a.sponsor],
    ["Reserve sponsor (sponsors the SPTA trustline)", a.reserveSponsor],
    ["Issuer of DUSTA, DUSTB, DUSTC and SPTA", a.issuer],
  ];
}

/**
 * Waits, up to 90 s, for Horizon's path finder to see the market maker's DUSTA bid (it can trail
 * the ledger), so the plan sells DUSTA by path payment as the ladder's first rung.
 */
async function waitForDustaPath(required) {
  const dusta = run.manifest.assets.find((asset) => asset.code === "DUSTA");
  const query =
    "/paths/strict-send?source_asset_type=credit_alphanum12&source_asset_code=DUSTA" +
    `&source_asset_issuer=${dusta.issuer}&source_amount=${dusta.dust}&destination_assets=native`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    const answer = await horizonGet(query);
    if (answer.status === 200 && (answer.body?._embedded?.records ?? []).length > 0) return;
    if (Date.now() > deadline) {
      if (required) throw new Error("Horizon found no strict-send path from DUSTA to XLM in 90 s");
      log("Horizon found no strict-send path from DUSTA to XLM in 90 s; the plan will burn DUSTA");
      return;
    }
    await sleep(2000);
  }
}

/** The dry-run plan, as `dustin plan` prints it and as JSON. */
function dryRunPlan() {
  const args = ["plan", run.account, "--to", run.destination, "--sponsor", run.sponsor];
  dustin({ step: "the dry-run plan", args, transcript: "plan.txt", expected: 0 });
  const printed = dustin({
    step: "the dry-run plan as JSON",
    args: [...args, "--json"],
    transcript: "plan-json.txt",
    stdoutFile: "plan.json",
    expected: 0,
  });
  let plan = null;
  try {
    plan = JSON.parse(printed.stdout);
  } catch {
    // Checked below.
  }
  if (plan?.kind !== "dustin-close-plan") {
    throw new StepFailure("the dry-run plan as JSON", "`dustin plan --json` printed no close plan");
  }
  run.plan = plan;
  return plan;
}

/** An account's XLM position and trustlines as Horizon shows it, or null when it answers 404. */
async function stateOf(id) {
  const account = await accountOf(id);
  if (!account) return null;
  return {
    balance: account.balances.find((b) => b.asset_type === "native")?.balance ?? null,
    sequence: account.sequence,
    subentryCount: account.subentry_count,
    numSponsoring: account.num_sponsoring,
    numSponsored: account.num_sponsored,
    trustlines: account.balances
      .filter((b) => b.asset_type !== "native")
      .map((b) => ({
        asset: b.asset_code ? `${b.asset_code}:${b.asset_issuer}` : `pool:${b.liquidity_pool_id}`,
        balance: b.balance,
      })),
  };
}

async function recordBefore() {
  const account = await accountOf(run.account);
  if (!account) throw new Error(`Horizon has no account ${run.account}`);
  run.accountBefore = account;
  stageJson("account-before.json", account);
  run.before = await Promise.all(run.roles.map(([, id]) => stateOf(id)));
  run.ledgerBefore = (await latestLedger()).sequence;
}

/** `dustin close --execute --yes`, the secrets in its environment only. It may submit. */
function closeCommand({ step: stepName, transcript, partial, report, expected }) {
  run.changed.push(`\`dustin close --execute${partial ? " --partial" : ""}\` ran`);
  dustin({
    step: stepName,
    args: [
      "close",
      run.account,
      "--to",
      run.destination,
      "--execute",
      "--yes",
      ...(partial ? ["--partial"] : []),
      ...(report ? ["--report", "report.json"] : []),
    ],
    transcript,
    secrets: bothSecrets(),
    expected,
  });
}

/** After a refused close: the account's sequence number, which a signed transaction would move. */
async function afterRefusal() {
  const account = await accountOf(run.account);
  run.refusal = { before: run.accountBefore.sequence, after: account?.sequence ?? null };
}

/**
 * What the ledger shows after the close, gathered best effort: every failed read is kept as a
 * failure and the rest is still gathered, so nothing that could be recorded is lost.
 */
async function gatherAfter() {
  if (run.gathered || run.account === null) return;
  run.gathered = true;
  const attempt = async (what, action) => {
    try {
      await action();
    } catch (error) {
      run.failures.push({ step: what, detail: errorText(error) });
    }
  };
  if (staged("report.json")) {
    await attempt("the report the CLI wrote (report.json)", async () => {
      run.report = JSON.parse(readStaged("report.json"));
    });
  }
  for (const [i, t] of (run.report?.transactions ?? []).entries()) {
    await attempt(`the Horizon record of transaction ${i + 1} (${t.hash})`, async () => {
      const record = await transactionRecord(
        t.hash,
        t.result === "applied" || t.result === "failed",
      );
      run.records.set(t.hash, record);
      stageJson(`tx-${i + 1}.json`, { hash: t.hash, horizon: record });
    });
  }
  await attempt("Horizon's answer for the account after the close", async () => {
    const answer = await horizonGet(`/accounts/${run.account}`);
    run.accountAfter = { status: answer.status, body: answer.body };
    stageJson("account-after.json", run.accountAfter);
  });
  await attempt("the balances after the close", async () => {
    run.after = await Promise.all(run.roles.map(([, id]) => stateOf(id)));
  });
  await attempt("the latest ledger after the close", async () => {
    run.ledgerAfter = (await latestLedger()).sequence;
  });
  stageJson("balances.json", {
    ledgers: { before: run.ledgerBefore, after: run.ledgerAfter },
    accounts: run.roles.map(([role, account], i) => ({
      role,
      account,
      before: run.before?.[i] ?? null,
      after: run.after?.[i] ?? null,
    })),
  });
}

// 8. Expectations.

function check(label, evaluate) {
  try {
    const { pass, observed } = evaluate();
    return { label, pass: pass === true, observed: String(observed) };
  } catch (error) {
    return { label, pass: false, observed: `not evaluated: ${errorText(error)}` };
  }
}

/** Checks that must hold before the close runs; one that fails stops the run there. */
function requireChecks(stepName, checks) {
  run.checks.push(...checks);
  const failed = checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    showScrubbed("plan.txt");
    throw new StepFailure(
      stepName,
      `not as this case expects: ${failed.map((c) => `${c.label} (observed: ${c.observed})`).join("; ")}`,
    );
  }
}

const roleState = (states, role) => states?.[run.roles.findIndex(([r]) => r === role)] ?? null;
const lastTx = (plan) => plan?.transactions?.at(-1);
const phasesOf = (plan) =>
  (plan?.transactions ?? [])
    .map((t) => `${t.phase} (${t.opCount} ${t.opCount === 1 ? "op" : "ops"})`)
    .join(", ") || "none";
const disposalOf = (plan, code) =>
  plan?.steps?.find(
    (s) =>
      s.kind === "dispose_balance" &&
      s.subject?.type === "trustline" &&
      s.subject.asset.code === code,
  );
const unclosableCodes = (source) =>
  (source?.unclosable ?? []).map((u) =>
    u.subject?.type === "trustline" ? `${u.code} ${u.subject.asset.code}` : u.code,
  );
const nonNative = (account) => (account?.balances ?? []).filter((b) => b.asset_type !== "native");
const mergeTransactions = () => (run.report?.transactions ?? []).filter((t) => t.phase === "merge");

function feeBumpCheck() {
  return check(
    "Every transaction of the close on the ledger is a fee bump: fee account the sponsor, source the account, inner max_fee 0",
    () => {
      const onLedger = (run.report?.transactions ?? []).filter(
        (t) => t.result === "applied" || t.result === "failed",
      );
      const good = onLedger.filter((t) => {
        const record = run.records.get(t.hash);
        return (
          record?.fee_account === run.sponsor &&
          record?.source_account === run.account &&
          record?.inner_transaction?.max_fee === "0"
        );
      });
      return {
        pass: onLedger.length > 0 && good.length === onLedger.length,
        observed: `${good.length} of ${onLedger.length} transactions on the ledger`,
      };
    },
  );
}

function closedChecks() {
  return [
    check("The report says closed, verified gone, with no stop", () => ({
      pass:
        run.report?.status === "closed" &&
        run.report.verification?.accountExists === false &&
        run.report.stop === null,
      observed: `status ${run.report?.status ?? "none"}; verification HTTP ${run.report?.verification?.horizonStatus ?? "none"}; stop ${run.report?.stop?.code ?? "none"}`,
    })),
    check("Horizon answers HTTP 404 for the account afterwards", () => ({
      pass: run.accountAfter?.status === 404,
      observed: `HTTP ${run.accountAfter?.status ?? "not read"}`,
    })),
    feeBumpCheck(),
    check("The destination's XLM grew by exactly the merged amount", () => {
      const before = roleState(run.before, "Destination");
      const after = roleState(run.after, "Destination");
      const delta = toStroops(after.balance) - toStroops(before.balance);
      return {
        pass: delta === toStroops(run.report.recovery.mergedXlm),
        observed: `${before.balance} -> ${after.balance} XLM (${signedXlm(delta)}); merged ${run.report.recovery.mergedXlm} XLM`,
      };
    }),
  ];
}

function refusalChecks(words) {
  const text = flat(readStaged("transcript-refused.txt"));
  return [
    check("Without --partial, `dustin close --execute` signs nothing and says why", () => {
      const needed = ["Not executed", "nothing was signed or submitted", "remedy:", ...words];
      const missing = needed.filter((word) => !text.includes(word));
      return {
        pass: missing.length === 0,
        observed:
          missing.length === 0
            ? `the output says "Not executed" and names ${words.join(", ")} and the remedy`
            : `missing from the output: ${missing.join(", ")}`,
      };
    }),
    check("The account's sequence number did not move during the refused close", () => ({
      pass: run.refusal !== null && run.refusal.after === run.refusal.before,
      observed: run.refusal
        ? `${run.refusal.before} before, ${run.refusal.after} after`
        : "not read",
    })),
  ];
}

function partialChecks(words) {
  const receipt = flat(readStaged("transcript.txt"));
  return [
    check(
      "With --partial, everything else ran and no merge was submitted (report status partial)",
      () => {
        const txs = run.report?.transactions ?? [];
        return {
          pass:
            run.report?.status === "partial" &&
            txs.length > 0 &&
            txs.every((t) => t.result === "applied" && t.phase !== "merge"),
          observed: `status ${run.report?.status ?? "none"}; ${txs.map((t) => `${t.phase} ${t.result}`).join(", ") || "no transaction"}`,
        };
      },
    ),
    check("The receipt lists what stays unclosable, with the reason and the remedy", () => {
      const needed = [
        "Not closed (the account is not merged while these remain)",
        "remedy:",
        ...words,
      ];
      const missing = needed.filter((word) => !receipt.includes(word));
      return {
        pass: missing.length === 0,
        observed:
          missing.length === 0 ? `it lists ${words.join(", ")}` : `missing: ${missing.join(", ")}`,
      };
    }),
    feeBumpCheck(),
    check("Horizon still has the account afterwards (HTTP 200)", () => ({
      pass: run.accountAfter?.status === 200,
      observed: `HTTP ${run.accountAfter?.status ?? "not read"}`,
    })),
  ];
}

// 9. The cases.

const CASES = {
  metric: {
    title: "Live CLI close",
    purpose: "story E3-S7, SOW Appendix B",
    async run() {
      await buildFixture("messy");
      useMessyFixture(["Destination", "Reserve sponsor", "Fee sponsor"]);
      await step("wait for Horizon's DUSTA path", () => waitForDustaPath(false));
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [
        check("The dry-run plan is closable and ends in the merge", () => ({
          pass: plan.status === "closable" && lastTx(plan)?.phase === "merge",
          observed: `status ${plan.status}; transactions ${phasesOf(plan)}`,
        })),
      ]);
      await step("read the account and the balances before the close", recordBefore);
      closeCommand({ step: "the close", transcript: "transcript.txt", report: true, expected: 0 });
      await gatherAfter();
      run.checks.push(
        ...closedChecks(),
        check(
          "The reserve sponsor's num_sponsoring went from 1 to 0 (the SPTA reserve went back to it)",
          () => {
            const before = roleState(run.before, "Reserve sponsor");
            const after = roleState(run.after, "Reserve sponsor");
            return {
              pass: before.numSponsoring === 1 && after.numSponsoring === 0,
              observed: `${before.numSponsoring} -> ${after.numSponsoring}`,
            };
          },
        ),
      );
    },
    intro: () =>
      "The Epic 3 metric close (story E3-S7; SOW Appendix B) driven end to end through the command line on a fresh `messy` fixture: `dustin fixture create --profile messy`, `dustin fixture verify`, the dry-run `dustin plan`, then `dustin close --execute --yes --report`, with the default ladder order (the SOW order).",
    see: () => {
      const v = run.verification.result;
      const appendixB = v.checks.filter((c) => c.appendixB);
      const merged = run.report?.recovery?.mergedXlm;
      return [
        `${ran("verify the fixture")}: ${passed(v)} right before the close, the four SOW Appendix B preconditions among them (${appendixB.map((c) => `${c.label}: ${c.observed}`).join("; ")}). See \`fixture-verify.txt\` and \`fixture-verification.json\`.`,
        `${ran("the dry-run plan")}: status ${run.plan.status.toUpperCase()}, ${run.plan.transactions.length} transactions (${phasesOf(run.plan)}), every fee paid by the sponsor. See \`plan.txt\` and \`plan.json\`.`,
        `${ran("the close")}: report status \`${run.report?.status}\`; the command itself checked the account gone ("Verifying GET /accounts/... -> 404"). See \`transcript.txt\`, with the receipt, and \`report.json\`.`,
        `On the explorer, each transaction of the close is a fee bump whose fee account is the sponsor and whose source is the account: ${txList(run.report?.transactions ?? [])}. Horizon's records are in \`tx-<n>.json\`.`,
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`); the destination received the merged ${merged} XLM (\`balances.json\`).`,
      ];
    },
  },

  "edge-frozen": {
    title: "Unclosable exit through the CLI",
    purpose: "SOW week 3, canonical decision 3; matrix rows S-02 and S-01",
    async run() {
      await buildFixture("edge");
      const m = run.manifest;
      const variant = (m.variants ?? []).find((v) => v.name === "auth-frozen");
      if (!variant)
        throw new StepFailure("read the edge manifest", "it has no auth-frozen variant");
      run.account = variant.account;
      run.destination = m.accounts.destination;
      run.sponsor = m.accounts.sponsor;
      run.secrets = { account: run.keys.secrets.authFrozen, sponsor: run.keys.secrets.sponsor };
      run.variant = variant;
      run.roles = [
        ["Account", variant.account],
        ["Destination", m.accounts.destination],
        ["Fee sponsor", m.accounts.sponsor],
      ];
      run.people = [
        ["Account (edge variant auth-frozen)", variant.account],
        ["Destination", m.accounts.destination],
        ["Fee sponsor (fee account of every transaction of the close)", m.accounts.sponsor],
        ["Issuer of FRZ (AUTH_REQUIRED, AUTH_REVOCABLE)", m.accounts.authIssuer],
        ["Issuer of ILQX", m.accounts.plainIssuer],
      ];
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [
        check(
          "The plan is partial: FRZ is unclosable with TRUSTLINE_NOT_AUTHORIZED, the reason names its issuer, no merge",
          () => {
            const [item] = plan.unclosable;
            return {
              pass:
                plan.status === "partial" &&
                plan.unclosable.length === 1 &&
                item.code === "TRUSTLINE_NOT_AUTHORIZED" &&
                item.subject.asset.code === "FRZ" &&
                item.reason.includes(m.accounts.authIssuer) &&
                !plan.steps.some((s) => s.kind === "merge"),
              observed: `status ${plan.status}; unclosable ${unclosableCodes(plan).join(", ") || "none"}; steps ${plan.steps.map((s) => s.kind).join(", ")}`,
            };
          },
        ),
        check("The illiquid ILQX (no market, live issuer) is returned to its issuer", () => {
          const ilqx = disposalOf(plan, "ILQX");
          return {
            pass:
              ilqx?.disposal?.rung === "return_to_issuer" &&
              ilqx.disposal.to === m.accounts.plainIssuer,
            observed: `rung ${ilqx?.disposal?.rung ?? "none"}`,
          };
        }),
      ]);
      await step("read the account and the balances before the close", recordBefore);
      closeCommand({
        step: "the close without --partial",
        transcript: "transcript-refused.txt",
        expected: 3,
      });
      await step("read the account after the refused close", afterRefusal);
      closeCommand({
        step: "the partial close",
        transcript: "transcript.txt",
        partial: true,
        report: true,
        expected: 4,
      });
      await gatherAfter();
      run.checks.push(
        ...refusalChecks(["TRUSTLINE_NOT_AUTHORIZED", m.accounts.authIssuer]),
        ...partialChecks(["TRUSTLINE_NOT_AUTHORIZED", m.accounts.authIssuer]),
        check(
          "Afterwards the account holds only the frozen FRZ trustline, and no data entry",
          () => {
            const body = run.accountAfter?.body;
            const lines = nonNative(body);
            return {
              pass:
                lines.length === 1 &&
                lines[0].asset_code === "FRZ" &&
                lines[0].is_authorized === false &&
                Object.keys(body.data ?? {}).length === 0 &&
                body.subentry_count === 1,
              observed: `${lines.map((l) => `${l.asset_code} ${l.balance} (is_authorized ${l.is_authorized})`).join(", ") || "no trustline"}; ${Object.keys(body?.data ?? {}).length} data entries; subentry_count ${body?.subentry_count}`,
            };
          },
        ),
        check("The account's XLM balance did not change: the sponsor paid every fee", () => {
          const before = roleState(run.before, "Account");
          const after = roleState(run.after, "Account");
          return {
            pass: before.balance === after.balance,
            observed: `${before.balance} -> ${after.balance} XLM`,
          };
        }),
      );
    },
    intro: () =>
      `The SOW's week-3 outcome, "the deliberately illiquid asset exits through the unclosable path with a stated reason", on the \`edge\` fixture (docs/README.md canonical decision 3; matrix rows S-02 and S-01). Its \`auth-frozen\` account, as the manifest describes it: ${run.variant.summary} The close without \`--partial\` refuses before signing anything; with \`--partial\` it runs everything else and leaves the account open with the frozen trustline.`,
    see: () => {
      const m = run.manifest;
      const [item] = run.plan.unclosable;
      const ilqx = disposalOf(run.plan, "ILQX");
      const told = ["zero-spendable", "frz-frozen", "ilqx-dust", "data"].map(
        (id) => `authFrozen/${id}`,
      );
      const own = run.verification.result.checks.filter((c) => told.includes(c.id));
      const body = run.accountAfter?.body;
      const frz = nonNative(body).find((l) => l.asset_code === "FRZ");
      return [
        `${ran("verify the fixture")}: every account of the edge fixture was built as its recipe says, ${passed(run.verification.result)}; the auth-frozen account's: ${own.map((c) => `${c.label}: ${c.observed}`).join("; ")}. See \`fixture-verify.txt\` and \`fixture-verification.json\`.`,
        `${ran("the dry-run plan")}: status PARTIAL, no merge. The unclosable item is \`${item.code}\` for ${item.subject.balance} ${item.subject.asset.code}: "${item.reason}" Remedy: "${item.remedy}" The illiquid ILQX is returned to its issuer ${linkAccount(m.accounts.plainIssuer)} (rung \`${ilqx.disposal.rung}\`, a burn), and its trustline and the data entry are removed. See \`plan.txt\` and \`plan.json\`.`,
        `${ran("the close without --partial")}: "Not executed: the plan cannot end in a merge (status PARTIAL), so nothing was signed or submitted", with \`${item.code}\`, the issuer ${m.accounts.authIssuer} and the remedy; the account's sequence number was ${run.refusal?.before} before and ${run.refusal?.after} after. See \`transcript-refused.txt\`.`,
        `${ran("the partial close")}: report status \`${run.report?.status}\`; ${txList(run.report?.transactions ?? [])}, fee-bumped by the sponsor: ILQX returned to its issuer, its trustline and the data entry removed. No merge was submitted, and the receipt lists FRZ under "Not closed" with its reason and remedy. See \`transcript.txt\` and \`report.json\`; Horizon's records are in \`tx-<n>.json\`.`,
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`): it still exists and holds only the frozen FRZ trustline (${frz?.balance} FRZ, \`is_authorized\` ${frz?.is_authorized}) and ${body?.balances?.find((b) => b.asset_type === "native")?.balance} XLM.`,
      ];
    },
  },

  "memo-partial": {
    title: "Partial close through the CLI",
    purpose: "story E3-S2, AC-E3-S2-3",
    async run() {
      await buildFixture("messy");
      useMessyFixture(["Account", "Destination", "Reserve sponsor", "Fee sponsor"]);
      await step("wait for Horizon's DUSTA path", () => waitForDustaPath(true));
      await step("the issuer's data entry config.memo_required", issuerRequiresMemo);
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [
        check("The plan is partial, with no merge", () => ({
          pass: plan.status === "partial" && !plan.steps.some((s) => s.kind === "merge"),
          observed: `status ${plan.status}; steps ${plan.steps.map((s) => s.kind).join(", ")}`,
        })),
        check(
          "DUSTC goes to the destination (rung 3): the return to its issuer needs a memo",
          () => {
            const dustc = disposalOf(plan, "DUSTC")?.disposal;
            const burn = dustc?.ruledOut?.find((r) => r.rung === "return_to_issuer");
            return {
              pass:
                dustc?.rung === "send_to_destination" && /requires a memo/.test(burn?.reason ?? ""),
              observed: `rung ${dustc?.rung ?? "none"}; return to issuer ruled out: ${burn?.reason ?? "no"}`,
            };
          },
        ),
        check("DUSTB and SPTA are unclosable with NO_DISPOSAL_ROUTE, every rung ruled out", () => {
          const rungs = ["path_payment", "return_to_issuer", "send_to_destination"].join();
          const items = plan.unclosable;
          return {
            pass:
              items.length === 2 &&
              ["DUSTB", "SPTA"].every((code) =>
                items.some(
                  (u) =>
                    u.code === "NO_DISPOSAL_ROUTE" &&
                    u.subject.asset.code === code &&
                    (u.rungsRuledOut ?? []).map((r) => r.rung).join() === rungs,
                ),
              ),
            observed: unclosableCodes(plan).join(", ") || "none",
          };
        }),
      ]);
      await step("read the account and the balances before the close", recordBefore);
      closeCommand({
        step: "the close without --partial",
        transcript: "transcript-refused.txt",
        expected: 3,
      });
      await step("read the account after the refused close", afterRefusal);
      closeCommand({
        step: "the partial close",
        transcript: "transcript.txt",
        partial: true,
        report: true,
        expected: 4,
      });
      await gatherAfter();
      // The dust amounts of the recipe (src/fixture/messy.ts), as the manifest records them.
      const dust = (code) => run.manifest.assets.find((a) => a.code === code).dust;
      const words = ["DUSTB", "SPTA"].map((code) => `NO_DISPOSAL_ROUTE ${dust(code)} ${code}`);
      const left = `DUSTB ${dust("DUSTB")},SPTA ${dust("SPTA")}`;
      run.checks.push(
        ...refusalChecks(words),
        ...partialChecks([...words, "every rung of the ladder is ruled out"]),
        check(
          `Afterwards the account holds exactly ${left.replace(",", " and ")}, and no data entry`,
          () => {
            const body = run.accountAfter?.body;
            const lines = nonNative(body)
              .map((l) => `${l.asset_code} ${l.balance}`)
              .sort();
            return {
              pass: lines.join() === left && Object.keys(body.data ?? {}).length === 0,
              observed: `${lines.join(", ") || "no trustline"}; ${Object.keys(body?.data ?? {}).length} data entries`,
            };
          },
        ),
        check(`The destination's DUSTC grew by the ${dust("DUSTC")} DUSTC sent to it`, () => {
          const dustc = (state) => {
            const line = state?.trustlines?.find((l) => l.asset.startsWith("DUSTC:"));
            return toStroops(line?.balance ?? "0");
          };
          const delta =
            dustc(roleState(run.after, "Destination")) -
            dustc(roleState(run.before, "Destination"));
          return {
            pass: delta === toStroops(dust("DUSTC")),
            observed: `${signedXlm(delta)} DUSTC`,
          };
        }),
        check("The reserve sponsor still sponsors the SPTA trustline, which stays", () => {
          const before = roleState(run.before, "Reserve sponsor");
          const after = roleState(run.after, "Reserve sponsor");
          return {
            pass: before.numSponsoring === 1 && after.numSponsoring === 1,
            observed: `num_sponsoring ${before.numSponsoring} -> ${after.numSponsoring}`,
          };
        }),
      );
    },
    intro: () =>
      "Story E3-S2 (AC-E3-S2-3), its partial-close receipt, on a fresh `messy` fixture. The issuer of the four dust assets sets the SEP-29 data entry `config.memo_required` = 1, so a payment to it needs a memo, and the close carries none. The plan sells DUSTA by path payment (rung 1), sends DUSTC to the destination, which trusts it (rung 3), and finds no route at all for DUSTB and SPTA (`NO_DISPOSAL_ROUTE`, every rung ruled out). The close without `--partial` refuses before signing anything; with `--partial` it runs the rest, does not merge, and prints the partial-close receipt.",
    see: () => {
      const m = run.manifest;
      const [setup] = run.setup;
      const dustc = disposalOf(run.plan, "DUSTC").disposal;
      const burn = dustc.ruledOut.find((r) => r.rung === "return_to_issuer");
      const items = run.plan.unclosable.map(
        (u) =>
          `\`${u.code}\` ${u.subject.balance} ${u.subject.asset.code} (${(u.rungsRuledOut ?? []).map((r) => `${r.rung}: ${r.reason}`).join("; ")})`,
      );
      const body = run.accountAfter?.body;
      const dustcLine = (state) =>
        state?.trustlines?.find((l) => l.asset.startsWith("DUSTC:"))?.balance ?? "none";
      return [
        `Setup: the issuer ${linkAccount(m.accounts.issuer)} set the data entry \`config.memo_required\` = 1 in its own transaction ${linkTx(setup.hash)} (ledger ${setup.ledger}). See \`setup.json\`.`,
        `${ran("the dry-run plan")}: status PARTIAL, no merge. DUSTC goes to the destination (rung \`${dustc.rung}\`) because the return to its issuer is ruled out: "${burn.reason}". Unclosable: ${items.join("; ")}. See \`plan.txt\` and \`plan.json\`.`,
        `${ran("the close without --partial")}: "Not executed: the plan cannot end in a merge (status PARTIAL), so nothing was signed or submitted", with both \`NO_DISPOSAL_ROUTE\` items, the rungs ruled out and the remedy; the account's sequence number was ${run.refusal?.before} before and ${run.refusal?.after} after. See \`transcript-refused.txt\`.`,
        `${ran("the partial close")}: report status \`${run.report?.status}\`; ${txList(run.report?.transactions ?? [])}, fee-bumped by the sponsor; no merge was submitted. The receipt at the end of \`transcript.txt\` is the partial-close receipt: under "Not closed" it lists each unclosable item with its code, every rung ruled out and the remedy. See also \`report.json\` and \`tx-<n>.json\`.`,
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`): it holds only ${nonNative(
          body,
        )
          .map((l) => `${l.balance} ${l.asset_code}`)
          .join(
            " and ",
          )}, and ${body?.balances?.find((b) => b.asset_type === "native")?.balance} XLM. The destination's DUSTC went from ${dustcLine(roleState(run.before, "Destination"))} to ${dustcLine(roleState(run.after, "Destination"))} (\`balances.json\`).`,
      ];
    },
  },

  "seq-wait": {
    title: "Sequence-guard wait through the CLI",
    purpose: "story E3-S4, AC-E3-S4-2; matrix row S-04",
    async run() {
      await buildFixture("messy");
      useMessyFixture(["Destination", "Reserve sponsor", "Fee sponsor"]);
      await step("wait for Horizon's DUSTA path", () => waitForDustaPath(false));
      await step("the BumpSequence", () => bumpSequence(12));
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [
        check(
          "The plan is closable, runs the merge alone last, and says the executor waits for the unblocking ledger",
          () => {
            const merge = lastTx(plan);
            const g = plan.sequenceGuard;
            const atMerge = BigInt(run.bump.bumpTo) + BigInt(merge.index) + 1n;
            return {
              pass:
                plan.status === "closable" &&
                merge.phase === "merge" &&
                merge.opCount === 1 &&
                g?.ok === false &&
                g.sequenceAtMerge === atMerge.toString() &&
                g.unblocksAtLedger === run.bump.observed + run.bump.ahead + 1 &&
                plan.warnings.some((w) => w.includes("the executor waits")),
              observed: `status ${plan.status}; transactions ${phasesOf(plan)}; guard ok ${g?.ok}, sequence at merge ${g?.sequenceAtMerge}, unblocks at ledger ${g?.unblocksAtLedger}`,
            };
          },
        ),
      ]);
      await step("read the account and the balances before the close", recordBefore);
      closeCommand({ step: "the close", transcript: "transcript.txt", report: true, expected: 0 });
      await gatherAfter();
      const until = plan.sequenceGuard.unblocksAtLedger;
      const text = readStaged("transcript.txt");
      run.checks.push(
        ...closedChecks(),
        check(
          "The transcript shows the cleanup, then the wait for the sequence guard, then the merge",
          () => {
            const start = text.indexOf("waiting for the sequence guard");
            const end = text.indexOf("waited ", start);
            const merges = mergeTransactions();
            const cleanup = (run.report?.transactions ?? []).filter((t) => t.phase !== "merge");
            const at = (hash) => text.indexOf(`submitted  ${hash}`);
            return {
              pass:
                start >= 0 &&
                end > start &&
                cleanup.length > 0 &&
                cleanup.every((t) => at(t.hash) >= 0 && at(t.hash) < start) &&
                merges.length > 0 &&
                merges.every((t) => at(t.hash) > end),
              observed: start < 0 ? "no wait in the transcript" : waitLines(text).join(" / "),
            };
          },
        ),
        check(
          `The merge applied in or after the unblocking ledger ${until}, and none failed with op_seq_num_too_far`,
          () => {
            const merges = mergeTransactions();
            const applied = merges.find((t) => t.result === "applied");
            return {
              pass:
                merges.length === 1 &&
                applied !== undefined &&
                applied.ledger >= until &&
                !JSON.stringify(run.report.transactions).includes("op_seq_num_too_far"),
              observed: `${merges.length} merge envelope(s); applied in ledger ${applied?.ledger ?? "none"}`,
            };
          },
        ),
      );
    },
    intro: () =>
      "Story E3-S4 (AC-E3-S4-2; matrix row S-04), a live transcript of the sequence-guard wait, on a fresh `messy` fixture. A BumpSequence raises the account's sequence number to (latest ledger + 12) << 32, so a merge fails with ACCOUNT_MERGE_SEQNUM_TOO_FAR in every ledger before (sequence number at the merge >> 32) + 1 (docs/README.md canonical decision 10). The account holds zero spendable XLM, so the sponsor fee-bumps the BumpSequence. The dry-run plan runs the merge alone and says the executor waits; `dustin close --execute` runs the cleanup, waits for the ledger, then merges.",
    see: () => {
      const b = run.bump;
      const [setup] = run.setup;
      const g = run.plan.sequenceGuard;
      const merge = mergeTransactions().find((t) => t.result === "applied");
      const first = (run.report?.transactions ?? []).filter((t) => t.phase !== "merge");
      const where =
        merge?.ledger === g.unblocksAtLedger
          ? "the unblocking ledger itself"
          : `${merge?.ledger - g.unblocksAtLedger} ledgers after the unblocking ledger ${g.unblocksAtLedger}`;
      const wait = waitLines(readStaged("transcript.txt"))
        .map((line) => `"${line}"`)
        .join(", ");
      return [
        `Setup: a BumpSequence from the account to (${b.observed} + ${b.ahead}) << 32 = ${b.bumpTo}, fee-bumped by the sponsor: ${linkTx(setup.hash)} (ledger ${setup.ledger}). See \`setup.json\`.`,
        `${ran("the dry-run plan")}: status CLOSABLE, ${run.plan.transactions.length} transactions (${phasesOf(run.plan)}), the merge alone last, because the sequence guard makes it wait until ledger ${g.unblocksAtLedger} (sequence number at the merge ${g.sequenceAtMerge}); the plan says the executor waits. See \`plan.txt\` and \`plan.json\`.`,
        `${ran("the close")}: the transactions before the merge applied first, ${txList(first)}; then the command printed the wait (${wait}); then the merge ${merge ? linkTx(merge.hash) : "(none applied)"} applied in ledger ${merge?.ledger}, ${where}. No merge was refused with op_seq_num_too_far. See \`transcript.txt\` and \`report.json\`.`,
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`); the destination received the merged ${run.report?.recovery?.mergedXlm} XLM (\`balances.json\`).`,
      ];
    },
  },

  "baseline-zero": {
    title: "Matrix row B-03, the rebuilt baseline fixture (FIX-base-1)",
    purpose: "matrix row B-03 after the recording B-01; SOW 6.1 Deliverable 3",
    run: () => baselineClose(false),
    intro: () =>
      "Matrix row B-03 (docs/edge-cases-and-test-matrix.md, section 4): the recipe of the builder's baseline fixture `messy-20260926T035942Z`, on which the existing tool was recorded (B-01, evidence/baseline/README.md), rebuilt from Friendbot with `dustin fixture create --profile messy` (FIX-base-1: zero spendable XLM) and closed by Dustin through the command line with the default ladder order. The recipe hash in the new manifest is the baseline fixture's, so the account Dustin closes is built identically to the one the existing tool stopped on.",
    see: () => baselineSee(false),
  },

  "baseline-plus1": {
    title: "Matrix row B-03, the rebuilt baseline fixture plus 1 XLM (FIX-base-2)",
    purpose: "matrix row B-03 after the recording B-02; SOW 6.1 Deliverable 3",
    run: () => baselineClose(true),
    intro: () =>
      "Matrix row B-03 (docs/edge-cases-and-test-matrix.md, section 4): the baseline recipe rebuilt as for B-02 (FIX-base-2), a fresh `messy` fixture to which the fee sponsor pays 1 XLM, so the account holds 1 XLM it can spend, then closed by Dustin through the command line with the default ladder order. The recipe hash in the new manifest is the baseline fixture's.",
    see: () => baselineSee(true),
  },

  "sponsor-url": {
    title: "Close through a sponsor server (`dustin close --sponsor-url`)",
    purpose: "story E6-S6; matrix row S-HTTP and close --sponsor-url (story E6-S3, AC 5 and 6)",
    secretsNote: () =>
      "The fee sponsor's secret key reached only `dustin sponsor serve`, and the account's only `dustin close`, each through that command's environment",
    files: {
      "transcript.txt":
        "the close through the sponsor server, `dustin close --execute --yes --sponsor-url <url> --report report.json`, with `DUSTIN_ACCOUNT_SECRET` alone in its environment, and its receipt",
    },
    runRows: serverRunRows,
    async run() {
      await buildFixture("messy");
      useMessyFixture(["Destination", "Reserve sponsor", "Fee sponsor"]);
      run.people[2][0] =
        "Fee sponsor: the key `dustin sponsor serve` signs with (fee account of every transaction of the close)";
      await step("wait for Horizon's DUSTA path", () => waitForDustaPath(false));
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [closableCheck(plan)]);
      const server = await serveFixtureSponsor();
      await whileServing(server, async () => {
        sponsorInfoCommand(server.url);
        requireChecks("the sponsor server", [sponsorInfoCheck()]);
        await step("read the account and the balances before the close", recordBefore);
        requireChecks("the close's working directory", [noDotEnvCheck()]);
        run.changed.push("`dustin close --execute --sponsor-url` ran");
        dustin({
          step: "the close through the sponsor server",
          args: [
            "close",
            run.account,
            "--to",
            run.destination,
            "--execute",
            "--yes",
            "--sponsor-url",
            server.url,
            "--report",
            "report.json",
          ],
          transcript: "transcript.txt",
          secrets: { DUSTIN_ACCOUNT_SECRET: run.secrets.account },
          expected: 0,
        });
        await gatherAfter();
      });
      run.checks.push(
        ...closedChecks(),
        reportSponsorCheck(),
        check(
          "The close ran with `DUSTIN_ACCOUNT_SECRET` alone in its environment: no `DUSTIN_SPONSOR_SECRET`, no .env in its working directory",
          () => {
            const c = run.commands.find((x) => x.step === "the close through the sponsor server");
            return {
              pass: c?.secrets === "`DUSTIN_ACCOUNT_SECRET`" && c.exit === 0 && !staged(".env"),
              observed: `its environment held ${c?.secrets ?? "-"}; .env in its working directory: ${staged(".env") ? "yes" : "no"}; exit ${c?.exit ?? c?.why}`,
            };
          },
        ),
        ...auditChecks(),
        serverStoppedCheck(),
        check(
          "The reserve sponsor's num_sponsoring went from 1 to 0 (the SPTA reserve went back to it)",
          () => {
            const before = roleState(run.before, "Reserve sponsor");
            const after = roleState(run.after, "Reserve sponsor");
            return {
              pass: before.numSponsoring === 1 && after.numSponsoring === 0,
              observed: `${before.numSponsoring} -> ${after.numSponsoring}`,
            };
          },
        ),
      );
    },
    intro: () =>
      "Story E6-S6, the CLI's sponsor server end to end on a fresh `messy` fixture (matrix row S-HTTP; story E6-S3, acceptance criteria 5 and 6): `dustin sponsor serve` runs on a free loopback port with the fixture's fee sponsor key in its environment alone, an audit log and a kill switch file, and `dustin close --execute --sponsor-url` closes the account with the account's secret alone in its environment. The server signs every fee bump under its policy (docs/sponsor-policy.md, default limits), writes each decision to its audit log before it answers, and is stopped with SIGINT, as Ctrl-C stops it.",
    see: () => {
      const v = run.verification.result;
      const merged = run.report?.recovery?.mergedXlm;
      return [
        `${ran("verify the fixture")}: ${passed(v)} right after the build. See \`fixture-verify.txt\` and \`fixture-verification.json\`.`,
        `${ran("the dry-run plan")}: status ${run.plan.status.toUpperCase()}, ${run.plan.transactions.length} transactions (${phasesOf(run.plan)}). See \`plan.txt\` and \`plan.json\`.`,
        serverLine(),
        `${ran("the close through the sponsor server")}, with \`DUSTIN_ACCOUNT_SECRET\` alone in its environment: report status \`${run.report?.status}\`, fee sponsor \`${run.report?.feeSponsor}\`, the server's; the command itself checked the account gone ("Verifying GET /accounts/... -> 404"). See \`transcript.txt\`, with the receipt, and \`report.json\`.`,
        `On the explorer, each transaction of the close is a fee bump whose fee account is the server's sponsor and whose source is the account: ${txList(run.report?.transactions ?? [])}. Horizon's records are in \`tx-<n>.json\`.`,
        auditLine(),
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`); the destination received the merged ${merged} XLM (\`balances.json\`).`,
      ];
    },
  },

  bundle: {
    title: "Signing bundle signed with the Stellar CLI, submitted through a sponsor server",
    purpose:
      "story E6-S6; matrix rows W-04 and W-05 (story E6-S3, AC 3 and 4), with `dustin sponsor serve`",
    secretsNote: () =>
      "No `dustin` command but `dustin sponsor serve` was given a secret key: the fee sponsor's reached that server through its environment, and the account's reached only `stellar tx sign`, as `STELLAR_SIGN_WITH_KEY` in that command's environment",
    files: {
      "transcript.txt":
        "`dustin submit bundle-signed.json --sponsor-url <url> --yes --report report.json`, with no secret in its environment, and its receipt",
      "report.json":
        "the bundle report written by `--report`: for every fee bump posted its hash, inner hash, ledger, fee and envelopes as XDR",
    },
    runRows: serverRunRows,
    async run() {
      await buildFixture("messy");
      useMessyFixture(["Destination", "Reserve sponsor", "Fee sponsor"]);
      run.people[2][0] =
        "Fee sponsor: the key `dustin sponsor serve` signs with (fee account of every transaction of the close)";
      run.bundle = { exported: null, signed: null, signing: [], afterExport: null };
      await step("wait for Horizon's DUSTA path", () => waitForDustaPath(false));
      const plan = dryRunPlan();
      requireChecks("the dry-run plan", [closableCheck(plan)]);
      const server = await serveFixtureSponsor();
      await whileServing(server, async () => {
        sponsorInfoCommand(server.url);
        requireChecks("the sponsor server", [sponsorInfoCheck()]);
        await step("read the account and the balances before the close", recordBefore);
        requireChecks("the working directory", [noDotEnvCheck()]);
        dustin({
          step: "the export",
          args: [
            "close",
            run.account,
            "--to",
            run.destination,
            "--export-unsigned",
            "bundle-unsigned.json",
          ],
          transcript: "transcript-export.txt",
          expected: 0,
        });
        run.bundle.exported = readStagedJson("bundle-unsigned.json", "the export");
        await step("read the account after the export", async () => {
          run.bundle.afterExport = (await accountOf(run.account))?.sequence ?? null;
        });
        requireChecks("the export", exportChecks());
        await step("sign the bundle with the Stellar CLI", signBundleWithStellarCli);
        requireChecks("the signed bundle", signedBundleChecks());
        run.changed.push("`dustin submit` ran");
        const submitArgs = ["submit", "bundle-signed.json", "--sponsor-url", server.url, "--yes"];
        dustin({
          step: "the submission",
          args: [...submitArgs, "--report", "report.json"],
          transcript: "transcript.txt",
          expected: 0,
        });
        await gatherAfter();
        run.bundle.linesBeforeAgain = auditRecords("audit-log.jsonl").length;
        dustin({
          step: "the same submission again",
          args: [...submitArgs, "--report", "report-resubmit.json"],
          transcript: "transcript-resubmit.txt",
          expected: 0,
        });
        run.bundle.again = readStagedJson("report-resubmit.json", "the same submission again");
        run.bundle.linesAfterAgain = auditRecords("audit-log.jsonl").length;
      });
      run.checks.push(
        ...closedChecks(),
        reportSponsorCheck(),
        check(
          "Each transaction on the ledger carries a transaction of the bundle, in order (Horizon's inner hash is the bundle's hash)",
          () => {
            const expected = run.bundle.exported.transactions.map((t) => t.hash);
            const onLedger = (run.report?.transactions ?? []).map(
              (t) => run.records.get(t.hash)?.inner_transaction?.hash ?? null,
            );
            return {
              pass: onLedger.length > 0 && onLedger.join() === expected.join(),
              observed: `${onLedger.length} on the ledger, ${expected.length} in the bundle; ${onLedger.filter((h, i) => h === expected[i]).length} match in order`,
            };
          },
        ),
        check(
          "The export and both submissions ran with no secret in their environment, and no .env in their working directory",
          () => {
            const steps = ["the export", "the submission", "the same submission again"];
            const env = steps.map((s) => run.commands.find((x) => x.step === s)?.secrets ?? "-");
            return {
              pass: env.every((e) => e === "none") && !staged(".env"),
              observed: `${steps.map((s, i) => `${s}: ${env[i]}`).join("; ")}; .env: ${staged(".env") ? "yes" : "no"}`,
            };
          },
        ),
        ...auditChecks(),
        check(
          "The same `dustin submit` again posted nothing and exited 0: every transaction applied earlier, found by its inner hash, and the server was asked to sign nothing",
          () => {
            const again = run.bundle.again;
            const c = run.commands.find((x) => x.step === "the same submission again");
            const found = (again?.appliedEarlier ?? []).map((t) => t.innerHash);
            const expected = run.bundle.exported.transactions.map((t) => t.hash);
            return {
              pass:
                c?.exit === 0 &&
                again?.status === "closed" &&
                again.transactions.length === 0 &&
                found.join() === expected.join() &&
                run.bundle.linesAfterAgain === run.bundle.linesBeforeAgain,
              observed: `exit ${c?.exit ?? c?.why}; status ${again?.status}; ${again?.transactions?.length} posted; ${found.length} of ${expected.length} applied earlier, found by inner hash; audit log lines ${run.bundle.linesBeforeAgain} before, ${run.bundle.linesAfterAgain} after`,
            };
          },
        ),
        serverStoppedCheck(),
      );
    },
    intro: () =>
      "Story E6-S6, the signing bundle end to end on a fresh `messy` fixture (matrix rows W-04 and W-05; story E6-S3, acceptance criteria 3 and 4). `dustin close --export-unsigned` writes the close's transactions, unsigned, with no secret in its environment; the Stellar CLI signs each one (`stellar tx sign --network testnet`, the account's key in its environment only), the script puts each signed envelope into a copy of the bundle, and `dustin submit --sponsor-url` submits it through `dustin sponsor serve`, with no secret in its environment either: the CLI builds the fee bump around each transaction the account signed, and the server, which holds the fee sponsor's key, signs that fee bump under its policy. The same submission is then run again, and finds everything done.",
    see: () => {
      const v = run.verification.result;
      const b = run.bundle;
      const exported = b.exported;
      const merged = run.report?.recovery?.mergedXlm;
      const again = b.again;
      const signing = run.commands.filter((x) => x.step.startsWith("sign transaction"));
      return [
        `${ran("verify the fixture")}: ${passed(v)} right after the build. See \`fixture-verify.txt\` and \`fixture-verification.json\`.`,
        `${ran("the dry-run plan")}: status ${run.plan.status.toUpperCase()}, ${run.plan.transactions.length} transactions (${phasesOf(run.plan)}). See \`plan.txt\` and \`plan.json\`.`,
        serverLine(),
        `${ran("the export")}, with no secret in its environment: "Nothing was signed or submitted"; the bundle holds ${exported.transactions.length} transactions (${exported.transactions.map((t) => `${t.phase}, ${t.operations.length} ${t.operations.length === 1 ? "operation" : "operations"}, sequence ${t.sequence}`).join("; ")}), each with fee 0 and no signature, valid until ${exported.validUntil} by the ledger's clock, and names no fee sponsor (no \`--sponsor\`), so the sponsor that submits pays. The account's sequence number was ${run.accountBefore?.sequence} before the export and ${b.afterExport} after it. See \`transcript-export.txt\` and \`bundle-unsigned.json\`.`,
        `Each transaction was signed with the Stellar CLI (${b.stellarVersion ?? "version not read"}): \`stellar tx sign --network testnet\`, the transaction's \`xdr\` on standard input and the account's secret key in \`STELLAR_SIGN_WITH_KEY\` in that command's environment only; ${signing.length} commands, each exited ${[...new Set(signing.map((x) => x.exit))].join(", ")}, and each printed the hash of the bundle's transaction it signed. The signed envelopes went into \`bundle-signed.json\`, a copy of the bundle with each \`signedXdr\` added and nothing else changed, which the library's \`parseSigningBundle\` accepts. See \`transcript-sign.txt\`.`,
        `${ran("the submission")}, with no secret in its environment: report status \`${run.report?.status}\`, fee sponsor \`${run.report?.feeSponsor}\`, the server's; ${txList(run.report?.transactions ?? [])}, each a fee bump paid by the server's sponsor around the transaction the Stellar CLI signed (Horizon's inner hash is the bundle's). See \`transcript.txt\`, \`report.json\` and \`tx-<n>.json\`.`,
        auditLine(),
        `${ran("the same submission again")}: it found every transaction on the ledger by its inner hash ("applied earlier"), posted nothing (${again?.transactions?.length} fee bumps; status \`${again?.status}\`) and asked the server to sign nothing (the audit log had ${b.linesBeforeAgain} lines before and ${b.linesAfterAgain} after). See \`transcript-resubmit.txt\` and \`report-resubmit.json\`.`,
        `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`); the destination received the merged ${merged} XLM (\`balances.json\`).`,
      ];
    },
  },

  guards: {
    title: "The sponsor policy's guards through `dustin sponsor serve`",
    purpose: "story E6-S6; matrix rows G-01 to G-07 (docs/sponsor-policy.md), through the CLI",
    offLedger: true,
    files: {
      "serve.txt":
        "both runs of `dustin sponsor serve`, the second one the restart: each command, its start-up text, one line per decision on standard error, and its exit code once SIGINT stopped it",
      "audit-log.jsonl":
        "the server's audit log, copied out of its disk image at the end: one JSON line per decision of both runs, each on disk before its answer",
    },
    run: guardsRun,
    intro: () =>
      `Story E6-S6: each guard of the sponsor policy (docs/sponsor-policy.md, matrix rows G-01 to G-07) met through the real server, \`dustin sponsor serve\`, one request each, over HTTP on a loopback port. The script built every request itself with \`@stellar/stellar-sdk\`: closing accounts that are fresh keys, never funded; inner transactions with fee 0, one operation and an upper time bound five minutes ahead, unless the request is about that; and the fee bump around each, its fee source the server's sponsor. The sponsor is a fresh key too, never funded: the sponsor never reads the ledger to sign (\`createSponsorService\`, src/sponsor/service.ts, signs with a keypair in memory and keeps its budgets itself), so it needs no account. Its budgets are set small, so that G-04 and G-05 are reached in a few requests: \`${GUARD_LIMIT_FLAGS.join(" ")}\`. Nothing in this run was submitted to the network.`,
    see: guardsSee,
    summary: guardsSummary,
  },
};

/** The recipe hash of the builder's baseline fixture, from its public manifest. */
function baselineRecipeHash() {
  const path = join(ROOT, "test", "fixtures", "horizon", "messy", "manifest.json");
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  if (manifest.id !== "messy-20260926T035942Z" || !manifest.recipeHash) {
    throw new StepFailure(
      "read the baseline manifest",
      "it is not the baseline fixture's manifest",
    );
  }
  return manifest.recipeHash;
}

/** B-03: build the baseline recipe again, with 1 XLM added when `plusOne`, and close it. */
async function baselineClose(plusOne) {
  const baselineHash = baselineRecipeHash();
  await buildFixture("messy");
  useMessyFixture(["Account", "Destination", "Reserve sponsor", "Fee sponsor"]);
  requireChecks("the recipe", [
    check(
      "The rebuilt fixture's recipe hash is the baseline fixture's (messy-20260926T035942Z)",
      () => ({
        pass: run.manifest.recipeHash === baselineHash,
        observed: `recipe hash ${run.manifest.recipeHash} (the baseline fixture's recipe hash ${baselineHash})`,
      }),
    ),
  ]);
  await step("wait for Horizon's DUSTA path", () => waitForDustaPath(false));
  if (plusOne) await step("the 1 XLM from the fee sponsor", () => topUp("1"));
  const plan = dryRunPlan();
  requireChecks("the dry-run plan", [
    check("The dry-run plan is closable and ends in the merge", () => ({
      pass: plan.status === "closable" && lastTx(plan)?.phase === "merge",
      observed: `status ${plan.status}; transactions ${phasesOf(plan)}`,
    })),
  ]);
  await step("read the account and the balances before the close", recordBefore);
  closeCommand({ step: "the close", transcript: "transcript.txt", report: true, expected: 0 });
  await gatherAfter();
  run.checks.push(
    ...closedChecks(),
    check("The whole XLM balance of the account reached the destination, plus the sale", () => {
      const before = roleState(run.before, "Account");
      const merged = toStroops(run.report.recovery.mergedXlm);
      const floor = toStroops(before.balance);
      return {
        pass: merged >= floor && merged - floor <= 10n,
        observed: `account ${before.balance} XLM before; merged ${run.report.recovery.mergedXlm} XLM`,
      };
    }),
  );
}

/** A payment of `amount` XLM from the fee sponsor to the account, signed and paid by the sponsor. */
async function topUp(amount) {
  const sponsor = Keypair.fromSecret(run.secrets.sponsor);
  const loaded = await accountOf(sponsor.publicKey());
  const before = await accountOf(run.account);
  const fee = await feeBid();
  const tx = new TransactionBuilder(new Account(sponsor.publicKey(), loaded.sequence), {
    fee: String(fee),
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.payment({ destination: run.account, asset: Asset.native(), amount }))
    .setTimeout(120)
    .build();
  tx.sign(sponsor);
  run.changed.push(`the payment of ${amount} XLM to the account`);
  const outcome = await submitEnvelope(tx);
  await recordSetup(
    `Payment of ${amount} XLM from the fee sponsor to the account (matrix row B-02's "plus 1 XLM"), signed and paid by the sponsor`,
    tx,
    outcome,
    sponsor.publicKey(),
    sponsor.publicKey(),
  );
  if (outcome.result !== "applied") {
    throw new Error(
      `the transaction ${outcome.hash} ${outcome.result}: ${JSON.stringify(outcome.codes ?? null)}`,
    );
  }
  const native = (a) => a.balances.find((b) => b.asset_type === "native").balance;
  const after = await accountOf(run.account);
  if (toStroops(native(after)) - toStroops(native(before)) !== toStroops(amount)) {
    throw new Error(`the account went from ${native(before)} to ${native(after)} XLM`);
  }
  run.topUp = {
    amount,
    hash: outcome.hash,
    ledger: outcome.ledger,
    before: native(before),
    after: native(after),
  };
}

function baselineSee(plusOne) {
  const v = run.verification.result;
  const merged = run.report?.recovery?.mergedXlm;
  const lines = [
    `The recipe: the rebuilt fixture \`${run.manifest.id}\` has the recipe hash \`${run.manifest.recipeHash}\`, the baseline fixture's (\`test/fixtures/horizon/messy/manifest.json\`). See \`fixture-manifest.json\`.`,
    `${ran("verify the fixture")}: ${passed(v)} right after the build, zero spendable XLM among them. See \`fixture-verify.txt\` and \`fixture-verification.json\`.`,
  ];
  if (plusOne && run.topUp) {
    lines.push(
      `Then the fee sponsor paid the account ${run.topUp.amount} XLM: ${linkTx(run.topUp.hash)} (ledger ${run.topUp.ledger}); its balance went from ${run.topUp.before} to ${run.topUp.after} XLM, so it can spend 1 XLM. See \`setup.json\`.`,
    );
  }
  lines.push(
    `${ran("the dry-run plan")}: status ${run.plan.status.toUpperCase()}, ${run.plan.transactions.length} transactions (${phasesOf(run.plan)}). See \`plan.txt\` and \`plan.json\`.`,
    `${ran("the close")}: report status \`${run.report?.status}\`; ${txList(run.report?.transactions ?? [])}, each a fee bump paid by the sponsor. See \`transcript.txt\` and \`report.json\`.`,
    `Horizon answers HTTP ${run.accountAfter?.status} for the account afterwards (${horizonAccount(run.account)}, \`account-after.json\`); the destination received the merged ${merged} XLM (\`balances.json\`). The side-by-side table with the existing tool's recordings is \`evidence/baseline/${label.includes("rehearsal") ? "b03-comparison-rehearsal.md" : "b03-comparison.md"}\`.`,
  );
  return lines;
}

/** The issuer sets SEP-29's config.memo_required = 1, in its own transaction (it holds XLM). */
async function issuerRequiresMemo() {
  const issuer = Keypair.fromSecret(run.keys.secrets.issuer);
  const loaded = await accountOf(issuer.publicKey());
  const tx = new TransactionBuilder(new Account(issuer.publicKey(), loaded.sequence), {
    fee: String(await feeBid()),
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.manageData({ name: "config.memo_required", value: "1" }))
    .setTimeout(120)
    .build();
  tx.sign(issuer);
  run.changed.push("the issuer's data entry config.memo_required");
  const outcome = await submitEnvelope(tx);
  await recordSetup(
    "the issuer sets config.memo_required = 1 (SEP-29)",
    tx,
    outcome,
    issuer.publicKey(),
    issuer.publicKey(),
  );
  if (outcome.result !== "applied") {
    throw new Error(
      `the transaction ${outcome.hash} ${outcome.result}: ${JSON.stringify(outcome.codes ?? null)}`,
    );
  }
  const after = await accountOf(issuer.publicKey());
  if (after?.data?.["config.memo_required"] !== Buffer.from("1").toString("base64")) {
    throw new Error("Horizon does not show config.memo_required = 1 on the issuer");
  }
}

/**
 * BumpSequence from the account to (latest ledger + ahead) << 32 (test/testnet/sequence-guard.test.ts),
 * fee-bumped by the sponsor, since the account holds zero spendable XLM.
 */
async function bumpSequence(ahead) {
  const account = Keypair.fromSecret(run.secrets.account);
  const sponsor = Keypair.fromSecret(run.secrets.sponsor);
  const loaded = await accountOf(account.publicKey());
  const fee = await feeBid();
  const observed = (await latestLedger()).sequence;
  const bumpTo = (BigInt(observed + ahead) << 32n).toString();
  const inner = new TransactionBuilder(new Account(account.publicKey(), loaded.sequence), {
    fee: "0",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(Operation.bumpSequence({ bumpTo }))
    .setTimeout(120)
    .build();
  inner.sign(account);
  const bump = TransactionBuilder.buildFeeBumpTransaction(
    sponsor.publicKey(),
    String(fee),
    inner,
    PASSPHRASE,
  );
  bump.sign(sponsor);
  run.changed.push("the BumpSequence of the account");
  const outcome = await submitEnvelope(bump);
  await recordSetup(
    `BumpSequence to (${observed} + ${ahead}) << 32, fee-bumped by the sponsor`,
    bump,
    outcome,
    sponsor.publicKey(),
    account.publicKey(),
  );
  if (outcome.result !== "applied") {
    throw new Error(
      `the transaction ${outcome.hash} ${outcome.result}: ${JSON.stringify(outcome.codes ?? null)}`,
    );
  }
  const after = await accountOf(account.publicKey());
  if (after?.sequence !== bumpTo) {
    throw new Error(`the account's sequence number is ${after?.sequence}, not ${bumpTo}`);
  }
  run.bump = { observed, ahead, bumpTo, hash: outcome.hash, ledger: outcome.ledger };
}

// 9b. The sponsor server cases: sponsor-url and bundle.

/** The gate before anything is signed: the dry-run plan is closable and ends in the merge. */
const closableCheck = (plan) =>
  check("The dry-run plan is closable and ends in the merge", () => ({
    pass: plan.status === "closable" && lastTx(plan)?.phase === "merge",
    observed: `status ${plan.status}; transactions ${phasesOf(plan)}`,
  }));

/**
 * `dustin sponsor serve` with the fixture's fee sponsor key in its environment alone, on a free
 * loopback port, with its audit log and a kill switch file (never created) in the staging directory.
 */
const serveFixtureSponsor = () =>
  startServer({
    step: "the sponsor server",
    args: ["--port", "0", "--audit-log", "audit-log.jsonl", "--kill-switch-file", "sponsor-off"],
    transcript: "serve.txt",
    secrets: { DUSTIN_SPONSOR_SECRET: run.secrets.sponsor },
  });

/**
 * Runs `action` while `server` serves, then stops the server with SIGINT whatever happened, so its
 * transcript ends with its exit code. A failure of the action is the one reported.
 */
async function whileServing(server, action) {
  let outcome;
  try {
    outcome = { value: await action() };
  } catch (error) {
    outcome = { error };
  }
  try {
    await stopServer(server);
  } catch (error) {
    if (!outcome.error) throw error;
    run.failures.push({ step: "stop the sponsor server", detail: errorText(error) });
  }
  if (outcome.error) throw outcome.error;
  return outcome.value;
}

const noDotEnvCheck = () =>
  check("No .env in the working directory of the commands that follow", () => ({
    pass: !staged(".env"),
    observed: staged(".env") ? "a .env file is there" : "none",
  }));

function sponsorInfoCheck() {
  return check(
    "`dustin sponsor info --json`: the server's key is the fixture's fee sponsor; it serves the testnet, switched on, with the default limits and nothing spent",
    () => {
      const info = run.sponsorInfo;
      const limits = info?.limits ?? {};
      const defaults = Object.entries(lib.DEFAULT_SPONSOR_LIMITS).every(
        ([name, value]) => limits[name] === value,
      );
      return {
        pass:
          info?.sponsor === run.sponsor &&
          info.networkPassphrase === PASSPHRASE &&
          info.enabled === true &&
          info.protocol === 1 &&
          info.spentInWindowStroops === 0 &&
          defaults,
        observed: `sponsor ${info?.sponsor}; ${info?.networkPassphrase}; enabled ${info?.enabled}; protocol ${info?.protocol}; spent ${info?.spentInWindowStroops}; limits ${Object.entries(
          limits,
        )
          .map(([name, value]) => `${name} ${value}`)
          .join(", ")}`,
      };
    },
  );
}

const reportSponsorCheck = () =>
  check("The report names the server's sponsor as the fee sponsor of the run", () => ({
    pass: run.report?.feeSponsor === run.sponsor && run.sponsorInfo?.sponsor === run.sponsor,
    observed: `report ${run.report?.feeSponsor ?? "none"}; server ${run.sponsorInfo?.sponsor ?? "-"}`,
  }));

/** The server's audit log against the fee bumps the run posted. */
function auditChecks() {
  let records = [];
  let unreadable = null;
  try {
    records = auditRecords("audit-log.jsonl");
  } catch (error) {
    unreadable = `audit-log.jsonl is not readable as JSON lines (${errorText(error)})`;
  }
  const signed = new Set(records.filter((r) => r.decision === "signed").map((r) => r.feeBumpHash));
  const txs = run.report?.transactions ?? [];
  return [
    check(`Every fee bump the run posted is a "signed" line of the server's audit log`, () => {
      const missing = txs.filter((t) => !signed.has(t.hash));
      return {
        pass: unreadable === null && txs.length > 0 && missing.length === 0,
        observed:
          unreadable ??
          `${txs.length - missing.length} of ${txs.length} fee bumps${missing.length > 0 ? `; not in the log: ${missing.map((t) => t.hash).join(", ")}` : ""}`,
      };
    }),
    check(
      "Every line of the audit log is a signature of this sponsor for this account; none is a refusal",
      () => ({
        pass:
          unreadable === null &&
          records.length > 0 &&
          records.every(
            (r) =>
              r.decision === "signed" && r.sponsor === run.sponsor && r.account === run.account,
          ),
        observed:
          unreadable ??
          `${records.length} lines: ${records.filter((r) => r.decision === "signed").length} signed, ${records.filter((r) => r.decision !== "signed").length} refused`,
      }),
    ),
  ];
}

const serverStoppedCheck = () =>
  check("The sponsor server stopped on SIGINT and exited 0 (the end of `serve.txt`)", () => ({
    pass: run.servers.length > 0 && run.servers.every((s) => s.entry.exit === 0),
    observed: `exit ${run.servers.map((s) => s.entry.exit ?? s.entry.why).join(", ") || "none"}`,
  }));

/** Rows of the Run table about the server and its audit log. */
function serverRunRows() {
  let lines;
  try {
    const records = auditRecords("audit-log.jsonl");
    lines = `${records.length} lines (${records.filter((r) => r.decision === "signed").length} signed, ${records.filter((r) => r.decision !== "signed").length} refused): \`audit-log.jsonl\``;
  } catch {
    lines = "not readable";
  }
  return [
    `| Sponsor server | \`dustin sponsor serve\` on loopback, at ${run.servers.map((s) => `\`${s.url}\``).join(", ") || "-"} |`,
    `| Audit log | ${lines} |`,
  ];
}

/** "What the reviewer should see" about the server and `dustin sponsor info`. */
function serverLine() {
  const info = run.sponsorInfo;
  const l = info?.limits;
  const limits = l
    ? `at most ${l.maxBaseFeeStroops} stroops per operation and ${l.maxFeePerTransactionStroops} per fee bump, ${l.perCloseBudgetStroops} per closing account and ${l.perDayBudgetStroops} in all, per ${l.windowSeconds / 3600} hours (the defaults of docs/sponsor-policy.md)`
    : "limits not read";
  return `${ran("the sponsor server")} once SIGINT stopped it; it had listened at \`${run.servers[0]?.url}\` with the fee sponsor's secret key in its environment alone (\`DUSTIN_SPONSOR_SECRET\`). Its start-up text, one line per decision and its stop are in \`serve.txt\`. ${ran("what the sponsor server says about itself")}: sponsor \`${info?.sponsor}\` (the fixture's fee sponsor), the testnet, enabled, ${limits}, ${info?.spentInWindowStroops} spent. See \`sponsor-info.json\`.`;
}

/** "What the reviewer should see" about the audit log. */
function auditLine() {
  const records = auditRecords("audit-log.jsonl");
  const lineOf = (hash) =>
    records.findIndex((r) => r.decision === "signed" && r.feeBumpHash === hash) + 1;
  const txs = run.report?.transactions ?? [];
  return `The server's audit log holds ${records.length} lines, each a signature for this account, each written before the server answered: ${txs.map((t, i) => `tx ${i + 1} is line ${lineOf(t.hash) || "none"}`).join(", ")}. See \`audit-log.jsonl\`; \`serve.txt\` shows the same decisions on standard error.`;
}

/** What `close --export-unsigned` wrote, before anything is signed. */
function exportChecks() {
  const b = run.bundle.exported;
  const said = flat(readStaged("transcript-export.txt")).includes(
    "Nothing was signed or submitted",
  );
  return [
    check(
      "The export says nothing was signed or submitted, and the account's sequence number did not move",
      () => ({
        pass: said && run.bundle.afterExport === run.accountBefore?.sequence,
        observed: `${said ? `"Nothing was signed or submitted"` : "no such line"}; sequence ${run.accountBefore?.sequence} before, ${run.bundle.afterExport} after`,
      }),
    ),
    check(
      "bundle-unsigned.json: a closable bundle of this account and destination that ends in the merge; each transaction unsigned, fee 0, from the account, at consecutive sequence numbers from the next one",
      () => {
        const txs = b?.transactions ?? [];
        const problems = [];
        txs.forEach((t, i) => {
          const tx = TransactionBuilder.fromXDR(t.xdr, PASSPHRASE);
          if (Buffer.from(tx.hash()).toString("hex") !== t.hash) problems.push(`tx ${i + 1} hash`);
          if (tx.fee !== "0") problems.push(`tx ${i + 1} fee ${tx.fee}`);
          if (tx.signatures.length !== 0 || t.signedXdr !== undefined) {
            problems.push(`tx ${i + 1} signed`);
          }
          if (tx.source !== run.account) problems.push(`tx ${i + 1} source`);
          if (BigInt(tx.sequence) !== BigInt(b.sequenceStart) + BigInt(i)) {
            problems.push(`tx ${i + 1} sequence`);
          }
        });
        return {
          pass:
            b?.format === "dustin-signing-bundle" &&
            b.account === run.account &&
            b.destination === run.destination &&
            b.planStatus === "closable" &&
            txs.at(-1)?.phase === "merge" &&
            BigInt(b.sequenceStart) === BigInt(run.accountBefore.sequence) + 1n &&
            problems.length === 0,
          observed: `${b?.format}; plan status ${b?.planStatus}; ${txs.length} transactions (${txs.map((t) => t.phase).join(", ")}) from sequence ${b?.sequenceStart}; ${problems.length > 0 ? problems.join(", ") : "each unsigned, fee 0"}`,
        };
      },
    ),
  ];
}

/** A DecoratedSignature's 64 bytes, whichever way this SDK exposes them. */
const signatureBytes = (sig) =>
  typeof sig.signature === "function" ? sig.signature() : sig.signature;

/**
 * Signs each transaction of bundle-unsigned.json with the Stellar CLI, as a signer elsewhere
 * would: `stellar tx sign --network testnet` with the transaction's `xdr` on standard input and the
 * account's secret key in STELLAR_SIGN_WITH_KEY, in that command's environment only. HOME, the XDG
 * directories and the working directory are an empty temporary directory, so no configuration of
 * this machine is read and none of its paths is printed. The signed envelopes go into a copy of the
 * bundle, bundle-signed.json, written as the CLI writes the bundle; nothing else changes.
 */
function signBundleWithStellarCli() {
  const transcript = "transcript-sign.txt";
  const home = mkdtempSync(join(tmpdir(), "dustin-evidence-stellar-"));
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: home,
    XDG_CONFIG_HOME: join(home, "config"),
    XDG_CACHE_HOME: join(home, "cache"),
    XDG_DATA_HOME: join(home, "data"),
    NO_COLOR: "1",
  };
  try {
    const version = spawnSync("stellar", ["--version"], {
      cwd: home,
      env,
      encoding: "utf8",
      timeout: 60_000,
    });
    stageText(
      transcript,
      `$ stellar --version\n${version.stdout ?? ""}${version.stderr ?? ""}[exit code ${version.status ?? `none: ${version.error?.code ?? version.signal}`}]\n`,
    );
    if (version.status !== 0) {
      throw new Error(
        `the Stellar CLI (stellar) did not run: ${version.error?.code ?? `exit ${version.status}`}`,
      );
    }
    run.bundle.stellarVersion = (version.stdout.split("\n")[0] ?? "").trim();
    const bundle = run.bundle.exported;
    const total = bundle.transactions.length;
    const signed = [];
    for (const entry of bundle.transactions) {
      const command = "stellar tx sign --network testnet";
      const stepName = `sign transaction ${entry.index + 1} with the Stellar CLI`;
      appendFileSync(
        stagePath(transcript),
        [
          "",
          `$ ${command}`,
          `(standard input: the "xdr" of transaction ${entry.index + 1} of ${total} in bundle-unsigned.json, hash ${entry.hash};`,
          " STELLAR_SIGN_WITH_KEY, in this command's environment only, holds the account's secret key, not shown;",
          " standard error comes first, then standard output: the signed envelope)",
          "",
        ].join("\n"),
      );
      const fd = openSync(stagePath(transcript), "a");
      let result;
      try {
        result = spawnSync("stellar", ["tx", "sign", "--network", "testnet"], {
          cwd: home,
          env: { ...env, STELLAR_SIGN_WITH_KEY: run.secrets.account },
          input: entry.xdr,
          stdio: ["pipe", "pipe", fd],
          encoding: "utf8",
          timeout: 120_000,
        });
      } finally {
        closeSync(fd);
      }
      const out = result.stdout ?? "";
      const why =
        result.status === null ? (result.error?.code ?? `ended by ${result.signal}`) : null;
      const newline = out === "" || out.endsWith("\n") ? "" : "\n";
      appendFileSync(
        stagePath(transcript),
        `${out}${newline}[exit code ${result.status ?? `none: ${why}`}]\n`,
      );
      run.commands.push({
        step: stepName,
        command,
        transcript,
        stdoutFile: null,
        expected: 0,
        exit: result.status,
        why,
        secrets: "`STELLAR_SIGN_WITH_KEY` (the account's secret key)",
      });
      log(`${command} (transaction ${entry.index + 1} of ${total}): exit ${result.status ?? why}`);
      if (result.status !== 0) {
        showScrubbed(transcript);
        throw new StepFailure(
          stepName,
          `\`${command}\` ${result.status === null ? why : `exited ${result.status}`}; its output is in ${transcript}`,
        );
      }
      signed.push(out.trim());
    }
    run.bundle.signed = {
      ...bundle,
      transactions: bundle.transactions.map((entry, i) => ({ ...entry, signedXdr: signed[i] })),
    };
    stageText("bundle-signed.json", `${JSON.stringify(run.bundle.signed, null, 2)}\n`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** The signed bundle against the exported one, before it is submitted. */
function signedBundleChecks() {
  const unsigned = readStagedJson("bundle-unsigned.json", "the signed bundle");
  const text = readStaged("bundle-signed.json");
  const signed = JSON.parse(text);
  const signing = readStaged("transcript-sign.txt");
  const account = Keypair.fromPublicKey(run.account);
  return [
    check(
      "bundle-signed.json is bundle-unsigned.json with a `signedXdr` added to each transaction, nothing else changed",
      () => {
        const stripped = {
          ...signed,
          transactions: signed.transactions.map(({ signedXdr: _signed, ...rest }) => rest),
        };
        const same = JSON.stringify(stripped) === JSON.stringify(unsigned);
        const count = signed.transactions.filter((t) => typeof t.signedXdr === "string").length;
        return {
          pass: same && count === signed.transactions.length && count > 0,
          observed: `${count} of ${signed.transactions.length} transactions carry a signedXdr; everything else is ${same ? "identical" : "DIFFERENT"}`,
        };
      },
    ),
    check(
      "Each signed envelope is the exported transaction (same hash) with one valid signature, the account's; the Stellar CLI printed that hash when it signed",
      () => {
        const problems = [];
        signed.transactions.forEach((t, i) => {
          const tx = TransactionBuilder.fromXDR(t.signedXdr, PASSPHRASE);
          const hash = Buffer.from(tx.hash());
          if (hash.toString("hex") !== t.hash) problems.push(`tx ${i + 1}: another hash`);
          const sigs = tx.signatures;
          if (sigs.length !== 1 || !account.verify(hash, signatureBytes(sigs[0]))) {
            problems.push(`tx ${i + 1}: not one valid signature of the account`);
          }
          if (!signing.includes(`Signing transaction: ${t.hash}`)) {
            problems.push(`tx ${i + 1}: the Stellar CLI did not print its hash`);
          }
        });
        return {
          pass: signed.transactions.length > 0 && problems.length === 0,
          observed:
            problems.join("; ") ||
            `${signed.transactions.length} of ${signed.transactions.length}: one valid signature of the account each`,
        };
      },
    ),
    check("The library's `parseSigningBundle` accepts bundle-signed.json", () => {
      try {
        parseSigningBundle(text);
        return { pass: true, observed: "accepted" };
      } catch (error) {
        return { pass: false, observed: `refused: ${error.code ?? ""} ${errorText(error)}` };
      }
    }),
  ];
}

// 9c. The guards case: one request per guard of the sponsor policy, through the real server.

const ALLOWED_ORIGIN = "https://dustin-pebk.onrender.com";
const OTHER_ORIGIN = "https://example.com";
/** Small limits, so that G-04 and G-05 are reached in a few requests of 200 stroops each. */
const GUARD_LIMIT_FLAGS = [
  "--max-base-fee",
  "1000",
  "--per-close-budget",
  "500",
  "--per-day-budget",
  "1000",
];
/** The limits GET /info must report for those flags; the rest are the defaults. */
const GUARD_LIMITS = {
  maxBaseFeeStroops: 1000,
  maxFeePerTransactionStroops: 1_000_000,
  perCloseBudgetStroops: 500,
  perDayBudgetStroops: 1000,
  windowSeconds: 86_400,
};
/** Where the server writes its audit log: on a disk image mounted at log/ in the staging directory. */
const LOG_ON_VOLUME = "log/audit-log.jsonl";
/** The disk image of the audit log, so that G-07 can take the log's disk away from the server. */
const volume = { dir: null, image: null, mountpoint: null, attached: false };
/** The guards case's throwaway keys, in memory only. */
const guardKeys = new Map();

/** A text with this machine's temporary paths replaced, for messages that may be kept. */
function local(text) {
  let out = text;
  if (volume.dir) out = out.split(volume.dir).join("<volume>");
  if (run.staging) out = out.split(run.staging).join("<staging>");
  return out;
}

function hdiutil(args) {
  const result = spawnSync("hdiutil", args, { encoding: "utf8", timeout: 120_000 });
  if (result.status !== 0) {
    const how =
      result.status === null
        ? (result.error?.code ?? `ended by ${result.signal}`)
        : `exit ${result.status}`;
    throw new Error(
      local(
        `hdiutil ${args[0]} failed (${how}): ${flat(`${result.stderr ?? ""} ${result.stdout ?? ""}`).trim()}`,
      ),
    );
  }
}

/** A 2 MiB HFS+ disk image, created in its own temporary directory and attached at log/. */
function createLogVolume() {
  volume.dir = mkdtempSync(join(tmpdir(), "dustin-evidence-volume-"));
  volume.image = join(volume.dir, "audit-log.dmg");
  hdiutil([
    "create",
    "-size",
    "2m",
    "-fs",
    "HFS+",
    "-volname",
    "dustin-audit-log",
    "-layout",
    "NONE",
    "-quiet",
    volume.image,
  ]);
  volume.mountpoint = stagePath("log");
  attachLogVolume();
}

function attachLogVolume() {
  mkdirSync(volume.mountpoint, { recursive: true });
  hdiutil([
    "attach",
    volume.image,
    "-mountpoint",
    volume.mountpoint,
    "-nobrowse",
    "-noautoopen",
    "-quiet",
  ]);
  volume.attached = true;
}

/** Detaches the disk image by force, open files or not, as a disk that fails or is pulled. */
function detachLogVolume() {
  hdiutil(["detach", "-force", "-quiet", volume.mountpoint]);
  volume.attached = false;
}

/**
 * Copies the audit log out of its disk image into the staging directory (when `copy`), then
 * detaches the image and removes it and its mount point. Never throws: what fails is kept as a
 * failure of the run.
 */
function collectLogVolume(copy) {
  if (volume.mountpoint === null) return;
  const attempt = (what, action) => {
    try {
      action();
      return true;
    } catch (error) {
      run.failures.push({ step: what, detail: local(errorText(error)) });
      return false;
    }
  };
  if (volume.attached) {
    if (copy) {
      attempt("copy the audit log out of its disk image", () =>
        copyFileSync(stagePath(LOG_ON_VOLUME), stagePath("audit-log.jsonl")),
      );
    }
    if (!attempt("detach the disk image of the audit log", detachLogVolume)) return;
  }
  attempt("remove the mount point log/", () => {
    if (existsSync(volume.mountpoint)) rmdirSync(volume.mountpoint);
  });
  attempt("remove the disk image", () => rmSync(volume.dir, { recursive: true, force: true }));
  volume.mountpoint = null;
}

/**
 * A close-shaped request from the throwaway account `label`: an inner transaction with fee 0, one
 * operation and an upper time bound `timeout` seconds ahead (0: none), signed by the account unless
 * `sign` is false, inside the fee bump of the server's sponsor bidding `bid` stroops per operation.
 */
function guardEnvelope({ label, sequence, operation, sign = true, timeout = 300, bid = 100 }) {
  const key = guardKeys.get(label);
  const inner = new TransactionBuilder(
    new Account(key.publicKey(), (BigInt(sequence) - 1n).toString()),
    { fee: "0", networkPassphrase: PASSPHRASE },
  )
    .addOperation(operation)
    .setTimeout(timeout)
    .build();
  if (sign) inner.sign(key);
  const feeBump = TransactionBuilder.buildFeeBumpTransaction(
    run.sponsor,
    String(bid),
    inner,
    PASSPHRASE,
  );
  return {
    xdr: feeBump.toXDR(),
    facts: {
      account: key.publicKey(),
      accountLabel: label,
      sequence: inner.sequence,
      operations: inner.operations.map((op) => op.type),
      maxTime: Number(inner.timeBounds?.maxTime ?? 0),
      innerSigned: sign,
      feeSource: feeBump.feeSource,
      feeStroops: Number(feeBump.fee),
      bidPerOperationStroops: bid,
      innerHash: Buffer.from(inner.hash()).toString("hex"),
      feeBumpHash: Buffer.from(feeBump.hash()).toString("hex"),
    },
  };
}

const removeDataEntry = () => Operation.manageData({ name: "dustin.evidence", value: null });
const infoRequest = () => ({
  method: "GET",
  path: "/info",
  headers: { accept: "application/json" },
});
const signRequest = (envelope) => ({
  method: "POST",
  path: "/sign",
  headers: { "content-type": "application/json", accept: "application/json" },
  body: { feeBumpXdr: envelope.xdr },
});
/** A browser's preflight before POST /sign, Private Network Access included (Chrome). */
const preflightRequest = (origin) => ({
  method: "OPTIONS",
  path: "/sign",
  headers: {
    origin,
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type",
    "access-control-request-private-network": "true",
  },
});

/** What the window holds after the signed requests so far: the largest bid per account and sequence. */
function spentSoFar() {
  const most = new Map();
  for (const r of run.guards.requests) {
    if (r.request.method !== "POST" || r.response.status !== 200 || !r.envelope) continue;
    const key = `${r.envelope.account}:${r.envelope.sequence}`;
    most.set(key, Math.max(most.get(key) ?? 0, r.envelope.feeStroops));
  }
  return [...most.values()].reduce((sum, fee) => sum + fee, 0);
}

/** The audit lines a request left: one for a decision of the policy, none for GET and OPTIONS. */
function auditProblems(entry, want) {
  if (entry.audit === null) return ["the audit log was not read"];
  if (want === null) {
    return entry.audit.length === 0 ? [] : [`${entry.audit.length} audit lines, not none`];
  }
  if (entry.audit.length !== 1) return [`${entry.audit.length} audit lines, not 1`];
  const r = entry.audit[0].record;
  const problems = [];
  if (r.decision !== want.decision) problems.push(`audit decision ${r.decision}`);
  if (r.guard !== want.guard) problems.push(`audit guard ${r.guard}`);
  if (r.code !== want.code) problems.push(`audit code ${r.code}`);
  if (r.sponsor !== run.sponsor) problems.push("the audit line names another sponsor");
  if (
    entry.envelope &&
    (r.feeBumpHash !== entry.envelope.feeBumpHash ||
      r.innerHash !== entry.envelope.innerHash ||
      r.account !== entry.envelope.account ||
      r.sequence !== entry.envelope.sequence)
  ) {
    problems.push("the audit line names another envelope");
  }
  return problems;
}

/** HTTP 200: the same fee bump back, with one valid signature of the sponsor, audited as signed. */
function expectSigned(entry) {
  const problems = [];
  const { response, envelope } = entry;
  const body = response.body ?? {};
  if (response.status !== 200) problems.push(`HTTP ${response.status}, not 200`);
  if (typeof body.signedFeeBumpXdr !== "string") {
    problems.push("no signedFeeBumpXdr");
  } else {
    try {
      const signed = TransactionBuilder.fromXDR(body.signedFeeBumpXdr, PASSPHRASE);
      const hash = Buffer.from(signed.hash());
      if (hash.toString("hex") !== envelope.feeBumpHash) problems.push("another fee bump");
      const sponsor = Keypair.fromPublicKey(run.sponsor);
      if (
        signed.signatures.length !== 1 ||
        !sponsor.verify(hash, signatureBytes(signed.signatures[0]))
      ) {
        problems.push("not one valid signature of the sponsor");
      }
    } catch (error) {
      problems.push(`signedFeeBumpXdr does not parse (${errorText(error)})`);
    }
  }
  if (body.hash !== envelope.feeBumpHash || body.innerHash !== envelope.innerHash) {
    problems.push("hash or innerHash is not the request's");
  }
  if (body.feeStroops !== envelope.feeStroops) problems.push(`feeStroops ${body.feeStroops}`);
  problems.push(...auditProblems(entry, { decision: "signed", guard: null, code: null }));
  return {
    expected: "HTTP 200, the fee bump signed by the sponsor; one audit line, signed",
    problems,
  };
}

/** A refusal of the service: its status, code and guard, no signature, one audit line. */
function expectRefused(status, code, guard, audited = true) {
  return (entry) => {
    const problems = [];
    const { response } = entry;
    const error = response.body?.error;
    if (response.status !== status) problems.push(`HTTP ${response.status}, not ${status}`);
    if (error?.code !== code) problems.push(`code ${error?.code ?? "none"}, not ${code}`);
    if (error?.guard !== guard) problems.push(`guard ${error?.guard ?? "none"}, not ${guard}`);
    if (JSON.stringify(response.body ?? null).includes("signedFeeBumpXdr")) {
      problems.push("the answer carries a signature");
    }
    if (audited) problems.push(...auditProblems(entry, { decision: "refused", guard, code }));
    return {
      expected: `HTTP ${status}, ${code}, guard ${guard}, no signature${audited ? "; one audit line, refused" : "; no audit line (the log cannot be written)"}`,
      problems,
    };
  };
}

/** GET /info: the sponsor, and what `want` names of enabled, spent and the limits; no audit line. */
function expectInfo(want) {
  return (entry) => {
    const problems = [];
    const b = entry.response.body ?? {};
    if (entry.response.status !== 200) problems.push(`HTTP ${entry.response.status}, not 200`);
    if (b.sponsor !== run.sponsor) problems.push(`sponsor ${b.sponsor}`);
    if (b.networkPassphrase !== PASSPHRASE) problems.push("another network");
    if (want.enabled !== undefined && b.enabled !== want.enabled) {
      problems.push(`enabled ${b.enabled}, not ${want.enabled}`);
    }
    if (want.spent !== undefined && b.spentInWindowStroops !== want.spent) {
      problems.push(`spentInWindowStroops ${b.spentInWindowStroops}, not ${want.spent}`);
    }
    for (const [name, value] of Object.entries(want.limits ?? {})) {
      if (b.limits?.[name] !== value) problems.push(`limits.${name} ${b.limits?.[name]}`);
    }
    if (entry.audit !== null) problems.push(...auditProblems(entry, null));
    const parts = [
      ...(want.enabled !== undefined ? [`enabled ${want.enabled}`] : []),
      ...(want.spent !== undefined ? [`spentInWindowStroops ${want.spent}`] : []),
      ...(want.limits ? ["the limits of the flags"] : []),
    ];
    return { expected: `HTTP 200, ${parts.join(", ")}`, problems };
  };
}

function expectPreflightAllowed(entry) {
  const h = entry.response.headers;
  const problems = [];
  if (entry.response.status !== 204) problems.push(`HTTP ${entry.response.status}, not 204`);
  if (h["access-control-allow-origin"] !== ALLOWED_ORIGIN) {
    problems.push(`access-control-allow-origin ${h["access-control-allow-origin"] ?? "absent"}`);
  }
  if (!/\bPOST\b/.test(h["access-control-allow-methods"] ?? "")) problems.push("no POST allowed");
  if (!/content-type/i.test(h["access-control-allow-headers"] ?? "")) {
    problems.push("Content-Type not allowed");
  }
  if (h["access-control-allow-private-network"] !== "true") {
    problems.push("no access-control-allow-private-network");
  }
  problems.push(...auditProblems(entry, null));
  return {
    expected:
      "HTTP 204 with access-control-allow-origin set to that origin, POST and Content-Type allowed, and access-control-allow-private-network: true",
    problems,
  };
}

function expectPreflightRefused(entry) {
  const problems = [];
  if (entry.response.status !== 403) problems.push(`HTTP ${entry.response.status}, not 403`);
  if (entry.response.body?.error?.code !== "CONFIG_INVALID") {
    problems.push(`code ${entry.response.body?.error?.code ?? "none"}`);
  }
  if (entry.response.headers["access-control-allow-origin"] !== undefined) {
    problems.push("an access-control-allow-origin header");
  }
  problems.push(...auditProblems(entry, null));
  return {
    expected: "HTTP 403, CONFIG_INVALID, no access-control-allow-origin header",
    problems,
  };
}

/** requests.json: every request of the guards case and its answer, in order. */
function guardsDocument() {
  const g = run.guards;
  return {
    kind: "dustin-evidence-sponsor-requests",
    description:
      "Every request this script sent to `dustin sponsor serve` in the guards case, in order, with the server's answer and the audit log lines the request left. The script built each envelope with throwaway keys that were never funded; none was submitted to the network.",
    networkPassphrase: PASSPHRASE,
    sponsor: g.sponsor,
    serverFlags: g.flags,
    allowedOrigin: ALLOWED_ORIGIN,
    servers: g.servers,
    accounts: g.accounts,
    requests: g.requests,
    horizon: g.horizon,
  };
}

/** Sends one request to the server and keeps it, with its answer and audit lines, in requests.json. */
async function guardAsk(server, { row, title, envelope = null, request, judge }) {
  const g = run.guards;
  const n = g.requests.length + 1;
  const before = volume.attached ? auditRecords(LOG_ON_VOLUME).length : null;
  let response;
  try {
    const answer = await globalThis.fetch(`${server.url}${request.path}`, {
      method: request.method,
      headers: request.headers,
      ...(request.body !== undefined ? { body: JSON.stringify(request.body) } : {}),
      signal: globalThis.AbortSignal.timeout(30_000),
    });
    const text = await answer.text();
    let body = null;
    if (text !== "") {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    response = { status: answer.status, headers: Object.fromEntries(answer.headers), body };
  } catch (error) {
    throw new StepFailure(
      `request ${n}: ${title}`,
      `no answer from the sponsor server at ${server.url} (${error?.cause?.code ?? errorText(error)})`,
    );
  }
  const audit =
    before === null || !volume.attached
      ? null
      : auditRecords(LOG_ON_VOLUME)
          .slice(before)
          .map((record, i) => ({ line: before + i + 1, record }));
  const entry = {
    n,
    serverRun: server.run,
    row,
    title,
    envelope: envelope?.facts ?? null,
    request,
    response,
    audit,
  };
  const verdict = judge(entry);
  entry.expected = verdict.expected;
  entry.problems = verdict.problems;
  entry.asExpected = verdict.problems.length === 0;
  g.requests.push(entry);
  stageJson("requests.json", guardsDocument());
  const error = response.body?.error;
  log(
    `${request.method} ${request.path} (${row}): HTTP ${response.status}${error ? ` ${error.code}${error.guard ? `, guard ${error.guard}` : ""}` : ""}${entry.asExpected ? "" : ` - NOT as expected: ${entry.problems.join("; ")}`}`,
  );
  return entry;
}

/** The guards case (see CASES.guards.intro). */
async function guardsRun() {
  if (process.platform !== "darwin") {
    throw new StepFailure(
      "check the platform",
      "the guards case needs macOS: G-07 takes away the disk image (hdiutil) that holds the audit log",
    );
  }
  const sponsor = Keypair.random();
  const roles = {
    A: "baseline, then G-04 (sequence numbers 1, 2 and 3)",
    P: "G-02: a plain XLM payment",
    Q: "the payee of P's payment (not a closing account)",
    X: "G-02: no upper time bound",
    U: "G-01: not signed",
    F: "G-03: a bid above the fee cap",
    B: "G-05",
    C: "G-05",
    D: "G-05: the request past the per-day budget",
    E: "G-06, G-07, and once more after the restart",
  };
  const accounts = {};
  for (const [label, role] of Object.entries(roles)) {
    guardKeys.set(label, Keypair.random());
    accounts[label] = { account: guardKeys.get(label).publicKey(), role };
  }
  run.forbidden = [sponsor, ...guardKeys.values()].flatMap((key) => secretForms(key.secret()));
  run.sponsor = sponsor.publicKey();
  const flags = [
    "--port",
    "0",
    "--audit-log",
    LOG_ON_VOLUME,
    "--kill-switch-file",
    "sponsor-off",
    ...GUARD_LIMIT_FLAGS,
    "--allow-origin",
    ALLOWED_ORIGIN,
  ];
  run.guards = {
    sponsor: run.sponsor,
    flags,
    accounts,
    servers: [],
    requests: [],
    horizon: null,
    g07: null,
    restart: null,
  };
  const secrets = { DUSTIN_SPONSOR_SECRET: sponsor.secret() };
  await step("make the disk image of the audit log", createLogVolume);
  try {
    const first = await startServer({
      step: "the sponsor server, first run",
      args: flags,
      transcript: "serve.txt",
      secrets,
    });
    first.run = 1;
    run.guards.servers.push({ run: 1, url: first.url });
    await guardsFirstRun(first);
    await stopServer(first);
    const second = await startServer({
      step: "the sponsor server, second run (the restart)",
      args: flags,
      transcript: "serve.txt",
      secrets,
    });
    second.run = 2;
    run.guards.servers.push({ run: 2, url: second.url });
    await guardsSecondRun(second);
    await stopServer(second);
  } finally {
    await killServers();
    collectLogVolume(true);
  }
  await step("ask Horizon for every hash of the requests", guardsOffLedger);
  stageJson("requests.json", guardsDocument());
  run.checks.push(...guardsChecks());
}

async function guardsFirstRun(server) {
  const g = run.guards;
  await guardAsk(server, {
    row: "start",
    title: "GET /info at the start",
    request: infoRequest(),
    judge: expectInfo({ enabled: true, spent: 0, limits: GUARD_LIMITS }),
  });
  const signedPost = async (row, title, envelope, judge) =>
    guardAsk(server, { row, title, envelope, request: signRequest(envelope), judge });

  await signedPost(
    "baseline",
    "A, sequence 1: remove a data entry; signed by A; bid 100 per operation (fee 200)",
    guardEnvelope({ label: "A", sequence: 1, operation: removeDataEntry() }),
    expectSigned,
  );
  await signedPost(
    "G-02",
    "P, sequence 1: pay 1 XLM to Q, a plain payment; signed by P; fee 200",
    guardEnvelope({
      label: "P",
      sequence: 1,
      operation: Operation.payment({
        destination: guardKeys.get("Q").publicKey(),
        asset: Asset.native(),
        amount: "1",
      }),
    }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "operation-allow-list"),
  );
  await signedPost(
    "G-02",
    "X, sequence 1: remove a data entry; signed by X; no upper time bound (maxTime 0); fee 200",
    guardEnvelope({
      label: "X",
      sequence: 1,
      operation: removeDataEntry(),
      timeout: TimeoutInfinite,
    }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "operation-allow-list"),
  );
  await signedPost(
    "G-01",
    "U, sequence 1: remove a data entry; NOT signed by U; fee 200",
    guardEnvelope({ label: "U", sequence: 1, operation: removeDataEntry(), sign: false }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "proof-of-control"),
  );
  await signedPost(
    "G-03",
    "F, sequence 1: remove a data entry; signed by F; bid 1,001 per operation (fee 2,002), over the cap of 1,000",
    guardEnvelope({ label: "F", sequence: 1, operation: removeDataEntry(), bid: 1001 }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "fee-cap"),
  );
  await signedPost(
    "G-04",
    "A, sequence 2: remove a data entry; signed by A; fee 200 (A's bids: 400 of 500)",
    guardEnvelope({ label: "A", sequence: 2, operation: removeDataEntry() }),
    expectSigned,
  );
  await signedPost(
    "G-04",
    "A, sequence 3: remove a data entry; signed by A; fee 200 (A's bids would be 600 of 500)",
    guardEnvelope({ label: "A", sequence: 3, operation: removeDataEntry() }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "per-close-budget"),
  );
  await signedPost(
    "G-05",
    "B, sequence 1: remove a data entry; signed by B; fee 200 (the window: 600 of 1,000)",
    guardEnvelope({ label: "B", sequence: 1, operation: removeDataEntry() }),
    expectSigned,
  );
  await signedPost(
    "G-05",
    "C, sequence 1: remove a data entry; signed by C; fee 200 (the window: 800 of 1,000)",
    guardEnvelope({ label: "C", sequence: 1, operation: removeDataEntry() }),
    expectSigned,
  );
  await signedPost(
    "G-05",
    "D, sequence 1: remove a data entry; signed by D; bid 200 per operation (fee 400): D's own 400 is within its 500, the window would be 1,200 of 1,000",
    guardEnvelope({ label: "D", sequence: 1, operation: removeDataEntry(), bid: 200 }),
    expectRefused(403, "SPONSOR_POLICY_REFUSED", "per-day-budget"),
  );

  // G-06: the kill switch is a file; E's request fits every budget.
  const e = guardEnvelope({ label: "E", sequence: 1, operation: removeDataEntry() });
  g.envelopeE = e;
  await step("create the kill switch file sponsor-off", () =>
    writeFileSync(stagePath("sponsor-off"), ""),
  );
  await guardAsk(server, {
    row: "G-06",
    title: "GET /info while the file sponsor-off exists",
    request: infoRequest(),
    judge: expectInfo({ enabled: false }),
  });
  await signedPost(
    "G-06",
    "E, sequence 1: remove a data entry; signed by E; fee 200 (within every budget), while sponsor-off exists",
    e,
    expectRefused(503, "SPONSOR_DISABLED", "kill-switch"),
  );
  await step("delete the kill switch file sponsor-off", () => unlinkSync(stagePath("sponsor-off")));
  await guardAsk(server, {
    row: "G-06",
    title: "GET /info once sponsor-off is deleted",
    request: infoRequest(),
    judge: expectInfo({ enabled: true, spent: spentSoFar() }),
  });

  // G-07: the disk that holds the audit log goes away while the server runs.
  const linesBefore = auditRecords(LOG_ON_VOLUME).length;
  await step("take the audit log's disk image away (G-07)", detachLogVolume);
  await signedPost(
    "G-07",
    "E, sequence 1, the same fee bump again, while the disk image of the audit log is detached",
    e,
    expectAuditLogRefusal,
  );
  const after = await guardAsk(server, {
    row: "G-07",
    title: "GET /info after that refusal, and before the restart",
    request: infoRequest(),
    judge: expectInfo({ enabled: true, spent: spentSoFar() }),
  });
  await step("attach the audit log's disk image again", attachLogVolume);
  let linesAfter = null;
  let unreadable = null;
  try {
    linesAfter = auditRecords(LOG_ON_VOLUME).length;
  } catch (error) {
    unreadable = errorText(error);
  }
  g.g07 = { linesBefore, linesAfter, unreadable };
  g.restart = { spentBefore: after.response.body?.spentInWindowStroops ?? null, linesBefore };
}

/**
 * The line the server printed on standard error when it could not write G-07's decision
 * (auditFailureLine, src/cli/commands/sponsor.ts), or null when it printed none.
 */
function auditFailureOnStderr() {
  const line = readStaged("serve.txt")
    .split("\n")
    .find((l) =>
      /audit-log: the audit log \S+ could not be written \(.+\), so the signature was withheld/.test(
        l,
      ),
    );
  return line === undefined ? null : line.trim();
}

/** G-07: refused with the guard audit-log and no signature; the log cannot hold a line for it. */
function expectAuditLogRefusal(entry) {
  const verdict = expectRefused(403, "SPONSOR_POLICY_REFUSED", "audit-log", false)(entry);
  if (!/signature was withheld/.test(entry.response.body?.error?.message ?? "")) {
    verdict.problems.push("the message does not say the signature was withheld");
  }
  return verdict;
}

async function guardsSecondRun(server) {
  const g = run.guards;
  const text = readStaged("serve.txt");
  const started = text.slice(text.lastIndexOf("$ dustin sponsor serve"));
  const readBack = /audit log\s+\S+ \(([\d,]+) earlier records? read back\)/.exec(started);
  const spent = /spent\s+([\d,]+) stroops in the current window/.exec(started);
  const number = (match) => (match ? Number(match[1].replaceAll(",", "")) : null);
  g.restart = { ...g.restart, readBack: number(readBack), spentAtStart: number(spent) };
  const spentBefore = g.restart.spentBefore;
  await guardAsk(server, {
    row: "restart",
    title: "GET /info after the restart on the same audit log",
    request: infoRequest(),
    judge: (entry) => {
      const verdict = expectInfo({ enabled: true, spent: spentSoFar() })(entry);
      if (entry.response.body?.spentInWindowStroops !== spentBefore) {
        verdict.problems.push(`not the ${spentBefore} spent before the restart`);
      }
      return verdict;
    },
  });
  await guardAsk(server, {
    row: "G-07, after",
    title: "E, sequence 1, the same fee bump once more, now that the log can be written",
    envelope: g.envelopeE,
    request: signRequest(g.envelopeE),
    judge: expectSigned,
  });
  await guardAsk(server, {
    row: "CORS",
    title: "OPTIONS /sign, a preflight from the allowed origin",
    request: preflightRequest(ALLOWED_ORIGIN),
    judge: expectPreflightAllowed,
  });
  await guardAsk(server, {
    row: "CORS",
    title: "OPTIONS /sign, a preflight from another origin",
    request: preflightRequest(OTHER_ORIGIN),
    judge: expectPreflightRefused,
  });
}

/**
 * Horizon's answer for every fee-bump and inner hash of the requests (none was submitted), and for
 * the sponsor and every account of the requests (none was funded).
 */
async function guardsOffLedger() {
  const g = run.guards;
  const hashes = new Map();
  for (const r of g.requests) {
    if (!r.envelope) continue;
    hashes.set(r.envelope.feeBumpHash, `the fee bump of request ${r.n}`);
    hashes.set(r.envelope.innerHash, `the inner transaction of request ${r.n}`);
  }
  const transactions = [];
  for (const [hash, what] of hashes) {
    const answer = await horizonGet(`/transactions/${hash}`);
    transactions.push({ hash, what, status: answer.status });
  }
  const accounts = [];
  const all = [
    ["sponsor", g.sponsor],
    ...Object.entries(g.accounts).map(([k, a]) => [k, a.account]),
  ];
  for (const [label, account] of all) {
    const answer = await horizonGet(`/accounts/${account}`);
    accounts.push({ label, account, status: answer.status });
  }
  g.horizon = { transactions, accounts };
}

function guardsChecks() {
  const g = run.guards;
  const rows = (...names) => g.requests.filter((r) => names.includes(r.row));
  const said = (entries) =>
    entries
      .map((r) => {
        const error = r.response.body?.error;
        const answer = error ? ` ${error.code}${error.guard ? ` (${error.guard})` : ""}` : "";
        const wrong = r.problems.length > 0 ? ` [${r.problems.join("; ")}]` : "";
        return `#${r.n} HTTP ${r.response.status}${answer}${wrong}`;
      })
      .join(", ") || "no request";
  const rowCheck = (label, ...names) =>
    check(label, () => {
      const entries = rows(...names);
      return {
        pass: entries.length > 0 && entries.every((r) => r.asExpected),
        observed: said(entries),
      };
    });
  let lines = [];
  let unreadable = null;
  try {
    lines = auditRecords("audit-log.jsonl");
  } catch (error) {
    unreadable = errorText(error);
  }
  const g07 = g.g07 ?? {};
  const restart = g.restart ?? {};
  return [
    rowCheck(
      "GET /info at the start: the limits of the flags, switched on, nothing spent",
      "start",
    ),
    rowCheck(
      "Baseline: a close-shaped fee bump is signed (HTTP 200) with one valid signature of the sponsor, and audited as signed",
      "baseline",
    ),
    rowCheck(
      "G-02, the operation allow-list: a plain XLM payment, and a transaction with no upper time bound, are refused (HTTP 403, guard operation-allow-list)",
      "G-02",
    ),
    rowCheck(
      "G-01, proof of control: an inner transaction its account did not sign is refused (HTTP 403, guard proof-of-control)",
      "G-01",
    ),
    rowCheck(
      "G-03, the fee cap: a bid of 1,001 stroops per operation, over the cap of 1,000, is refused (HTTP 403, guard fee-cap)",
      "G-03",
    ),
    rowCheck(
      "G-04, the per-close budget: A's second fee bump is signed (400 of 500), its third refused (HTTP 403, guard per-close-budget)",
      "G-04",
    ),
    rowCheck(
      "G-05, the per-day budget: B and C are signed (800 of 1,000), D's 400 refused (HTTP 403, guard per-day-budget)",
      "G-05",
    ),
    rowCheck(
      "G-06, the kill switch: while its file exists GET /info says enabled false and POST /sign is refused (HTTP 503, SPONSOR_DISABLED); once it is deleted, enabled true",
      "G-06",
    ),
    check(
      "G-07, the audit log fails closed: with its disk image detached, a request no other guard refuses is refused (HTTP 403, guard audit-log) without a signature, its bid taken back, and the server says on standard error that the log could not be written; every earlier line is intact once the image is attached again",
      () => {
        const entries = rows("G-07");
        const stderr = auditFailureOnStderr();
        return {
          pass:
            entries.length === 2 &&
            entries.every((r) => r.asExpected) &&
            stderr !== null &&
            g07.unreadable === null &&
            g07.linesAfter === g07.linesBefore,
          observed: `${said(entries)}; on standard error ${stderr === null ? "no line about the audit log" : `\`${stderr}\``}; the log held ${g07.linesBefore} lines before the image was detached and ${g07.unreadable ?? g07.linesAfter} once it was attached again`,
        };
      },
    ),
    check(
      "Restart: the second run reads every line of the audit log back, and its window holds what the first run's held",
      () => {
        const entries = rows("restart");
        return {
          pass:
            entries.length === 1 &&
            entries[0].asExpected &&
            restart.readBack === restart.linesBefore &&
            restart.spentAtStart === restart.spentBefore,
          observed: `the start-up text: ${restart.readBack} earlier records read back (the log held ${restart.linesBefore}), ${restart.spentAtStart} stroops spent; before the restart ${restart.spentBefore}; ${said(entries)}`,
        };
      },
    ),
    rowCheck(
      "After the restart, the fee bump G-07 refused is signed (HTTP 200): it was refused only because its decision could not be recorded",
      "G-07, after",
    ),
    rowCheck(
      "CORS: a preflight from the allowed origin is answered with that origin, and Private Network Access; one from another origin is refused (HTTP 403)",
      "CORS",
    ),
    check(
      "The audit log holds exactly one line per decision, in the order of the requests, each naming the request's envelope; the G-07 refusal has none",
      () => {
        const expected = g.requests.flatMap((r) => (r.audit ?? []).map((a) => a.record));
        const same =
          unreadable === null &&
          lines.length === expected.length &&
          lines.every((record, i) => JSON.stringify(record) === JSON.stringify(expected[i]));
        const decisions = g.requests.filter(
          (r) => r.request.method === "POST" && r.row !== "G-07",
        ).length;
        return {
          pass: same && lines.length === decisions,
          observed:
            unreadable ??
            `${lines.length} lines (${lines.filter((r) => r.decision === "signed").length} signed, ${lines.filter((r) => r.decision === "refused").length} refused) for ${decisions} decisions recorded; ${same ? "each line is the one its request left" : "the lines do not match the requests"}`,
        };
      },
    ),
    check("No refused answer carries a signature", () => {
      const refused = g.requests.filter((r) => r.response.body?.error);
      const signed = refused.filter((r) => JSON.stringify(r.response.body).includes("signedXdr"));
      return {
        pass: refused.length > 0 && signed.length === 0,
        observed: `${refused.length} refusals, ${signed.length} with a signature`,
      };
    }),
    check(
      "Nothing reached the ledger: Horizon answers 404 for every fee-bump and inner hash of the requests",
      () => {
        const answers = g.horizon?.transactions ?? [];
        const found = answers.filter((a) => a.status !== 404);
        return {
          pass: answers.length > 0 && found.length === 0,
          observed: `${answers.length - found.length} of ${answers.length} hashes answer 404${found.length > 0 ? `; ${found.map((a) => `${a.what}: HTTP ${a.status}`).join(", ")}` : ""}`,
        };
      },
    ),
    check(
      "The sponsor and every account of the requests have no account on the ledger: Horizon answers 404 for each, so the sponsor signed without one",
      () => {
        const answers = g.horizon?.accounts ?? [];
        const found = answers.filter((a) => a.status !== 404);
        return {
          pass: answers.length === Object.keys(g.accounts).length + 1 && found.length === 0,
          observed: `${answers.length - found.length} of ${answers.length} accounts answer 404${found.length > 0 ? `; ${found.map((a) => `${a.label}: HTTP ${a.status}`).join(", ")}` : ""}`,
        };
      },
    ),
    serverStoppedCheck(),
  ];
}

/** A text with each URL in it as a code span, so that a summary never makes it a link. */
const urlsAsCode = (text) =>
  text.replace(/https?:\/\/[^\s`"]+/g, (url) => {
    const bare = url.replace(/[.,;:)]+$/, "");
    return `\`${bare}\`${url.slice(bare.length)}`;
  });

/** A count as the summaries print it: 1,000. */
const grouped = (value) => (typeof value === "number" ? value.toLocaleString("en-US") : `${value}`);

/** "What the reviewer should see" in the guards case, from the requests and their answers. */
function guardsSee() {
  const g = run.guards;
  const rows = (name) => g.requests.filter((r) => r.row === name);
  const posts = (name) => rows(name).filter((r) => r.request.method === "POST");
  const gets = (name) => rows(name).filter((r) => r.request.method === "GET");
  const no = (r) => (r ? `request ${r.n}` : "a request that was not sent");
  const No = (r) => (r ? `Request ${r.n}` : "A request that was not sent");
  const answer = (r) => {
    if (!r) return "no answer";
    const e = r.response.body?.error;
    const what = e
      ? `HTTP ${r.response.status} \`${e.code}\`${e.guard ? `, guard \`${e.guard}\`` : ""}`
      : `HTTP ${r.response.status}`;
    return r.asExpected ? what : `${what}, NOT as expected (${r.problems.join("; ")})`;
  };
  const said = (r) => {
    const message = r?.response.body?.error?.message;
    return message ? `"${urlsAsCode(message)}"` : "no message";
  };
  const line = (r) => {
    const a = r?.audit?.[0];
    return a ? `audit line ${a.line}, \`${a.record.decision}\`` : "no audit line";
  };
  const windowAt = (r) => grouped(r?.audit?.[0]?.record.spentInWindowStroops ?? "?");
  const body = (r) => r?.response.body ?? {};
  const [start] = rows("start");
  const [baseline] = rows("baseline");
  const [payment, noBound] = posts("G-02");
  const [unsigned] = posts("G-01");
  const [overCap] = posts("G-03");
  const [second, third] = posts("G-04");
  const [b, c, d] = posts("G-05");
  const [off, on] = gets("G-06");
  const [disabled] = posts("G-06");
  const [withheld] = posts("G-07");
  const [afterWithheld] = gets("G-07");
  const [restart] = rows("restart");
  const [again] = rows("G-07, after");
  const withheldOnStderr = auditFailureOnStderr();
  const [allowed, other] = rows("CORS");
  const servers = run.servers;
  const g07 = g.g07 ?? {};
  const r = g.restart ?? {};
  const l = body(start).limits ?? {};
  const signedBy = (entry) =>
    entry?.asExpected
      ? "signed: HTTP 200, the same fee bump back with one signature, the sponsor's, valid for its hash"
      : answer(entry);
  const hashes = g.horizon?.transactions ?? [];
  const accounts = g.horizon?.accounts ?? [];
  const preflightHeaders = (entry) =>
    [
      "access-control-allow-origin",
      "access-control-allow-methods",
      "access-control-allow-headers",
      "access-control-allow-private-network",
    ]
      .filter((name) => entry?.response.headers[name] !== undefined)
      .map((name) => `\`${name}: ${entry.response.headers[name]}\``)
      .join(", ");
  return [
    `\`dustin sponsor serve\` ran twice with the same flags, the throwaway sponsor's secret key in its environment alone (\`DUSTIN_SPONSOR_SECRET\`): first at \`${servers[0]?.url ?? "-"}\`, then, for the restart, at \`${servers[1]?.url ?? "-"}\`; SIGINT stopped each, and they exited ${servers.map((s) => s.entry.exit ?? s.entry.why).join(" and ")}. Their start-up text, one line per decision on standard error and their stops are in \`serve.txt\`. ${No(start)}, \`GET /info\`: ${answer(start)}, sponsor \`${body(start).sponsor}\`, enabled ${body(start).enabled}, ${grouped(body(start).spentInWindowStroops)} stroops spent, at most ${grouped(l.maxBaseFeeStroops)} stroops per operation, ${grouped(l.perCloseBudgetStroops)} per closing account and ${grouped(l.perDayBudgetStroops)} in all per ${grouped((l.windowSeconds ?? 0) / 3600)} hours.`,
    `The baseline, ${no(baseline)}: A's fee bump around the removal of a data entry, signed by A, fee 200 (a bid of 100 per operation), is ${signedBy(baseline)}; ${line(baseline)}, the window at ${windowAt(baseline)} stroops.`,
    `G-02, the operation allow-list: ${no(payment)}, P's plain payment of 1 XLM to Q, is refused with ${answer(payment)}: ${said(payment)} ${No(noBound)}, X's removal of a data entry with no upper time bound (maxTime 0), is refused with ${answer(noBound)}: ${said(noBound)} Each left one \`refused\` line in the audit log.`,
    `G-01, proof of control: ${no(unsigned)}, U's removal of a data entry that U did not sign, is refused with ${answer(unsigned)}: ${said(unsigned)}`,
    `G-03, the fee cap: ${no(overCap)} bids 1,001 stroops per operation (fee 2,002), over the cap of ${grouped(l.maxBaseFeeStroops)} that \`--max-base-fee\` set, and is refused with ${answer(overCap)}: ${said(overCap)}`,
    `G-04, the per-close budget of ${grouped(l.perCloseBudgetStroops)} stroops: ${no(second)}, A's second fee bump (sequence 2), is ${second?.asExpected ? "signed" : answer(second)} (A's bids at ${grouped(second?.audit?.[0]?.record.spentForAccountStroops ?? "?")}); ${no(third)}, its third (sequence 3), is refused with ${answer(third)}: ${said(third)}`,
    `G-05, the per-day budget of ${grouped(l.perDayBudgetStroops)} stroops: ${b && c ? `requests ${b.n} and ${c.n}` : `${no(b)} and ${no(c)}`}, B's and C's, are ${b?.asExpected && c?.asExpected ? "signed" : `${answer(b)} and ${answer(c)}`} (the window at ${windowAt(b)}, then ${windowAt(c)}); ${no(d)}, D's bid of 200 per operation (fee 400), within D's own ${grouped(l.perCloseBudgetStroops)}, is refused with ${answer(d)}: ${said(d)}`,
    `G-06, the kill switch: with the file \`sponsor-off\` created, ${no(off)}, \`GET /info\`, says enabled ${body(off).enabled} (${answer(off)}); ${no(disabled)}, E's fee bump, which no other guard refuses, is refused with ${answer(disabled)}: ${said(disabled)} It left one \`refused\` line. With the file deleted, ${no(on)} says enabled ${body(on).enabled} again, the window still at ${grouped(body(on).spentInWindowStroops)} stroops.`,
    `G-07, the audit log fails closed: the server writes its audit log to \`log/audit-log.jsonl\`, on a disk image the script attached at \`log/\`; with the server running, the script detached that image by force (\`hdiutil detach -force\`), as a disk that fails or is pulled, so the server's next write to its open log fails. ${No(withheld)}, E's same fee bump again, which every other guard lets through, is refused with ${answer(withheld)}: ${said(withheld)} The answer carries no signature, and the bid was taken back: ${no(afterWithheld)}, \`GET /info\`, still says ${grouped(body(afterWithheld).spentInWindowStroops)} stroops spent. No line could be written for it; ${withheldOnStderr === null ? "the server printed no line about it on standard error either" : `the server said so on standard error instead (\`serve.txt\`): \`${withheldOnStderr}\``}. Attached again, the log held its ${grouped(g07.linesBefore ?? "?")} earlier lines, ${g07.linesAfter === g07.linesBefore && g07.unreadable === null ? "intact" : `but now ${g07.unreadable ?? g07.linesAfter}`}. Making the file read-only (\`chmod 0444\`) would not cause this refusal: the server opens its log once, when it starts, and a file's mode is checked only when it is opened, so its writes to the open file go on.`,
    `The restart: the second run's start-up text says it read ${grouped(r.readBack ?? "?")} earlier records back from the audit log (the log held ${grouped(r.linesBefore ?? "?")}) and that ${grouped(r.spentAtStart ?? "?")} stroops were spent in the current window; ${no(restart)}, \`GET /info\`, says ${grouped(body(restart).spentInWindowStroops)}, the ${grouped(r.spentBefore ?? "?")} of ${no(afterWithheld)} before the restart (${answer(restart)}). The budgets outlive a restart through the audit log.`,
    `${No(again)}, E's same fee bump once more, now that the log can be written, is ${signedBy(again)}; ${line(again)}, the window at ${windowAt(again)} of ${grouped(l.perDayBudgetStroops)} stroops: G-07 refused it only because its decision could not be recorded.`,
    `CORS: ${no(allowed)}, the preflight a browser sends before \`POST /sign\` from the allowed origin \`${ALLOWED_ORIGIN}\`, is answered with ${answer(allowed)} and ${preflightHeaders(allowed) || "no CORS header"}; ${no(other)}, the same from \`${OTHER_ORIGIN}\`, is refused with ${answer(other)}: ${said(other)} Its answer carries no \`access-control-allow-origin\` header, so a browser keeps it from that page. Neither left an audit line: no request reached the policy.`,
    `Nothing reached the network: the script sent every envelope to the sponsor server alone, and Horizon answers 404 for ${hashes.filter((h) => h.status === 404).length} of the ${hashes.length} fee-bump and inner hashes of the requests, and for ${accounts.filter((a) => a.status === 404).length} of the ${accounts.length} accounts, the sponsor's included (\`requests.json\`, under \`horizon\`). Every request, its envelope as XDR, the answer and its audit lines are in \`requests.json\`; the server's audit log is \`audit-log.jsonl\`.`,
  ];
}

// 10. The summary and FAILED.md: public data only, no local path.

const cell = (text) => String(text).replaceAll("|", "\\|").replaceAll("\n", " ");
const linkAccount = (id) => `[${id}](${EXPLORER}/account/${id})`;
const linkTx = (hash) => `[${hash}](${EXPLORER}/tx/${hash})`;
const horizonAccount = (id) => `[Horizon](${HORIZON}/accounts/${id})`;
const passed = (result) =>
  `${result.checks.filter((c) => c.pass).length} of ${result.checks.length} checks passed`;

function ran(stepName) {
  const c = run.commands.find((x) => x.step === stepName);
  if (!c) return `${stepName}: did not run`;
  const mismatch = c.exit === c.expected ? "" : ` (this case expects ${c.expected})`;
  return `\`${c.command}\` exited ${c.exit ?? c.why}${mismatch}`;
}

function txList(transactions) {
  const all = run.report?.transactions ?? [];
  return (
    transactions
      .map((t) => {
        const n = all.indexOf(t) + 1;
        return `tx ${n} (${t.phase}, ${t.result}${t.ledger ? ` in ledger ${t.ledger}` : ""}) ${linkTx(t.hash)}`;
      })
      .join("; ") || "no transaction"
  );
}

/** The two lines the CLI prints around the wait (src/cli/commands/close.ts, event "wait"). */
function waitLines(text) {
  return text
    .split("\n")
    .filter((line) => /waiting for the sequence guard|the latest ledger is|^\s+waited\s/.test(line))
    .map((line) => line.trim());
}

function balanceLine(role, id, before, after) {
  const show = (s) => (s ? `${s.balance} XLM` : "missing (404)");
  let text = `${show(before)} -> ${show(after)}`;
  if (before?.balance && after?.balance) {
    text += ` (${signedXlm(toStroops(after.balance) - toStroops(before.balance))})`;
    text += `, num_sponsoring ${before.numSponsoring} -> ${after.numSponsoring}`;
  }
  const lines = new Map();
  for (const l of before?.trustlines ?? []) lines.set(l.asset, [l.balance, "none"]);
  for (const l of after?.trustlines ?? [])
    lines.set(l.asset, [lines.get(l.asset)?.[0] ?? "none", l.balance]);
  const moved = [...lines].filter(([, [a, b]]) => a !== b);
  if (moved.length > 0) {
    text += `; trustlines ${moved.map(([asset, [a, b]]) => `${asset.split(":")[0]} ${a} -> ${b}`).join(", ")}`;
  }
  return `- ${role} \`${id}\`: ${text}.`;
}

const FILES = [
  ["summary.md", "this page"],
  ["FAILED.md", "why the run did not meet its expectations, and at which step"],
  [
    "fixture-create.txt",
    "`dustin fixture create`: the command and its build log (public keys and hashes)",
  ],
  [
    "fixture-manifest.json",
    "the fixture's public manifest, as `dustin fixture create --json` printed it",
  ],
  ["fixture-verify.txt", "`dustin fixture verify` on that manifest, right after the build"],
  [
    "fixture-verification.json",
    'what it checked (`--snapshot`); for a messy fixture the checks with `"appendixB": true` are the SOW Appendix B preconditions',
  ],
  [
    "setup.json",
    "the transactions this script submitted before the plan, with envelopes and Horizon's records",
  ],
  ["plan.txt", "the dry-run `dustin plan`"],
  ["plan-json.txt", "the same command with `--json`: its standard error and exit code"],
  ["plan.json", "its standard output: the plan as JSON"],
  [
    "serve.txt",
    "`dustin sponsor serve`: the command, its start-up text, one line per decision on standard error, and its exit code once SIGINT stopped it",
  ],
  [
    "sponsor-info.txt",
    "`dustin sponsor info <url> --json`: the command, its standard error and its exit code",
  ],
  ["sponsor-info.json", "its standard output: what the server says about itself (`GET /info`)"],
  ["account-before.json", "Horizon's view of the account before the close"],
  [
    "transcript-export.txt",
    "`dustin close --export-unsigned bundle-unsigned.json`, with no secret in its environment: the plan, the bundle's transactions and how to sign them",
  ],
  [
    "bundle-unsigned.json",
    "the signing bundle it wrote: each transaction unsigned, with fee 0 and the bundle's upper time bound",
  ],
  [
    "transcript-sign.txt",
    "the Stellar CLI's version, then `stellar tx sign --network testnet` for each transaction of the bundle, the account's secret key in its environment only",
  ],
  [
    "bundle-signed.json",
    "`bundle-unsigned.json` with each transaction's signed envelope added as `signedXdr`; nothing else changed",
  ],
  ["transcript-refused.txt", "`dustin close --execute --yes` without `--partial`: the refusal"],
  ["transcript.txt", "the close that ran (`--report report.json`), with its receipt"],
  [
    "report.json",
    "the close report written by `--report`, with both envelopes of every transaction as XDR",
  ],
  [
    "transcript-resubmit.txt",
    "the same `dustin submit` again: it finds every transaction on the ledger by its inner hash and posts nothing",
  ],
  [
    "report-resubmit.json",
    "its bundle report: no fee bump posted, every transaction applied earlier",
  ],
  [
    "audit-log.jsonl",
    "the sponsor server's audit log: one JSON line per decision, on disk before each answer",
  ],
  [
    "requests.json",
    "every request this script sent to the server, in order: the envelope and its hashes, the request, the answer (status, headers, body) and the audit lines it left",
  ],
  ["account-after.json", "Horizon's answer for the account after the close: status and body"],
  [
    "balances.json",
    "XLM, num_sponsoring and trustlines of each role before and after, and the ledgers",
  ],
];

const runFailed = () =>
  run.stop !== null || run.failures.length > 0 || run.checks.some((c) => !c.pass);

function summary() {
  const c = CASES[caseName];
  const r = run.report;
  const failed = runFailed();
  let intro;
  let see;
  try {
    intro = c.intro();
  } catch {
    intro = `Case \`${caseName}\` (${c.purpose}).`;
  }
  try {
    see = c.see().map((line, i) => `${i + 1}. ${line}`);
  } catch (error) {
    see = [`Not available, since the run stopped early: ${errorText(error)}.`];
  }
  const onLedger = r?.transactions ?? [];
  const txRows = onLedger.map((t, i) => {
    const record = run.records.get(t.hash);
    const links = `[explorer](${EXPLORER}/tx/${t.hash}), [Horizon](${HORIZON}/transactions/${t.hash})`;
    if (!record) {
      const why =
        t.result === "applied" || t.result === "failed"
          ? "Horizon had no record when this run asked"
          : `not on the ledger (${t.result})`;
      return `| ${i + 1} | ${t.phase} | \`${t.hash}\` | ${t.result} | - | - | ${why} | - | - | ${links} |`;
    }
    return [
      "",
      i + 1,
      t.phase,
      `\`${t.hash}\``,
      t.result,
      record.ledger,
      record.fee_charged,
      record.fee_account === run.sponsor ? "yes (sponsor)" : `no (${record.fee_account})`,
      record.source_account === run.account ? "yes" : `no (${record.source_account})`,
      record.inner_transaction?.max_fee ?? "-",
      links,
      "",
    ]
      .join(" | ")
      .trim();
  });
  const setupRows = run.setup.map(
    (s) =>
      `| ${cell(s.purpose)} | \`${s.hash}\` | ${s.result} | ${s.ledger ?? "-"} | \`${s.feeAccount}\` | \`${s.source}\` | [explorer](${EXPLORER}/tx/${s.hash}), [Horizon](${HORIZON}/transactions/${s.hash}) |`,
  );
  const files = [
    ...filesOf(null, failed),
    ...onLedger
      .map((t, i) => [`tx-${i + 1}.json`, `Horizon's record of transaction ${i + 1}, ${t.hash}`])
      .filter(([name]) => staged(name)),
  ];
  return [
    `# ${c.title} ${NAME}`,
    "",
    intro,
    "",
    `Written by \`node scripts/evidence-cli.mjs ${caseName}\`. Public data only: public keys, hashes, envelopes and Horizon JSON. ${c.secretsNote?.() ?? "The secret keys reached `dustin close` through its environment only"}; every file here was scanned for secret seeds and for the fixture's secret keys before it was written.`,
    "",
    ...failedBanner(failed),
    "## What the reviewer should see",
    "",
    ...see,
    "",
    "## Run",
    "",
    "| Field | Value |",
    "|---|---|",
    `| Captured (UTC) | ${new Date().toISOString()} |`,
    `| Case | \`${caseName}\` (${c.purpose}) |`,
    `| Network passphrase | \`${PASSPHRASE}\` |`,
    `| Horizon | ${HORIZON} |`,
    `| Fixture | ${run.manifest?.id ?? "-"} (profile ${run.manifest?.profile ?? "-"}) |`,
    ...run.people.map(
      ([role, id]) => `| ${role} | ${linkAccount(id)} ([Horizon](${HORIZON}/accounts/${id})) |`,
    ),
    `| Ledgers | latest before the close ${run.ledgerBefore ?? "-"}; after it ${run.ledgerAfter ?? "-"} |`,
    `| Report status | ${r ? `${r.status}${r.message ? ` (${cell(r.message)})` : ""}` : "no report"} |`,
    `| Plan hash of the run | ${r ? `\`${r.planHash}\`` : "-"} |`,
    `| Merged XLM (from the merge result) | ${r?.recovery?.mergedXlm ?? "none: no merge applied"} |`,
    `| Fees paid by the account / by the sponsor | ${r ? `${r.recovery.feesPaidByAccount} / ${r.recovery.feesPaidBySponsorStroops} stroops` : "-"} |`,
    `| Horizon for the account afterwards | ${run.accountAfter ? `HTTP ${run.accountAfter.status}` : "not read"} |`,
    ...(c.runRows?.() ?? []),
    "",
    ...commandsSection(),
    ...(setupRows.length > 0
      ? [
          "## Setup transactions",
          "",
          "Submitted by this script before the plan, to give the fixture the state this case needs.",
          "",
          "| Purpose | Hash | Result | Ledger | Fee account | Source | Links |",
          "|---|---|---|---|---|---|---|",
          ...setupRows,
          "",
        ]
      : []),
    "## Transactions of the close",
    "",
    ...(txRows.length > 0
      ? [
          "| # | Phase | Hash | Result | Ledger | Fee charged (stroops) | Fee account is the sponsor | Source is the account | Inner max_fee | Links |",
          "|---|---|---|---|---|---|---|---|---|---|",
          ...txRows,
        ]
      : [r ? "None: the close submitted nothing." : "No report: see the transcripts."]),
    "",
    ...checksSection(),
    "## Balances",
    "",
    `Latest ledger before the close ${run.ledgerBefore ?? "-"}, after it ${run.ledgerAfter ?? "-"}.`,
    "",
    ...run.roles.map(([role, id], i) => balanceLine(role, id, run.before?.[i], run.after?.[i])),
    "",
    ...filesSection(files),
    "Explorer and Horizon links resolve only until the next testnet reset (scheduled for 2026-12-16), which deletes every account and transaction; the JSON, the XDR and the transcripts in this directory are the durable record.",
    "",
  ].join("\n");
}

const failedBanner = (failed) =>
  failed
    ? [
        "**This run did not meet its expectations: see `FAILED.md`. It is not evidence of the case.**",
        "",
      ]
    : [];

/** The files of the run that are staged, with this case's own words where it has them. */
function filesOf(names, failed) {
  const c = CASES[caseName];
  return FILES.filter(
    ([name]) =>
      (names === null || names.includes(name)) &&
      (name === "summary.md" || staged(name) || (name === "FAILED.md" && failed)),
  ).map(([name, what]) => [name, c.files?.[name] ?? what]);
}

function commandsSection() {
  const stellar = run.commands.some((x) => x.command.startsWith("stellar "));
  return [
    "## Commands",
    "",
    `Each \`dustin\` command ran as \`node dist/cli/main.js\` from this repository's build, shown here as \`dustin\`${stellar ? "; `stellar` is the Stellar CLI" : ""}. The third column names the secret keys a command had in its environment, never their values; no secret was ever on a command line.`,
    "",
    "| # | Command | Secrets in its environment | Expected exit | Exit | Output |",
    "|---|---|---|---|---|---|",
    ...run.commands.map(
      (x, i) =>
        `| ${i + 1} | \`${cell(x.command)}\` | ${cell(x.secrets ?? "none")} | ${x.expected} | ${x.exit ?? cell(x.why)} | \`${x.transcript}\`${x.stdoutFile ? `, \`${x.stdoutFile}\`` : ""} |`,
    ),
    "",
  ];
}

const checksSection = () => [
  "## Checks",
  "",
  ...(run.checks.length > 0
    ? [
        "| Result | Check | Observed |",
        "|---|---|---|",
        ...run.checks.map(
          (x) => `| ${x.pass ? "PASS" : "FAIL"} | ${cell(x.label)} | ${cell(x.observed)} |`,
        ),
      ]
    : ["None evaluated."]),
  "",
];

const filesSection = (files) => [
  "## Files",
  "",
  ...files.map(([name, what]) => `- \`${name}\`: ${what}.`),
  "",
];

/** One row of the guards case's request table. */
function requestRow(r) {
  const e = r.response.body?.error;
  const b = r.response.body ?? {};
  let answer;
  if (e) answer = `\`${e.code}\`${e.guard ? `, guard \`${e.guard}\`` : ""}`;
  else if (r.request.method === "POST") answer = "signed: one signature, the sponsor's";
  else if (r.request.method === "GET") {
    answer = `enabled ${b.enabled}, ${grouped(b.spentInWindowStroops)} stroops spent`;
  } else {
    const origin = r.response.headers["access-control-allow-origin"];
    answer = origin
      ? `allow-origin \`${origin}\`, private network ${r.response.headers["access-control-allow-private-network"] ?? "not allowed"}`
      : "no CORS header";
  }
  let audit = "-";
  if (r.request.method === "POST") {
    audit =
      r.audit === null
        ? "none: the log could not be written"
        : r.audit
            .map(
              (a) =>
                `${a.line}: ${a.record.decision}${a.record.guard ? `, \`${a.record.guard}\`` : ""}`,
            )
            .join("; ") || "none";
  }
  let what = cell(r.title);
  if (r.request.method === "OPTIONS") {
    what = `\`OPTIONS ${r.request.path}\`, a preflight from \`${r.request.headers.origin}\``;
  } else if (r.envelope) {
    what = `\`POST ${r.request.path}\`: ${cell(r.title)}`;
  }
  const feeBump = r.envelope ? `\`${r.envelope.feeBumpHash.slice(0, 12)}…\`` : "-";
  return `| ${r.n} | ${r.serverRun} | ${cell(r.row)} | ${what} | ${feeBump} | ${r.response.status} | ${answer} | ${audit} | ${r.asExpected ? "yes" : `NO: ${cell(r.problems.join("; "))}`} |`;
}

/** summary.md of the guards case: no fixture and no transaction, so its own layout. */
function guardsSummary() {
  const c = CASES.guards;
  const g = run.guards;
  const failed = runFailed();
  let see;
  try {
    see = c.see().map((line, i) => `${i + 1}. ${line}`);
  } catch (error) {
    see = [`Not available, since the run stopped early: ${errorText(error)}.`];
  }
  let lines = "not readable";
  try {
    const records = auditRecords("audit-log.jsonl");
    lines = `${records.length} lines (${records.filter((x) => x.decision === "signed").length} signed, ${records.filter((x) => x.decision !== "signed").length} refused)`;
  } catch {
    // Said as it is.
  }
  const hashes = g?.horizon?.transactions ?? [];
  const accounts = g?.horizon?.accounts ?? [];
  const statusOf = (account) => {
    const a = accounts.find((x) => x.account === account);
    return a ? `HTTP ${a.status}` : "not asked";
  };
  const requests = g?.requests ?? [];
  return [
    `# ${c.title} ${NAME}`,
    "",
    c.intro(),
    "",
    `Written by \`node scripts/evidence-cli.mjs ${caseName}\`. Public data only: public keys, hashes, envelopes and the server's answers. The throwaway sponsor's secret key reached only \`dustin sponsor serve\`, through its environment; the accounts' keys never left this script, which signed with them in memory. Every file here was scanned for secret seeds and for each of the run's secret keys before it was written.`,
    "",
    ...failedBanner(failed),
    "## What the reviewer should see",
    "",
    ...see,
    "",
    "## Run",
    "",
    "| Field | Value |",
    "|---|---|",
    `| Captured (UTC) | ${new Date().toISOString()} |`,
    `| Case | \`${caseName}\` (${c.purpose}) |`,
    `| Network passphrase | \`${PASSPHRASE}\` |`,
    `| Sponsor | \`${g?.sponsor ?? "-"}\`, a fresh key, never funded (Horizon: ${statusOf(g?.sponsor)}) |`,
    `| Server flags, both runs | \`${(g?.flags ?? []).join(" ")}\` |`,
    `| Server runs | ${(g?.servers ?? []).map((x) => `${x.run}${x.run === 2 ? " (the restart)" : ""}: \`${x.url}\``).join("; ") || "-"} |`,
    `| Audit log | \`log/audit-log.jsonl\`, on a 2 MiB HFS+ disk image the script made (\`hdiutil create\`) and attached at \`log/\` (\`hdiutil attach\`); copied here as \`audit-log.jsonl\`: ${lines} |`,
    `| Requests | ${requests.length}, ${requests.filter((r) => r.asExpected).length} as expected |`,
    `| Submitted to the network | nothing: Horizon answers 404 for ${hashes.filter((h) => h.status === 404).length} of the ${hashes.length} fee-bump and inner hashes of the requests |`,
    "",
    "## Accounts",
    "",
    "The closing accounts of the requests: fresh keys, never funded, with which the script signed in memory. Not linked: none of them has an account on the ledger.",
    "",
    "| Label | Account | Role | Horizon |",
    "|---|---|---|---|",
    ...Object.entries(g?.accounts ?? {}).map(
      ([label, a]) => `| ${label} | \`${a.account}\` | ${cell(a.role)} | ${statusOf(a.account)} |`,
    ),
    "",
    ...commandsSection(),
    "## Requests",
    "",
    "In the order sent, over HTTP to the server's loopback URL; `requests.json` holds each with its envelope as XDR, its hashes, the request's and the answer's headers, the answer's body and the audit lines it left. Fee bumps are named by the first 12 hex digits of their hash: none of these envelopes was ever on the ledger.",
    "",
    "| # | Server run | Guard | Request | Fee bump | HTTP | Answer | Audit line | As expected |",
    "|---|---|---|---|---|---|---|---|---|",
    ...requests.map(requestRow),
    "",
    ...checksSection(),
    ...filesSection(
      filesOf(["summary.md", "FAILED.md", "serve.txt", "requests.json", "audit-log.jsonl"], failed),
    ),
    "Nothing here was ever on the ledger, so the testnet reset scheduled for 2026-12-16 changes nothing of this record.",
    "",
  ].join("\n");
}

function failedNote() {
  const unmet = run.checks.filter((c) => !c.pass);
  return [
    `# FAILED: ${NAME}`,
    "",
    run.stop
      ? `The run stopped at the step "${run.stop.step}": ${run.stop.detail}.`
      : "Every command ran with the exit code this case expects, but the run is not complete.",
    "",
    ...(run.failures.length > 0
      ? [
          "What could not be recorded:",
          "",
          ...run.failures.map((f) => `- ${f.step}: ${f.detail}`),
          "",
        ]
      : []),
    ...(unmet.length > 0
      ? [
          "Expectations not met:",
          "",
          ...unmet.map((c) => `- ${c.label} (observed: ${c.observed})`),
          "",
        ]
      : []),
    CASES[caseName].offLedger
      ? `Nothing in this run was submitted to the network. Everything gathered is in this directory, the transcripts included. It is not evidence of the case: run \`node scripts/evidence-cli.mjs ${caseName}\` again.`
      : `Something in this run may have reached the ledger (${run.changed.join("; ")}), so the fixture ${run.manifest?.id} is not used again. Everything gathered is in this directory, the transcripts included. It is not evidence of the case: run \`node scripts/evidence-cli.mjs ${caseName}\` again, which builds a fresh fixture.`,
    "",
  ].join("\n");
}

// 11. Scan, then move the staged run into evidence/runs/.

/** Null when the run was moved in; otherwise the files that hold a secret (nothing was moved). */
function publish() {
  for (const entry of readdirSync(run.staging)) {
    const path = stagePath(entry);
    if (!lstatSync(path).isFile()) throw new Error(`the staged run holds ${entry}, not a file`);
    // Left only when one of the CLI's atomic --report writes failed half way; the report is whole.
    if (entry.endsWith(".tmp")) rmSync(path);
  }
  const hits = [];
  for (const entry of readdirSync(run.staging)) {
    const found = leaks(readFileSync(stagePath(entry), "utf8"));
    if (found.length > 0) hits.push(`${entry} holds ${found.join(" and ")}`);
  }
  if (hits.length > 0) return hits;
  if (existsSync(TARGET)) throw new Error(`${SHOWN} appeared meanwhile; it is never overwritten`);
  try {
    renameSync(run.staging, TARGET);
  } catch (error) {
    if (error.code !== "EXDEV") throw error;
    // The temporary directory is on another file system: copy it next to the target, then rename.
    const partial = join(RUNS, `.${NAME}.partial`);
    try {
      cpSync(run.staging, partial, { recursive: true, errorOnExist: true, force: false });
      renameSync(partial, TARGET);
    } finally {
      rmSync(partial, { recursive: true, force: true });
    }
  }
  chmodSync(TARGET, 0o755);
  return null;
}

async function finish() {
  const c = CASES[caseName];
  if (run.stop) log(scrub(`stopped at "${run.stop.step}": ${run.stop.detail}`));
  // A case that submits nothing is written once it ran to its end, its checks met or not.
  const complete = c.offLedger === true && run.stop === null;
  if (run.changed.length === 0 && !complete) {
    log("nothing was submitted, so nothing is written");
    return 1;
  }
  await gatherAfter();
  try {
    stageText("summary.md", c.summary ? c.summary() : summary());
  } catch (error) {
    run.failures.push({ step: "write summary.md", detail: errorText(error) });
    stageText(
      "summary.md",
      `# ${NAME}\n\nThe summary could not be written: ${errorText(error)}.\n`,
    );
  }
  const failed = runFailed();
  if (failed) stageText("FAILED.md", failedNote());
  const refused = publish();
  if (refused) {
    log(`refusing to write ${SHOWN}: ${refused.join("; ")}. Nothing was written.`);
    for (const name of ["transcript-refused.txt", "transcript.txt"]) showScrubbed(name);
    return 1;
  }
  for (const f of run.failures) log(scrub(`could not record ${f.step}: ${f.detail}`));
  for (const c of run.checks.filter((x) => !x.pass)) {
    log(scrub(`expectation not met: ${c.label} (${c.observed})`));
  }
  console.log(
    JSON.stringify(
      {
        dir: SHOWN,
        case: caseName,
        result: failed ? "FAILED (see FAILED.md)" : "ok",
        fixture: run.manifest?.id ?? null,
        account: run.account,
        commands: run.commands.map((c) => [c.command, c.expected, c.exit ?? c.why]),
        setup: run.setup.map((s) => [s.purpose, s.hash, s.result, s.ledger]),
        transactions: (run.report?.transactions ?? []).map((t) => [
          t.phase,
          t.hash,
          t.result,
          t.ledger,
        ]),
        accountAfter: run.accountAfter?.status ?? null,
        ...(run.guards
          ? {
              requests: run.guards.requests.map((r) => [
                r.n,
                r.row,
                `${r.request.method} ${r.request.path}`,
                r.response.status,
                r.response.body?.error?.code ?? null,
                r.response.body?.error?.guard ?? null,
                r.asExpected,
              ]),
            }
          : {}),
      },
      null,
      2,
    ),
  );
  return failed ? 1 : 0;
}

let exitCode = 1;
try {
  run.staging = mkdtempSync(join(tmpdir(), "dustin-evidence-"));
  log(`case ${caseName}, run ${SHOWN}; staged in ${run.staging} until it is complete`);
  try {
    await step("check that Horizon serves the testnet", () => verifyHorizonIsTestnet(HORIZON));
    await CASES[caseName].run();
  } catch (error) {
    run.stop =
      error instanceof StepFailure
        ? { step: error.step, detail: error.message }
        : { step: "an unexpected error", detail: error?.stack ?? String(error) };
  }
  exitCode = await finish();
} catch (error) {
  log(`unexpected error: ${scrub(error?.stack ?? String(error))}`);
} finally {
  await killServers();
  collectLogVolume(false);
  if (run.staging) rmSync(run.staging, { recursive: true, force: true });
}
process.exitCode = exitCode;
