/** A file or folder of a repository deleted as one commit. */
import { useState } from "react";
import {
  FolderSimpleIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { SmallFileIcon } from "../shared/FileIcon";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import { deletionRefused } from "./deletion";
import styles from "./Files.module.css";
import {
  type Entry,
  filesOfItem,
  type RepoFile,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { type Committing, useCommit } from "./useCommit";

export function DeleteItem({
  committing,
  entry,
  files,
  onClose,
  reload,
  repository,
}: {
  committing: Committing;
  entry: Entry;
  files: readonly RepoFile[];
  onClose(): void;
  reload(): void;
  repository: Repository;
}) {
  const folder = entry.type === "directory";
  const now = () => ({
    at: committing.at,
    doomed: filesOfItem(files, entry.path),
  });
  // What the member saw as they asked: a push meanwhile is refused, not
  // deleted unseen.
  const [seen, setSeen] = useState(now);
  const [sent, setSent] = useState(false);
  const left = new Set(files.map((file) => file.path));
  const commit = useCommit({
    committing,
    onCommitted: onClose,
    reload,
    repository,
    shown: sent && !seen.doomed.some(({ path }) => left.has(path)),
  });
  const shown = commit.changed ? now() : seen;
  const send = async (choice: CommitChoice) => {
    setSeen(shown);
    setSent(true);
    const made = await commit.send(choice, {
      at: shown.at,
      changes: shown.doomed.map(({ path, hash }) => ({ path, was: hash })),
    });
    if (made && choice.branch) onClose();
  };
  const count = shown.doomed.length;
  const gone = commit.changed && !count;
  return (
    <CommitDialog
      action="Delete"
      blocked={committing.blocked}
      branch={committing.branch}
      described={false}
      destructive
      error={
        gone
          ? `${entry.name} no longer exists.`
          : commit.changed
            ? deletionRefused(entry.name)
            : commit.error
      }
      message={`Delete ${entry.name}`}
      onClose={onClose}
      onCommit={(choice) => void send(choice)}
      pending={commit.pending}
      ready={!gone}
      icon={<TrashIcon size={18} aria-hidden="true" />}
      news={committing.news}
      taken={committing.taken}
      title={folder ? "Delete folder?" : "Delete file?"}
    >
      <div className={styles.commitFile}>
        {folder ? (
          <FolderSimpleIcon size={16} aria-hidden="true" />
        ) : (
          <SmallFileIcon name={entry.name} />
        )}
        <span className={styles.truncate}>{entry.path.replace(/\/$/, "")}</span>
        {folder ? (
          <span className={styles.commitStats}>
            {count} {count === 1 ? "file" : "files"}
          </span>
        ) : null}
      </div>
    </CommitDialog>
  );
}
