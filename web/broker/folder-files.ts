// The web client's Folder routes (server/files/folders.ts). Folders are
// shared, unversioned directories on the server, each bound to a channel.
// This worker signs one NIP-98 token per community for the relay's
// `POST /query` over the user's memberships request, which the folder server
// sends to the relay to learn the user's channels, and another for the routes
// about whole Folders (memberships.ts); nothing of a Folder is kept in the
// browser. Each route takes `community` (see community.ts).
//   GET  /api/web/folder/folders[?channel]           the user's Folders
//   POST /api/web/folder/folders/create?name&channel a new Folder, yours
//   POST /api/web/folder/folders/bind?folder&channel to another channel
//   POST /api/web/folder/folders/delete?folder       with its files
//   GET  /api/web/folder/list?folder&path            one directory
//   GET  /api/web/folder/count?folder&path           files and bytes inside
//   GET  /api/web/folder/dirs?folder                 subfolder paths
//   GET  /api/web/folder/blob?folder&path[&type][&download]  a file's bytes
//   POST /api/web/folder/upload?folder&path&name[&replace][&job]  body: the file
//   GET  /api/web/folder/upload/progress?folder&job   bytes taken so far
//   POST /api/web/folder/upload/cancel?folder&job
//   POST /api/web/folder/mkdir?folder&path
//   POST /api/web/folder/move?folder&from&to[&create]
//   POST /api/web/folder/delete?folder&path
//   GET  /api/web/folder/sqlite?folder&path&q[&job]   what `q` asks of a SQLite
//                                                    database
//   GET  /api/web/folder/archive/list?folder&path     an archive's entries
//   GET  /api/web/folder/archive/entry?folder&path&entry[&type][&download]
//   GET  /api/web/folder/archive/clashes?folder&path  its files already there
//   POST /api/web/folder/archive/extract?folder&path&to[&clash]&job
//                                                    progress lines as it goes
//   POST /api/web/folder/archive/cancel?folder&job
import { bytesToHex } from "@noble/hashes/utils.js";
import { finalizeEvent, getPublicKey } from "nostr-tools";
import { MEMBERSHIPS, WHOLE } from "../../server/files/memberships.ts";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";

export const FOLDER_ROUTES = "/api/web/folder/";

type Context = { community: Community; key: Uint8Array };

/** The folder server trusts a token for 50 s; a new one well before. */
const TOKEN_REUSE_S = 30;
/** One token at a time per community and user: requests sent together share
 * it, since the relay takes each signed event once and two signed in the
 * same second would otherwise be the same event. */
const tokens = new Map<string, { token: Promise<string>; at: number }>();

export function forgetFolderTokens() {
  tokens.clear();
}

/** The current token, or a new one when it's old or is `refused`. Each service
 * that hands it to the relay has its own, since the relay takes one once. */
export function membershipToken(
  { community, key }: Context,
  refused?: string,
  service: "files" | "whole" | "terminal" = "files",
) {
  const viewer = getPublicKey(key);
  const memberships = MEMBERSHIPS(viewer, service === "whole");
  const cacheKey = `${service} ${community.origin} ${viewer}`;
  const now = Math.floor(Date.now() / 1000);
  const kept = tokens.get(cacheKey);
  if (kept && now - kept.at < TOKEN_REUSE_S) {
    const current = kept.token;
    if (refused === undefined) return current;
    return current.then((value) => {
      if (value !== refused) return value;
      // The first to learn it was refused signs; the rest take theirs.
      const newer = tokens.get(cacheKey)?.token;
      return newer && newer !== current
        ? newer
        : sign(community, key, memberships, cacheKey);
    });
  }
  return sign(community, key, memberships, cacheKey);
}

function sign(
  community: Community,
  key: Uint8Array,
  memberships: string,
  cacheKey: string,
) {
  const at = Math.floor(Date.now() / 1000);
  const signed = (async () => {
    const url = `${community.origin}/query`;
    const payload = bytesToHex(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(memberships),
        ),
      ),
    );
    const event = finalizeEvent(
      {
        kind: 27235,
        created_at: at,
        content: "",
        tags: [
          ["u", url],
          ["method", "POST"],
          ["payload", payload],
          // Two tokens signed in one second are still different events.
          ["nonce", bytesToHex(crypto.getRandomValues(new Uint8Array(8)))],
        ],
      },
      key,
    );
    return btoa(JSON.stringify(event));
  })();
  tokens.set(cacheKey, { token: signed, at });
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
  "upload/progress": "GET",
  "upload/cancel": "POST",
  mkdir: "POST",
  move: "POST",
  delete: "POST",
  sqlite: "GET",
  "archive/list": "GET",
  "archive/entry": "GET",
  "archive/clashes": "GET",
  "archive/extract": "POST",
  "archive/cancel": "POST",
  // Link previews: the folder server reads a public page or image for a member.
  "preview/page": "POST",
  "preview/image": "POST",
};

export const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

export function passOn(response: Response): BrokerResponse {
  const keep = [
    "content-type",
    "content-length",
    "content-range",
    "content-disposition",
    "accept-ranges",
    "cache-control",
    "last-modified",
    "x-content-type-options",
    "x-preview-status",
    "x-preview-location",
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
  const target = `${context.community.origin}/buzz-files/${/^(folders|preview)/.test(route) ? route : `folder/${route}`}?${query}`;
  const range = Object.entries(request.headers).find(
    ([name]) => name.toLowerCase() === "range",
  )?.[1];
  // Kept whole, so a request can go again with a new token.
  const body =
    method === "POST" && request.body
      ? await new Response(request.body).blob()
      : undefined;
  let used = "";
  const send = async (refused?: string) => {
    used = await membershipToken(
      context,
      refused,
      WHOLE.includes(route) ? "whole" : "files",
    );
    return fetch(target, {
      method,
      headers: {
        Authorization: `Nostr ${used}`,
        ...(range ? { Range: range } : {}),
        ...(body ? { "content-type": "application/octet-stream" } : {}),
      },
      ...(body ? { body } : {}),
      redirect: "error",
    });
  };
  try {
    let response = await send();
    // The token was refused (too old, or the folder server restarted and the
    // relay won't take it again): sign anew, once for everyone waiting.
    if (response.status === 401) response = await send(used);
    return passOn(response);
  } catch (error) {
    console.warn(`${request.method} ${path} failed:`, error);
    return json(502, { error: "Unable to reach the folder server." });
  }
}
