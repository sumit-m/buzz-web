/** What a link in a chat leads to, other than one file, read once for all the
 * cards and links that show it. Kept in memory for the session only. */
import { useEffect, useSyncExternalStore } from "react";
import { parsePatch } from "../../src/bundled/diffs/parse";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import { value } from "../../src/features/repos/destinations";
import { patchStats } from "../shared/PatchView";
import { readDates } from "./client";
import { parseCommit } from "./commit";
import { listFolders } from "./folders";
import { inTurn, sharedItems, sharedSnapshot } from "./listings";
import { fileName, folderEntries, folderOf } from "./paths";
import { refStates } from "./refs";
import {
  maintainersOf,
  newestStatuses,
  STATE_OF,
  STATUS_KINDS,
  type State,
  subject,
} from "./reviews";
import { entryChanges } from "./sort";

type Coordinate = Readonly<{ owner: string; dtag: string }>;
type Item = Coordinate & Readonly<{ kind: "review" | "task"; id: string }>;
type Announced = Item | (Coordinate & Readonly<{ kind: "repository" }>);
type Commit = Coordinate & Readonly<{ kind: "commit"; commit: string }>;
type Folder = Readonly<{ kind: "folder"; folder: string }>;
type Directory = Readonly<{ kind: "directory"; path: string }> &
  (Readonly<{ folder: string }> | (Coordinate & Readonly<{ ref?: string }>));
export type Linked = Announced | Commit | Folder | Directory;
export type LinkedKind = Linked["kind"];

/** Times are in Unix seconds. */
export type Facts =
  | Readonly<{
      kind: "review";
      title: string;
      author: string;
      state: State;
      source?: string;
      target?: string;
    }>
  | Readonly<{
      kind: "task";
      title: string;
      author: string;
      state: State;
      at: number;
      comments: number;
    }>
  | Readonly<{
      kind: "commit";
      title: string;
      /** A name, as Git has no keys. */
      author: string;
      at: number;
      lines?: Readonly<{ added: number; removed: number }>;
    }>
  | Readonly<{
      kind: "repository";
      title: string;
      channelId: string | null;
      branch?: string;
      changed?: number;
    }>
  | Readonly<{
      kind: "folder";
      title: string;
      channelId: string;
      items?: Readonly<{ count: number; more: boolean }>;
      changed?: number;
    }>
  | Readonly<{
      kind: "directory";
      title: string;
      items: number;
      changed?: number;
    }>;

export type Answer =
  /** `gone`: deleted, or out of the viewer's reach. */
  | Readonly<{ status: "loading" | "gone" | "failed" }>
  | Readonly<{ status: "ready"; facts: Facts }>;
const LOADING: Answer = { status: "loading" };
const GONE: Answer = { status: "gone" };
const FAILED: Answer = { status: "failed" };
const ready = (facts: Facts): Answer => ({ status: "ready", facts });

const now = () => Date.now() / 1000;
const seconds = (iso: string) => Date.parse(iso) / 1000;
const TOGETHER_MS = 30;
const FRESH_SECONDS = 10;
const RELAY_MS = 15_000;
/** A first read of a large repository has the server download it. */
const SERVER_MS = 60_000;

const isAnnounced = (linked: Linked): linked is Announced =>
  linked.kind === "review" ||
  linked.kind === "task" ||
  linked.kind === "repository";

async function readAnnounced(
  session: RelaySession,
  wanted: readonly Announced[],
) {
  const ids = wanted.flatMap((linked) => ("id" in linked ? [linked.id] : []));
  const tasks = wanted.flatMap((linked) =>
    linked.kind === "task" ? [linked.id] : [],
  );
  const names = [...new Set(wanted.map(({ dtag }) => dtag))];
  const owners = [...new Set(wanted.map(({ owner }) => owner))];
  const { relayAuthor, snapshotRead } = session;
  if (!snapshotRead) throw new Error("Unable to read repositories here.");
  const signal = AbortSignal.timeout(RELAY_MS);
  // The host sends at most four filters in one read.
  const reads = await Promise.all([
    snapshotRead(
      [
        { kinds: [30617], authors: owners, "#d": names, limit: 200 },
        {
          kinds: [30618],
          "#d": names,
          limit: 200,
          ...(relayAuthor ? { authors: [relayAuthor] } : {}),
        },
        ...(ids.length
          ? [
              { kinds: [1618, 1621], ids, limit: ids.length },
              { kinds: STATUS_KINDS, "#e": ids, limit: 500 },
            ]
          : []),
      ],
      { signal },
    ),
    tasks.length
      ? snapshotRead([{ kinds: [1, 1111], "#e": tasks, limit: 500 }], {
          signal,
        })
      : [],
  ]);
  const events = reads.flat();
  return (linked: Announced) => announcedAnswer(events, linked);
}

