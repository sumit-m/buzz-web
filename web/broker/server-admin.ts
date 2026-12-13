// The owner's dashboard (plugins/dashboard). This worker signs each request
// as the viewer (NIP-98) and passes it to buzz-agents' API beside the
// community's relay (`/server-admin/`), which answers only the community's
// owner, and backups only the owner of every community on that server.
//   GET  /api/web/server-admin/dashboard        everything the page shows
//   GET  /api/web/server-admin/attention        why the icon shows a dot
//   GET  /api/web/server-admin/backups          the backup section
//   GET  /api/web/server-admin/job              a restore's progress
//   POST /api/web/server-admin/backup           {enabled}
//   POST /api/web/server-admin/backups/<id>/download        {url}: a link
//        the browser fetches itself, once, within 10 minutes
//   POST /api/web/server-admin/backups/<id>/restore
//   POST /api/web/server-admin/upload           {size} → {url}: a link the
//        browser sends the backup file to itself, once, within an hour
//   POST /api/web/server-admin/restore-file     restores the uploaded backup
//   POST /api/web/server-admin/update           installs every newer release
//   POST /api/web/server-admin/check            asks GitHub for the latest
//        releases now (the Packages section's Refresh)
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent } from "nostr-tools";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";

export const ADMIN_ROUTES = "/api/web/server-admin/";

const READS = /^(dashboard|attention|backups|job)$/;
const WRITES =
  /^(backup|upload|restore-file|update|check|backups\/[0-9a-f]{8,64}\/(download|restore))$/;
const MAX_BODY = 16 * 1024;

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

export async function serverAdmin(
  community: Community,
  key: Uint8Array,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const path = new URL(request.url, "https://web.invalid").pathname.slice(
    ADMIN_ROUTES.length,
  );
  const method = READS.test(path) ? "GET" : WRITES.test(path) ? "POST" : null;
  if (!method) return json(404, { error: "Unknown dashboard route" });
  if (request.method !== method)
    return json(405, { error: `Use ${method} here` });
  const body =
    method === "POST"
      ? new Uint8Array(await new Response(request.body).arrayBuffer())
      : undefined;
  if (body && body.length > MAX_BODY)
    return json(413, { error: "Request too large" });
  const url = `${community.origin}/server-admin/${path}`;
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
    return json(502, { error: "The server cannot be reached" });
  }
  if (response.ok && (path.endsWith("/download") || path === "upload")) {
    // The link is the API's; the page opens it on the relay's origin.
    const { url: link } = (await response.json()) as { url: string };
    return json(200, { url: `${community.origin}${link}` });
  }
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
