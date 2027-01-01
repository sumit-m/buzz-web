// LOCAL DIVERGENCE (buzz-web): who creates channels, groups, repositories and
// Folders. The community sets it (kind 9039, General settings), its
// relay says it in NIP-11 and enforces it, for Folders with the server of the
// Folders. Here the buttons that would be refused are left out.
import { useSyncExternalStore } from "react";
import type { Creators } from "../../src/features/communities/admin-protocol";
import { communityDestination } from "../../src/features/communities/destination";
import type { RelayData } from "../../src/features/relay/service";
import { createListeners } from "../../plugins/shared/store";
import { followCommunity } from "./follow-community";
import { isGuest, maintains, onGuestChange } from "./guest";

/** What each community said last. */
const said = new Map<string, Creators>();
const keyOf = (of: string) => communityDestination(of).id;
let community: string | undefined;
let following = false;
const listeners = createListeners();
onGuestChange(listeners.tell);

/** The setting as `of` said it: on connecting, or accepting a change. */
export function keepCreators(of: string, creators: Creators) {
  said.set(keyOf(of), creators);
  listeners.tell();
}

/** Whether the person may create channels and the like in the open community.
 * No, while that is being read: a button may appear, but not vanish. */
export function mayCreate(): boolean {
  if (!following) return true;
  if (isGuest() || !community) return false;
  return said.get(keyOf(community)) === "members" || maintains() === true;
}

export const useMayCreate = () =>
  useSyncExternalStore(listeners.subscribe, mayCreate, mayCreate);

export const useCreators = (of: string | undefined) =>
  useSyncExternalStore(listeners.subscribe, () =>
    of ? said.get(keyOf(of)) : undefined,
  );

/** Follows the community that is open; each connection says the setting. */
export function watchCreation(relay: RelayData) {
  following = true;
  const stop = followCommunity(relay, {
    opened(next) {
      community = next;
      listeners.tell();
    },
    connected({ session }, open) {
      keepCreators(open, session.creators ?? "members");
      return undefined;
    },
  });
  return () => {
    stop();
    following = false;
    community = undefined;
  };
}
