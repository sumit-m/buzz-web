// The agents a community's members see are read signed as the viewer, and
// only read.
import { generateSecretKey, getPublicKey, verifyEvent } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";
import { AGENT_ROUTES, serverAgents } from "./server-agents";

const key = generateSecretKey();
const community = {
  origin: "https://community.example",
  socket: "wss://community.example",
};
const send = (method: string, route: string) =>
  serverAgents(community, key, {
    method,
    url: `${AGENT_ROUTES}${route}`,
    headers: {},
    body: null,
  });

afterEach(() => vi.unstubAllGlobals());

it("reads the community's agents as the viewer", async () => {
  const fetched = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json([]),
  );
  vi.stubGlobal("fetch", fetched);
  expect((await send("GET", "directory")).status).toBe(200);
  const [url, init] = fetched.mock.calls[0] ?? [];
  expect(url).toBe("https://community.example/server-agents/directory");
  const header = new Headers(init?.headers).get("authorization") ?? "";
  const event = JSON.parse(atob(header.slice("Nostr ".length)));
  expect(verifyEvent(event)).toBe(true);
  expect(event.pubkey).toBe(getPublicKey(key));

  expect((await send("POST", "directory")).status).toBe(405);
  expect((await send("GET", "directory/agents")).status).toBe(404);
  expect(fetched).toHaveBeenCalledTimes(1);
});
