/**
 * Folders from the page: shared, unversioned directories on the server, each
 * bound to a channel. Every call goes through the web worker's own routes
 * (`web/broker/folder-files.ts`), which sign them for the folder server
 * (`server/files/folders.ts`); nothing of a Folder is kept here.
 */
import { inCommunity } from "../../web/app/community";
import { NAME } from "./paths";

const ROUTES = "/api/web/folder";

export type Folder = Readonly<{
  name: string;
  channel: string;
  /** Who made it; none for one made on the server. */
  owner: string | null;
  /** The viewer may change what's inside. */
  writable: boolean;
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
        typeof message === "string" ? message : "The Folder server failed",
      ),
      { status: response.status },
    );
  }
  return value as T;
}

/** The viewer's Folders; with `summary`, what each holds, which has the
 * server walk them all. */
export const listFolders = (signal?: AbortSignal, summary = false) =>
  call<{ folders: Folder[] }>(
    "GET",
    "folders",
    summary ? { summary: "1" } : {},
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

export const countItems = (folder: string, path: string) =>
  call<{ files: number; bytes: number }>("GET", "count", { folder, path });

export const listDirs = (folder: string) =>
  call<{ dirs: string[] }>("GET", "dirs", { folder }).then((r) => r.dirs);

/** A file's bytes as `type` (image, video, audio, JSON or text), else bytes. */
export const itemUrl = (folder: string, path: string, type?: string) =>
  url("blob", { folder, path, type });

export const downloadUrl = (folder: string, path: string) =>
  url("blob", { folder, path, download: "" });

/** Downloads a same-origin attachment through a hidden frame. Its request
 * goes through the broker's service worker, which Chromium skips for
 * `<a download>`, and an error page lands in the frame, not over the app.
 * A download fires no `load`; a page that comes back instead does. */
export function downloadThroughFrame(
  href: string,
  onError: (message: string) => void,
) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.addEventListener(
    "load",
    () => {
      const text = frame.contentDocument?.body?.textContent ?? "";
      let reason = "";
      try {
        reason = (JSON.parse(text) as { error?: string }).error ?? "";
      } catch {}
      onError(reason || "The file could not be downloaded");
      frame.remove();
    },
    { once: true },
  );
  frame.src = href;
  // Left in place after a download: removing it could stop a long one.
  document.body.append(frame);
}

/** Uploads one file; `job` names it for `uploadProgress` and `cancelUpload`.
 * A cancelled upload fails with `cancelled` set. */
export const uploadFile = (
  folder: string,
  path: string,
  file: Blob,
  name: string,
  { job, replace }: { job?: string; replace?: boolean } = {},
) =>
  call<{ name: string; size: number }>(
    "POST",
    "upload",
    { folder, path, name, job, ...(replace ? { replace: "" } : {}) },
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

export const deleteItem = (folder: string, path: string) =>
  call("POST", "delete", { folder, path });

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
      typeof body.error === "string" ? body.error : "The Folder server failed",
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
  throw new Error("The Folder server stopped answering");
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
  !name.startsWith(".");
