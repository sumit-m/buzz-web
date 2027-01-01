/**
 * Folders from the page: shared, unversioned directories on the server, each
 * bound to a channel. Every call goes through the web worker's own routes
 * (`web/broker/folder-files.ts`), which sign them for the folder server
 * (`server/files/folders.ts`); nothing of a Folder is kept here.
 */
import { inCommunity } from "../../../web/app/community";
import { isHidden, NAME } from "./paths";

const ROUTES = "/api/web/folder";

export type Folder = Readonly<{
  name: string;
  channel: string;
  /** Who made it; none for one made on the server. */
  owner: string | null;
  /** The viewer may change what's inside. */
  writable: boolean;
  /** The viewer may move and delete it. */
  movable?: true;
  /** Its channel was deleted: it opens again once moved to another. */
  gone?: true;
  /** What it holds, when the server could read it. */
  summary?: FolderSummary;
}>;

export type FolderSummary = Readonly<{
  /** Files at every level, hidden ones and media sidecars left out. */
  files: number;
  bytes: number;
  /** The server stopped counting: there is more than `files`. */
  more: boolean;
  /** When a file last changed, as an ISO date; null for an empty Folder. */
  modified: string | null;
  /** How many of the files are pictures or videos. */
  media: number;
  /** The newest pictures and videos, newest first. */
  preview: readonly Readonly<{ path: string; modified: string }>[];
}>;

export type FolderItem = Readonly<{
  name: string;
  type: "dir" | "file";
  size: number;
  modified: string;
  /** A directory's items, hidden ones left out. */
  count?: number;
  /** A subfolder's `count` without image and video sidecars. */
  tileCount?: number;
}>;

const url = (route: string, params: Record<string, string | undefined>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) query.set(key, value);
  return inCommunity(`${ROUTES}/${route}?${query}`);
};

async function call<T>(
  method: "GET" | "POST",
  route: string,
  params: Record<string, string | undefined>,
  init?: { body?: Blob; signal?: AbortSignal },
): Promise<T> {
  const response = await fetch(url(route, params), {
    method,
    ...(init?.body ? { body: init.body } : {}),
    ...(init?.signal ? { signal: init.signal } : {}),
  });
  const text = await response.text();
  let value: unknown;
  try {
    value = text ? JSON.parse(text) : {};
  } catch {
    value = {};
  }
  if (!response.ok) {
    const message = (value as { error?: unknown }).error;
    throw Object.assign(
      new Error(
        typeof message === "string"
          ? message
          : "Something went wrong on the Folder server. Try again.",
      ),
      {
        status: response.status,
        changed: (value as { changed?: unknown }).changed === true,
      },
    );
  }
  return value as T;
}

/** The viewer's Folders, or only `channel`'s; with `summary`, for the list
 * that shows them, what each holds, which has the server walk them all, and
 * those of deleted channels. */
export const listFolders = (
  signal?: AbortSignal,
  summary = false,
  channel?: string,
) =>
  call<{ folders: Folder[] }>(
    "GET",
    "folders",
    { channel, ...(summary ? { summary: "1" } : {}) },
    signal ? { signal } : {},
  ).then((r) => r.folders);

export const createFolder = (name: string, channel: string) =>
  call<Folder>("POST", "folders/create", { name, channel });

export const bindFolder = (folder: string, channel: string) =>
  call("POST", "folders/bind", { folder, channel });

export const deleteFolder = (folder: string) =>
  call("POST", "folders/delete", { folder });

export const listItems = (folder: string, path: string, signal?: AbortSignal) =>
  call<{ entries: FolderItem[] }>(
    "GET",
    "list",
    { folder, path },
    signal ? { signal } : {},
  ).then((r) => r.entries);

/** The files and bytes at `path`, and a `version` any change to them changes. */
export const countItems = (folder: string, path: string) =>
  call<{ files: number; bytes: number; version: string }>("GET", "count", {
    folder,
    path,
  });

/** A listed file's version, as the server has it (`versionOf` there). */
export const versionOf = ({ size, modified }: FolderItem) =>
  `${size}@${modified}`;

export const listDirs = (folder: string) =>
  call<{ dirs: string[] }>("GET", "dirs", { folder }).then((r) => r.dirs);

/** A file's bytes as `type` (image, video, audio, JSON or text), else bytes. */
export const itemUrl = (folder: string, path: string, type?: string) =>
  url("blob", { folder, path, type });

