// The Server agents plugin's routes (plugins/server-agents). This worker signs
// each request as the viewer (NIP-98; it alone holds the key) and passes it to
// buzz-agents' API beside the community's relay (`/server-agents/`), which
// answers only the agents' owner, and any member for the directory.
// `community` names the relay (community.ts).
//   GET  /api/web/server-agents/directory                  who owns and may use each
//   GET  /api/web/server-agents/agents                     the server's agents
//   POST /api/web/server-agents/agents/<pubkey>/activate   {auth}
//   POST /api/web/server-agents/agents                     a new agent
//   GET  /api/web/server-agents/harnesses                  each harness's state
//   GET  /api/web/server-agents/harnesses/<id>/offer?model what it offers now
//   POST /api/web/server-agents/agents/<pubkey>/edit|delete|disable|enable
//   GET  /api/web/server-agents/agents/<pubkey>/runtime    its unit and setup
//   POST /api/web/server-agents/agents/<pubkey>/restart
//   GET  /api/web/server-agents/agents/<pubkey>/log?lines=N
//   POST /api/web/server-agents/agents/<pubkey>/start|stop|restart
//   POST /api/web/server-agents/agents/<pubkey>/cancel     {channelId}
//   GET|POST /api/web/server-agents/agents/<pubkey>/instructions  {instructions}
//   GET|POST /api/web/server-agents/agents/<pubkey>/settings  who instructs it,
//            conversation context, parallel turns and effort
// Cancel (a running turn) doesn't reach the API: it is an observer control
// frame (kind 24200, NIP-44 to the agent) the owner signs, which buzz-acp
// takes over the relay.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent } from "nostr-tools";
import * as nip44 from "nostr-tools/nip44";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";
import { publishSigned } from "./relay-socket.ts";

export const AGENT_ROUTES = "/api/web/server-agents/";

const ROUTE =
  /^agents(?:\/([0-9a-f]{64})\/(activate|edit|delete|disable|enable|runtime|start|stop|restart|log|cancel|instructions|settings))?$/;
const DIRECTORY = "directory";
const HARNESS_ROUTE = /^harnesses(?:\/([a-z]{1,32})\/offer)?$/;
const READS = new Set(["runtime", "log"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OBSERVER_KIND = 24200;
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
  const asked = new URL(request.url, "https://web.invalid");
  const path = asked.pathname.slice(AGENT_ROUTES.length);
  const harnesses = HARNESS_ROUTE.exec(path);
  const route = harnesses ? null : ROUTE.exec(path);
  if (!route && !harnesses && path !== DIRECTORY)
    return json(404, { error: "Unknown agents route" });
  const [, agent, action] = route ?? [];
  // Instructions and settings are read with GET and replaced with POST; the
  // agents list is read with GET, and a new agent made with POST.
  const method =
    harnesses ||
    path === DIRECTORY ||
    READS.has(action ?? "") ||
    ((!action || action === "instructions" || action === "settings") &&
      request.method === "GET")
      ? "GET"
      : "POST";
  if (request.method !== method)
    return json(405, { error: `Use ${method} here` });
  const body =
    method === "POST"
      ? new Uint8Array(await new Response(request.body).arrayBuffer())
      : undefined;
  if (body && body.length > MAX_BODY)
    return json(413, { error: "Request too large" });
  if (action === "cancel" && agent && body)
    return cancelTurn(community, key, agent, body);
  const lines = asked.searchParams.get("lines");
  const model = asked.searchParams.get("model");
  const query =
    action === "log" && lines
      ? `?lines=${Number(lines) | 0}`
      : harnesses?.[1] && model
        ? `?model=${encodeURIComponent(model)}`
        : "";
  const url = `${community.origin}/server-agents/${path}${query}`;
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
    return json(502, { error: "Unable to reach the server's agents." });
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

/** Asks the agent to cancel the turn it runs in a channel (buzz-acp's
 * `cancel_turn`; it answers with a `control_result` frame). */
async function cancelTurn(
  community: Community,
  key: Uint8Array,
  agent: string,
  body: Uint8Array,
): Promise<BrokerResponse> {
  let channelId: unknown;
  try {
    ({ channelId } = JSON.parse(new TextDecoder().decode(body)));
  } catch {
    return json(400, { error: "Invalid request" });
  }
  if (typeof channelId !== "string" || !UUID.test(channelId))
    return json(400, { error: "Invalid channel" });
  const content = nip44.encrypt(
    JSON.stringify({
      type: "cancel_turn",
      channelId,
      requestId: crypto.randomUUID(),
    }),
    nip44.getConversationKey(key, agent),
  );
  try {
    await publishSigned(community.socket, {
      kind: OBSERVER_KIND,
      created_at: Math.floor(Date.now() / 1000),
      content,
      tags: [
        ["p", agent],
        ["agent", agent],
        ["frame", "control"],
      ],
    });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return { status: 204, statusText: "", headers: [], body: null };
}
