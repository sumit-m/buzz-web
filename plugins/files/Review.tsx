/** What makes a review more than a task: its commits against the branch,
 * whether it merges, the merge itself, and what happened to it over time. */
import { CutHint } from "../shared/Hint";
import { type ReactNode, useEffect, useState } from "react";
import type { EventData } from "../../src/features/relay/events";
import type { RelaySession } from "../../src/features/relay/session";
import {
  type EntityDetail,
  value,
} from "../../src/features/repos/destinations";
import {
  CheckCircleIcon,
  CircleDashedIcon,
  GitBranchIcon,
  GitMergeIcon,
  HashIcon,
  LockIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Checkbox } from "../../src/shared/design-system/ui/Checkbox";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";
import type { FilesRoute } from "./Browser";
import { useCommit } from "./commit";
import { useFileEyes } from "./PreviewTabs";
import styles from "./Files.module.css";
import { timeAgo } from "../shared/time-ago";
import { DialogTitle } from "./RepoParts";
import {
  type Comparison,
  type MergeMethod,
  mergeReview,
  readComparison,
} from "./review";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill, PatchView } from "../shared/PatchView";
import { SegmentedToggle } from "../shared/SegmentedToggle";

export type ComparisonState =
  | { status: "none" }
  | { status: "loading" }
  | { status: "ready"; value: Comparison }
  | { status: "error" };

export function useComparison(
  owner: string,
  dtag: string,
  commit: string | undefined,
  /** Where a merged review had left the branch. */
  base: string | undefined,
  refresh: number,
): ComparisonState {
  const [state, setState] = useState<ComparisonState>({ status: "loading" });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `refresh` reads again
  useEffect(() => {
    if (!commit) return;
    const controller = new AbortController();
    readComparison({ owner, dtag }, commit, base, controller.signal).then(
      (comparison) => setState({ status: "ready", value: comparison }),
      () => !controller.signal.aborted && setState({ status: "error" }),
    );
    return () => controller.abort();
  }, [owner, dtag, commit, base, refresh]);
  return commit ? state : { status: "none" };
}

/** A status set on the review (1630–1633) or a new commit pushed to it
 * (1619), by someone whose word counts for it. */
export type ReviewEvent = Readonly<{
  id: string;
  kind: number;
  pubkey: string;
  at: number;
  /** The commit an update pushed, or the one a merge made. */
  commit: string | undefined;
  /** Where a merged review had left the branch. */
  base: string | undefined;
  /** Its files, among the rest. */
  tags: readonly (readonly string[])[];
}>;

const HASH = /^[0-9a-f]{40,64}$/i;

/** The review's statuses and updates, oldest first: statuses from its
 * author, the repository's owner or its maintainers, updates from its
 * author, as the page's reader accepts them. */
export function useReviewEvents(
  session: RelaySession,
  detail: EntityDetail,
  refresh: number,
): readonly ReviewEvent[] {
  const [events, setEvents] = useState<readonly ReviewEvent[]>([]);
  const item = detail.item;
  const entity = detail.entity;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the item and repository stand for `detail`; `refresh` reads again
  useEffect(() => {
    const read = session.snapshotRead;
    if (!read || !item) return;
    const controller = new AbortController();
    const allowed = new Set([
      item.pubkey,
      entity.owner,
      ...entity.event.tags
        .filter((tag) => tag[0] === "maintainers")
        .flatMap((tag) => tag.slice(1)),
    ]);
    read(
      [
        { kinds: [1630, 1631, 1632, 1633], "#e": [item.id], limit: 200 },
        { kinds: [1619], "#E": [item.id], limit: 100 },
      ],
      { signal: controller.signal },
    ).then(
      (found: readonly EventData[]) =>
        setEvents(
          [...new Map(found.map((event) => [event.id, event])).values()]
            .filter((event) =>
              event.kind === 1619
                ? event.pubkey === item.pubkey &&
                  HASH.test(value(event, "c") ?? "")
                : allowed.has(event.pubkey) &&
                  event.tags.some(
                    (tag) =>
                      tag[0] === "e" && tag[1] === item.id && tag[3] === "root",
                  ),
            )
            .sort((a, b) => a.created_at - b.created_at)
            .map((event) => ({
              id: event.id,
              kind: event.kind,
              pubkey: event.pubkey,
              at: event.created_at,
              commit:
                event.kind === 1619
                  ? value(event, "c")
                  : value(event, "merge-commit"),
              base: value(event, "merge-base"),
              tags: event.tags,
            })),
        ),
      () => {},
    );
    return () => controller.abort();
  }, [session, item?.id, entity.address, refresh]);
  return events;
}

