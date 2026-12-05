import { DustinError } from "@mkaya13/stellar-dustin";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { walletOffers } from "../src/execute/wallet-modules";
import {
  connectWallet,
  isWalletAvailable,
  sep43Of,
  type WalletModule,
} from "../src/execute/wallets";
import { describeError } from "../src/plan";

const TESTNET = "Test SDF Network ; September 2015";
const PUBLIC = "Public Global Stellar Network ; September 2015";

interface Script {
  address?: () => Promise<{ address: string }>;
  network?: () => Promise<{ network: string; networkPassphrase: string }>;
}

/** A wallet's answer of the wrong shape, typed as the interface promises. */
const odd = (answer: unknown) => () =>
  Promise.resolve(answer as { network: string; networkPassphrase: string });

function fakeWallet(script: Script): WalletModule & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    productId: "fake",
    productName: "Fake Wallet",
    productUrl: "https://example.org",
    isAvailable: () => Promise.resolve(true),
    getAddress: () => {
      asked.push("address");
      return script.address ? script.address() : Promise.reject(new Error("no address"));
    },
    getNetwork: () => {
      asked.push("network");
      return script.network
        ? script.network()
        : Promise.resolve({ network: "TESTNET", networkPassphrase: TESTNET });
    },
    signTransaction: () => Promise.reject(new Error("not in these tests")),
  };
}

const account = Keypair.random().publicKey();
const other = Keypair.random().publicKey();
const answers = (address: string) => () => Promise.resolve({ address });

/** The kit's modules reject with plain `{ code, message }` objects (its parseError), not Errors. */
function rejectAs(error: { code: number | string; message: string }): Promise<never> {
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- as the kit does
  return Promise.reject(error);
}

afterEach(() => vi.useRealTimers());

describe("connectWallet", () => {
  it("accepts the wallet that holds the planned account on the testnet", async () => {
    const wallet = fakeWallet({ address: answers(account) });
    await expect(connectWallet(wallet, account)).resolves.toEqual({
      address: account,
      network: "testnet",
    });
    expect(wallet.asked).toEqual(["address", "network"]);
  });

  it("accepts a wallet that cannot name its network (SEP-43 code -3), and says so", async () => {
    const wallet = fakeWallet({
      address: answers(account),
      network: () =>
        rejectAs({ code: -3, message: 'Rabet does not support the "getNetwork" function' }),
    });
    await expect(connectWallet(wallet, account)).resolves.toEqual({
      address: account,
      network: "unreported",
    });
  });

  it("refuses another account in plain words, before asking for the network", async () => {
    const wallet = fakeWallet({ address: answers(other) });
    const error = await connectWallet(wallet, account).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DustinError);
    expect(error).toMatchObject({
      code: "WRONG_SIGNER",
      message: `Fake Wallet holds ${other}, but the plan closes ${account}. Only the account being closed can sign its close.`,
    });
    expect(describeError(error)).toMatchObject({
      title: "The signer is not the one the plan names",
      remedy: expect.stringMatching(/Switch the wallet to the account being closed/) as string,
    });
    expect(wallet.asked).toEqual(["address"]);
  });

  it("refuses the public network as MAINNET_REFUSED, and names any other network", async () => {
    const mainnet = fakeWallet({
      address: answers(account),
      network: () => Promise.resolve({ network: "PUBLIC", networkPassphrase: PUBLIC }),
    });
    const refused = await connectWallet(mainnet, account).catch((e: unknown) => e);
    expect(refused).toMatchObject({
      code: "MAINNET_REFUSED",
      message:
        "Fake Wallet is set to the public network (mainnet), not the Stellar testnet. This page closes testnet accounts only.",
    });
    expect(describeError(refused).title).toBe("Not the testnet");
    const futurenet = fakeWallet({
      address: answers(account),
      network: () =>
        Promise.resolve({
          network: "FUTURENET",
          networkPassphrase: "Test SDF Future Network ; October 2022",
        }),
    });
    await expect(connectWallet(futurenet, account)).rejects.toMatchObject({
      code: "MAINNET_REFUSED",
      message: /set to the network FUTURENET, not the Stellar testnet/,
    });
    // An answer that names no network is refused in the same words, never accepted.
    for (const answer of [undefined, null, "TESTNET", {}]) {
      await expect(
        connectWallet(fakeWallet({ address: answers(account), network: odd(answer) }), account),
      ).rejects.toMatchObject({
        code: "MAINNET_REFUSED",
        message: /set to a network it does not name, not the Stellar testnet/,
      });
    }
  });

  it("names a decline (SEP-43 code -4) WALLET_REJECTED, at the address or at the network", async () => {
    const declined = () => rejectAs({ code: -4, message: "User declined access" });
    const atAddress = await connectWallet(fakeWallet({ address: declined }), account).catch(
      (e: unknown) => e,
    );
    expect(atAddress).toMatchObject({
      code: "WALLET_REJECTED",
      message:
        "You declined in Fake Wallet, so it did not share its address and nothing was connected.",
      details: { sep43Code: -4 },
    });
    expect(describeError(atAddress).title).toBe("You declined in the wallet");
    await expect(
      connectWallet(fakeWallet({ address: answers(account), network: declined }), account),
    ).rejects.toMatchObject({ code: "WALLET_REJECTED", message: /did not say which network/ });
  });

  it("names any other failure WALLET_ERROR with the wallet's reason and code", async () => {
    const locked = () => rejectAs({ code: -1, message: "The wallet is locked." });
    await expect(connectWallet(fakeWallet({ address: locked }), account)).rejects.toMatchObject({
      code: "WALLET_ERROR",
      message: "Fake Wallet did not share its address (SEP-43 code -1): The wallet is locked.",
      details: { sep43Code: -1 },
    });
    const thrown = () => Promise.reject(new Error("Varial is not connected"));
    await expect(connectWallet(fakeWallet({ address: thrown }), account)).rejects.toMatchObject({
      code: "WALLET_ERROR",
      message: "Fake Wallet did not share its address: Varial is not connected.",
    });
    const notAnAddress = () => Promise.resolve({ address: "GABC" });
    await expect(
      connectWallet(fakeWallet({ address: notAnAddress }), account),
    ).rejects.toMatchObject({ code: "WALLET_ERROR", message: /not a G\.\.\. address/ });
  });
});

