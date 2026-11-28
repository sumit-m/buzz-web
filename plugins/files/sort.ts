/**
 * The Files view's sort: name, last changed, created or size, either way.
 * Folders always come first; among folders, the dates are the newest change
 * and the oldest creation inside them, and size falls back to name. Entries
 * without the value sort last, then by name. Ported from 0.X's
 * `repositorySort.ts` (same choices and `localStorage` key); keep them in
 * step. Pure: no React.
 */
import type { Entry, RepoFile } from "./paths";

export type SortField = "name" | "lastChanged" | "created" | "size";
export type SortDirection = "asc" | "desc";
export type Sort = { field: SortField; direction: SortDirection };

/** Per file path: when it was first added and last changed (Unix seconds). */
export type FileDates = Readonly<Record<string, readonly [number, number]>>;
/** Each file's latest commit: its subject and author. */
export type FileCommits = Readonly<Record<string, readonly [string, string]>>;
export type Change = Readonly<{ at: number; subject: string; author: string }>;

export const DEFAULT_SORT: Sort = { field: "name", direction: "asc" };

export const SORT_FIELDS: readonly {
  field: SortField;
  label: string;
  /** Labels for ascending, then descending. */
  directions: readonly [string, string];
  /** The direction a newly picked field starts in. */
  initial: SortDirection;
}[] = [
  { field: "name", label: "Name", directions: ["A–Z", "Z–A"], initial: "asc" },
  {
    field: "lastChanged",
    label: "Last changed",
    directions: ["Oldest first", "Newest first"],
    initial: "desc",
  },
  {
    field: "created",
    label: "Created",
    directions: ["Oldest first", "Newest first"],
    initial: "desc",
  },
  {
    field: "size",
    label: "Size",
    directions: ["Smallest first", "Largest first"],
    initial: "desc",
  },
];

const SORT_KEY = "buzz.projects.repositoryFiles.sort";

export function readSort(): Sort {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_KEY) ?? "null");
    if (
      SORT_FIELDS.some((option) => option.field === saved?.field) &&
      (saved.direction === "asc" || saved.direction === "desc")
    )
      return { field: saved.field, direction: saved.direction };
  } catch {
    /* fall back to the default */
  }
  return DEFAULT_SORT;
}

export function writeSort(sort: Sort) {
  try {
    localStorage.setItem(SORT_KEY, JSON.stringify(sort));
  } catch {
    /* the choice just isn't remembered */
  }
}

export function needsDates(sort: Sort) {
  return sort.field === "lastChanged" || sort.field === "created";
}

/** A folder's oldest creation and newest change among the files inside it. */
function folderDates(files: readonly RepoFile[], dates: FileDates) {
  const folders = new Map<string, [number, number]>();
  for (const file of files) {
    const known = dates[file.path];
    if (!known) continue;
    for (
      let slash = file.path.indexOf("/");
      slash !== -1;
      slash = file.path.indexOf("/", slash + 1)
    ) {
      const folder = file.path.slice(0, slash + 1);
      const current = folders.get(folder);
      if (!current) folders.set(folder, [known[0], known[1]]);
      else {
        current[0] = Math.min(current[0], known[0]);
        current[1] = Math.max(current[1], known[1]);
      }
    }
  }
  return folders;
}

export function sortEntries(
  entries: readonly Entry[],
  files: readonly RepoFile[],
  dates: FileDates | null,
  sort: Sort,
): Entry[] {
  const folders = dates && needsDates(sort) ? folderDates(files, dates) : null;
  const value = (entry: Entry): number | null => {
    const known =
      entry.type === "directory"
        ? folders?.get(entry.path)
        : dates?.[entry.path];
    switch (sort.field) {
      case "lastChanged":
        return known?.[1] ?? null;
      case "created":
        return known?.[0] ?? null;
      case "size":
        return entry.file?.size ?? null;
      default:
        return null;
    }
  };
  const sign = sort.direction === "asc" ? 1 : -1;
  const byName = (left: Entry, right: Entry) =>
    left.name.localeCompare(right.name, undefined, { numeric: true });
  return [...entries].sort((left, right) => {
    if (left.type !== right.type) return left.type === "directory" ? -1 : 1;
    if (sort.field === "name") return sign * byName(left, right);
    const a = value(left);
    const b = value(right);
    if (a !== b) {
      if (a === null) return 1;
      if (b === null) return -1;
      return sign * (a - b);
    }
    return byName(left, right);
  });
}

/** Each entry's latest change, as 0.X's details listed it: a file's own last
 * commit, a folder's that of its most recently changed file. */
export function entryChanges(
  entries: readonly Entry[],
  files: readonly RepoFile[],
  dates: FileDates | null,
  last: FileCommits | null,
): ReadonlyMap<string, Change> {
  const changes = new Map<string, Change>();
  if (!dates || !last) return changes;
  const change = (path: string) => {
    const at = dates[path]?.[1];
    const commit = last[path];
    return at !== undefined && commit
      ? { at, subject: commit[0], author: commit[1] }
      : undefined;
  };
  for (const entry of entries) {
    if (entry.type === "file") {
      const found = change(entry.path);
      if (found) changes.set(entry.path, found);
      continue;
    }
    let newest: Change | undefined;
    for (const file of files) {
      if (!file.path.startsWith(entry.path)) continue;
      const found = change(file.path);
      if (found && (!newest || found.at > newest.at)) newest = found;
    }
    if (newest) changes.set(entry.path, newest);
  }
  return changes;
}
