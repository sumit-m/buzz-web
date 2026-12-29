// The web client's own signed-in relay sockets, beside upstream's broker, for
// what the broker has no route for:
// - Live repository pushes. The relay publishes a repository's ref state
//   (kind 30618) after every push, from any pusher; the app's session never
//   asks for that kind. Each watching page gets a stream of lines: `head
//   <oid>`, and `reconnect` after the socket comes back (pushes may have been
//   missed). An event is only a hint: the page reads the repository again
//   through git.
// - Signed events of kinds the broker's signing routes refuse, such as
//   clearing a channel (kind 9010).
// One socket per community's relay, open only while something needs it.
import { type Event, type EventTemplate, finalizeEvent } from "nostr-tools";
import { LOCKED_ERROR } from "./protocol.ts";

const KIND_REPO_STATE = 30618;
const RETRY_MS = [1_000, 5_000, 15_000, 30_000];
/** A watcher's subscription the relay closed (`CLOSED`, or after a refused
 * AUTH) is asked again on its own, the socket left as it is. */
const REQUEST_RETRY_MS = [2_000, 10_000, 30_000, 60_000];
const PUBLISH_TIMEOUT_MS = 15_000;

/** Spreads retries out, so clients that lost the relay together don't all
 * come back at once. */
const jittered = (ms = 30_000) => Math.round(ms * (0.75 + Math.random() * 0.5));

type Watcher = {
  dtag: string;
  id: string;
  send(line: string): void;
  /** Times in a row the relay closed its subscription. */
  refused?: number;
  retry?: ReturnType<typeof setTimeout> | undefined;
};
type Pending = {
  event: Event;
  settle(error: Error | null): void;
};

const encoder = new TextEncoder();
let serial = 0;
let signer: (() => Uint8Array) | undefined;

function sign(template: EventTemplate) {
  if (!signer) throw new Error(LOCKED_ERROR);
  const key = signer();
  try {
    return finalizeEvent(template, key);
  } finally {
    key.fill(0);
  }
}

/** One relay's socket and what waits on it. */
class Link {
  readonly watchers = new Map<string, Watcher>();
  readonly pending = new Map<string, Pending>();
  private socket: WebSocket | undefined;
  ready = false;
  private failures = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly url: string) {}

  private wanted() {
    return this.watchers.size > 0 || this.pending.size > 0;
  }

  request(watcher: Watcher) {
    this.socket?.send(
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

  send(message: unknown[]) {
    this.socket?.send(JSON.stringify(message));
  }

  close() {
    clearTimeout(this.retry);
    this.retry = undefined;
    for (const watcher of this.watchers.values()) {
      clearTimeout(watcher.retry);
      watcher.retry = undefined;
      watcher.refused = 0;
    }
    this.socket?.close();
    this.socket = undefined;
    this.ready = false;
  }

  idle() {
    if (!this.wanted()) this.close();
  }

  /** Settles everything waiting with `error` and closes. */
  fail(error: Error) {
    for (const { settle } of this.pending.values()) settle(error);
    this.pending.clear();
    this.close();
  }

  /** Asks for a closed subscription again, later each time. */
  private refused(watcher: Watcher) {
    const delay =
      REQUEST_RETRY_MS[
        Math.min(watcher.refused ?? 0, REQUEST_RETRY_MS.length - 1)
      ];
    watcher.refused = (watcher.refused ?? 0) + 1;
    clearTimeout(watcher.retry);
    watcher.retry = setTimeout(() => {
      watcher.retry = undefined;
      if (this.ready && this.watchers.get(watcher.id) === watcher)
        this.request(watcher);
    }, jittered(delay));
  }

  connect() {
    clearTimeout(this.retry);
    this.retry = undefined;
    if (this.socket || !this.wanted() || !signer) return;
    const opened = new WebSocket(this.url);
    this.socket = opened;
    let authEvent = "";
    const go = () => {
      if (this.ready || this.socket !== opened) return;
      this.ready = true;
      for (const watcher of this.watchers.values()) this.request(watcher);
      for (const { event } of this.pending.values())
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
            ["relay", this.url],
            ["challenge", message[1]],
          ],
        });
        authEvent = event.id;
        opened.send(JSON.stringify(["AUTH", event]));
        setTimeout(go, 1_000);
      } else if (type === "OK" && message[1] === authEvent) {
        if (message[2] !== true) return;
        if (this.failures)
          for (const watcher of this.watchers.values())
            watcher.send("reconnect");
        this.failures = 0;
        go();
      } else if (type === "OK") {
        const waiting = this.pending.get(String(message[1]));
        if (!waiting) return;
        this.pending.delete(String(message[1]));
        waiting.settle(
          message[2] === true
            ? null
            : new Error(String(message[3] || "The relay refused it.")),
        );
        this.idle();
      } else if (type === "CLOSED") {
        const watcher = this.watchers.get(String(message[1]));
        if (watcher) this.refused(watcher);
      } else if (type === "EOSE") {
        // Taken again after a refusal: pushes may have been missed.
        const watcher = this.watchers.get(String(message[1]));
        if (watcher?.refused) {
          watcher.refused = 0;
          watcher.send("reconnect");
        }
      } else if (type === "EVENT") {
        const event = message[2] as { kind?: number; tags?: string[][] };
        if (event?.kind !== KIND_REPO_STATE) return;
        const watcher = this.watchers.get(String(message[1]));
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
      if (this.socket !== opened) return;
      this.socket = undefined;
      this.ready = false;
      if (!this.wanted()) return;
      this.retry = setTimeout(
        () => this.connect(),
        jittered(RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)]),
      );
      this.failures++;
    };
    opened.onerror = () => opened.close();
  }
}

