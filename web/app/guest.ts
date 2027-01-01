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
import { createStore } from "../../plugins/shared/store";
import { followCommunity } from "./follow-community";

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

const reader = createStore<
  Readonly<{
    guest: boolean;
    /** The person's entry in the open community's list, once it was read. */
    entry?: Member | undefined;
  }>
>({ guest: false });

/** Whether the person is a guest of the open community. */
export const isGuest = () => reader.snapshot().guest;

export const onGuestChange = reader.subscribe;

export const useGuest = () =>
  useSyncExternalStore(onGuestChange, isGuest, isGuest);

/** The community's owners, admins and maintainers; undefined until the
 * person's role was read. */
export const maintains = () => {
  const { entry } = reader.snapshot();
  return (
    entry && (managesCommunity(entry.role) || entry.grants.includes(MAINTAINER))
  );
};

export const useMaintains = () =>
  useSyncExternalStore(onGuestChange, maintains, maintains);

const manages = () => managesCommunity(reader.snapshot().entry?.role);

/** Whether the person is an owner or admin of the open community. */
export const useManagesCommunity = () =>
  useSyncExternalStore(onGuestChange, manages, manages);

/** Whether the person may make agents. A role not read yet doesn't take the
 * choice away. */
const makesAgents = () => maintains() ?? true;

export const useMakesAgents = () =>
  useSyncExternalStore(onGuestChange, makesAgents, makesAgents);

export const runsForReader = (pluginId: string) =>
  !isGuest() || FOR_GUESTS.has(pluginId) || IN_CHANNELS_ONLY.has(pluginId);

export const pageListedForReader = ({ pluginId }: { pluginId: string }) =>
  !isGuest() || !IN_CHANNELS_ONLY.has(pluginId);

/** The pages that open for the reader. */
export function useReaderPages(pages: readonly RegisteredPage[]) {
  const guest = useGuest();
  return useMemo(
    () =>
      guest
        ? pages.filter(
            (page) =>
              OPENED_BY_LINKS.has(page.pluginId) || pageListedForReader(page),
          )
        : pages,
    [guest, pages],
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
  (isGuest() && !!channel && !channel.viewerRole);

/** Whether the relay tells the reader who is in this channel: not its guests,
 * nor people who read a public channel without being in it. */
export const hidesPeople = (channel: Channel | undefined) =>
  isChannelGuest(channel) ||
  (!!channel && !channel.cached && channel.viewerMembership?.joined === false);

export const settingShownToReader = (section: string) =>
  !isGuest() || SETTINGS_FOR_GUESTS.has(section);

/** Follows the person's role in the community that is open. */
export function watchGuest(relay: RelayData) {
  return followCommunity(relay, {
    opened: (community) =>
      reader.set({ guest: !!community && remembered().includes(community) }),
    connected({ session, viewer }, community) {
      const author = session.relayAuthor;
      if (!author || !viewer) return undefined;
      let ended = false;
      const read = async () => {
        const events = await session.read(
          [{ kinds: [MEMBERSHIP_KIND], authors: [author], limit: 1 }],
          { fresh: true },
        );
        const [latest] = [...events].sort(
          (a, b) => b.created_at - a.created_at,
        );
        if (ended || !latest) return;
        const entry = membersFromSnapshot(latest, author).find(
          ({ pubkey }) => pubkey === viewer,
        );
        const guest = entry?.role === "guest";
        remember(community, guest);
        reader.set({ guest, entry });
      };
      // A failed read keeps the role known so far; the next change reads again.
      const refresh = () => void read().catch(() => {});
      // A role change ends the connection, so its list comes as a replay.
      const stop = session.subscribeLive(
        ({ events }) => {
          if (events.some((event) => event.kind === MEMBERSHIP_KIND)) refresh();
        },
        { replay: true },
      );
      refresh();
      return () => {
        ended = true;
        stop();
      };
    },
  });
}
