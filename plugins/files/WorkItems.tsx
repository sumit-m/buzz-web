/**
 * A repository's Tasks and Review sections as 0.X's: the list with each
 * one's state, one task or review with its description, state actions and
 * discussion, and Create task in the page. Tasks are NIP-34 issues (1621),
 * reviews pull requests (1618); states are 1630–1633 and comments notes
 * rooted on them (kind 1), as 0.X wrote them. The worker signs what the
 * viewer writes (`manage.ts`).
 */
import type { Profiles } from "../shared/profiles";
import { Hint } from "../shared/Hint";
import { failureText } from "../shared/file-server/paths";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useState } from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import {
  type EntityDetail,
  value,
  values,
} from "../../src/features/repos/destinations";
import { Body } from "../../src/bundled/repos/RepoPage";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  CircleDotIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  PlusIcon,
  XCircleIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";
import type { FilesRoute } from "./Browser";
import { AttachedFiles, withoutAttached } from "./Attached";
import { CopyLinkButton } from "./FilesLink";
import { linksOf } from "./linked";
import { useFileEyes } from "./PreviewTabs";
import styles from "./Files.module.css";
import { loadRepository } from "./repositories";
import { commentOn, createTask, setItemStatus, useNewsChannel } from "./manage";
import { parseCommit, useCommit } from "./commit";
import {
  MergeDialog,
  MergeLine,
  type ReviewEvent,
  ReviewChanges,
  useComparison,
  useReviewEvents,
} from "./Review";
import { timeAgo } from "../shared/time-ago";
import { AuthorAvatar, BackLink, EmptyState } from "./RepoParts";
import {
  maintainersOf,
  mergedMessage,
  newestStatuses,
  openedMessage,
  STATE_OF,
  STATUS_KINDS,
  type State,
  subject,
} from "./reviews";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill, PatchView } from "../shared/PatchView";
import { SegmentedToggle } from "../shared/SegmentedToggle";

type Kind = "issues" | "prs";

type Filter = "open" | "done" | "closed" | "all";
const FILTERS: readonly Filter[] = ["open", "done", "closed", "all"];
/** The filter a state is listed under: a draft is still open. */
const filterOf = (state: State) => (state === "draft" ? "open" : state);

/** Deleting a review's branch once it is merged, where the viewer may. */
export type BranchRemoval = Readonly<{
  deletable(name: string, commit: string): boolean;
  remove(name: string, commit: string): Promise<void>;
}>;

export function StateIcon({
  kind,
  size = 16,
  state,
}: {
  kind: Kind;
  size?: number;
  state: State;
}) {
  const props = { size, "aria-hidden": true as const };
  if (state === "done")
    return kind === "prs" ? (
      <GitMergeIcon {...props} className={styles.stateDone} />
    ) : (
      <CheckCircleIcon {...props} className={styles.stateDone} />
    );
  if (state === "closed")
    return <XCircleIcon {...props} className={styles.stateClosed} />;
  if (state === "draft")
    return <CircleDashedIcon {...props} className={styles.stateClosed} />;
  return kind === "prs" ? (
    <GitPullRequestIcon {...props} className={styles.stateOpen} />
  ) : (
    <CircleDotIcon {...props} className={styles.stateOpen} />
  );
}

export const stateLabel = (kind: Kind, state: State) =>
  state === "done"
    ? kind === "prs"
      ? "Merged"
      : "Done"
    : state === "closed"
      ? "Closed"
      : state === "draft"
        ? "Draft"
        : "Open";

const filterLabel = (kind: Kind, filter: Filter) =>
  filter === "all" ? "All" : stateLabel(kind, filter);

/** Each item's latest state, with who set it and when, from those allowed to set it: its author, the
 * repository's owner or its maintainers (as 1.x reads one item's). */
