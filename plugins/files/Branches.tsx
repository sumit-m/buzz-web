/** A repository's branches and tags: the picker in its header that every
 * tab reading files follows, the Branches tab that lists them, and starting
 * a branch, deleting one and opening a review from one. The relay decides
 * who may do each; its refusal is shown as it says it. */
import { Hint } from "../shared/Hint";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { type ReactNode, useState } from "react";
import type { EventData } from "../../src/features/relay/events";
import { value } from "../../src/features/repos/destinations";
import { writeClipboardText } from "../../src/shared/clipboard";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeIcon,
  FolderOpenIcon,
  GitBranchIcon,
  GitPullRequestIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Checkbox } from "../../src/shared/design-system/ui/Checkbox";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import {
  PopoverPopup,
  PopoverRoot,
  PopoverTrigger,
} from "../../src/shared/design-system/ui/Popover";
import { SearchField } from "../../src/shared/design-system/ui/SearchField";
import { Select } from "../../src/shared/design-system/ui/Select";
import { Textarea } from "../../src/shared/design-system/ui/Textarea";
import { TagIcon } from "../shared/icons";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill } from "../shared/PatchView";
import { SegmentedToggle } from "../shared/SegmentedToggle";
import type { FilesRoute, RepoMove } from "./Browser";
import styles from "./Files.module.css";
import { cloneUrl, openReview, setItemStatus } from "./manage";
import { DialogTitle, EmptyState } from "./RepoParts";
import {
  allowBranchDelete,
  branchNameProblem,
  branchRef,
  createBranch,
  deleteBranch,
  locksEveryBranch,
  protectionOf,
  type RefsState,
  type RepoRef,
  type RepoRefs,
  shortRef,
  tagRef,
  tipOf,
  validBranchName,
} from "./refs";
import {
  AnnounceChoice,
  type ComparisonState,
  type NewsChannel,
  useComparison,
} from "./Review";

export type BranchAccess = Readonly<{
  /** A member or above of the repository's channel: may push, and delete
   * merged branches. */
  canPush: boolean;
  /** An admin or the owner of the channel: may delete any branch. */
  isAdmin: boolean;
}>;

type ReviewState = "open" | "done" | "closed" | "draft";
export type BranchReview = Readonly<{
  id: string;
  title: string;
  state: ReviewState;
  /** The commit it proposes. */
  commit: string | undefined;
}>;

const live = (review: BranchReview | undefined) =>
  review?.state === "open" || review?.state === "draft";

/** Each branch's review: one still open before a finished one, the newest
 * of those. */
export function reviewsByBranch(
  items: readonly EventData[],
  states: ReadonlyMap<string, { state: ReviewState }>,
) {
  const found = new Map<string, BranchReview & { at: number }>();
  for (const item of items) {
    const branch = value(item, "branch-name");
    if (!branch) continue;
    const review = {
      id: item.id,
      title: value(item, "subject") ?? "Review",
      state: states.get(item.id)?.state ?? "open",
      commit: value(item, "c"),
      at: item.created_at,
    };
    const seen = found.get(branch);
    if (
      !seen ||
      (live(review) && !live(seen)) ||
      (live(review) === live(seen) && review.at > seen.at)
    )
      found.set(branch, review);
  }
  return found as ReadonlyMap<string, BranchReview>;
}

const message = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

const plural = (count: number, one: string) =>
  `${count} ${count === 1 ? one : `${one}s`}`;

type Go = (route: RepoMove) => void;

/** The branch or tag being shown, in the repository's header; opens the
 * list to switch, or to start a branch from a name that matches none. */
