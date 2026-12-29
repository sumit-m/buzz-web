// Stands in for src/features/relay/native.ts where the agents service and the
// workflows' agent mentions read a community's NIP-11 document
// (web/vite.config.ts, APP_HOOKS). Upstream asks the desktop app's
// `relay_http`, which a browser doesn't have, so the read always failed and
// Agents could never tell whether the community syncs teams. Here the
// browser fetches the document itself; Buzz relays allow it cross-origin.
import { communityDestination } from "../../src/features/communities/destination";
import { NOT_A_COMMUNITY_ERROR } from "../../src/features/relay/native";

export * from "../../src/features/relay/native";

export async function nativeRelayInfo(community: string, signal?: AbortSignal) {
  const url = new URL(communityDestination(community).url);
  url.protocol = url.protocol === "ws:" ? "http:" : "https:";
  const response = await fetch(url, {
    headers: { Accept: "application/nostr+json" },
    signal: AbortSignal.any([
      ...(signal ? [signal] : []),
      AbortSignal.timeout(30_000),
    ]),
  });
  if (!response.ok) throw new Error("Unable to reach the community.");
  const info: unknown = await response.json().catch(() => undefined);
  if (!info || typeof info !== "object" || Array.isArray(info))
    throw new Error(NOT_A_COMMUNITY_ERROR);
  return info as Record<string, unknown>;
}
