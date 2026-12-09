import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseSigningBundle } from "../../bundle/check.js";
import { exportSigningBundle } from "../../bundle/export.js";
import {
  MAX_BUNDLE_VALID_FOR_SECONDS,
  MIN_BUNDLE_VALID_FOR_SECONDS,
  type BundleEvent,
  type BundleReport,
  type SigningBundle,
  type SigningBundleCheck,
} from "../../bundle/model.js";
import { checkSigningBundle, submitSigningBundle } from "../../bundle/submit.js";
import { verifyHorizonIsTestnet, type ResolvedConfig } from "../../config/network.js";
import { DustinError } from "../../errors/dustin-error.js";
import { horizonSubmitter } from "../../execute/submit.js";
import { SECONDS_PER_LEDGER } from "../../plan/guard.js";
import { DEFAULT_BUDGET_STROOPS } from "../../plan/fees.js";
import type { ClosePlan } from "../../plan/model.js";
import { planClose } from "../../plan/plan-close.js";
import { horizonJson } from "../../reader/horizon-json.js";
import { horizonReader } from "../../reader/ledger-reader.js";
import {
  renderBundleCheck,
  renderBundleExport,
  renderBundleReport,
} from "../../render/bundle-text.js";
import { renderPlan } from "../../render/plan-text.js";
import type { Signer } from "../../sponsor/signer.js";
import { jsonText, type Channel, type Failure } from "../channel.js";
import { ExitCode, exitCodeForBundleReport } from "../exit-codes.js";
import { connectRemoteSponsor, remoteFeeLimits, type RemoteFeeLimits } from "../remote-sponsor.js";
import { askSponsorSecret } from "../secrets.js";
import {
  InterruptedBeforeSigning,
  confirm,
  listed,
  notClosable,
  receiptFile,
  receiptLine,
  signalGuard,
  xlm,
  type CloseCommandOptions,
  type CloseContext,
  type HandledSignal,
  type ReceiptFile,
  type SignalGuard,
} from "./close.js";
import { checkAddresses, destinationOf, parseBaseFee } from "./plan.js";

/**
 * The signing bundle commands of the second Instaward (decision I2-08, story E6-S3):
 * `dustin close <G> --to <G> --export-unsigned <file>` writes the plan's transactions, unsigned,
 * for a signer elsewhere (a hardware wallet's tool, the Stellar Lab, the Stellar CLI), and
 * `dustin submit <file>` submits the signed bundle in a sponsor's fee bumps. Neither reads the
 * account's secret.
 */

const EXPORT_HEADING =
  "Dustin plan  (exported for signing elsewhere: nothing is signed or submitted)";

const json = (value: unknown) => jsonText(value, 2);

/** `--valid-for <seconds>`: a whole number from 60 to 86,400; undefined keeps the default hour. */
export function parseValidFor(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (
    !Number.isSafeInteger(n) ||
    n < MIN_BUNDLE_VALID_FOR_SECONDS ||
    n > MAX_BUNDLE_VALID_FOR_SECONDS
  ) {
    throw new DustinError(
      "CONFIG_INVALID",
      `--valid-for must be a whole number of seconds from ${MIN_BUNDLE_VALID_FOR_SECONDS} to ${MAX_BUNDLE_VALID_FOR_SECONDS} (24 hours); got "${value}".`,
      { stage: "config" },
    );
  }
  return n;
}

/** A refusal before anything was written: exit 3, the plan as the --json document. */
function refused(
  out: Channel,
  document: (value: unknown) => void,
  plan: ClosePlan,
  text: string,
  failure: Omit<Failure, "exitCode">,
): ExitCode {
  out.say(text);
  if (out.mode.json) out.fail({ ...failure, exitCode: ExitCode.NOTHING_EXECUTED });
  document(plan);
  return ExitCode.NOTHING_EXECUTED;
}

