/** What a Folder and a repository show alike while files are added: where they
 * can be dropped, and the card that counts them up. */
import { CutHint } from "../shared/Hint";
import { type ReactNode, useState } from "react";
import { CloudUploadIcon } from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Meter } from "../../src/shared/design-system/ui/Meter";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { formatSize } from "../shared/file-server/paths";
import styles from "./Files.module.css";

/** The file under way and the batch so far. */
export type Progress = {
  index: number;
  count: number;
  name: string;
  size: number;
  sent: number;
  done: number;
  total: number;
};

export function UploadCard({
  onCancel,
  progress,
  title = `Uploading ${progress.index} of ${progress.count}`,
}: {
  /** Absent once it is too late to. */
  onCancel?: (() => void) | undefined;
  progress: Progress;
  title?: string | undefined;
}) {
  return (
    <section aria-label="Uploads" className={styles.uploadCard}>
      <div className={styles.uploadHead}>
        <CloudUploadIcon
          aria-hidden="true"
          className={styles.uploadPulse}
          size={20}
        />
        <span className={`text-body-strong ${styles.uploadTitle}`}>
          {title}
        </span>
        {onCancel ? (
          <Button size="sm" variant="outline-subtle" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
      <Meter
        label={title}
        max={Math.max(progress.total, 1)}
        value={progress.done}
        valueText={`${formatSize(progress.done)} of ${formatSize(progress.total)}`}
      />
      <div className={`text-caption ${styles.uploadFile}`}>
        <CutHint text={progress.name}>
          <span className={styles.uploadName}>{progress.name}</span>
        </CutHint>
        {progress.count > 1 ? (
          <span className={styles.uploadSize}>
            {formatSize(progress.sent)} of {formatSize(progress.size)}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** A listing that takes dropped files, when `onFiles` is given. */
export function FileDrop({
  children,
  into,
  onFiles,
}: {
  children: ReactNode;
  /** Where they go, for the hint. */
  into: string;
  onFiles: ((files: File[]) => void) | undefined;
}) {
  const [dropping, setDropping] = useState(false);
  const notify = useToastNotification();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target for files, with Upload as its button
    <div
      className={styles.filesBody}
      data-dropping={dropping || undefined}
      onDragOver={(event) => {
        if (!onFiles || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDropping(false);
      }}
      onDrop={(event) => {
        if (!onFiles || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropping(false);
        const items = [...event.dataTransfer.items].filter(
          (item) => item.kind === "file",
        );
        const files = items.flatMap((item) =>
          item.webkitGetAsEntry()?.isDirectory ? [] : (item.getAsFile() ?? []),
        );
        if (files.length < items.length)
          notify(
            "Folders can't be dropped here. Drop the files inside instead.",
            "info",
          );
        if (files.length) onFiles(files);
      }}
    >
      {dropping ? (
        <p className={styles.dropHint}>
          <CloudUploadIcon size={16} aria-hidden="true" /> Drop files to upload
          them into {into}
        </p>
      ) : null}
      {children}
    </div>
  );
}
