// The web client's Folder routes (server/repo-files/folders.ts). Folders are
// shared, unversioned directories on the server, each bound to a channel.
// This worker signs one NIP-98 token per community for the relay's
// `POST /query` over the user's memberships request, which the folder server
// sends to the relay to learn the user's channels; nothing of a Folder is kept
// in the browser. Each route takes `community` (see community.ts).
//   GET  /api/web/folder/folders[?channel]           the user's Folders
//   POST /api/web/folder/folders/create?name&channel a new Folder, yours
//   POST /api/web/folder/folders/bind?folder&channel yours, to another channel
//   POST /api/web/folder/folders/delete?folder       yours, with its files
//   GET  /api/web/folder/list?folder&path            one directory
//   GET  /api/web/folder/count?folder&path           files and bytes inside
//   GET  /api/web/folder/dirs?folder[&depth]         subfolder paths
//   GET  /api/web/folder/blob?folder&path[&type][&download]  a file's bytes
//   POST /api/web/folder/upload?folder&path&name[&replace]   body: the file
//   POST /api/web/folder/mkdir?folder&path
//   POST /api/web/folder/move?folder&from&to[&create]
//   POST /api/web/folder/delete?folder&path
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent, getPublicKey } from "nostr-tools";
import { MEMBERSHIPS } from "../../server/repo-files/memberships.ts";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";

export const FOLDER_ROUTES = "/api/web/folder/";

type Context = { community: Community; key: Uint8Array };

/** The folder server trusts a token for 50 s; a new one well before. */
const TOKEN_REUSE_S = 30;
const tokens = new Map<string, { token: string; at: number }>();

export function forgetFolderTokens() {
  tokens.clear();
}

async function token({ community, key }: Context, fresh: boolean) {
  const viewer = getPublicKey(key);
  const url = `${community.origin}/query`;
  const cacheKey = `${url} ${viewer}`;
  const now = Math.floor(Date.now() / 1000);
  const kept = tokens.get(cacheKey);
  if (!fresh && kept && now - kept.at < TOKEN_REUSE_S) return kept.token;
  const payload = bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(MEMBERSHIPS(viewer)),
      ),
    ),
  );
  const event = finalizeEvent(
    {
      kind: 27235,
      created_at: now,
      content: "",
      tags: [
        ["u", url],
        ["method", "POST"],
        ["payload", payload],
      ],
    },
    key,
  );
  const signed = btoa(JSON.stringify(event));
  tokens.set(cacheKey, { token: signed, at: now });
  return signed;
}

const ROUTES: Record<string, "GET" | "POST"> = {
  folders: "GET",
  "folders/create": "POST",
  "folders/bind": "POST",
  "folders/delete": "POST",
  list: "GET",
  count: "GET",
  dirs: "GET",
  blob: "GET",
  upload: "POST",
  mkdir: "POST",
  move: "POST",
  delete: "POST",
};

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

function passOn(response: Response): BrokerResponse {
  const keep = [
    "content-type",
    "content-length",
    "content-range",
    "content-disposition",
    "accept-ranges",
    "cache-control",
    "last-modified",
    "x-content-type-options",
  ];
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers].filter(([name]) => keep.includes(name)),
    body: response.body,
  };
}

/** Answers a /api/web/folder/ request. */
export async function folderFiles(
  context: Context,
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const [path = "", search = ""] = request.url.split("?");
  const route = path.slice(FOLDER_ROUTES.length);
  const method = ROUTES[route];
  if (!method || request.method !== method)
    return json(404, { error: "Unknown folder route" });
  const query = new URLSearchParams(search);
  query.delete("community");
  const target = `${context.community.origin}/repo-files/${route.startsWith("folders") ? route : `folder/${route}`}?${query}`;
  const range = Object.entries(request.headers).find(
    ([name]) => name.toLowerCase() === "range",
  )?.[1];
  // Kept whole, so a request can go again with a new token.
  const body =
    method === "POST" && request.body
      ? await new Response(request.body).blob()
      : undefined;
  const send = async (fresh: boolean) =>
    fetch(target, {
      method,
      headers: {
        Authorization: `Nostr ${await token(context, fresh)}`,
        ...(range ? { Range: range } : {}),
        ...(body ? { "content-type": "application/octet-stream" } : {}),
      },
      ...(body ? { body } : {}),
      redirect: "error",
    });
  try {
    let response = await send(false);
    // The folder server forgot an accepted token (it restarted): sign anew.
    if (response.status === 401) response = await send(true);
    return passOn(response);
  } catch (error) {
    console.warn(`${request.method} ${path} failed:`, error);
    return json(502, { error: "The folder server is unavailable" });
  }
}