/**
 * `dustin close <G> --to <G> --export-unsigned <file>` (story E6-S3). No secret is read. Order:
 * local checks, the file (checked, its directory created; an earlier file there is kept aside on
 * the write, as for --report), the network check, a fresh plan shown, the refusals of
 * `close --execute` (nothing to run; a plan that cannot merge without --partial: exit 3), then the
 * bundle (`exportSigningBundle`: the transactions built at the account's next sequence numbers, one
 * time bound from the latest ledger's close time plus --valid-for) written atomically, its summary
 * and how to sign it elsewhere and submit it. With --json the bundle is the one document on
 * standard output, or the plan when it was refused.
 */
export async function closeExport(
  account: string,
  options: CloseCommandOptions & { exportUnsigned: string },
  ctx: CloseContext,
): Promise<ExitCode> {
  const { out } = ctx;
  const destination = destinationOf(options);
  checkAddresses(account, destination, options.sponsor);
  const baseFee = parseBaseFee(options.baseFee);
  const validFor = parseValidFor(options.validFor);
  const ignored = [
    ...(options.yes ? ["--yes"] : []),
    ...(options.report !== undefined ? ["--report"] : []),
  ];
  if (ignored.length > 0) {
    out.notice(
      `note: ${listed(ignored)} ${ignored.length === 1 ? "has" : "have"} no effect with --export-unsigned: nothing is signed or submitted.`,
    );
  }
  // Checked before anything is read, so a path that cannot be written costs no Horizon request.
  const file = receiptFile(options.exportUnsigned, ctx, "signing bundle", "--export-unsigned");
  let printed = false;
  const document = (value: unknown) => {
    if (!options.json || printed) return;
    printed = true;
    ctx.io.stdout(`${json(value)}\n`);
  };
  let plan: ClosePlan | null = null;
  try {
    const config = ctx.config();
    await verifyHorizonIsTestnet(config.horizonUrl, ctx.fetch, ctx.horizon ?? {});
    const reader = horizonReader(
      horizonJson(config.horizonUrl, {
        ...(ctx.fetch ? { fetch: ctx.fetch } : {}),
        ...ctx.horizon,
      }),
    );
    plan = await planClose(
      {
        account,
        destination,
        ...(options.sponsor !== undefined ? { feeSponsor: options.sponsor } : {}),
        ...(options.memo ? { memo: options.memo } : {}),
        ...(options.preferDestination ? { preferDestination: true } : {}),
        ...(baseFee !== undefined ? { baseFeeStroops: baseFee } : {}),
      },
      { config, reader },
    );
    out.say(renderPlan(plan, { heading: EXPORT_HEADING }));
    if (plan.transactions.length === 0) {
      return refused(
        out,
        document,
        plan,
        "\nNothing to export: the plan has no step to run (see the blockers above). Nothing was written.\n",
        {
          code: "NOTHING_TO_EXECUTE",
          message: "Nothing to export: the plan has no step to run. Nothing was written.",
          remedy: "Resolve the blockers of the plan, then run the command again.",
        },
      );
    }
    if (plan.status !== "closable" && options.partial !== true) {
      return refused(
        out,
        document,
        plan,
        notClosable(
          plan,
          "Not exported",
          "To export everything else, add --partial: the steps above are exported, the account is not merged.",
        ),
        {
          code: "PLAN_NOT_CLOSABLE",
          message: `Not exported: the plan cannot end in a merge (status ${plan.status.toUpperCase()}), so nothing was written.`,
          remedy:
            "Resolve the plan's unclosable items and blockers, or add --partial to export everything else; the account is not merged then.",
        },
      );
    }
    const bundle = await exportSigningBundle(plan, {
      ...(validFor !== undefined ? { validForSeconds: validFor } : {}),
      allowPartial: options.partial === true,
      config: {
        horizonUrl: config.horizonUrl,
        networkPassphrase: config.networkPassphrase,
        explorerBaseUrl: config.explorerBaseUrl,
      },
      reader,
    });
    file.write(bundle);
    if (!file.ok) {
      throw new DustinError(
        "CONFIG_INVALID",
        `The signing bundle could not be written to ${file.path} (see the warning above); nothing was exported.`,
        {
          stage: "config",
          remedy: "Choose a writable file path for --export-unsigned.",
          details: { path: file.path },
        },
      );
    }
    document(bundle);
    out.say(renderBundleExport(bundle, file.path));
    if (out.mode.json) out.notice(`signing bundle written to ${file.path}`, [file.path]);
    return ExitCode.OK;
  } catch (error) {
    if (plan) document(plan);
    throw error;
  }
}

