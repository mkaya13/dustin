import "./panel.css";
import {
  DEFAULT_EXPLORER_BASE,
  renderReport,
  TESTNET_PASSPHRASE,
  walletSigner,
  type ClosePlan,
  type CloseReport,
  type SponsorAuditRecord,
  type SponsorInfo,
  type SponsorTransport,
} from "@mkaya13/stellar-dustin";
import { h, text } from "../dom";
import { describeError, isDustinError } from "../plan";
import { renderError } from "../render";
import { shortAddress, xlm } from "../view";
import { closeGate } from "./flow";
import {
  applyProgress,
  endProgress,
  initialProgress,
  outcomeOf,
  rowSentence,
  rowTitle,
  type ProgressEvent,
  type ProgressState,
} from "./progress";
import { duration, planWithSponsor, runClose, stoppedError, type Sponsorship } from "./run";
import {
  connect,
  DEFAULT_SPONSOR_URL,
  localSponsorTransport,
  sponsorBaseUrl,
  startDemoSponsor,
} from "./sponsors";
import { walletOffers, type WalletOffer } from "./wallet-modules";
import { connectWallet, isWalletAvailable, type ConnectedWallet } from "./wallets";
import type { WorkerNotice } from "./worker-protocol";
import type { DemoSponsorTransport } from "./worker-transport";

/**
 * The execute panel (story E6-S4, ADR-0009): after a CLOSABLE plan, the reader closes the account
 * from this page. Step 1 connects a fee sponsor (the demo sponsor in a worker of this tab, or the
 * reader's own `dustin sponsor serve`) and plans again with it as the fee payer; step 2 connects
 * the wallet that holds the account, on the testnet; step 3 is the CLI's typed confirmation; then
 * `executeClose()` runs with the wallet as the account signer and the sponsor as the fee-bump
 * signer, and the panel shows each envelope's progress and the receipt. This module and everything
 * it imports load only when the reader opens the panel (main.ts imports it on demand).
 */

export interface PanelHost {
  /** A close started or ended: the page locks its form while one runs. */
  onRunningChange(running: boolean): void;
  /** The reader asked to plan again, after a stop. */
  planAgain(): void;
}

export interface Panel {
  readonly element: HTMLElement;
  isRunning(): boolean;
  /** Ends the demo sponsor's worker and removes the panel; refused while a close runs. */
  dispose(): boolean;
}

type SponsorKind = "demo" | "local";

interface ConnectedSponsorState extends Sponsorship {
  kind: SponsorKind;
  /** The sponsor process's base URL, for "local". */
  url: string | null;
}

const EXPLORER = DEFAULT_EXPLORER_BASE;

