import {
  closeSync,
  fstatSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { formatStroops } from "../../amounts.js";
import { TESTNET_PASSPHRASE } from "../../config/network.js";
import { DustinError } from "../../errors/dustin-error.js";
import { redact } from "../../errors/redact.js";
import type { SponsorAuditRecord, SponsorInfo, SponsorLimits } from "../../sponsor/protocol.js";
import {
  auditRecordProblem,
  resolveSponsorLimits,
  type SponsorLimitNames,
} from "../../sponsor/service.js";
import { jsonText, textOf, type Channel } from "../channel.js";
import { ExitCode } from "../exit-codes.js";
import { sponsorServiceFactory, sponsorTransport, type SponsorDeps } from "../remote-sponsor.js";
import { askSponsorSecret, type SecretPrompt, type SecretSources } from "../secrets.js";
import { isLoopbackName, startSponsorServer } from "../sponsor-server.js";
import type { HandledSignal, SignalSource } from "./close.js";
import type { CommandContext } from "./fixture.js";

/**
 * `dustin sponsor serve` and `dustin sponsor info` (story E6-S3; decisions I2-03 to I2-05,
 * docs/sponsor-policy.md): the policy-guarded sponsor of story E6-S2 behind the HTTP protocol, with
 * its key from DUSTIN_SPONSOR_SECRET, and a look at a running sponsor.
 */

export interface SponsorCommandContext extends CommandContext {
  out: Channel;
  /** DUSTIN_SPONSOR_SECRET: the environment, then `.env` in the working directory. */
  secrets: SecretSources;
  /** The hidden prompt for a secret neither holds. */
  secretPrompt?: SecretPrompt;
  /** SIGINT and SIGTERM: the first stops the server cleanly, a second exits at once. */
  signals?: SignalSource;
  exit?: (code: number) => void;
  sponsor?: SponsorDeps;
}

export interface ServeOptions {
  host: string;
  port: string;
  allowOrigin: string[];
  allowRemote?: boolean;
  auditLog?: string;
  killSwitchFile?: string;
  maxBaseFee?: string;
  maxFeePerTx?: string;
  perCloseBudget?: string;
  perDayBudget?: string;
}

const grouped = (n: number) => n.toLocaleString("en-US");
const stroops = (n: number) => `${grouped(n)} stroops (${formatStroops(BigInt(n))} XLM)`;

function invalid(message: string, remedy: string): DustinError {
  return new DustinError("CONFIG_INVALID", message, { stage: "config", remedy });
}

/** `--port`: a whole number from 0 (any free port) to 65535. */
export function parsePort(value: string): number {
  const n = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(n) || n > 65_535) {
    throw invalid(
      `--port must be a whole number from 0 to 65535; got "${value}".`,
      "Pass a free port, such as 8787, or 0 for any free port.",
    );
  }
  return n;
}

/** An `--allow-origin` value: an exact origin, scheme, host and optional port, nothing else. */
export function parseOrigin(value: string): string {
  let origin: string | null = null;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") origin = url.origin;
  } catch {
    origin = null;
  }
  if (origin !== value) {
    throw invalid(
      `--allow-origin takes an exact origin, such as https://dustin-pebk.onrender.com: a scheme, a host and an optional port, with no path, no trailing slash and no wildcard; got "${value}".`,
      origin !== null
        ? `Pass --allow-origin ${origin}.`
        : "Pass the origin of the page, as the browser's address bar shows it without its path.",
    );
  }
  return origin;
}

/** A limit flag: a positive whole number of stroops. */
function parseStroops(flag: string, value: string): number {
  const n = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw invalid(
      `${flag} must be a positive whole number of stroops; got "${value}".`,
      `Leave ${flag} out for its default (docs/sponsor-policy.md).`,
    );
  }
  return n;
}

/** The flag of each limit, as the messages of `resolveSponsorLimits` name it. */
const LIMIT_FLAGS: SponsorLimitNames = {
  maxBaseFeeStroops: "--max-base-fee",
  maxFeePerTransactionStroops: "--max-fee-per-tx",
  perCloseBudgetStroops: "--per-close-budget",
  perDayBudgetStroops: "--per-day-budget",
  windowSeconds: "windowSeconds",
};

