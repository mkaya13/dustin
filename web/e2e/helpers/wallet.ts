import type { Page } from "@playwright/test";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

/**
 * An emulated Varial (Freighter) extension for the Playwright tests (story E6-S4). The real
 * extension's content script answers the page's `window.postMessage` requests of
 * @stellar/freighter-api, which the Stellar Wallets Kit's Varial module sends; this init script
 * answers the same messages in the same shapes, so the kit's module, the page and the SDK's
 * `walletSigner()` run exactly as with the extension. Signing happens in the test's Node process
 * (`page.exposeFunction`) with a key made at run time; the page itself carries no test hook.
 */

export const TESTNET = "Test SDF Network ; September 2015";
export const PUBLIC = "Public Global Stellar Network ; September 2015";

export interface WalletOptions {
  /** The account the wallet holds. */
  address: string;
  /** The key that signs, when the test signs; without it a signature request fails. */
  keypair?: Keypair;
  /** The network the wallet says it is on; default the testnet. */
  network?: { name: string; passphrase: string };
  /** The user declines the connection request. */
  declineAccess?: boolean;
  /** The user declines every signature request. */
  declineSign?: boolean;
}

export interface EmulatedWallet {
  /** Hex hashes of the transactions the wallet signed, in order. */
  signed: string[];
}

export async function installVarial(page: Page, options: WalletOptions): Promise<EmulatedWallet> {
  const wallet: EmulatedWallet = { signed: [] };
  const keypair = options.keypair;
  await page.exposeFunction("dustinTestWalletSign", (xdr: string, passphrase: string) => {
    if (!keypair) throw new Error("This emulated wallet holds no key.");
    const tx = TransactionBuilder.fromXDR(xdr, passphrase);
    tx.sign(keypair);
    wallet.signed.push(Buffer.from(tx.hash()).toString("hex"));
    return tx.toXDR();
  });
  await page.addInitScript(
    (config) => {
      type Request = {
        source?: string;
        messageId?: number;
        type?: string;
        transactionXdr?: string;
        networkPassphrase?: string;
      };
      // Looked up at call time: the binding of page.exposeFunction is the test's signer in Node.
      const sign = (xdr: string, passphrase: string) =>
        (
          window as unknown as { dustinTestWalletSign: (x: string, p: string) => Promise<string> }
        ).dustinTestWalletSign(xdr, passphrase);
      const declined = { code: -4, message: "The user rejected this request." };
      window.addEventListener("message", (event: MessageEvent) => {
        const data = event.data as Request | null;
        if (event.source !== window || !data || data.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") {
          return;
        }
        // @stellar/freighter-api matches the answer by `messagedId` (its spelling).
        const reply = (payload: Record<string, unknown>) =>
          window.postMessage(
            { source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: data.messageId, ...payload },
            window.location.origin,
          );
        switch (data.type) {
          case "REQUEST_CONNECTION_STATUS":
            reply({ isConnected: true });
            break;
          case "REQUEST_ALLOWED_STATUS":
            reply({ isAllowed: true });
            break;
          case "REQUEST_ACCESS":
            reply(
              config.declineAccess
                ? { publicKey: "", apiError: declined }
                : { publicKey: config.address },
            );
            break;
          case "REQUEST_PUBLIC_KEY":
            reply({ publicKey: config.address });
            break;
          case "REQUEST_NETWORK_DETAILS":
            reply({
              networkDetails: {
                network: config.network,
                networkName: config.network,
                networkUrl: "https://horizon-testnet.stellar.org",
                networkPassphrase: config.passphrase,
              },
            });
            break;
          case "SUBMIT_TRANSACTION":
            if (config.declineSign) {
              reply({ signedTransaction: "", signerAddress: "", apiError: declined });
              break;
            }
            sign(data.transactionXdr ?? "", data.networkPassphrase ?? "").then(
              (signed) => reply({ signedTransaction: signed, signerAddress: config.address }),
              (error: unknown) =>
                reply({
                  signedTransaction: "",
                  signerAddress: "",
                  apiError: { code: -1, message: String(error) },
                }),
            );
            break;
        }
      });
    },
    {
      address: options.address,
      network: options.network?.name ?? "TESTNET",
      passphrase: options.network?.passphrase ?? TESTNET,
      declineAccess: options.declineAccess ?? false,
      declineSign: options.declineSign ?? false,
    },
  );
  return wallet;
}