export function mountPanel(container: HTMLElement, shown: ClosePlan, host: PanelHost): Panel {
  let sponsorKind: SponsorKind = "demo";
  let sponsor: ConnectedSponsorState | null = null;
  let demo: DemoSponsorTransport | null = null;
  let approved: ClosePlan | null = null;
  let wallet: { offer: WalletOffer; connected: ConnectedWallet } | null = null;
  let sponsorBusy = false;
  let walletBusy: WalletOffer | null = null;
  let running = false;
  let finished = false;
  let disposed = false;
  let sponsorGeneration = 0;
  let walletGeneration = 0;
  let controller: AbortController | null = null;
  let pendingClick: { resolve: () => void; reject: (error: unknown) => void } | null = null;
  const audit: SponsorAuditRecord[] = [];
  const offers = walletOffers();

  // --- Step 1: the fee sponsor -------------------------------------------------------------------
  const demoRadio = h("input", {
    type: "radio",
    id: "sponsor-kind-demo",
    name: "sponsor-kind",
    value: "demo",
    checked: true,
  });
  const localRadio = h("input", {
    type: "radio",
    id: "sponsor-kind-local",
    name: "sponsor-kind",
    value: "local",
  });
  const urlInput = h("input", {
    id: "sponsor-url",
    name: "sponsor-url",
    type: "url",
    inputmode: "url",
    autocomplete: "off",
    spellcheck: "false",
    "aria-describedby": "sponsor-url-help",
  });
  urlInput.value = DEFAULT_SPONSOR_URL;
  const urlField = h("div", { class: "field", id: "sponsor-url-field", hidden: true }, [
    h("label", { for: "sponsor-url" }, ["Sponsor process URL"]),
    urlInput,
    h("p", { id: "sponsor-url-help", class: "help" }, [
      "Where ",
      h("code", {}, ["dustin sponsor serve"]),
      " listens on this computer (127.0.0.1 or localhost only), started with this page's origin allowed.",
    ]),
  ]);
  const sponsorButton = h("button", { type: "button", id: "sponsor-connect" }, [
    "Start the demo sponsor",
  ]);
  const sponsorReset = h("button", { type: "button", id: "sponsor-reset", hidden: true }, [
    "Choose another sponsor",
  ]);
  const sponsorStatus = h("div", {
    id: "sponsor-status",
    class: "step-status",
    role: "status",
    "aria-live": "polite",
  });
  const sponsorDetails = h("div", { id: "sponsor-details" });
  const sponsorChoice = h("fieldset", { id: "sponsor-choice" }, [
    h("legend", {}, ["Who pays the fees"]),
    h("div", { class: "check" }, [
      demoRadio,
      h("label", { for: "sponsor-kind-demo" }, [
        h("strong", {}, ["Demo sponsor in this tab."]),
        " A throwaway testnet account, made in a worker of this page and funded by Friendbot. It lasts until you leave the page; nothing about it is kept.",
      ]),
    ]),
    h("div", { class: "check" }, [
      localRadio,
      h("label", { for: "sponsor-kind-local" }, [
        h("strong", {}, ["Your sponsor process."]),
        " ",
        h("code", {}, ["dustin sponsor serve"]),
        " on this computer, paying with your own funded testnet account.",
      ]),
    ]),
  ]);
  const sponsorStep = h("section", { class: "step", "aria-labelledby": "sponsor-step-heading" }, [
    h("h3", { id: "sponsor-step-heading" }, ["1. A fee sponsor"]),
    text(
      "p",
      "The sponsor signs a fee bump around each transaction and pays its fee; it never signs for the account. It follows the published policy: the close's operations only, a fee cap, a budget per close and per day.",
      "help",
    ),
    sponsorChoice,
    urlField,
    h("div", { class: "actions" }, [sponsorButton, sponsorReset]),
    sponsorStatus,
    sponsorDetails,
  ]);

  // --- Step 2: the wallet --------------------------------------------------------------------------
  const walletStatus = h("div", {
    id: "wallet-status",
    class: "step-status",
    role: "status",
    "aria-live": "polite",
  });
  const walletReset = h("button", { type: "button", id: "wallet-reset", hidden: true }, [
    "Use another wallet",
  ]);
  const walletButtons = new Map<WalletOffer, HTMLButtonElement>();
  const walletAvailable = new Map<WalletOffer, boolean>();
  const walletList = h(
    "ul",
    { class: "wallets", id: "wallet-list" },
    offers.map((offer) => {
      const button = h(
        "button",
        { type: "button", "data-wallet": offer.module.productId, disabled: true },
        [`Connect ${offer.label}`],
      );
      button.addEventListener("click", () => void connectTheWallet(offer));
      walletButtons.set(offer, button);
      const availability = h("span", { class: "availability" }, ["checking..."]);
      void isWalletAvailable(offer.module).then((available) => {
        walletAvailable.set(offer, available);
        availability.textContent = available
          ? offer.opensWindow
            ? "opens its site in a new window"
            : "found in this browser"
          : "not found in this browser";
        refresh();
      });
      return h("li", {}, [
        button,
        " ",
        availability,
        " ",
        h("a", { href: offer.module.productUrl, target: "_blank", rel: "noopener noreferrer" }, [
          `about ${offer.module.productName}`,
        ]),
      ]);
    }),
  );
  const walletStep = h("section", { class: "step", "aria-labelledby": "wallet-step-heading" }, [
    h("h3", { id: "wallet-step-heading" }, ["2. The wallet that holds the account"]),
    h("p", { class: "help" }, [
      "Connect the wallet that holds ",
      h("code", {}, [shown.account]),
      ", set to the testnet. It signs each transaction of the close; this page never sees its key.",
    ]),
    walletList,
    walletReset,
    walletStatus,
  ]);

  // --- Step 3: the confirmation --------------------------------------------------------------------
  const summary = h("ul", { class: "close-summary", id: "close-summary" });
  // No maxlength: a pasted " DH2C " keeps its four characters, and the comparison trims it.
  const typed = h("input", {
    id: "confirm-tail",
    name: "confirm-tail",
    type: "text",
    autocomplete: "off",
    autocapitalize: "characters",
    spellcheck: "false",
    "aria-describedby": "close-why",
  });
  const closeButton = h("button", { type: "button", id: "close-button", class: "danger" }, [
    "Close the account",
  ]);
  const closeWhy = h("p", { id: "close-why", class: "help", "aria-live": "polite" });
  // Offered when only a new plan can help: the account changed since the plan on the page.
  const gatePlanAgain = h("button", { type: "button", id: "gate-plan-again", hidden: true }, [
    "Plan again",
  ]);
  gatePlanAgain.addEventListener("click", () => host.planAgain());
  const confirmStep = h("section", { class: "step", "aria-labelledby": "confirm-step-heading" }, [
    h("h3", { id: "confirm-step-heading" }, ["3. Confirm and close"]),
    summary,
    h("div", { class: "field" }, [
      h("label", { for: "confirm-tail" }, [
        "Type the last 4 characters of the destination to confirm",
      ]),
      typed,
    ]),
    h("div", { class: "actions" }, [closeButton]),
    closeWhy,
    gatePlanAgain,
  ]);

  // --- The run and the receipt ---------------------------------------------------------------------
  const runHeading = h("h3", { id: "run-heading", tabindex: "-1" }, ["The close"]);
  const runStatus = h("p", { id: "run-status", role: "status", "aria-live": "polite" });
  const runRows = h("ol", { class: "run-rows", id: "run-rows" });
  const runNotes = h("div", { class: "run-notes" });
  const signButton = h("button", { type: "button", id: "sign-button" }, ["Sign"]);
  const signBox = h("div", { class: "sign-box", hidden: true }, [
    text(
      "p",
      "This wallet opens its own site in a new window for each signature, and a browser opens a window only right after a click. Sign within two minutes: the transaction is valid for two minutes from when it was built, and a later signature makes the close build it again and ask once more.",
    ),
    signButton,
  ]);
  const stopButton = h("button", { type: "button", id: "stop-button" }, ["Stop the close"]);
  const receipt = h("div", { id: "receipt" });
  const runStep = h(
    "section",
    { class: "step run", hidden: true, "aria-labelledby": "run-heading" },
    [
      runHeading,
      runStatus,
      runRows,
      signBox,
      h("div", { class: "actions" }, [stopButton]),
      runNotes,
      receipt,
    ],
  );

  const element = h("div", { class: "panel" }, [
    h("p", { class: "panel-warning", role: "note" }, [
      h("strong", {}, ["This is a real close on the testnet."]),
      " Offers are cancelled, balances are sold or returned, trustlines and data entries are removed, and the account is merged into the destination; a merge cannot be undone. Your wallet signs each transaction, the sponsor signs only the fee bump around it and pays the fees, and this page never asks for a secret key.",
    ]),
    sponsorStep,
    walletStep,
    confirmStep,
    runStep,
  ]);
  container.replaceChildren(element);

  // --- Behaviour -----------------------------------------------------------------------------------
  const say = (target: HTMLElement, message: string) =>
    target.replaceChildren(document.createTextNode(message));
  const sayError = (target: HTMLElement, error: unknown) =>
    target.replaceChildren(renderError(describeError(error)));

  function onKindChange(): void {
    sponsorKind = localRadio.checked ? "local" : "demo";
    urlField.hidden = sponsorKind !== "local";
    sponsorButton.textContent =
      sponsorKind === "demo" ? "Start the demo sponsor" : "Connect to the sponsor process";
  }
  demoRadio.addEventListener("change", onKindChange);
  localRadio.addEventListener("change", onKindChange);

  function closeDemo(): void {
    demo?.close();
    demo = null;
  }

  function resetSponsor(): void {
    sponsorGeneration++;
    sponsorBusy = false;
    closeDemo();
    sponsor = null;
    approved = null;
    audit.length = 0;
    sponsorDetails.replaceChildren();
    sponsorStatus.replaceChildren();
    if (!running && !finished) {
      // A close that did not start (no report) left its error here; a new sponsor starts afresh.
      runStep.hidden = true;
      runStatus.replaceChildren();
      runRows.replaceChildren();
      runNotes.replaceChildren();
      receipt.replaceChildren();
    }
    refresh();
  }

  function onDemoNotice(generation: number, notice: WorkerNotice): void {
    if (generation !== sponsorGeneration) return;
    if (notice.type === "audit") {
      audit.push(notice.record);
      return;
    }
    const key = notice.sponsor;
    const messages: Record<typeof notice.step, string> = {
      keypair: `Made a throwaway testnet key in the worker: ${key}.`,
      friendbot: `Asking Friendbot to fund ${shortAddress(key)} with testnet XLM...`,
      horizon: `Friendbot answered; waiting until Horizon shows ${shortAddress(key)}...`,
      ready: `The demo sponsor ${shortAddress(key)} is funded and applies the policy.`,
    };
    say(sponsorStatus, messages[notice.step]);
  }

  async function connectTheSponsor(): Promise<void> {
    resetSponsor();
    const generation = sponsorGeneration;
    const kind = sponsorKind;
    sponsorBusy = true;
    refresh();
    try {
      let transport: SponsorTransport;
      let url: string | null = null;
      if (kind === "demo") {
        say(sponsorStatus, "Starting the demo sponsor in a worker of this tab...");
        const started = startDemoSponsor((notice) => onDemoNotice(generation, notice));
        demo = started;
        await started.setup();
        transport = started;
      } else {
        url = sponsorBaseUrl(urlInput.value);
        say(sponsorStatus, `Asking the sponsor process at ${url} who it is...`);
        transport = localSponsorTransport(url);
      }
      const connected = await connect(transport);
      if (generation !== sponsorGeneration) return;
      say(sponsorStatus, "Planning again with this sponsor as the fee payer...");
      const plan = await planWithSponsor(shown, connected.info);
      if (generation !== sponsorGeneration) return;
      const state: ConnectedSponsorState = { ...connected, kind, url };
      // Rendered before it is kept: a sponsor the panel could not show is not a connected one.
      sponsorDetails.replaceChildren(renderSponsor(state, plan, shown));
      sponsor = state;
      approved = plan;
      say(
        sponsorStatus,
        `Connected: ${kind === "demo" ? "the demo sponsor" : "your sponsor process"} ${shortAddress(connected.info.sponsor)} pays the fees.`,
      );
    } catch (error) {
      if (generation !== sponsorGeneration) return;
      closeDemo();
      sayError(sponsorStatus, error);
    } finally {
      if (generation === sponsorGeneration) {
        sponsorBusy = false;
        refresh();
      }
    }
  }
  sponsorButton.addEventListener("click", () => void connectTheSponsor());
  sponsorReset.addEventListener("click", () => {
    resetSponsor();
    say(sponsorStatus, "Choose a sponsor, then start or connect it.");
  });

  async function connectTheWallet(offer: WalletOffer): Promise<void> {
    walletGeneration++;
    const generation = walletGeneration;
    wallet = null;
    walletBusy = offer;
    refresh();
    say(
      walletStatus,
      `Waiting for ${offer.label}: approve the request in the wallet${offer.opensWindow ? " (it opens in a new window)" : ""}.`,
    );
    try {
      const connected = await connectWallet(offer.module, shown.account);
      if (generation !== walletGeneration) return;
      wallet = { offer, connected };
      say(
        walletStatus,
        connected.network === "testnet"
          ? `Connected: ${offer.label} holds ${shortAddress(connected.address)} and is set to the testnet.`
          : `Connected: ${offer.label} holds ${shortAddress(connected.address)}. It does not say which network it is on, so each signature it returns is checked against the testnet transaction before it is used.`,
      );
    } catch (error) {
      if (generation !== walletGeneration) return;
      sayError(walletStatus, error);
    } finally {
      if (generation === walletGeneration) {
        walletBusy = null;
        refresh();
      }
    }
  }
  walletReset.addEventListener("click", () => {
    walletGeneration++;
    wallet = null;
    walletBusy = null;
    walletStatus.replaceChildren();
    refresh();
  });

  typed.addEventListener("input", () => refresh());

  function renderSummary(): void {
    const plan = approved ?? shown;
    const n = plan.transactions.length;
    summary.replaceChildren(
      h("li", {}, ["Closes ", h("code", {}, [plan.account]), " on the testnet."]),
      h("li", {}, [
        "Merges it into ",
        h("code", {}, [plan.destination]),
        ": this cannot be undone. Type its last 4 characters below.",
      ]),
      h("li", {}, [
        `${n} transaction${n === 1 ? "" : "s"}: your wallet signs each one, then the sponsor signs the fee bump around it.`,
      ]),
      approved && sponsor
        ? h("li", {}, [feeSentence(approved, sponsor.info)])
        : h("li", {}, ["The fees are set once a sponsor is connected (step 1)."]),
    );
  }

  function gateNow() {
    return closeGate({
      sponsorReady: sponsor !== null,
      approved,
      shownPlanHash: shown.planHash,
      walletReady: wallet !== null,
      typed: typed.value,
      running,
      finished,
    });
  }

  function refresh(): void {
    if (disposed) return;
    const locked = running || finished;
    const chosen = sponsorBusy || sponsor !== null;
    sponsorButton.hidden = sponsor !== null;
    sponsorButton.disabled = locked || sponsorBusy;
    demoRadio.disabled = locked || chosen;
    localRadio.disabled = locked || chosen;
    urlInput.disabled = locked || chosen;
    sponsorReset.hidden = locked || !chosen;
    sponsorReset.textContent = sponsorBusy ? "Cancel" : "Choose another sponsor";
    for (const [offer, button] of walletButtons) {
      button.disabled =
        locked || wallet !== null || walletBusy !== null || walletAvailable.get(offer) !== true;
    }
    walletReset.hidden = locked || (wallet === null && walletBusy === null);
    walletReset.textContent = walletBusy ? "Stop waiting" : "Use another wallet";
    typed.disabled = locked;
    renderSummary();
    const gate = gateNow();
    closeButton.disabled = !gate.enabled;
    say(closeWhy, gate.why);
    gatePlanAgain.hidden = gate.planAgain !== true;
  }

  function onBeforeUnload(event: BeforeUnloadEvent): void {
    // The browser asks before leaving: the close is running and would stop part-way.
    event.preventDefault();
  }

  function waitForClick(
    progress: ProgressState,
    offer: WalletOffer,
    signal: AbortSignal,
  ): Promise<void> {
    // Stopped while the executor read or built: no Sign button, so no window opens after the stop.
    if (signal.aborted) return Promise.reject(stoppedError());
    const row = progress.rows.at(-1);
    signButton.textContent = `Sign transaction ${row ? row.index + 1 : ""} in ${offer.label}`;
    signBox.hidden = false;
    signButton.focus();
    return new Promise<void>((resolve, reject) => {
      pendingClick = { resolve, reject };
    });
  }
  signButton.addEventListener("click", () => {
    const pending = pendingClick;
    pendingClick = null;
    signBox.hidden = true;
    pending?.resolve();
  });

  stopButton.addEventListener("click", () => {
    if (!controller) return;
    stopButton.disabled = true;
    say(runStatus, "Stopping at the next safe point: nothing more is submitted after it.");
    controller.abort("stopped from the page");
    const pending = pendingClick;
    pendingClick = null;
    signBox.hidden = true;
    pending?.reject(stoppedError());
  });

  async function closeTheAccount(): Promise<void> {
    const gate = gateNow();
    if (!gate.enabled || !sponsor || !approved || !wallet) return;
    const plan = approved;
    const theSponsor = sponsor;
    const theWallet = wallet;
    running = true;
    host.onRunningChange(true);
    refresh();
    window.addEventListener("beforeunload", onBeforeUnload);
    const stop = new AbortController();
    controller = stop;
    runStep.hidden = false;
    stopButton.disabled = false;
    stopButton.hidden = false;
    receipt.replaceChildren();
    runRows.replaceChildren();
    runNotes.replaceChildren();
    say(runStatus, "Reading the account again and planning before anything is signed...");
    runHeading.focus();
    const progress = initialProgress();
    const plans: ClosePlan[] = [];
    let latest: CloseReport | null = null;
    let report: CloseReport | null = null;
    let failure: unknown = null;
    const onProgress = (event: ProgressEvent) => {
      if (event.type === "plan") plans.push(event.plan);
      applyProgress(progress, event);
      renderRows(progress, theWallet.offer.label);
      if (event.type === "tx:building") say(runStatus, "Closing: follow each transaction below.");
    };
    try {
      const account = walletSigner(theWallet.offer.module, {
        address: theWallet.connected.address,
        networkPassphrase: TESTNET_PASSPHRASE,
      });
      report = await runClose({
        plan,
        account,
        sponsor: theSponsor,
        onProgress,
        onReport: (copy) => {
          latest = copy;
        },
        ...(theWallet.offer.opensWindow
          ? { beforeWalletSignature: () => waitForClick(progress, theWallet.offer, stop.signal) }
          : {}),
        signal: stop.signal,
      });
    } catch (error) {
      failure = error;
      report = isDustinError(error) && error.report ? error.report : latest;
    } finally {
      running = false;
      // The executor publishes its report before anything else, so a close without one never
      // started: nothing was signed or submitted, and the reader may press the button again.
      finished = report !== null;
      controller = null;
      pendingClick = null;
      signBox.hidden = true;
      stopButton.hidden = true;
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (!disposed) {
        endProgress(progress);
        renderRows(progress, theWallet.offer.label);
        renderReceiptInto(report, failure, plans);
        refresh();
      }
      host.onRunningChange(false);
    }
  }
  closeButton.addEventListener("click", () => void closeTheAccount());

  function planAgainButton(): HTMLButtonElement {
    const again = h("button", { type: "button", id: "plan-again" }, ["Plan again"]);
    again.addEventListener("click", () => host.planAgain());
    return again;
  }

  function renderRows(progress: ProgressState, walletLabel: string): void {
    runRows.replaceChildren(
      ...progress.rows.map((row) =>
        h("li", { "data-state": row.state, "data-key": row.key }, [
          h("strong", {}, [rowTitle(row)]),
          `: ${rowSentence(row, walletLabel)}`,
          row.hash && row.explorerUrl
            ? h("span", { class: "hash" }, [
                " ",
                h("a", { href: row.explorerUrl, target: "_blank", rel: "noopener noreferrer" }, [
                  h("code", {}, [row.hash]),
                ]),
              ])
            : null,
        ]),
      ),
    );
    runNotes.replaceChildren(...progress.notes.map((note) => text("p", note, "help")));
  }

  function renderReceiptInto(
    report: CloseReport | null,
    failure: unknown,
    plans: ClosePlan[],
  ): void {
    const parts: Node[] = [];
    if (failure !== null) parts.push(renderError(describeError(failure)));
    if (report) {
      const outcome = outcomeOf(report);
      say(runStatus, `${outcome.word}: ${outcome.sentence}`);
      parts.push(renderReceipt(report, plans, audit, sponsor));
      if (report.status !== "closed") {
        parts.push(
          h("p", { class: "help" }, [
            outcome.drift
              ? "Plan again to see what the close would do now, then open this panel again."
              : "Plan again: the plan starts from the ledger as it is now, so a new close continues where this one stopped.",
          ]),
          planAgainButton(),
        );
      }
    } else {
      say(runStatus, "The close did not start: nothing was signed or submitted.");
      parts.push(
        h("p", { class: "help" }, [
          "Press “Close the account” to try again, or plan again: the plan starts from the ledger as it is now.",
        ]),
        planAgainButton(),
      );
    }
    receipt.replaceChildren(...parts);
  }

  refresh();

  return {
    element,
    isRunning: () => running,
    dispose() {
      if (running) return false;
      disposed = true;
      sponsorGeneration++;
      walletGeneration++;
      closeDemo();
      window.removeEventListener("beforeunload", onBeforeUnload);
      element.remove();
      return true;
    },
  };
}