export interface SubmitCommandOptions {
  sponsorUrl?: string;
  baseFee?: string;
  yes?: boolean;
  json?: boolean;
  report?: string;
}

/** An interruption of `dustin submit` before anything was submitted: exit 3. */
function interruptedBeforeSubmitting(name: HandledSignal): Failure {
  return {
    code: "INTERRUPTED",
    message: `The command was interrupted (${name}) before anything was submitted; nothing was signed or submitted.`,
    remedy:
      "Submit the bundle again when you are ready: Dustin checks it against the ledger again before anything is submitted.",
    exitCode: ExitCode.NOTHING_EXECUTED,
  };
}

/**
 * Reads the bundle file. It is never a `.env` file: its parse errors could quote what it holds.
 * A file that cannot be read is CONFIG_INVALID; one that is not a bundle, BUNDLE_INVALID.
 */
function readBundle(path: string): SigningBundle {
  const refuse = (detail: string) =>
    new DustinError("CONFIG_INVALID", `Cannot read the bundle file ${path}: ${detail}.`, {
      stage: "config",
      remedy:
        "Pass the file that dustin close --export-unsigned wrote, with the signed transactions added.",
      details: { path },
    });
  if (/^\.env(\..*)?$/i.test(basename(path))) throw refuse("it is a .env file");
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw refuse((error as NodeJS.ErrnoException).code ?? "unknown error");
  }
  return parseSigningBundle(text);
}

/** Who signs the fee bumps of a submission. */
interface SubmitSponsor {
  signer: Signer;
  key: string;
  /** How messages name it: the secret and where it came from, or the sponsor server. */
  via: string;
  /** The limits of a sponsor server, or null for a local secret. */
  limits: RemoteFeeLimits | null;
}

/**
 * `dustin submit <bundle>` (story E6-S3): the bundle a signer elsewhere completed, submitted in the
 * fee bumps of a sponsor, a sponsor server with --sponsor-url or else DUSTIN_SPONSOR_SECRET (the
 * environment, `.env`, or a hidden prompt in a terminal). The account's secret is never read.
 * Order: the file (BUNDLE_INVALID for anything that is not a bundle), the network check, the bundle
 * against the ledger (`checkSigningBundle`: what applied earlier, what is left; BUNDLE_STALE), the
 * sponsor when a transaction is left (the one the bundle names, if it names one: WRONG_SIGNER),
 * the summary, the typed confirmation (the last 4 characters of the destination) or --yes, then
 * `submitSigningBundle` with streamed progress, the --report copies and the receipt. A bundle the
 * ledger already has in full is checked, not confirmed, and needs no sponsor: no secret is read and
 * no sponsor server is asked (E6 review). Exit codes follow `exitCodeForBundleReport`; with --json the
 * report is the one document on standard output once the run started, and an error before it is an
 * `error` line only.
 */
export async function submitCommand(
  file: string,
  options: SubmitCommandOptions,
  ctx: CloseContext,
): Promise<ExitCode> {
  const { out } = ctx;
  let printed = false;
  const document = (value: unknown) => {
    if (!options.json || printed) return;
    printed = true;
    ctx.io.stdout(`${json(value)}\n`);
  };
  const guard = signalGuard(ctx, (name) => {
    ctx.out.notice(
      `${name} received again: exiting now with code 3; nothing was signed or submitted.`,
    );
    if (out.mode.json) out.fail(interruptedBeforeSubmitting(name));
    return ExitCode.NOTHING_EXECUTED;
  });
  try {
    return await submitGuarded(file, options, ctx, guard, document);
  } catch (error) {
    if (error instanceof InterruptedBeforeSigning) {
      out.fail(interruptedBeforeSubmitting(error.signal));
      return ExitCode.NOTHING_EXECUTED;
    }
    throw error;
  } finally {
    guard.dispose();
  }
}

