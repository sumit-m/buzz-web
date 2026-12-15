// The page's live routes, sent to the broker worker directly instead of
// through the service worker.
import type { BrokerResponse } from "./bridge.ts";
import type { Broker } from "./broker-link.ts";

/** The long-lived routes, the live stream (`/api/relay/<community>/stream`)
 * and a repository's head watch (`/api/web/repo/watch`), sent to the broker
 * worker directly. Through the service worker, a browser that stops the idle
 * service worker (Firefox does, every few minutes) cuts the page's end
 * without the broker hearing of it: each lost stream held one of the
 * broker's eight live slots until no new one could open, and each lost watch
 * kept its timer and relay subscription. */
const DIRECT_ROUTE =
  /^(?:\/api\/relay\/(?:[^/]+\/)?stream|\/api\/web\/repo\/watch)$/;

function failedResponse(error: string) {
  return new Response(JSON.stringify({ error }), {
    status: 502,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

export function routeLiveStreams(broker: Broker) {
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
