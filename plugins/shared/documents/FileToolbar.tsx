/** What a page shows around a file: the row of controls above it, and what
 * stands in its place when it can't be shown. */
import { createContext, type ReactNode, useContext } from "react";
import { createPortal } from "react-dom";
import { formatFileSize } from "../../../src/features/messages/FileAttachment";
import {
  DownloadIcon,
  FileUnknownIcon,
} from "../../../src/shared/design-system/icons/index";
import { EmptyState } from "../../../src/shared/design-system/ui/EmptyState";
import { Hint } from "../Hint";
import { saveFile } from "../save-file";
import styles from "./Viewer.module.css";

/** Where a page wants file toolbars drawn instead of above the file: the
 * right end of its path row. */
export const ToolbarSlot = createContext<HTMLElement | null>(null);

const DOWNLOAD_INSTEAD =
  "Download the file to open it with a compatible application on your device.";

function NotShown({ title, reason }: { title: string; reason: string }) {
  return (
    <div className={styles.unsupported} role="note">
      <EmptyState
        frame="none"
        icon={<FileUnknownIcon size={24} aria-hidden="true" />}
        title={title}
        description={`${reason} ${DOWNLOAD_INSTEAD}`}
      />
    </div>
  );
}

/** A file in a format the viewers can't show, pointing to its download. */
export function UnsupportedFile() {
  return (
    <NotShown
      title="Unable to display file"
      reason="This file is in an unsupported format and cannot be viewed here."
    />
  );
}

/** A text file past the viewers' limit, pointing to its download. */
export function FileTooLarge({ limit }: { limit: number }) {
  return (
    <NotShown
      title="File too large to view"
      reason={`Files over ${formatFileSize(limit)} cannot be viewed here.`}
    />
  );
}

/** What a page can do with the file on screen, after its view controls in the
 * row above it. */
export const FileActions = createContext<ReactNode>(null);

/** The row above a file: its view controls, then a download icon at the
 * right; in the page's `ToolbarSlot` when it has one. Nothing when it has
 * neither controls nor a download. */
export function FileToolbar({
  children,
  download,
  name,
  view,
}: {
  children?: ReactNode;
  download?: string | undefined;
  name: string;
  /** How the file is shown. */
  view?: ReactNode;
}) {
  const slot = useContext(ToolbarSlot);
  const actions = useContext(FileActions);
  if (!view && !actions && !children && !download) return null;
  const bar = (
    <div className={styles.toolbar}>
      {view}
      {actions}
      {children}
      {download ? (
        <Hint text={`Download ${name}`}>
          <a
            aria-label={`Download ${name}`}
            className={styles.download}
            download={name}
            href={download}
            onClick={(event) => {
              event.preventDefault();
              void saveFile(download, name);
            }}
          >
            <DownloadIcon size={16} aria-hidden="true" />
          </a>
        </Hint>
      ) : null}
    </div>
  );
  return slot ? createPortal(bar, slot) : bar;
}
