/** The repositories bound to the channels the viewer is in, as 1.x lists a
 * channel's repositories (`repositories.home`). */
import { useEffect, useState } from "react";
import type { ChannelQueries } from "../../src/features/relay/contracts";
import { value } from "../../src/features/repos/destinations";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { type Repository, repositoryId } from "./relocate";

const EMPTY = Object.freeze({ status: "loading", channels: [] });
const NO_CHANNELS = {
  list: () => EMPTY,
  subscribeList: () => () => {},
  ensureList: () => {},
} as unknown as ChannelQueries;

function fromHome(
  home: ReturnType<RelaySession["repositories"]["peekHome"]>,
  channelId: string,
): Repository[] {
  if (home?.status !== "home") return [];
  return home.repositories.map((entity) => ({
    owner: entity.owner,
    dtag: entity.dtag,
    name: entity.name || entity.dtag,
    channelId: value(entity.event, "buzz-channel") ?? channelId,
  }));
}

function merged(lists: readonly Repository[][]) {
  const byId = new Map<string, Repository>();
  for (const list of lists)
    for (const repository of list)
      byId.set(repositoryId(repository), repository);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function useRepositories(
  session: RelaySession | undefined,
  /** Only this channel's, when given. */
  channelId?: string,
  /** Changing it reads the channels' repositories again. */
  reload = 0,
): readonly Repository[] {
  const list = useChannelList(session?.channels ?? NO_CHANNELS);
  const channels = (list.status === "ready" ? list.channels : []) as readonly {
    id: string;
    channelType?: string;
    viewerMembership?: { joined: boolean };
  }[];
  const ids = channelId
    ? [channelId]
    : channels
        .filter(
          (channel) =>
            channel.viewerMembership?.joined !== false &&
            (channel.channelType === undefined ||
              channel.channelType === "stream" ||
              channel.channelType === "forum"),
        )
        .map((channel) => channel.id);
  const key = ids.join(",");
  const [repositories, setRepositories] = useState<readonly Repository[]>(() =>
    session
      ? merged(ids.map((id) => fromHome(session.repositories.peekHome(id), id)))
      : [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `ids`; `reload` reads again
  useEffect(() => {
    if (!session || !ids.length) return;
    const controller = new AbortController();
    const found = new Map<string, Repository[]>();
    const show = () => setRepositories(merged([...found.values()]));
    for (const id of ids) {
      found.set(id, fromHome(session.repositories.peekHome(id), id));
      session.repositories
        .home(id, controller.signal)
        .then((home) => {
          found.set(id, fromHome(home, id));
          show();
        })
        .catch(() => {});
    }
    show();
    return () => controller.abort();
  }, [session, key, reload]);
  return repositories;
}
