/** Files added to a repository from the member's device: listed in the commit
 * dialog first, then sent as one commit under the card a Folder shows. */
import { CutHint, Hint } from "../shared/Hint";
import { useRef, useState } from "react";
import {
  CloudUploadIcon,
  XIcon,
} from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { SmallFileIcon } from "../shared/FileIcon";
import { cancelCommit, commitProgress } from "../shared/file-server/client";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import styles from "./Files.module.css";
import {
  fileName,
  formatSize,
  isHidden,
  type RepoFile,
} from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { type Progress, UploadCard } from "./Uploading";
import { uploadMessage } from "./upload-message";
import { type Committing, useCommit } from "./useCommit";

/** The most one commit takes, as the server's own limit
 * (`BUZZ_FILES_MAX_SAVE_MB`). */
const MAX_BYTES = 256 * 1024 * 1024;
const PROGRESS_MS = 700;

/** Which file `done` bytes into the batch is. */
function progressAt(files: readonly File[], done: number): Progress {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let before = 0;
  let index = 0;
  while (
    index < files.length - 1 &&
    done >= before + (files[index]?.size ?? 0)
  ) {
    before += files[index]?.size ?? 0;
    index++;
  }
  const size = files[index]?.size ?? 0;
  return {
    index: index + 1,
    count: files.length,
    name: files[index]?.name ?? "",
    size,
    sent: Math.min(done - before, size),
    done: Math.min(done, total),
    total,
  };
}

export function UploadFiles({
  committing,
  files,
  folder,
  onClose,
  picked,
  reload,
  repository,
}: {
  committing: Committing | undefined;
  /** The files of the branch on screen. */
  files: readonly RepoFile[];
  /** Where they go: `docs/`, or empty for the top. */
  folder: string;
  onClose(): void;
  picked: { committing: Committing; files: readonly File[] };
  reload(): void;
  repository: Repository;
}) {
  // The branch they were picked for, as last read, whichever is on screen now.
  const target = useRef({ committing: picked.committing, files });
  if (committing?.branch === target.current.committing.branch)
    target.current = { committing, files };
  const { committing: to, files: there } = target.current;
  const [kept, setKept] = useState(picked.files);
  const [asking, setAsking] = useState(true);
  const [sent, setSent] = useState(0);
  const [sending, setSending] =
    useState<readonly { path: string; was: string | null }[]>();
  const upload = useRef({ job: "", cancelled: false });
  const notify = useToastNotification();
  const hashOf = (path: string) =>
    there.find((file) => file.path === path)?.hash ?? null;
  const commit = useCommit({
    committing: to,
    onCommitted: onClose,
    reload,
    repository,
    shown: sending?.every(({ path, was }) => hashOf(path) !== was) ?? false,
  });
  const rows = kept.map((file) => {
    const path = `${folder}${file.name}`;
    return { file, path, was: hashOf(path) };
  });
  const total = kept.reduce((sum, file) => sum + file.size, 0);
  const send = async (choice: CommitChoice) => {
    const job = crypto.randomUUID();
    upload.current = { job, cancelled: false };
    setSent(0);
    setSending(rows);
    setAsking(false);
    const poll = setInterval(() => {
      commitProgress(job).then(
        (bytes) => bytes !== null && setSent(bytes),
        () => {},
      );
    }, PROGRESS_MS);
    const made = await commit.send(choice, {
      at: to.at,
      changes: rows.map(({ file, path, was }) => ({
        path,
        was,
        content: file,
      })),
      job,
    });
    clearInterval(poll);
    if (made) {
      if (choice.branch) onClose();
    } else if (upload.current.cancelled) {
      notify("Upload cancelled. Nothing was committed.", "info");
      onClose();
    } else setAsking(true);
  };
  const cancel = () => {
    upload.current.cancelled = true;
    void cancelCommit(upload.current.job).catch(() => {});
  };
  const arrived = sent >= total || commit.made;
  const what =
    kept.length === 1 ? (kept[0]?.name ?? "") : `${kept.length} files`;
  return (
    <>
      <CommitDialog
        blocked={to.blocked}
        branch={to.branch}
        error={
          commit.changed
            ? `Some of these files changed on ${to.branch}. Check the list, then commit again.`
            : total > MAX_BYTES
              ? `A commit can hold up to ${formatSize(MAX_BYTES)}. Remove some files.`
              : commit.error
        }
        first={to.at === null}
        message={uploadMessage(
          rows.map(({ file, was }) => ({
            name: file.name,
            replaces: was !== null,
          })),
        )}
        onClose={onClose}
        onCommit={(choice) => void send(choice)}
        open={asking}
        pending={commit.pending}
        ready={total <= MAX_BYTES}
        icon={<CloudUploadIcon size={18} aria-hidden="true" />}
        news={to.news}
        taken={to.taken}
        title={`Upload ${what}${folder ? ` into ${fileName(folder.slice(0, -1))}` : ""}`}
      >
        <ul className={styles.picked}>
          {rows.map(({ file, path, was }) => (
            <li className={styles.pickedRow} key={path}>
              <SmallFileIcon name={file.name} />
              <CutHint text={file.name}>
                <span className={styles.truncate}>{file.name}</span>
              </CutHint>
              <span className={styles.pickedSize}>
                {was !== null ? (
                  <span className={styles.chip}>Replaces</span>
                ) : isHidden(file.name) ? (
                  <Hint text="Files doesn't list names starting with a dot.">
                    <span className={styles.chip}>Hidden</span>
                  </Hint>
                ) : null}
                {formatSize(file.size)}
              </span>
              {kept.length > 1 ? (
                <IconButton
                  aria-label={`Remove ${file.name}`}
                  icon={<XIcon size={14} aria-hidden="true" />}
                  onClick={() =>
                    setKept((was) => was.filter((one) => one !== file))
                  }
                  size="compact"
                  title="Remove"
                  variant="ghost"
                />
              ) : null}
            </li>
          ))}
        </ul>
      </CommitDialog>
      {!asking && commit.pending ? (
        <UploadCard
          onCancel={arrived ? undefined : cancel}
          progress={progressAt(kept, commit.made ? total : sent)}
          title={arrived ? "Committing" : undefined}
        />
      ) : null}
    </>
  );
}
