import type { Page, Request, Route } from "@playwright/test";
import { FakeLedger } from "../../../test/helpers/fake-ledger";
import { answerFor, type Recorded } from "../../test/helpers/recorded";

/**
 * The networks the execute panel talks to, answered in the test (story E6-S4): Horizon from the
 * recorded messy fixture or from the repository's fake ledger (which also applies posted fee
 * bumps), Friendbot for the demo sponsor's worker, and the reader's sponsor process on
 * 127.0.0.1:8787. Every other host is refused and recorded, so a test proves the page reached
 * nothing else. Playwright's page.route sees the worker's requests too (Chromium).
 */

export const HORIZON_HOST = "horizon-testnet.stellar.org";
export const FRIENDBOT_HOST = "friendbot.stellar.org";
export const SPONSOR_PROCESS = "http://127.0.0.1:8787";

export interface Traffic {
  horizon: Request[];
  /** The addresses Friendbot was asked to fund, in order. */
  friendbot: string[];
  sponsorProcess: Request[];
  leaks: string[];
}

export type HorizonSource =
  | { recorded: Map<string, Recorded>; overrides?: Record<string, Recorded | null> }
  | { ledger: FakeLedger };

export interface NetworkOptions {
  horizon: HorizonSource;
  /** How Friendbot answers; default it funds the account. */
  friendbot?: "fund" | "fail";
  /** Answers the sponsor process's routes; without it the process is not running. */
  sponsorProcess?: (request: Request) => Promise<{ status: number; body: unknown }>;
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  });

export async function serveNetworks(page: Page, options: NetworkOptions): Promise<Traffic> {
  const traffic: Traffic = { horizon: [], friendbot: [], sponsorProcess: [], leaks: [] };
  const funded = new Set<string>();
  const { horizon } = options;

  await page.route(
    (url) =>
      url.hostname !== HORIZON_HOST &&
      url.hostname !== FRIENDBOT_HOST &&
      !(url.hostname === "127.0.0.1" && (url.port === "4173" || url.port === "8787")),
    (route) => {
      traffic.leaks.push(route.request().url());
      return route.abort("blockedbyclient");
    },
  );

  await page.route(
    (url) => url.hostname === HORIZON_HOST,
    async (route) => {
      const request = route.request();
      traffic.horizon.push(request);
      const url = new URL(request.url());
      if ("ledger" in horizon) {
        const body = request.postData();
        const answer = await horizon.ledger.fetch(request.url(), {
          method: request.method(),
          ...(body !== null ? { body } : {}),
        });
        return route.fulfill({
          status: answer.status,
          contentType: "application/hal+json",
          body: await answer.text(),
        });
      }
      const path = url.pathname + url.search;
      const account = /^\/accounts\/(G[A-Z2-7]{55})$/.exec(path)?.[1];
      if (account && funded.has(account)) {
        // The demo sponsor's account, once Friendbot funded it.
        return json(route, 200, FakeLedger.plainAccount(account, "10000.0000000", 1));
      }
      const answer = answerFor(horizon.recorded, path, horizon.overrides);
      return route.fulfill({
        status: answer.status,
        contentType: "application/hal+json",
        body: JSON.stringify(answer.body),
      });
    },
  );

  await page.route(
    (url) => url.hostname === FRIENDBOT_HOST,
    (route) => {
      const address = new URL(route.request().url()).searchParams.get("addr") ?? "";
      traffic.friendbot.push(address);
      if (options.friendbot === "fail") return json(route, 503, { status: 503 });
      funded.add(address);
      if ("ledger" in horizon) {
        horizon.ledger.accounts.set(
          address,
          FakeLedger.plainAccount(address, "10000.0000000", horizon.ledger.ledgerSeq),
        );
      }
      return json(route, 200, { successful: true });
    },
  );

  await page.route(
    (url) => url.origin === SPONSOR_PROCESS,
    async (route) => {
      const request = route.request();
      traffic.sponsorProcess.push(request);
      if (request.method() === "OPTIONS") {
        return route.fulfill({
          status: 204,
          headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET, POST",
            "access-control-allow-headers": "content-type, accept",
          },
        });
      }
      if (!options.sponsorProcess) return route.abort("connectionrefused");
      const answer = await options.sponsorProcess(request);
      return json(route, answer.status, answer.body);
    },
  );

  return traffic;
}
