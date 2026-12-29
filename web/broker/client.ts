// Page bootstrap for the web client. Runs before the app: registers the
// service worker, connects the broker worker, hands the service worker a port
// to it, and asks for the passphrase. The app loads once the broker signs.
import "@fontsource-variable/inter/wght.css";
import "./unlock.css";
import { connectBroker } from "./broker-link.ts";
import type { BuzzWeb } from "./buzz-web.ts";
import { routeLiveStreams } from "./live-routes.ts";
import type { BrokerState } from "./protocol.ts";
import {
  linkServiceWorker,
  offerNewVersion,
  serviceWorkerReady,
} from "./service-worker-link.ts";
import { fatal, inviteFromAddress, unlockScreen } from "./unlock-screen.ts";

/** 0.X's look until the viewer changes it in Settings: dark (One Dark, see
 * web/app/theme.css), the blue accent, flat, left-aligned message rows, and
 * threads, profiles and links in the side pane. The keys are upstream's
 * APPEARANCE_KEY, ACCENT_KEY, DENSITY_KEY and thread-preferences.ts's. */
const APPEARANCE_DEFAULTS: Record<string, string> = {
  "buzz-appearance.v1": "dark",
  "buzz-accent.v1": "cobalt",
  "buzz-message-density.v1": "compact",
  "buzz-thread-placement.v1": "side",
};

function defaultAppearance() {
  try {
    for (const [key, value] of Object.entries(APPEARANCE_DEFAULTS))
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  } catch {}
}

async function boot() {
  defaultAppearance();
  if (!("serviceWorker" in navigator) || typeof SharedWorker === "undefined") {
    fatal(
      "Unable to run Buzz in this browser. Use a current version of Chrome, Edge or Firefox.",
    );
    return;
  }
  if (!window.isSecureContext) {
    fatal("Buzz needs a secure connection. Open this page with https://.");
    return;
  }
  const broker = connectBroker();
  const container = await serviceWorkerReady();
  linkServiceWorker(container, broker);
  offerNewVersion(container);
  const linkedCode = inviteFromAddress();
  let state = await broker.call<BrokerState>({ type: "state" });
  if (!state.viewer) state = await unlockScreen(broker, state, linkedCode);
  routeLiveStreams(broker);
  (globalThis as { __BUZZ_WEB__?: BuzzWeb }).__BUZZ_WEB__ = {
    viewer: state.viewer,
    relay: location.origin,
    diagnostics: () => broker.call<string[]>({ type: "diagnostics" }),
    revealKey: (passphrase: string) =>
      broker.call<string>({ type: "reveal", passphrase }),
    verifyPassword: (passphrase: string) =>
      broker.call<boolean>({ type: "verify", passphrase }),
  } satisfies BuzzWeb;
  await import("../../src/main.tsx");
}

boot().catch((error) => fatal(String((error as Error)?.message ?? error)));
