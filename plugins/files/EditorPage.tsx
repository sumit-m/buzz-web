/** A text file in the editor, in the file's place, for a repository and a
 * Folder alike: its text, the text as the file's own view draws it, and what
 * changed. A new file is named in the path row. */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { createPatch, FILE_HEADERS_ONLY } from "diff";
import {
  EyeIcon,
  FileDiffIcon,
  PencilSimpleIcon,
} from "../../src/shared/design-system/icons/index";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Input } from "../../src/shared/design-system/ui/Input";
import { LoadingSpinner } from "../shared/LoadingSpinner";
import { SegmentedToggle } from "../shared/SegmentedToggle";
import { useUnsavedWork } from "../shared/unsaved";
import { CodeChanges } from "../viewer/CodeChanges";
import { CodeEditor, useEditHistory } from "../viewer/CodeEditor";
import { languageFor } from "../viewer/code";
import { RENDERED_LABEL } from "../viewer/DocumentView";
import { readEditable, textView } from "../viewer/document";
import type { FilesBeside } from "../viewer/page-files";
import { TextPreview } from "./FileContent";
import styles from "./Files.module.css";
import { fileName } from "./paths";
import { SectionHeader } from "./RepoParts";

/** A file being edited, or a new one being named and written. */
export function useDraft({
  folder,
  path: existing,
  problemWith,
  source,
}: {
  /** Where a new file goes: `docs/`, or empty for the top. */
  folder: string;
  /** The file's path; absent for a new one. */
  path: string | undefined;
  /** What keeps a new file from being called `name`, if anything. */
  problemWith(name: string): string | null | undefined;
  /** Where the file's text is read from. */
  source: string | undefined;
}) {
  const [typed, setTyped] = useState("");
  const wanted = typed.trim();
  const path = existing ?? `${folder}${wanted}`;
  const [read, setRead] = useState<
    { text: string | null } | { failed: true } | undefined
  >(source === undefined ? { text: "" } : undefined);
  const [edited, setEdited] = useState<string>();
  useEffect(() => {
    if (source === undefined) return;
    const controller = new AbortController();
    readEditable(source, controller.signal).then(
      (text) => setRead({ text }),
      () => controller.signal.aborted || setRead({ failed: true }),
    );
    return () => controller.abort();
  }, [source]);
  const original = read && "text" in read ? read.text : null;
  const text = edited ?? original;
  // A folder typed so far, with its file still to come.
  const unfinished = !wanted || wanted.endsWith("/");
  const problem = existing || unfinished ? undefined : problemWith(wanted);
  const changed = text !== original || wanted !== "";
  return {
    /** Something would be lost by leaving. */
    changed,
    folder,
    isNew: existing === undefined,
    name: fileName(path),
    /** The text as it was opened, or as it was last saved. */
    original,
    path,
    problem,
    read,
    /** It can be saved. */
    ready: text !== null && (existing ? changed : !unfinished && !problem),
    /** The text on screen is what is saved now. */
    saved: (now: string) => setRead({ text: now }),
    setText: setEdited,
    setTyped,
    text,
    typed,
  };
}

export type Draft = ReturnType<typeof useDraft>;

const DIFF_MS = 2_000;

/** What changed in `draft` as a patch, made while it is `wanted`; undefined
 * too when there is too much of it. */
export function useDraftPatch(
  { original, path, text }: Draft,
  wanted: boolean,
) {
  return useMemo(() => {
    if (original === null || text === null || !wanted) return undefined;
    return createPatch(path, original, text, undefined, undefined, {
      context: 3,
      timeout: DIFF_MS,
      headerOptions: FILE_HEADERS_ONLY,
    });
  }, [wanted, path, original, text]);
}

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

export function EditorPage({
  action,
  beside,
  children,
  crumbs,
  draft,
  icon,
  namedTop = false,
  onAction,
  onClose,
  onKeys = onAction,
  pending,
  settled = false,
  unsaved,
}: {
  /** What the button does. */
  action: string;
  /** The files the text may name, for its preview. */
  beside: FilesBeside;
  /** Dialogs of the page's own. */
  children?: ReactNode;
  crumbs: ReactNode;
  draft: Draft;
  icon?: ReactNode;
  /** The path starts with a name rather than a slash. */
  namedTop?: boolean;
  onAction(): void;
  onClose(): void;
  /** Ctrl+S, when it does something else than the button. */
  onKeys?: () => void;
  pending: boolean;
  /** Kept, or about to be: the text takes no more changes, and leaving loses
   * nothing. */
  settled?: boolean;
  /** What unsaved changes are not: "committed". */
  unsaved: string;
}) {
  const { changed, folder, isNew, name, path, problem, read, ready, text } =
    draft;
  const kind = textView(name);
  const [picked, setView] = useState<View>("edit");
  const views: readonly View[] = [
    "edit",
    ...(RENDERED_LABEL[kind] ? (["preview"] as const) : []),
    ...(isNew ? [] : (["changes"] as const)),
  ];
  const view = views.includes(picked) ? picked : "edit";
  const history = useEditHistory(languageFor(name));
  const patch = useDraftPatch(draft, view === "changes");
  const { dialog, leaving } = useUnsavedWork(
    changed && !settled,
    `Your changes to ${name || "the new file"} are not ${unsaved}.`,
  );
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
          if (ready && !pending) onKeys();
        }
      }}
    >
      <SectionHeader
        icon={icon}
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
              disabled={!ready || pending}
              onClick={onAction}
            >
              {action}
            </Button>
          </>
        }
      >
        {crumbs}
        {isNew ? (
          <span className={styles.newFile}>
            {folder || namedTop ? (
              <span className={styles.subtle}>/</span>
            ) : null}
            <Input
              aria-label="File name"
              aria-invalid={problem ? true : undefined}
              autoFocus
              controlSize="sm"
              disabled={pending}
              onChange={(event) => draft.setTyped(event.target.value)}
              placeholder="notes.md or docs/notes.md"
              value={draft.typed}
            />
            {problem ? (
              <span className={styles.error} role="alert">
                {problem}
              </span>
            ) : null}
          </span>
        ) : null}
      </SectionHeader>
      <div className={styles.editBody} inert={settled}>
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
            focus={!isNew}
            history={history}
            key={history}
            name={name}
            onChange={draft.setText}
            text={text}
          />
        ) : view === "preview" ? (
          <TextPreview beside={beside} kind={kind} name={name} text={text} />
        ) : !changed ? (
          <p className="text-body">No changes yet.</p>
        ) : patch === undefined ? (
          <p className="text-body">There are too many changes to show here.</p>
        ) : (
          <CodeChanges name={fileName(path)} patch={patch} />
        )}
      </div>
      {children}
      {dialog}
    </div>
  );
}
