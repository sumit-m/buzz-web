// The community a web client route (/api/web/*) acts on: the page names the
// selected community's relay origin in a `community` query, so a page that
// switched community in place reaches that relay. Without one, the page's own.
import { relayOrigin } from "../../src/features/communities/destination.ts";

export type Community = Readonly<{
  /** The relay's https origin. */
  origin: string;
  /** Its WebSocket URL. */
  socket: string;
}>;

export function communityOf(url: string, own: string): Community {
  const named = new URL(url, "https://web.invalid").searchParams.get(
    "community",
  );
  const origin = named ? relayOrigin(named) : own;
  return { origin, socket: origin.replace(/^https:/, "wss:") };
}