function announcedAnswer(
  events: readonly EventData[],
  linked: Announced,
): Answer {
  const { owner, dtag } = linked;
  const repository = events.find(
    (event) =>
      event.kind === 30617 &&
      event.pubkey === owner &&
      value(event, "d") === dtag,
  );
  if (!repository) return GONE;
  const pushed = refStates(
    events.filter((event) => event.kind === 30618),
    [linked],
  ).get(`${owner}/${dtag}`);
  if (linked.kind === "repository")
    return ready({
      kind: "repository",
      title: value(repository, "name") || dtag,
      channelId: value(repository, "buzz-channel") ?? null,
      ...(pushed ? { branch: pushed.branch, changed: pushed.at } : {}),
    });
  const item = events.find(
    (event) =>
      event.id === linked.id &&
      event.kind === (linked.kind === "review" ? 1618 : 1621),
  );
  if (!item || value(item, "a") !== `30617:${owner}:${dtag}`) return GONE;
  const status = newestStatuses(
    events,
    [item],
    [owner, ...maintainersOf(repository)],
  ).get(item.id);
  const shown = {
    title: subject(item),
    author: item.pubkey,
    state: (status && STATE_OF[status.kind]) ?? ("open" as const),
  };
  if (linked.kind === "task")
    return ready({
      kind: "task",
      ...shown,
      at: item.created_at,
      comments: events.filter(
        ({ kind, tags }) =>
          (kind === 1 || kind === 1111) &&
          tags.some(([name, id]) => name === "e" && id === item.id),
      ).length,
    });
  const source = value(item, "branch-name");
  return ready({
    kind: "review",
    ...shown,
    ...(source ? { source } : {}),
    ...(pushed ? { target: pushed.branch } : {}),
  });
}

async function readCommit(
  session: RelaySession,
  { owner, dtag, commit }: Commit,
): Promise<Answer> {
  const git = session.projectGit;
  if (!git) throw new Error("Unable to read repositories here.");
  const { commits, diff } = await inTurn(() =>
    git.read({ owner, dtag, commit }, AbortSignal.timeout(SERVER_MS)),
  );
  const made = commits.find(({ hash }) => hash === commit);
  if (!made) return GONE;
  const files = diff ? parsePatch(parseCommit(diff).patch) : undefined;
  return ready({
    kind: "commit",
    title: made.subject,
    author: made.author,
    at: made.date,
    ...(files ? { lines: patchStats(files) } : {}),
  });
}

async function readFolder({ folder }: Folder): Promise<Answer> {
  const named = ({ name }: { name: string }) => name === folder;
  const signal = AbortSignal.timeout(SERVER_MS);
  const known = (await listFolders(signal)).find(named);
  if (!known) return GONE;
  const summary = (await listFolders(signal, true, known.channel)).find(
    named,
  )?.summary;
  return ready({
    kind: "folder",
    title: folder,
    channelId: known.channel,
    ...(summary ? { items: { count: summary.files, more: summary.more } } : {}),
    ...(summary?.modified ? { changed: seconds(summary.modified) } : {}),
  });
}

