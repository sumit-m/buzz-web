/** The repositories bound to the channels the viewer is in, as 1.x lists a
 * channel's repositories (`repositories.home`). */
import { useEffect, useState } from "react";
import type { ChannelQueries } from "../../src/features/relay/contracts";
import { readErrorKind } from "../../src/features/relay/errors";
import { value } from "../../src/features/repos/destinations";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { repositoryHomes } from "../../web/app/repository-homes";
import { holdsFiles } from "./manage";
import {
  fromHome,
  type Repository,
  repositoryId,
} from "../shared/file-server/relocate";

const EMPTY = Object.freeze({ status: "loading", channels: [] });
const NO_CHANNELS = {
  list: () => EMPTY,
  subscribeList: () => () => {},
  ensureList: () => {},
} as unknown as ChannelQueries;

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
  return useRepositoryList(session, channelId, reload).repositories;
}

const NONE: readonly Repository[] = [];

/** The repositories of deleted channels, for who may move and delete them. */
export function useOrphans(session: RelaySession, reload: number) {
  const [orphans, setOrphans] = useState(NONE);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `session` is the open community's; `reload` reads again
  useEffect(() => {
    let live = true;
    repositoryHomes().then(
      (homes) =>
        live &&
        setOrphans(
          homes
            .filter(({ channel }) => channel === null)
            .map(({ owner, dtag, name }) => ({
              owner,
              dtag,
              name,
              channelId: null,
              gone: true,
            })),
        ),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [session, reload]);
  return orphans;
}

/** The repositories, and whether every channel's were read: `loading`
 * until each first read settles, `failed` when any of them failed. */
export function useRepositoryList(
  session: RelaySession | undefined,
  channelId?: string,
  reload = 0,
): {
  repositories: readonly Repository[];
  status: "loading" | "ready" | "failed";
} {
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
            holdsFiles(channel.channelType),
        )
        .map((channel) => channel.id);
  const key = ids.join(",");
  const [repositories, setRepositories] = useState<readonly Repository[]>(() =>
    session
      ? merged(ids.map((id) => fromHome(session.repositories.peekHome(id), id)))
      : [],
  );
  const [read, setRead] = useState<{ key: string; failed: boolean }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `ids`; `reload` reads again
  useEffect(() => {
    setRead(undefined);
    if (!session || !ids.length) return;
    const controller = new AbortController();
    const found = new Map<string, Repository[]>();
    const show = () => setRepositories(merged([...found.values()]));
    const reads = ids.map((id) => {
      found.set(id, fromHome(session.repositories.peekHome(id), id));
      return session.repositories.home(id, controller.signal).then((home) => {
        found.set(id, fromHome(home, id));
        show();
      });
    });
    show();
    void Promise.allSettled(reads).then((settled) => {
      if (!controller.signal.aborted)
        setRead({
          key: `${key}#${reload}`,
          failed: settled.some((result) => result.status === "rejected"),
        });
    });
    return () => controller.abort();
  }, [session, key, reload]);
  const status =
    list.status === "ready" && !channelId && !ids.length
      ? "ready"
      : read?.key !== `${key}#${reload}`
        ? "loading"
        : read.failed
          ? "failed"
          : "ready";
  return { repositories, status };
}

/** The repository at `owner`/`dtag` as its channel lists it: from a
 * channel's repositories already read, else one read of its announcement. */
export function useRepository(
  session: RelaySession,
  owner: string,
  dtag: string,
): Repository | undefined {
  const list = useChannelList(session.channels);
  const ids =
    list.status === "ready"
      ? (list.channels as readonly { id: string }[]).map((c) => c.id)
      : [];
  const known = ids
    .flatMap((id) => fromHome(session.repositories.peekHome(id), id))
    .find((r) => r.owner === owner && r.dtag === dtag);
  const [loaded, setLoaded] = useState<Repository>();
  const found = known !== undefined;
  useEffect(() => {
    if (found) return;
    const controller = new AbortController();
    loadRepository(
      session,
      { type: "repo", owner, dtag },
      controller.signal,
    ).then(
      ({ entity }) =>
        setLoaded({
          owner,
          dtag,
          name: entity.name || dtag,
          channelId: value(entity.event, "buzz-channel") ?? null,
        }),
      () => {},
    );
    return () => controller.abort();
  }, [session, owner, dtag, found]);
  if (known) return known;
  return loaded?.owner === owner && loaded.dtag === dtag ? loaded : undefined;
}

const LOAD_ATTEMPTS = 5;

/** A repository, task or review, read again when the session retires the
 * read: a change of access, such as unlocking after a reload, cancels the
 * reads in flight, which is no failure of this one. */
export async function loadRepository(
  session: RelaySession,
  route: Parameters<RelaySession["repositories"]["load"]>[0],
  signal: AbortSignal,
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await session.repositories.load(route, signal);
    } catch (error) {
      if (
        signal.aborted ||
        readErrorKind(error) !== "cancelled" ||
        attempt >= LOAD_ATTEMPTS
      )
        throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    signal.throwIfAborted();
  }
}
