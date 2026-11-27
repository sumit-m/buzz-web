// POST /api/web/channel/clear {channelId}: asks the relay to clear a channel
// (kind 9010; our relay build removes every message and keeps the channel and
// its members). The relay allows only the channel's owners and admins, and
// upstream's broker has no route for the kind. `community` names the relay
// (community.ts).
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";
import { publishSigned } from "./relay-socket.ts";

export const CHANNEL_ROUTES = "/api/web/channel/";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

export async function channelAdmin(
  community: Community,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  if (
    request.url.split("?")[0] !== `${CHANNEL_ROUTES}clear` ||
    request.method !== "POST"
  )
    return json(404, { error: "Unknown channel route" });
  let channelId: unknown;
  try {
    ({ channelId } = await new Response(request.body).json());
  } catch {
    return json(400, { error: "Invalid request" });
  }
  if (typeof channelId !== "string" || !UUID.test(channelId))
    return json(400, { error: "Invalid channel" });
  try {
    const id = await publishSigned(community.socket, {
      kind: 9010,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [["h", channelId]],
    });
    return json(200, { id });
  } catch (error) {
    return json(409, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