/**
 * The limits the flags override, checked against each other and the defaults here, with the flags'
 * names, before the secret is asked for (`resolveSponsorLimits`; the service checks them again).
 */
export function limitsOf(options: ServeOptions): Partial<SponsorLimits> {
  const overrides: Partial<SponsorLimits> = {
    ...(options.maxBaseFee !== undefined
      ? { maxBaseFeeStroops: parseStroops("--max-base-fee", options.maxBaseFee) }
      : {}),
    ...(options.maxFeePerTx !== undefined
      ? { maxFeePerTransactionStroops: parseStroops("--max-fee-per-tx", options.maxFeePerTx) }
      : {}),
    ...(options.perCloseBudget !== undefined
      ? { perCloseBudgetStroops: parseStroops("--per-close-budget", options.perCloseBudget) }
      : {}),
    ...(options.perDayBudget !== undefined
      ? { perDayBudgetStroops: parseStroops("--per-day-budget", options.perDayBudget) }
      : {}),
  };
  resolveSponsorLimits(overrides, LIMIT_FLAGS);
  return overrides;
}

/** True when both paths exist and are the same file (links followed). */
function sameFile(a: string, b: string): boolean {
  const x = statSync(a, { throwIfNoEntry: false });
  const y = statSync(b, { throwIfNoEntry: false });
  return x !== undefined && y !== undefined && x.dev === y.dev && x.ino === y.ino;
}

/**
 * Reads an audit log back (docs/sponsor-policy.md, "The audit log"): one JSON record per line, as
 * the service writes it (`auditRecordProblem`). A missing file is an empty log. Any other line stops
 * the start (CONFIG_INVALID, naming the line): it may be a signature whose bid still counts, so it
 * is never skipped. Blank lines are skipped.
 */
export function readAuditLog(path: string): SponsorAuditRecord[] {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "unknown error";
    if (code === "ENOENT") return [];
    throw new DustinError("CONFIG_INVALID", `Cannot read the audit log ${path} (${code}).`, {
      stage: "config",
      remedy: "Fix the file's permissions, or pass another --audit-log.",
      details: { path },
    });
  }
  const records: SponsorAuditRecord[] = [];
  text.split("\n").forEach((line, i) => {
    if (line.trim() === "") return;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      value = undefined;
    }
    const problem = auditRecordProblem(value);
    if (problem !== null) {
      throw new DustinError(
        "CONFIG_INVALID",
        `Line ${i + 1} of the audit log ${path} ${problem}, so the sponsor cannot tell what it already spent; it does not start.`,
        {
          stage: "config",
          remedy:
            "Restore the line as the sponsor wrote it, from a copy of the log; a damaged line must be fixed, not dropped, or its bid would leave the budget.",
          details: { path },
        },
      );
    }
    records.push(value as SponsorAuditRecord);
  });
  return records;
}

/**
 * Whether the kill switch file is on (G-06): on while anything is at `path`. Only a path with
 * nothing there (ENOENT) is off. Any other error of the check (a directory it may not read, a path
 * through a file, a loop of links) throws, and the service counts a kill switch that throws as on,
 * so a switch that cannot be checked fails closed (`existsSync` would read it as off).
 */
