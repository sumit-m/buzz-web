/**
 * A repository's Tasks and Review sections as 0.X's: the list with each
 * one's state, one task or review with its description, state actions and
 * discussion, and Create task in the page. Tasks are NIP-34 issues (1621),
 * reviews pull requests (1618); states are 1630–1633 and comments notes
 * rooted on them (kind 1), as 0.X wrote them. The worker signs what the
 * viewer writes (`manage.ts`).
 */
import { createPortal } from "react-dom";
import { useEffect, useMemo, useState } from "react";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import {
  type EntityDetail,
  value,
} from "../../src/features/repos/destinations";
import { Body } from "../../src/bundled/repos/RepoPage";
import {
  CheckCircleIcon,
  CircleDotIcon,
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
import styles from "./Files.module.css";
import { loadRepository } from "./repositories";
import { commentOn, createTask, setItemStatus } from "./manage";
import { parseCommit, useCommit } from "./commit";
import { AuthorAvatar, BackLink, EmptyState, timeAgo } from "./RepoParts";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill, PatchView } from "../shared/PatchView";
import { SegmentedToggle } from "../shared/SegmentedToggle";

type Profiles = ReturnType<RelaySession["profiles"]["snapshot"]>;
type Kind = "issues" | "prs";
type State = "open" | "done" | "closed" | "draft";

type Filter = "open" | "closed" | "all";
const FILTERS: readonly Filter[] = ["open", "closed", "all"];
const FILTER_LABELS: Record<Filter, string> = {
  open: "Open",
  closed: "Closed",
  all: "All",
};
const isOpen = (state: State) => state === "open" || state === "draft";

const STATUS_KINDS = [1630, 1631, 1632, 1633];
const STATE_OF: Record<number, State> = {
  1630: "open",
  1631: "done",
  1632: "closed",
  1633: "draft",
};

const subject = (item: EventData) =>
  value(item, "subject") ?? item.content.split("\n")[0] ?? "";

function StateIcon({ kind, state }: { kind: Kind; state: State }) {
  const props = { size: 16, "aria-hidden": true as const };
  if (state === "done")
    return kind === "prs" ? (
      <GitMergeIcon {...props} className={styles.stateDone} />
    ) : (
      <CheckCircleIcon {...props} className={styles.stateDone} />
    );
  if (state === "closed")
    return <XCircleIcon {...props} className={styles.stateClosed} />;
  return kind === "prs" ? (
    <GitPullRequestIcon {...props} className={styles.stateOpen} />
  ) : (
    <CircleDotIcon {...props} className={styles.stateOpen} />
  );
}

const stateLabel = (kind: Kind, state: State) =>
  state === "done"
    ? kind === "prs"
      ? "Merged"
      : "Done"
    : state === "closed"
      ? "Closed"
      : state === "draft"
        ? "Draft"
        : "Open";

/** Each item's latest state from those allowed to set it: its author, the
 * repository's owner or its maintainers (as 1.x reads one item's). */
