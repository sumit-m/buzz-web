// The Server agents plugin's routes (plugins/server-agents). This worker signs
// each request as the owner (NIP-98; it alone holds the key) and passes it to
// buzz-agents' API beside the community's relay (`/server-agents/`), which
// answers only the agents' owner. `community` names the relay (community.ts).
//   GET  /api/web/server-agents/agents                     the server's agents
//   POST /api/web/server-agents/agents/<pubkey>/activate   {auth}
//   POST /api/web/server-agents/agents/<pubkey>/profile    {name, picture}
//   POST /api/web/server-agents/agents/<pubkey>/remove
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent } from "nostr-tools";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";

export const AGENT_ROUTES = "/api/web/server-agents/";

const ROUTE = /^agents(?:\/[0-9a-f]{64}\/(?:activate|profile|remove))?$/;
const MAX_BODY = 64 * 1024;

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

export async function serverAgents(
  community: Community,
  key: Uint8Array,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const path = new URL(request.url, "https://web.invalid").pathname.slice(
    AGENT_ROUTES.length,
  );
  if (!ROUTE.test(path)) return json(404, { error: "Unknown agents route" });
  const method = path === "agents" ? "GET" : "POST";
  if (request.method !== method)
    return json(405, { error: `Use ${method} here` });
  const body =
    method === "POST"
      ? new Uint8Array(await new Response(request.body).arrayBuffer())
      : undefined;
  if (body && body.length > MAX_BODY)
    return json(413, { error: "Request too large" });
  const url = `${community.origin}/server-agents/${path}`;
  const event = finalizeEvent(
    {
      kind: 27235,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [
        ["u", url],
        ["method", method],
        ...(body ? [["payload", bytesToHex(sha256(body))]] : []),
      ],
    },
    key,
  );
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Authorization: `Nostr ${btoa(JSON.stringify(event))}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body } : {}),
    });
  } catch {
    return json(502, { error: "The server's agents can't be reached" });
  }
  // A no-content reply must reach the page without a body, or the service
  // worker can't build its Response.
  const empty = [204, 205, 304].includes(response.status);
  if (empty) await response.body?.cancel();
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers].filter(([name]) =>
      ["content-type", "content-length"].includes(name),
    ),
    body: empty ? null : response.body,
  };
}