async function submitSponsor(
  bundle: SigningBundle,
  options: SubmitCommandOptions,
  ctx: CloseContext,
  guard: SignalGuard,
  baseFee: number | undefined,
): Promise<SubmitSponsor> {
  if (options.sponsorUrl !== undefined) {
    const remote = await connectRemoteSponsor(options.sponsorUrl, ctx.sponsor);
    const largest = Math.max(...bundle.transactions.map((entry) => entry.operations.length));
    const key = remote.info.sponsor;
    if (bundle.feeSponsor !== null && bundle.feeSponsor !== key) {
      throw new DustinError(
        "WRONG_SIGNER",
        `The bundle names ${bundle.feeSponsor} as its fee sponsor, but the sponsor at ${remote.url} is ${key}.`,
        {
          stage: "config",
          remedy: `Submit with the sponsor the bundle names, or export a bundle with --sponsor ${key}.`,
        },
      );
    }
    return {
      signer: remote.signer,
      key,
      via: `signs through the sponsor server at ${remote.url}, under its policy`,
      limits: remoteFeeLimits(remote, baseFee, largest),
    };
  }
  const secret = options.json
    ? await askSponsorSecret(bundle.account, ctx.secrets, undefined, "dustin submit")
    : await guard.suspended(() =>
        askSponsorSecret(bundle.account, ctx.secrets, ctx.secretPrompt, "dustin submit"),
      );
  const key = secret.feeSponsor.publicKey();
  if (bundle.feeSponsor !== null && bundle.feeSponsor !== key) {
    throw new DustinError(
      "WRONG_SIGNER",
      `The bundle names ${bundle.feeSponsor} as its fee sponsor, but ${secret.sponsorSource} belongs to ${key}.`,
      {
        stage: "config",
        remedy: `Set DUSTIN_SPONSOR_SECRET to the secret key of ${bundle.feeSponsor}, or export a bundle with --sponsor ${key}.`,
      },
    );
  }
  return {
    signer: secret.feeSponsor,
    key,
    via: `signs with ${secret.sponsorSource}`,
    limits: null,
  };
}

async function submitGuarded(
  file: string,
  options: SubmitCommandOptions,
  ctx: CloseContext,
  guard: SignalGuard,
  document: (value: unknown) => void,
): Promise<ExitCode> {
  const { out } = ctx;
  const bundle = readBundle(file);
  const baseFee = parseBaseFee(options.baseFee);

  const config = ctx.config();
  await verifyHorizonIsTestnet(config.horizonUrl, ctx.fetch, ctx.horizon ?? {});
  guard.check();
  const reader = horizonReader(
    horizonJson(config.horizonUrl, { ...(ctx.fetch ? { fetch: ctx.fetch } : {}), ...ctx.horizon }),
  );
  const submitter = horizonSubmitter(config.horizonUrl, ctx.fetch ? { fetch: ctx.fetch } : {});
  const check = await checkSigningBundle(bundle, {
    config: libraryConfig(config),
    reader,
    submitter,
  });
  guard.check();
  // The sponsor comes after the check (E6 review): a bundle the ledger has in full is checked
  // again without one, so neither its secret nor its server has to be at hand.
  const sponsor =
    (check.next === null ? finishedSponsor(bundle, check) : null) ??
    (await submitSponsor(bundle, options, ctx, guard, baseFee));
  guard.check();
  const budgetStroops = sponsor.limits?.budgetStroops ?? DEFAULT_BUDGET_STROOPS;
  out.say(
    renderBundleCheck(bundle, check, file, { key: sponsor.key, via: sponsor.via, budgetStroops }),
  );

  if (check.next !== null && options.json && !options.yes) {
    // As for close --execute (review finding AA-10): machine mode never asks, and the --report
    // file is not touched before the run is confirmed.
    throw new DustinError(
      "CONFIRMATION_REQUIRED",
      "--json makes the run non-interactive, so the typed confirmation was not asked; nothing was submitted.",
      {
        stage: "config",
        remedy:
          "Add --yes to submit without the typed confirmation, or leave --json out to confirm in a terminal.",
      },
    );
  }
  const receipt = options.report !== undefined ? receiptFile(options.report, ctx) : null;
  if (check.next !== null) {
    if (options.yes) {
      out.say(
        "CONFIRMATION SKIPPED: --yes was given, so the typed confirmation was not asked. Submitting now.\n",
      );
      if (options.json) {
        out.notice(
          "CONFIRMATION SKIPPED: --yes was given, so the typed confirmation was not asked.",
        );
      }
    } else {
      await guard.suspended(() => confirm(bundle.destination, ctx.prompt, "submit"));
    }
    guard.check();
  }
  return runSubmission({
    bundle,
    finished: check.next === null,
    sponsor,
    baseFee,
    config,
    reader,
    submitter,
    options,
    ctx,
    guard,
    receipt,
    document,
  });
}

