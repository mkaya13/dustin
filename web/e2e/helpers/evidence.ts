import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";

/**
 * The evidence of a live close from the page (story E6-S6), written only with DUSTIN_EVIDENCE=1
 * beside DUSTIN_TESTNET=1: one directory evidence/runs/<UTC stamp>-<label>/ per close, in the
 * layout of evidence/runs/README.md (summary.md, the report, Horizon's record of every transaction,
 * the account's 404). Before anything is written, every file is scanned: no secret seed (the CI
 * rule, an S and 55 base32 characters standing alone) and none of the run's own secrets as StrKey,
 * raw hex or raw base64; one hit and nothing is written.
 */

export const WRITE_EVIDENCE = process.env.DUSTIN_EVIDENCE === "1";
export const HORIZON = "https://horizon-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
// The CI rule (.github/workflows/ci.yml): an S and 55 base32 characters, bounded on both sides.
const SEED = /(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])/;
const LABEL = /^[a-z0-9][a-z0-9-]*$/;

export interface EvidenceFile {
  name: string;
  content: string | Buffer;
}

/** `20261205T101500Z`: the UTC time to the second, as the other run directories are named. */
export function runStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/[-:]/g, "");
}

/** The repository's commit, short, for the summary; "unknown" outside a git checkout. */
export function commitOf(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: REPO, encoding: "utf8" })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

function secretForms(secret: string): string[] {
  const raw = Buffer.from(StrKey.decodeEd25519SecretSeed(secret));
  return [secret, raw.toString("hex"), raw.toString("base64")];
}

/**
 * Scans the files, then writes them to evidence/runs/<stamp>-<label>/ and returns that path from
 * the repository's root. Throws, writing nothing, when a file holds a secret.
 */
export function writeRun(
  label: string,
  files: readonly EvidenceFile[],
  secrets: readonly string[],
  now: Date = new Date(),
): string {
  if (!LABEL.test(label)) throw new Error(`The label ${label} cannot name a run directory.`);
  const forms = secrets.flatMap(secretForms);
  for (const file of files) {
    const text = typeof file.content === "string" ? file.content : file.content.toString("latin1");
    if (SEED.test(text) || forms.some((form) => text.includes(form))) {
      throw new Error(`${file.name} holds a secret; nothing of the run was written.`);
    }
  }
  const dir = join(REPO, "evidence", "runs", `${runStamp(now)}-${label}`);
  if (existsSync(dir)) throw new Error(`${relative(REPO, dir)} exists already.`);
  mkdirSync(dir, { recursive: true });
  for (const file of files) writeFileSync(join(dir, file.name), file.content);
  return relative(REPO, dir);
}

/** Horizon's answer for a path, with its status; the body is JSON, or null when it is not. */
export async function horizonGet(path: string): Promise<{ status: number; body: unknown }> {
  const answer = await fetch(`${HORIZON}${path}`);
  const text = await answer.text();
  try {
    return { status: answer.status, body: JSON.parse(text) as unknown };
  } catch {
    return { status: answer.status, body: null };
  }
}

export const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** A markdown link to an account on the explorer and on Horizon. */
export function accountLinks(account: string): string {
  return `[explorer](${EXPLORER}/account/${account}), [Horizon](${HORIZON}/accounts/${account})`;
}

/** A markdown link to a transaction on the explorer and on Horizon. */
export function transactionLinks(hash: string): string {
  return `[explorer](${EXPLORER}/tx/${hash}), [Horizon](${HORIZON}/transactions/${hash})`;
}
