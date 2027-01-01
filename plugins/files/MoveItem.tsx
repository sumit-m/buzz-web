/** A file or folder of a repository renamed or moved as one commit: to the
 * path given, by a rename in place or a drop on a folder, or to one picked
 * here. */
import { Hint } from "../shared/Hint";
import { useState } from "react";
import {
  ArrowRightIcon,
  FolderSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { SmallFileIcon } from "../shared/FileIcon";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import { Destination, destinationParts } from "./Destination";
import styles from "./Files.module.css";
import {
  type Entry,
  folderOf,
  foldersIn,
  movedItem,
  type RepoFile,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { type Committing, useCommit } from "./useCommit";

export type Moving = Readonly<{
  entry: Entry;
  action: "Rename" | "Move";
  /** The item's new path; absent to pick a folder. */
  to?: string;
}>;

const bare = (path: string) => path.replace(/\/$/, "");

export function MoveItem({
  committing,
  files,
  moving: { action, entry, to },
  onClose,
  reload,
  repository,
}: {
  committing: Committing;
  files: readonly RepoFile[];
  moving: Moving;
  onClose(): void;
  reload(): void;
  repository: Repository;
}) {
  const from = bare(entry.path);
  const [typed, setTyped] = useState("");
  const folder = destinationParts(typed).join("/");
  const target = to ?? `${folder ? `${folder}/` : ""}${entry.name}`;
  const { moves, problem } = movedItem(files, entry.path, target);
  const [sent, setSent] = useState<readonly string[]>();
  const listed = new Set(files.map((file) => file.path));
  const commit = useCommit({
    committing,
    onCommitted: onClose,
    reload,
    repository,
    shown: sent !== undefined && !sent.some((path) => listed.has(path)),
  });
  const send = async (choice: CommitChoice) => {
    setSent(moves.map((move) => move.path));
    const made = await commit.send(choice, {
      at: committing.at,
      changes: moves,
    });
    if (made && choice.branch) onClose();
  };
  const into = bare(folderOf(target));
  const still = target === from;
  // Once it is under way the listing changes, and so would the answer.
  const refused = commit.pending || still ? undefined : problem;
  return (
    <CommitDialog
      action={action}
      blocked={committing.blocked}
      branch={committing.branch}
      described={false}
      error={
        commit.changed
          ? `${entry.name} changed on ${committing.branch}. ${action} again if you still want to.`
          : (commit.error ?? (to === undefined ? undefined : refused))
      }
      focusMessage={to !== undefined}
      message={
        action === "Rename"
          ? `Rename ${entry.name} to ${target.slice(folderOf(target).length)}`
          : still
            ? `Move ${entry.name}`
            : `Move ${entry.name} to ${into || "the top folder"}`
      }
      onClose={onClose}
      onCommit={(choice) => void send(choice)}
      pending={commit.pending}
      ready={!still && !problem}
      news={committing.news}
      taken={committing.taken}
      title={`${action} ${entry.name}`}
    >
      {to === undefined ? (
        <div className={styles.moveTo}>
          <Destination
            dirs={foldersIn(files)}
            disabled={commit.pending}
            error={refused}
            onChange={setTyped}
            root={repository.name}
            value={typed}
          />
        </div>
      ) : (
        <div className={styles.commitFile}>
          {entry.type === "directory" ? (
            <FolderSimpleIcon size={16} aria-hidden="true" />
          ) : (
            <SmallFileIcon name={entry.name} />
          )}
          <span className={`${styles.subtle} ${styles.truncate}`}>
            {entry.name}
          </span>
          <ArrowRightIcon size={14} aria-label="to" />
          <Hint text={target}>
            <span className={styles.truncate}>
              {
                // A drop goes deeper and a rename stays: both start here.
                target.slice(folderOf(from).length)
              }
            </span>
          </Hint>
        </div>
      )}
    </CommitDialog>
  );
}