export function RefPicker({
  access,
  go,
  locked,
  onChanged,
  refs,
  reviews,
  route,
}: {
  access: BranchAccess;
  go: Go;
  /** Whether the repository's rules protect a branch. */
  locked(ref: string): boolean;
  onChanged(): void;
  refs: RepoRefs;
  reviews: ReadonlyMap<string, BranchReview>;
  route: FilesRoute;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"branch" | "tag">("branch");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const shown = route.ref
    ? shortRef(route.ref)
    : { kind: "branch" as const, name: refs.branch ?? "" };
  const needle = query.trim().toLowerCase();
  const matching = (list: readonly RepoRef[]) =>
    list.filter((ref) => ref.name.toLowerCase().includes(needle));
  const branches = matching(refs.branches);
  const tags = matching(refs.tags);
  const list = kind === "branch" ? branches : tags;
  const name = query.trim();
  const creatable =
    access.canPush &&
    kind === "branch" &&
    validBranchName(name) &&
    !refs.branches.some((branch) => branch.name === name);
  const close = () => {
    setOpen(false);
    setQuery("");
    setError(undefined);
  };
  const pick = (ref: string | undefined) => {
    close();
    go({ ...route, ref });
  };
  const create = async () => {
    const from = route.ref ?? (refs.branch ? branchRef(refs.branch) : null);
    if (!from) return;
    setPending(true);
    setError(undefined);
    try {
      await createBranch(route, name, from);
      onChanged();
      pick(branchRef(name));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setPending(false);
    }
  };
  const Mark = shown.kind === "tag" ? TagIcon : GitBranchIcon;
  return (
    <PopoverRoot
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <Hint text={shown.kind === "tag" ? "Tag shown" : "Branch shown"}>
        <PopoverTrigger
          render={
            <button
              className={styles.refButton}
              data-other={route.ref ? "" : undefined}
              type="button"
            />
          }
        >
          <Mark className={styles.refIcon} size={14} aria-hidden="true" />
          <span className={styles.truncate}>{shown.name}</span>
          <CaretDownIcon
            className={styles.refIcon}
            size={12}
            aria-hidden="true"
          />
        </PopoverTrigger>
      </Hint>
      <PopoverPopup padding="none" aria-label="Branches and tags">
        <div className={styles.refPicker}>
          <SearchField
            autoFocus
            variant="compact"
            value={query}
            onValueChange={setQuery}
            label={
              access.canPush
                ? "Find or create a branch"
                : "Find a branch or tag"
            }
            placeholder={
              access.canPush
                ? "Find or create a branch"
                : "Find a branch or tag"
            }
          />
          <SegmentedToggle<"branch" | "tag">
            label="Branches or tags"
            value={kind}
            onChange={setKind}
            options={[
              { value: "branch", label: `Branches ${branches.length}` },
              { value: "tag", label: `Tags ${tags.length}` },
            ]}
          />
          <ul className={styles.refList}>
            {list.map((ref) => {
              const full =
                kind === "branch" ? branchRef(ref.name) : tagRef(ref.name);
              const isDefault = kind === "branch" && ref.name === refs.branch;
              const selected = shown.kind === kind && shown.name === ref.name;
              return (
                <li key={ref.name}>
                  <button
                    aria-current={selected ? "true" : undefined}
                    className={styles.refOption}
                    onClick={() => pick(isDefault ? undefined : full)}
                    type="button"
                  >
                    <CheckIcon
                      className={styles.refIcon}
                      size={14}
                      aria-hidden="true"
                      data-hidden={selected ? undefined : ""}
                    />
                    <span className={`${styles.refName} ${styles.truncate}`}>
                      {ref.name}
                    </span>
                    {isDefault ? (
                      <span className={styles.chip}>Default</span>
                    ) : null}
                    {kind === "branch" && live(reviews.get(ref.name)) ? (
                      <span className={styles.chip} data-tone="open">
                        Review open
                      </span>
                    ) : null}
                    {kind === "branch" && locked(full) ? (
                      <LockIcon
                        className={styles.refLock}
                        size={12}
                        aria-label="Protected"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
            {list.length ? null : (
              <li className={styles.refEmpty}>
                {needle
                  ? `No ${kind} matches`
                  : kind === "tag"
                    ? "No tags yet"
                    : "No branches yet"}
              </li>
            )}
          </ul>
          {creatable ? (
            <button
              className={styles.refOption}
              data-foot=""
              disabled={pending}
              onClick={() => void create()}
              type="button"
            >
              <PlusIcon
                className={styles.refIcon}
                size={14}
                aria-hidden="true"
              />
              <span className={styles.truncate}>
                Create branch <span className={styles.refName}>{name}</span>{" "}
                from <span className={styles.refName}>{shown.name}</span>
              </span>
            </button>
          ) : null}
          {error ? (
            <p className={`${styles.error} ${styles.refEmpty}`} role="alert">
              {error}
            </p>
          ) : null}
          <button
            className={styles.refOption}
            data-foot=""
            onClick={() => {
              close();
              go({
                owner: route.owner,
                dtag: route.dtag,
                tab: "branches",
                ref: route.ref,
              });
            }}
            type="button"
          >
            <span className={styles.rowMain}>View all branches and tags</span>
            <ArrowRightIcon
              className={styles.refIcon}
              size={14}
              aria-hidden="true"
            />
          </button>
        </div>
      </PopoverPopup>
    </PopoverRoot>
  );
}

/** Under the tabs while another branch or a tag is shown: how it stands
 * against the default branch, and the way back. */
export function RefStrip({
  access,
  go,
  onReview,
  refs,
  review,
  route,
}: {
  access: BranchAccess;
  go: Go;
  onReview(branch: RepoRef): void;
  refs: RepoRefs;
  review: BranchReview | undefined;
  route: FilesRoute & { ref: string };
}) {
  const { kind, name } = shortRef(route.ref);
  const tip = tipOf(refs, route.ref);
  const main = refs.branch ?? "the default branch";
  const comparison = useComparison(
    route.owner,
    route.dtag,
    kind === "branch" ? tip : undefined,
    undefined,
    0,
  );
  const compared = comparison.status === "ready" ? comparison.value : undefined;
  if (!tip) return null;
  const openCommit = () =>
    go({ owner: route.owner, dtag: route.dtag, tab: "commits", commit: tip });
  return (
    <div className={styles.refStrip}>
      <span className={styles.rowMain}>
        {kind === "tag" ? (
          <span>
            Tag at <CommitPill hash={tip} onOpen={openCommit} />
          </span>
        ) : compared ? (
          compared.merged ? (
            `Everything here is already in ${main}`
          ) : (
            `${plural(compared.commits.length, "commit")} ahead of ${main}${
              compared.behind ? `, ${compared.behind} behind` : ""
            }`
          )
        ) : comparison.status === "error" ? (
          `Unable to compare with ${main}`
        ) : (
          `Comparing with ${main}…`
        )}
      </span>
      <Button size="sm" onClick={() => go({ ...route, ref: undefined })}>
        Back to {main}
      </Button>
      {kind === "branch" && live(review) && review ? (
        <Button
          size="sm"
          onClick={() =>
            go({
              owner: route.owner,
              dtag: route.dtag,
              tab: "review",
              item: review.id,
            })
          }
        >
          View review
        </Button>
      ) : kind === "branch" &&
        access.canPush &&
        compared &&
        !compared.merged &&
        compared.commits.length ? (
        <Button size="sm" onClick={() => onReview({ name, commit: tip })}>
          Open review
        </Button>
      ) : null}
    </div>
  );
}

function NewBranchDialog({
  from,
  onClose,
  onCreated,
  refs,
  route,
}: {
  /** The branch or tag to start from, by its full name. */
  from: string;
  onClose(): void;
  onCreated(name: string): void;
  refs: RepoRefs;
  route: FilesRoute;
}) {
  const [name, setName] = useState("");
  const [start, setStart] = useState(from);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const wanted = name.trim();
  const problem = wanted
    ? branchNameProblem(wanted, (known) =>
        refs.branches.some((branch) => branch.name === known),
      )
    : undefined;
  const create = async () => {
    setPending(true);
    setError(undefined);
    try {
      await createBranch(route, wanted, start);
      onCreated(wanted);
    } catch (failure) {
      setError(message(failure));
      setPending(false);
    }
  };
  const tip = tipOf(refs, start);
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={
        <DialogTitle icon={<GitBranchIcon size={18} aria-hidden="true" />}>
          New branch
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
            disabled={pending || !wanted || problem !== undefined}
            onClick={() => void create()}
          >
            Create branch
          </Button>
        </>
      }
    >
      <div className={styles.mergeForm}>
        <Field label="Name" error={problem}>
          <Input
            autoFocus
            value={name}
            disabled={pending}
            placeholder="feature/search"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Select
          label="From"
          value={start}
          disabled={pending}
          groups={[
            {
              label: "Branches",
              options: refs.branches.map((branch) => ({
                value: branchRef(branch.name),
                label: branch.name,
              })),
            },
            ...(refs.tags.length
              ? [
                  {
                    label: "Tags",
                    options: refs.tags.map((tag) => ({
                      value: tagRef(tag.name),
                      label: tag.name,
                    })),
                  },
                ]
              : []),
          ]}
          onValueChange={setStart}
        />
        <p className={styles.subtle}>
          {tip ? `Starts at ${tip.slice(0, 7)}. ` : ""}The branch is created in
          your name.
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function DeleteBranchDialog({
  branch,
  isAdmin,
  main,
  onClose,
  onDeleted,
  onStale,
  route,
}: {
  branch: RepoRef;
  isAdmin: boolean;
  main: string;
  onClose(): void;
  onDeleted(): void;
  onStale(): void;
  route: FilesRoute;
}) {
  const comparison = useComparison(
    route.owner,
    route.dtag,
    branch.commit,
    undefined,
    0,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const compared = comparison.status === "ready" ? comparison.value : undefined;
  const remove = async () => {
    setPending(true);
    setError(undefined);
    try {
      await deleteBranch(route, branch.name, branch.commit);
      onDeleted();
    } catch (failure) {
      setError(message(failure));
      setPending(false);
      if ((failure as { stale?: boolean }).stale) onStale();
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
        <DialogTitle icon={<TrashIcon size={18} aria-hidden="true" />}>
          Delete {branch.name}?
        </DialogTitle>
      }
      description={
        compared?.merged
          ? `Everything on this branch is already in ${main}. You cannot undo this action.`
          : compared?.commits.length
            ? `${plural(compared.commits.length, "commit")} on this branch ${compared.commits.length === 1 ? "isn't" : "aren't"} in ${main}${isAdmin ? " and will be lost. You cannot undo this action." : ", so only the channel's Admins and Owner can delete it."}`
            : isAdmin
              ? "Commits that exist only on this branch will be lost. You cannot undo this action."
              : `Only the channel's Admins and Owner can delete a branch with commits that aren't in ${main}.`
      }
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            // 0.X's confirmation look (web/app/theme.css).
            data-zerox-confirm=""
            loading={pending}
            disabled={pending || !(isAdmin || compared?.merged)}
            onClick={() => void remove()}
          >
            Delete branch
          </Button>
        </>
      }
    >
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          Unable to delete the branch. {error}
        </p>
      ) : null}
    </Dialog>
  );
}

function CompareLine({
  comparison,
  main,
}: {
  comparison: ComparisonState;
  main: string;
}) {
  const icon = { size: 16, "aria-hidden": true as const };
  const line = (mark: ReactNode, text: ReactNode, note?: ReactNode) => (
    <div className={styles.mergeLine} role="status">
      {mark}
      <div className={styles.mergeText}>
        <p>{text}</p>
        {note}
      </div>
    </div>
  );
  if (comparison.status === "error")
    return line(
      <WarningCircleIcon {...icon} className={styles.stateWarning} />,
      `Unable to compare with ${main}.`,
    );
  if (comparison.status !== "ready")
    return line(<LoadingSpinner />, `Comparing with ${main}…`);
  const { commits, conflicts, merged } = comparison.value;
  if (merged || !commits.length)
    return line(
      <WarningCircleIcon {...icon} className={styles.stateWarning} />,
      `${main} already has these changes, so there is nothing to review.`,
    );
  const count = (
    <p className={styles.subtle}>{plural(commits.length, "commit")}</p>
  );
  return conflicts.length
    ? line(
        <WarningCircleIcon {...icon} className={styles.stateWarning} />,
        `Conflicts with ${main} in ${plural(conflicts.length, "file")}`,
        <>
          <p className={`${styles.subtle} ${styles.conflicts}`}>
            {conflicts.slice(0, 5).join(", ")}
          </p>
          {count}
        </>,
      )
    : line(
        <CheckCircleIcon {...icon} className={styles.stateOpen} />,
        `Merges cleanly into ${main}`,
        count,
      );
}

const SHOWN_COMMITS = 5;

/** A review of `branch` for the default branch, written before it is sent:
 * what it would change, and whether it merges. */
export function OpenReviewDialog({
  branch,
  main,
  news,
  onClose,
  onOpened,
  route,
  viewer,
}: {
  branch: RepoRef;
  main: string;
  /** Where the member can announce the review. */
  news: NewsChannel | undefined;
  onClose(): void;
  /** `announce`: the title to tell the channel. */
  onOpened(id: string, announce?: string): void;
  route: FilesRoute;
  viewer: string;
}) {
  const comparison = useComparison(
    route.owner,
    route.dtag,
    branch.commit,
    undefined,
    0,
  );
  const compared = comparison.status === "ready" ? comparison.value : undefined;
  const [edited, setEdited] = useState<string>();
  const [body, setBody] = useState("");
  const [draft, setDraft] = useState(false);
  const [announce, setAnnounce] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  /** The review, when it opened but could not be marked a draft. */
  const [opened, setOpened] = useState<string>();
  const only = compared?.commits.length === 1 ? compared.commits[0] : undefined;
  const title = edited ?? only?.subject ?? "";
  const nothing = compared
    ? compared.merged || !compared.commits.length
    : false;
  const send = async () => {
    if (!compared) return;
    setPending(true);
    setError(undefined);
    let id: string;
    try {
      id = await openReview(route, {
        title,
        body,
        commit: branch.commit,
        branch: branch.name,
        base: compared.base,
        clone: cloneUrl(route),
      });
    } catch (failure) {
      setError(message(failure));
      setPending(false);
      return;
    }
    if (!draft)
      return onOpened(id, news && announce ? title.trim() : undefined);
    try {
      await setItemStatus(route, { id, pubkey: viewer }, 1633);
      onOpened(id);
    } catch {
      setOpened(id);
      setError("The review is open, but unable to mark it as a draft.");
      setPending(false);
    }
  };
  return (
    <Dialog
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={
        <DialogTitle icon={<GitPullRequestIcon size={18} aria-hidden="true" />}>
          Open review
        </DialogTitle>
      }
      actions={
        opened ? (
          <Button
            type="button"
            variant="prominent"
            onClick={() => onOpened(opened)}
          >
            View review
          </Button>
        ) : (
          <>
            <Button type="button" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="prominent"
              loading={pending}
              disabled={pending || !compared || nothing || !title.trim()}
              onClick={() => void send()}
            >
              Open review
            </Button>
          </>
        )
      }
    >
      <div className={styles.mergeForm}>
        <div className={styles.reviewRefs}>
          <span className={styles.branch}>
            <GitBranchIcon size={14} aria-hidden="true" />
            {branch.name}
          </span>
          <ArrowRightIcon size={14} aria-hidden="true" />
          <span className={styles.branch}>
            <GitBranchIcon size={14} aria-hidden="true" />
            {main}
          </span>
        </div>
        <Field label="Title">
          <Input
            value={title}
            disabled={pending || opened !== undefined}
            onChange={(event) => setEdited(event.target.value)}
          />
        </Field>
        <Field label="Description" optional>
          <Textarea
            rows={3}
            value={body}
            disabled={pending || opened !== undefined}
            placeholder="What changed and why"
            onChange={(event) => setBody(event.target.value)}
          />
        </Field>
        <CompareLine comparison={comparison} main={main} />
        {compared && !nothing ? (
          <div className={styles.reviewCommits}>
            <ul>
              {compared.commits.slice(-SHOWN_COMMITS).map((commit) => (
                <li key={commit.hash}>
                  <CommitPill hash={commit.hash} />
                  <span className={styles.truncate}>{commit.subject}</span>
                  <span className={styles.subtle}>{commit.author}</span>
                </li>
              ))}
            </ul>
            {compared.commits.length > SHOWN_COMMITS ? (
              <p className={styles.subtle}>
                and {compared.commits.length - SHOWN_COMMITS} earlier
              </p>
            ) : null}
          </div>
        ) : null}
        <div className={styles.dialogChoices}>
          <Checkbox
            size="sm"
            label="Open as draft"
            checked={draft}
            disabled={pending || opened !== undefined}
            onCheckedChange={(checked) => setDraft(checked === true)}
          />
          {news && !draft ? (
            <AnnounceChoice
              checked={announce}
              disabled={pending}
              news={news}
              onChange={setAnnounce}
              what="review"
            />
          ) : null}
        </div>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/** What the repository's rules ask of a branch, in a few words. */
function ruleText(tags: readonly (readonly string[])[], ref: string) {
  const rule = protectionOf(tags, ref);
  const parts = [
    rule.patchOnly
      ? "changes by review only"
      : rule.push && rule.push !== "member"
        ? `only ${rule.push === "owner" ? "the owner" : "admins"} can push`
        : null,
    rule.noRewrite ? "no force pushes" : null,
    rule.noDelete ? "no deleting" : null,
  ].filter((part): part is string => part !== null);
  const text = parts.join(", ");
  return text ? `${text[0]?.toUpperCase()}${text.slice(1)}` : "";
}

/** Whether the rules protect `ref` beyond the repository-wide no rewrite. */
export function isLocked(tags: readonly (readonly string[])[], ref: string) {
  const rule = protectionOf(tags, ref);
  return (
    rule.noDelete ||
    rule.patchOnly ||
    (rule.push !== undefined && rule.push !== "member")
  );
}

export function BranchesTab({
  access,
  channel,
  go,
  isOwner,
  onChanged,
  onReview,
  onRulesChanged,
  refs: state,
  reviews,
  route,
  tags,
}: {
  access: BranchAccess;
  /** The channel whose members may push, as it is named. */
  channel: string;
  go: Go;
  /** The viewer announced the repository, so may change its rules. */
  isOwner: boolean;
  onChanged(): void;
  onReview(branch: RepoRef): void;
  onRulesChanged(): void;
  refs: RefsState;
  reviews: ReadonlyMap<string, BranchReview>;
  route: FilesRoute;
  /** The repository announcement's tags, once read. */
  tags: readonly (readonly string[])[] | undefined;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<string>();
  const [deleting, setDeleting] = useState<RepoRef>();
  const notify = useToastNotification();
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string>();
  if (state.status === "loading")
    return (
      <p className={styles.note} role="status">
        <LoadingSpinner />
        Loading branches…
      </p>
    );
  if (state.status === "error")
    return (
      <div className={styles.note} role="alert">
        <p className="text-body">Unable to load the branches.</p>
        <Button onClick={onChanged}>Retry</Button>
      </div>
    );
  const refs = state.refs;
  const main = refs.branch ?? "main";
  const needle = query.trim().toLowerCase();
  const matching = (list: readonly RepoRef[]) =>
    list.filter((ref) => ref.name.toLowerCase().includes(needle));
  const branches = matching(refs.branches);
  const found = matching(refs.tags);
  const rules = tags ?? [];
  const everyBranchLocked = locksEveryBranch(rules);
  const browse = (ref: string | undefined) =>
    go({ owner: route.owner, dtag: route.dtag, ref });
  const openCommit = (commit: string) =>
    go({
      owner: route.owner,
      dtag: route.dtag,
      tab: "commits",
      commit,
      ref: route.ref,
    });
  const unlock = async () => {
    setUnlocking(true);
    setError(undefined);
    try {
      await allowBranchDelete(route.dtag, rules, main);
      onRulesChanged();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setUnlocking(false);
    }
  };
  return (
    <>
      <div className={styles.refBar}>
        <SearchField
          variant="compact"
          value={query}
          onValueChange={setQuery}
          label="Search branches and tags"
          placeholder="Search branches and tags"
        />
        {access.canPush ? (
          <Button
            size="sm"
            disabled={!refs.branch}
            onClick={() => setCreating(branchRef(main))}
          >
            <PlusIcon size={14} aria-hidden="true" /> New branch
          </Button>
        ) : null}
      </div>
      {isOwner && everyBranchLocked ? (
        <div className={styles.refNotice}>
          <LockIcon className={styles.refIcon} size={16} aria-hidden="true" />
          <span className={styles.rowMain}>
            <span>Branches in this repository can't be deleted.</span>
            <span className={styles.rowNote}>
              If you allow it, anyone Participating can delete a merged branch,
              and the channel's Admins and Owner can delete any branch except{" "}
              {main}. Force pushes stay blocked.
            </span>
            {error ? (
              <span className={styles.error} role="alert">
                {error}
              </span>
            ) : null}
          </span>
          <Button
            size="sm"
            loading={unlocking}
            disabled={unlocking}
            onClick={() => void unlock()}
          >
            Allow deleting branches
          </Button>
        </div>
      ) : null}
      {refs.branches.length ? (
        <>
          <h3 className={styles.rowGroup}>Branches · {refs.branches.length}</h3>
          <ul className={styles.rows}>
            {branches.map((branch) => {
              const full = branchRef(branch.name);
              const isDefault = branch.name === refs.branch;
              const review = reviews.get(branch.name);
              const rule = ruleText(rules, full);
              const locked = isLocked(rules, full);
              const deletable =
                access.canPush &&
                tags !== undefined &&
                !isDefault &&
                !protectionOf(rules, full).noDelete;
              const merged =
                review?.state === "done" && review.commit === branch.commit;
              return (
                <li key={branch.name}>
                  <div className={styles.row}>
                    <GitBranchIcon
                      className={styles.rowIcon}
                      size={16}
                      aria-hidden="true"
                    />
                    <span className={styles.rowMain}>
                      <span className={styles.refTitle}>
                        <Hint text="Browse files">
                          <button
                            className={`${styles.refName} ${styles.refOpen} ${styles.truncate}`}
                            onClick={() => browse(isDefault ? undefined : full)}
                            type="button"
                          >
                            {branch.name}
                          </button>
                        </Hint>
                        {isDefault ? (
                          <span className={styles.chip}>Default</span>
                        ) : null}
                        {locked ? (
                          <LockIcon
                            className={styles.refLock}
                            size={12}
                            aria-label="Protected"
                          />
                        ) : null}
                        {live(review) ? (
                          <span className={styles.chip} data-tone="open">
                            {review?.state === "draft"
                              ? "Draft review"
                              : "Review open"}
                          </span>
                        ) : merged ? (
                          <span className={styles.chip}>Merged</span>
                        ) : null}
                      </span>
                      {locked || live(review) ? (
                        <span
                          className={`${styles.rowNote} ${styles.truncate}`}
                        >
                          {live(review) ? (
                            <>
                              <GitPullRequestIcon
                                size={12}
                                aria-hidden="true"
                              />{" "}
                              {review?.title}
                            </>
                          ) : (
                            rule
                          )}
                        </span>
                      ) : null}
                    </span>
                    <CommitPill
                      hash={branch.commit}
                      onOpen={() => openCommit(branch.commit)}
                    />
                    <span className={styles.refActions}>
                      {live(review) && review ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            go({
                              owner: route.owner,
                              dtag: route.dtag,
                              tab: "review",
                              item: review.id,
                            })
                          }
                        >
                          View review
                        </Button>
                      ) : !isDefault && access.canPush && !merged ? (
                        <Button size="sm" onClick={() => onReview(branch)}>
                          Open review
                        </Button>
                      ) : null}
                      <MenuRoot>
                        <MenuTrigger
                          render={
                            <IconButton
                              variant="ghost"
                              size="sm"
                              aria-label={`More for ${branch.name}`}
                              title="More"
                              icon={
                                <DotsThreeIcon size={16} aria-hidden="true" />
                              }
                            />
                          }
                        />
                        <MenuPopup align="end">
                          <MenuItem
                            onClick={() => browse(isDefault ? undefined : full)}
                          >
                            <FolderOpenIcon size={16} aria-hidden="true" />{" "}
                            Browse files
                          </MenuItem>
                          {access.canPush ? (
                            <MenuItem onClick={() => setCreating(full)}>
                              <GitBranchIcon size={16} aria-hidden="true" /> New
                              branch from here
                            </MenuItem>
                          ) : null}
                          <MenuItem
                            onClick={() => void writeClipboardText(branch.name)}
                          >
                            <CopyIcon size={16} aria-hidden="true" /> Copy name
                          </MenuItem>
                          {deletable ? (
                            <MenuItem
                              tone="danger"
                              onClick={() => {
                                // An open review keeps its branch: say so
                                // and offer the review, without a dialog.
                                if (!live(review) || !review)
                                  return setDeleting(branch);
                                notify(
                                  `${branch.name} has an open review. Close or merge it before deleting the branch.`,
                                  "info",
                                  {
                                    label: "View review",
                                    onClick: () =>
                                      go({
                                        owner: route.owner,
                                        dtag: route.dtag,
                                        tab: "review",
                                        item: review.id,
                                      }),
                                  },
                                );
                              }}
                            >
                              <TrashIcon size={16} aria-hidden="true" /> Delete
                            </MenuItem>
                          ) : null}
                        </MenuPopup>
                      </MenuRoot>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {branches.length ? null : (
            <p className={styles.note}>No branch matches.</p>
          )}
        </>
      ) : (
        <EmptyState
          title="No branches yet"
          text="Push your first commit to create a default branch. You can create new branches from there."
        />
      )}
      {refs.branches.length || refs.tags.length ? (
        <>
          <h3 className={styles.rowGroup}>Tags · {refs.tags.length}</h3>
          {refs.tags.length ? (
            <ul className={styles.rows}>
              {found.map((tag) => (
                <li key={tag.name}>
                  <div className={styles.row}>
                    <TagIcon className={styles.rowIcon} size={16} />
                    <span className={styles.rowMain}>
                      <Hint text="Browse files">
                        <button
                          className={`${styles.refName} ${styles.refOpen} ${styles.truncate}`}
                          onClick={() => browse(tagRef(tag.name))}
                          type="button"
                        >
                          {tag.name}
                        </button>
                      </Hint>
                    </span>
                    <CommitPill
                      hash={tag.commit}
                      onOpen={() => openCommit(tag.commit)}
                    />
                    <span className={styles.refActions}>
                      <Button
                        size="sm"
                        onClick={() => browse(tagRef(tag.name))}
                      >
                        Browse files
                      </Button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.note}>
              Tags pushed to this repository show up here.
            </p>
          )}
        </>
      ) : null}
      {access.canPush ? null : (
        <p className={`${styles.note} ${styles.refFoot}`}>
          Members of {channel} can create branches and open reviews.
        </p>
      )}
      {creating ? (
        <NewBranchDialog
          from={creating}
          onClose={() => setCreating(undefined)}
          onCreated={() => {
            setCreating(undefined);
            onChanged();
          }}
          refs={refs}
          route={route}
        />
      ) : null}
      {deleting ? (
        <DeleteBranchDialog
          isAdmin={access.isAdmin}
          branch={deleting}
          main={main}
          onClose={() => setDeleting(undefined)}
          onDeleted={() => {
            setDeleting(undefined);
            onChanged();
          }}
          onStale={onChanged}
          route={route}
        />
      ) : null}
    </>
  );
}