/**
 * The sponsor of a bundle the ledger has in full (E6 review): nothing is left to sign, so no secret
 * is read and no sponsor server is asked. It is the sponsor the bundle names, else the account that
 * paid for the last transaction found applied (Horizon's `fee_account`); null when neither is
 * known, and the sponsor is resolved as for a submission. Its signer signs nothing: should the run
 * find a transaction left after all (a Horizon behind the one that answered the check), it stops
 * with HORIZON_UNAVAILABLE before anything is signed or posted.
 */
function finishedSponsor(bundle: SigningBundle, check: SigningBundleCheck): SubmitSponsor | null {
  let key = bundle.feeSponsor;
  if (key === null) {
    for (const applied of check.appliedEarlier) {
      if (applied.feeAccount !== null && applied.feeAccount !== bundle.account) {
        key = applied.feeAccount;
      }
    }
  }
  if (key === null) return null;
  const sponsorKey = key;
  return {
    key: sponsorKey,
    via:
      bundle.feeSponsor !== null
        ? "the sponsor the bundle names; every transaction is on the ledger already, so nothing is signed and neither a sponsor secret nor a sponsor server is needed"
        : "paid for the transactions found on the ledger; every transaction is there already, so nothing is signed and neither a sponsor secret nor a sponsor server is needed",
    limits: null,
    signer: {
      publicKey: () => sponsorKey,
      sign: () => {
        throw new DustinError(
          "HORIZON_UNAVAILABLE",
          "Horizon had every transaction of the bundle on the ledger when it was checked, but answered later that one is left: it answers from an instance behind the ledger. Nothing was signed or submitted.",
          {
            stage: "submit",
            retryable: true,
            remedy:
              "Submit the same bundle again in a moment: transactions already applied are found by their hash and skipped.",
          },
        );
      },
    },
  };
}

/** The parts of the resolved configuration the library takes. */
const libraryConfig = (config: ResolvedConfig) => ({
  horizonUrl: config.horizonUrl,
  networkPassphrase: config.networkPassphrase,
  explorerBaseUrl: config.explorerBaseUrl,
});

interface Submission {
  bundle: SigningBundle;
  /** True when the check found every transaction on the ledger: nothing is submitted. */
  finished: boolean;
  sponsor: SubmitSponsor;
  baseFee: number | undefined;
  config: ResolvedConfig;
  reader: ReturnType<typeof horizonReader>;
  submitter: ReturnType<typeof horizonSubmitter>;
  options: SubmitCommandOptions;
  ctx: CloseContext;
  guard: SignalGuard;
  receipt: ReceiptFile | null;
  document: (value: unknown) => void;
}

