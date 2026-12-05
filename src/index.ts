export { DustinError } from "./errors/dustin-error.js";
export type {
  DustinErrorCode,
  DustinErrorOptions,
  ErrorStage,
  ErrorVerdict,
  HorizonFailure,
} from "./errors/dustin-error.js";
export { redact } from "./errors/redact.js";
// What to do about each error code (AC-E4-S2-1, docs/errors.md).
export { DEFAULT_REMEDIES, remedyOf } from "./errors/remedies.js";
export { inspectAccount } from "./inspect/inspect.js";
export { planClose } from "./plan/plan-close.js";
export type { PlanCloseInput, PlanCloseOptions } from "./plan/plan-close.js";
export { planFromSnapshot } from "./plan/plan.js";
export { renderPlan } from "./render/plan-text.js";
export type { RenderPlanOptions } from "./render/plan-text.js";
// The words of a step and of what it acts on, as the plan text prints them, so a UI that lays
// the plan out itself (the web demo of story E5-S1, a wallet) keeps the CLI's wording.
export { stepAction, subjectLabel } from "./render/plan-text.js";
export { renderReport } from "./render/report-text.js";
export type { RenderReportOptions } from "./render/report-text.js";
export type * from "./plan/model.js";
export type { InspectOptions } from "./inspect/inspect.js";
export type * from "./inspect/snapshot.js";
export type { LedgerReader } from "./reader/ledger-reader.js";
export {
  DEFAULT_EXPLORER_BASE,
  DEFAULT_HORIZON_URL,
  TESTNET_PASSPHRASE,
  resolveConfig,
  verifyHorizonIsTestnet,
} from "./config/network.js";
export type { DustinConfig, ResolvedConfig } from "./config/network.js";

// Fee-bumped close executor (SOW Deliverable 2, review R3).
export { executeClose } from "./execute/executor.js";
export type { CloseEvent, ExecuteOptions, Signers } from "./execute/executor.js";
export type {
  AccountLinks,
  CloseReport,
  CloseStatus,
  OperationSummary,
  ReplanRecord,
  RunBlocker,
  SponsorObservation,
  SponsorState,
  StepOutcome,
  StopCode,
  StopReason,
  SubmittedTransaction,
} from "./execute/report.js";
export type { ResultCodes } from "./execute/result-codes.js";
// Read-only proof that a closed account is gone (AC-E2-S4-1).
export { verifyClosed } from "./execute/verify.js";
export type { ClosedVerification, VerifyClosedOptions } from "./execute/verify.js";
// The unsigned-XDR export of the second Instaward (decision I2-08, story E6-S3): a signing bundle
// for a signer elsewhere, checked against the ledger and submitted in the sponsor's fee bumps.
export * from "./bundle/index.js";
export { keypairSigner } from "./sponsor/signer.js";
export type { Signer } from "./sponsor/signer.js";

// The split signer of the second Instaward (docs/instaward-2/README.md): a SEP-43 wallet signs for
// the account being closed, and a policy-guarded sponsor process signs the fee bumps.
export { walletSigner } from "./sponsor/wallet-signer.js";
export type { WalletSignerOptions } from "./sponsor/wallet-signer.js";
export { createSponsorService, DEFAULT_SPONSOR_LIMITS } from "./sponsor/service.js";
export type { SponsorService, SponsorServiceOptions } from "./sponsor/service.js";
export { connectSponsor, httpSponsorTransport, sponsorSigner } from "./sponsor/remote.js";
export type { HttpSponsorTransportOptions } from "./sponsor/remote.js";
export { SEP43_USER_REJECTED, SPONSOR_PROTOCOL_VERSION } from "./sponsor/protocol.js";
export type * from "./sponsor/protocol.js";
// Story E6-S2: the sponsor policy as a pure function (guards G-02, G-01, G-03, G-04, G-05), for an
// integrator whose sponsor keeps its own window of bids; createSponsorService() wraps it.
export { ALLOWED_OPERATION_SHAPES, evaluateSponsorPolicy } from "./sponsor/policy.js";
export type {
  CountedBids,
  PolicyApproval,
  PolicyContext,
  PolicyDecision,
  PolicyGuard,
  PolicyRefusal,
} from "./sponsor/policy.js";
