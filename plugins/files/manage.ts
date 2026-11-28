/** Creating, moving and deleting the viewer's own repositories. The worker
 * signs them (web/broker/repo-files.ts): upstream's broker signs neither a
 * repository announcement nor its deletion. */
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { inCommunity } from "../../web/app/community";

async function post(route: string, body: unknown, failed: string) {
  const response = await fetch(inCommunity(`/api/web/repo/${route}`), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok)
    throw new Error(answer.error ?? `${failed} (${response.status})`);
}

/** A new repository `dtag` for `channelId`, whose members get access. */
export const createRepository = (
  dtag: string,
  name: string,
  channelId: string,
) => post("announce", { dtag, name, channelId }, "Creating failed");

/** Moves a repository, history and all, to `channelId`: announced again with
 * its current `tags`, bound there. */
export const moveRepository = (
  dtag: string,
  tags: readonly (readonly string[])[],
  channelId: string,
) => post("announce", { dtag, tags, channelId }, "Moving failed");

/** A kind 5 naming the announcement; the relay then erases the repository
 * (buzz-relay `handlers/repo_delete.rs`). */
export const deleteRepository = (dtag: string) =>
  post("delete", { dtag }, "Deleting failed");

/** Whether the viewer already announced a repository `dtag`; announcing it
 * again would move that one rather than start a new one. */
export async function ownsRepository(
  session: RelaySession,
  viewer: string,
  dtag: string,
) {
  const read = session.snapshotRead;
  if (!read) throw new Error("Repositories can't be read here");
  const events = await read(
    [{ kinds: [30617], authors: [viewer], "#d": [dtag], limit: 1 }],
    {},
  );
  return events.length > 0;
}

type Listed = Readonly<{
  id: string;
  name: string;
  channelType?: string;
  archived?: true;
  viewerMembership?: Readonly<{ joined: boolean }>;
}>;

/** The channels a repository can give access through, as 0.X offered them:
 * the ones the viewer has joined, not DMs, Solo or archived ones. */
export function useAccessChannels(session: RelaySession) {
  const list = useChannelList(session.channels);
  const channels = (
    list.status === "ready" ? list.channels : []
  ) as readonly Listed[];
  return channels
    .filter(
      (channel) =>
        channel.viewerMembership?.joined === true &&
        !channel.archived &&
        (channel.channelType === undefined ||
          channel.channelType === "stream" ||
          channel.channelType === "forum"),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
