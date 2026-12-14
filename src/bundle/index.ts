/**
 * The unsigned-XDR export and its submission (decision I2-08, story E6-S3): export a plan's inner
 * transactions for a signer elsewhere, sign them, check them against the ledger, and submit them in
 * the sponsor's fee bumps. Browser-safe: no Node API.
 */
export {
  BUNDLE_EXPIRY_MARGIN_SECONDS,
  DEFAULT_BUNDLE_VALID_FOR_SECONDS,
  MAX_BUNDLE_VALID_FOR_SECONDS,
  MIN_BUNDLE_VALID_FOR_SECONDS,
  SIGNING_BUNDLE_FORMAT,
  SIGNING_BUNDLE_VERSION,
} from "./model.js";
export type {
  AppliedEarlier,
  BundleEvent,
  BundleReport,
  BundleStop,
  BundleStopCode,
  SigningBundle,
  SigningBundleCheck,
  SigningBundleTransaction,
} from "./model.js";
export { carriesMerge, parseSigningBundle } from "./check.js";
export { BUNDLE_INSTRUCTIONS, exportSigningBundle, signSigningBundle } from "./export.js";
export type { ExportSigningBundleOptions } from "./export.js";
export { checkSigningBundle, submitSigningBundle } from "./submit.js";
export type { CheckSigningBundleOptions, SubmitSigningBundleOptions } from "./submit.js";
