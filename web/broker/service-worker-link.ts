// The service worker: registered, handed a port to the broker worker, and
// watched for a newer web app.
import type { Broker } from "./broker-link.ts";

export async function serviceWorkerReady(): Promise<ServiceWorkerContainer> {
  const container = navigator.serviceWorker;
  await container.register("/sw.js", { scope: "/" });
  await container.ready;
  if (!container.controller)
    await new Promise<void>((resolve) => {
      container.addEventListener("controllerchange", () => resolve(), {
        once: true,
      });
      setTimeout(resolve, 3_000);
    });
  if (!container.controller) {
    // A hard reload bypasses the service worker; a normal load restores it.
    location.reload();
    await new Promise(() => {});
  }
  return container;
}

export function linkServiceWorker(
  container: ServiceWorkerContainer,
  broker: Broker,
) {
  const send = () => {
    const channel = new MessageChannel();
    broker.attach(channel.port1);
    container.controller?.postMessage(
      { type: "buzz-broker-port", port: channel.port2 },
      [channel.port2],
    );
  };
  container.addEventListener("message", (event) => {
    if (event.data?.type === "buzz-broker-port-request") send();
  });
  container.addEventListener("controllerchange", send);
  send();
}

const VERSION_CHECK_MS = 60 * 60_000;
const VERSION_RECHECK_MS = 5 * 60_000;

/** This page's app script, as index.html names it (hashed per build). */
const appScript = (html: Document | string) => {
  const doc =
    typeof html === "string"
      ? new DOMParser().parseFromString(html, "text/html")
      : html;
  return (
    doc
      .querySelector<HTMLScriptElement>('script[type="module"][src]')
      ?.getAttribute("src") ?? ""
  );
};

/** A newer web app than this page runs: after a server update, a bar offers
 * Reload instead of reloading by itself (a reload asks for the password once
 * when the broker changed, and someone may be typing). Checked when a new
 * service worker takes over, when the tab comes back into view (at most
 * every 5 minutes) and hourly; the service worker is asked to update too. */
export function offerNewVersion(container: ServiceWorkerContainer) {
  const running = appScript(document);
  let checked = 0;
  const check = async () => {
    checked = Date.now();
    void container
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => {});
    try {
      const response = await fetch("/", { cache: "no-store" });
      if (!response.ok) return;
      const served = appScript(await response.text());
      if (served && running && served !== running) showNewVersion();
    } catch {}
  };
  container.addEventListener("controllerchange", () => void check());
  document.addEventListener("visibilitychange", () => {
    if (
      document.visibilityState === "visible" &&
      Date.now() - checked > VERSION_RECHECK_MS
    )
      void check();
  });
  setInterval(() => void check(), VERSION_CHECK_MS);
}

function showNewVersion() {
  if (document.querySelector(".buzz-new-version")) return;
  const bar = document.createElement("div");
  bar.className = "buzz-new-version text-body-sm";
  bar.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = "A new version of Buzz is available.";
  // The shared Button's markup, so it looks like every other.
  const reload = document.createElement("button");
  reload.type = "button";
  reload.className = "buzz-button";
  reload.dataset.buzzUi = "";
  reload.dataset.variant = "prominent";
  reload.dataset.size = "sm";
  const label = document.createElement("span");
  label.className = "buzz-button-label";
  label.textContent = "Reload";
  reload.append(label);
  reload.addEventListener("click", () => location.reload());
  bar.append(text, reload);
  document.body.append(bar);
}
