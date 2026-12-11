// The dashboard's requests reach buzz-agents' API signed as the viewer, for
// that exact URL, method and body; a download link comes back on the relay's
// origin.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { generateSecretKey, getPublicKey, verifyEvent } from "nostr-tools";
import { afterEach, expect, it, vi } from "vitest";
import { ADMIN_ROUTES, serverAdmin } from "./server-admin";

const key = generateSecretKey();
const community = {
  origin: "https://community.example",
  socket: "wss://community.example",
};
const send = (method: string, route: string, body?: unknown) =>
  serverAdmin(community, key, {
    method,
    url: `${ADMIN_ROUTES}${route}`,
    headers: {},
    body: body === undefined ? null : new Response(JSON.stringify(body)).body,
  });

afterEach(() => vi.unstubAllGlobals());

it("signs each request for its URL, method and body", async () => {
  const seen: { url: string; event: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const header = new Headers(init.headers).get("authorization") ?? "";
    seen.push({ url, event: JSON.parse(atob(header.slice("Nostr ".length))) });
    return url.endsWith("/download")
      ? Response.json({ url: "/server-admin/download/abc" })
      : new Response(null, { status: 204 });
  });

  await send("POST", "backup", { enabled: false });
  const link = await send("POST", "backups/b1b5c151/download", {});
  await send("POST", "update", {});
  await send("POST", "check", {});

  const [signed] = seen;
  expect(signed?.url).toBe("https://community.example/server-admin/backup");
  const event = signed?.event as Parameters<typeof verifyEvent>[0];
  expect(verifyEvent(event)).toBe(true);
  expect(event.pubkey).toBe(getPublicKey(key));
  expect(event.tags).toEqual([
    ["u", "https://community.example/server-admin/backup"],
    ["method", "POST"],
    [
      "payload",
      bytesToHex(sha256(new TextEncoder().encode('{"enabled":false}'))),
    ],
  ]);
  expect(seen.slice(2).map((entry) => entry.url)).toEqual([
    "https://community.example/server-admin/update",
    "https://community.example/server-admin/check",
  ]);
  expect(await new Response(link.body).json()).toEqual({
    url: "https://community.example/server-admin/download/abc",
  });
});

it("refuses routes and methods the API doesn't have", async () => {
  vi.stubGlobal("fetch", vi.fn());
  expect((await send("GET", "backups/../../etc")).status).toBe(404);
  expect((await send("POST", "dashboard", {})).status).toBe(405);
  expect((await send("GET", "backup")).status).toBe(405);
  expect(fetch).not.toHaveBeenCalled();
});
