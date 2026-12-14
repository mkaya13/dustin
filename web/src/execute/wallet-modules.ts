import { TESTNET_PASSPHRASE } from "@mkaya13/stellar-dustin";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { BitgetModule } from "@creit.tech/stellar-wallets-kit/modules/bitget";
import { CactusLinkModule } from "@creit.tech/stellar-wallets-kit/modules/cactuslink";
import { DcentModule } from "@creit.tech/stellar-wallets-kit/modules/dcent";
import { FordefiModule } from "@creit.tech/stellar-wallets-kit/modules/fordefi";
import { GhostsigModule } from "@creit.tech/stellar-wallets-kit/modules/ghostsig";
import { HanaModule } from "@creit.tech/stellar-wallets-kit/modules/hana";
import { KleverModule } from "@creit.tech/stellar-wallets-kit/modules/klever";
import { OneKeyModule } from "@creit.tech/stellar-wallets-kit/modules/onekey";
import { RabetModule } from "@creit.tech/stellar-wallets-kit/modules/rabet";
import { ScopulyModule } from "@creit.tech/stellar-wallets-kit/modules/scopuly";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import type { WalletModule } from "./wallets";

/**
 * The wallets the execute panel offers: modules of the Stellar Wallets Kit 2.8.0, each imported
 * from its own subpath so the page carries those modules only, never the kit's modal or its other
 * modules (docs/adr/ADR-0009-web-execute-path.md lists which are in and why the rest are out).
 * Every module here loads under the page's Content-Security-Policy without a new host: the
 * extensions answer through the page's window, and Albedo and GHOSTSIG open their own site in a
 * window of its own, which connect-src does not govern. This file is part of the panel's chunk,
 * loaded only when the reader opens the panel.
 */

export interface WalletOffer {
  module: WalletModule;
  /** The name the picker shows. */
  label: string;
  /**
   * Opens the wallet's site in a new window for each request. A browser lets a page open a window
   * only right after a click, so the panel asks for a click before each signature.
   */
  opensWindow: boolean;
}

/** One instance of every shipped module, in the order the picker lists them. */
export function walletOffers(): WalletOffer[] {
  const offer = (module: WalletModule, opensWindow = false, label = module.productName) => ({
    module,
    label,
    opensWindow,
  });
  return [
    // The kit renamed Freighter to Varial (its module says so); readers may know the old name.
    offer(new VarialModule(), false, "Varial (formerly Freighter)"),
    offer(new AlbedoModule(), true),
    offer(new RabetModule()),
    offer(new HanaModule()),
    offer(new KleverModule()),
    offer(new OneKeyModule()),
    offer(new BitgetModule()),
    offer(new FordefiModule()),
    offer(new CactusLinkModule()),
    offer(new DcentModule()),
    offer(new ScopulyModule()),
    // GHOSTSIG takes its network when it is made, and answers getNetwork() with it.
    offer(new GhostsigModule({ network: TESTNET_PASSPHRASE }), true),
  ];
}
