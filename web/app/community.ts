/** The community our plugins act on: the one selected in the app, which can
 * differ from the page's own once the app switches community in place. Each
 * of our plugins that reaches the web worker's own routes (/api/web/*) or
 * matches this server's links injects upstream's `communityReader` and passes
 * it to `followCommunities`. */
import type { CommunityReader } from "../../src/features/communities/service";
import { communityDestination } from "../../src/features/communities/destination";

let reader: Pick<CommunityReader, "snapshot"> | undefined;

export function followCommunities(next: Pick<CommunityReader, "snapshot">) {
  reader = next;
}

/** The selected community's relay origin, else the page's own. */
export function communityOrigin(): string {
  const selected = reader?.snapshot().selected;
  if (!selected) return location.origin;
  try {
    return communityDestination(selected).url;
  } catch {
    return location.origin;
  }
}

/** `route` (an /api/web/ path) for the selected community: the worker reads
 * `community` to pick the relay; the page's own needs none. */
export function inCommunity(route: string): string {
  const origin = communityOrigin();
  if (origin === location.origin) return route;
  return `${route}${route.includes("?") ? "&" : "?"}community=${encodeURIComponent(origin)}`;
}
