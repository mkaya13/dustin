import {
  DustinError,
  SEP43_USER_REJECTED,
  TESTNET_PASSPHRASE,
  type Sep43Wallet,
} from "@mkaya13/stellar-dustin";
import { isAccountAddress } from "../address";

/**
 * Connecting a wallet for the close (story E6-S4): the page asks the wallet for its address and
 * its network and accepts it only when the address is the account the plan closes and the network
 * is the testnet. Signing is the SDK's `walletSigner()`, which checks every answer again
 * (the same transaction, a valid signature of the address, testnet only); this file is the check
 * before anything is signed, with the reasons in plain words. Nothing here imports the Stellar
 * Wallets Kit: wallet-modules.ts makes the modules, so this logic is tested with stand-ins.
 */

/**
 * What the page uses of a Stellar Wallets Kit module (`ModuleInterface` of
 * @creit.tech/stellar-wallets-kit 2.8.0): SEP-43's `getAddress`, `getNetwork` and
 * `signTransaction`, and the kit's own `isAvailable`.
 */
export interface WalletModule extends Sep43Wallet {
  readonly productId: string;
  readonly productName: string;
  readonly productUrl: string;
  isAvailable(): Promise<boolean>;
  getAddress(params?: { skipRequestAccess?: boolean }): Promise<{ address: string }>;
  getNetwork(): Promise<{ network: string; networkPassphrase: string }>;
}

export interface ConnectedWallet {
  address: string;
  /**
   * "testnet" when the wallet said so; "unreported" when it cannot say (SEP-43 code -3, as Albedo,
   * Rabet, Hana and OneKey answer): the page then relies on `walletSigner()`, which accepts only a
   * signature that verifies against the testnet transaction it asked for.
   */
  network: "testnet" | "unreported";
}

/** SEP-43's code for "not supported by this wallet". */
export const SEP43_UNSUPPORTED = -3;

/** How long the availability check may take; the kit asks modules to answer within one second. */
const AVAILABILITY_TIMEOUT_MS = 3_000;

/** Whether the wallet is installed, or reachable, in this browser; false on any failure. */
export async function isWalletAvailable(
  module: Pick<WalletModule, "isAvailable">,
  timeoutMs = AVAILABILITY_TIMEOUT_MS,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([module.isAvailable().then(Boolean), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the wallet for its address, then for its network, and accepts the wallet only for `account`
 * on the testnet. Refusals are DustinErrors with the SDK's codes, so the page titles them as it
 * titles every other error: WALLET_REJECTED (the user declined), WALLET_ERROR (the wallet failed
 * or answered something that is not an address), WRONG_SIGNER (another account) and
 * MAINNET_REFUSED (another network).
 */
export async function connectWallet(
  module: WalletModule,
  account: string,
): Promise<ConnectedWallet> {
  const name = module.productName;
  let address: unknown;
  try {
    address = (await module.getAddress()).address;
  } catch (error) {
    throw walletFailure(name, "share its address", error);
  }
  if (typeof address !== "string" || !isAccountAddress(address)) {
    throw new DustinError(
      "WALLET_ERROR",
      `${name} answered with something that is not a G... address, so it was not connected.`,
      {
        stage: "config",
        remedy: "Unlock the wallet, choose the account to close in it, and connect again.",
      },
    );
  }
  if (address !== account) {
    throw new DustinError(
      "WRONG_SIGNER",
      `${name} holds ${address}, but the plan closes ${account}. Only the account being closed can sign its close.`,
      {
        stage: "config",
        remedy:
          "Switch the wallet to the account being closed and connect again, or plan the close of the wallet's account instead.",
      },
    );
  }
  let network: { network?: unknown; networkPassphrase?: unknown };
  try {
    const answer: unknown = await module.getNetwork();
    // A wallet whose answer is not an object names no network, and is refused below as such.
    network = typeof answer === "object" && answer !== null ? answer : {};
  } catch (error) {
    if (sep43Of(error).code === SEP43_UNSUPPORTED) return { address, network: "unreported" };
    throw walletFailure(name, "say which network it is on", error);
  }
  if (network.networkPassphrase !== TESTNET_PASSPHRASE) {
    throw new DustinError(
      "MAINNET_REFUSED",
      `${name} is set to ${networkLabel(network)}, not the Stellar testnet. This page closes testnet accounts only.`,
      {
        stage: "config",
        remedy:
          "Switch the wallet to the testnet (Test SDF Network ; September 2015) and connect again.",
      },
    );
  }
  return { address, network: "testnet" };
}

function networkLabel(network: { network?: unknown; networkPassphrase?: unknown }): string {
  const passphrase = network.networkPassphrase;
  if (passphrase === "Public Global Stellar Network ; September 2015") {
    return "the public network (mainnet)";
  }
  if (typeof network.network === "string" && network.network.trim() !== "") {
    return `the network ${network.network.trim()}`;
  }
  if (typeof passphrase === "string" && passphrase.trim() !== "") {
    return `the network "${passphrase.trim()}"`;
  }
  return "a network it does not name";
}

function walletFailure(name: string, what: string, error: unknown): DustinError {
  const { code, message } = sep43Of(error);
  const details = code === null ? {} : { details: { sep43Code: code } };
  if (code === SEP43_USER_REJECTED) {
    return new DustinError(
      "WALLET_REJECTED",
      `You declined in ${name}, so it did not ${what} and nothing was connected.`,
      {
        stage: "config",
        ...details,
        remedy: "Connect again and approve the request in the wallet.",
      },
    );
  }
  return new DustinError(
    "WALLET_ERROR",
    `${name} did not ${what}${code === null ? "" : ` (SEP-43 code ${code})`}: ${message}.`,
    {
      stage: "config",
      ...details,
      remedy:
        "Unlock the wallet, check that it holds the account to close, and connect again; or choose another wallet.",
    },
  );
}

/**
 * A wallet's error as SEP-43 describes it: the kit's modules throw `{ code, message }`, a raw
 * provider may nest it as `{ error: { code, message } }`, an Error or a string carries a message.
 */
export function sep43Of(raw: unknown): { code: number | null; message: string } {
  const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null;
  const error = isRecord(raw) && isRecord(raw.error) ? raw.error : raw;
  const rawCode = isRecord(error) ? error.code : undefined;
  const code =
    typeof rawCode === "number" && Number.isInteger(rawCode)
      ? rawCode
      : typeof rawCode === "string" && /^-?\d+$/.test(rawCode.trim())
        ? Number(rawCode.trim())
        : null;
  const said = isRecord(error) ? error.message : error;
  const message =
    typeof said === "string" && said.trim() !== ""
      ? said.trim().replace(/\.$/, "")
      : raw instanceof Error && raw.message.trim() !== ""
        ? raw.message.trim().replace(/\.$/, "")
        : "the wallet gave no reason";
  return { code, message };
}