/**
 * Runs `submitSigningBundle` with streamed progress, the --report copies and the receipt. The
 * first SIGINT or SIGTERM stops the run at its next safe point (its report says INTERRUPTED); a
 * second one saves the latest copy of the report and exits at once: 5 once a fee bump was posted,
 * 3 before (`forcedExit`).
 */
async function runSubmission(s: Submission): Promise<ExitCode> {
  const { bundle, sponsor, baseFee, config, options, ctx, guard, receipt, document } = s;
  const { out } = ctx;
  let latest: BundleReport | null = null;
  guard.executing({
    notice: (name) =>
      `${name} received: the submission stops at the next safe point. No new fee bump is posted; one already posted is settled or recorded as unknown, then the receipt is printed. Send it again to exit at once${receipt ? "; the latest copy of the report is saved first" : ""}.`,
    forced: (name) => forcedExit(out, receipt, latest, name, document),
  });
  out.say(
    s.finished
      ? `\nChecking the bundle of ${bundle.account} on testnet: every transaction is on the ledger already, so nothing is submitted.\n`
      : `\nSubmitting the bundle of ${bundle.account} on testnet.\nEvery fee is paid by the sponsor ${sponsor.key}; the account pays nothing.\n`,
  );
  const progress = bundleProgress(out, bundle, bundle.account);
  const report = await submitSigningBundle(bundle, sponsor.signer, {
    confirm: true,
    config: libraryConfig(config),
    reader: s.reader,
    submitter: s.submitter,
    // --base-fee is the first bid and, as for close --execute, the cap; a sponsor server's
    // limits bound the cap and the budget (story E6-S3).
    ...(sponsor.limits
      ? {
          budgetStroops: sponsor.limits.budgetStroops,
          maxBaseFeeStroops: sponsor.limits.maxBaseFeeStroops,
        }
      : baseFee !== undefined
        ? { maxBaseFeeStroops: baseFee }
        : {}),
    ...(baseFee !== undefined ? { baseFeeStroops: baseFee } : {}),
    ...(ctx.execute?.sleep ? { sleep: ctx.execute.sleep } : {}),
    signal: guard.signal,
    onEvent: (event) => {
      out.event(event);
      progress(event);
    },
    onReport: (copy) => {
      latest = copy;
      receipt?.write(copy);
    },
  });
  receipt?.write(report);
  const code = exitCodeForBundleReport(report);
  document(report);
  out.say(`\n${renderBundleReport(report, { explorerBaseUrl: config.explorerBaseUrl })}`);
  if (receipt) receiptLine(receipt, out);
  if (report.status === "closed" && code !== ExitCode.OK) {
    out.notice(
      "the merge was reported applied, but the account was not verified gone on Horizon; check it on the explorer and submit the same bundle again.",
    );
  }
  if (options.json && report.stop !== null && code !== ExitCode.OK) {
    out.fail({
      code: report.stop.code,
      message: report.stop.detail,
      remedy: report.stop.remedy,
      exitCode: code,
    });
  }
  return code;
}

/**
 * The second signal while a submission runs: the latest copy of the report, marked as not final,
 * goes to --report, a notice says what is true of it, and with --json the copy is the one document.
 * Exit 5 once a fee bump was posted, else 3.
 */
