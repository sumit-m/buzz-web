/**
 * A repository's flat file list as folders and tiles. Ported from 0.X's
 * `repositoryTiles.ts`, `repositoryVideo.ts` and `useRepositoryImagePreview.ts`
 * (the type tables); keep them in step. Pure: no React.
 */

export type RepoFile = Readonly<{ path: string; hash: string; size: number }>;

export type Entry = Readonly<{
  name: string;
  path: string;
  type: "directory" | "file";
  /** Files only. */
  file?: RepoFile;
  /** Folders only: the files inside, at any depth. */
  count?: number;
  /** What `count` counts: a Folder's subfolder counts its direct items. */
  countUnit?: "files" | "items";
}>;

const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  ico: "image/x-icon",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const VIDEO_MIME_BY_EXTENSION: Record<string, string> = {
  m4v: "video/mp4",
  mov: "video/quicktime",
  mp4: "video/mp4",
  webm: "video/webm",
};

const extension = (path: string) =>
  path.includes(".") ? (path.split(".").pop()?.toLowerCase() ?? "") : "";

export function imageMimeForPath(path: string): string | null {
  return IMAGE_MIME_BY_EXTENSION[extension(path)] ?? null;
}

export function videoMimeForPath(path: string): string | null {
  return VIDEO_MIME_BY_EXTENSION[extension(path)] ?? null;
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** `assets/foxes/` for `assets/foxes/h1.jpg`; `""` at the root. */
export function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/") + 1);
}

export function folderLabel(folder: string): string {
  return folder || "/";
}

/** `a/b/` as `["a/", "a/b/"]`, for breadcrumbs. */
export function folderTrail(folder: string): { name: string; path: string }[] {
  const parts = folder.split("/").filter(Boolean);
  return parts.map((name, at) => ({
    name,
    path: `${parts.slice(0, at + 1).join("/")}/`,
  }));
}

/** The folders and files directly in `folder` (`""` or `a/b/`), folders
 * first, each group by name. Hidden folders (`.sources/`) are left out
 * unless `folder` is inside one. */
export function folderEntries(
  files: readonly RepoFile[],
  folder: string,
): Entry[] {
  const directories = new Map<string, { name: string; count: number }>();
  const entries: Entry[] = [];
  for (const file of files) {
    if (!file.path.startsWith(folder)) continue;
    const rest = file.path.slice(folder.length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      entries.push({ name: rest, path: file.path, type: "file", file });
      continue;
    }
    const name = rest.slice(0, slash);
    if (name.startsWith(".")) continue;
    const path = `${folder}${name}/`;
    const directory = directories.get(path);
    if (directory) directory.count++;
    else directories.set(path, { name, count: 1 });
  }
  const byName = (a: Entry, b: Entry) =>
    a.name.localeCompare(b.name, undefined, { numeric: true });
  const folders: Entry[] = [...directories].map(([path, { name, count }]) => ({
    name,
    path,
    type: "directory",
    count,
  }));
  return [...folders.sort(byName), ...entries.sort(byName)];
}

function stem(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

export function isMedia(entry: Pick<Entry, "name" | "type">) {
  return (
    entry.type === "file" &&
    (imageMimeForPath(entry.name) !== null ||
      videoMimeForPath(entry.name) !== null)
  );
}

/**
 * Images and videos for the masonry grid and everything else for icon tiles,
 * minus each one's `.json` sidecar (same name, `.json` extension, same folder).
 */
export function splitTileEntries<T extends Pick<Entry, "name" | "type">>(
  entries: readonly T[],
) {
  const imageStems = new Set(
    entries.filter(isMedia).map((entry) => stem(entry.name)),
  );
  const isSidecar = (entry: T) =>
    entry.type === "file" &&
    entry.name.toLowerCase().endsWith(".json") &&
    imageStems.has(stem(entry.name));
  return {
    images: entries.filter(isMedia),
    others: entries.filter((entry) => !isMedia(entry) && !isSidecar(entry)),
  };
}

export type ViewMode = "details" | "tiles";

const VIEW_MODE_KEY = "buzz.projects.repositoryFiles.viewMode";

/** The same key as 0.X; tiles unless the person picked details. */
export function readViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === "details"
      ? "details"
      : "tiles";
  } catch {
    return "tiles";
  }
}

export function writeViewMode(mode: ViewMode) {
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    /* the choice just isn't remembered */
  }
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** The folder itself while it still has files, else its nearest ancestor
 * that does (`""` at the root). From 0.X's `repositoryNavigation.ts`. */
export function existingFolder(files: readonly RepoFile[], folder: string) {
  let at = folder;
  while (at && !files.some((file) => file.path.startsWith(at))) {
    const trimmed = at.slice(0, -1);
    at = trimmed.slice(0, trimmed.lastIndexOf("/") + 1);
  }
  return at;
}

/** Images and videos the new list adds or changes, from 0.X's
 * `changedImages`. */
export function changedMedia(
  before: readonly RepoFile[],
  after: readonly RepoFile[],
  isMedia: (path: string) => boolean,
) {
  const known = new Map(before.map((file) => [file.path, file.hash]));
  return after.filter(
    (file) => isMedia(file.path) && known.get(file.path) !== file.hash,
  );
}