const links = new Map<string, Link>();

/** The link for a relay's WebSocket URL (`wss://host`). */
function link(relay: string) {
  let found = links.get(relay);
  if (!found) {
    found = new Link(relay);
    links.set(relay, found);
  }
  return found;
}

/** Sets the key every socket signs in with; none locks them all. */
export function configureRelaySocket(key: (() => Uint8Array) | undefined) {
  signer = key;
  if (!key)
    for (const each of links.values()) each.fail(new Error(LOCKED_ERROR));
}

/** A stream of the repository's new heads on `relay` until the reader
 * cancels it. */
export function watchRepository(
  relay: string,
  dtag: string,
): ReadableStream<Uint8Array> {
  const on = link(relay);
  let watcher: Watcher | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(heartbeat);
    if (!watcher) return;
    clearTimeout(watcher.retry);
    on.watchers.delete(watcher.id);
    if (on.ready) on.send(["CLOSE", watcher.id]);
    watcher = undefined;
    on.idle();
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
      on.watchers.set(watcher.id, watcher);
      watcher.send("ready");
      // Lets a stopped reader show up as a failed enqueue.
      heartbeat = setInterval(() => watcher?.send(""), 30_000);
      if (on.ready) on.request(watcher);
      else on.connect();
    },
    cancel: stop,
  });
}

/** Signs `template` with the viewer's key and publishes it to `relay`,
 * resolving once the relay accepts it. */
export function publishSigned(
  relay: string,
  template: EventTemplate,
): Promise<string> {
  return publishEvent(relay, sign(template));
}

/** Publishes an event already signed to `relay`, resolving once the relay
 * accepts it. */
export function publishEvent(relay: string, event: Event): Promise<string> {
  const on = link(relay);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      on.pending.delete(event.id);
      on.idle();
      reject(new Error("Unable to get an answer from the relay."));
    }, PUBLISH_TIMEOUT_MS);
    on.pending.set(event.id, {
      event,
      settle: (error) => {
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(event.id);
      },
    });
    if (on.ready) on.send(["EVENT", event]);
    else on.connect();
  });
}
