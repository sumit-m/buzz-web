// The task board (plugins/board). This worker signs each request as the viewer
// (NIP-98) and passes it to the board service beside the community's relay
// (`/buzz-board/`, sumit-m/buzz-board), which answers a member with their own
// board. It learns who is a member from the relay: when it asks (428), the
// request goes again with a small relay read signed too, which it sends on.
//   GET  /api/web/board/state[?since=<version>]   everything on the board
//   POST /api/web/board/call                      {method, args}
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, randomBytes } from "@noble/hashes/utils.js";
import { finalizeEvent, getPublicKey } from "nostr-tools";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";

export const BOARD_ROUTES = "/api/web/board/";

const METHODS: Record<string, "GET" | "POST"> = { state: "GET", call: "POST" };
const VERSION = /^[\w-]{1,80}$/;
const MAX_BODY = 1024 * 1024;

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

function sign(key: Uint8Array, url: string, method: string, body?: Uint8Array) {
  const event = finalizeEvent(
    {
      kind: 27235,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [
        ["u", url],
        ["method", method],
        ...(body ? [["payload", bytesToHex(sha256(body))]] : []),
        // The relay takes each signed event once; two signed in the same
        // second would otherwise be the same event.
        ["nonce", bytesToHex(randomBytes(8))],
      ],
    },
    key,
  );
  return `Nostr ${btoa(JSON.stringify(event))}`;
}

/** The relay read the service sends to learn that the viewer is a member:
 * exactly these bytes (`member_query` in its `auth.rs`). */
const memberQuery = (viewer: string) =>
  new TextEncoder().encode(`[{"kinds":[0],"authors":["${viewer}"],"limit":1}]`);

export async function board(
  community: Community,
  key: Uint8Array,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const asked = new URL(request.url, "https://web.invalid");
  const route = asked.pathname.slice(BOARD_ROUTES.length);
  const method = Object.hasOwn(METHODS, route) ? METHODS[route] : undefined;
  if (!method) return json(404, { error: "Unknown board route" });
  if (request.method !== method)
    return json(405, { error: `Use ${method} here` });
  const since = asked.searchParams.get("since") ?? "";
  const query =
    route === "state" && VERSION.test(since) ? `?since=${since}` : "";
  const body =
    method === "POST"
      ? new Uint8Array(await new Response(request.body).arrayBuffer())
      : undefined;
  if (body && body.length > MAX_BODY)
    return json(413, { error: "Request too large" });

  const url = `${community.origin}/buzz-board/${route}${query}`;
  const send = (member?: string) =>
    fetch(url, {
      method,
      headers: {
        Authorization: sign(key, url, method, body),
        ...(member ? { "X-Relay-Authorization": member } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
    });
  let response: Response;
  try {
    response = await send();
    if (response.status === 428) {
      await response.body?.cancel();
      const read = memberQuery(getPublicKey(key));
      response = await send(
        sign(key, `${community.origin}/query`, "POST", read),
      );
    }
  } catch {
    return json(502, { error: "The board cannot be reached" });
  }
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers].filter(([name]) =>
      ["content-type", "content-length"].includes(name),
    ),
    body: response.body,
  };
}
