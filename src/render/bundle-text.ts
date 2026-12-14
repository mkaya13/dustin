import { formatStroops } from "../amounts.js";
import { carriesMerge } from "../bundle/check.js";
import type { BundleReport, SigningBundle, SigningBundleCheck } from "../bundle/model.js";
import { DEFAULT_EXPLORER_BASE } from "../config/network.js";
import type { SubmittedTransaction } from "../execute/report.js";

/**
 * The text of the signing bundle commands (story E6-S3): what `dustin close --export-unsigned`
 * wrote and how to sign it elsewhere, what `dustin submit` is about to do, and its receipt. Plain
 * ASCII, full addresses and hashes, at most 120 columns except for URLs (docs/ux-design.md
 * section 4), as the plan and the close receipt.
 *
 * Signing elsewhere: the Stellar Lab's transaction signer (https://lab.stellar.org/transaction/sign)
 * signs a pasted envelope with a wallet extension, a hardware wallet or a key; the Stellar CLI signs
 * with `stellar tx sign [OPTIONS] [TX_XDR]` and `--sign-with-ledger`, `--sign-with-key <identity>`
 * or `--sign-with-lab`, and `stellar tx hash` prints an envelope's hash without signing it
 * (https://developers.stellar.org/docs/tools/cli/stellar-cli#stellar-tx-sign;
 * https://developers.stellar.org/docs/tools/cli/agent-cli/guides/build-and-submit-transactions#inspection-before-signing).
 */

const WIDTH = 120;

/** The Stellar Lab's transaction signer. */
export const LAB_SIGNER_URL = "https://lab.stellar.org/transaction/sign";

const grouped = (n: number) => n.toLocaleString("en-US");
const xlm = (stroops: number) => `${formatStroops(BigInt(stroops))} XLM`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Wraps `text` at 120 columns: the first line starts with `first`, the others with `indent`
 * spaces. A word longer than the room left (a URL, a hash) is never split.
 */
function wrap(text: string, indent: number, first: string): string[] {
  const lines: string[] = [];
  let line = first;
  let words = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const sep = /\s$/.test(line) || line === "" ? "" : " ";
    if (words > 0 && line.length + sep.length + word.length > WIDTH) {
      lines.push(line);
      line = " ".repeat(indent) + word;
    } else {
      line += sep + word;
    }
    words += 1;
  }
  if (words > 0) lines.push(line);
  return lines;
}

/** A labelled field: two spaces, the label padded to 13 columns, the value wrapped under itself. */
const field = (label: string, value: string) => wrap(value, 15, `  ${label.padEnd(13)}`);

/** `first` and `text` on one line, as they are, when it fits; otherwise wrapped under `indent`. */
const kept = (first: string, text: string, indent: number) =>
  first.length + text.length <= WIDTH ? [first + text] : wrap(text, indent, first);

/** A path as a shell word: as it is when that is safe, else in single quotes. */
export function shellWord(path: string): string {
  return /^[\w./@%+=:,-]+$/.test(path) ? path : `'${path.replace(/'/g, "'\\''")}'`;
}

/** "tx 2/3", the way every bundle text numbers a transaction. */
const txLabel = (index: number, total: number) => `tx ${index + 1}/${total}`;

/**
 * What `dustin close --export-unsigned` wrote, and how to sign it and submit it: the summary of
 * the bundle, one block per transaction with its hash, then the signers and the submit commands.
 */
export function renderBundleExport(bundle: SigningBundle, file: string): string {
  const total = bundle.transactions.length;
  const word = shellWord(file);
  const lines = [
    "",
    ...wrap(
      `Signing bundle written to ${file}: ${plural(total, "unsigned transaction", "unsigned transactions")}. Nothing was signed or submitted.`,
      0,
      "",
    ),
    ...field("account", `${bundle.account} (signs every transaction)`),
    ...field("destination", bundle.destination),
    ...field(
      "sponsor",
      bundle.feeSponsor ??
        "any: no --sponsor was given, so the sponsor that submits the bundle pays every fee",
    ),
    ...(bundle.memo !== null ? field("memo", JSON.stringify(bundle.memo)) : []),
    ...field(
      "valid until",
      `${bundle.validUntil} by the ledger's clock: submit before then; no transaction of the bundle can apply after it`,
    ),
    "",
  ];
  for (const entry of bundle.transactions) {
    lines.push(
      ...kept(
        `  ${txLabel(entry.index, total)}  `,
        `${entry.phase}  ${plural(entry.operations.length, "operation", "operations")}  sequence ${entry.sequence}${carriesMerge(entry) ? "  the merge, which cannot be undone" : ""}`,
        8,
      ),
      `        hash  ${entry.hash}`,
    );
  }
  lines.push(
    "",
    "Sign each transaction with the key of the account being closed, on the testnet, and put the signed",
    'envelope (base64 XDR) in the same transaction\'s "signedXdr" in the file; change nothing else.',
    ...wrap(
      `${LAB_SIGNER_URL}: choose the testnet, paste the transaction's "xdr", sign it with a wallet extension, a hardware wallet or a key, and copy the signed XDR.`,
      16,
      "  Stellar Lab   ",
    ),
    "  Stellar CLI   stellar tx sign --network testnet --sign-with-ledger <xdr>",
    "                (or --sign-with-key <identity>; never type a secret key on a command line)",
    "                stellar tx hash --network testnet <xdr> prints the hash to compare with the one above",
    "",
    "Then submit the bundle; a fee sponsor wraps each transaction in a fee bump and pays every fee.",
    "With a sponsor server (dustin sponsor serve):",
    `  dustin submit ${word} --sponsor-url <url>`,
    "With DUSTIN_SPONSOR_SECRET (from the environment, .env or a hidden prompt):",
    `  dustin submit ${word}`,
    "Dustin never needs the account's secret key for a bundle.",
    "",
  );
  return lines.join("\n");
}