function forcedExit(
  out: Channel,
  receipt: ReceiptFile | null,
  latest: BundleReport | null,
  name: HandledSignal,
  document: (value: unknown) => void,
): ExitCode {
  const copy = latest ? structuredClone(latest) : null;
  if (copy) {
    copy.warnings.push(
      `A second ${name} made the CLI exit before the submission finished; this copy was saved while the run was in progress, so it is not the final report. Look up its pending hashes before submitting the bundle again.`,
    );
  }
  if (receipt && copy) receipt.write(copy);
  const posted = (copy?.transactions.length ?? 0) > 0;
  const code = posted ? ExitCode.STOPPED : ExitCode.NOTHING_EXECUTED;
  const file =
    receipt && copy
      ? receipt.ok
        ? ` The latest copy of this run's report is in ${receipt.path}; its status "running" says it is not final.`
        : ` The latest copy could not be written to ${receipt.path} (see the warning above).`
      : "";
  const message = posted
    ? `${name} received again: exiting now with code 5, before the submission finished.${file}`
    : `${name} received again: exiting now with code 3; no fee bump was posted.${file}`;
  const remedy = posted
    ? "Look up the hashes printed above, then submit the same bundle again: what applied is found by its inner hash and not submitted twice."
    : "Submit the same bundle again when you are ready.";
  out.notice(`${message} ${remedy}`, receipt ? [receipt.path] : []);
  if (out.mode.json) {
    out.fail({ code: "INTERRUPTED", message, remedy, exitCode: code });
    if (copy) document(copy);
  }
  return code;
}

/** The result codes of a `tx:failed` event's detail, as words. */
function failureCodes(detail: string): string {
  try {
    const c = JSON.parse(detail) as {
      transaction?: unknown;
      innerTransaction?: unknown;
      operations?: unknown;
    };
    const codes = [
      c.transaction,
      c.innerTransaction,
      ...(Array.isArray(c.operations) ? (c.operations as unknown[]) : []),
    ].filter((x): x is string => typeof x === "string" && x.length > 0);
    return codes.length > 0 ? codes.join(", ") : "no result codes";
  } catch {
    return detail;
  }
}

/** One block per bundle transaction, one line per state, as `close --execute` prints its run. */
function bundleProgress(out: Channel, bundle: SigningBundle, account: string) {
  const total = bundle.transactions.length;
  const label = (index: number) => `tx ${index + 1}/${total}`;
  const grouped = (n: number) => n.toLocaleString("en-US");
  return (event: BundleEvent) => {
    switch (event.type) {
      case "tx:applied-earlier":
        out.say(
          `\n${label(event.index)}  applied earlier, in ledger ${grouped(event.ledger)}: not submitted again\n        inner hash ${event.innerHash}\n`,
        );
        return;
      case "tx:building": {
        const entry = bundle.transactions[event.index];
        out.say(
          `\n${label(event.index)}  ${event.phase}  ${entry?.operations.length ?? event.opCount} operation${(entry?.operations.length ?? event.opCount) === 1 ? "" : "s"}, signed elsewhere, fee-bumped by the sponsor${(event.attempt ?? 1) > 1 ? `  (attempt ${event.attempt})` : ""}\n`,
        );
        return;
      }
      case "preflight":
        out.say(
          `\n${label(event.index)}  merge preflight ${event.ok ? "ok" : "FAILED"}: ${event.detail}\n`,
        );
        return;
      case "wait": {
        const seconds = Math.max(0, event.untilLedger - event.currentLedger) * SECONDS_PER_LEDGER;
        out.say(
          event.state === "start"
            ? `\n${label(event.index)}  waiting for the sequence guard: the merge can land from ledger ${grouped(event.untilLedger)}\n        the latest ledger is ${grouped(event.currentLedger)}, about ${seconds} s to go\n`
            : `        waited     ledger ${grouped(event.currentLedger)} has closed; the merge can land from ledger ${grouped(event.untilLedger)}\n`,
        );
        return;
      }
      case "tx:submitted":
        out.say(`        submitted  ${event.hash}\n        ${event.explorerUrl}\n`);
        return;
      case "tx:confirmed":
        out.say(
          `        confirmed  ledger ${grouped(event.ledger)}, fee charged to the sponsor ${xlm(event.feeChargedStroops)} (${grouped(event.feeChargedStroops)} stroops)\n`,
        );
        return;
      case "tx:failed":
        out.say(`        ${event.result.padEnd(9)}  ${failureCodes(event.detail)}\n`);
        return;
      case "verified":
        out.say(
          `\nVerifying    GET /accounts/${account} -> ${event.accountExists ? "200: the account still exists" : "404: the account no longer exists"}\n`,
        );
        return;
      default:
        return;
    }
  };
}
