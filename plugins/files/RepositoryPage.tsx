/**
 * A repository as 0.X's repository view showed it: Back and the section
 * pills on top (Overview, Files, Commits, Tasks, Review, Channels,
 * Contributors), each section under its rounded title row. Files is the
 * tiles and details browser (Browser.tsx).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Conversation } from "../../src/features/conversation/service";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import { useChannelList } from "../../src/features/relay/react";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import {
  type EntityDetail,
  value,
} from "../../src/features/repos/destinations";
import type { GitSnapshot } from "../../src/features/repos/git";
import { entityTarget } from "../../src/features/repos/routes";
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
  UsersIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import {
  FilesTab,
  type FilesRoute,
  REPOSITORY_TABS,
  type RepositoryTab,
  type SnapshotState,
  useLiveSnapshot,
} from "./Browser";
import styles from "./Files.module.css";
import { AuthorAvatar, EmptyState, SectionHeader, timeAgo } from "./RepoParts";
import type { Repository } from "./relocate";
import { useBranches } from "./RepositoryList";
import { useRepositories } from "./repositories";

const LABELS: Record<RepositoryTab, string> = {
  overview: "Overview",
  files: "Files",
  commits: "Commits",
  tasks: "Tasks",
  review: "Review",
  channels: "Channels",
  contributors: "Contributors",
};

type Profiles = ReturnType<RelaySession["profiles"]["snapshot"]>;

function useProfiles(session: RelaySession, pubkeys: readonly string[]) {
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

const profileName = (profiles: Profiles, pubkey: string) => {
  const profile = profiles.get(pubkey);
  return profile && !profile.nameIsFallback
    ? profile.name
    : (formatPublicKey(pubkey) ?? pubkey.slice(0, 8));
};

/** The profile a commit author's name belongs to, when one is loaded. */
function authorKey(profiles: Profiles, name: string) {
  for (const [pubkey, profile] of profiles)
    if (!profile.nameIsFallback && profile.name === name) return pubkey;
  return undefined;
}

/** The repository's announcement detail, with its tasks or reviews. */
function useDetail(
  session: RelaySession,
  route: FilesRoute,
  tab?: "issues" | "prs",
) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; detail: EntityDetail }
    | { status: "error" }
  >({ status: "loading" });
  const { owner, dtag } = route;
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    session.repositories
      .load(
        { type: "repo", owner, dtag, ...(tab ? { tab } : {}) },
        controller.signal,
      )
      .then(
        (detail) => setState({ status: "ready", detail }),
        () => !controller.signal.aborted && setState({ status: "error" }),
      );
    return () => controller.abort();
  }, [session, owner, dtag, tab]);
  return state;
}

function Loading({ state }: { state: SnapshotState }) {
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        {state.attempt
          ? "Still downloading the repository. A first visit to a large repository takes a while…"
          : "Loading the repository…"}
      </p>
    );
  return null;
}