/** Who pays the fee bumps of a submission, as `dustin submit` names it. */
export interface BundleSponsorView {
  /** The sponsor's account. */
  key: string;
  /** Where its signatures come from, as a phrase: "signs with the secret key in ...". */
  via: string;
  /** The most the run may bid in all, in stroops. */
  budgetStroops: number;
}

/**
 * What `dustin submit` found and is about to do, before the typed confirmation: the bundle, the
 * transactions the ledger already has, the ones to submit, and the sponsor that pays.
 */
export function renderBundleCheck(
  bundle: SigningBundle,
  check: SigningBundleCheck,
  file: string,
  sponsor: BundleSponsorView,
): string {
  const total = bundle.transactions.length;
  const applied = new Map(check.appliedEarlier.map((a) => [a.index, a]));
  const left = check.next === null ? 0 : total - check.next;
  const merge = bundle.transactions.findIndex((entry) => carriesMerge(entry));
  const lines = [
    "Dustin signing bundle  (checked against the ledger: nothing is submitted before you confirm)",
    "",
    ...field("file", file),
    ...field("account", bundle.account),
    ...field("destination", bundle.destination),
    ...field("sponsor", sponsor.key),
    ...wrap(sponsor.via, 15, " ".repeat(15)),
    ...(bundle.memo !== null ? field("memo", JSON.stringify(bundle.memo)) : []),
    ...field(
      "valid until",
      check.secondsLeft > 0
        ? `${bundle.validUntil} by the ledger's clock, ${grouped(check.secondsLeft)} s after ledger ${grouped(check.ledger.sequence)} closed`
        : `${bundle.validUntil} by the ledger's clock, which has passed`,
    ),
    "",
  ];
  for (const entry of bundle.transactions) {
    const earlier = applied.get(entry.index);
    const state = earlier
      ? `applied earlier, in ledger ${grouped(earlier.ledger)}`
      : check.next !== null && entry.index >= check.next
        ? "to submit"
        : "not submitted";
    lines.push(
      ...kept(
        `  ${txLabel(entry.index, total)}  `,
        `${entry.phase}  ${plural(entry.operations.length, "operation", "operations")}  ${state}${carriesMerge(entry) ? ", the merge" : ""}`,
        8,
      ),
      `        hash  ${entry.hash}`,
    );
  }
  lines.push("");
  if (left === 0) {
    lines.push(
      "Every transaction of the bundle is on the ledger already: nothing is submitted; the account is checked.",
      "",
    );
    return lines.join("\n");
  }
  lines.push(
    `You are about to submit ${plural(left, "transaction", "transactions")} of this bundle on testnet, each in a fee bump.`,
    ...(merge >= 0 && !applied.has(merge)
      ? field(
          "destination",
          `${bundle.destination} receives the account's XLM through the merge in tx ${merge + 1}, which cannot be undone`,
        )
      : field("merge", "none: the bundle has no merge, so the account stays open")),
    ...field(
      "sponsor",
      `${sponsor.key} pays every fee, at most ${xlm(sponsor.budgetStroops)} in all; the account pays nothing`,
    ),
    "",
  );
  return lines.join("\n");
}

function headline(report: BundleReport): string {
  const posted = report.transactions.length;
  switch (report.status) {
    case "closed":
      return report.verification?.accountExists === false
        ? "CLOSED: the bundle's merge applied and the account no longer exists"
        : "CLOSED: the merge applied, but the account was not verified gone";
    case "partial":
      return "PARTIAL: every transaction of the bundle applied; it has no merge, so the account still exists";
    case "aborted":
      return "ABORTED: nothing was submitted";
    case "running":
      return "RUNNING: this copy was saved while the run was in progress; it is not the final report";
    case "failed":
      return `FAILED: the run stopped after ${plural(posted, "fee bump", "fee bumps")} posted`;
    default:
      return String(report.status).toUpperCase();
  }
}

