/**
 * The Files page's repositories: a card each, tinted by its channel, with
 * what it is, its channel, default branch and last push. Its creator, the
 * owner of the agent that created it, and who maintains the community also
 * get its access and a menu to delete it.
 */
import {
  type ReactNode,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { useProfileGeneration } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import { TrashIcon, XIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import { Select } from "../../src/shared/design-system/ui/Select";
import { useMayCreate } from "../../web/app/creation";
import { useMaintains } from "../../web/app/guest";
import { forgetRepositoryHomes } from "../../web/app/repository-homes";
import { NewButton } from "../shared/NewButton";
import type { FilesRoute } from "./Browser";
import styles from "./Files.module.css";
import { ListToolbar, listCard } from "../shared/ListCard";
import {
  ChannelChip,
  DeleteMenu,
  GONE_NOTE,
  GoneChip,
  ListCard,
} from "./ListCards";
import { type Repository, repositoryId } from "../shared/file-server/relocate";
import { timeAgo } from "../shared/time-ago";
import { DialogTitle } from "./RepoParts";
import {
  createRepository,
  deleteRepository,
  ownsRepository,
  takesPart,
  useAccessChannels,
  useChannelChip,
  useChannelRoles,
} from "./manage";
import { AccessMenu } from "./AccessMenu";
import { FolderGitIcon } from "../shared/icons";
import { failureText, NAME } from "../shared/file-server/paths";
import { refStates } from "./refs";
import { useOrphans, useRepositoryList } from "./repositories";
import { LoadingSpinner } from "../shared/LoadingSpinner";

/** Each repository's default branch and when it was last pushed to, from
 * the relay-signed ref state (kind 30618, one at every push; `refStates`). */
export function useRefStates(
  session: RelaySession,
  repositories: readonly Repository[],
) {
  const [states, setStates] = useState<
    ReadonlyMap<string, { branch: string; at: number }>
  >(new Map());
  const key = repositories.map((r) => `${r.owner}/${r.dtag}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `repositories`
  useEffect(() => {
    const read = session.snapshotRead;
    if (!read || !repositories.length) return;
    const controller = new AbortController();
    read(
      [
        {
          kinds: [30618],
          limit: 200,
          "#d": [...new Set(repositories.map((r) => r.dtag))],
          ...(session.relayAuthor ? { authors: [session.relayAuthor] } : {}),
        },
      ],
      { signal: controller.signal },
    ).then(
      (events) => setStates(refStates(events, repositories)),
      () => {},
    );
    return () => controller.abort();
  }, [session, key]);
  return states;
}

export function useBranches(
  session: RelaySession,
  repositories: readonly Repository[],
) {
  const states = useRefStates(session, repositories);
  return useMemo(
    () => new Map([...states].map(([id, { branch }]) => [id, branch])),
    [states],
  );
}

export function useOwnerNames(
  session: RelaySession,
  owners: readonly string[],
) {
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const generation = useProfileGeneration(session.profiles);
  const key = [...new Set(owners)].sort().join(",");
  useEffect(() => {
    void generation;
    if (key) void session.profiles.ensure(key.split(",")).catch(() => {});
  }, [session, key, generation]);
  return (owner: string) => {
    const profile = profiles.get(owner);
    return profile && !profile.nameIsFallback
      ? profile.name
      : (formatPublicKey(owner) ?? owner.slice(0, 8));
  };
}

function DeleteRepositoryDialog({
  repository,
  onClose,
  onDeleted,
}: {
  repository: Repository | null;
  onClose(): void;
  onDeleted(): void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const close = () => {
    if (pending) return;
    setError(undefined);
    onClose();
  };
  const confirm = async () => {
    if (!repository) return;
    setPending(true);
    setError(undefined);
    try {
      await deleteRepository(repository);
      onDeleted();
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      size="compact"
      open={repository !== null}
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={
        <DialogTitle icon={<TrashIcon size={18} aria-hidden="true" />}>
          Delete repository?
        </DialogTitle>
      }
      description={`Are you sure you want to delete ${repository?.name ?? ""}? All its files, commit history, tasks and reviews will be permanently erased. They can only be restored from a backup if one exists.`}
      actions={
        <>
          <Button type="button" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            data-testid="delete-repository-confirm"
            // 0.X's confirmation look (web/app/theme.css).
            data-zerox-confirm=""
            loading={pending}
            disabled={pending}
            onClick={() => void confirm()}
          >
            {pending ? "Deleting…" : "Delete repository"}
          </Button>
        </>
      }
    >
      {error ? (
        <p className={`text-body ${styles.error}`} role="alert">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/** 0.X's Create repository, drawn in the page as Create agent is: a name and
 * the channel whose members get access. */
function CreateRepositoryForm({
  onClose,
  onCreated,
  session,
  viewer,
}: {
  onClose(): void;
  onCreated(name: string): void;
  session: RelaySession;
  viewer: string;
}) {
  const channels = useAccessChannels(session);
  const [name, setName] = useState("");
  const [channelId, setChannelId] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const trimmed = name.trim();
  const invalid = trimmed !== "" && !NAME.test(trimmed);
  const create = async () => {
    setPending(true);
    setError(undefined);
    try {
      if (await ownsRepository(session, viewer, trimmed))
        throw new Error(`You already have a repository named ${trimmed}.`);
      await createRepository(trimmed, trimmed, channelId);
      onCreated(trimmed);
    } catch (failure) {
      setError(failureText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      aria-label="Create repository"
      className={styles.createForm}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className={styles.createHead}>
        <h3>
          <FolderGitIcon size={20} aria-hidden="true" />
          Create repository
        </h3>
        <IconButton
          aria-label="Close"
          size="sm"
          disabled={pending}
          icon={<XIcon size={16} aria-hidden="true" />}
          onClick={onClose}
        />
      </div>
      <Field
        label="Name"
        error={
          invalid
            ? "Letters, digits, dots, dashes and underscores, up to 64."
            : undefined
        }
      >
        <Input
          autoFocus
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Select
        label="Access channel"
        variant="field"
        placeholder="Select a channel"
        description="Members of this channel can access the repository."
        value={channelId}
        disabled={pending || !channels.length}
        groups={[
          {
            label: "Channels",
            options: channels.map((channel) => ({
              value: channel.id,
              label: `#${channel.name}`,
            })),
          },
        ]}
        onValueChange={setChannelId}
      />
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
          disabled={pending || !trimmed || invalid || !channelId}
          onClick={() => void create()}
        >
          Create repository
        </Button>
      </div>
    </section>
  );
}

