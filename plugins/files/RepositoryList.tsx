/**
 * The Files page's repositories as 0.X drew them: a card each with the
 * owner, the default branch and, for the viewer's own, a
 * delete button.
 */
import {
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { useProfileGeneration } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  PlusIcon,
  TrashIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { EmptyState } from "../../src/shared/design-system/ui/EmptyState";
import { Field } from "../../src/shared/design-system/ui/Field";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { Input } from "../../src/shared/design-system/ui/Input";
import {
  MenuItem,
  MenuPopup,
  MenuRoot,
  MenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { Select } from "../../src/shared/design-system/ui/Select";
import { NewAgentTile } from "../../src/bundled/agents/NewAgentTile";
import type { FilesRoute } from "./Browser";
import styles from "./Files.module.css";
import type { Repository } from "./relocate";
import {
  createRepository,
  deleteRepository,
  ownsRepository,
  useAccessChannels,
  useChannelName,
} from "./manage";
import { AccessMenu } from "./AccessMenu";
import { FolderGitIcon } from "../shared/icons";
import { NAME } from "./paths";
import { useRepositoryList } from "./repositories";
import { LoadingSpinner } from "../shared/LoadingSpinner";

/** Each repository's default branch, from the relay-signed ref state
 * (kind 30618: `d` the repository, `p` its owner, `HEAD` the branch). */
export function useBranches(
  session: RelaySession,
  repositories: readonly Repository[],
) {
  const [branches, setBranches] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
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
      (events) => {
        const newest = new Map<string, { at: number; branch: string }>();
        for (const event of events) {
          const tag = (name: string) =>
            event.tags.find((t) => t[0] === name)?.[1];
          const branch = tag("HEAD")?.match(/^ref: refs\/heads\/(.+)$/)?.[1];
          const id = `${tag("p")}/${tag("d")}`;
          if (branch && event.created_at >= (newest.get(id)?.at ?? 0))
            newest.set(id, { at: event.created_at, branch });
        }
        setBranches(
          new Map([...newest].map(([id, { branch }]) => [id, branch])),
        );
      },
      () => {},
    );
    return () => controller.abort();
  }, [session, key]);
  return branches;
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
      await deleteRepository(repository.dtag);
      onDeleted();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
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
      title="Delete repository?"
      description={`Delete ${repository?.name ?? ""} for everyone. Its commits, branches, tasks and reviews are destroyed on the relay and cannot be recovered.`}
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
            {pending ? "Deleting..." : "Delete repository"}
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
      setError(failure instanceof Error ? failure.message : String(failure));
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

function Cards({
  go,
  onDelete,
  onMoved,
  repositories,
  session,
  viewer,
}: {
  go(route: FilesRoute): void;
  onDelete(repository: Repository): void;
  onMoved(): void;
  repositories: readonly Repository[];
  session: RelaySession;
  viewer: string | undefined;
}) {
  const branches = useBranches(session, repositories);
  const ownerName = useOwnerNames(
    session,
    repositories.map((r) => r.owner),
  );
  const channelName = useChannelName(session);
  if (!repositories.length)
    return (
      <EmptyState
        icon={<FolderGitIcon />}
        title="No repositories yet."
        description="Create a new repository to store and manage your files."
      />
    );
  return (
    <div className={styles.repoGrid} data-testid="files-repositories">
      {repositories.map((repository) => {
        const id = `${repository.owner}/${repository.dtag}`;
        const branch = branches.get(id);
        return (
          <div className={styles.repoCard} key={id}>
            <button
              className={styles.repoOpen}
              onClick={() =>
                go({ owner: repository.owner, dtag: repository.dtag })
              }
              type="button"
            >
              <span className={styles.repoIcon}>
                <FolderGitIcon size={18} />
              </span>
              <span className={styles.repoText}>
                <span className={`${styles.repoName} ${styles.truncate}`}>
                  {repository.name}
                </span>
                <span className={`${styles.repoMeta} ${styles.truncate}`}>
                  {ownerName(repository.owner)}/{repository.dtag}
                  {branch ? ` · ${branch}` : ""}
                </span>
                {/* The channel it's bound to: its members have access. */}
                <span className={`${styles.repoMeta} ${styles.truncate}`}>
                  {channelName(repository.channelId)}
                </span>
              </span>
            </button>
            {repository.owner === viewer ? (
              <span className={styles.repoMenu}>
                <AccessMenu
                  current={repository.channelId}
                  dtag={repository.dtag}
                  onMoved={onMoved}
                  owner={repository.owner}
                  session={session}
                />
                <span className={styles.repoDelete}>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${repository.name}`}
                    title="Delete repository"
                    onClick={() => onDelete(repository)}
                    icon={<TrashIcon size={16} aria-hidden="true" />}
                  />
                </span>
              </span>
            ) : null}
          </div>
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
  session,
  viewer,
}: {
  go(route: FilesRoute): void;
  /** The page's tabs, in the title's place. */
  heading?: ReactNode;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const [reload, setReload] = useState(0);
  const { repositories: listed, status } = useRepositoryList(
    session,
    undefined,
    reload,
  );
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const repositories = listed.filter(
    (r) => !deleted.has(`${r.owner}/${r.dtag}`),
  );
  const [deleting, setDeleting] = useState<Repository | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = () => {
    session.repositories.clearHomes();
    setReload((n) => n + 1);
  };
  return (
    <div className={styles.listContent}>
      <div className={styles.listHead}>
        {heading ?? (
          <h2 className={styles.listTitle}>
            <FolderGitIcon size={18} />
            Repositories
          </h2>
        )}
        {!creating && viewer ? (
          <MenuRoot>
            <MenuTrigger
              render={<NewAgentTile variant="button" label="New repository" />}
            />
            <MenuPopup align="end">
              <MenuItem onClick={() => setCreating(true)}>
                <PlusIcon size={16} aria-hidden="true" /> Create a new
                repository
              </MenuItem>
            </MenuPopup>
          </MenuRoot>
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
          <p className="text-body">Could not load repositories.</p>
          <Button onClick={refresh}>Retry</Button>
        </div>
      ) : (
        <>
          {status === "failed" ? (
            <div className={styles.note} role="status">
              <p className="text-body-sm">
                Some channels' repositories could not be loaded.
              </p>
              <Button size="sm" onClick={refresh}>
                Retry
              </Button>
            </div>
          ) : null}
          <Cards
            go={go}
            onDelete={setDeleting}
            onMoved={refresh}
            repositories={repositories}
            session={session}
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
