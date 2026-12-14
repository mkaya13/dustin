import {
  connectSponsor,
  DustinError,
  httpSponsorTransport,
  type Signer,
  type SponsorInfo,
  type SponsorTransport,
} from "@mkaya13/stellar-dustin";
import type { WorkerNotice } from "./worker-protocol";
import { workerSponsorTransport, type DemoSponsorTransport } from "./worker-transport";

/**
 * The two sponsors the page offers (decision I2-06): the demo sponsor in a worker of this tab, and
 * the reader's own sponsor process (`dustin sponsor serve`) on this computer. Either way the page
 * talks the sponsor protocol (I2-05) through a `SponsorTransport`, and `connectSponsor()` of the
 * SDK checks the answer (the testnet, the protocol version, switched on) and makes the signer.
 */

/** Where `dustin sponsor serve` listens by default. */
export const DEFAULT_SPONSOR_URL = "http://127.0.0.1:8787";

/**
 * Starts the demo sponsor's worker. Vite bundles sponsor-worker.ts and emits it as a file of the
 * build (never a blob: URL), so it loads under the policy's worker-src 'self'.
 */
export function startDemoSponsor(onNotice: (notice: WorkerNotice) => void): DemoSponsorTransport {
  const worker = new Worker(new URL("./sponsor-worker.ts", import.meta.url), {
    type: "module",
    name: "dustin-demo-sponsor",
  });
  return workerSponsorTransport(worker, { onNotice, terminate: () => worker.terminate() });
}

/** The hosts the page's connect-src allows for a sponsor process: this computer only. */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

/**
 * The URL of the reader's sponsor process, checked before anything is sent: http or https on
 * 127.0.0.1 or localhost (the only sponsor hosts the page's Content-Security-Policy allows),
 * without credentials, a query or a fragment. Returns the base URL without a trailing slash.
 */
export function sponsorBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw badUrl(`"${raw.trim()}" is not a URL.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw badUrl(`The sponsor URL must start with http:// or https://, not ${url.protocol}//.`);
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw badUrl(
      `The sponsor URL names ${url.hostname}; this page reaches a sponsor process on this computer only (127.0.0.1 or localhost), the hosts its security policy allows.`,
    );
  }
  if (url.username || url.password || url.search || url.hash) {
    throw badUrl("The sponsor URL must not carry a user name, a query or a fragment.");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function badUrl(message: string): DustinError {
  return new DustinError("CONFIG_INVALID", message, {
    stage: "config",
    remedy: `Give the address \`dustin sponsor serve\` prints, such as ${DEFAULT_SPONSOR_URL}.`,
  });
}

/** The reader's sponsor process over HTTP, the SDK's client of the protocol. */
export function localSponsorTransport(raw: string): SponsorTransport {
  return httpSponsorTransport(sponsorBaseUrl(raw));
}

export interface ConnectedSponsor {
  info: SponsorInfo;
  signer: Signer;
}

/** `connectSponsor()` of the SDK: the sponsor's info, checked, and its signer. */
export function connect(transport: SponsorTransport): Promise<ConnectedSponsor> {
  return connectSponsor(transport);
}