describe("isWalletAvailable", () => {
  it("is the module's answer, false when it throws, false when it does not answer in time", async () => {
    await expect(isWalletAvailable({ isAvailable: () => Promise.resolve(true) })).resolves.toBe(
      true,
    );
    await expect(
      isWalletAvailable({ isAvailable: () => Promise.reject(new Error("x")) }),
    ).resolves.toBe(false);
    vi.useFakeTimers();
    const silent = isWalletAvailable({ isAvailable: () => new Promise<boolean>(() => {}) }, 3000);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(silent).resolves.toBe(false);
  });
});

describe("sep43Of", () => {
  it("reads the code and the message from every shape a wallet fails with", () => {
    expect(sep43Of({ code: -4, message: "Declined." })).toEqual({ code: -4, message: "Declined" });
    expect(sep43Of({ error: { code: "-3", message: "Unsupported" } })).toEqual({
      code: -3,
      message: "Unsupported",
    });
    expect(sep43Of(new Error("boom"))).toEqual({ code: null, message: "boom" });
    expect(sep43Of("plain")).toEqual({ code: null, message: "plain" });
    expect(sep43Of(undefined)).toEqual({ code: null, message: "the wallet gave no reason" });
  });
});

describe("the wallets the panel offers", () => {
  it("are the twelve modules of ADR-0009, the two that open a window marked", () => {
    const offers = walletOffers();
    expect(offers.map((o) => o.module.productId)).toEqual([
      "varial",
      "albedo",
      "rabet",
      "hana",
      "klever",
      "onekey",
      "BitgetWallet",
      "fordefi",
      "cactuslink",
      "dcent",
      "scopuly",
      "ghostsig",
    ]);
    expect(offers.filter((o) => o.opensWindow).map((o) => o.module.productId)).toEqual([
      "albedo",
      "ghostsig",
    ]);
    for (const offer of offers) {
      expect(offer.label).not.toBe("");
      expect(offer.module.productUrl).toMatch(/^https:\/\//);
    }
    expect(offers[0]?.label).toBe("Varial (formerly Freighter)");
  });

  it("makes GHOSTSIG answer for the testnet", async () => {
    const ghostsig = walletOffers().find((o) => o.module.productId === "ghostsig");
    await expect(ghostsig?.module.getNetwork()).resolves.toMatchObject({
      networkPassphrase: TESTNET,
    });
  });
});
