/** A commit undone by a new one, from its page. */
import { useState } from "react";
import { ArrowRightIcon } from "../../src/shared/design-system/icons/index";
import { AlertDialog } from "../../src/shared/design-system/ui/AlertDialog";
import { Button } from "../../src/shared/design-system/ui/Button";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { SmallFileIcon } from "../shared/FileIcon";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import styles from "./Files.module.css";
import { readUndo, type Undo } from "./history";
import { fileName, type RepoFile } from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { type Committing, useCommit } from "./useCommit";

/** `a.md`, `a.md and b.md`, or `a.md, b.md and 4 other files`. */
function named(paths: readonly string[]) {
  const [first = "", second, ...rest] = paths;
  if (!second) return first;
  return rest.length
    ? `${first}, ${second} and ${rest.length} other ${rest.length === 1 ? "file" : "files"}`
    : `${first} and ${second}`;
}

/** Why it can't be undone, and what to do instead. */
function Refused({
  branch,
  conflicts,
  files,
  onClose,
  onHistory,
}: {
  branch: string;
  conflicts: readonly string[];
  /** The branch's files now. */
  files: readonly RepoFile[];
  onClose(): void;
  onHistory(path: string): void;
}) {
  const [first] = conflicts;
  const here = new Set(files.map((file) => file.path));
  const gone = conflicts.filter((path) => !here.has(path));
  const description = !first
    ? `None of this commit's changes are on ${branch} any more.`
    : gone.length
      ? `Newer commits moved or deleted ${named(gone)}.`
      : conflicts.length === 1
        ? `Newer commits changed the same lines in ${first}. To get the old text back, restore an older version from the file's history.`
        : `Newer commits changed the same lines in ${named(conflicts)}. To get the old text back, restore older versions from their history.`;
  return (
    <AlertDialog
      title={first ? "This commit can't be undone" : "Nothing to undo"}
      description={description}
      onClose={onClose}
      actions={
        <>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
          {first && conflicts.length === 1 && !gone.length ? (
            <Button
              type="button"
              variant="prominent"
              onClick={() => onHistory(first)}
            >
              Open history
            </Button>
          ) : null}
        </>
      }
    />
  );
}

export function UndoCommit({
  commit: { hash, subject },
  committing,
  files,
  onHistory,
  onUndone,
  refName,
  reload,
  repository,
}: {
  commit: Readonly<{ hash: string; subject: string }>;
  committing: Committing;
  /** The branch's files now. */
  files: readonly RepoFile[];
  /** Opens the history of the file at `path`. */
  onHistory(path: string): void;
  onUndone(): void;
  /** The branch shown, when it isn't the default one. */
  refName: string | undefined;
  /** Reads the branch again. */
  reload(): void;
  repository: Repository;
}) {
  const [undo, setUndo] = useState<Undo | "reading">();
  const [sentAt, setSentAt] = useState<string | null>();
  const notify = useToastNotification();
  const close = () => setUndo(undefined);
  const commit = useCommit({
    committing,
    onCommitted: onUndone,
    reload,
    repository,
    shown: sentAt !== undefined && committing.at !== sentAt,
  });
  const read = () => {
    setUndo("reading");
    readUndo(repository, { commit: hash, ref: refName }).then(setUndo, () => {
      close();
      notify("Unable to check this commit. Try again.", "error");
    });
  };
  const send = async (choice: CommitChoice) => {
    setSentAt(committing.at);
    const made = await commit.send(choice, { at: committing.at, undo: hash });
    if (made && choice.branch) close();
  };
  return (
    <>
      <Button
        disabled={undo === "reading"}
        loading={undo === "reading"}
        onClick={read}
        size="sm"
        variant="outline-subtle"
      >
        Undo commit
      </Button>
      {!undo || undo === "reading" ? null : undo.files.length ? (
        <CommitDialog
          action="Undo"
          blocked={committing.blocked}
          branch={committing.branch}
          described={false}
          error={commit.error}
          message={`Undo “${subject}”`}
          onClose={close}
          onCommit={(choice) => void send(choice)}
          pending={commit.pending}
          news={committing.news}
          taken={committing.taken}
          title="Undo this commit"
        >
          <ul className={styles.undone}>
            {undo.files.map(({ added, from, path, removed }) => (
              <li className={styles.commitFile} key={path}>
                <SmallFileIcon name={fileName(path)} />
                <span className={styles.truncate}>
                  {from ? (
                    <>
                      {from} <ArrowRightIcon size={12} aria-label="to" />{" "}
                    </>
                  ) : null}
                  {path}
                </span>
                {added === null ||
                removed === null ||
                added + removed === 0 ? null : (
                  <span className={styles.commitStats}>
                    <span data-tone="added">+{added}</span>
                    <span data-tone="removed">−{removed}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </CommitDialog>
      ) : (
        <Refused
          branch={committing.branch}
          conflicts={undo.conflicts}
          files={files}
          onClose={close}
          onHistory={onHistory}
        />
      )}
    </>
  );
}