type Sort = "updated" | "name" | "channel";
const SORTS = [
  { value: "updated", label: "Recently updated" },
  { value: "name", label: "Name" },
  { value: "channel", label: "Channel" },
] as const;

function Cards({
  go,
  onDelete,
  onMoved,
  query,
  repositories,
  session,
  sort,
  tint,
  viewer,
}: {
  go(route: FilesRoute): void;
  onDelete(repository: Repository): void;
  onMoved(): void;
  query: string;
  repositories: readonly Repository[];
  session: RelaySession;
  sort: Sort;
  tint(channel: string | null): number;
  viewer: string | undefined;
}) {
  const states = useRefStates(session, repositories);
  const ownerName = useOwnerNames(
    session,
    repositories.map((r) => r.owner),
  );
  const mayCreate = useMayCreate();
  const channel = useChannelChip(session);
  const profiles = useSyncExternalStore(
    session.profiles.subscribe,
    session.profiles.snapshot,
    session.profiles.snapshot,
  );
  const maintains = useMaintains();
  const roleIn = useChannelRoles(session);
  /** As the relay decides. An agent's repository is also its owner's, for
   * the person its profile names. */
  const movable = ({ channelId, gone, owner }: Repository) =>
    viewer !== undefined &&
    (maintains ||
      owner === viewer ||
      profiles.get(owner)?.ownerPubkey === viewer) &&
    (gone || takesPart(roleIn(channelId)));
  if (!repositories.length)
    return (
      <EmptyState
        icon={<FolderGitIcon />}
        title="No repositories yet."
        description={
          mayCreate
            ? "Create a new repository to store and manage your files."
            : "The repositories you can access appear here."
        }
      />
    );
  const wanted = query.trim().toLowerCase();
  const pushed = (repository: Repository) =>
    states.get(repositoryId(repository))?.at ?? 0;
  const shown = repositories
    .filter(
      (repository) =>
        !wanted ||
        [
          repository.name,
          repository.dtag,
          repository.description ?? "",
          channel(repository.channelId).name,
        ].some((text) => text.toLowerCase().includes(wanted)),
    )
    .sort(
      (a, b) =>
        (sort === "updated"
          ? pushed(b) - pushed(a)
          : sort === "channel"
            ? channel(a.channelId).name.localeCompare(channel(b.channelId).name)
            : 0) || a.name.localeCompare(b.name),
    );
  if (!shown.length)
    return (
      <p className={styles.note} role="status">
        No repositories match “{query.trim()}”.
      </p>
    );
  return (
    <div className={listCard.grid} data-testid="files-repositories">
      {shown.map((repository) => {
        const id = repositoryId(repository);
        const state = states.get(id);
        const path = `${ownerName(repository.owner)}/${repository.dtag}`;
        return (
          <ListCard
            actions={
              movable(repository) ? (
                <>
                  <AccessMenu
                    onMoved={onMoved}
                    repository={repository}
                    session={session}
                  />
                  <DeleteMenu
                    label="Delete repository"
                    name={repository.name}
                    onDelete={() => onDelete(repository)}
                  />
                </>
              ) : undefined
            }
            icon={<FolderGitIcon size={18} />}
            key={id}
            meta={
              <>
                {/* The channel it's bound to: its members have access. */}
                {repository.gone ? (
                  <GoneChip />
                ) : (
                  <ChannelChip {...channel(repository.channelId)} />
                )}
                {state ? <span>{state.branch}</span> : null}
                {state ? <span>Updated {timeAgo(state.at)}</span> : null}
              </>
            }
            note={
              repository.gone
                ? GONE_NOTE
                : repository.description?.trim() || path
            }
            onOpen={
              repository.gone
                ? undefined
                : () => go({ owner: repository.owner, dtag: repository.dtag })
            }
            tint={tint(repository.channelId)}
            title={repository.name}
          />
        );
      })}
    </div>
  );
}

