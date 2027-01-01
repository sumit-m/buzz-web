/** A repository's text file in the editor, changed or new, then one commit. */
import { type ReactNode, useMemo, useState } from "react";
import { parsePatch } from "../../src/bundled/diffs/parse";
import { SmallFileIcon } from "../shared/FileIcon";
import { patchStats } from "../shared/PatchView";
import { blobUrl } from "../shared/file-server/client";
import { GitCommitIcon } from "../../src/shared/design-system/icons/index";
import { CommitDialog } from "./CommitDialog";
import { EditorPage, useDraft, useDraftPatch } from "./EditorPage";
import styles from "./Files.module.css";
import { newFileProblem, type RepoFile } from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { repositoryFilesBeside } from "./shown-file";
import { type Committing, useCommit } from "./useCommit";

/** A file as it was opened in commit `at`, or a new one for `folder`. */
export type OpenedFile = Readonly<
  { committing: Committing } & ({ file: RepoFile } | { folder: string })
>;

export default function EditFile({
  committing,
  crumbs,
  files,
  onClose,
  onCreated,
  opened,
  reload,
  repository,
}: {
  committing: Committing;
  crumbs: ReactNode;
  /** The branch's files now, which a push may have changed. */
  files: readonly RepoFile[];
  onClose(): void;
  onCreated(path: string): void;
  opened: OpenedFile;
  /** Reads the branch again. */
  reload(): void;
  repository: Repository;
}) {
  const file = "file" in opened ? opened.file : undefined;
  const folder = "file" in opened ? "" : opened.folder;
  const draft = useDraft({
    folder,
    path: file?.path,
    problemWith: (name) => newFileProblem(files, folder, name),
    source: file && blobUrl(repository, file, "text/plain"),
  });
  const { name, path, text } = draft;
  const [asking, setAsking] = useState(false);
  const patch = useDraftPatch(draft, asking);
  const stats = useMemo(
    () => (patch ? patchStats(parsePatch(patch) ?? []) : undefined),
    [patch],
  );
  const now = files.find((candidate) => candidate.path === path)?.hash;
  const commit = useCommit({
    committing,
    onCommitted: file ? onClose : () => onCreated(path),
    reload,
    repository,
    shown: now !== file?.hash,
  });
  const { branch } = committing;
  return (
    <EditorPage
      action="Commit changes"
      beside={repositoryFilesBeside(repository, files, path)}
      crumbs={crumbs}
      draft={draft}
      onAction={() => setAsking(true)}
      onClose={onClose}
      pending={commit.pending}
      settled={commit.made}
      unsaved="committed"
    >
      {asking ? (
        <CommitDialog
          blocked={
            !commit.made && (commit.changed || now !== file?.hash)
              ? file
                ? `${name} changed on ${branch} since you opened it.`
                : `${name} already exists on ${branch}.`
              : committing.blocked
          }
          branch={branch}
          error={commit.error}
          first={opened.committing.at === null}
          message={`${file ? "Update" : "Add"} ${name}`}
          onClose={() => setAsking(false)}
          onCommit={(choice) =>
            void commit.send(choice, {
              at: opened.committing.at,
              changes: [
                {
                  path,
                  was: file?.hash ?? null,
                  content: new Blob([text ?? ""]),
                },
              ],
            })
          }
          pending={commit.pending}
          icon={<GitCommitIcon size={18} aria-hidden="true" />}
          news={committing.news}
          taken={committing.taken}
          title="Commit changes"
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
        </CommitDialog>
      ) : null}
    </EditorPage>
  );
}