function Line({
  children,
  icon,
  note,
}: {
  children: ReactNode;
  icon: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className={styles.mergeLine} role="status">
      {icon}
      <div className={styles.mergeText}>
        <p>{children}</p>
        {note}
      </div>
    </div>
  );
}

const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`;

/** One line on whether and how the review reaches its branch, and why not
 * when it can't. */
export function MergeLine({
  branch,
  canMerge,
  comparison,
  go,
  last,
  profileName,
  refusal,
  route,
  state,
  unmarked,
}: {
  branch: string;
  canMerge: boolean;
  comparison: ComparisonState;
  go(route: FilesRoute): void;
  /** The status the review's state comes from, when one was set. */
  last: ReviewEvent | undefined;
  profileName(pubkey: string): string;
  /** Why the last merge here did not happen. */
  refusal: string | undefined;
  route: FilesRoute;
  state: "open" | "done" | "closed" | "draft";
  /** The commit a merge here made, when the review couldn't be marked. */
  unmarked: string | undefined;
}) {
  const icon = { size: 16, "aria-hidden": true as const };
  const target = <span className={styles.branch}>{branch}</span>;
  const ready = comparison.status === "ready" ? comparison.value : undefined;
  if (state === "done") {
    const made = last?.kind === 1631 ? last : undefined;
    return (
      <Line
        icon={<GitMergeIcon {...icon} className={styles.stateDone} />}
        note={refusal ? <p className={styles.subtle}>{refusal}</p> : undefined}
      >
        {made
          ? `${profileName(made.pubkey)} merged this into `
          : "Merged into "}
        {target}
        {made?.commit && HASH.test(made.commit) ? (
          <>
            {" as "}
            <CommitPill
              hash={made.commit}
              onOpen={() =>
                go({
                  owner: route.owner,
                  dtag: route.dtag,
                  tab: "commits",
                  commit: made.commit as string,
                })
              }
            />
          </>
        ) : null}
        {made ? ` · ${timeAgo(made.at)}` : null}
      </Line>
    );
  }
  if (unmarked)
    return (
      <Line
        icon={<WarningCircleIcon {...icon} className={styles.stateWarning} />}
      >
        Merged into {target} as {unmarked.slice(0, 7)}, but unable to mark the
        review as merged.
      </Line>
    );
  if (ready?.merged)
    return (
      <Line
        icon={<GitMergeIcon {...icon} className={styles.stateDone} />}
        note={
          <p className={styles.subtle}>
            The changes are in {branch}, but this review was never marked as
            merged.
          </p>
        }
      >
        Already in {target}
      </Line>
    );
  if (state === "closed")
    return (
      <Line icon={<XCircleIcon {...icon} className={styles.stateClosed} />}>
        {last?.kind === 1632
          ? `${profileName(last.pubkey)} closed this without merging · ${timeAgo(last.at)}`
          : "Closed without merging"}
      </Line>
    );
  if (state === "draft")
    return (
      <Line
        icon={<CircleDashedIcon {...icon} className={styles.stateClosed} />}
      >
        Draft. Not ready to merge yet.
      </Line>
    );
  if (refusal)
    return (
      <Line
        icon={<XCircleIcon {...icon} className={styles.error} />}
        note={<p className={styles.subtle}>{refusal}</p>}
      >
        Unable to merge. Nothing changed.
      </Line>
    );
  if (comparison.status === "none")
    return (
      <Line
        icon={<WarningCircleIcon {...icon} className={styles.stateClosed} />}
      >
        This review has no commits, so there is nothing to merge.
      </Line>
    );
  if (comparison.status === "loading")
    return (
      <Line icon={<LoadingSpinner />}>
        <span className={styles.subtle}>
          Checking whether this merges into {branch}…
        </span>
      </Line>
    );
  if (!ready)
    return (
      <Line
        icon={<WarningCircleIcon {...icon} className={styles.stateClosed} />}
      >
        Unable to check whether this merges into {target}
      </Line>
    );
  if (!ready.base)
    return (
      <Line
        icon={<WarningCircleIcon {...icon} className={styles.stateClosed} />}
        note={
          <p className={styles.subtle}>
            The branch split from {branch} too long ago. Merge it with git on
            your computer.
          </p>
        }
      >
        Unable to compare with {target}
      </Line>
    );
  if (ready.conflicts.length)
    return (
      <Line
        icon={<WarningCircleIcon {...icon} className={styles.stateWarning} />}
        note={
          <>
            <p className={`${styles.subtle} ${styles.conflicts}`}>
              {ready.conflicts.slice(0, 8).join(" · ")}
              {ready.conflicts.length > 8
                ? ` · ${ready.conflicts.length - 8} more`
                : null}
            </p>
            <p className={styles.subtle}>
              Resolve them on the review's branch, then push.
            </p>
          </>
        }
      >
        Conflicts with {target} in {plural(ready.conflicts.length, "file")}
      </Line>
    );
  return (
    <Line
      icon={
        canMerge ? (
          <CheckCircleIcon {...icon} className={styles.stateOpen} />
        ) : (
          <LockIcon {...icon} className={styles.stateClosed} />
        )
      }
      note={
        <>
          {ready.behind ? (
            <p className={styles.subtle}>
              {branch} has {plural(ready.behind, "newer commit")}, so
              fast-forward isn't offered.
            </p>
          ) : null}
          {canMerge ? null : (
            <p className={styles.subtle}>
              Its author, the repository's owner and its maintainers can merge
              it.
            </p>
          )}
        </>
      }
    >
      Merges cleanly into {target}
    </Line>
  );
}

const METHODS: Record<MergeMethod, { label: string; description: string }> = {
  merge: {
    label: "Merge commit",
    description: "Keeps every commit and adds one that joins them.",
  },
  squash: {
    label: "Squash",
    description: "One new commit with all the changes.",
  },
  ff: {
    label: "Fast-forward",
    description: "Moves the branch to the last commit. No new commit.",
  },
};

export type NewsChannel = Readonly<{ name: string; locked: boolean }>;

export function AnnounceChoice({
  checked,
  disabled,
  news,
  onChange,
  what,
}: {
  checked: boolean;
  disabled: boolean;
  news: NewsChannel;
  onChange(checked: boolean): void;
  what: "merge" | "review";
}) {
  const Icon = news.locked ? LockIcon : HashIcon;
  return (
    <Checkbox
      size="sm"
      aria-label={`Announce ${what} in ${news.name}`}
      label={
        <span className={styles.namedChoice}>
          Announce {what} in
          <CutHint text={news.name}>
            <span className={styles.branch}>
              <Icon size={14} aria-hidden="true" />
              <span className={styles.truncate}>{news.name}</span>
            </span>
          </CutHint>
        </span>
      }
      checked={checked}
      disabled={disabled}
      onCheckedChange={(next) => onChange(next === true)}
    />
  );
}

/** Confirms a merge: how, the new commit's message, and whose it is. */
export function MergeDialog({
  comparison,
  description,
  name,
  news,
  onClose,
  onMerged,
  onRefused,
  removable,
  route,
  source,
  title,
}: {
  comparison: Comparison;
  description: string;
  /** The merging member's name, on the commit. */
  name: string;
  /** Where the member can announce the merge. */
  news: NewsChannel | undefined;
  onClose(): void;
  /** What else the member asked for: to tell the channel, and to delete the
   * review's branch. */
  onMerged(
    commit: string,
    also: Readonly<{ announce: boolean; removeBranch: boolean }>,
  ): void;
  onRefused(reason: string, stale: boolean): void;
  /** The viewer may delete the review's branch, which still ends at it. */
  removable: boolean;
  route: FilesRoute;
  /** The review's branch, when it names one. */
  source: string | undefined;
  title: string;
}) {
  const methods = (["merge", "squash", "ff"] as const).filter(
    (method) => method !== "ff" || !comparison.behind,
  );
  const [method, setMethod] = useState<MergeMethod>("merge");
  const [edited, setEdited] = useState<{ subject?: string; body?: string }>({});
  const [pending, setPending] = useState(false);
  const [remove, setRemove] = useState(false);
  const [announce, setAnnounce] = useState(false);
  // A squash leaves the review's commits on its branch alone, so the branch
  // stays for the review to keep showing them.
  const offerRemove = removable && method !== "squash";
  const subject =
    edited.subject ??
    (method === "squash"
      ? title
      : `Merge ${source ?? comparison.tip.slice(0, 7)}: ${title}`);
  const body = edited.body ?? description.trim();
  const merge = async () => {
    setPending(true);
    try {
      const { commit } = await mergeReview(route, {
        commit: comparison.tip,
        head: comparison.head,
        method,
        message: [subject.trim(), body.trim()].filter(Boolean).join("\n\n"),
        name,
      });
      onMerged(commit, { announce, removeBranch: offerRemove && remove });
    } catch (failure) {
      onRefused(
        failure instanceof Error ? failure.message : String(failure),
        (failure as { stale?: boolean }).stale === true,
      );
    }
  };
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={
        <DialogTitle icon={<GitMergeIcon size={18} aria-hidden="true" />}>
          Merge into {comparison.branch}
        </DialogTitle>
      }
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            loading={pending}
            disabled={pending || (method !== "ff" && !subject.trim())}
            onClick={() => void merge()}
          >
            Merge
          </Button>
        </>
      }
    >
      <div className={styles.mergeForm}>
        <div className={styles.mergeMethod}>
          <SegmentedToggle<MergeMethod>
            label="How to merge"
            value={method}
            disabled={pending}
            options={methods.map((known) => ({
              value: known,
              label: METHODS[known].label,
            }))}
            onChange={setMethod}
          />
          <p className={styles.subtle}>{METHODS[method].description}</p>
        </div>
        {method === "ff" ? null : (
          <>
            <Field label="Commit message">
              <Input
                value={subject}
                disabled={pending}
                onChange={(event) =>
                  setEdited((was) => ({ ...was, subject: event.target.value }))
                }
              />
            </Field>
            <Field label="Description" optional>
              <Textarea
                rows={3}
                value={body}
                disabled={pending}
                onChange={(event) =>
                  setEdited((was) => ({ ...was, body: event.target.value }))
                }
              />
            </Field>
            <p className={styles.subtle}>
              {method === "squash"
                ? `Committed by ${name}. If one person wrote all the commits, they stay the author. Otherwise it's ${name}.`
                : `The merge commit is by ${name}. The review's commits keep their authors.`}
            </p>
          </>
        )}
        <div className={styles.dialogChoices}>
          {offerRemove ? (
            <Checkbox
              size="sm"
              aria-label={`Delete branch ${source ?? ""} after merging`}
              label={
                <span className={styles.namedChoice}>
                  Delete
                  <CutHint text={source}>
                    <span className={styles.branch}>
                      <GitBranchIcon size={14} aria-hidden="true" />
                      <span className={styles.truncate}>{source}</span>
                    </span>
                  </CutHint>
                  after merging
                </span>
              }
              checked={remove}
              disabled={pending}
              onCheckedChange={(checked) => setRemove(checked === true)}
            />
          ) : null}
          {news ? (
            <AnnounceChoice
              checked={announce}
              disabled={pending}
              news={news}
              onChange={setAnnounce}
              what="merge"
            />
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

/** Everything the review changes against its branch: its commits when
 * there are several, then one diff of the whole range. `tipOnly` stands in
 * when the range is gone: a review merged without a record of where it
 * started. */
export function ReviewChanges({
  comparison,
  go,
  route,
  session,
  tip,
  landed,
  tipOnly,
}: {
  comparison: ComparisonState;
  go(route: FilesRoute): void;
  route: FilesRoute;
  session: RelaySession;
  tip: string;
  /** The commit a merge made, shown when the review's own commits can no
   * longer be read: its branch is gone and nothing else holds them. */
  landed?: ReactNode;
  tipOnly: ReactNode;
}) {
  const { owner, dtag } = route;
  const ready = comparison.status === "ready" ? comparison.value : undefined;
  const open = (commit: string) => go({ owner, dtag, tab: "commits", commit });
  const at = useCommit(session, owner, dtag, tip);
  const eyes = useFileEyes(
    route,
    at.status === "ready" ? at.snapshot.files : undefined,
  );
  const commits = ready?.commits ?? [];
  if (ready?.merged && !commits.length) return tipOnly;
  if (comparison.status === "error" && landed) return landed;
  const heading = (
    <>
      <span className={styles.sectionLabel}>Changes</span>{" "}
      {commits.length > 1 ? null : (
        <CommitPill hash={tip} onOpen={() => open(tip)} />
      )}
    </>
  );
  return (
    <>
      {commits.length > 1 ? (
        <div className={`${styles.itemColumn} ${styles.reviewCommits}`}>
          <h3 className={styles.itemSection}>
            Commits
            <span className={styles.subtle}>{commits.length}</span>
          </h3>
          <ul>
            {commits.map((commit) => (
              <li key={commit.hash}>
                <CommitPill
                  hash={commit.hash}
                  onOpen={() => open(commit.hash)}
                />
                <span className={styles.truncate}>{commit.subject}</span>
                <span className={styles.subtle}>
                  {commit.author} · {timeAgo(commit.date)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {ready?.diff ? (
        <PatchView
          fileAction={eyes}
          heading={heading}
          label={`Changes in ${tip.slice(0, 7)}`}
          name={tip.slice(0, 7)}
          patch={ready.diff}
          stats
        />
      ) : (
        <div className={styles.itemColumn}>
          <p className={styles.changesHead}>{heading}</p>
          <p className={styles.subtle} role="status">
            {comparison.status === "loading"
              ? "Loading changes…"
              : comparison.status === "error"
                ? "Unable to load the changes."
                : ready && !ready.base
                  ? `Unable to show the changes because the branch split from ${ready.branch} too long ago.`
                  : ready && ready.diff === null
                    ? "The changes are too large to show here."
                    : "No changes."}
          </p>
        </div>
      )}
    </>
  );
}
