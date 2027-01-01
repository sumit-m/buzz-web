/** A Folder's text file in the editor, changed or new. Save writes the file:
 * a Folder has no commits and keeps no older version, so a file someone else
 * changed meanwhile is never written over unasked. */
import { type ReactNode, useState } from "react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { Button } from "../../src/shared/design-system/ui/Button";
import { AlertDialog } from "../../src/shared/design-system/ui/AlertDialog";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { EditorPage, useDraft } from "./EditorPage";
import { freeName, itemUrl, uploadFile } from "../shared/file-server/folders";
import { failureText, fileName, folderOf } from "../shared/file-server/paths";
import { folderFilesBeside } from "./shown-file";

const fingerprint = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));

export default function EditFolderFile({
  crumbs,
  folder,
  icon,
  into,
  onClose,
  onSaved,
  path,
  problemWith,
  taken,
}: {
  crumbs: ReactNode;
  /** The Folder's name. */
  folder: string;
  icon: ReactNode;
  /** Where a new file goes in it: `docs/`, or empty for the top. */
  into: string;
  onClose(): void;
  /** The file at `path` is written; `leave` when the editor is done with it. */
  onSaved(path: string, leave: boolean): void;
  /** The file's path; absent for a new one. */
  path: string | undefined;
  problemWith(name: string): string | undefined;
  /** The names beside the file. */
  taken: ReadonlySet<string>;
}) {
  const draft = useDraft({
    folder: into,
    path,
    problemWith,
    source:
      path === undefined ? undefined : itemUrl(folder, path, "text/plain"),
  });
  /** A save under way, and whether the editor closes after it. */
  const [saving, setSaving] = useState<"stay" | "leave">();
  const [saved, setSaved] = useState(false);
  /** Someone changed the file: whether to leave once it is dealt with. */
  const [clash, setClash] = useState<{ leave: boolean }>();
  const notify = useToastNotification();
  const write = async (
    to: string,
    leave: boolean,
    how: { was: string } | { replace: true } | { create: true },
  ) => {
    const text = draft.text ?? "";
    setSaving(leave ? "leave" : "stay");
    setClash(undefined);
    try {
      await uploadFile(
        folder,
        folderOf(to),
        new Blob([text]),
        fileName(to),
        how,
      );
    } catch (failure) {
      if ((failure as { changed?: boolean }).changed) setClash({ leave });
      else notify(`Unable to save: ${failureText(failure)}`, "error");
      setSaving(undefined);
      return;
    }
    if (!leave) {
      draft.saved(text);
      setSaved(true);
      setSaving(undefined);
    }
    onSaved(to, leave);
  };
  const save = (leave: boolean) =>
    void write(
      draft.path,
      leave || draft.isNew,
      draft.isNew
        ? { create: true }
        : { was: fingerprint(draft.original ?? "") },
    );
  const copy = `${folderOf(draft.path)}${freeName(draft.name, taken)}`;
  return (
    <EditorPage
      action={saved && !draft.changed ? "Saved" : "Save"}
      beside={folderFilesBeside(folder, draft.path)}
      crumbs={crumbs}
      draft={draft}
      icon={icon}
      namedTop
      onAction={() => save(true)}
      onClose={onClose}
      onKeys={() => save(false)}
      pending={saving !== undefined}
      settled={saving === "leave"}
      unsaved="saved"
    >
      {clash ? (
        <AlertDialog
          title={`${draft.name} has changed`}
          description="It was changed, moved or deleted after you opened it. If you replace it, the other version is lost."
          onClose={() => setClash(undefined)}
          actions={
            <>
              <Button
                type="button"
                onClick={() => void write(copy, true, { create: true })}
              >
                Save a copy
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() =>
                  void write(draft.path, clash.leave, { replace: true })
                }
              >
                Replace
              </Button>
            </>
          }
        />
      ) : null}
    </EditorPage>
  );
}
