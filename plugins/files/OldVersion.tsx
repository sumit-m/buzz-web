/** A file as one commit left it, in the file's place. */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { RelaySession } from "../../src/features/relay/session";
import { ClockIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import styles from "./Files.module.css";
import { FileView } from "./FileView";
import { type HistoryCommit, readFilesAt } from "./history";
import {
  fileName,
  type RepoFile,
  restoredItem,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { dayOf } from "./RepoParts";
import type { Restoring } from "./RestoreFile";
import type { Committing } from "./useCommit";

/** The file at `path` as `commit` left it. */
export type Version = Readonly<{ commit: HistoryCommit; path: string }>;

const RestoreFile = lazy(() => import("./RestoreFile"));

const NO_STEPS = { previous: null, next: null };

export function OldVersion({
  committing,
  latest,
  now,
  onLatest,
  reload,
  repository,
  session,
  version: { commit, path },
}: {
  /** Set for a member who can put it back. */
  committing: Committing | undefined;
  /** The file's path now. */
  latest: string;
  /** The branch's files now. */
  now: readonly RepoFile[];
  onLatest(): void;
  /** Reads the branch again. */
  reload(): void;
  repository: Repository;
  session: RelaySession;
  version: Version;
}) {
  const { owner, dtag } = repository;
  const [files, setFiles] = useState<readonly RepoFile[] | "failed">();
  useEffect(() => {
    const controller = new AbortController();
    setFiles(undefined);
    readFilesAt({ owner, dtag }, commit.hash, controller.signal).then(
      setFiles,
      () => controller.signal.aborted || setFiles("failed"),
    );
    return () => controller.abort();
  }, [owner, dtag, commit.hash]);
  const file =
    files && files !== "failed"
      ? files.find((candidate) => candidate.path === path)
      : undefined;
  const wanted = useMemo(
    () =>
      file && files && files !== "failed"
        ? restoredItem(files, path, now, latest).map(
            (item): Restoring => ({
              ...item,
              from: { commit: commit.hash, path: item.version.path },
            }),
          )
        : [],
    [file, files, path, now, latest, commit.hash],
  );
  const canRestore = committing !== undefined && wanted.length > 0;
  // As asked for: once it is restored there is nothing left to want.
  const [restoring, setRestoring] = useState<readonly Restoring[]>([]);
  const [first, ...others] = restoring;
  return (
    <>
      <div className={styles.versionStrip} role="status">
        <ClockIcon
          aria-hidden="true"
          className={styles.versionIcon}
          size={16}
        />
        <span className={styles.truncate}>
          Version from {dayOf(commit.date)}, “{commit.subject}”
        </span>
        <span className={styles.versionActions}>
          <Button
            size="sm"
            variant={canRestore ? "ghost" : "subtle"}
            onClick={onLatest}
          >
            Back to latest
          </Button>
          {canRestore ? (
            <Button size="sm" onClick={() => setRestoring(wanted)}>
              Restore
            </Button>
          ) : null}
        </span>
      </div>
      {committing && first ? (
        <Suspense>
          <RestoreFile
            committing={committing}
            files={now}
            items={[first, ...others]}
            message={`Restore ${fileName(latest)} from ${dayOf(commit.date)}`}
            onClose={() => setRestoring([])}
            onRestored={onLatest}
            reload={reload}
            repository={repository}
          />
        </Suspense>
      ) : null}
      {file && files && files !== "failed" ? (
        <FileView
          file={file}
          files={files}
          key={file.hash}
          repository={repository}
          session={session}
          steps={NO_STEPS}
        />
      ) : files ? (
        <p className="text-body" role="alert">
          Unable to load this version.
        </p>
      ) : (
        <p className="text-body" role="status">
          <LoadingSpinner />
          Loading…
        </p>
      )}
    </>
  );
}
