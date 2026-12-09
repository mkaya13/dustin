# Sponsor key custody: a design for production (not built)

> **Status: design only. Nothing on this page is built.** Dustin is testnet only. In 0.2.0 the sponsor's key is a testnet key, funded by Friendbot and read by the process that signs: `DUSTIN_SPONSOR_SECRET` from the environment or `.env`, as `close --execute` reads it today. How `dustin sponsor serve` reads it is not final (story E6-S3). The SOW puts production custody out of scope: "HSM or cloud KMS: documented as a design, not built" ([`instaward-2/sow.md`](instaward-2/sow.md)). This page is that design.

It builds on two documents:

- The [sponsor policy](sponsor-policy.md) limits **what** the key signs.
- This page limits **who** can use the key, **how much** a stolen key can cost, and **what happens** when something goes wrong.

The [mainnet readiness gate](next-steps/mainnet-readiness.md), sections 3.2 and 3.3, already lists these as requirements for any mainnet use.

## 1. What is protected, and from what

The sponsor's key pays fees. On its own account it could do more: send payments, merge the account away, or change its signers.

| Threat | Example | Control in this design |
|---|---|---|
| The key is copied | A leaked `.env`, a server image, a backup, a log line | The key is generated in, and never leaves, an HSM or a cloud KMS (section 2) |
| The key is used outside the service | Someone with access to the KMS signs other transactions | The hot account's thresholds (section 3); reconciling three logs (section 5) |
| The service is abused within its rules | Thousands of valid closes | The budgets of the policy; a small hot balance (section 3) |
| A bug lets the policy sign too much | A shape the allow-list should have refused | A small hot balance caps the loss; alerts; the kill switch (section 6) |
| The key must be replaced | A suspected leak, or a scheduled rotation | Rotation to a new sponsor account (section 4) |

## 2. Signing in an HSM or a cloud KMS, behind the `Signer` interface

The sponsor service never needs a secret. It takes a signer with two methods (`src/sponsor/signer.ts`):

```ts
interface Signer {
  publicKey(): string;
  sign(tx: Transaction | FeeBumpTransaction): void | Promise<void>;
}
```

`keypairSigner()` holds a testnet key in memory. A production signer keeps the key in a key service:

- A Stellar signature is an Ed25519 signature over the transaction's 32-byte hash, so the key service must offer **pure** Ed25519 over raw bytes, not the prehashed variant.
- **AWS KMS:** key spec `ECC_NIST_EDWARDS25519`, signing algorithm `ED25519_SHA_512` with `MessageType` `RAW`. `ED25519_PH_SHA_512` is the prehash variant ([Sign API](https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html); [announcement](https://aws.amazon.com/about-aws/whats-new/2025/11/aws-kms-edwards-curve-digital-signature-algorithm)).
- **Google Cloud KMS:** `EC_SIGN_ED25519`, which is PureEdDSA over the raw data ([algorithms](https://docs.cloud.google.com/kms/docs/algorithms)).
- **AWS CloudHSM:** `crypto sign ed25519` ([CloudHSM CLI](https://docs.aws.amazon.com/cloudhsm/latest/userguide/cloudhsm_cli-crypto-sign-ed25519.html)).

A sketch of such a signer, not built and not tested:

```ts
// Design sketch: `signRaw` calls the key service (pure Ed25519 over the given bytes).
function kmsSigner(address: string, signRaw: (message: Uint8Array) => Promise<Uint8Array>): Signer {
  return {
    publicKey: () => address,
    sign: async (tx) => {
      const signature = await signRaw(tx.hash()); // the 32-byte transaction hash
      tx.addSignature(address, Buffer.from(signature).toString("base64")); // throws if the signature is not valid
    },
  };
}
```

The rules around it:

- **Generate the key in the key service.** The sponsor's address is derived from its public key, and the private key is never exported.
- **The policy runs first.** The service checks every guard before it calls `sign()`. A request that is refused never reaches the key service.
- **Least privilege.** Only the sponsor service's own identity may call the sign operation on that key. Administration of the key (its policy, its deletion) belongs to another identity, which cannot sign.
- **The key service keeps its own record of every signature** (AWS CloudTrail, Google Cloud Audit Logs). This is a second log, independent of the sponsor's audit log (section 5).
- **Fail closed.** If the key service does not answer, the request is refused. The service never falls back to a key on disk.

## 3. A small hot sponsor, topped up by a cold account

Two accounts:

- **The hot account** is the sponsor: the fee source of every fee bump. Its key is the KMS key of section 2. It holds only a few days of the per-day budget plus its reserve.
- **The cold account** holds the rest. Its key is offline (a hardware wallet, or a key service that needs a person's approval for every signature). It signs only top-ups, sweeps and changes to the hot account.

The hot account's settings make the hot key good for fee bumps and nothing else:

| Setting on the hot account | Value | Effect |
|---|---|---|
| Master key (the KMS key), weight | 1 | Signs fee bumps: a fee bump needs the fee source's **low** threshold ([CAP-15](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0015.md)) |
| Low threshold | 1 | The hot key alone meets it |
| Medium threshold | 2 | Payments, and most other operations from the hot account, need the cold key |
| High threshold | 2 | Merging the account and changing its signers or thresholds need the cold key |
| Cold key as an extra signer, weight 2 | 2 | The cold key alone can top up, sweep, merge and rotate |

The [list of operations](https://developers.stellar.org/docs/learn/fundamentals/transactions/list-of-operations) gives the threshold of each operation ([how thresholds work](https://developers.stellar.org/docs/learn/fundamentals/transactions/signatures-multisig)). The low-threshold operations are Allow Trust, Set Trust Line Flags, Bump Sequence, Claim Claimable Balance, Extend Footprint TTL and Restore Footprint. None of them can move XLM out of an account that issues no asset; the last two can only spend it on fees, as a fee bump can.

A stolen hot key can therefore do one thing: burn the hot balance above its reserve on fees. It cannot pay the balance out, merge the account, or lock the owner out.

**Sizing.**

- The hot account's minimum balance is (2 + 1 subentry for the cold signer) × 0.5 XLM = 1.5 XLM.
- With the default per-day budget of 10 XLM, keeping three days takes about 31.5 XLM.
- Top up when the balance falls below one day's budget plus the reserve (11.5 XLM), back to the three-day target.
- The number of days is the operator's choice: fewer days means a smaller loss if the key is stolen, and more top-ups.

**Top-ups.** A top-up is a payment from the cold account to the hot account, signed by the cold key alone, by hand or by a separate process with its own key and limits. Receiving needs no signature from the hot account.

**Setup, once.**

1. The cold account creates the hot account at the KMS key's address.
2. One Set Options transaction, signed by the KMS key while the thresholds are still 0, adds the cold key with weight 2 and sets the thresholds to 1, 2 and 2.
3. Check the result on Horizon (`signers` and `thresholds` of the account) before the service starts.

## 4. Key rotation

Under protocol version 1, the closing side checks that the sponsor's answer carries a valid signature of `info.sponsor`, the sponsor's account (`sponsorSigner()`, `src/sponsor/remote.ts`). The signing key must therefore be the sponsor account's own master key, so **rotating the key means a new sponsor account**:

1. Create the new hot account with a new KMS key, as in section 3, and start the service with it. `GET /info` now names the new sponsor. Tell the integrators who pin the sponsor's address; those who read it from `GET /info` (`connectSponsor()`) follow by themselves.
2. Turn on the old sponsor's kill switch. It stops signing.
3. Wait until the envelopes the old sponsor already signed can no longer apply: the latest time bound among them must have passed. A signed fee bump stays valid after the switch, until its inner transaction's time bounds end or its sequence number is used.
4. Sweep: the cold key merges the old hot account into the cold account. This is a high-threshold operation, and the cold signer has weight 2.
5. Archive the old sponsor's audit log with the date of the rotation, then schedule the deletion of the old KMS key.

Rotate on a schedule set by the operator, at once on any suspicion of a leak (kill switch first, section 6), and whenever a person with access to the key leaves.

A later protocol version could let the sponsor sign with a non-master signer of its account, so that rotation keeps the address. That would mean the closing side checks the account's signers on Horizon. It is not part of this design.

## 5. Alerting on the audit log

Three records should always agree, and the alerts watch where they could disagree:

- the sponsor's audit log, with one record per decision (`SponsorAuditRecord`, see [the policy](sponsor-policy.md#the-audit-log));
- the key service's own record of every signature;
- the ledger: every transaction whose `fee_account` is the sponsor, read from Horizon.

| Signal | Suggested threshold | What it means | Action |
|---|---|---|---|
| A ledger transaction paid by the sponsor whose hash has no `signed` record in the audit log | any | The key signed outside the service | Kill switch, sweep, rotate (sections 4 and 6) |
| More signatures in the key service's log than `signed` records | any | The same | The same |
| The hot balance falls faster than the signed bids explain | any | Impossible while all is well: a charge never exceeds its bid | Kill switch, then investigate |
| Window spend (`spentInWindowStroops`) above 80% of the per-day budget | 80% | Abuse, or real growth | Look at the accounts in the log; change the budget deliberately, or not at all |
| Refusals for one account or origin | for example, more than 20 in an hour | Someone probing the policy | Look at the guards that refused; block the origin |
| Hot balance below its low-water mark | one day's budget plus the reserve | A top-up was missed | Top up from the cold account |
| The audit log cannot be written | any | The service must fail closed and answer no request with a signature | Fix the storage before switching back |
| `GET /info` does not answer | 2 minutes | The service is down | Restart; integrators see `SPONSOR_UNREACHABLE` |

A reconciliation job runs these comparisons on a schedule, for example every 10 minutes. It reads the ledger side from Horizon and keeps the transactions whose `fee_account` is the sponsor ([transaction records](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/transactions)).

## 6. The kill switch runbook

When: any alert of the first three rows, a suspected leak, an unexplained spend, or a report of a policy bug.

1. **Switch it on.** With `dustin sponsor serve`, start it with `--kill-switch-file <file>`. While that file exists, every request is refused with `SPONSOR_DISABLED` and `GET /info` says `"enabled": false`; create the file (`touch <file>`) to switch the sponsor off and delete it to switch it back on, with no restart. A path the server cannot check (a permission error, a directory or a broken link in its way) counts as switched off, and the server says so on standard error. In your own code, the `killSwitch` function the service asks before each request should read a flag you can flip without a restart.
2. **Check that it holds.** `GET /info` answers `"enabled": false`, and a `POST /sign` answers HTTP 503 with `SPONSOR_DISABLED`.
3. **Contain.** The switch stops new signatures, not the ones already handed out: a fee bump signed before the switch can still be submitted until its time bounds end. If the key may be compromised, also do both of these:
   - the cold key sweeps the hot balance into the cold account, after which no fee bump of the hot account can pay;
   - take the sign permission away from the KMS key.
4. **Investigate.** Compare the three records of section 5 over the affected period, and list every hash that is not in the audit log.
5. **Tell the integrators.** Their users see `SPONSOR_DISABLED` ("try again later, or use another sponsor", [`errors.md`](errors.md#error-codes-dustinerrorcode)).
6. **Recover.** If the key may be compromised, rotate (section 4). Otherwise fix the cause. Record the incident off-repository: date, cause, hashes.
7. **Switch it off,** and watch the alerts closely for the next 24 hours.

## 7. What exists today, on testnet

| Part of this design | In 0.2.0 on testnet |
|---|---|
| Key in an HSM or KMS | No: a testnet key in the environment or `.env` |
| `Signer` interface the service signs through | Yes (`src/sponsor/signer.ts`); `keypairSigner()` only |
| Hot account with raised thresholds and a cold signer | No: one Friendbot-funded account |
| The policy, the kill switch and the audit log | Yes, as on [the policy page](sponsor-policy.md) (story E6-S2) |
| Reconciliation and alerts | No |
| Rotation | By hand: make a new testnet key and fund it from Friendbot |
