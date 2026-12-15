// The Buzz service worker: answers the UI's same-origin broker routes by
// forwarding them to the broker worker. It holds no state of its own, so the
// browser may stop and restart it at any time; a page hands it a new port to
// the broker whenever it has none.
import type { Command, Reply } from "./protocol.ts";
import type { BrokerResponse } from "./bridge.ts";

declare const self: ServiceWorkerGlobalScope;

const ROUTES = ["/api/relay/", "/api/builderlab/", "/api/web/"];
const PORT_WAIT_MS = 5_000;
const HEADERS_WAIT_MS = 60_000;
// A body (a Folder upload) gets its headers deadline plus time to send it at
// a slow link's pace.
const SLOWEST_BODY_BYTES_PER_MS = 128;

let port: MessagePort | undefined;
let serial = 0;
const replies = new Map<number, (reply: Reply) => void>();
const portWaiters = new Set<(port: MessagePort) => void>();

// The previous port stays open: requests already sent on it still get their
// replies there. Another tab booting hands over a new port at any time.
function adopt(next: MessagePort) {
  port = next;
  next.onmessage = ({ data }: MessageEvent<Reply>) => {
    const waiting = replies.get(data.id);
    replies.delete(data.id);
    if (waiting) waiting(data);
    else
      lateBody(data)
        ?.cancel()
        .catch(() => {});
  };
  next.start();
  for (const resolve of portWaiters) resolve(next);
  portWaiters.clear();
}

/** The body of a reply nobody waits for any more (it came after its
 * deadline): cancelled, so the broker frees the slot streaming it. */
function lateBody(reply: Reply) {
  if (!reply.ok) return undefined;
  const body = (reply.value as Partial<BrokerResponse> | undefined)?.body;
  return body instanceof ReadableStream ? body : undefined;
}

async function brokerPort(clientId: string): Promise<MessagePort> {
  if (port) return port;
  const client =
    (clientId && (await self.clients.get(clientId))) ||
    (await self.clients.matchAll({ type: "window" }))[0];
  if (!client) throw new Error("No Buzz page is open to reach the broker");
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      portWaiters.delete(done);
      reject(new Error("The broker did not answer"));
    }, PORT_WAIT_MS);
    const done = (value: MessagePort) => {
      clearTimeout(timer);
      resolve(value);
    };
    portWaiters.add(done);
    client.postMessage({ type: "buzz-broker-port-request" });
  });
}

function call(
  target: MessagePort,
  command: Command,
  transfer: Transferable[],
  bodyBytes = 0,
) {
  const id = ++serial;
  return new Promise<Reply>((resolve) => {
    const timer = setTimeout(
      () => {
        replies.delete(id);
        // A port that stops answering belongs to a broker that has gone
        // away; one still taking a body may just be on a slow link.
        if (port === target && !bodyBytes) port = undefined;
        resolve({ id, ok: false, error: "The broker did not answer in time" });
      },
      HEADERS_WAIT_MS + bodyBytes / SLOWEST_BODY_BYTES_PER_MS,
    );
    replies.set(id, (reply) => {
      clearTimeout(timer);
      resolve(reply);
    });
    target.postMessage({ id, ...command }, transfer);
  });
}

function failure(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

async function forward(event: FetchEvent): Promise<Response> {
  const { request } = event;
  const url = new URL(request.url);
  let target: MessagePort;
  try {
    target = await brokerPort(event.clientId || event.resultingClientId);
  } catch (error) {
    return failure(503, String((error as Error).message));
  }
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const blob = hasBody ? await request.blob() : null;
  const body = blob ? blob.stream() : null;
  const reply = await call(
    target,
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
    blob?.size ?? 0,
  );
  if (!reply.ok) return failure(502, reply.error);
  const response = reply.value as BrokerResponse;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("message", (event) => {
  if (event.data?.type === "buzz-broker-port" && event.data.port)
    adopt(event.data.port);
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    !ROUTES.some((route) => url.pathname.startsWith(route))
  )
    return;
  event.respondWith(forward(event));
});
