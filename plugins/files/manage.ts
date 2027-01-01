/** Creating, moving and deleting repositories. The worker signs them (web/broker/repo-files.ts): upstream's broker signs neither a
 * repository announcement nor its deletion. */
import { sentence } from "../shared/sentence";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { communityOrigin, inCommunity } from "../../web/app/community";
import {
  forgetRepositoryHomes,
  repositoryHomes,
} from "../../web/app/repository-homes";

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
    throw new Error(
      sentence(answer.error ?? `${failed} (error ${response.status})`),
    );
}

/** A new repository `dtag` for `channelId`, whose members get access. */
export const createRepository = (
  dtag: string,
  name: string,
  channelId: string,
) => post("announce", { dtag, name, channelId }, "Unable to create it");

/** Moves a repository, history and all, to `channelId`. */
export async function moveRepository(
  { owner, dtag }: Coordinate,
  channelId: string,
) {
  await post("move", { owner, dtag, channelId }, "Unable to move it");
  forgetRepositoryHomes();
}

async function postItem(
  kind: number,
  content: string,
  tags: readonly (readonly string[])[],
) {
  const response = await fetch(inCommunity("/api/web/repo/item"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind, content, tags }),
  });
  const answer = (await response.json().catch(() => ({}))) as {
    error?: string;
    id?: string;
  };
  if (!response.ok || !answer.id)
    throw new Error(
      sentence(answer.error ?? `Unable to save (error ${response.status})`),
    );
  return answer.id;
}

type Coordinate = Readonly<{ owner: string; dtag: string }>;
const address = ({ owner, dtag }: Coordinate) => `30617:${owner}:${dtag}`;

/** Where git clones a repository of the community on screen. */
export const cloneUrl = ({ owner, dtag }: Coordinate) =>
  `${communityOrigin()}/git/${owner}/${dtag}.git`;

/** A task, as 0.X's Create task wrote one (NIP-34 kind 1621). */
export const createTask = (
  repository: Coordinate,
  title: string,
  body: string,
) =>
  postItem(1621, body.trim(), [
    ["a", address(repository)],
    ["p", repository.owner],
    ["subject", title.trim()],
    ["t", "issue"],
  ]);

/** A review (NIP-34 kind 1618) proposing `commit`, the tip of `branch`, for
 * the default branch, which it left at `base`. */
export const openReview = (
  repository: Coordinate,
  review: Readonly<{
    title: string;
    body: string;
    commit: string;
    branch: string;
    base: string | null;
    clone: string;
  }>,
) =>
  postItem(1618, review.body.trim(), [
    ["a", address(repository)],
    ["p", repository.owner],
    ["subject", review.title.trim()],
    ["c", review.commit],
    ["clone", review.clone],
    ["branch-name", review.branch],
    ...(review.base ? [["merge-base", review.base]] : []),
  ]);

/** A task's or review's status: 1630 open, 1631 done or merged (naming the
 * commit a merge made, as NIP-34's `merge-commit`, and where the review had
 * left the branch, so its changes still show), 1632 closed, 1633 draft. */
export const setItemStatus = (
  repository: Coordinate,
  item: Readonly<{ id: string; pubkey: string }>,
  kind: 1630 | 1631 | 1632 | 1633,
  merge?: Readonly<{ commit: string; base: string | null }>,
) =>
  postItem(kind, "", [
    ["e", item.id, "", "root"],
    ["a", address(repository)],
    ["p", repository.owner],
    ["p", item.pubkey],
    ...(merge ? [["merge-commit", merge.commit]] : []),
    ...(merge?.base ? [["merge-base", merge.base]] : []),
  ]);

/** A comment on a task or review, as 0.X wrote them: a note rooted on it,
 * naming the repository and telling its owner and author. */
export const commentOn = (
  repository: Coordinate,
  item: Readonly<{ id: string; pubkey: string }>,
  text: string,
) =>
  postItem(1, text.trim(), [
    ["e", item.id, "", "root"],
    ["a", address(repository)],
    ...[...new Set([repository.owner, item.pubkey])].map((p) => ["p", p]),
  ]);

/** A kind 5 naming the announcement; the relay then erases the repository
 * (buzz-relay `handlers/repo_delete.rs`). */
export async function deleteRepository({ owner, dtag }: Coordinate) {
  await post("delete", { dtag, owner }, "Unable to delete it");
  forgetRepositoryHomes();
}