/**
 * The summary's sentence on the fees: the bid of the plan made with the sponsor, against the budget
 * that plan was made with, the sponsor's per-close budget or, when that is less, what is left of its
 * budget for the day (run.ts `sponsorFeeLimits()`); within it or not, as the plan says.
 */
function feeSentence(approved: ClosePlan, info: SponsorInfo): string {
  const { totalStroops, baseFeeStroops, budgetStroops, withinBudget } = approved.fees;
  const budget =
    budgetStroops < info.limits.perCloseBudgetStroops
      ? `what is left of its budget for the day, ${xlm(budgetStroops)}`
      : `its per-close budget of ${xlm(budgetStroops)}`;
  const bid = `${xlm(totalStroops)} in all (${baseFeeStroops.toLocaleString("en-US")} stroops per operation)`;
  return withinBudget
    ? `The sponsor pays the fees: a bid of ${bid}, within ${budget}.`
    : `The fee bids, ${bid}, are over ${budget}: this sponsor cannot pay for the close.`;
}

/** The connected sponsor: who it is, whether it signs, its limits, and the plan made with it. */
function renderSponsor(
  sponsor: ConnectedSponsorState,
  approved: ClosePlan,
  shown: ClosePlan,
): HTMLElement {
  const { info } = sponsor;
  const limits = info.limits;
  const facts = h("dl", { class: "facts sponsor-facts" }, [
    h("dt", {}, ["Sponsor"]),
    h("dd", {}, [
      h(
        "a",
        {
          href: `${EXPLORER}/account/${info.sponsor}`,
          target: "_blank",
          rel: "noopener noreferrer",
        },
        [h("code", {}, [info.sponsor])],
      ),
      sponsor.kind === "demo"
        ? " (the demo sponsor: a throwaway key in a worker of this tab)"
        : ` (your sponsor process at ${sponsor.url ?? ""})`,
    ]),
    h("dt", {}, ["Signs"]),
    h("dd", {}, [
      info.enabled ? "yes, the kill switch is off" : "no, the kill switch is on",
      `; fee bumps of the close's operations only (${info.allowedOperations.length} shapes)`,
    ]),
    h("dt", {}, ["Limits"]),
    h("dd", {}, [
      h("ul", {}, [
        h("li", {}, [
          `bid at most ${limits.maxBaseFeeStroops.toLocaleString("en-US")} stroops per operation`,
        ]),
        h("li", {}, [`at most ${xlm(limits.maxFeePerTransactionStroops)} per transaction`]),
        h("li", {}, [`at most ${xlm(limits.perCloseBudgetStroops)} per closing account`]),
        h("li", {}, [
          `at most ${xlm(limits.perDayBudgetStroops)} for all accounts in ${duration(limits.windowSeconds)}; ${xlm(info.spentInWindowStroops)} bid so far`,
        ]),
      ]),
    ]),
    h("dt", {}, ["The plan with it"]),
    h("dd", {}, [
      h("strong", { class: "status-word", "data-status": approved.status.toUpperCase() }, [
        approved.status.toUpperCase(),
      ]),
      `, ${approved.steps.length} step${approved.steps.length === 1 ? "" : "s"} in ${approved.transactions.length} transaction${approved.transactions.length === 1 ? "" : "s"}, a bid of ${xlm(approved.fees.totalStroops)} in all.`,
      approved.planHash !== shown.planHash
        ? " The account changed since the plan above was made, so the close will not run: plan again to see what it would do now."
        : "",
      approved.status !== "closable" && approved.blockers[0]
        ? ` ${approved.blockers[0].code}: ${approved.blockers[0].reason}`
        : "",
    ]),
  ]);
  return facts;
}