export function killSwitchOn(path: string): boolean {
  try {
    statSync(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** The audit log a running server appends to: one line per decision, on disk before the answer. */
export interface AuditLog {
  path: string;
  append(record: SponsorAuditRecord): void;
  close(): void;
}

/**
 * The file operations of an audit log, each on its open file descriptor (node:fs by default); a
 * test replaces one to make a write come up short or fail.
 */
export interface AuditLogFs {
  /** Writes `length` bytes of `bytes` from `offset`; returns how many it wrote (`writeSync`). */
  write: (fd: number, bytes: Uint8Array, offset: number, length: number) => number;
  /** Flushes the file to the disk (`fsyncSync`). */
  fsync: (fd: number) => void;
  /** The file's size in bytes (`fstatSync`). */
  size: (fd: number) => number;
  /** Cuts the file to `length` bytes (`ftruncateSync`). */
  truncate: (fd: number, length: number) => void;
}

const NODE_AUDIT_LOG_FS: AuditLogFs = {
  write: (fd, bytes, offset, length) => writeSync(fd, bytes, offset, length),
  fsync: (fd) => fsyncSync(fd),
  size: (fd) => fstatSync(fd).size,
  truncate: (fd, length) => ftruncateSync(fd, length),
};

/**
 * Writes every byte of `bytes`: a write that comes up short is continued from where it stopped, and
 * a write of no byte throws, since it would never finish.
 */
function writeWhole(fs: AuditLogFs, fd: number, bytes: Uint8Array): void {
  let written = 0;
  while (written < bytes.length) {
    const n = fs.write(fd, bytes, written, bytes.length - written);
    if (!Number.isSafeInteger(n) || n <= 0) {
      throw new Error(`the write stopped after ${written} of ${bytes.length} bytes`);
    }
    written += n;
  }
}

const auditRefusal = (path: string, detail: string) =>
  invalid(`Cannot use the audit log ${path}: ${detail}.`, "Pass another file to --audit-log.");

/**
 * The checks of an audit log path, those of a --report file: never a `.env` file, never the
 * working directory's `.env`, never a directory.
 */
function checkAuditPath(path: string, secrets: SecretSources): void {
  if (path.trim() === "") throw auditRefusal(path, "the path is empty");
  if (/^\.env(\..*)?$/i.test(basename(path))) throw auditRefusal(path, "it is a .env file");
  if (secrets.cwd !== undefined && sameFile(path, join(secrets.cwd, ".env"))) {
    throw auditRefusal(path, "it is the working directory's .env file");
  }
  if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) {
    throw auditRefusal(path, "it is a directory");
  }
}

/**
 * Opens the audit log for appending; its directory is created. Each record is written whole and
 * flushed to the disk (fsync) before the service answers, so a signature handed out is always on
 * disk: a write that comes up short is continued until every byte of the record is written. A write
 * of no byte, or one that fails, and a flush that fails throw once the file is cut back to its size
 * before the record, so the log keeps no part of a record; should the cut fail too, the next record
 * starts a line of its own all the same. The service then refuses the request (guard `audit-log`:
 * it fails closed). `fs` replaces node:fs operations, for tests.
 */
export function openAuditLog(path: string, fs: Partial<AuditLogFs> = {}): AuditLog {
  const io: AuditLogFs = { ...NODE_AUDIT_LOG_FS, ...fs };
  let fd: number;
  try {
    mkdirSync(dirname(path), { recursive: true });
    fd = openSync(path, "a", 0o644);
  } catch (error) {
    throw auditRefusal(path, (error as NodeJS.ErrnoException).code ?? "unknown error");
  }
  // A last line without its line break (an edit by hand) is closed before the next record.
  const text = readFileSync(path, "utf8");
  if (text.length > 0 && !text.endsWith("\n")) {
    try {
      writeWhole(io, fd, Buffer.from("\n"));
    } catch (error) {
      closeSync(fd);
      throw auditRefusal(path, (error as NodeJS.ErrnoException).code ?? textOf(error));
    }
  }
  // True while the log may end in part of a record it could not cut back: the next record then
  // starts on a new line, and a start-up refuses the part left rather than skip it.
  let partial = false;
  return {
    path,
    append(record) {
      const bytes = Buffer.from(`${partial ? "\n" : ""}${JSON.stringify(record)}\n`, "utf8");
      const before = io.size(fd);
      try {
        writeWhole(io, fd, bytes);
        io.fsync(fd);
        partial = false;
      } catch (error) {
        try {
          io.truncate(fd, before);
        } catch {
          // Best effort: the request is refused either way.
          partial = true;
        }
        throw error;
      }
    },
    close() {
      try {
        closeSync(fd);
      } catch {
        // Already closed: nothing to do.
      }
    },
  };
}

/** Who a record is about, as the server's log names it. */
function whoOf(record: SponsorAuditRecord): string {
  return record.account !== null
    ? `${record.account} seq ${record.sequence ?? "?"}`
    : "a request that is not a fee bump";
}

/** One line of the server's log for a decision of the service; public data only. */
export function decisionLine(record: SponsorAuditRecord): string {
  const who = whoOf(record);
  if (record.decision === "signed") {
    return `${record.at} signed   ${who}, fee ${grouped(record.feeStroops ?? 0)} stroops, fee bump ${record.feeBumpHash ?? "?"}; window: ${grouped(record.spentForAccountStroops)} stroops for the account, ${grouped(record.spentInWindowStroops)} in all`;
  }
  return `${record.at} refused  ${who}, ${record.guard ?? record.code ?? "refused"}: ${record.reason ?? "no reason given"}`;
}

/**
 * The line of the server's log for a decision its audit log could not write (G-07): the service
 * then withholds the signature, or answers its refusal as the guard `audit-log`, and the client sees
 * only that refusal, so the operator learns it here. Public data only, as `decisionLine`.
 */
export function auditFailureLine(record: SponsorAuditRecord, path: string, error: unknown): string {
  const head = `${record.at} refused  ${whoOf(record)}, audit-log: the audit log ${path} could not be written (${textOf(error)})`;
  if (record.decision === "signed") return `${head}, so the signature was withheld`;
  return `${head}; the request was refused anyway (${record.guard ?? record.code ?? "refused"}: ${record.reason ?? "no reason given"})`;
}

/**
 * `dustin sponsor serve` (story E6-S3). Order: the flags (a non-loopback --host needs
 * --allow-remote; exact origins only; limits as positive whole numbers), DUSTIN_SPONSOR_SECRET (the
 * environment, `.env`, or a hidden prompt in a terminal; never the account's), the audit log read
 * back and opened for appending, the service (`createSponsorService`: the testnet only, the limits,
 * the kill switch file, the audit hook, the earlier records), then the HTTP server. It prints where
 * it listens, the sponsor, the limits and how to use it, then one line per decision on standard
 * error, and runs until SIGINT or SIGTERM: the first stops it cleanly (requests in flight finish),
 * a second exits at once. Exits 0 when stopped.
 */
export async function sponsorServe(
  options: ServeOptions,
  ctx: SponsorCommandContext,
): Promise<ExitCode> {
  const { out } = ctx;
  const host = options.host;
  const port = parsePort(options.port);
  const loopback = isLoopbackName(host);
  if (!loopback && !options.allowRemote) {
    throw invalid(
      `--host ${host} would let other machines reach the sponsor, and spend its budgets; it listens on loopback only unless --allow-remote is given.`,
      "Leave --host out (127.0.0.1), or add --allow-remote if other machines must reach it.",
    );
  }
  const origins = options.allowOrigin.map(parseOrigin);
  const limits = limitsOf(options);
  const config = ctx.config();
  // The log is read back before the secret is asked for: a damaged log stops the start first.
  if (options.auditLog !== undefined) checkAuditPath(options.auditLog, ctx.secrets);
  const earlier = options.auditLog !== undefined ? readAuditLog(options.auditLog) : [];
  const secret = await askSponsorSecret(null, ctx.secrets, ctx.secretPrompt, "sponsor serve");
  const log =
    options.auditLog !== undefined ? openAuditLog(options.auditLog, ctx.sponsor?.auditLogFs) : null;
  const killFile = options.killSwitchFile;
  const signals = signalWaiter(ctx);
  const stderrLine = (line: string) => ctx.io.stderr(`${redact(`dustin sponsor: ${line}`)}\n`);
  // The last error of the kill switch check, said once on standard error until the check works.
  const kill = { error: null as string | null };
  const killSwitch = (file: string) => (): boolean => {
    try {
      const on = killSwitchOn(file);
      kill.error = null;
      return on;
    } catch (error) {
      const text = textOf(error);
      if (text !== kill.error) {
        kill.error = text;
        stderrLine(
          `the kill switch file ${file} cannot be checked (${text}), which counts as on: every request is refused (SPONSOR_DISABLED) until it can be checked`,
        );
      }
      throw error;
    }
  };
  let server: Awaited<ReturnType<typeof startSponsorServer>> | null = null;
  try {
    const service = sponsorServiceFactory(ctx.sponsor)({
      signer: secret.feeSponsor,
      networkPassphrase: config.networkPassphrase,
      limits,
      ...(killFile !== undefined ? { killSwitch: killSwitch(killFile) } : {}),
      audit: (record) => {
        if (log) {
          try {
            log.append(record);
          } catch (error) {
            // G-07 fails closed: the service refuses with the guard audit-log, and the client's
            // 403 says no more, so the operator reads why here.
            try {
              stderrLine(auditFailureLine(record, log.path, error));
            } catch {
              // Standard error is gone too; the refusal stands with the log's own error.
            }
            throw error;
          }
        }
        stderrLine(decisionLine(record));
      },
      restore: earlier,
    });
    const info = await service.info();
    server = await startSponsorServer({
      service,
      host,
      port,
      allowedOrigins: origins,
      loopbackOnly: loopback,
      log: stderrLine,
    });
    if (!loopback) {
      out.notice(
        `warning: the sponsor listens on ${host}, so other machines can reach it: anyone who reaches it can have it pay for closes of their own accounts, within its budgets.`,
      );
    }
    out.say(
      startupText(server.url, info, {
        source: secret.sponsorSource,
        origins,
        auditLog: log?.path ?? null,
        earlier: earlier.length,
        killFile: killFile ?? null,
        killUnchecked: kill.error !== null,
      }),
    );
    const name = await signals.first;
    out.notice(
      `${name} received: the sponsor server stops; requests in flight finish first. Send it again to exit at once.`,
    );
    await server.close();
    server = null;
    out.say("Sponsor server stopped.\n");
    return ExitCode.OK;
  } finally {
    if (server) await server.close();
    log?.close();
    signals.dispose();
  }
}

/** The budgets' rolling window in words: "per 24 hours" for the default, else in seconds. */
function windowText(seconds: number): string {
  return seconds === 86_400 ? "per 24 hours" : `per ${grouped(seconds)} seconds`;
}

/**
 * SIGINT and SIGTERM while the server runs (https://nodejs.org/api/process.html#signal-events):
 * `first` resolves with the first one; a second one exits at once with code 0 (each decision is on
 * disk before its answer, so nothing is lost). Without a signal source `first` never resolves: the
 * server runs until the process ends.
 */
function signalWaiter(ctx: SponsorCommandContext): {
  first: Promise<HandledSignal>;
  dispose(): void;
} {
  let count = 0;
  let resolveFirst: (name: HandledSignal) => void = () => undefined;
  const first = new Promise<HandledSignal>((resolve) => {
    resolveFirst = resolve;
  });
  const on = (name: HandledSignal) => {
    count += 1;
    if (count === 1) resolveFirst(name);
    else ctx.exit?.(ExitCode.OK);
  };
  const handlers: Record<HandledSignal, () => void> = {
    SIGINT: () => on("SIGINT"),
    SIGTERM: () => on("SIGTERM"),
  };
  for (const name of ["SIGINT", "SIGTERM"] as const) ctx.signals?.on(name, handlers[name]);
  return {
    first,
    dispose() {
      for (const name of ["SIGINT", "SIGTERM"] as const) ctx.signals?.off(name, handlers[name]);
    },
  };
}

function startupText(
  url: string,
  info: SponsorInfo,
  facts: {
    source: string;
    origins: readonly string[];
    auditLog: string | null;
    earlier: number;
    killFile: string | null;
    /** The kill switch file could not be checked at start, which counts as on. */
    killUnchecked: boolean;
  },
): string {
  const l = info.limits;
  const window = windowText(l.windowSeconds);
  const lines = [
    "Dustin sponsor server  (testnet only; Ctrl-C stops it)",
    `  listening    ${url}   GET /info, POST /sign`,
    `  sponsor      ${info.sponsor}`,
    `               ${facts.source}; the key never leaves this process`,
    `  limits       at most ${grouped(l.maxBaseFeeStroops)} stroops per operation and ${stroops(l.maxFeePerTransactionStroops)} per fee bump`,
    `               ${stroops(l.perCloseBudgetStroops)} per closing account, ${stroops(l.perDayBudgetStroops)} in all, ${window}`,
    `  spent        ${grouped(info.spentInWindowStroops)} stroops in the current window`,
    facts.origins.length > 0
      ? `  pages        ${facts.origins.join(", ")}`
      : "  pages        none: no browser page may use it (add --allow-origin <origin>)",
    facts.auditLog !== null
      ? `  audit log    ${facts.auditLog} (${grouped(facts.earlier)} earlier ${facts.earlier === 1 ? "record" : "records"} read back)`
      : "  audit log    none: decisions are printed here only, and the budgets start from zero at every restart (add --audit-log <file>)",
    facts.killFile !== null
      ? `  kill switch  ${facts.killFile}: while this file exists every request is refused (SPONSOR_DISABLED)${info.enabled ? "" : facts.killUnchecked ? "; it cannot be checked now, which counts as on, so the sponsor is OFF" : "; it exists now, so the sponsor is OFF"}`
      : "  kill switch  none (add --kill-switch-file <file>; then creating that file switches the sponsor off)",
    `  signs        ${info.allowedOperations.join(", ")}`,
    "",
    "Use it from this machine:",
    `  dustin close <account> --to <destination> --execute --sponsor-url ${url}`,
    `  dustin submit <bundle> --sponsor-url ${url}`,
    "Each decision is printed on standard error, one line each.",
    "",
  ];
  return lines.join("\n");
}

/**
 * `dustin sponsor info <url>`: what the sponsor at `url` says about itself (`GET /info`), read
 * only. With --json the info is the one document on standard output. A sponsor that cannot be
 * reached or does not speak the protocol is SPONSOR_UNREACHABLE (exit 3).
 */
export async function sponsorInfo(
  url: string,
  options: { json?: boolean },
  ctx: SponsorCommandContext,
): Promise<ExitCode> {
  const info = await sponsorTransport(url, ctx.sponsor).info();
  if (options.json) {
    ctx.io.stdout(`${jsonText(info, 2)}\n`);
    return ExitCode.OK;
  }
  const l = info.limits;
  const testnet = info.networkPassphrase === TESTNET_PASSPHRASE;
  const left = Math.max(0, l.perDayBudgetStroops - info.spentInWindowStroops);
  const lines = [
    `Sponsor at ${url}`,
    `  sponsor      ${info.sponsor}`,
    `  network      ${info.networkPassphrase}${testnet ? " (testnet)" : " (NOT the testnet: Dustin refuses this sponsor)"}`,
    `  enabled      ${info.enabled ? "yes" : "NO: its kill switch is on, so it refuses every request"}`,
    `  protocol     ${info.protocol}`,
    `  limits       at most ${grouped(l.maxBaseFeeStroops)} stroops per operation and ${stroops(l.maxFeePerTransactionStroops)} per fee bump`,
    `               ${stroops(l.perCloseBudgetStroops)} per closing account, ${stroops(l.perDayBudgetStroops)} in all, ${windowText(l.windowSeconds)}`,
    `  spent        ${stroops(info.spentInWindowStroops)} in the current window; ${stroops(left)} left in all`,
    `  signs        ${info.allowedOperations.join(", ")}`,
    "",
    "Use it with:",
    `  dustin close <account> --to <destination> --execute --sponsor-url ${url}`,
    `  dustin submit <bundle> --sponsor-url ${url}`,
    "",
  ];
  ctx.out.say(lines.join("\n"));
  return ExitCode.OK;
}
