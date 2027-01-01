/** The commits that touched the file or folder on screen, beside it: a file's
 * across renames, each opening on what it did to that file. */
import { CutHint } from "../shared/Hint";
import { type ReactNode, useEffect, useState } from "react";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CaretRightIcon,
  EyeIcon,
  FolderSimpleIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { SmallFileIcon } from "../shared/FileIcon";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { CommitPill } from "../shared/PatchView";
import { CodeChanges } from "../shared/documents/CodeChanges";
import styles from "./Files.module.css";
import { type HistoryCommit, readChange, useHistory } from "./history";
import { fileName } from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { timeAgo } from "../shared/time-ago";
import { AuthorAvatar, byDay } from "./RepoParts";

function Note({ alert, children }: { alert?: boolean; children: ReactNode }) {
  return (
    <p
      className={`text-body-sm ${styles.historyNote}`}
      role={alert ? "alert" : "status"}
    >
      {children}
    </p>
  );
}

/** What one commit did to the file, as lines or in words. */
function Change({
  commit: { from, hash },
  path,
  repository: { owner, dtag },
}: {
  commit: HistoryCommit;
  path: string;
  repository: Repository;
}) {
  const [read, setRead] = useState<{ patch: string | null } | "failed">();
  useEffect(() => {
    const controller = new AbortController();
    setRead(undefined);
    readChange(
      { owner, dtag },
      { commit: hash, path, ...(from ? { from } : {}) },
      controller.signal,
    ).then(
      (patch) => setRead({ patch }),
      () => controller.signal.aborted || setRead("failed"),
    );
    return () => controller.abort();
  }, [owner, dtag, hash, path, from]);
  if (!read)
    return (
      <Note>
        <LoadingSpinner />
        Loading…
      </Note>
    );
  if (read === "failed") return <Note alert>Unable to load this change.</Note>;
  const { patch } = read;
  if (patch === null)
    return <Note>There are too many changes to show here.</Note>;
  if (/^@@/m.test(patch))
    return <CodeChanges name={fileName(path)} patch={patch} />;
  return (
    <Note>
      {from
        ? "The file was moved or renamed, and nothing in it changed."
        : /^Binary files/m.test(patch)
          ? "This isn't a text file, so there are no lines to compare."
          : "No lines changed."}
    </Note>
  );
}

export function FileHistory({
  head,
  isFile,
  onClose,
  onCommit,
  onView,
  path,
  pictureOf,
  refName,
  repository,
  viewing,
}: {
  /** The newest commit of the branch or tag on screen. */
  head: string | null | undefined;
  /** A file is on screen, rather than a folder. */
  isFile: boolean;
  onClose(): void;
  onCommit(hash: string): void;
  /** Shows the file as a commit left it; absent while that can't be. */
  onView: ((commit: HistoryCommit) => void) | undefined;
  /** What is on screen, empty for the repository's top. */
  path: string;
  /** A commit author's picture, when it is known. */
  pictureOf(author: string): string | undefined;
  refName: string | undefined;
  repository: Repository;
  /** The commit whose version is on screen. */
  viewing: string | undefined;
}) {
  const history = useHistory(repository, { head, path, ref: refName });
  const [opened, setOpened] = useState<string>();
  const { commits, more } = history;
  return (
    <aside className={styles.history} aria-label="History">
      <header className={styles.historyHead}>
        <h2 className={styles.historyTitle}>History</h2>
        {isFile ? (
          <SmallFileIcon name={fileName(path)} />
        ) : (
          <FolderSimpleIcon size={16} aria-hidden="true" />
        )}
        <CutHint text={path || repository.name}>
          <span className={styles.truncate}>
            {fileName(path) || repository.name}
          </span>
        </CutHint>
        {history.ready ? (
          <span className={styles.historyCount}>
            {commits.length}
            {more ? "+" : ""}{" "}
            {commits.length === 1 && !more ? "commit" : "commits"}
          </span>
        ) : null}
        <span className={styles.historyClose}>
          <IconButton
            aria-label="Close history"
            icon={<XIcon size={16} aria-hidden="true" />}
            onClick={onClose}
            size="sm"
            title="Close"
            variant="ghost"
          />
        </span>
      </header>
      <div className={styles.historyBody}>
        {history.failed && !history.ready ? (
          <div className={styles.note}>
            <Note alert>Unable to load the history.</Note>
            <Button size="sm" onClick={history.retry}>
              Retry
            </Button>
          </div>
        ) : !history.ready ? (
          <div className={styles.note}>
            <Note>
              <LoadingSpinner />
              Loading history…
            </Note>
          </div>
        ) : null}
        {byDay(commits).map(({ day, commits: made }) => (
          <section key={day}>
            <h3 className={styles.rowGroup}>{day}</h3>
            <ul className={styles.rows}>
              {made.map((commit) => {
                const { hash, from, path: at, removed } = commit;
                const open = opened === hash && isFile;
                return (
                  <li
                    data-open={open || undefined}
                    data-viewing={viewing === hash || undefined}
                    key={hash}
                  >
                    <button
                      aria-expanded={isFile ? open : undefined}
                      className={styles.row}
                      onClick={() =>
                        isFile
                          ? setOpened(open ? undefined : hash)
                          : onCommit(hash)
                      }
                      type="button"
                    >
                      {!isFile ? null : open ? (
                        <CaretDownIcon size={14} aria-hidden="true" />
                      ) : (
                        <CaretRightIcon size={14} aria-hidden="true" />
                      )}
                      <AuthorAvatar
                        name={commit.author}
                        picture={pictureOf(commit.author)}
                      />
                      <span className={styles.rowMain}>
                        <span
                          className={`${styles.rowTitle} ${styles.truncate}`}
                        >
                          {commit.subject}
                        </span>
                        <span
                          className={`${styles.rowNote} ${styles.truncate}`}
                        >
                          {commit.author} committed {timeAgo(commit.date)}
                        </span>
                        {from ? (
                          <span className={styles.historyMoved}>
                            {from}
                            <ArrowRightIcon size={12} aria-label="to" />
                            {at}
                          </span>
                        ) : null}
                      </span>
                      <CommitPill hash={hash} />
                    </button>
                    {open && at ? (
                      <div className={styles.historyChange}>
                        <Change
                          commit={commit}
                          path={at}
                          repository={repository}
                        />
                        <div className={styles.historyActions}>
                          {onView && !removed ? (
                            <Button
                              size="sm"
                              variant="outline-subtle"
                              onClick={() => onView(commit)}
                            >
                              <EyeIcon size={14} aria-hidden="true" /> View this
                              version
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline-subtle"
                            onClick={() => onCommit(hash)}
                          >
                            Whole commit
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <OlderCommits history={history} />
      </div>
    </aside>
  );
}

/** The next page of a list of commits, asked for at its end. */
export function OlderCommits({
  history: { failed, loading, more, older, ready },
}: {
  history: ReturnType<typeof useHistory>;
}) {
  if (!ready || !more) return null;
  return (
    <div className={styles.olderCommits}>
      {failed ? <Note alert>Unable to load the older commits.</Note> : null}
      <Button
        disabled={loading}
        loading={loading}
        onClick={older}
        size="sm"
        variant="outline-subtle"
      >
        Show older commits
      </Button>
    </div>
  );
}