/** The receipt: the outcome, the proof, every envelope, the CLI's text and the report JSON. */
function renderReceipt(
  report: CloseReport,
  plans: ClosePlan[],
  audit: SponsorAuditRecord[],
  sponsor: ConnectedSponsorState | null,
): HTMLElement {
  const outcome = outcomeOf(report);
  const anchor = (href: string, label: string) =>
    h("a", { href, target: "_blank", rel: "noopener noreferrer" }, [h("code", {}, [label])]);
  const verification = report.verification;
  const box = h("div", { class: "receipt" }, [
    h("h4", {}, ["Receipt"]),
    h("p", { class: "status-line" }, [
      h("strong", { class: "status-word", "data-status": outcome.word }, [outcome.word]),
      `: ${outcome.sentence}`,
    ]),
    verification
      ? h("p", {}, [
          `Checked at ${verification.checkedAt}${verification.ledger ? ` (ledger ${verification.ledger})` : ""}: Horizon answered ${verification.horizonStatus} for `,
          anchor(verification.accountUrl, verification.accountUrl),
          verification.accountExists ? ", so the account still exists." : ": the account is gone.",
        ])
      : null,
    h("ul", { class: "links" }, [
      h("li", {}, [
        "Account: ",
        anchor(
          report.links?.account.explorer ?? `${EXPLORER}/account/${report.account}`,
          report.account,
        ),
      ]),
      h("li", {}, [
        "Destination: ",
        anchor(
          report.links?.destination.explorer ?? `${EXPLORER}/account/${report.destination}`,
          report.destination,
        ),
      ]),
      h("li", {}, [
        "Fee sponsor: ",
        anchor(`${EXPLORER}/account/${report.feeSponsor}`, report.feeSponsor),
      ]),
    ]),
    report.transactions.length > 0
      ? h(
          "ol",
          { class: "transactions receipt-transactions" },
          report.transactions.map((tx) =>
            // An envelope signed but stopped before its POST is not on any explorer.
            tx.attempts === 0
              ? h("li", {}, [
                  h("code", {}, [tx.hash]),
                  `: signed, never submitted, ${tx.phase}${operationCount(tx.operations)}.`,
                ])
              : h("li", {}, [
                  anchor(tx.explorerUrl, tx.hash),
                  `: ${tx.result}${tx.ledger !== null ? ` in ledger ${tx.ledger}` : ""}, ${tx.phase}${operationCount(tx.operations)}${tx.feeChargedStroops !== null ? `, fee ${xlm(tx.feeChargedStroops)} paid by the sponsor` : ""}.`,
                ]),
          ),
        )
      : null,
    outcome.nothingSubmitted ? text("p", "No transaction was submitted.") : null,
    h("details", {}, [
      h("summary", {}, ["As the CLI prints it"]),
      h("pre", { class: "cli", tabindex: "0" }, [renderReport(report, { plans })]),
    ]),
    h("details", {}, [
      h("summary", {}, ["Report JSON"]),
      h("pre", { class: "json", tabindex: "0" }, [JSON.stringify(report, null, 2)]),
    ]),
    sponsor?.kind === "demo"
      ? h("details", {}, [
          h("summary", {}, [`The demo sponsor's audit log (${audit.length})`]),
          audit.length > 0
            ? h(
                "ol",
                { class: "audit" },
                audit.map((record) =>
                  h("li", {}, [
                    `${record.at}: ${record.decision}`,
                    record.guard ? ` by ${record.guard}` : "",
                    record.feeBumpHash ? `, fee bump ${shortHash(record.feeBumpHash)}` : "",
                    record.feeStroops !== null ? `, bid ${xlm(record.feeStroops)}` : "",
                    record.reason ? `: ${record.reason}` : "",
                  ]),
                ),
              )
            : text("p", "No request reached the sponsor."),
        ])
      : null,
  ]);
  return box;
}

function operationCount(operations: readonly unknown[] | undefined): string {
  if (!operations) return "";
  return `, ${operations.length} operation${operations.length === 1 ? "" : "s"}`;
}

function shortHash(hash: string): string {
  return hash.length > 16 ? `${hash.slice(0, 8)}...${hash.slice(-8)}` : hash;
}
