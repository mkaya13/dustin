import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { DEFAULT_HORIZON_URL } from "../../src/config/network.js";
import { executeClose } from "../../src/execute/executor.js";
import { buildMessyFixture } from "../../src/fixture/builder.js";
import { planClose } from "../../src/plan/plan-close.js";
import { horizonJson } from "../../src/reader/horizon-json.js";
import type { Sep43Wallet, SponsorAuditRecord } from "../../src/sponsor/protocol.js";
import { connectSponsor } from "../../src/sponsor/remote.js";
import { createSponsorService } from "../../src/sponsor/service.js";
import { keypairSigner } from "../../src/sponsor/signer.js";
import { walletSigner } from "../../src/sponsor/wallet-signer.js";
import { describeTestnet } from "./gate.js";

// Stories E6-S1 and E6-S2 on the live testnet: a fresh messy fixture is closed with a SEP-43
// wallet as the account signer (a double that holds the fixture's throwaway key, as a browser
// wallet would) and the policy-guarded sponsor service as the fee sponsor, through
// connectSponsor() and sponsorSigner(). Every key comes from the fixture build, funded by
// Friendbot; none is written anywhere.
//   DUSTIN_TESTNET=1 npx vitest run --project testnet test/testnet/split-signer.test.ts

describeTestnet("split signer (live testnet)", () => {
  it("closes a fresh messy fixture with a wallet signing for the account and the sponsor service paying", async () => {
    const { manifest, keys } = await buildMessyFixture();
    const a = manifest.accounts;
    const accountKey = Keypair.fromSecret(keys.secrets.fixture);
    const sponsorKey = Keypair.fromSecret(keys.secrets.sponsor);
    const requests: string[] = [];
    const wallet: Sep43Wallet = {
      signTransaction: (xdrText, opts) => {
        requests.push(xdrText);
        const tx = TransactionBuilder.fromXDR(xdrText, opts?.networkPassphrase ?? Networks.TESTNET);
        tx.sign(accountKey);
        return Promise.resolve({ signedTxXdr: tx.toXDR(), signerAddress: accountKey.publicKey() });
      },
    };
    const records: SponsorAuditRecord[] = [];
    const service = createSponsorService({
      signer: keypairSigner(sponsorKey),
      audit: (record) => {
        records.push(record);
      },
    });
    const { info, signer: feeSponsor } = await connectSponsor(service);
    expect(info.sponsor).toBe(a.sponsor);

    const plan = await planClose({
      account: a.fixture,
      destination: a.destination,
      feeSponsor: info.sponsor,
    });
    expect(plan.status).toBe("closable");
    const report = await executeClose(
      plan,
      {
        account: walletSigner(wallet, {
          address: a.fixture,
          networkPassphrase: Networks.TESTNET,
        }),
        feeSponsor,
      },
      {
        confirm: true,
        budgetStroops: info.limits.perCloseBudgetStroops,
        maxBaseFeeStroops: Math.min(
          info.limits.maxBaseFeeStroops,
          Math.floor(info.limits.maxFeePerTransactionStroops / 101),
        ),
      },
    );
    // Everything is collected before any assertion, so a failed check still prints the hashes.
    const client = horizonJson(DEFAULT_HORIZON_URL);
    const gone = await client.get(`/accounts/${a.fixture}`);
    const onLedger: Array<{
      fee_account: string;
      source_account: string;
      successful: boolean;
    } | null> = [];
    for (const t of report.transactions) {
      onLedger.push(
        await client.get<{ fee_account: string; source_account: string; successful: boolean }>(
          `/transactions/${t.hash}`,
        ),
      );
    }
    console.log(
      JSON.stringify(
        {
          account: a.fixture,
          sponsor: a.sponsor,
          destination: a.destination,
          status: report.status,
          transactions: report.transactions.map((t) => ({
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
        },
        null,
        2,
      ),
    );

    expect(report.message).toBeNull();
    expect(report.status).toBe("closed");
    expect(report.verification).toMatchObject({ accountExists: false, horizonStatus: 404 });
    expect(gone).toBeNull();
    expect(requests.length).toBeGreaterThanOrEqual(plan.transactions.length);
    // Every envelope on the ledger is a fee bump the sponsor paid for, sourced by the closed account;
    // one refused before inclusion or rebuilt after its time bound has no Horizon record.
    report.transactions.forEach((t, i) => {
      if (t.result === "applied" || t.result === "failed") {
        expect(onLedger[i]).toMatchObject({
          fee_account: a.sponsor,
          source_account: a.fixture,
          successful: t.result === "applied",
        });
      } else {
        expect(onLedger[i]).toBeNull();
      }
    });
    expect(report.transactions.filter((t) => t.result === "applied").length).toBeGreaterThan(0);
    // The sponsor recorded every fee bump it signed before it answered: each hash is in its log.
    const signed = new Set(
      records.filter((r) => r.decision === "signed").map((r) => r.feeBumpHash),
    );
    for (const t of report.transactions) expect(signed.has(t.hash)).toBe(true);
    expect(records.every((r) => r.decision === "signed")).toBe(true);
    // No secret in any form in what the run and the sponsor wrote.
    const forbidden = Object.values(keys.secrets).flatMap((secret) => {
      const raw = Buffer.from(Keypair.fromSecret(secret).rawSecretKey());
      return [secret, raw.toString("hex"), raw.toString("base64")];
    });
    const written = JSON.stringify({ report, records });
    for (const secret of forbidden) expect(written).not.toContain(secret);
  }, 600_000);
});