export const downloadUrl = (folder: string, path: string) =>
  url("blob", { folder, path, download: "" });

/** Uploads one file; `job` names it for `uploadProgress` and `cancelUpload`.
 * A cancelled upload fails with `cancelled` set. `was`, the SHA-256 of the file
 * it replaces, has it fail with `changed` set when that is no longer there;
 * `create` makes the folders of `path` that are missing. */
export const uploadFile = (
  folder: string,
  path: string,
  file: Blob,
  name: string,
  {
    create,
    job,
    replace,
    was,
  }: { create?: boolean; job?: string; replace?: boolean; was?: string } = {},
) =>
  call<{ name: string; size: number }>(
    "POST",
    "upload",
    {
      folder,
      path,
      name,
      job,
      was,
      ...(replace ? { replace: "" } : {}),
      ...(create ? { create: "" } : {}),
    },
    { body: file },
  ).catch((failure: { status?: number }) => {
    throw failure.status === 499
      ? Object.assign(failure, { cancelled: true })
      : failure;
  });

/** The bytes the server has taken of an upload under way, else null. */
export const uploadProgress = (folder: string, job: string) =>
  call<{ bytes: number | null }>("GET", "upload/progress", { folder, job });

export const cancelUpload = (folder: string, job: string) =>
  call("POST", "upload/cancel", { folder, job });

export const makeFolder = (folder: string, path: string) =>
  call("POST", "mkdir", { folder, path });

export const moveItem = (
  folder: string,
  from: string,
  to: string,
  create = false,
) =>
  call("POST", "move", { folder, from, to, ...(create ? { create: "" } : {}) });

/** Deletes what is at `path`; with `was`, its version, it fails with `changed`
 * set when that is no longer what is there. */
export const deleteItem = (folder: string, path: string, was?: string) =>
  call("POST", "delete", { folder, path, was });

/** An archive in the Folder: its entries, or one of them as `type`. */
export const archiveListUrl = (folder: string, path: string) =>
  url("archive/list", { folder, path });

export const archiveEntryUrl = (
  folder: string,
  path: string,
  entry: string,
  type?: string,
) => url("archive/entry", { folder, path, entry, type });

export const archiveEntryDownloadUrl = (
  folder: string,
  path: string,
  entry: string,
) => url("archive/entry", { folder, path, entry, download: "" });

/** How many of the archive's files are already beside it, and the first
 * 500 of them. */
export const archiveClashes = (folder: string, path: string) =>
  call<{ clashes: number; files: string[] }>("GET", "archive/clashes", {
    folder,
    path,
  });

export type Unpacked = Readonly<{
  files: number;
  bytes: number;
  skipped: number;
  /** The new folder's name, unpacking into one. */
  folder?: string;
}>;

/** Unpacks the archive into a new folder named after it, or beside it;
 * `progress` hears how far it got. Rejects with `cancelled` when stopped. */
export async function extractArchive(
  folder: string,
  path: string,
  to: "new" | "here",
  clash: "replace" | "keep",
  job: string,
  progress: (done: Unpacked) => void,
): Promise<Unpacked> {
  const response = await fetch(
    url("archive/extract", { folder, path, to, clash, job }),
    { method: "POST" },
  );
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : "Something went wrong on the Folder server. Try again.",
    );
  }
  const lines = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { value, done } = await lines.read();
    if (done) break;
    buffered += value;
    const parts = buffered.split("\n");
    buffered = parts.pop() ?? "";
    for (const part of parts) {
      if (!part) continue;
      const line = JSON.parse(part);
      if (line.error)
        throw Object.assign(new Error(line.error), {
          cancelled: line.cancelled === true,
          done: line as Unpacked,
        });
      if (line.done) return line as Unpacked;
      progress(line as Unpacked);
    }
  }
  throw new Error("The Folder server stopped responding. Try again.");
}

export const cancelExtract = (folder: string, job: string) =>
  call("POST", "archive/cancel", { folder, job });

/** "name (2).ext", the next free name beside `taken`. */
export function freeName(name: string, taken: ReadonlySet<string>) {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export const validFolderName = (name: string) => NAME.test(name);

/** A name for an item inside a Folder: no slashes, not hidden. */
export const validItemName = (name: string) =>
  name.length > 0 &&
  name.length <= 255 &&
  !name.includes("/") &&
  !name.includes("\\") &&
  !isHidden(name);