async function readDirectory(
  session: RelaySession,
  linked: Directory,
): Promise<Answer> {
  const own = linked.path.slice(0, -1);
  const parent = folderOf(own);
  const title = fileName(own);
  if ("folder" in linked) {
    const found = (await sharedItems(session, linked.folder, parent)).find(
      ({ name, type }) => type === "dir" && name === title,
    );
    return found
      ? ready({
          kind: "directory",
          title,
          items: found.tileCount ?? found.count ?? 0,
          changed: seconds(found.modified),
        })
      : GONE;
  }
  const [{ files }, dated] = await Promise.all([
    sharedSnapshot(session, linked),
    readDates(linked, AbortSignal.timeout(SERVER_MS), linked.ref).catch(
      () => undefined,
    ),
  ]);
  const found = folderEntries(files, parent).find(
    ({ path }) => path === linked.path,
  );
  if (!found) return GONE;
  const changed =
    dated &&
    entryChanges([found], files, dated.dates, dated.last).get(found.path)?.at;
  return ready({
    kind: "directory",
    title,
    items: found.tileCount ?? found.count ?? 0,
    ...(changed ? { changed } : {}),
  });
}

const refused = (error: unknown) =>
  [401, 403, 404].includes((error as { status?: number }).status ?? 0);

function createLinks(session: RelaySession) {
  const known = new Map<string, Readonly<{ answer: Answer; at: number }>>();
  const wanted = new Map<string, Announced>();
  const reading = new Set<string>();
  const listeners = new Set<() => void>();
  let waiting = false;

  const keep = (key: string, answer: Answer, at: number) => {
    const had = known.get(key)?.answer;
    // A refresh that fails keeps what is shown, and is tried again when asked.
    known.set(
      key,
      answer === FAILED
        ? { answer: had?.status === "ready" ? had : answer, at: 0 }
        : { answer, at },
    );
  };
  const tell = () => {
    for (const listener of [...listeners]) listener();
  };

  const readTogether = async () => {
    waiting = false;
    const asked = [...wanted];
    wanted.clear();
    const at = now();
    const answerOf = await readAnnounced(
      session,
      asked.map(([, linked]) => linked),
    ).catch(() => () => FAILED);
    for (const [key, linked] of asked) keep(key, answerOf(linked), at);
    tell();
  };

  const readOne = async (key: string, linked: Commit | Folder | Directory) => {
    reading.add(key);
    const at = now();
    const answer = await (linked.kind === "commit"
      ? readCommit(session, linked)
      : linked.kind === "folder"
        ? readFolder(linked)
        : readDirectory(session, linked)
    ).catch((error) => (refused(error) ? GONE : FAILED));
    reading.delete(key);
    keep(key, answer, at);
    tell();
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get: (key: string) => known.get(key)?.answer ?? LOADING,
    /** Reads what `linked` names, unless it was read a moment ago and after
     * `since` (in seconds). A commit never changes, so it is read once. */
    want(linked: Linked, since = 0) {
      const key = keyOf(linked);
      const { answer, at = 0 } = known.get(key) ?? {};
      if (linked.kind === "commit" && answer?.status === "ready") return;
      if (at > Math.max(now() - FRESH_SECONDS, since)) return;
      if (!isAnnounced(linked)) {
        if (!reading.has(key)) void readOne(key, linked);
        return;
      }
      wanted.set(key, linked);
      if (waiting) return;
      waiting = true;
      setTimeout(() => void readTogether(), TOGETHER_MS);
    },
  };
}

const keyOf = (linked: Linked) =>
  JSON.stringify(Object.entries(linked).sort(([a], [b]) => (a < b ? -1 : 1)));

const stores = new WeakMap<RelaySession, ReturnType<typeof createLinks>>();
export function linksOf(session: RelaySession) {
  const store = stores.get(session) ?? createLinks(session);
  stores.set(session, store);
  return store;
}

const nothing = () => () => {};
export function useLinked(
  session: RelaySession | undefined,
  linked: Linked,
  /** When the message about it was written, in seconds. */
  since?: number,
): Answer {
  const links = session && linksOf(session);
  const key = keyOf(linked);
  const read = () => links?.get(key) ?? LOADING;
  const answer = useSyncExternalStore(links?.subscribe ?? nothing, read, read);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `linked`
  useEffect(() => {
    if (!links) return;
    const ask = () => {
      if (document.visibilityState === "visible") links.want(linked, since);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [links, key, since]);
  return answer;
}

/** The repository's name, its address's until it is known. */
export function useRepositoryName(
  session: RelaySession,
  { owner, dtag }: Coordinate,
) {
  const answer = useLinked(session, { kind: "repository", owner, dtag });
  return answer.status === "ready" ? answer.facts.title : dtag;
}
