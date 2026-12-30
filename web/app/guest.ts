// LOCAL DIVERGENCE (buzz-web): the app for a guest of the open community, who
// only reads. The relay enforces that; here everything a guest can't use is
// left out. Upstream asks this module in a few places: which plugins run
// (src/plugins/manager.ts), the sidebar, the account menu, Settings and the
// notice under a channel.
import { useSyncExternalStore } from "react";
import {
  MEMBERSHIP_KIND,
  membersFromSnapshot,
} from "../../src/features/communities/roster";
import type { RelayData } from "../../src/features/relay/service";

/** Plugins a guest needs to read messages, and their private key's page. Any
 * other plugin doesn't run for a guest, those added later included. */
const FOR_GUESTS: ReadonlySet<string> = new Set([
  "buzz.channels",
  "buzz.charts",
  "buzz.diffs",
  "buzz.emoji",
  "buzz.identity-naming",
  "buzz.links",
  "buzz.mermaid",
  "buzz.voice-notes",
  "buzz.web-previews",
  "buzz-web.key-backup",
  "buzz-web.viewer",
]);

const SETTINGS_FOR_GUESTS: ReadonlySet<string> = new Set([
  "profile",
  "buzz-web.key-backup/key-backup",
  "leave-community",
  "identity",
  "appearance",
  "notifications",
  "shortcuts",
]);

/** Communities the person was last a guest in, so that a reload starts as one
 * instead of showing everything until the member list is read. */
const REMEMBERED = "buzz-web.guest-of";

function remembered(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(REMEMBERED) ?? "[]");
    return Array.isArray(value)
      ? value.filter((v) => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function remember(community: string, isGuest: boolean) {
  const others = remembered().filter((known) => known !== community);
  try {
    localStorage.setItem(
      REMEMBERED,
      JSON.stringify(isGuest ? [...others, community] : others),
    );
  } catch {
    // Without storage a reload only shows the full app a moment longer.
  }
}

let guest = false;
const listeners = new Set<() => void>();

/** Whether the person is a guest of the open community. */
export const isGuest = () => guest;

export function onGuestChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useGuest = () =>
  useSyncExternalStore(onGuestChange, isGuest, isGuest);

export const runsForReader = (pluginId: string) =>
  !guest || FOR_GUESTS.has(pluginId);

export const settingShownToReader = (section: string) =>
  !guest || SETTINGS_FOR_GUESTS.has(section);

function set(next: boolean) {
  if (next === guest) return;
  guest = next;
  for (const listener of listeners) listener();
}

/** Follows the person's role in the community that is open. */
export function watchGuest(relay: RelayData) {
  let community: string | undefined;
  let connected = "";
  let stopLive: (() => void) | undefined;

  const read = async (key: string) => {
    const { session, viewer } = relay.snapshot();
    const author = session.relayAuthor;
    if (!author || !viewer || !community) return;
    const here = community;
    const events = await session.read(
      [{ kinds: [MEMBERSHIP_KIND], authors: [author], limit: 1 }],
      { fresh: true },
    );
    const latest = [...events].sort((a, b) => b.created_at - a.created_at)[0];
    if (key !== connected || !latest) return;
    const role = membersFromSnapshot(latest, author).find(
      (member) => member.pubkey === viewer,
    )?.role;
    remember(here, role === "guest");
    set(role === "guest");
  };

  const follow = () => {
    const connection = relay.snapshot();
    const open = relay.selected?.();
    if (open !== community) {
      community = open;
      set(!!open && remembered().includes(open));
    }
    const key =
      connection.status === "ready" && connection.scope
        ? `${connection.generation}:${connection.scope}`
        : "";
    if (key === connected) return;
    connected = key;
    stopLive?.();
    stopLive = undefined;
    if (!key) return;
    // A failed read keeps the role known so far; the next change reads again.
    const refresh = () => void read(key).catch(() => {});
    // A role change ends the connection, so its list comes as a replay.
    stopLive = connection.session.subscribeLive(
      ({ events }) => {
        if (events.some((event) => event.kind === MEMBERSHIP_KIND)) refresh();
      },
      { replay: true },
    );
    refresh();
  };

  const stop = relay.subscribe(follow);
  follow();
  return () => {
    stop();
    stopLive?.();
  };
}