function useStates(
  session: RelaySession,
  detail: EntityDetail | undefined,
  refresh: number,
) {
  const [states, setStates] = useState<ReadonlyMap<string, State>>(new Map());
  const ids = detail?.items.map((item) => item.id).join(",") ?? "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ids` stands for `detail.items`; `refresh` reads again
  useEffect(() => {
    const read = session.snapshotRead;
    if (!read || !detail || !ids) return;
    const controller = new AbortController();
    const entity = detail.entity;
    const maintainers = entity.event.tags
      .filter((tag) => tag[0] === "maintainers")
      .flatMap((tag) => tag.slice(1));
    read([{ kinds: STATUS_KINDS, "#e": ids.split(","), limit: 500 }], {
      signal: controller.signal,
    }).then(
      (events) => {
        const authors = new Map(detail.items.map((item) => [item.id, item]));
        const newest = new Map<string, EventData>();
        for (const event of events) {
          const root = event.tags.find(
            (tag) => tag[0] === "e" && tag[3] === "root",
          )?.[1];
          const item = root ? authors.get(root) : undefined;
          if (
            !item ||
            ![item.pubkey, entity.owner, ...maintainers].includes(event.pubkey)
          )
            continue;
          const seen = newest.get(item.id);
          if (!seen || event.created_at >= seen.created_at)
            newest.set(item.id, event);
        }
        setStates(
          new Map(
            [...newest].map(([id, event]) => [
              id,
              STATE_OF[event.kind] ?? "open",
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
/** What a review's commit changes, under its description. */
function Changes({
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
            ? "The changes could not be read."
            : "No changes."}
      </p>
    </div>
  );
}

function ItemView({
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
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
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
  const act = async (work: () => Promise<unknown>) => {
    setPending(true);
    setError(undefined);
    try {
      await work();
      setRefresh((n) => n + 1);
      changed();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      setPending(false);
    }
  };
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
          This {kind === "prs" ? "review" : "task"} could not be read.
        </p>
        <Button onClick={back}>Back</Button>
      </div>
    );
  const detail = state.detail;
  const item = detail.item as EventData;
  const current = (
    {
      Open: "open",
      Done: "done",
      Merged: "done",
      Closed: "closed",
      Draft: "draft",
    } as Record<string, State>
  )[detail.status ?? "Open"] as State;
  const canSet = viewer === item.pubkey || viewer === owner;
  const status = (next: 1630 | 1631 | 1632) =>
    void act(() => setItemStatus(route, item, next));
  return (
    <div className={styles.item}>
      <div className={`${styles.itemHead} ${styles.itemColumn}`}>
        <BackLink label={kind === "prs" ? "Reviews" : "Tasks"} onClick={back} />
        <h2 className={styles.itemTitle}>{subject(item)}</h2>
        <div className={styles.itemMeta}>
          <span className={styles.itemState} data-state={current}>
            <StateIcon kind={kind} state={current} />
            {stateLabel(kind, current)}
          </span>
          <AuthorAvatar
            name={profileName(item.pubkey)}
            picture={profiles.get(item.pubkey)?.picture}
          />
          <span className={styles.metaName}>{profileName(item.pubkey)}</span>
          <span>opened {timeAgo(item.created_at)}</span>
          {canSet && kind === "issues" ? (
            <span className={styles.itemActions}>
              {current === "open" || current === "draft" ? (
                <>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => status(1632)}
                  >
                    Close
                  </Button>
                  <Button
                    size="sm"
                    variant="prominent"
                    disabled={pending}
                    onClick={() => status(1631)}
                  >
                    Mark done
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => status(1630)}
                >
                  Reopen
                </Button>
              )}
            </span>
          ) : null}
        </div>
      </div>
      <div className={styles.itemColumn}>
        {item.content.trim() ? (
          scope ? (
            <Body text={item.content} open={open} scope={scope} />
          ) : (
            <div className="repo-plain">{item.content}</div>
          )
        ) : (
          <p className={styles.subtle}>No description.</p>
        )}
      </div>
      {kind === "prs" && detail.commit ? (
        <Changes
          commit={detail.commit}
          go={go}
          route={route}
          session={session}
        />
      ) : null}
      <div className={`${styles.discussion} ${styles.itemColumn}`}>
        <h3 className={styles.itemSection}>
          Discussion
          <span className={styles.subtle}>{detail.activity.length}</span>
        </h3>
        <ul className={styles.comments}>
          {detail.activity.map((event) => (
            <li className={styles.comment} key={event.id}>
              <AuthorAvatar
                name={profileName(event.pubkey)}
                picture={profiles.get(event.pubkey)?.picture}
              />
              <div className={styles.commentMain}>
                <p className={styles.commentHead}>
                  <strong>{profileName(event.pubkey)}</strong>
                  <span className={styles.subtle}>
                    {timeAgo(event.created_at)}
                  </span>
                </p>
                {scope ? (
                  <Body text={event.content} open={open} scope={scope} />
                ) : (
                  <div className="repo-plain">{event.content}</div>
                )}
              </div>
            </li>
          ))}
        </ul>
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
              variant="prominent"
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
      </div>
    </div>
  );
}

export function WorkItems({
  actions,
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
  const counts = {
    open: items.filter((item) => isOpen(states.get(item.id) ?? "open")).length,
    closed: items.filter((item) => !isOpen(states.get(item.id) ?? "open"))
      .length,
    all: items.length,
  };
  const shown = items.filter(
    (item) =>
      filter === "all" ||
      isOpen(states.get(item.id) ?? "open") === (filter === "open"),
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
          This repository could not be read.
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
            text="Pull requests opened for this repository will appear here."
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
                label: `${FILTER_LABELS[value]} ${counts[value]}`,
              }))}
              value={filter}
            />
          </div>
          {shown.length ? (
            <ul className={styles.rows}>
              {shown.map((item) => {
                const itemState = states.get(item.id) ?? "open";
                const commit = kind === "prs" ? value(item, "c") : undefined;
                return (
                  <li key={item.id}>
                    <button
                      className={styles.row}
                      onClick={() =>
                        go({
                          owner: route.owner,
                          dtag: route.dtag,
                          tab: kind === "prs" ? "review" : "tasks",
                          item: item.id,
                        })
                      }
                      type="button"
                    >
                      <span
                        className={styles.rowIcon}
                        title={stateLabel(kind, itemState)}
                      >
                        <StateIcon kind={kind} state={itemState} />
                      </span>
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
                          {isOpen(itemState)
                            ? null
                            : ` · ${stateLabel(kind, itemState).toLowerCase()}`}
                        </span>
                      </span>
                      {commit && /^[0-9a-f]{7,64}$/i.test(commit) ? (
                        <CommitPill hash={commit} />
                      ) : null}
                      <span title={profileName(item.pubkey)}>
                        <AuthorAvatar
                          name={profileName(item.pubkey)}
                          picture={profiles.get(item.pubkey)?.picture}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.note} role="status">
              No {FILTER_LABELS[filter].toLowerCase()}{" "}
              {kind === "prs" ? "reviews" : "tasks"}.
            </p>
          )}
        </>
      )}
    </>
  );
}
