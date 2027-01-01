/** A Folder's file or subfolder deleted for good, as the member saw it: what
 * changed since is not deleted before they say so again. */
import { useEffect, useState } from "react";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Dialog } from "../../src/shared/design-system/ui/Dialog";
import { deletionRefused } from "./deletion";
import { TrashIcon } from "../../src/shared/design-system/icons/index";
import styles from "./Files.module.css";
import { DialogTitle } from "./RepoParts";
import {
  countItems,
  deleteItem,
  type FolderItem,
  versionOf,
} from "../shared/file-server/folders";
import { type Entry, failureText } from "../shared/file-server/paths";

export function DeleteFolderItem({
  entry,
  folder,
  item,
  onChanged,
  onClose,
  onDeleted,
}: {
  entry: Entry;
  /** The Folder's name. */
  folder: string;
  /** The entry as the listing has it. */
  item: FolderItem | undefined;
  /** The listing is out of date. */
  onChanged(): void;
  onClose(): void;
  onDeleted(): void;
}) {
  const directory = entry.type === "directory";
  const path = entry.path.replace(/\/$/, "");
  const [files, setFiles] = useState<number>();
  /** What Delete is about: the file listed, or the folder as counted here. */
  const [seen, setSeen] = useState(
    directory || !item ? undefined : versionOf(item),
  );
  const [counted, setCounted] = useState(!directory);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [gone, setGone] = useState(false);
  const count = async () => {
    const now = await countItems(folder, path);
    setFiles(now.files);
    setSeen(now.version);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: counted once, as the dialog opens
  useEffect(() => {
    if (directory)
      void count()
        .catch(() => {})
        .finally(() => setCounted(true));
  }, []);
  const remove = async () => {
    setPending(true);
    setError(undefined);
    try {
      await deleteItem(folder, path, seen);
      onDeleted();
      return;
    } catch (failure) {
      const why = failure as Error & { changed?: boolean; status?: number };
      if (why.changed) {
        setError(deletionRefused(entry.name));
        await count().catch(() => {});
        onChanged();
      } else if (why.status === 404) {
        setGone(true);
        setError(`${entry.name} no longer exists.`);
        onChanged();
      } else setError(failureText(failure));
    }
    setPending(false);
  };
  const inside =
    files === undefined
      ? "everything inside it"
      : files === 1
        ? "the 1 file inside it"
        : `all ${files} files inside it`;
  return (
    <Dialog
      size="compact"
      open
      dismissOnOutsideClick
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={
        <DialogTitle icon={<TrashIcon size={18} aria-hidden="true" />}>
          {directory ? "Delete folder?" : "Delete file?"}
        </DialogTitle>
      }
      description={
        directory
          ? `Are you sure you want to delete ${entry.name}? ${files === 0 ? "The folder" : `The folder and ${inside}`} will be permanently erased. They can only be restored from a backup if one exists.`
          : `Are you sure you want to delete ${entry.name}? It will be permanently erased. It can only be restored from a backup if one exists.`
      }
      actions={
        <>
          <Button type="button" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="prominent"
            data-zerox-confirm=""
            loading={pending}
            disabled={pending || gone || !counted}
            onClick={() => void remove()}
          >
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </>
      }
    >
      {error ? (
        <p
          className={`text-body ${styles.error} ${styles.deleteError}`}
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
