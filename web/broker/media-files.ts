// Databases attached to messages, asked through the file server
// (server/files/sqlite.ts), which reads the upload from the relay with a token
// this worker signs for that file alone.
//   GET /api/web/media/sqlite?blob&q[&job]   what `q` asks of upload `blob`
//                                            (`<sha256>[.ext]`)
import { finalizeEvent } from "nostr-tools";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import type { Community } from "./community.ts";
import { json, passOn } from "./folder-files.ts";

export const MEDIA_ROUTES = "/api/web/media/";

const BLOB = /^([0-9a-f]{64})(\.[a-z0-9]{1,8})?$/;
/** Longer than a query may take; the relay takes at most an hour. */
const TOKEN_S = 10 * 60;

export async function mediaFiles(
  { community, key }: { community: Community; key: Uint8Array },
  request: BrokerRequest,
): Promise<BrokerResponse> {
  const { pathname, searchParams } = new URL(
    request.url,
    "https://web.invalid",
  );
  const [, hash] = BLOB.exec(searchParams.get("blob") ?? "") ?? [];
  if (pathname !== `${MEDIA_ROUTES}sqlite` || request.method !== "GET" || !hash)
    return json(404, { error: "Unknown media route" });
  searchParams.delete("community");
  const now = Math.floor(Date.now() / 1000);
  const token = finalizeEvent(
    {
      kind: 24242,
      created_at: now,
      content: "Get buzz-media",
      tags: [
        ["t", "get"],
        ["x", hash],
        ["expiration", String(now + TOKEN_S)],
        ["server", new URL(community.origin).host],
      ],
    },
    key,
  );
  try {
    return passOn(
      await fetch(
        `${community.origin}/buzz-files/media/sqlite?${searchParams}`,
        {
          headers: { Authorization: `Nostr ${btoa(JSON.stringify(token))}` },
          redirect: "error",
        },
      ),
    );
  } catch (error) {
    console.warn(`GET ${pathname} failed:`, error);
    return json(502, { error: "Unable to reach the file server." });
  }
}
