// The board's requests reach its service signed as the viewer, and the relay
// read that proves membership only when the service asks for it.
import { generateSecretKey, getPublicKey, verifyEvent } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";
import { BOARD_ROUTES, board } from "./board";

const key = generateSecretKey();
const community = {
  origin: "https://community.example",
  socket: "wss://community.example",
};
const send = (method: string, route: string, body?: unknown) =>
  board(community, key, {
    method,
    url: `${BOARD_ROUTES}${route}`,
    headers: {},
    body: body === undefined ? null : new Response(JSON.stringify(body)).body,
  });
const signed = (header: string | null) => {
  const event = JSON.parse(atob((header ?? "").slice("Nostr ".length)));
  expect(verifyEvent(event)).toBe(true);
  expect(event.pubkey).toBe(getPublicKey(key));
  return Object.fromEntries(event.tags) as Record<string, string>;
};

afterEach(() => vi.unstubAllGlobals());

it("signs each request, and the relay read when the service asks", async () => {
  const seen: Headers[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    seen.push(headers);
    return headers.has("x-relay-authorization")
      ? Response.json({ ok: null })
      : Response.json({ error: "sign" }, { status: 428 });
  });

  expect((await send("POST", "call", { method: "search" })).status).toBe(200);
  expect(seen).toHaveLength(2);
  expect(signed(seen[1]?.get("authorization") ?? null)).toMatchObject({
    u: "https://community.example/buzz-board/call",
    method: "POST",
    payload: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  expect(signed(seen[1]?.get("x-relay-authorization") ?? null)).toMatchObject({
    u: "https://community.example/query",
    method: "POST",
  });
});

it("refuses routes and methods the service doesn't have", async () => {
  vi.stubGlobal("fetch", vi.fn());
  expect((await send("GET", "../server-admin/dashboard")).status).toBe(404);
  expect((await send("GET", "constructor")).status).toBe(404);
  expect((await send("GET", "call")).status).toBe(405);
  expect(fetch).not.toHaveBeenCalled();
});