/** The repositories as the Agents page lists agents: a centred column under
 * a Repositories title, with New repository on its right. */
export function RepositoryList({
  go,
  heading,
  onCount,
  session,
  tint,
  viewer,
}: {
  go(route: FilesRoute): void;
  /** The page's tabs. */
  heading: ReactNode;
  /** How many repositories the list shows, once known. */
  onCount(count: number): void;
  session: RelaySession;
  /** The card tint of a channel. */
  tint(channel: string | null): number;
  viewer: string | undefined;
}) {
  const mayCreate = useMayCreate();
  const [reload, setReload] = useState(0);
  const { repositories: listed, status } = useRepositoryList(
    session,
    undefined,
    reload,
  );
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const orphans = useOrphans(session, reload);
  const repositories = [...listed, ...orphans].filter(
    (r) => !deleted.has(`${r.owner}/${r.dtag}`),
  );
  const [deleting, setDeleting] = useState<Repository | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("updated");
  const count = status === "ready" ? repositories.length : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `onCount` is the page's setter
  useEffect(() => {
    if (count !== undefined) onCount(count);
  }, [count]);
  const refresh = () => {
    session.repositories.clearHomes();
    forgetRepositoryHomes();
    setReload((n) => n + 1);
  };
  return (
    <div className={styles.listContent}>
      <div className={styles.listHead}>
        {heading}
        {!creating && viewer && mayCreate ? (
          <NewButton label="New repository" onClick={() => setCreating(true)} />
        ) : null}
      </div>
      {creating && viewer ? (
        <CreateRepositoryForm
          onClose={() => setCreating(false)}
          onCreated={(name) => {
            setCreating(false);
            // A name deleted earlier in this visit is shown again once made.
            setDeleted(
              (current) =>
                new Set(
                  [...current].filter((key) => key !== `${viewer}/${name}`),
                ),
            );
            refresh();
          }}
          session={session}
          viewer={viewer}
        />
      ) : status === "loading" && !repositories.length ? (
        <p className={styles.note} role="status">
          <LoadingSpinner />
          Loading repositories…
        </p>
      ) : status === "failed" && !repositories.length ? (
        <div className={styles.note} role="alert">
          <p className="text-body">Unable to load repositories.</p>
          <Button onClick={refresh}>Retry</Button>
        </div>
      ) : (
        <>
          {status === "failed" ? (
            <div className={styles.note} role="status">
              <p className="text-body-sm">
                Unable to load some channels' repositories.
              </p>
              <Button size="sm" onClick={refresh}>
                Retry
              </Button>
            </div>
          ) : null}
          {repositories.length ? (
            <ListToolbar<Sort>
              onQuery={setQuery}
              onSort={setSort}
              placeholder="Search repositories"
              query={query}
              sort={sort}
              sorts={SORTS}
            />
          ) : null}
          <Cards
            go={go}
            onDelete={setDeleting}
            onMoved={refresh}
            query={query}
            repositories={repositories}
            session={session}
            sort={sort}
            tint={tint}
            viewer={viewer}
          />
        </>
      )}
      <DeleteRepositoryDialog
        repository={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          if (deleting)
            setDeleted(
              (current) =>
                new Set([...current, `${deleting.owner}/${deleting.dtag}`]),
            );
          setDeleting(null);
          refresh();
        }}
      />
    </div>
  );
}
