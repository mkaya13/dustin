import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";

/**
 * The evidence of a live close from the page (story E6-S6), written only with DUSTIN_EVIDENCE=1
 * beside DUSTIN_TESTNET=1: one directory evidence/runs/<UTC stamp>-<label>/ per close, in the
 * layout of evidence/runs/README.md (summary.md, the report, Horizon's record of every transaction,
 * the account's 404). Before anything is written, every file is scanned as the other writers scan
 * (evidence/runs/README.md, "No secrets"), with secretScan() below; one hit and nothing is written.
 */

export const WRITE_EVIDENCE = process.env.DUSTIN_EVIDENCE === "1";
export const HORIZON = "https://horizon-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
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

/** True when a text holds a secret: see secretScan(). */
export type SecretScan = (text: string) => boolean;

/** The forms of one of the run's own keys that the scan looks for. */
interface KeyForms {
  /** Compared as they are: base64 and the raw bytes. */
  exact: string[];
  /** Compared in lower case, so that every letter case matches: the StrKey and hex. */
  anyCase: string[];
  /** The seed's 32 bytes as decimal numbers between commas, as JSON writes a byte array. */
  byteList: RegExp;
}

function keyForms(secret: string): KeyForms {
  const keypair = Keypair.fromSecret(secret);
  const seed = Buffer.from(keypair.rawSecretKey());
  // NaCl's 64-byte secret key (tweetnacl, libsodium): the seed followed by the public key.
  const nacl = Buffer.concat([seed, Buffer.from(keypair.rawPublicKey())]);
  const base64 = (bytes: Buffer): string[] => {
    const padded = bytes.toString("base64");
    return [padded, padded.replace(/=+$/, ""), bytes.toString("base64url")];
  };
  return {
    exact: [...base64(seed), ...base64(nacl), seed.toString("latin1")],
    anyCase: [secret, seed.toString("hex"), nacl.toString("hex")].map((form) => form.toLowerCase()),
    byteList: new RegExp(`(?<![0-9])${[...seed].join("\\s*,\\s*")}(?![0-9])`),
  };
}

/**
 * The scan of writeRun(), as a predicate that is true when a text holds a secret; the live test
 * (web/e2e/live.spec.ts) also runs it on the page's text before each screenshot. The SDK is the
 * built one (`npm run build` at the root), as for the fixture builder.
 *
 * What it sees:
 * - a secret seed in its StrKey form, by either rule of containsSecretSeed, through the SDK's
 *   exported redact() as scripts/evidence-cli.mjs does (a standalone seed-shaped string, or a
 *   checksum-valid seed glued to other characters): so a key the test never held, such as the demo
 *   sponsor's in the page's worker, is caught too, but in that form only;
 * - each of `secrets`, the keys the test holds, in more forms: its StrKey in any letter case; its
 *   32-byte seed as hex in any letter case, as base64 with or without its padding, as base64url, as
 *   the raw bytes (a binary file is scanned as latin1 text, one character per byte) and as the list
 *   of its decimal bytes that JSON writes for a byte array (`[1,2,...]`, with or without spaces or
 *   line breaks after the commas); and NaCl's 64-byte secret key, the seed followed by the public
 *   key, as hex in any letter case, as base64 with or without its padding and as base64url.
 *
 * What it cannot see: a key the test never held, in any form but its StrKey; a key inside a larger
 * encoded or compressed blob (the base64 of a structure that holds it, the zlib stream of a PNG),
 * in another encoding (base32 of the raw bytes, a mnemonic) or encrypted; and pixels: a screenshot
 * that shows a key passes this scan, so the page's text is scanned before the screenshot is taken.
 */
export async function secretScan(secrets: readonly string[]): Promise<SecretScan> {
  const { redact } = await import("../../../dist/index.js");
  const keys = secrets.map(keyForms);
  return (text) => {
    if (redact(text) !== text) return true;
    const lower = text.toLowerCase();
    return keys.some(
      (key) =>
        key.exact.some((form) => text.includes(form)) ||
        key.anyCase.some((form) => lower.includes(form)) ||
        key.byteList.test(text),
    );
  };
}

/**
 * Scans the files, then writes them to evidence/runs/<stamp>-<label>/ and returns that path from
 * the repository's root. Throws, writing nothing, when a file holds a secret (secretScan()).
 */
export async function writeRun(
  label: string,
  files: readonly EvidenceFile[],
  secrets: readonly string[],
  now: Date = new Date(),
): Promise<string> {
  if (!LABEL.test(label)) throw new Error(`The label ${label} cannot name a run directory.`);
  const holdsSecret = await secretScan(secrets);
  for (const file of files) {
    const text = typeof file.content === "string" ? file.content : file.content.toString("latin1");
    if (holdsSecret(text)) {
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
