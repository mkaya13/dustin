import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { runStamp, secretScan, writeRun } from "../e2e/helpers/evidence";

// The scan of the live page runs (web/e2e/helpers/evidence.ts): every file of a run gets it before
// anything is written, and the page's text before each screenshot (web/e2e/live.spec.ts). It runs
// the built SDK's redact(), so the root is built first, as for every test here.

const REPO = fileURLToPath(new URL("../../", import.meta.url));

const held = Keypair.random();
const seed = Buffer.from(held.rawSecretKey());
const nacl = Buffer.concat([seed, Buffer.from(held.rawPublicKey())]);
const unpadded = (base64: string) => base64.replace(/=+$/, "");
/** A form inside other text, as a file would hold it. */
const inside = (form: string) => `{\n  "note": "before ${form} after"\n}\n`;

describe("secretScan", () => {
  it("finds every form of a key the test holds", async () => {
    const holdsSecret = await secretScan([held.secret()]);
    const forms: Record<string, string> = {
      StrKey: held.secret(),
      "StrKey in lower case": held.secret().toLowerCase(),
      hex: seed.toString("hex"),
      "hex in upper case": seed.toString("hex").toUpperCase(),
      base64: seed.toString("base64"),
      "base64 without padding": unpadded(seed.toString("base64")),
      base64url: seed.toString("base64url"),
      "NaCl secret key, hex": nacl.toString("hex"),
      "NaCl secret key, hex in upper case": nacl.toString("hex").toUpperCase(),
      "NaCl secret key, base64": nacl.toString("base64"),
      "NaCl secret key, base64 without padding": unpadded(nacl.toString("base64")),
      "NaCl secret key, base64url": nacl.toString("base64url"),
      "bytes as JSON": JSON.stringify([...seed]),
      "bytes with spaces": `[${[...seed].join(", ")}]`,
      "bytes one per line": JSON.stringify([...seed], null, 2),
      "a Buffer as JSON": JSON.stringify(seed),
      "NaCl secret key, bytes as JSON": JSON.stringify([...nacl]),
    };
    for (const [name, form] of Object.entries(forms)) {
      expect(holdsSecret(inside(form)), name).toBe(true);
    }
  });

  it("finds the raw seed inside binary content, read as latin1 like a screenshot", async () => {
    const holdsSecret = await secretScan([held.secret()]);
    const file = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), seed, nacl]);
    expect(holdsSecret(file.toString("latin1"))).toBe(true);
    expect(holdsSecret(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]).toString("latin1"))).toBe(
      false,
    );
  });

  it("finds a key it never held in its StrKey form only, through redact()", async () => {
    const holdsSecret = await secretScan([held.secret()]);
    const other = Keypair.random();
    expect(holdsSecret(inside(other.secret()))).toBe(true);
    expect(holdsSecret(`GLUED${other.secret()}22`)).toBe(true);
    // The limit that the helper's comment states: another form of a key the test never held.
    expect(holdsSecret(inside(Buffer.from(other.rawSecretKey()).toString("hex")))).toBe(false);
  });

  it("passes public data: public keys, hashes, numbers and the public key's bytes", async () => {
    const holdsSecret = await secretScan([held.secret()]);
    const text = JSON.stringify(
      {
        account: held.publicKey(),
        hash: "c692b94963351a7f9fe63e07be3ccd909f1c6fe6efc4f73e5595629c8111f759",
        publicKeyBytes: [...held.rawPublicKey()],
        publicKeyHex: Buffer.from(held.rawPublicKey()).toString("hex"),
        amounts: ["0.0000002", "4.0000007"],
        seedBytesOutOfOrder: [...seed].reverse(),
      },
      null,
      2,
    );
    expect(holdsSecret(text)).toBe(false);
  });
});

describe("writeRun", () => {
  it("refuses the whole run when one file holds a secret, and writes nothing", async () => {
    const now = new Date("2000-01-01T00:00:00Z");
    const dir = join(REPO, "evidence", "runs", `${runStamp(now)}-unit-scan`);
    try {
      await expect(
        writeRun(
          "unit-scan",
          [
            { name: "summary.md", content: "# A run\n" },
            { name: "page-receipt.png", content: Buffer.concat([Buffer.from("PNG"), seed]) },
          ],
          [held.secret()],
          now,
        ),
      ).rejects.toThrow("page-receipt.png holds a secret; nothing of the run was written.");
      expect(existsSync(dir)).toBe(false);
    } finally {
      // A scan that let the file through wrote the run: it never stays in the repository.
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a label that cannot name a run directory", async () => {
    await expect(writeRun("../outside", [], [])).rejects.toThrow("cannot name a run directory");
  });
});
