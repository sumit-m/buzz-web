/**
 * A repository as 0.X's repository view showed it: Back and the section
 * pills on top (Overview, Branches, Files, Commits, Tasks, Reviews,
 * Channels, Contributors), each section under its rounded title row. Files
 * is the tiles and details browser (Browser.tsx). The header's picker
 * chooses the branch or tag that Overview, Files, Commits and Contributors
 * show (Branches.tsx).
 */
import { Hint } from "../shared/Hint";
import {
  type ComponentProps,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import { useChannelList } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import type { EntityDetail } from "../../src/features/repos/destinations";
import type { GitCommit } from "../../src/features/repos/git";
import { Body } from "../../src/bundled/repos/RepoPage";
import { writeClipboardText } from "../../src/shared/clipboard";
import {
  ArrowLeftIcon,
  CircleDotIcon,
  CopyIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitPullRequestIcon,
  HashIcon,
  MagnifyingGlassIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Tabs } from "../../src/shared/design-system/ui/Tabs";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import {
  type BranchAccess,
  BranchesTab,
  isLocked,
  OpenReviewDialog,
  RefPicker,
  RefStrip,
  reviewsByBranch,
} from "./Branches";
import {
  FilesTab,
  type FilesRoute,
  REPOSITORY_TABS,
  type RepoMove,
  type RepositoryTab,
  type SnapshotState,
  useLiveSnapshot,
} from "./Browser";
import type { OpenedFile } from "./EditFile";
import { FileHistory, OlderCommits } from "./FileHistory";
import { FileSearch } from "./FileSearch";
import { CopyLinkButton } from "./FilesLink";
import { useHistory } from "./history";
import { useSearch } from "./search";
import type { Version } from "./OldVersion";
import { UploadFiles } from "./UploadFiles";
import type { Committing } from "./useCommit";
import { PreviewsProvider, useFileEyes, usePreviewTabs } from "./PreviewTabs";
import styles from "./Files.module.css";
import { parseCommit, useCommit } from "./commit";
import { useListedChannel } from "../../src/features/relay/listed-channel";
import { isChannelGuest } from "../../web/app/guest";
import { useChannelName, useChannelRole, useNewsChannel } from "./manage";
import { openedMessage } from "./reviews";
import {
  AuthorAvatar,
  BackLink,
  byDay,
  EmptyState,
  timeAgo,
} from "./RepoParts";
import { type ChatHost, useChatSide } from "./chat/side";
import { type RepoView, repositorySubject } from "./chat/view";
import {
  branchRef,
  deleteBranch,
  protectionOf,
  pushBlocked,
  type RefsState,
  type RepoRef,
  shortRef,
  tipOf,
  useRefs,
} from "./refs";
import type { Repository } from "./relocate";
import { useBranches } from "./RepositoryList";
import { loadRepository, useRepository } from "./repositories";
import { useStates, WorkItems } from "./WorkItems";
import { FolderGitIcon } from "../shared/icons";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill, PatchView } from "../shared/PatchView";
import { patchFiles } from "../shared/patch-files";
import { fileName, isMedia, type RepoFile, sidecarOf } from "./paths";
import type { Restoring } from "./RestoreFile";
import { UndoCommit } from "./UndoCommit";

const LABELS: Record<RepositoryTab, string> = {
  overview: "Overview",
  branches: "Branches",
  files: "Files",
  commits: "Commits",
  tasks: "Tasks",
  review: "Reviews",
  channels: "Channels",
  contributors: "Contributors",
};

type Profiles = ReturnType<RelaySession["profiles"]["snapshot"]>;

export function useProfiles(session: RelaySession, pubkeys: readonly string[]) {
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const key = [...new Set(pubkeys)].sort().join(",");
  useEffect(() => {
    if (key) void session.profiles.ensure(key.split(",")).catch(() => {});
  }, [session, key]);
  return profiles;
}

export const profileName = (profiles: Profiles, pubkey: string) => {
  const profile = profiles.get(pubkey);
  return profile && !profile.nameIsFallback
    ? profile.name
    : (formatPublicKey(pubkey) ?? pubkey.slice(0, 8));
};

/** The profile a commit author's name belongs to, when one is loaded. */
export function authorKey(profiles: Profiles, name: string) {
  for (const [pubkey, profile] of profiles)
    if (!profile.nameIsFallback && profile.name === name) return pubkey;
  return undefined;
}

