// LOCAL DIVERGENCE (buzz-web): the two guest roles. The community's role says
// which parts of the app someone gets: a guest of the community has channels,
// the account and short Settings. The channel's role says what they see and do
// in a channel, the same for everyone with that role. The relay enforces both;
// here what they can't use is left out. Upstream asks this module in a few
// places: which plugins run (src/plugins/manager.ts), which pages open, the
// sidebar, the account menu, Settings, and a channel's header and messages.
import { useMemo, useSyncExternalStore } from "react";
import {
  MAINTAINER,
  type Member,
  managesCommunity,
  MEMBERSHIP_KIND,
  membersFromSnapshot,
} from "../../src/features/communities/roster";
import type { RegisteredPage } from "../../src/features/pages/service";
import type { ChannelSummary } from "../../src/features/relay/contracts";
import type { RelayData } from "../../src/features/relay/service";

/** Plugins that run for a guest of the community: what a channel shows and
 * what writing in one needs, and their private key's page. Any other plugin
 * doesn't run for a guest, those added later included. */
const FOR_GUESTS: ReadonlySet<string> = new Set([
  "buzz.channels",
  "buzz.charts",
  "buzz.diffs",
  "buzz.emoji",
  "buzz.huddles",
  "buzz.identity-naming",
  "buzz.links",
  "buzz.mentions",
  "buzz.mermaid",
  "buzz.voice-notes",
  "buzz.web-previews",
  "buzz-web.agent-colours",
  "buzz-web.channel-admin",
  "buzz-web.composer",
  "buzz-web.key-backup",
  "buzz-web.media",
  "buzz-web.viewer",
]);

/** Pages that links in a channel lead to: a repository's address opens in
 * Files by way of Buzz's own page (repo-page.tsx). */
const OPENED_BY_LINKS: ReadonlySet<string> = new Set([
  "buzz.repos",
  "buzz-web.files",
]);

/** Plugins that run for a guest of the community in channels only: their
 * pages are in no list, and open from a link if at all. */
const IN_CHANNELS_ONLY: ReadonlySet<string> = new Set([
  ...OPENED_BY_LINKS,
  "sumit-m.buzz-tasks",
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
/** The person's entry in the open community's list, once it was read. */
let entry: Member | undefined;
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

/** The community's owners, admins and maintainers; undefined until the
 * person's role was read. */
export const maintains = () =>
  entry && (managesCommunity(entry.role) || entry.grants.includes(MAINTAINER));

const manages = () => managesCommunity(entry?.role);

/** Whether the person is an owner or admin of the open community. */
export const useManagesCommunity = () =>
  useSyncExternalStore(onGuestChange, manages, manages);

/** Whether the person may make agents. A role not read yet doesn't take the
 * choice away. */
const makesAgents = () => maintains() ?? true;

export const useMakesAgents = () =>
  useSyncExternalStore(onGuestChange, makesAgents, makesAgents);

export const runsForReader = (pluginId: string) =>
  !guest || FOR_GUESTS.has(pluginId) || IN_CHANNELS_ONLY.has(pluginId);

export const pageListedForReader = ({ pluginId }: { pluginId: string }) =>
  !guest || !IN_CHANNELS_ONLY.has(pluginId);

/** The pages that open for the reader. */
export function useReaderPages(pages: readonly RegisteredPage[]) {
  const reader = useGuest();
  return useMemo(
    () =>
      reader
        ? pages.filter(
            (page) =>
              OPENED_BY_LINKS.has(page.pluginId) || pageListedForReader(page),
          )
        : pages,
    [reader, pages],
  );
}

type Channel = Pick<
  ChannelSummary,
  "cached" | "viewerMembership" | "viewerRole"
>;

/** Whether the reader is a guest of this channel. A guest of the community is
 * also one where they are not in the channel. */
export const isChannelGuest = (channel: Channel | undefined) =>
  channel?.viewerRole === "guest" ||
  (guest && !!channel && !channel.viewerRole);

/** Whether the relay tells the reader who is in this channel: not its guests,
 * nor people who read a public channel without being in it. */
export const hidesPeople = (channel: Channel | undefined) =>
  isChannelGuest(channel) ||
  (!!channel && !channel.cached && channel.viewerMembership?.joined === false);

export const settingShownToReader = (section: string) =>
  !guest || SETTINGS_FOR_GUESTS.has(section);

function set(next: boolean, member?: Member) {
  if (next === guest && member === entry) return;
  guest = next;
  entry = member;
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
    const member = membersFromSnapshot(latest, author).find(
      ({ pubkey }) => pubkey === viewer,
    );
    remember(here, member?.role === "guest");
    set(member?.role === "guest", member);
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
