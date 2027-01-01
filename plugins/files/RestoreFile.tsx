/** A file put back as an earlier commit had it, as one commit: a version from
 * its history over the one there now, or a deleted file. */
import { useEffect, useMemo, useState } from "react";
import { parsePatch } from "../../src/bundled/diffs/parse";
import { SmallFileIcon } from "../shared/FileIcon";
import { patchStats } from "../shared/PatchView";
import { CodeChanges } from "../shared/documents/CodeChanges";
import { MAX_EDIT_BYTES, readEditable } from "../shared/documents/document";
import { blobUrl } from "../shared/file-server/client";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import styles from "./Files.module.css";
import {
  fileFormat,
  fileName,
  type RepoFile,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { textPatch } from "./text-patch";
import { type Committing, useCommit } from "./useCommit";

/** A file to put back at `path`. */
export type Restoring = Readonly<{
  path: string;
  /** The version: the file at `path` as `commit` left it, or found it. */
  from: Readonly<{ commit: string; path: string; before?: true }>;
  /** That version, when it is known. */
  version?: RepoFile;
}>;

/** What restoring a text file changes in the one there now. */
function useRestoredPatch(
  { owner, dtag }: Repository,
  path: string,
  now: RepoFile | undefined,
  version: RepoFile | undefined,
) {
  const [patch, setPatch] = useState<string>();
  const readable =
    now &&
    version &&
    fileFormat(path) === "text" &&
    Math.max(now.size, version.size) <= MAX_EDIT_BYTES;
  const before = readable ? now.hash : undefined;
  const after = readable ? version.hash : undefined;
  useEffect(() => {
    setPatch(undefined);
    if (!before || !after) return;
    const controller = new AbortController();
    const read = (hash: string) =>
      readEditable(
        blobUrl({ owner, dtag }, { hash }, "text/plain"),
        controller.signal,
      );
    Promise.all([read(before), read(after)]).then(
      ([old, next]) =>
        controller.signal.aborted ||
        old === null ||
        next === null ||
        setPatch(textPatch(path, old, next)),
      () => {},
    );
    return () => controller.abort();
  }, [owner, dtag, path, before, after]);
  return patch;
}

export default function RestoreFile({
  committing,
  files,
  items,
  message,
  onClose,
  onRestored,
  reload,
  repository,
}: {
  committing: Committing;
  /** The branch's files now. */
  files: readonly RepoFile[];
  /** The file, then what goes with it: a picture's details. */
  items: readonly [Restoring, ...Restoring[]];
  message: string;
  onClose(): void;
  onRestored(): void;
  /** Reads the branch again. */
  reload(): void;
  repository: Repository;
}) {
  const [{ path, version }] = items;
  const name = fileName(path);
  const there = () => ({
    at: committing.at,
    files: items.map((item) => files.find((file) => file.path === item.path)),
  });
  // What the member saw as they asked: a push meanwhile is refused, not
  // replaced unseen.
  const [seen, setSeen] = useState(there);
  const [sent, setSent] = useState(false);
  const now = files.find((file) => file.path === path);
  const commit = useCommit({
    committing,
    onCommitted: onRestored,
    reload,
    repository,
    shown: sent && !!now && (!version || now.hash === version.hash),
  });
  const shown = commit.changed ? there() : seen;
  const patch = useRestoredPatch(repository, path, shown.files[0], version);
  const stats = useMemo(
    () => (patch ? patchStats(parsePatch(patch) ?? []) : undefined),
    [patch],
  );
  const send = async (choice: CommitChoice) => {
    setSeen(shown);
    setSent(true);
    const made = await commit.send(choice, {
      at: shown.at,
      changes: items.map((item, index) => ({
        path: item.path,
        was: shown.files[index]?.hash ?? null,
        restore: item.from,
      })),
    });
    if (made && choice.branch) onClose();
  };
  const back = commit.changed && !version && !!shown.files[0];
  return (
    <CommitDialog
      action="Restore"
      blocked={committing.blocked}
      branch={committing.branch}
      described={false}
      error={
        back
          ? `${name} has already been restored.`
          : commit.changed
            ? `${name} has just changed. Press Restore again to replace the new version.`
            : commit.error
      }
      message={message}
      onClose={onClose}
      onCommit={(choice) => void send(choice)}
      pending={commit.pending}
      ready={!back}
      news={committing.news}
      taken={committing.taken}
      title={version ? "Restore this version" : "Restore deleted file"}
    >
      <div className={styles.commitFile}>
        <SmallFileIcon name={name} />
        <span className={styles.truncate}>{path}</span>
        {stats ? (
          <span className={styles.commitStats}>
            <span data-tone="added">+{stats.added}</span>
            <span data-tone="removed">−{stats.removed}</span>
          </span>
        ) : null}
      </div>
      {patch ? (
        <div>
          <p className={styles.restoreNote}>Changes to the latest version:</p>
          <div className={styles.restoreChanges}>
            <CodeChanges name={name} patch={patch} />
          </div>
        </div>
      ) : null}
    </CommitDialog>
  );
}
