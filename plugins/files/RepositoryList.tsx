/**
 * The Files page's repositories as 0.X drew them: a card each with the
 * owner, the default branch and, for the viewer's own, a
 * delete button.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatPublicKey } from "../../src/shared/identity/public-key";
import { useProfileGeneration } from "../../src/features/relay/react";
import type { RelaySession } from "../../src/features/relay/session";
import {
  RepositoryIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { inCommunity } from "../../web/app/community";
import type { FilesRoute } from "./Browser";
import styles from "./Files.module.css";
import type { Repository } from "./relocate";
import { useRepositories } from "./repositories";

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

function useOwnerNames(session: RelaySession, owners: readonly string[]) {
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

/** The broker signs a kind 5 naming the announcement; the relay then erases
 * the repository (web/broker/repo-files.ts). Only the owner's own. */
async function deleteRepository(repository: Repository) {
  const response = await fetch(inCommunity("/api/web/repo/delete"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ dtag: repository.dtag }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok)
    throw new Error(body.error ?? `Deleting failed (${response.status})`);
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

export function RepositoryList({
  go,
  session,
  viewer,
}: {
  go(route: FilesRoute): void;
  session: RelaySession;
  viewer: string | undefined;
}) {
  const [reload, setReload] = useState(0);
  const listed = useRepositories(session, undefined, reload);
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const repositories = listed.filter(
    (r) => !deleted.has(`${r.owner}/${r.dtag}`),
  );
  const branches = useBranches(session, repositories);
  const ownerName = useOwnerNames(
    session,
    repositories.map((r) => r.owner),
  );
  const [deleting, setDeleting] = useState<Repository | null>(null);
  if (!repositories.length)
    return (
      <p className="text-body" role="status">
        No repositories yet.
      </p>
    );
  return (
    <>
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
                  <RepositoryIcon size={18} aria-hidden="true" />
                </span>
                <span className={styles.repoText}>
                  <span className={`${styles.repoName} ${styles.truncate}`}>
                    {repository.name}
                  </span>
                  <span className={`${styles.repoMeta} ${styles.truncate}`}>
                    {ownerName(repository.owner)}/{repository.dtag}
                    {branch ? ` · ${branch}` : ""}
                  </span>
                </span>
              </button>
              {repository.owner === viewer ? (
                <span className={styles.repoMenu}>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${repository.name}`}
                    title="Delete repository"
                    onClick={() => setDeleting(repository)}
                    icon={<TrashIcon size={16} aria-hidden="true" />}
                  />
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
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
          session.repositories.clearHomes();
          setReload((n) => n + 1);
        }}
      />
    </>
  );
}