const OUTCOME: Record<string, string> = {
  applied: "applied",
  failed: "failed on the ledger (the sponsor paid the fee)",
  rejected: "rejected before inclusion (nothing was charged)",
  unknown: "unknown: its fate was not settled; look the hash up before submitting again",
  pending: "pending: the outcome was not known when the run stopped; look the hash up",
};

function codesOf(tx: Pick<SubmittedTransaction, "resultCodes">): string | null {
  const c = tx.resultCodes;
  if (!c) return null;
  const codes = [c.transaction, c.innerTransaction, ...(c.operations ?? [])].filter(
    (x): x is string => typeof x === "string" && x.length > 0,
  );
  return codes.length > 0 ? codes.join(", ") : null;
}

export interface RenderBundleReportOptions {
  /** Explorer base for the account link; default StellarExpert testnet. */
  explorerBaseUrl?: string;
}

/**
 * The receipt of `dustin submit`: the status in words, the transactions the ledger had before this
 * run, every fee bump this run posted with both hashes and its explorer link, what the sponsor paid,
 * the final check and, when the run stopped, why and what to do next. The same data is the
 * `--json` output.
 */
export function renderBundleReport(
  report: BundleReport,
  options: RenderBundleReportOptions = {},
): string {
  const explorer = options.explorerBaseUrl ?? DEFAULT_EXPLORER_BASE;
  const total = report.bundle.innerHashes.length;
  const lines = [
    "Dustin bundle receipt",
    ...field("status", headline(report)),
    ...field("account", report.account),
    `               ${explorer}/account/${report.account}`,
    ...field("destination", report.destination),
    ...field(
      "fees",
      `${xlm(report.recovery.feesPaidBySponsorStroops)} (${grouped(report.recovery.feesPaidBySponsorStroops)} stroops) paid by the sponsor ${report.feeSponsor} in this run; the account paid nothing`,
    ),
    ...(report.recovery.mergedXlm !== null
      ? field("merged", `${report.recovery.mergedXlm} XLM to the destination`)
      : []),
  ];
  if (report.appliedEarlier.length > 0) {
    lines.push("", "Applied before this run (found by their inner hash, not submitted again):");
    for (const a of report.appliedEarlier) {
      lines.push(
        `  ${txLabel(a.index, total)}  ${a.phase}  ledger ${grouped(a.ledger)}`,
        `        inner hash  ${a.innerHash}`,
        ...(a.hash !== null ? [`        outer hash  ${a.hash}`] : []),
        `        ${a.explorerUrl}`,
      );
    }
  }
  if (report.transactions.length > 0) {
    lines.push("", "Submitted in this run:");
    for (const tx of report.transactions) {
      const head = [
        `  ${txLabel(tx.index, total)}`,
        tx.phase,
        tx.attempt > 1 ? `attempt ${tx.attempt}` : "",
        OUTCOME[tx.result] ?? String(tx.result),
        tx.ledger !== null ? `ledger ${grouped(tx.ledger)}` : "",
        tx.feeChargedStroops !== null
          ? `fee ${xlm(tx.feeChargedStroops)} (${grouped(tx.feeChargedStroops)} stroops)`
          : "",
      ]
        .filter(Boolean)
        .join("  ");
      lines.push(...kept("  ", head.trimStart(), 8));
      lines.push(`        outer hash  ${tx.hash}`, `        inner hash  ${tx.innerHash}`);
      lines.push(`        ${tx.explorerUrl}`);
      const codes = codesOf(tx);
      if (codes) lines.push(...wrap(codes, 20, "        result      "));
      if (tx.explanation) lines.push(...wrap(tx.explanation, 20, "        meaning     "));
      if (tx.rebuiltBecause) lines.push(...wrap(tx.rebuiltBecause, 20, "        rebuilt     "));
    }
  }
  lines.push("");
  if (report.verification) {
    const v = report.verification;
    lines.push(
      ...field(
        "verified",
        `GET /accounts/${report.account} -> ${v.horizonStatus}: ${v.accountExists ? "the account still exists" : "the account no longer exists"} (ledger ${grouped(v.ledger)}, ${v.checkedAt})`,
      ),
    );
  }
  if (report.stop) {
    const stop = report.stop;
    lines.push(...field("stopped", `${stop.code}: ${stop.detail}`));
    if (stop.notSubmitted && stop.notSubmitted.length > 0) {
      lines.push(
        ...field(
          "not sent",
          stop.notSubmitted.map((i) => txLabel(i, total)).join(", ") +
            ": not submitted because of the stop",
        ),
      );
    }
    lines.push(...field("next", stop.remedy));
  } else if (report.status === "closed" && report.verification?.accountExists === false) {
    lines.push(...field("next", "nothing: the account is closed"));
  }
  for (const warning of report.warnings) lines.push(...field("warning", warning));
  lines.push("");
  return lines.join("\n");
}
