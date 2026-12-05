# Story 6.1: SEP-43 wallet signer

Status: done

## Story

As a pilot developer whose closing account lives in a browser wallet,
I want Dustin to ask the wallet to sign each inner transaction through SEP-43,
so that the account can be closed while its secret never leaves the wallet.

## Acceptance Criteria

1. `walletSigner(wallet, { address, networkPassphrase })` returns a `Signer` for `signers.account` of `executeClose()`: for each inner transaction it calls `wallet.signTransaction(tx.toXDR(), { networkPassphrase, address })` and adds the account's signature to the transaction. `executeClose()` does not change (decision I2-02).
2. The answer is checked before anything of it is used: `signedTxXdr` must parse, with the testnet passphrase, to a plain transaction with the hash of the one asked for; a `signerAddress` the wallet names must be `address`; at least one signature must verify against `address`. Otherwise `WALLET_SIGNATURE_INVALID`, and nothing of the answer is added. Only the verified signatures are added, under the address's own hint, and a copy the transaction already carries is skipped.
3. A refusal is mapped whether the wallet rejects its promise (as the Stellar Wallets Kit's modules do) or resolves it with `error`: SEP-43 code -4 is `WALLET_REJECTED`; any other failure, and an answer without `signedTxXdr`, is `WALLET_ERROR`. The SEP-43 code is in `details.sep43Code`, the wallet's own error is the cause, and the stage is `build`.
4. It never shows the wallet a fee bump (`WRONG_SIGNER`, stage `config`: the signer was wired as `signers.feeSponsor`) or a transaction of another network (`MAINNET_REFUSED`). Construction refuses any passphrase but the testnet's, an address that is not a classic G... account (`INVALID_ADDRESS`: a muxed or contract address cannot sign a close) and a wallet without `signTransaction` (`CONFIG_INVALID`).
5. The signer holds no secret: nothing it serialises to can sign.
6. With the sponsor of story E6-S2 as the fee sponsor, the executor closes the recorded messy fixture offline and a fresh messy fixture on the live testnet with the wallet signing every inner transaction; a wallet that refuses mid-run stops the run, and the report says what applied.

## Tasks / Subtasks

- [x] Task 1: signature helpers shared with the sponsor side (`src/sponsor/signatures.ts`): the signatures a key made over a hash whatever their hint, a check that a transaction carries a matching signature, and adding signatures under the key's own hint without copies (AC: 2)
- [x] Task 2: `walletSigner()` (`src/sponsor/wallet-signer.ts`) (AC: 1-5)
- [x] Task 3: unit tests W-01 wallet signing, W-02 wallet refusal, W-03 wallet answer checked (`test/unit/sponsor/wallet-signer.test.ts`) (AC: 1-5)
- [x] Task 4: the executor with a wallet and the sponsor service, offline (`test/unit/execute/split-signer.test.ts`) and on the live testnet (`test/testnet/split-signer.test.ts`) (AC: 6)

## Dev Notes

- Decision I2-02 and ADR-0008, decision 1. The engine already takes two signers (ADR-0003); the wallet is one more implementation of `Signer`, so the executor, its reports and its stop reasons are unchanged.
- SEP-43 ([sep-0043.md](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0043.md)): `signTransaction(xdr, opts?)` with `networkPassphrase` and `address` among the options, answering `{ signedTxXdr, signerAddress }`; an error is `{ code, message, ext? }`, and -4 means the user declined. The Stellar Wallets Kit ([repository](https://github.com/Creit-Tech/Stellar-Wallets-Kit)) gives every wallet module that interface; its modules reject with the plain `{ code, message, ext? }` object they build from the provider's error, not with an `Error`. A provider may also resolve with `error`, or nest it as `{ error: { code, message } }`; a bare `Error` or string carries a message only. All are read the same way.
- Why the hash check: Dustin computes the hash of what it asks for and adopts a signature only when the wallet answered that very transaction. A wallet that changed anything before signing (its memo, fee or time bounds, let alone an operation) is refused, and no signature of it is added.
- Why the signatures are re-decorated: a decorated signature is a hint (the last four bytes of the public key) and the ed25519 signature of the transaction hash ([list of signatures](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions#list-of-signatures)). A valid signature under a wrong hint would not be matched to the account by the network, so the verified signature bytes are added back under the address's own hint, and every other signature in the answer is dropped.
- The network passphrase is part of the hash a signer signs, so a signature made for another network does not verify over the testnet hash (W-03).
- `@stellar/stellar-sdk` 17.1.0: the hint and the signature of a `DecoratedSignature` are properties whose bytes are in `.value`, and `Keypair.verify()` throws on an argument of the wrong type instead of answering false; `src/sponsor/signatures.ts` catches it.
- Signing errors carry the stage `build`: the executor is in its build stage while the account signs, and a thrown error ends the run with its report attached (`error.report`): `aborted` when nothing was submitted, `failed` once something was.

### References

- [`../instaward-2/README.md`](../instaward-2/README.md), decisions I2-02, I2-07 and I2-09
- [`../adr/ADR-0008-split-signer-and-sponsor-policy.md`](../adr/ADR-0008-split-signer-and-sponsor-policy.md); ADR-0003, ADR-0006
- [`../errors.md`](../errors.md), rows `WALLET_REJECTED`, `WALLET_ERROR`, `WALLET_SIGNATURE_INVALID`

## Dev Agent Record

### Agent Model Used

dev-story workflow (AI developer agent)

### Implementation Plan

- `walletSigner()` checks its options once (testnet, a classic G... address, a `signTransaction` method), then for each transaction refuses a fee bump and another network before the wallet is asked, sends the XDR with the passphrase and the address, and reads the answer: a rejected promise and a resolved `error` both go through one mapping to `WALLET_REJECTED` or `WALLET_ERROR`; a successful answer is parsed and checked (a plain transaction, the same hash, the `signerAddress` if named, a verifying signature) before the verified signatures are added.
- `src/sponsor/signatures.ts` holds the checks both sides of the split share: `signaturesBy()` (the signature bytes a key made over a hash, whatever their hint, without copies), `isSignedBy()` (a signature the network can match: the key's hint and a verifying signature, also the sponsor's proof of control, G-01) and `addSignatures()`.

### Debug Log References

- A test compared the XDR the wallet received with the transaction after signing; it now keeps the XDR from before.
- `Promise.reject()` of a plain object, the kit's way, needs the lint rule `prefer-promise-reject-errors` disabled on that line, as elsewhere in the tests.
- Muxed and contract addresses in the tests are made at run time (`MuxedAccount`, `StrKey.encodeContract`) instead of typed in.

### Completion Notes List

- AC1: W-01 checks the XDR, the passphrase and the address the wallet receives, and the signature added; `executeClose()` was not touched.
- AC2: W-03 refuses another transaction (a changed memo), a signature of another key or none, a signature made for another network, a `signerAddress` that is not the account even beside a valid signature, a fee bump and a body that is not an envelope; W-01 checks that only the account's signatures are added, under its own hint, without a copy.
- AC3: W-02 covers code -4 thrown as the kit's parsed error, a resolved `{ error }`, other codes, an `Error`, a string, a nested provider error, a code sent as a string, and an answer without a signed transaction.
- AC4 and AC5: W-01 refuses a fee bump, another network, a mainnet passphrase, muxed, contract, secret, empty and malformed addresses and a wallet without `signTransaction`, without echoing a secret; the signer serialises to nothing that can sign.
- AC6: `test/unit/execute/split-signer.test.ts` closes the messy fixture (re-keyed to a run-time key, so the wallet really signs) with every envelope a fee bump of the sponsor carrying both signatures; a wallet refusing the second transaction stops the run with `WALLET_REJECTED` (stage `build`, `details.sep43Code` -4) and the report `failed` after the first envelope applied. On the live testnet, 2026-12-05 (the testnet resets on 2026-12-16), a fresh messy fixture closed with a SEP-43 wallet double holding the fixture's throwaway Friendbot key:
  - account `GBTF4UT76IKCLYOSTG7SJLUP7RB7TXWVFCSXS2E5FAB6RQOXDQXZJD55`, fee sponsor `GAGFMGAKNSHFC44QYPYJ7PV2Z2SJUZ54DFZBY7PACM27RM3V7JNZXLXD`, destination `GCOVRP5DLCBLNK3VBYWHCJBIWIR5DXKD2JJ3FZLF7BDL7LSSEBGJHIPZ`
  - cleanup, ledger 6088205: `032fa8087a62f369992fb0d58e9c9c8bee59ab905a09147c2592a8541b938299`
  - convert, ledger 6088206: `107552fcaee4b4a954dca29ea1a7cf3e7f57791b84ee3906f521952b880fafde`
  - merge, ledger 6088207: `c8938fd915485476d663b4ceb0a70fbf18a7daa42434b7ca4a26884b54cef9f8`
  - status `closed`, the account answered 404 afterwards, Horizon's `fee_account` is the sponsor for all three, and all three hashes are in the sponsor's audit log.
- 14 unit tests in `wallet-signer.test.ts`, and 5 in `split-signer.test.ts` shared with story E6-S2; the whole offline suite is 134 files, 1,343 tests. Lint, format check, typecheck, build, the browser-safety check and the package check (26 files) pass.

### File List

- `src/sponsor/signatures.ts` (new)
- `src/sponsor/wallet-signer.ts` (modified: the stub of the shared contract, implemented)
- `test/unit/sponsor/wallet-signer.test.ts`, `test/unit/execute/split-signer.test.ts`, `test/testnet/split-signer.test.ts` (new)
- `docs/stories/6-1-wallet-signer.md`, `docs/adr/ADR-0008-split-signer-and-sponsor-policy.md` (new)

## Change Log

- 2026-12-05: `walletSigner()` and the shared signature checks; W-01, W-02 and W-03; the executor with a wallet and the sponsor service, offline and on the live testnet. Status: review.
- 2026-12-05: the closing review of Epic 6 ([`../reviews/2026-12-05-instaward-2-review.md`](../reviews/2026-12-05-instaward-2-review.md)) found nothing in `walletSigner()`; the wallet's path through the page is covered by its findings W1 to W12. Status: done.
