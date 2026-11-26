// The web client's own signed-in relay socket, beside upstream's broker, for
// what the broker has no route for:
// - Live repository pushes. The relay publishes a repository's ref state
//   (kind 30618) after every push, from any pusher; the app's session never
//   asks for that kind. Each watching page gets a stream of lines: `head
//   <oid>`, and `reconnect` after the socket comes back (pushes may have been
//   missed). An event is only a hint: the page reads the repository again
//   through git.
// - Signed events of kinds the broker's signing routes refuse, such as
//   clearing a channel (kind 9010).
// The socket is open only while something needs it.
import { type EventTemplate, finalizeEvent } from "nostr-tools";

const KIND_REPO_STATE = 30618;
const RETRY_MS = [1_000, 5_000, 15_000, 30_000];
const PUBLISH_TIMEOUT_MS = 15_000;

type Watcher = {
  dtag: string;
  id: string;
  send(line: string): void;
};
type Pending = {
  event: ReturnType<typeof finalizeEvent>;
  settle(error: Error | null): void;
};

const encoder = new TextEncoder();
const watchers = new Map<string, Watcher>();
const pending = new Map<string, Pending>();
let socket: WebSocket | undefined;
let ready = false;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let serial = 0;
let relayUrl = "";
let signer: (() => Uint8Array) | undefined;

const wanted = () => watchers.size > 0 || pending.size > 0;

function sign(template: EventTemplate) {
  if (!signer) throw new Error("The Buzz key is locked");
  const key = signer();
  try {
    return finalizeEvent(template, key);
  } finally {
    key.fill(0);
  }
}

function request(watcher: Watcher) {
  socket?.send(
    JSON.stringify([
      "REQ",
      watcher.id,
      {
        kinds: [KIND_REPO_STATE],
        "#d": [watcher.dtag],
        since: Math.floor(Date.now() / 1000) - 5,
      },
    ]),
  );
}

function close() {
  socket?.close();
  socket = undefined;
  ready = false;
}

function idle() {
  if (!wanted()) close();
}

function connect() {
  clearTimeout(retry);
  retry = undefined;
  if (socket || !wanted() || !signer) return;
  const opened = new WebSocket(relayUrl);
  socket = opened;
  let authEvent = "";
  const go = () => {
    if (ready || socket !== opened) return;
    ready = true;
    for (const watcher of watchers.values()) request(watcher);
    for (const { event } of pending.values())
      opened.send(JSON.stringify(["EVENT", event]));
  };
  opened.onmessage = ({ data }) => {
    let message: unknown[];
    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }
    const [type] = message;
    if (type === "AUTH" && typeof message[1] === "string") {
      const event = sign({
        kind: 22242,
        created_at: Math.floor(Date.now() / 1000),
        content: "",
        tags: [
          ["relay", relayUrl],
          ["challenge", message[1]],
        ],
      });
      authEvent = event.id;
      opened.send(JSON.stringify(["AUTH", event]));
      setTimeout(go, 1_000);
    } else if (type === "OK" && message[1] === authEvent) {
      if (message[2] !== true) return;
      if (failures)
        for (const watcher of watchers.values()) watcher.send("reconnect");
      failures = 0;
      go();
    } else if (type === "OK") {
      const waiting = pending.get(String(message[1]));
      if (!waiting) return;
      pending.delete(String(message[1]));
      waiting.settle(
        message[2] === true
          ? null
          : new Error(String(message[3] || "The relay refused it")),
      );
      idle();
    } else if (type === "EVENT") {
      const event = message[2] as { kind?: number; tags?: string[][] };
      if (event?.kind !== KIND_REPO_STATE) return;
      const watcher = watchers.get(String(message[1]));
      const tags = event.tags ?? [];
      const head = tags
        .find(([name]) => name === "HEAD")?.[1]
        ?.replace(/^ref: /, "");
      const oid =
        tags.find(([name]) => name === head)?.[1] ??
        tags.find(([name]) => name?.startsWith("refs/heads/"))?.[1];
      if (watcher && oid && /^[0-9a-f]{40}$/.test(oid))
        watcher.send(`head ${oid}`);
    }
  };
  opened.onclose = () => {
    if (socket !== opened) return;
    socket = undefined;
    ready = false;
    if (!wanted()) return;
    retry = setTimeout(
      connect,
      RETRY_MS[Math.min(failures, RETRY_MS.length - 1)],
    );
    failures++;
  };
  opened.onerror = () => opened.close();
}

export function configureRelaySocket(
  relay: string,
  key: (() => Uint8Array) | undefined,
) {
  relayUrl = relay;
  signer = key;
  if (!key) {
    for (const { settle } of pending.values())
      settle(new Error("The Buzz key is locked"));
    pending.clear();
    close();
  }
}

/** A stream of the repository's new heads until the reader cancels it. */
export function watchRepository(dtag: string): ReadableStream<Uint8Array> {
  let watcher: Watcher | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(heartbeat);
    if (!watcher) return;
    watchers.delete(watcher.id);
    if (ready) socket?.send(JSON.stringify(["CLOSE", watcher.id]));
    watcher = undefined;
    idle();
  };
  return new ReadableStream({
    start(controller) {
      watcher = {
        dtag,
        id: `repo-${++serial}`,
        send: (line) => {
          try {
            controller.enqueue(encoder.encode(`${line}\n`));
          } catch {
            stop();
          }
        },
      };
      watchers.set(watcher.id, watcher);
      watcher.send("ready");
      // Lets a stopped reader show up as a failed enqueue.
      heartbeat = setInterval(() => watcher?.send(""), 30_000);
      if (ready) request(watcher);
      else connect();
    },
    cancel: stop,
  });
}

/** Signs `template` with the viewer's key and publishes it, resolving once
 * the relay accepts it. */
export function publishSigned(template: EventTemplate): Promise<string> {
  const event = sign(template);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(event.id);
      idle();
      reject(new Error("The relay didn't answer"));
    }, PUBLISH_TIMEOUT_MS);
    pending.set(event.id, {
      event,
      settle: (error) => {
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(event.id);
      },
    });
    if (ready) socket?.send(JSON.stringify(["EVENT", event]));
    else connect();
  });
}
