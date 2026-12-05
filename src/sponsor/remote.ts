import { notImplemented } from "../errors/dustin-error.js";
import type { FetchLike } from "../reader/horizon-json.js";
import type { SponsorInfo, SponsorTransport } from "./protocol.js";
import type { Signer } from "./signer.js";

/**
 * The sponsor seen from the closing side (decision I2-03): a `Signer` for `signers.feeSponsor` of
 * `executeClose()` whose `sign(feeBump)` sends the fee bump to the sponsor through `transport`,
 * checks that the answer is the same fee bump (same hash) with a valid signature of `info.sponsor`,
 * and adds that signature to `feeBump`. It refuses to sign anything but a fee bump. Implemented by
 * story E6-S2.
 */
export function sponsorSigner(transport: SponsorTransport, info: SponsorInfo): Signer {
  void transport;
  void info;
  throw notImplemented("sponsorSigner", "sponsor");
}

/**
 * Reads the sponsor's `info()`, refuses a sponsor of another network (MAINNET_REFUSED), of another
 * protocol version or switched off (SPONSOR_DISABLED), and returns the info with its signer. The
 * caller plans with `feeSponsor: info.sponsor` and passes `budgetStroops` and `maxBaseFeeStroops`
 * from `info.limits` to `executeClose()`. Implemented by story E6-S2.
 */
export function connectSponsor(
  transport: SponsorTransport,
): Promise<{ info: SponsorInfo; signer: Signer }> {
  void transport;
  return Promise.reject(notImplemented("connectSponsor", "sponsor"));
}

export interface HttpSponsorTransportOptions {
  fetch?: FetchLike;
  /** Per-request timeout; default 30 s. */
  timeoutMs?: number;
}

/**
 * The HTTP client of the sponsor protocol: `GET <base>/info` and `POST <base>/sign` with JSON
 * bodies (docs/sponsor-policy.md, "The protocol"). A refusal body `{ error: { code, ... } }` is
 * raised as the DustinError of that code; anything else that is not the protocol (no answer, a
 * timeout, HTML, a 5xx without the body) is SPONSOR_UNREACHABLE. Browser-safe. Implemented by
 * story E6-S2.
 */
export function httpSponsorTransport(
  baseUrl: string,
  options: HttpSponsorTransportOptions = {},
): SponsorTransport {
  void baseUrl;
  void options;
  throw notImplemented("httpSponsorTransport", "sponsor");
}
