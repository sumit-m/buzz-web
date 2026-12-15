/** The relay session hooks every plugin uses: the plugin host hands plugins
 * a `RelayData`, and these read its ready session. */
import { useSyncExternalStore } from "react";
import type { RelayData } from "../../src/features/relay/service";
import type { RelaySession } from "../../src/features/relay/session";

export function useRelaySession(relay: RelayData): RelaySession | undefined {
  return useRelay(relay).session;
}

/** The ready session, its viewer and its navigation scope. */
export function useRelay(relay: RelayData) {
  const snapshot = useSyncExternalStore(relay.subscribe, relay.snapshot);
  if (snapshot.status !== "ready") return {};
  return {
    session: snapshot.session,
    viewer: snapshot.viewer,
    scope:
      snapshot.viewer && snapshot.origin
        ? { viewer: snapshot.viewer, communityOrigin: snapshot.origin }
        : undefined,
  };
}