/** The repository's announcement detail, with its tasks or reviews. */
function useDetail(
  session: RelaySession,
  route: FilesRoute,
  tab?: "issues" | "prs",
  refresh = 0,
) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; detail: EntityDetail }
    | { status: "error" }
  >({ status: "loading" });
  const { owner, dtag } = route;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` reads again
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    loadRepository(
      session,
      { type: "repo", owner, dtag, ...(tab ? { tab } : {}) },
      controller.signal,
    ).then(
      (detail) => setState({ status: "ready", detail }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [session, owner, dtag, tab, refresh]);
  return state;
}

type Detail = ReturnType<typeof useDetail>;

function Loading({ state }: { state: SnapshotState }) {
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        <LoadingSpinner />
        {state.attempt
          ? "Still downloading the repository. A first visit to a large repository takes a while…"
          : "Loading repository…"}
      </p>
    );
  return null;
}

function Failed({ retry }: { retry?: () => void }) {
  return (
    <div className={styles.note} role="alert">
      <p className="text-body">Unable to load this repository.</p>
      {retry ? <Button onClick={retry}>Retry</Button> : null}
    </div>
  );
}

function Overview({
  state,
  open,
  scope,
}: {
  state: SnapshotState;
  open: Navigation["open"];
  scope: NavigationScope | undefined;
}) {
  if (state.status !== "ready") return <Loading state={state} />;
  const readme = state.snapshot.readme;
  if (!readme)
    return (
      <EmptyState
        title="No README yet"
        text="Add a README to describe setup, usage, and project context."
      />
    );
  return (
    <div className={styles.readme}>
      {scope ? (
        <Body text={readme} open={open} scope={scope} />
      ) : (
        <div className="repo-plain">{readme}</div>
      )}
    </div>
  );
}

function CopyHash({ hash }: { hash: string }) {
  return (
    <IconButton
      variant="ghost"
      size="sm"
      aria-label="Copy commit hash"
      title="Copy commit hash"
      onClick={(event) => {
        event.stopPropagation();
        void writeClipboardText(hash);
      }}
      icon={<CopyIcon size={14} aria-hidden="true" />}
    />
  );
}

const MOMENT = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const RestoreFile = lazy(() => import("./RestoreFile"));

/** A page narrower than this has the side over it. */
const PAGE_SHOWS = 240;
const NO_FILES: readonly RepoFile[] = [];

/** What a member who can push does with a commit: undo it, or put back a file
 * it deleted. */
type CommitActions = Readonly<{
  committing: Committing;
  /** The branch's files now. */
  files: readonly RepoFile[];
  /** Opens the history of the file at `path`. */
  onHistory(path: string): void;
  reload(): void;
  repository: Repository;
}>;

function CommitPage({
  actions,
  go,
  listed,
  profiles,
  route,
  session,
}: {
  actions: CommitActions | undefined;
  go(route: FilesRoute): void;
  listed: GitCommit | undefined;
  profiles: Profiles;
  route: FilesRoute & { commit: string };
  session: RelaySession;
}) {
  const state = useCommit(session, route.owner, route.dtag, route.commit);
  const shown = useMemo(
    () =>
      state.status === "ready" && state.snapshot.diff
        ? parseCommit(state.snapshot.diff)
        : undefined,
    [state],
  );
  const eyes = useFileEyes(
    route,
    state.status === "ready" ? state.snapshot.files : undefined,
  );
  const patch = shown?.patch ?? "";
  const deleted = useMemo(
    () =>
      new Set(
        patchFiles(patch).flatMap((file) =>
          file.change === "Deleted" ? [file.path] : [],
        ),
      ),
    [patch],
  );
  const [restoring, setRestoring] = useState<string>();
  const now = actions?.files;
  const fileAction = useCallback(
    (path: string) =>
      now && deleted.has(path) && !now.some((file) => file.path === path) ? (
        <span className={styles.restoreDeleted}>
          <Button
            onClick={() => setRestoring(path)}
            size="compact"
            variant="outline-subtle"
          >
            Restore
          </Button>
        </span>
      ) : (
        eyes(path)
      ),
    [deleted, eyes, now],
  );
  const restored = (path: string): Restoring => ({
    path,
    from: { commit: route.commit, path, before: true },
  });
  const subject = shown?.subject || listed?.subject;
  const author = shown?.author || listed?.author;
  const date = shown?.date ?? listed?.date;
  const pubkey = author ? authorKey(profiles, author) : undefined;
  return (
    <div className={styles.item}>
      <div className={styles.itemHead}>
        <BackLink
          label="Commits"
          onClick={() =>
            go({ owner: route.owner, dtag: route.dtag, tab: "commits" })
          }
        />
        <h2 className={styles.itemTitle}>
          {subject || route.commit.slice(0, 7)}
        </h2>
        {shown?.body ? <p className={styles.commitBody}>{shown.body}</p> : null}
        <div className={styles.itemMeta}>
          {author ? (
            <>
              <AuthorAvatar
                name={author}
                picture={pubkey ? profiles.get(pubkey)?.picture : undefined}
              />
              <span className={styles.metaName}>{author}</span>
            </>
          ) : null}
          {date ? <span>committed {MOMENT.format(date * 1000)}</span> : null}
          <CommitPill hash={route.commit} />
          <CopyHash hash={route.commit} />
          <CopyLinkButton
            route={{
              owner: route.owner,
              dtag: route.dtag,
              tab: "commits",
              commit: route.commit,
            }}
          />
          {actions && state.status === "ready" ? (
            <span className={styles.metaEnd}>
              <UndoCommit
                {...actions}
                commit={{
                  hash: route.commit,
                  subject: subject || route.commit.slice(0, 7),
                }}
                onUndone={() =>
                  go({ owner: route.owner, dtag: route.dtag, tab: "commits" })
                }
                refName={route.ref}
              />
            </span>
          ) : null}
        </div>
      </div>
      {actions && restoring ? (
        <Suspense>
          <RestoreFile
            {...actions}
            items={[
              restored(restoring),
              ...(isMedia({ name: restoring, type: "file" }) &&
              deleted.has(sidecarOf(restoring))
                ? [restored(sidecarOf(restoring))]
                : []),
            ]}
            message={`Restore ${fileName(restoring)}`}
            onClose={() => setRestoring(undefined)}
            onRestored={() =>
              go({ owner: route.owner, dtag: route.dtag, path: restoring })
            }
          />
        </Suspense>
      ) : null}
      {state.status === "error" ? (
        <Failed />
      ) : state.status === "loading" ? (
        <p className={styles.note} role="status">
          <LoadingSpinner />
          Loading commit…
        </p>
      ) : shown && patch ? (
        <PatchView
          fileAction={fileAction}
          label={`Changes in ${route.commit.slice(0, 7)}`}
          name={route.commit.slice(0, 7)}
          patch={patch}
          stats
        />
      ) : (
        <p className={styles.subtle}>No changes.</p>
      )}
    </div>
  );
}

function Commits({
  actions,
  branch,
  go,
  profiles,
  route,
  session,
  state,
}: {
  actions: CommitActions | undefined;
  branch: string | undefined;
  go(route: FilesRoute): void;
  profiles: Profiles;
  route: FilesRoute;
  session: RelaySession;
  state: SnapshotState;
}) {
  const snapshot = state.status === "ready" ? state.snapshot : undefined;
  const history = useHistory(route, {
    head: snapshot?.head,
    known: snapshot?.commits ?? [],
    path: "",
    ref: route.ref,
  });
  if (route.commit)
    return (
      <CommitPage
        actions={actions}
        go={go}
        key={route.commit}
        listed={
          state.status === "ready"
            ? state.snapshot.commits.find((c) => c.hash === route.commit)
            : undefined
        }
        profiles={profiles}
        route={route as FilesRoute & { commit: string }}
        session={session}
      />
    );
  if (state.status !== "ready") return <Loading state={state} />;
  // The listing comes with the latest 100; older ones are asked for.
  const older = state.snapshot.commits.length >= 100;
  const { commits, more } = history;
  if (!commits.length)
    return (
      <EmptyState
        title="No commits yet"
        text="Commits pushed to this repository will appear here."
      />
    );
  return (
    <>
      <div className={styles.listBar}>
        {branch ? (
          <span className={styles.branch}>
            <GitBranchIcon size={14} aria-hidden="true" />
            {branch}
          </span>
        ) : null}
        <span className={styles.subtle}>
          {older && more
            ? `Latest ${commits.length} commits`
            : `${commits.length} ${commits.length === 1 ? "commit" : "commits"}`}
        </span>
      </div>
      {byDay(commits).map(({ day, commits: made }) => (
        <section key={day}>
          <h3 className={styles.rowGroup}>{day}</h3>
          <ul className={styles.rows}>
            {made.map((c) => {
              const pubkey = authorKey(profiles, c.author);
              const commitRoute: FilesRoute = {
                owner: route.owner,
                dtag: route.dtag,
                tab: "commits",
                commit: c.hash,
              };
              return (
                <li key={c.hash}>
                  <button
                    className={styles.row}
                    onClick={() => go(commitRoute)}
                    type="button"
                  >
                    <AuthorAvatar
                      name={c.author}
                      picture={
                        pubkey ? profiles.get(pubkey)?.picture : undefined
                      }
                    />
                    <span className={styles.rowMain}>
                      <span className={`${styles.rowTitle} ${styles.truncate}`}>
                        {c.subject}
                      </span>
                      <span className={`${styles.rowNote} ${styles.truncate}`}>
                        {c.author} committed {timeAgo(c.date)}
                      </span>
                    </span>
                    <CommitPill hash={c.hash} />
                  </button>
                  <span className={styles.rowCopy}>
                    <CopyHash hash={c.hash} />
                    <CopyLinkButton route={commitRoute} />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {older ? <OlderCommits history={history} /> : null}
    </>
  );
}

function Channels({
  open,
  scope,
  session,
  state,
}: {
  open: Navigation["open"];
  scope: NavigationScope | undefined;
  session: RelaySession;
  state: Detail;
}) {
  useChannelList(session.channels);
  const ids = state.status === "ready" ? state.detail.channels : [];
  const key = ids.join(",");
  useEffect(() => {
    if (key) void session.channels.resolve?.(key.split(","));
  }, [session, key]);
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        <LoadingSpinner />
        Loading…
      </p>
    );
  if (state.status === "error") return <Failed />;
  const channels = ids.flatMap((id) => {
    const channel = session.channels.get?.(id);
    return channel ? [channel] : [];
  });
  if (!channels.length)
    return (
      <EmptyState
        title="No channels"
        text="Channels linked to this repository that you can open appear here."
      />
    );
  return (
    <ul className={styles.rows}>
      {channels.map((channel) => (
        <li key={channel.id}>
          <button
            className={styles.row}
            onClick={() =>
              scope &&
              void open({
                version: 1,
                kind: "conversation",
                scope,
                channelId: channel.id,
              })
            }
            type="button"
          >
            <HashIcon className={styles.rowIcon} size={16} aria-hidden="true" />
            <span className={`${styles.rowTitle} ${styles.truncate}`}>
              {channel.name}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Everyone who committed, plus the owner, most commits first. */
function contributorList(
  commits: readonly { author: string }[],
  owner: string,
  profiles: Profiles,
) {
  const people = new Map<
    string,
    { name: string; pubkey?: string; commits: number }
  >();
  for (const c of commits) {
    const pubkey = authorKey(profiles, c.author);
    const id = pubkey ?? c.author;
    const entry = people.get(id) ?? {
      name: c.author,
      ...(pubkey ? { pubkey } : {}),
      commits: 0,
    };
    entry.commits++;
    people.set(id, entry);
  }
  if (!people.has(owner))
    people.set(owner, {
      name: profileName(profiles, owner),
      pubkey: owner,
      commits: 0,
    });
  return [...people.values()].sort((a, b) => b.commits - a.commits);
}

function Contributors({
  issues,
  owner,
  profiles,
  prs,
  state,
}: {
  issues: Detail;
  owner: string;
  profiles: Profiles;
  prs: Detail;
  state: SnapshotState;
}) {
  if (state.status !== "ready") return <Loading state={state} />;
  const people = contributorList(state.snapshot.commits, owner, profiles);
  const count = (detail: Detail, pubkey?: string) =>
    pubkey && detail.status === "ready"
      ? detail.detail.items.filter((item) => item.pubkey === pubkey).length
      : 0;
  return (
    <ul className={styles.rows}>
      {people.map((person) => (
        <li key={person.pubkey ?? person.name}>
          <div className={styles.row}>
            <AuthorAvatar
              name={person.name}
              picture={
                person.pubkey ? profiles.get(person.pubkey)?.picture : undefined
              }
            />
            <span className={`${styles.personName} ${styles.truncate}`}>
              {person.name}
            </span>
            <span className={`${styles.personKey} ${styles.truncate}`}>
              {person.pubkey ?? "Buzz contributor"}
            </span>
            <Hint text="Commits">
              <span className={styles.stat}>
                <GitCommitIcon size={14} aria-hidden="true" />
                {person.commits}
              </span>
            </Hint>
            <Hint text="Reviews">
              <span className={styles.stat}>
                <GitPullRequestIcon size={14} aria-hidden="true" />
                {count(prs, person.pubkey)}
              </span>
            </Hint>
            <Hint text="Tasks">
              <span className={styles.stat}>
                <CircleDotIcon size={14} aria-hidden="true" />
                {count(issues, person.pubkey)}
              </span>
            </Hint>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Every file and folder in the repository. */
function entryCount(files: readonly { path: string }[]) {
  const folders = new Set<string>();
  for (const { path } of files)
    for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1))
      folders.add(path.slice(0, at));
  return files.length + folders.size;
}

/** The number after each tab's name, once it is known: its branches, every
 * file and folder in the repository, its commits (the latest 100 are read),
 * tasks, reviews, channels and contributors. */
function tabCounts(
  refs: RefsState,
  state: SnapshotState,
  detail: Detail,
  issues: Detail,
  prs: Detail,
  owner: string,
  profiles: Profiles,
): Partial<Record<RepositoryTab, string>> {
  const items = (tab: "tasks" | "review", loaded: Detail) =>
    loaded.status === "ready"
      ? { [tab]: String(loaded.detail.items.length) }
      : {};
  const snapshot = state.status === "ready" ? state.snapshot : undefined;
  return {
    ...(refs.status === "ready"
      ? { branches: String(refs.refs.branches.length) }
      : {}),
    ...(snapshot
      ? {
          files: String(entryCount(snapshot.files)),
          commits:
            snapshot.commits.length >= 100
              ? "100+"
              : String(snapshot.commits.length),
          contributors: String(
            contributorList(snapshot.commits, owner, profiles).length,
          ),
        }
      : {}),
    ...(detail.status === "ready"
      ? { channels: String(detail.detail.channels.length) }
      : {}),
    ...items("tasks", issues),
    ...items("review", prs),
  };
}

/** The tabs that show the picked branch or tag; the rest are the
 * repository's own. */
const FOLLOWS_REF: readonly RepositoryTab[] = [
  "overview",
  "files",
  "commits",
  "contributors",
];

export function RepositoryPage({
  back,
  chat,
  go: leave,
  open,
  route,
  scope,
  session,
  viewer,
}: {
  back(): void;
  /** The host's conversation and split, for the agent chat beside the page. */
  chat: ChatHost;
  go(route: FilesRoute | null): void;
  open: Navigation["open"];
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const tab = route.tab ?? "files";
  // A move within the repository stays on the branch shown unless it names
  // one (`ref: undefined` for the default branch).
  const go = (next: RepoMove | null) => {
    if (!next) return leave(null);
    const { ref: named, ...rest } = next;
    const ref =
      "ref" in next
        ? named
        : next.owner === route.owner && next.dtag === route.dtag
          ? route.ref
          : undefined;
    leave(ref ? { ...rest, ref } : rest);
  };
  const { state, reload, pushes } = useLiveSnapshot(session, route);
  const known = useRepository(session, route.owner, route.dtag);
  const repository: Repository = known ?? {
    owner: route.owner,
    dtag: route.dtag,
    name: route.dtag,
    channelId: null,
  };
  const [refsRead, setRefsRead] = useState(0);
  const { state: refs, current: refsCurrent } = useRefs(
    route.owner,
    route.dtag,
    refsRead + pushes,
  );
  const reloadRefs = () => setRefsRead((n) => n + 1);
  const listed = refs.status === "ready" ? refs.refs : undefined;
  const announced = useBranches(session, [repository]).get(
    `${route.owner}/${route.dtag}`,
  );
  const branch = listed?.branch ?? announced;
  const profiles = useProfiles(session, [
    route.owner,
    ...(viewer ? [viewer] : []),
  ]);
  const [changes, setChanges] = useState(0);
  const [rulesRead, setRulesRead] = useState(0);
  const detail = useDetail(session, route, undefined, rulesRead);
  const issues = useDetail(session, route, "issues", changes);
  const prs = useDetail(session, route, "prs", changes);
  const reviewStates = useStates(
    session,
    prs.status === "ready" ? prs.detail : undefined,
    changes,
  );
  const reviews = useMemo(
    () =>
      reviewsByBranch(
        prs.status === "ready" ? prs.detail.items : [],
        reviewStates,
      ),
    [prs, reviewStates],
  );
  const role = useChannelRole(session, repository.channelId);
  const reads = useListedChannel(
    session.channels,
    repository.channelId ?? undefined,
    isChannelGuest,
  );
  const access: BranchAccess = {
    canPush: role === "member" || role === "admin" || role === "owner",
    isAdmin: role === "admin" || role === "owner",
  };
  const channel = useChannelName(session)(repository.channelId);
  const rules =
    detail.status === "ready" ? detail.detail.entity.event.tags : undefined;
  const news = useNewsChannel(session, repository.channelId);
  const [reviewing, setReviewing] = useState<RepoRef>();
  const [opened, setOpened] = useState<OpenedFile>();
  const [version, setVersion] = useState<Version>();
  const [picked, setPicked] = useState<
    ComponentProps<typeof UploadFiles>["picked"] & { folder: string }
  >();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the editor closes with the page it was opened on
  useEffect(
    () => () => {
      setOpened(undefined);
      setVersion(undefined);
    },
    [tab, route.ref, route.path, route.archive],
  );
  const [pane, setPane] = useState<"history" | "search">();
  const historyOpen = pane === "history";
  const setHistoryOpen = (open: boolean) =>
    setPane(open ? "history" : undefined);
  const page = useRef<HTMLDivElement>(null);
  /** In a narrow window the side covers the page: what it opens there shows
   * once it is out of the way. */
  const uncover = () => {
    const covered = (page.current?.clientWidth ?? PAGE_SHOWS) < PAGE_SHOWS;
    if (covered) setPane(undefined);
    return covered;
  };
  /** The line a result opened, and the file it opened over the results. */
  const [line, setLine] = useState<{ path: string; line: number }>();
  const [over, setOver] = useState<string>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: they go with the file on screen
  useEffect(() => {
    if (line && line.path !== route.path) setLine(undefined);
    if (over !== undefined && over !== route.path) setOver(undefined);
  }, [route.path]);
  const [actions, setActions] = useState<HTMLSpanElement | null>(null);
  const counts = tabCounts(
    refs,
    state,
    detail,
    issues,
    prs,
    route.owner,
    profiles,
  );
  // Files always opens at the repository's top, even from Files itself.
  const select = (next: RepositoryTab) =>
    go({
      owner: route.owner,
      dtag: route.dtag,
      ...(next === "files" ? {} : { tab: next }),
    });
  const follows = FOLLOWS_REF.includes(tab);
  const shown = route.ref ? shortRef(route.ref) : undefined;
  const gone =
    route.ref && listed && refsCurrent && !tipOf(listed, route.ref)
      ? shown
      : undefined;
  const shownRef = route.ref ?? (branch ? branchRef(branch) : undefined);
  const announceReview = (id: string, title: string) => {
    if (news)
      session.messages.send(
        news.id,
        openedMessage(title, { owner: route.owner, dtag: route.dtag, id }),
      );
  };
  const openedReview = (id: string) => {
    setChanges((n) => n + 1);
    go({
      owner: route.owner,
      dtag: route.dtag,
      tab: "review",
      item: id,
    });
  };
  // A repository with no commit yet has no branch either; its first makes
  // `main`.
  const ontoRef = shownRef ?? branchRef("main");
  const onto = shortRef(ontoRef);
  const committing: Committing | undefined =
    access.canPush &&
    viewer &&
    listed &&
    onto.kind === "branch" &&
    state.status === "ready"
      ? {
          at: state.snapshot.head,
          author: profileName(profiles, viewer),
          branch: onto.name,
          blocked: pushBlocked(rules ?? [], ontoRef, role),
          news,
          announce: announceReview,
          taken: (name) =>
            listed?.branches.some((known) => known.name === name) === true,
          onBranch: (name) => {
            reloadRefs();
            go({ ...route, ref: branchRef(name) });
          },
          onReview: (id) => {
            reloadRefs();
            openedReview(id);
          },
        }
      : undefined;
  const view = useMemo<RepoView>(
    () => ({
      owner: route.owner,
      dtag: route.dtag,
      tab,
      ref: shownRef,
      path: route.path,
      archive: route.archive,
      item: route.item,
      commit: route.commit,
    }),
    [
      route.owner,
      route.dtag,
      tab,
      shownRef,
      route.path,
      route.archive,
      route.item,
      route.commit,
    ],
  );
  const subject = useMemo(() => repositorySubject(view), [view]);
  const previews = usePreviewTabs(
    chat.Workspace,
    `${route.owner}/${route.dtag}/${tab}/${route.item ?? route.commit ?? ""}`,
  );
  const head = state.status === "ready" ? state.snapshot.head : undefined;
  const historyPath = (route.archive ?? route.path ?? "").replace(/\/+$/, "");
  const history =
    tab === "files" && historyOpen && !gone
      ? {
          kind: "history" as const,
          close: () => setHistoryOpen(false),
          pane: (
            <FileHistory
              head={head}
              isFile={
                state.status === "ready" &&
                state.snapshot.files.some((file) => file.path === historyPath)
              }
              key={`${route.ref ?? ""}:${historyPath}`}
              onClose={() => setHistoryOpen(false)}
              onCommit={(commit) =>
                go({
                  owner: route.owner,
                  dtag: route.dtag,
                  tab: "commits",
                  commit,
                })
              }
              onView={
                opened || route.archive
                  ? undefined
                  : (commit) => {
                      setVersion({ commit, path: commit.path ?? historyPath });
                      uncover();
                    }
              }
              path={historyPath}
              pictureOf={(author) => {
                const pubkey = authorKey(profiles, author);
                return pubkey ? profiles.get(pubkey)?.picture : undefined;
              }}
              refName={route.ref}
              repository={repository}
              viewing={version?.commit.hash}
            />
          ),
        }
      : undefined;
  const searching = tab === "files" && pane === "search" && !gone;
  const search = useSearch(route, {
    active: searching,
    commit: head,
    files: state.status === "ready" ? state.snapshot.files : NO_FILES,
  });
  const found = searching
    ? {
        kind: "search" as const,
        close: () => setPane(undefined),
        pane: (
          <FileSearch
            editing={opened && "file" in opened ? opened.file.path : undefined}
            line={line}
            onClose={() => setPane(undefined)}
            onOpen={(path, at) => {
              setVersion(undefined);
              setLine(at ? { path, line: at } : undefined);
              if (uncover()) setOver(path);
              // Opening the page it is on already would start it over.
              if (route.path !== path || route.archive)
                go({ owner: route.owner, dtag: route.dtag, path });
            }}
            repository={repository}
            search={search}
          />
        ),
      }
    : undefined;
  const side = useChatSide({
    over: found ?? history ?? previews.over,
    chat,
    channelId: repository.channelId,
    channelName: channel ?? repository.name,
    empty: "Ask about this repository",
    session,
    subject,
  });
  return (
    <PreviewsProvider value={previews.toggle}>
      <div className={styles.repoSplit} data-chat={side.shown} ref={side.ref}>
        <div className={styles.repository} ref={page}>
          <header className={styles.tabs}>
            <Hint text="Back">
              <button
                aria-label="Back"
                className={styles.back}
                onClick={back}
                type="button"
              >
                <ArrowLeftIcon size={16} aria-hidden="true" />
              </button>
            </Hint>
            <FolderGitIcon size={16} aria-hidden="true" />
            <h2 className={styles.folderTitle}>{repository.name}</h2>
            {listed?.branch ? (
              <RefPicker
                access={access}
                go={go}
                locked={(ref) => isLocked(rules ?? [], ref)}
                onChanged={reloadRefs}
                refs={listed}
                reviews={reviews}
                route={route}
              />
            ) : null}
            {side.toggle}
          </header>
          <div className={styles.repoTabs}>
            <Tabs
              label="Repository"
              variant="panel"
              size="sm"
              value={tab}
              items={REPOSITORY_TABS.map((value) => ({
                value,
                label: LABELS[value],
                trailing:
                  counts[value] === undefined ? undefined : (
                    <span className={styles.tabCount}>{counts[value]}</span>
                  ),
              }))}
              onValueChange={select}
              trailingAction={
                <span className={styles.tabActions} ref={setActions} />
              }
            />
          </div>
          {route.ref && listed && follows && !gone ? (
            <RefStrip
              access={access}
              go={go}
              onReview={setReviewing}
              refs={listed}
              review={
                shown?.kind === "branch" ? reviews.get(shown.name) : undefined
              }
              route={route as FilesRoute & { ref: string }}
            />
          ) : null}
          <div className={styles.tabBody}>
            {tab === "files" && !pane && over && over === route.path ? (
              <div className={`${styles.versionStrip} ${styles.overStrip}`}>
                <MagnifyingGlassIcon
                  aria-hidden="true"
                  className={styles.versionIcon}
                  size={16}
                />
                <span className={styles.truncate}>
                  Found with “{search.text.trim()}”
                </span>
                <span className={styles.versionActions}>
                  <Button size="sm" onClick={() => setPane("search")}>
                    Back to results
                  </Button>
                </span>
              </div>
            ) : null}
            {state.status === "ready" && state.stale && !gone ? (
              <div className={styles.note} role="status">
                <p className="text-body-sm">
                  Unable to refresh the repository.
                </p>
                <Button size="sm" onClick={reload}>
                  Retry
                </Button>
              </div>
            ) : null}
            {tab === "branches" ? (
              <BranchesTab
                access={access}
                channel={channel}
                go={go}
                isOwner={viewer === route.owner}
                onChanged={reloadRefs}
                onReview={setReviewing}
                onRulesChanged={() => setRulesRead((n) => n + 1)}
                refs={refs}
                reviews={reviews}
                route={route}
                tags={rules}
              />
            ) : gone && follows && !opened ? (
              <div className={styles.note} role="status">
                <p className="text-body">
                  The {gone.kind} {gone.name} is no longer in {repository.name}.
                </p>
                <Button onClick={() => go({ ...route, ref: undefined })}>
                  Show {branch ?? "the default branch"}
                </Button>
              </div>
            ) : state.status === "error" &&
              (tab === "overview" ||
                tab === "commits" ||
                tab === "contributors") ? (
              <Failed retry={reload} />
            ) : tab === "overview" ? (
              <Overview state={state} open={open} scope={scope} />
            ) : tab === "files" ? (
              <FilesTab
                committing={committing}
                go={go}
                history={{
                  open: historyOpen,
                  toggle: () => setHistoryOpen(!historyOpen),
                  version,
                  onLatest: () => setVersion(undefined),
                }}
                opened={opened}
                onOpen={setOpened}
                onUpload={
                  committing && !picked
                    ? (chosen, folder) =>
                        chosen.length &&
                        setPicked({ committing, files: chosen, folder })
                    : undefined
                }
                reload={reload}
                repository={repository}
                route={route}
                search={{
                  open: pane === "search",
                  toggle: () =>
                    setPane(pane === "search" ? undefined : "search"),
                  line: line && line.path === route.path ? line : null,
                }}
                session={session}
                state={state}
              />
            ) : tab === "commits" ? (
              <Commits
                actions={
                  committing && state.status === "ready"
                    ? {
                        committing,
                        files: state.snapshot.files,
                        onHistory: (path) => {
                          setHistoryOpen(true);
                          go({ owner: route.owner, dtag: route.dtag, path });
                        },
                        reload,
                        repository,
                      }
                    : undefined
                }
                branch={shown?.name ?? branch}
                go={go}
                profiles={profiles}
                route={route}
                session={session}
                state={state}
              />
            ) : tab === "tasks" || tab === "review" ? (
              <WorkItems
                key={tab}
                actions={actions}
                branch={branch}
                branches={{
                  deletable: (name, commit) =>
                    access.isAdmin &&
                    rules !== undefined &&
                    name !== listed?.branch &&
                    listed?.branches.some(
                      (known) => known.name === name && known.commit === commit,
                    ) === true &&
                    !protectionOf(rules ?? [], branchRef(name)).noDelete,
                  remove: (name, commit) =>
                    deleteBranch(route, name, commit).then(reloadRefs),
                }}
                changed={() => setChanges((n) => n + 1)}
                go={go}
                kind={tab === "tasks" ? "issues" : "prs"}
                open={open}
                profileName={(pubkey) => profileName(profiles, pubkey)}
                profiles={profiles}
                route={route}
                scope={scope}
                session={session}
                viewer={reads ? undefined : viewer}
              />
            ) : tab === "channels" ? (
              <Channels
                open={open}
                scope={scope}
                session={session}
                state={detail}
              />
            ) : (
              <Contributors
                issues={issues}
                owner={route.owner}
                profiles={profiles}
                prs={prs}
                state={state}
              />
            )}
          </div>
          {picked ? (
            <UploadFiles
              committing={committing}
              files={state.status === "ready" ? state.snapshot.files : []}
              folder={picked.folder}
              onClose={() => setPicked(undefined)}
              picked={picked}
              reload={reload}
              repository={repository}
            />
          ) : null}
          {reviewing && viewer ? (
            <OpenReviewDialog
              branch={reviewing}
              main={branch ?? "main"}
              news={news}
              onClose={() => setReviewing(undefined)}
              onOpened={(id, announce) => {
                setReviewing(undefined);
                if (announce) announceReview(id, announce);
                openedReview(id);
              }}
              route={route}
              viewer={viewer}
            />
          ) : null}
        </div>
        {side.side}
      </div>
    </PreviewsProvider>
  );
}