export function useStates(
  session: RelaySession,
  detail: EntityDetail | undefined,
  refresh: number,
) {
  const [states, setStates] = useState<
    ReadonlyMap<string, { state: State; by: string; at: number }>
  >(new Map());
  const ids = detail?.items.map((item) => item.id).join(",") ?? "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ids` stands for `detail.items`; `refresh` reads again
  useEffect(() => {
    const read = session.snapshotRead;
    if (!read || !detail || !ids) return;
    const controller = new AbortController();
    const entity = detail.entity;
    read([{ kinds: STATUS_KINDS, "#e": ids.split(","), limit: 500 }], {
      signal: controller.signal,
    }).then(
      (events) => {
        const newest = newestStatuses(events, detail.items, [
          entity.owner,
          ...maintainersOf(entity.event),
        ]);
        setStates(
          new Map(
            [...newest].map(([id, event]) => [
              id,
              {
                state: STATE_OF[event.kind] ?? "open",
                by: event.pubkey,
                at: event.created_at,
              },
            ]),
          ),
        );
      },
      () => {},
    );
    return () => controller.abort();
  }, [session, ids, refresh]);
  return states;
}

function useItems(
  session: RelaySession,
  route: FilesRoute,
  kind: Kind,
  refresh: number,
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
    loadRepository(
      session,
      { type: "repo", owner, dtag, tab: kind },
      controller.signal,
    ).then(
      (detail) => setState({ status: "ready", detail }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [session, owner, dtag, kind, refresh]);
  return state;
}

function CreateTask({
  onClose,
  onCreated,
  route,
}: {
  onClose(): void;
  onCreated(id: string): void;
  route: FilesRoute;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const create = async () => {
    setPending(true);
    setError(undefined);
    try {
      onCreated(await createTask(route, title, body));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      aria-label="Create task"
      className={`${styles.createForm} ${styles.itemForm}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className={styles.createHead}>
        <h3>Create task</h3>
        <IconButton
          aria-label="Close"
          size="sm"
          disabled={pending}
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={onClose}
        />
      </div>
      <Field label="Title">
        <Input
          autoFocus
          placeholder="What needs doing"
          value={title}
          maxLength={256}
          disabled={pending}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <Field label="Description" optional>
        <Textarea
          rows={5}
          placeholder="Details, steps or links."
          value={body}
          disabled={pending}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.createFoot}>
        <Button disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="prominent"
          loading={pending}
          disabled={pending || !title.trim()}
          onClick={() => void create()}
        >
          Create task
        </Button>
      </div>
    </section>
  );
}

/** One task or review: its description, state and discussion. */
/** A review's last commit alone, when its range against the branch is gone. */
function TipChanges({
  commit,
  go,
  route,
  session,
}: {
  commit: string;
  go(route: FilesRoute): void;
  route: FilesRoute;
  session: RelaySession;
}) {
  const { owner, dtag } = route;
  const state = useCommit(session, owner, dtag, commit);
  const patch = useMemo(
    () =>
      state.status === "ready" && state.snapshot.diff
        ? parseCommit(state.snapshot.diff).patch
        : "",
    [state],
  );
  const eyes = useFileEyes(
    route,
    state.status === "ready" ? state.snapshot.files : undefined,
  );
  const heading = (
    <>
      <span className={styles.sectionLabel}>Changes</span>{" "}
      <CommitPill
        hash={commit}
        onOpen={() => go({ owner, dtag, tab: "commits", commit })}
      />
    </>
  );
  if (state.status === "ready" && patch)
    return (
      <PatchView
        fileAction={eyes}
        heading={heading}
        label={`Changes in ${commit.slice(0, 7)}`}
        name={commit.slice(0, 7)}
        patch={patch}
        stats
      />
    );
  return (
    <div className={styles.itemColumn}>
      <p className={styles.changesHead}>{heading}</p>
      <p className={styles.subtle} role="status">
        {state.status === "loading"
          ? "Loading changes…"
          : state.status === "error"
            ? "Unable to load the changes."
            : "No changes."}
      </p>
    </div>
  );
}

function ItemView({
  branch,
  branches,
  go,
  kind,
  open,
  profileName,
  profiles,
  route,
  scope,
  session,
  viewer,
  changed,
}: {
  /** The repository's branch, which a review merges into. */
  branch: string | undefined;
  branches: BranchRemoval | undefined;
  /** After a change here, so the list behind it reads again. */
  changed(): void;
  go(route: FilesRoute): void;
  kind: Kind;
  open: Navigation["open"];
  profileName(pubkey: string): string;
  profiles: Profiles;
  route: FilesRoute & { item: string };
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; detail: EntityDetail }
    | { status: "error" }
  >({ status: "loading" });
  const { owner, dtag, item: id } = route;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` reads again
  useEffect(() => {
    const controller = new AbortController();
    loadRepository(
      session,
      { type: kind === "prs" ? "pr" : "issue", owner, dtag, id },
      controller.signal,
    ).then(
      (detail) => setState({ status: "ready", detail }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [session, owner, dtag, id, kind, refresh]);
  const back = () =>
    go({ owner, dtag, tab: kind === "prs" ? "review" : "tasks" });
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        <LoadingSpinner />
        Loading…
      </p>
    );
  if (state.status === "error" || !state.detail.item)
    return (
      <div className={styles.note} role="alert">
        <p className="text-body">
          Unable to load this {kind === "prs" ? "review" : "task"}.
        </p>
        <Button onClick={back}>Back</Button>
      </div>
    );
  return (
    <ItemPage
      back={back}
      branch={branch}
      branches={branches}
      detail={state.detail}
      go={go}
      item={state.detail.item}
      kind={kind}
      open={open}
      profileName={profileName}
      profiles={profiles}
      refresh={refresh}
      reload={() => {
        setRefresh((n) => n + 1);
        changed();
      }}
      route={route}
      scope={scope}
      session={session}
      viewer={viewer}
    />
  );
}

/** What a status or an update did, in a discussion's own words. */
function eventText(kind: Kind, event: ReviewEvent, before: number | undefined) {
  if (event.kind === 1619) return "pushed an update";
  if (event.kind === 1631)
    return kind === "prs" ? "merged this" : "marked this done";
  if (event.kind === 1632) return "closed this";
  if (event.kind === 1633) return "marked this as a draft";
  return before === 1633 ? "marked this ready for review" : "reopened this";
}

function ItemPage({
  back,
  branch,
  branches,
  detail,
  go,
  item,
  kind,
  open,
  profileName,
  profiles,
  refresh,
  reload,
  route,
  scope,
  session,
  viewer,
}: {
  back(): void;
  branch: string | undefined;
  branches: BranchRemoval | undefined;
  detail: EntityDetail;
  go(route: FilesRoute): void;
  item: EventData;
  kind: Kind;
  open: Navigation["open"];
  profileName(pubkey: string): string;
  profiles: Profiles;
  refresh: number;
  /** After a change here: the item and the list behind it read again. */
  reload(): void;
  route: FilesRoute & { item: string };
  scope: NavigationScope | undefined;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const { owner, dtag } = route;
  const review = kind === "prs";
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [merging, setMerging] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [unmarked, setUnmarked] = useState<{
    commit: string;
    base: string | null;
  }>();
  const described = withoutAttached(item.content, item.tags).trim();
  const events = useReviewEvents(session, detail, refresh);
  const statuses = events.filter((event) => event.kind !== 1619);
  const last = statuses.at(-1);
  const current = (
    {
      Open: "open",
      Done: "done",
      Merged: "done",
      Closed: "closed",
      Draft: "draft",
    } as Record<string, State>
  )[detail.status ?? "Open"] as State;
  const comparison = useComparison(
    owner,
    dtag,
    review ? detail.commit : undefined,
    current === "done" && last?.kind === 1631 ? last.base : undefined,
    refresh,
  );
  const compared = comparison.status === "ready" ? comparison.value : undefined;
  const landed = review && current !== "done" && compared?.merged === true;
  const shown: State = landed ? "done" : current;
  const target = compared?.branch ?? branch ?? "main";
  const source = value(item, "branch-name");
  const canSet =
    !!viewer &&
    [item.pubkey, owner, ...maintainersOf(detail.entity.event)].includes(
      viewer,
    );
  const mergeable =
    review &&
    current === "open" &&
    !!compared?.base &&
    !compared.merged &&
    !compared.conflicts.length;
  const act = async (work: () => Promise<unknown>) => {
    setPending(true);
    setError(undefined);
    try {
      await work();
      reload();
      linksOf(session).want(
        { kind: review ? "review" : "task", owner, dtag, id: item.id },
        Date.now() / 1000,
      );
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      setPending(false);
    }
  };
  const status = (next: 1630 | 1631 | 1632 | 1633) =>
    void act(() => setItemStatus(route, item, next));
  const markMerged = async (merge: { commit: string; base: string | null }) => {
    const done = await act(() => setItemStatus(route, item, 1631, merge));
    setUnmarked(done ? undefined : merge);
    return done;
  };
  const news = useNewsChannel(
    session,
    value(detail.entity.event, "buzz-channel"),
  );
  const markReady = async () => {
    const done = await act(() => setItemStatus(route, item, 1630));
    if (done && news)
      session.messages.send(
        news.id,
        openedMessage(subject(item), { owner, dtag, id: item.id }),
      );
  };
  const actions = !canSet ? null : shown === "done" ? (
    landed ? (
      <Button
        size="sm"
        variant="prominent"
        disabled={pending}
        onClick={() => status(1631)}
      >
        Mark as merged
      </Button>
    ) : null
  ) : shown === "closed" ? (
    <Button size="sm" disabled={pending} onClick={() => status(1630)}>
      Reopen
    </Button>
  ) : (
    <>
      <Button size="sm" disabled={pending} onClick={() => status(1632)}>
        Close
      </Button>
      {!review ? (
        <Button
          size="sm"
          variant="prominent"
          disabled={pending}
          onClick={() => status(1631)}
        >
          Mark done
        </Button>
      ) : shown === "draft" ? (
        <Button
          size="sm"
          variant="prominent"
          disabled={pending}
          title={news && `Also announces the review in ${news.name}`}
          onClick={() => void markReady()}
        >
          Ready for review
        </Button>
      ) : unmarked ? (
        <Button
          size="sm"
          variant="prominent"
          disabled={pending}
          onClick={() => void markMerged(unmarked)}
        >
          Mark as merged
        </Button>
      ) : mergeable ? (
        <Button
          size="sm"
          variant="prominent"
          disabled={pending}
          onClick={() => setMerging(true)}
        >
          {refusal ? "Try again" : "Merge"}
        </Button>
      ) : null}
    </>
  );
  const timeline = [
    ...detail.activity.map((event) => ({ at: event.created_at, event })),
    ...events.map((mark, index) => ({
      at: mark.at,
      mark,
      before: events
        .slice(0, index)
        .filter((earlier) => earlier.kind !== 1619)
        .at(-1)?.kind,
    })),
  ].sort((a, b) => a.at - b.at);
  return (
    <div className={styles.item}>
      <div className={`${styles.itemHead} ${styles.itemColumn}`}>
        <BackLink label={review ? "Reviews" : "Tasks"} onClick={back} />
        <h2 className={styles.itemTitle}>{subject(item)}</h2>
        <div className={styles.itemMeta}>
          <span className={styles.itemState} data-state={shown}>
            <StateIcon kind={kind} state={shown} />
            {stateLabel(kind, shown)}
          </span>
          <AuthorAvatar
            name={profileName(item.pubkey)}
            picture={profiles.get(item.pubkey)?.picture}
          />
          <span className={styles.metaName}>{profileName(item.pubkey)}</span>
          <span>opened {timeAgo(item.created_at)}</span>
          <CopyLinkButton
            route={{
              owner,
              dtag,
              tab: review ? "review" : "tasks",
              item: item.id,
            }}
          />
          {actions ? (
            <span className={styles.itemActions}>{actions}</span>
          ) : null}
        </div>
        {review ? (
          <div className={styles.itemMeta}>
            {source ? (
              <>
                <span className={styles.branch}>
                  <GitBranchIcon size={14} aria-hidden="true" />
                  {source}
                </span>
                <ArrowRightIcon size={14} aria-hidden="true" />
              </>
            ) : null}
            <span className={styles.branch}>
              <GitBranchIcon size={14} aria-hidden="true" />
              {target}
            </span>
            {compared?.commits.length ? (
              <span>
                {compared.commits.length}{" "}
                {compared.commits.length === 1 ? "commit" : "commits"}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className={styles.itemColumn}>
        {described ? (
          scope ? (
            <Body text={described} open={open} scope={scope} />
          ) : (
            <div className="repo-plain">{described}</div>
          )
        ) : (
          <p className={styles.subtle}>No description.</p>
        )}
        <AttachedFiles session={session} tags={item.tags} />
      </div>
      {review ? (
        <div className={styles.itemColumn}>
          <MergeLine
            branch={target}
            canMerge={canSet}
            comparison={comparison}
            go={go}
            last={last}
            profileName={profileName}
            refusal={refusal}
            route={route}
            state={current}
            unmarked={unmarked?.commit}
          />
        </div>
      ) : null}
      {review && detail.commit ? (
        <ReviewChanges
          session={session}
          comparison={comparison}
          go={go}
          route={route}
          tip={detail.commit}
          {...(current === "done" && last?.kind === 1631 && last.commit
            ? {
                landed: (
                  <TipChanges
                    commit={last.commit}
                    go={go}
                    route={route}
                    session={session}
                  />
                ),
              }
            : {})}
          tipOnly={
            <TipChanges
              commit={detail.commit}
              go={go}
              route={route}
              session={session}
            />
          }
        />
      ) : null}
      <div className={`${styles.discussion} ${styles.itemColumn}`}>
        <h3 className={styles.itemSection}>
          Discussion
          <span className={styles.subtle}>{detail.activity.length}</span>
        </h3>
        <ul className={styles.comments}>
          {timeline.map((entry) =>
            "mark" in entry ? (
              <li className={styles.timelineEvent} key={entry.mark.id}>
                {entry.mark.kind === 1619 ? (
                  <GitCommitIcon size={14} aria-hidden="true" />
                ) : (
                  <StateIcon
                    kind={kind}
                    state={STATE_OF[entry.mark.kind] ?? "open"}
                  />
                )}
                <span>
                  {profileName(entry.mark.pubkey)}{" "}
                  {eventText(kind, entry.mark, entry.before)}
                </span>
                {entry.mark.commit ? (
                  <CommitPill
                    hash={entry.mark.commit}
                    onOpen={() =>
                      go({
                        owner,
                        dtag,
                        tab: "commits",
                        commit: entry.mark.commit as string,
                      })
                    }
                  />
                ) : null}
                <span>{timeAgo(entry.mark.at)}</span>
                <AttachedFiles session={session} tags={entry.mark.tags} />
              </li>
            ) : (
              <li className={styles.comment} key={entry.event.id}>
                <AuthorAvatar
                  name={profileName(entry.event.pubkey)}
                  picture={profiles.get(entry.event.pubkey)?.picture}
                />
                <div className={styles.commentMain}>
                  <p className={styles.commentHead}>
                    <strong>{profileName(entry.event.pubkey)}</strong>
                    <span className={styles.subtle}>
                      {timeAgo(entry.event.created_at)}
                    </span>
                  </p>
                  {scope ? (
                    <Body
                      text={withoutAttached(
                        entry.event.content,
                        entry.event.tags,
                      )}
                      open={open}
                      scope={scope}
                    />
                  ) : (
                    <div className="repo-plain">{entry.event.content}</div>
                  )}
                  <AttachedFiles session={session} tags={entry.event.tags} />
                </div>
              </li>
            ),
          )}
        </ul>
        {viewer ? (
          <div className={styles.commentBox}>
            <Textarea
              aria-label="Comment"
              rows={3}
              placeholder="Leave a comment"
              value={comment}
              disabled={pending}
              onChange={(event) => setComment(event.target.value)}
            />
            {error ? (
              <p className={`text-body ${styles.error}`} role="alert">
                {error}
              </p>
            ) : null}
            <div className={styles.commentActions}>
              <Button
                {...(review ? {} : { variant: "prominent" as const })}
                loading={pending}
                disabled={pending || !comment.trim()}
                onClick={() =>
                  void act(() => commentOn(route, item, comment)).then(
                    (done) => done && setComment(""),
                  )
                }
              >
                Comment
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      {merging && compared && viewer ? (
        <MergeDialog
          comparison={compared}
          description={item.content}
          name={profileName(viewer)}
          onClose={() => setMerging(false)}
          news={news}
          onMerged={(commit, { announce, removeBranch }) => {
            setMerging(false);
            setRefusal(undefined);
            void markMerged({ commit, base: compared.base }).then((done) => {
              if (done && announce && news)
                session.messages.send(
                  news.id,
                  mergedMessage(subject(item), target, {
                    owner,
                    dtag,
                    id: item.id,
                  }),
                );
            });
            if (removeBranch && source)
              branches
                ?.remove(source, compared.tip)
                .catch((failure) =>
                  setRefusal(
                    `Merged, but unable to delete ${source}. ${failureText(failure)}`,
                  ),
                );
          }}
          removable={
            source !== undefined &&
            branches?.deletable(source, compared.tip) === true
          }
          onRefused={(reason, stale) => {
            setMerging(false);
            setRefusal(reason);
            if (stale) reload();
          }}
          route={route}
          source={source}
          title={subject(item)}
        />
      ) : null}
    </div>
  );
}

export function WorkItems({
  actions,
  branch,
  branches,
  changed,
  go,
  kind,
  open,
  profileName,
  profiles,
  route,
  scope,
  session,
  viewer,
}: {
  /** The end of the page's tab row, where Create task sits. */
  actions: HTMLElement | null;
  /** The repository's branch, which a review merges into. */
  branch: string | undefined;
  branches?: BranchRemoval | undefined;
  /** A task or review was created or changed. */
  changed(): void;
  go(route: FilesRoute): void;
  kind: Kind;
  open: Navigation["open"];
  profileName(pubkey: string): string;
  profiles: Profiles;
  route: FilesRoute;
  scope: NavigationScope | undefined;
  session: RelaySession;
  /** Undefined for someone who only reads here. */
  viewer: string | undefined;
}) {
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<Filter>("open");
  const state = useItems(session, route, kind, refresh);
  const detail = state.status === "ready" ? state.detail : undefined;
  const states = useStates(session, detail, refresh);
  const header =
    actions && kind === "issues" && viewer && !route.item && !creating
      ? createPortal(
          <IconButton
            variant="ghost"
            size="sm"
            aria-label="Create task"
            title="Create task"
            icon={<PlusIcon size={16} aria-hidden="true" />}
            onClick={() => setCreating(true)}
          />,
          actions,
        )
      : null;
  const items = detail
    ? [...detail.items].sort((a, b) => b.created_at - a.created_at)
    : [];
  const stateOf = (item: EventData): State =>
    states.get(item.id)?.state ??
    (values(item, "t").some((label) => label.toLowerCase() === "draft")
      ? "draft"
      : "open");
  const count = (wanted: Filter) =>
    items.filter(
      (item) => wanted === "all" || filterOf(stateOf(item)) === wanted,
    ).length;
  const shown = items.filter(
    (item) => filter === "all" || filterOf(stateOf(item)) === filter,
  );
  const authors = items.map((item) => item.pubkey).join(",");
  useEffect(() => {
    if (authors)
      void session.profiles.ensure(authors.split(",")).catch(() => {});
  }, [session, authors]);
  if (route.item)
    return (
      <>
        {header}
        <ItemView
          branch={branch}
          branches={branches}
          changed={() => {
            setRefresh((n) => n + 1);
            changed();
          }}
          go={go}
          kind={kind}
          open={open}
          profileName={profileName}
          profiles={profiles}
          route={route as FilesRoute & { item: string }}
          scope={scope}
          session={session}
          viewer={viewer}
        />
      </>
    );
  return (
    <>
      {header}
      {creating ? (
        <CreateTask
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setRefresh((n) => n + 1);
            changed();
            go({
              owner: route.owner,
              dtag: route.dtag,
              tab: "tasks",
              item: id,
            });
          }}
          route={route}
        />
      ) : state.status === "loading" ? (
        <p className={styles.note} role="status">
          <LoadingSpinner />
          Loading…
        </p>
      ) : state.status === "error" ? (
        <p className={styles.note} role="alert">
          Unable to load this repository.
        </p>
      ) : !items.length ? (
        kind === "issues" ? (
          <EmptyState
            title="No tasks yet"
            text="Tasks created for this repository will appear here."
          />
        ) : (
          <EmptyState
            title="No reviews yet"
            text="Reviews opened for this repository will appear here."
          />
        )
      ) : (
        <>
          <div className={styles.listBar}>
            <SegmentedToggle<Filter>
              label={kind === "prs" ? "Reviews shown" : "Tasks shown"}
              onChange={setFilter}
              options={FILTERS.map((value) => ({
                value,
                label: `${filterLabel(kind, value)} ${count(value)}`,
              }))}
              value={filter}
            />
          </div>
          {shown.length ? (
            <ul className={styles.rows}>
              {shown.map((item) => {
                const itemState = stateOf(item);
                const set = states.get(item.id);
                const commit = kind === "prs" ? value(item, "c") : undefined;
                const source =
                  kind === "prs" ? value(item, "branch-name") : undefined;
                const itemRoute: FilesRoute = {
                  owner: route.owner,
                  dtag: route.dtag,
                  tab: kind === "prs" ? "review" : "tasks",
                  item: item.id,
                };
                return (
                  <li key={item.id}>
                    <button
                      className={styles.row}
                      onClick={() => go(itemRoute)}
                      type="button"
                    >
                      <Hint text={stateLabel(kind, itemState)}>
                        <span className={styles.rowIcon}>
                          <StateIcon kind={kind} state={itemState} />
                        </span>
                      </Hint>
                      <span className={styles.rowMain}>
                        <span
                          className={`${styles.rowTitle} ${styles.truncate}`}
                        >
                          {subject(item)}
                        </span>
                        <span
                          className={`${styles.rowNote} ${styles.truncate}`}
                        >
                          {profileName(item.pubkey)} opened{" "}
                          {timeAgo(item.created_at)}
                          {itemState === "open"
                            ? source
                              ? ` · ${source} → ${branch ?? "main"}`
                              : null
                            : set && itemState !== "draft"
                              ? ` · ${stateLabel(kind, itemState).toLowerCase()} by ${profileName(set.by)} ${timeAgo(set.at)}`
                              : ` · ${stateLabel(kind, itemState).toLowerCase()}`}
                        </span>
                      </span>
                      {commit && /^[0-9a-f]{7,64}$/i.test(commit) ? (
                        <CommitPill hash={commit} />
                      ) : null}
                      <Hint text={profileName(item.pubkey)}>
                        <span>
                          <AuthorAvatar
                            name={profileName(item.pubkey)}
                            picture={profiles.get(item.pubkey)?.picture}
                          />
                        </span>
                      </Hint>
                    </button>
                    <span className={styles.rowCopy}>
                      <CopyLinkButton route={itemRoute} />
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.note} role="status">
              No {filterLabel(kind, filter).toLowerCase()}{" "}
              {kind === "prs" ? "reviews" : "tasks"}.
            </p>
          )}
        </>
      )}
    </>
  );
}
