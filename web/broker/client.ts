// Page bootstrap for the web client. Runs before the app: registers the
// service worker, connects the broker worker, hands the service worker a port
// to it, and asks for the passphrase. The app loads once the broker signs.
import "@fontsource-variable/inter/wght.css";
import "./unlock.css";
import type { BrokerResponse } from "./bridge.ts";
import type { BrokerState, Call, Command, Reply } from "./protocol.ts";

const CALL_TIMEOUT_MS = 30_000;

class BrokerUnavailable extends Error {}

function connectBroker() {
  const worker = new SharedWorker(new URL("./worker.ts", import.meta.url), {
    type: "module",
    name: "buzz-broker",
  });
  let serial = 0;
  const waiting = new Map<number, (reply: Reply) => void>();
  let broken: string | undefined;
  worker.onerror = () => {
    broken =
      "The Buzz broker failed to load. Reload the page; if it keeps failing, check the browser console.";
    for (const done of waiting.values())
      done({ id: 0, ok: false, error: broken });
    waiting.clear();
  };
  worker.port.onmessage = ({ data }: MessageEvent<Reply>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  worker.port.start();
  const call = <T>(command: Command, transfer: Transferable[] = []) =>
    new Promise<T>((resolve, reject) => {
      if (broken) return reject(new BrokerUnavailable(broken));
      const id = ++serial;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new BrokerUnavailable("The Buzz broker did not answer."));
      }, CALL_TIMEOUT_MS);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        reply.ok ? resolve(reply.value as T) : reject(new Error(reply.error));
      });
      worker.port.postMessage({ id, ...command } satisfies Call, transfer);
    });
  const attach = (port: MessagePort) =>
    worker.port.postMessage({ type: "attach", port }, [port]);
  return { call, attach };
}

/** The live stream route (`/api/relay/<community>/stream`), sent to the
 * broker worker directly. Through the service worker, a browser that stops
 * the idle service worker (Firefox does, every few minutes) cuts the page's
 * end of the stream without the broker hearing of it; each lost stream then
 * held one of the broker's eight live slots until no new one could open. */
const DIRECT_ROUTE = /^\/api\/relay\/(?:[^/]+\/)?stream$/;

