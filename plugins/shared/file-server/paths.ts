/**
 * A repository's flat file list as folders and tiles. Ported from 0.X's
 * `repositoryTiles.ts`, `repositoryVideo.ts` and `useRepositoryImagePreview.ts`
 * (the type tables); keep them in step. Pure: no React.
 */

import { sentence } from "../sentence";

export type RepoFile = Readonly<{ path: string; hash: string; size: number }>;

/** What Files leaves out: names starting with a dot, but for the folder that
 * holds a repository's or Folder's skills. In step with
 * `server/files/folders.ts` and, for links, buzz-cli's `folders.rs`. */
export const isHidden = (name: string) =>
  name.startsWith(".") && name !== ".agents";

export type Entry = Readonly<{
  name: string;
  path: string;
  type: "directory" | "file";
  /** Files only. */
  file?: RepoFile;
  /** Folders only: the files and folders directly inside, hidden ones left
   * out. */
  count?: number;
  /** Folders only: `count` without the image and video sidecars that tiles
   * hide. */
  tileCount?: number;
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

const AUDIO_MIME_BY_EXTENSION: Record<string, string> = {
  aac: "audio/aac",
  flac: "audio/flac",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  oga: "audio/ogg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  weba: "audio/webm",
};

/** Formats that are never text, so their bytes aren't read to find out. */
const BINARY_EXTENSIONS = new Set(
  "7z a apk bin bz2 class deb dll dmg doc docx dylib eot exe gz heic iso jar mkv o odp ods odt otf ppt pptx psd rar rpm so tar tgz tif tiff ttf wasm woff woff2 xls xlsx xz zip zst".split(
    " ",
  ),
);

/** SQLite's; the file server looks at the file itself to be sure. */
const DATABASE_EXTENSIONS = new Set(
  "db db3 s3db sl3 sqlite sqlite3 sqlitedb".split(" "),
);

const extension = (path: string) =>
  path.includes(".") ? (path.split(".").pop()?.toLowerCase() ?? "") : "";

export function imageMimeForPath(path: string): string | null {
  return IMAGE_MIME_BY_EXTENSION[extension(path)] ?? null;
}

export function videoMimeForPath(path: string): string | null {
  return VIDEO_MIME_BY_EXTENSION[extension(path)] ?? null;
}

export function audioMimeForPath(path: string): string | null {
  return AUDIO_MIME_BY_EXTENSION[extension(path)] ?? null;
}

/** How a file opens. SVG opens as text, beside its picture; any file not
 * named here is read and shown as text unless its bytes are binary. */
export type FileFormat =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "database"
  | "binary"
  | "text";

export function fileFormat(path: string): FileFormat {
  const type = extension(path);
  if (type === "svg") return "text";
  if (IMAGE_MIME_BY_EXTENSION[type]) return "image";
  if (VIDEO_MIME_BY_EXTENSION[type]) return "video";
  if (AUDIO_MIME_BY_EXTENSION[type]) return "audio";
  if (type === "pdf") return "pdf";
  if (DATABASE_EXTENSIONS.has(type)) return "database";
  return BINARY_EXTENSIONS.has(type) ? "binary" : "text";
}

export function fileName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** `target` (a link in the file at `from`) as a path from the root, or null
 * when it leads outside. */
export function relativePath(from: string, target: string): string | null {
  let clean: string;
  try {
    clean = decodeURIComponent(target.split(/[?#]/)[0] ?? "");
  } catch {
    return null;
  }
  const parts = clean.startsWith("/")
    ? []
    : folderOf(from).split("/").filter(Boolean);
  for (const part of clean.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (!parts.pop()) return null;
  }
  return parts.join("/") || null;
}

/** A repository's or a Folder's name, as the relay and the file server
 * accept it. */
export const NAME = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,63}$/;

/** `assets/foxes/` for `assets/foxes/h1.jpg`; `""` at the root. */
export function folderOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/") + 1);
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
  const directories = new Map<
    string,
    { name: string; items: Set<string>; tileItems: Set<string> }
  >();
  const entries: Entry[] = [];
  const mediaStems = new Set(
    files
      .filter((file) => isMedia({ name: file.path, type: "file" }))
      .map((file) => stem(file.path)),
  );
  for (const file of files) {
    if (!file.path.startsWith(folder)) continue;
    const rest = file.path.slice(folder.length);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      entries.push({ name: rest, path: file.path, type: "file", file });
      continue;
    }
    const name = rest.slice(0, slash);
    if (isHidden(name)) continue;
    const path = `${folder}${name}/`;
    const inside = rest.slice(slash + 1);
    const item = inside.split("/")[0] ?? "";
    let directory = directories.get(path);
    if (!directory) {
      directory = { name, items: new Set(), tileItems: new Set() };
      directories.set(path, directory);
    }
    if (isHidden(item)) continue;
    directory.items.add(item);
    if (inside.includes("/") || !isSidecar(file.path, mediaStems))
      directory.tileItems.add(item);
  }
  const byName = (a: Entry, b: Entry) =>
    a.name.localeCompare(b.name, undefined, { numeric: true });
  const folders: Entry[] = [...directories].map(
    ([path, { name, items, tileItems }]) => ({
      name,
      path,
      type: "directory",
      count: items.size,
      tileCount: tileItems.size,
    }),
  );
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
/** A `.json` named after an image or video beside it: its sidecar. */
function isSidecar(name: string, mediaStems: ReadonlySet<string>) {
  return name.toLowerCase().endsWith(".json") && mediaStems.has(stem(name));
}

/** The image or video before and after the one at `path`, in the entries'
 * order; other files are stepped over. */
export function mediaNeighbours(
  entries: readonly Pick<Entry, "name" | "path" | "type">[],
  path: string,
): { previous: string | null; next: string | null } {
  const media = entries.filter((entry) => {
    const format = entry.type === "file" ? fileFormat(entry.name) : null;
    return format === "image" || format === "video";
  });
  const at = media.findIndex((entry) => entry.path === path);
  return {
    previous: (at > 0 && media[at - 1]?.path) || null,
    next: (at >= 0 && media[at + 1]?.path) || null,
  };
}

/** The entries tiles show: image and video sidecars left out. */
export function withoutSidecars<T extends Pick<Entry, "name" | "type">>(
  entries: readonly T[],
) {
  const mediaStems = new Set(
    entries.filter(isMedia).map((entry) => stem(entry.name)),
  );
  return entries.filter(
    (entry) => entry.type !== "file" || !isSidecar(entry.name, mediaStems),
  );
}

export function splitTileEntries<T extends Pick<Entry, "name" | "type">>(
  entries: readonly T[],
) {
  const shown = withoutSidecars(entries);
  return {
    images: shown.filter(isMedia),
    others: shown.filter((entry) => !isMedia(entry)),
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

/** A failure as a sentence to show: server messages come without a full
 * stop. */
export function failureText(failure: unknown): string {
  const text = failure instanceof Error ? failure.message : String(failure);
  return sentence(text);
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

/** What keeps a new file from being called `name` (which may lead through new
 * folders, `docs/notes.md`) in `folder`; null when nothing does. */
export function newFileProblem(
  files: readonly RepoFile[],
  folder: string,
  name: string,
): string | null {
  const parts = name.split("/");
  if (
    /[\\\p{Cc}]/u.test(name) ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        part.toLowerCase() === ".git" ||
        part.length > 255,
    )
  )
    return "This name can't be used.";
  const path = `${folder}${name}`;
  if (files.some((file) => file.path.startsWith(`${path}/`)))
    return "A folder with this name already exists.";
  const taken = files.find(
    (file) => file.path === path || path.startsWith(`${file.path}/`),
  );
  if (!taken) return null;
  return taken.path === path
    ? "A file with this name already exists."
    : `${fileName(taken.path)} is a file, not a folder.`;
}

/** Where the details of the image or video at `path` are kept. */
export const sidecarOf = (path: string) => path.replace(/\.[^./]+$/, ".json");

/** The files that go with the item at `path` when it is moved or deleted:
 * everything in a folder (`path/`), or the file and, for an image or video, its
 * sidecar. */
export function filesOfItem(files: readonly RepoFile[], path: string) {
  if (path.endsWith("/"))
    return files.filter((file) => file.path.startsWith(path));
  const media = imageMimeForPath(path) ?? videoMimeForPath(path);
  const sidecar = media ? sidecarOf(path) : null;
  return files.filter((file) => file.path === path || file.path === sidecar);
}

/** What gives the file at `to` the contents the one at `path` has in `then`, a
 * picture with its sidecar: each file's new contents and where they go. Nothing
 * when it has them. */
export function restoredItem(
  then: readonly RepoFile[],
  path: string,
  now: readonly RepoFile[],
  to: string,
): { version: RepoFile; path: string }[] {
  return filesOfItem(then, path)
    .map((version) => ({
      version,
      path: version.path === path ? to : sidecarOf(to),
    }))
    .filter(
      (item) =>
        now.find((file) => file.path === item.path)?.hash !== item.version.hash,
    )
    .sort((a, b) => Number(b.path === to) - Number(a.path === to));
}

/** The changes that give the item at `path` the path `to` (without a closing
 * slash), a folder with everything in it and a picture with its sidecar; or
 * why it can't have it. */
export function movedItem(
  files: readonly RepoFile[],
  path: string,
  to: string,
): {
  moves: { path: string; was: string; to: string }[];
  problem: string | undefined;
} {
  const refused = (problem: string) => ({ moves: [], problem });
  if (path.endsWith("/") && `${to}/`.startsWith(path))
    return refused("Cannot move folder into itself or one of its subfolders.");
  const taken = newFileProblem(files, "", to);
  if (taken) return refused(taken);
  const sidecarTo = sidecarOf(to);
  const moves = filesOfItem(files, path).flatMap((file) => {
    const target = path.endsWith("/")
      ? `${to}/${file.path.slice(path.length)}`
      : file.path === path
        ? to
        : // A name without an extension has no sidecar of its own to take.
          sidecarTo !== to
          ? sidecarTo
          : null;
    return target === null
      ? []
      : [{ path: file.path, was: file.hash, to: target }];
  });
  const clash = moves.find(
    (move) => move.to !== to && files.some((file) => file.path === move.to),
  );
  return clash
    ? refused(
        `A details file named ${fileName(clash.to)} already exists there.`,
      )
    : { moves, problem: undefined };
}

/** Every folder that has files, by path, but for hidden ones. */
export function foldersIn(files: readonly RepoFile[]) {
  const folders = new Set<string>();
  for (const { path } of files) {
    const parts = path.split("/").slice(0, -1);
    const hidden = parts.findIndex(isHidden);
    const shown = hidden < 0 ? parts : parts.slice(0, hidden);
    shown.forEach((_, at) => {
      folders.add(shown.slice(0, at + 1).join("/"));
    });
  }
  return [...folders].sort((a, b) => {
    const left = a.split("/");
    const right = b.split("/");
    const at = left.findIndex((part, index) => part !== right[index]);
    return at < 0
      ? left.length - right.length
      : (left[at] ?? "").localeCompare(right[at] ?? "");
  });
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

/** The `.json` beside a generated image or video, which says how it was made. */
export function sidecarPathFor(imagePath: string): string {
  const slash = imagePath.lastIndexOf("/");
  const dot = imagePath.lastIndexOf(".");
  const stem = dot > slash + 1 ? imagePath.slice(0, dot) : imagePath;
  return `${stem}.json`;
}
