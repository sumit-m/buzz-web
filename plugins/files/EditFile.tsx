/** A repository's text file in the editor, in the file's place: its text, the
 * text as the file's own view draws it, and what changed, then one commit. */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { createPatch, FILE_HEADERS_ONLY } from "diff";
import { parsePatch } from "../../src/bundled/diffs/parse";
import {
  EyeIcon,
  FileDiffIcon,
  PencilSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Input } from "../../src/shared/design-system/ui/Input";
import { SmallFileIcon } from "../shared/FileIcon";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { patchStats } from "../shared/PatchView";
import { SegmentedToggle } from "../shared/SegmentedToggle";
import { useUnsavedWork } from "../shared/unsaved";
import { CodeChanges } from "../viewer/CodeChanges";
import { CodeEditor, useEditHistory } from "../viewer/CodeEditor";
import { readEditable, textView } from "../viewer/document";
import { RENDERED_LABEL } from "../viewer/DocumentView";
import { languageFor } from "../viewer/code";
import { blobUrl } from "./client";
import { type CommitChoice, CommitDialog } from "./CommitDialog";
import { TextPreview } from "./FileContent";
import styles from "./Files.module.css";
import { fileName, newFileProblem, type RepoFile } from "./paths";
import type { Repository } from "./relocate";
import { SectionHeader } from "./RepoParts";
import { repositoryFilesBeside } from "./shown-file";
import { type Committing, useCommit } from "./useCommit";

/** A file as it was opened in commit `at`, or a new one for `folder`. */
export type OpenedFile = Readonly<
  { committing: Committing } & ({ file: RepoFile } | { folder: string })
>;

type View = "edit" | "preview" | "changes";

const VIEWS = {
  edit: {
    icon: <PencilSimpleIcon size={16} aria-hidden="true" />,
    label: "Edit",
    value: "edit",
  },
  preview: {
    icon: <EyeIcon size={16} aria-hidden="true" />,
    label: "Preview",
    value: "preview",
  },
  changes: {
    icon: <FileDiffIcon size={16} aria-hidden="true" />,
    label: "Changes",
    value: "changes",
  },
} as const;

const DIFF_MS = 2_000;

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
  const [typed, setTyped] = useState("");
  const path = file?.path ?? `${folder}${typed.trim()}`;
  const name = fileName(path);
  const kind = textView(name);
  const source = file ? blobUrl(repository, file, "text/plain") : undefined;
  const [read, setRead] = useState<
    { text: string | null } | { failed: true } | undefined
  >(source ? undefined : { text: "" });
  const [draft, setDraft] = useState<string>();
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    readEditable(source, controller.signal).then(
      (text) => setRead({ text }),
      () => controller.signal.aborted || setRead({ failed: true }),
    );
    return () => controller.abort();
  }, [source]);
  const original = read && "text" in read ? read.text : null;
  const text = draft ?? original;
  const problem =
    file || !typed.trim()
      ? undefined
      : newFileProblem(files, folder, typed.trim());
  const changed = text !== original || typed.trim() !== "";
  const ready = file ? changed : typed.trim() !== "" && !problem;
  const [picked, setView] = useState<View>("edit");
  const views: readonly View[] = [
    "edit",
    ...(RENDERED_LABEL[kind] ? (["preview"] as const) : []),
    ...(file ? (["changes"] as const) : []),
  ];
  const view = views.includes(picked) ? picked : "edit";
  const [asking, setAsking] = useState(false);
  const history = useEditHistory(languageFor(name));
  const now = files.find((candidate) => candidate.path === path)?.hash;
  const commit = useCommit({
    committing,
    onCommitted: file ? onClose : () => onCreated(path),
    reload,
    repository,
    shown: now !== file?.hash,
  });
  const { dialog, leaving } = useUnsavedWork(
    changed && !commit.made,
    `Your changes to ${name || "the new file"} are not committed.`,
  );
  const { branch } = committing;

  const patch = useMemo(() => {
    if (original === null || text === null || !(asking || view === "changes"))
      return undefined;
    return createPatch(path, original, text, undefined, undefined, {
      context: 3,
      timeout: DIFF_MS,
      headerOptions: FILE_HEADERS_ONLY,
    });
  }, [asking, view, path, original, text]);
  const stats = useMemo(
    () => (patch ? patchStats(parsePatch(patch) ?? []) : undefined),
    [patch],
  );

  const send = (choice: CommitChoice) =>
    commit.send(choice, {
      at: opened.committing.at,
      changes: [
        {
          path,
          was: file?.hash ?? null,
          content: new Blob([text ?? ""]),
        },
      ],
    });

  const ask = () => ready && setAsking(true);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Ctrl+S from anywhere in the editor
    <div
      className={styles.editing}
      data-testid="files-edit"
      onKeyDown={(event) => {
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          event.key.toLowerCase() === "s"
        ) {
          event.preventDefault();
          ask();
        }
      }}
    >
      <SectionHeader
        plain
        trailing={
          <>
            {text === null || views.length < 2 ? null : (
              <SegmentedToggle<View>
                label="View"
                onChange={setView}
                options={views.map((value) => VIEWS[value])}
                value={view}
              />
            )}
            <Button size="sm" type="button" onClick={() => leaving(onClose)}>
              Cancel
            </Button>
            <Button
              size="sm"
              type="button"
              variant="prominent"
              disabled={!ready}
              onClick={ask}
            >
              Commit changes
            </Button>
          </>
        }
      >
        {crumbs}
        {file ? null : (
          <span className={styles.newFile}>
            {folder ? <span className={styles.subtle}>/</span> : null}
            <Input
              aria-label="File name"
              aria-invalid={problem ? true : undefined}
              autoFocus
              controlSize="sm"
              disabled={commit.pending}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="notes.md or docs/notes.md"
              value={typed}
            />
            {problem ? (
              <span className={styles.error} role="alert">
                {problem}
              </span>
            ) : null}
          </span>
        )}
      </SectionHeader>
      <div className={styles.editBody}>
        {text === null ? (
          <p className="text-body" role={read ? "alert" : "status"}>
            {!read ? (
              <>
                <LoadingSpinner />
                Loading…
              </>
            ) : "failed" in read ? (
              "The file could not be read."
            ) : (
              "This file isn't UTF-8 text, so it can't be edited here."
            )}
          </p>
        ) : view === "edit" ? (
          // A new file's name decides its colours, so another type starts the
          // editor again with the text so far.
          <CodeEditor
            focus={file !== undefined}
            history={history}
            key={history}
            name={name}
            onChange={setDraft}
            text={text}
          />
        ) : view === "preview" ? (
          <TextPreview
            beside={repositoryFilesBeside(repository, files, path)}
            kind={kind}
            name={name}
            text={text}
          />
        ) : !changed ? (
          <p className="text-body">No changes yet.</p>
        ) : patch === undefined ? (
          <p className="text-body">There are too many changes to show here.</p>
        ) : (
          <CodeChanges name={name} patch={patch} />
        )}
      </div>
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
          onCommit={(choice) => void send(choice)}
          pending={commit.pending}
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
      {dialog}
    </div>
  );
}