function failedResponse(error: string) {
  return new Response(JSON.stringify({ error }), {
    status: 502,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

function routeLiveStreams(broker: ReturnType<typeof connectBroker>) {
  const original = window.fetch.bind(window);
  const open = new Set<() => void>();
  // A page that goes away ends its streams, so the broker frees their slots.
  addEventListener("pagehide", () => {
    for (const end of [...open]) end();
  });
  /** The broker's body, ended (and the broker told) when the caller aborts. */
  const tracked = (
    source: ReadableStream<Uint8Array>,
    signal: AbortSignal,
  ): ReadableStream<Uint8Array> => {
    const reader = source.getReader();
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const finish = () => {
      open.delete(end);
      signal.removeEventListener("abort", end);
    };
    const end = () => {
      finish();
      reader.cancel(signal.reason).catch(() => {});
      try {
        controller.error(
          signal.reason ?? new DOMException("Aborted", "AbortError"),
        );
      } catch {}
    };
    return new ReadableStream<Uint8Array>({
      start(next) {
        controller = next;
        if (signal.aborted) return end();
        open.add(end);
        signal.addEventListener("abort", end, { once: true });
      },
      async pull(next) {
        const { value, done } = await reader.read();
        if (done) {
          finish();
          next.close();
        } else next.enqueue(value);
      },
      cancel(reason) {
        finish();
        return reader.cancel(reason);
      },
    });
  };
  window.fetch = async (input, init) => {
    const href = input instanceof Request ? input.url : String(input);
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || !DIRECT_ROUTE.test(url.pathname))
      return original(input, init);
    const request = new Request(input, init);
    const { signal } = request;
    signal.throwIfAborted();
    const body =
      request.method !== "GET" && request.method !== "HEAD"
        ? new Blob([await request.arrayBuffer()]).stream()
        : null;
    let response: BrokerResponse;
    try {
      response = await broker.call<BrokerResponse>(
        {
          type: "fetch",
          request: {
            method: request.method,
            url: url.pathname + url.search,
            headers: Object.fromEntries(request.headers),
            body,
          },
        },
        body ? [body] : [],
      );
    } catch (error) {
      return failedResponse(String((error as Error)?.message ?? error));
    }
    if (signal.aborted) {
      await response.body?.cancel(signal.reason).catch(() => {});
      signal.throwIfAborted();
    }
    return new Response(response.body && tracked(response.body, signal), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

async function serviceWorkerReady(): Promise<ServiceWorkerContainer> {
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

function linkServiceWorker(
  container: ServiceWorkerContainer,
  broker: ReturnType<typeof connectBroker>,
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

type FieldOptions = {
  autocomplete: AutoFill;
  placeholder: string;
  spellcheck?: boolean;
};

function field(
  label: string,
  { autocomplete, placeholder, spellcheck }: FieldOptions,
) {
  const wrapper = document.createElement("label");
  wrapper.append(label);
  const element = document.createElement("input");
  element.type = "password";
  element.autocomplete = autocomplete;
  element.placeholder = placeholder;
  if (spellcheck !== undefined) element.spellcheck = spellcheck;
  wrapper.append(element);
  return { wrapper, element };
}

/** The card the sign-in and start-up screens share: the bee and a title, a
 * body, and an optional footer. */
function card(heading: string) {
  const form = document.createElement("form");
  const header = document.createElement("header");
  const mark = Object.assign(document.createElement("img"), {
    src: "/buzz-mark.svg",
    alt: "",
  });
  const title = Object.assign(document.createElement("h1"), {
    textContent: heading,
  });
  header.append(mark, title);
  const body = document.createElement("div");
  body.className = "buzz-unlock-body";
  form.append(header, body);
  return { form, body };
}

const paragraph = (text: string, className: string) =>
  Object.assign(document.createElement("p"), { textContent: text, className });

/** Resolves once the broker holds an unlocked key. */
function unlockScreen(
  broker: ReturnType<typeof connectBroker>,
  initial: BrokerState,
): Promise<BrokerState> {
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.className = "buzz-unlock";
    document.body.append(root);
    let mode: "unlock" | "create" | "import" = initial.stored
      ? "unlock"
      : "create";
    let failure = "";

    const render = () => {
      root.replaceChildren();
      const heading =
        mode === "unlock"
          ? "Unlock Buzz"
          : mode === "create"
            ? "Welcome to Buzz"
            : "Sign in with your key";
      const { form, body } = card(heading);
      form.noValidate = true;
      const error = paragraph(failure, "buzz-unlock-alert");
      error.setAttribute("role", "alert");
      const submit = Object.assign(document.createElement("button"), {
        type: "submit",
        className: "buzz-unlock-primary",
      });
      const secret = field("Private key", {
        autocomplete: "off",
        placeholder: "nsec1…",
        spellcheck: false,
      });
      const password = field(mode === "import" ? "Set password" : "Password", {
        autocomplete: mode === "unlock" ? "current-password" : "new-password",
        placeholder: mode === "unlock" ? "Password" : "At least 8 characters",
      });
      const confirm = field("Confirm password", {
        autocomplete: "new-password",
        placeholder: "Repeat password",
      });
      const footer = document.createElement("footer");
      const offer = (label: string, next: typeof mode) => {
        const button = Object.assign(document.createElement("button"), {
          type: "button",
          textContent: label,
          className: "buzz-unlock-switch",
        });
        button.onclick = () => {
          mode = next;
          failure = "";
          render();
        };
        footer.append(button);
      };

      if (mode === "unlock") {
        submit.textContent = "Unlock";
        body.append(
          paragraph(
            "Enter the password you set for Buzz in this browser.",
            "buzz-unlock-lead",
          ),
          password.wrapper,
        );
        if (failure) password.element.setAttribute("aria-invalid", "true");
        offer("Use a different key", "import");
      } else if (mode === "create") {
        submit.textContent = "Create account";
        body.append(
          paragraph(
            "Buzz creates your account key and keeps it in this browser, locked with a password you choose. The password never leaves this device.",
            "buzz-unlock-lead",
          ),
          password.wrapper,
          confirm.wrapper,
          paragraph(
            "Buzz can’t reset it. If you forget it, sign in again with your private key.",
            "buzz-unlock-hint",
          ),
        );
        offer("I already have a key", "import");
      } else {
        submit.textContent = "Sign in";
        body.append(
          paragraph(
            "Paste your private key. Buzz locks it with a password and keeps it in this browser.",
            "buzz-unlock-lead",
          ),
          secret.wrapper,
          password.wrapper,
          confirm.wrapper,
        );
        if (initial.stored) offer("Back", "unlock");
        else offer("Create a new key", "create");
      }
      body.append(error);
      footer.append(submit);
      form.append(footer);

      form.onsubmit = async (event) => {
        event.preventDefault();
        error.textContent = "";
        for (const input of form.querySelectorAll("input"))
          input.removeAttribute("aria-invalid");
        // Checked here, not by the browser, so no native hints show.
        const problem = (
          [
            [
              mode === "import" && !secret.element.value.trim(),
              secret,
              "Paste your private key.",
            ],
            [
              !password.element.value,
              password,
              mode === "unlock" ? "Enter your password." : "Choose a password.",
            ],
            [
              mode !== "unlock" && password.element.value.length < 8,
              password,
              "Use at least 8 characters.",
            ],
            [
              mode !== "unlock" &&
                password.element.value !== confirm.element.value,
              confirm,
              "The passwords don’t match.",
            ],
          ] as const
        ).find(([failed]) => failed);
        if (problem) {
          const [, input, message] = problem;
          error.textContent = message;
          input.element.setAttribute("aria-invalid", "true");
          input.element.focus();
          return;
        }
        submit.disabled = true;
        submit.textContent =
          mode === "unlock"
            ? "Unlocking…"
            : mode === "create"
              ? "Creating…"
              : "Signing in…";
        try {
          const command: Command =
            mode === "unlock"
              ? { type: "unlock", passphrase: password.element.value }
              : mode === "create"
                ? { type: "create", passphrase: password.element.value }
                : {
                    type: "import",
                    secret: secret.element.value,
                    passphrase: password.element.value,
                  };
          const state = await broker.call<BrokerState>(command);
          secret.element.value = "";
          root.remove();
          resolve(state);
        } catch (reason) {
          failure = (reason as Error).message;
          render();
        }
      };
      root.append(form);
      (form.querySelector("input") as HTMLInputElement | null)?.focus();
    };
    render();
  });
}

function fatal(message: string) {
  const root = document.createElement("div");
  root.className = "buzz-unlock";
  const { form, body } = card("Buzz can’t start");
  body.append(paragraph(message, "buzz-unlock-lead"));
  root.append(form);
  document.body.append(root);
}

/** Browser storage earlier builds of this client filled, which it no longer
 * uses: repository clones and thumbnails (now on the server and in memory),
 * and upstream's on-disk channel cache (now per tab, web/app/persistence.ts). */
const RETIRED_STORES = [
  /^buzz-git-/,
  /^buzz-web-thumbnails$/,
  /^buzz-channel-heads-v1$/,
];

async function dropRetiredStores() {
  if (!indexedDB.databases) return;
  for (const { name } of await indexedDB.databases())
    if (name && RETIRED_STORES.some((pattern) => pattern.test(name)))
      indexedDB.deleteDatabase(name);
}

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
      "This browser lacks service workers or shared workers, which Buzz needs. Use a current Chrome, Edge or Firefox.",
    );
    return;
  }
  if (!window.isSecureContext) {
    fatal("Open Buzz over HTTPS.");
    return;
  }
  await dropRetiredStores().catch(() => {});
  const broker = connectBroker();
  const container = await serviceWorkerReady();
  linkServiceWorker(container, broker);
  let state = await broker.call<BrokerState>({ type: "state" });
  if (!state.viewer) state = await unlockScreen(broker, state);
  routeLiveStreams(broker);
  (globalThis as { __BUZZ_WEB__?: unknown }).__BUZZ_WEB__ = {
    viewer: state.viewer,
    relay: location.origin,
    /** Recent broker warnings and errors, for support and checks. */
    diagnostics: () => broker.call<string[]>({ type: "diagnostics" }),
    lock: () =>
      broker.call<BrokerState>({ type: "lock" }).then(() => location.reload()),
  };
  await import("../../src/main.tsx");
}

boot().catch((error) => fatal(String((error as Error)?.message ?? error)));