function Failed({ retry }: { retry?: () => void }) {
  return (
    <div className={styles.note} role="alert">
      <p className="text-body">The repository couldn't be read.</p>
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

function useCommit(session: RelaySession, route: FilesRoute) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; snapshot: GitSnapshot }
    | { status: "error" }
  >({ status: "loading" });
  const { owner, dtag, commit } = route;
  useEffect(() => {
    if (!commit || !session.projectGit) return;
    const controller = new AbortController();
    setState({ status: "loading" });
    session.projectGit.read({ owner, dtag, commit }, controller.signal).then(
      (snapshot) => setState({ status: "ready", snapshot }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [session, owner, dtag, commit]);
  return state;
}

function Commits({
  branch,
  go,
  profiles,
  route,
  session,
  state,
}: {
  branch: string | undefined;
  go(route: FilesRoute): void;
  profiles: Profiles;
  route: FilesRoute;
  session: RelaySession;
  state: SnapshotState;
}) {
  const commit = useCommit(session, route);
  if (state.status !== "ready") return <Loading state={state} />;
  if (route.commit) {
    const listed = state.snapshot.commits.find((c) => c.hash === route.commit);
    return (
      <>
        <div className={styles.commitRow}>
          <Button
            variant="link"
            size="text"
            onClick={() =>
              go({ owner: route.owner, dtag: route.dtag, tab: "commits" })
            }
          >
            All commits
          </Button>
          <span className={`${styles.commitText} ${styles.truncate}`}>
            {listed?.subject}
          </span>
          <code className={styles.hash}>{route.commit.slice(0, 7)}</code>
          <CopyHash hash={route.commit} />
        </div>
        {commit.status === "ready" ? (
          <pre className={styles.diff}>
            {commit.snapshot.diff ?? "No changes."}
          </pre>
        ) : commit.status === "error" ? (
          <Failed />
        ) : (
          <p className={styles.note} role="status">
            Loading the commit…
          </p>
        )}
      </>
    );
  }
  return (
    <ul className={styles.rows}>
      {state.snapshot.commits.map((c) => {
        const pubkey = authorKey(profiles, c.author);
        return (
          <li key={c.hash}>
            <button
              className={styles.row}
              onClick={() =>
                go({
                  owner: route.owner,
                  dtag: route.dtag,
                  tab: "commits",
                  commit: c.hash,
                })
              }
              type="button"
            >
              <GitCommitIcon
                className={styles.rowIcon}
                size={16}
                aria-hidden="true"
              />
              <span className={`${styles.rowTitle} ${styles.truncate}`}>
                {c.subject}
              </span>
              <code className={styles.hash}>{c.hash.slice(0, 7)}</code>
              {branch ? (
                <span className={styles.branch}>
                  <GitBranchIcon size={14} aria-hidden="true" />
                  {branch}
                </span>
              ) : null}
              <span title={c.author}>
                <AuthorAvatar
                  name={c.author}
                  picture={pubkey ? profiles.get(pubkey)?.picture : undefined}
                />
              </span>
              <span className={styles.rowTime}>{timeAgo(c.date)}</span>
            </button>
            <span className={styles.rowCopy}>
              <CopyHash hash={c.hash} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Items({
  kind,
  open,
  profiles,
  route,
  scope,
  session,
}: {
  kind: "issues" | "prs";
  open: Navigation["open"];
  profiles: Profiles;
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
}) {
  const state = useDetail(session, route, kind);
  const items = state.status === "ready" ? state.detail.items : [];
  useProfiles(
    session,
    items.map((item) => item.pubkey),
  );
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        Loading…
      </p>
    );
  if (state.status === "error") return <Failed />;
  if (!items.length)
    return kind === "issues" ? (
      <EmptyState
        title="No tasks yet"
        text="Tasks created for this repository will appear here."
      />
    ) : (
      <EmptyState
        title="No reviews yet"
        text="Pull requests opened for this repository will appear here."
      />
    );
  const Icon = kind === "issues" ? CircleDotIcon : GitPullRequestIcon;
  return (
    <ul className={styles.rows}>
      {[...items]
        .sort((a, b) => b.created_at - a.created_at)
        .map((item: EventData) => (
          <li key={item.id}>
            <button
              className={styles.row}
              onClick={() =>
                scope &&
                void open(
                  entityTarget(
                    {
                      type: kind === "issues" ? "issue" : "pr",
                      owner: route.owner,
                      dtag: route.dtag,
                      id: item.id,
                    },
                    scope,
                  ),
                )
              }
              type="button"
            >
              <Icon className={styles.rowIcon} size={16} aria-hidden="true" />
              <span className={`${styles.rowTitle} ${styles.truncate}`}>
                {value(item, "subject") ?? item.content.split("\n")[0]}
              </span>
              <span title={profileName(profiles, item.pubkey)}>
                <AuthorAvatar
                  name={profileName(profiles, item.pubkey)}
                  picture={profiles.get(item.pubkey)?.picture}
                />
              </span>
              <span className={styles.rowTime}>{timeAgo(item.created_at)}</span>
            </button>
          </li>
        ))}
    </ul>
  );
}

function Channels({
  open,
  route,
  scope,
  session,
}: {
  open: Navigation["open"];
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
}) {
  const state = useDetail(session, route);
  useChannelList(session.channels);
  const ids = state.status === "ready" ? state.detail.channels : [];
  const key = ids.join(",");
  useEffect(() => {
    if (key) void session.channels.resolve?.(key.split(","));
  }, [session, key]);
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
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

function Contributors({
  owner,
  profiles,
  route,
  session,
  state,
}: {
  owner: string;
  profiles: Profiles;
  route: FilesRoute;
  session: RelaySession;
  state: SnapshotState;
}) {
  const issues = useDetail(session, route, "issues");
  const prs = useDetail(session, route, "prs");
  if (state.status !== "ready") return <Loading state={state} />;
  const people = new Map<
    string,
    { name: string; pubkey?: string; commits: number }
  >();
  for (const c of state.snapshot.commits) {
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
  const count = (detail: typeof issues, pubkey?: string) =>
    pubkey && detail.status === "ready"
      ? detail.detail.items.filter((item) => item.pubkey === pubkey).length
      : 0;
  return (
    <ul className={styles.rows}>
      {[...people.values()]
        .sort((a, b) => b.commits - a.commits)
        .map((person) => (
          <li key={person.pubkey ?? person.name}>
            <div className={styles.row}>
              <AuthorAvatar
                name={person.name}
                picture={
                  person.pubkey
                    ? profiles.get(person.pubkey)?.picture
                    : undefined
                }
              />
              <span className={`${styles.personName} ${styles.truncate}`}>
                {person.name}
              </span>
              <span className={`${styles.personKey} ${styles.truncate}`}>
                {person.pubkey ?? "Buzz contributor"}
              </span>
              <span className={styles.stat} title="Commits">
                <GitCommitIcon size={14} aria-hidden="true" />
                {person.commits}
              </span>
              <span className={styles.stat} title="Reviews">
                <GitPullRequestIcon size={14} aria-hidden="true" />
                {count(prs, person.pubkey)}
              </span>
              <span className={styles.stat} title="Tasks">
                <CircleDotIcon size={14} aria-hidden="true" />
                {count(issues, person.pubkey)}
              </span>
            </div>
          </li>
        ))}
    </ul>
  );
}

const SECTION_ICONS = {
  commits: GitCommitIcon,
  tasks: CircleDotIcon,
  review: GitPullRequestIcon,
  channels: HashIcon,
  contributors: UsersIcon,
};

export function RepositoryPage({
  back,
  conversation,
  go,
  open,
  route,
  scope,
  session,
  viewer,
}: {
  back(): void;
  conversation: Conversation;
  go(route: FilesRoute | null): void;
  open: Navigation["open"];
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const tab = route.tab ?? "files";
  const { state, reload } = useLiveSnapshot(session, route);
  const known = useRepositories(session).find(
    (candidate) =>
      candidate.owner === route.owner && candidate.dtag === route.dtag,
  );
  const repository: Repository = known ?? {
    owner: route.owner,
    dtag: route.dtag,
    name: route.dtag,
    channelId: null,
  };
  const branch = useBranches(session, [repository]).get(
    `${route.owner}/${route.dtag}`,
  );
  const profiles = useProfiles(session, [route.owner]);
  const select = (next: RepositoryTab) =>
    go({
      owner: route.owner,
      dtag: route.dtag,
      ...(next === "files" ? {} : { tab: next }),
    });
  const Icon =
    tab in SECTION_ICONS
      ? SECTION_ICONS[tab as keyof typeof SECTION_ICONS]
      : null;
  return (
    <div className={styles.repository}>
      <div className={styles.tabs} role="tablist" aria-label="Repository">
        <button
          aria-label="Back"
          className={styles.back}
          onClick={back}
          title="Back"
          type="button"
        >
          <ArrowLeftIcon size={16} aria-hidden="true" />
        </button>
        {REPOSITORY_TABS.map((value) => (
          <button
            aria-selected={tab === value}
            className={styles.tab}
            key={value}
            onClick={() => select(value)}
            role="tab"
            type="button"
          >
            {LABELS[value]}
          </button>
        ))}
      </div>
      <div className={styles.tabBody}>
        {Icon ? (
          <SectionHeader
            icon={<Icon size={16} aria-hidden="true" />}
            title={LABELS[tab]}
          />
        ) : null}
        {state.status === "error" &&
        (tab === "overview" || tab === "commits" || tab === "contributors") ? (
          <Failed retry={reload} />
        ) : tab === "overview" ? (
          <Overview state={state} open={open} scope={scope} />
        ) : tab === "files" ? (
          <FilesTab
            conversation={conversation}
            go={go}
            open={open}
            reload={reload}
            repository={repository}
            route={route}
            scope={scope}
            session={session}
            state={state}
            viewer={viewer}
          />
        ) : tab === "commits" ? (
          <Commits
            branch={branch}
            go={go}
            profiles={profiles}
            route={route}
            session={session}
            state={state}
          />
        ) : tab === "tasks" || tab === "review" ? (
          <Items
            key={tab}
            kind={tab === "tasks" ? "issues" : "prs"}
            open={open}
            profiles={profiles}
            route={route}
            scope={scope}
            session={session}
          />
        ) : tab === "channels" ? (
          <Channels open={open} route={route} scope={scope} session={session} />
        ) : (
          <Contributors
            owner={route.owner}
            profiles={profiles}
            route={route}
            session={session}
            state={state}
          />
        )}
      </div>
    </div>
  );
}
