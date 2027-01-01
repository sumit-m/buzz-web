/**
 * What a repository's Files tab, an archive and a Folder show alike: the
 * sort and view controls, the path as crumbs, the item count, and a
 * folder's items as tiles or details. A repository and an archive also share
 * how their flat file list becomes the folder in view.
 */
import type { FileCommits, FileDates } from "../shared/file-server/client";
import { type ReactNode, useMemo, useState } from "react";
import {
  type Entry,
  existingFolder,
  folderEntries,
  folderOf,
  type RepoFile,
  readViewMode,
  type ViewMode,
  withoutSidecars,
  writeViewMode,
} from "../shared/file-server/paths";
import {
  type Change,
  entryChanges,
  readSort,
  type Sort,
  sortEntries,
  writeSort,
} from "./sort";
import {
  FolderDetails,
  FolderTiles,
  type ItemExtras,
  SortMenu,
  type ThumbnailUrl,
  ViewModeToggle,
} from "./Tiles";
import styles from "./Files.module.css";

/** The view mode and sort, kept for the next visit, and their controls. */
export function useViewPrefs() {
  const [mode, setMode] = useState(readViewMode);
  const [sort, setSort] = useState(readSort);
  const controls = (
    <>
      <SortMenu
        sort={sort}
        onChange={(next) => {
          setSort(next);
          writeSort(next);
        }}
      />
      <ViewModeToggle
        mode={mode}
        onChange={(next) => {
          setMode(next);
          writeViewMode(next);
        }}
      />
    </>
  );
  return { mode, sort, controls };
}

/** The folder of a flat file list that `path` asks for, and its items. A
 * folder no longer there (moved or deleted elsewhere) falls back to the
 * nearest one that still has files, as 0.X's Files view did. */
export function useFolderView({
  dates,
  files,
  last,
  mode,
  path,
  ready,
  sort,
}: {
  dates: FileDates | null;
  files: readonly RepoFile[];
  last: FileCommits | null;
  mode: ViewMode;
  path: string;
  ready: boolean;
  sort: Sort;
}) {
  const file = files.find((candidate) => candidate.path === path) ?? null;
  const asked = file
    ? folderOf(path)
    : path && !path.endsWith("/")
      ? `${path}/`
      : path;
  const folder = ready ? existingFolder(files, asked) : asked;
  const entries = useMemo(
    () => sortEntries(folderEntries(files, folder), files, dates, sort),
    [files, folder, dates, sort],
  );
  const changes = useMemo(
    () => entryChanges(entries, files, dates, last),
    [entries, files, dates, last],
  );
  // Tiles hide image and video sidecars; the list shows them.
  const counted = useMemo(
    () => (mode === "tiles" ? withoutSidecars(entries) : entries),
    [mode, entries],
  );
  return { file, asked, folder, entries, changes, counted };
}

/** One step of the path: a link while there's somewhere to go, else the
 * title (a heading when it's the top). */
export type Crumb = {
  key: string;
  label: ReactNode;
  onClick?: (() => void) | undefined;
  heading?: boolean;
};

/** The path, then on its baseline how many items the folder shows. */
export function Crumbs({
  count,
  items,
}: {
  count?: number | undefined;
  items: readonly Crumb[];
}) {
  const step = (crumb: Crumb) =>
    crumb.onClick ? (
      <button
        className={styles.crumbLink}
        onClick={crumb.onClick}
        type="button"
      >
        {crumb.label}
      </button>
    ) : crumb.heading ? (
      <h2 className={styles.sectionTitle}>{crumb.label}</h2>
    ) : (
      <span className={styles.sectionTitle}>{crumb.label}</span>
    );
  const [top, ...rest] = items;
  // A root shown as "/" is the first separator itself.
  const slashRoot = top?.label === "/";
  return (
    <nav aria-label="Folder" className={styles.crumbs}>
      {top ? step(top) : null}
      {rest.map((crumb, at) => (
        <span className={styles.crumb} key={crumb.key}>
          {slashRoot && at === 0 ? null : (
            <span className={styles.subtle}>/</span>
          )}
          {step(crumb)}
        </span>
      ))}
      {count === undefined ? null : (
        <span className={styles.count}>
          {count} {count === 1 ? "item" : "items"}
        </span>
      )}
    </nav>
  );
}

/** A folder's items as tiles or details, or `empty` when it has none. */
export function FolderItems({
  changes,
  empty,
  entries,
  mode,
  onOpen,
  thumbnailUrl,
  ...extras
}: {
  changes: ReadonlyMap<string, Change> | undefined;
  empty: ReactNode;
  entries: readonly Entry[];
  mode: ViewMode;
  onOpen(entry: Entry): void;
  thumbnailUrl: ThumbnailUrl;
} & ItemExtras) {
  if (!entries.length)
    return (
      <p className="text-body" role="status">
        {empty}
      </p>
    );
  return mode === "tiles" ? (
    <FolderTiles
      changes={changes}
      entries={entries}
      onOpen={onOpen}
      thumbnailUrl={thumbnailUrl}
      {...extras}
    />
  ) : (
    <FolderDetails
      changes={changes}
      entries={entries}
      onOpen={onOpen}
      {...extras}
    />
  );
}