/** Whether the viewer already announced a repository `dtag`; announcing it
 * again would move that one rather than start a new one. */
export async function ownsRepository(
  session: RelaySession,
  viewer: string,
  dtag: string,
) {
  const read = session.snapshotRead;
  if (!read) throw new Error("Unable to read repositories here.");
  const [events, homes] = await Promise.all([
    read([{ kinds: [30617], authors: [viewer], "#d": [dtag], limit: 1 }], {}),
    // One of a deleted channel isn't read any other way.
    repositoryHomes().catch(() => []),
  ]);
  return (
    events.length > 0 ||
    homes.some((home) => home.owner === viewer && home.dtag === dtag)
  );
}

type Listed = Readonly<{
  id: string;
  name: string;
  channelType?: string;
  archived?: true;
  viewerMembership?: Readonly<{ joined: boolean }>;
}>;

/** Whether a channel of this type can hold repositories and Folders: any
 * but a DM or the system's. A Solo chat is a channel with no one else in it,
 * the private place for them (0.X left it out). */
export const holdsFiles = (channelType: string | undefined) =>
  channelType === undefined ||
  channelType === "stream" ||
  channelType === "forum" ||
  channelType === "solo";

/** A channel's name as the viewer's channel list has it, or "Private
 * channel" for one they can't see. */
export function useChannelName(session: RelaySession) {
  const list = useChannelList(session.channels);
  const channels = (
    list.status === "ready" ? list.channels : []
  ) as readonly Listed[];
  const names = new Map(channels.map((channel) => [channel.id, channel.name]));
  return (id: string | null | undefined) => {
    const name = id ? names.get(id) : undefined;
    return name ? `#${name}` : "Private channel";
  };
}

/** A channel as a card names it: its name, and whether only its members
 * can see it. One the viewer can't see is private by definition. */
export function useChannelChip(session: RelaySession) {
  const list = useChannelList(session.channels);
  const channels = new Map(
    (
      (list.status === "ready" ? list.channels : []) as readonly (Listed & {
        visibility?: string;
      })[]
    ).map((channel) => [channel.id, channel]),
  );
  return (id: string | null | undefined) => {
    const channel = id ? channels.get(id) : undefined;
    return {
      name: channel?.name ?? "Private channel",
      locked: channel?.visibility !== "public",
    };
  };
}

/** Channel `id` when the viewer can post news in it. Not in a Solo chat,
 * where every message wakes the agent. */
export function useNewsChannel(
  session: RelaySession,
  id: string | null | undefined,
) {
  const list = useChannelList(session.channels);
  const chip = useChannelChip(session);
  const channel = (
    (list.status === "ready" ? list.channels : []) as readonly (Listed & {
      readOnly?: true;
    })[]
  ).find((known) => known.id === id);
  return channel?.viewerMembership?.joined &&
    !channel.readOnly &&
    !channel.archived &&
    channel.channelType !== "solo"
    ? { id: channel.id, ...chip(channel.id) }
    : undefined;
}

/** The viewer's role in each channel, as their channel list has it; until
 * its members are read, "member" for a channel they have joined. */
export function useChannelRoles(session: RelaySession) {
  const list = useChannelList(session.channels);
  const channels = (
    list.status === "ready" ? list.channels : []
  ) as readonly (Listed & { viewerRole?: string; readOnly?: true })[];
  return (id: string | null | undefined) => {
    const channel = id ? channels.find((known) => known.id === id) : undefined;
    return (
      channel?.viewerRole ??
      (channel?.viewerMembership?.joined && !channel.readOnly
        ? "member"
        : undefined)
    );
  };
}

/** Whether someone with `role` in a channel writes there. */
export const takesPart = (role: string | undefined) =>
  role === "member" || role === "admin" || role === "owner";

/** The channels a repository or Folder can give access through: the ones
 * the viewer takes part in, not DMs or archived ones. */
export function useAccessChannels(session: RelaySession) {
  const list = useChannelList(session.channels);
  const roleIn = useChannelRoles(session);
  const channels = (
    list.status === "ready" ? list.channels : []
  ) as readonly Listed[];
  return channels
    .filter(
      (channel) =>
        takesPart(roleIn(channel.id)) &&
        !channel.archived &&
        holdsFiles(channel.channelType),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
