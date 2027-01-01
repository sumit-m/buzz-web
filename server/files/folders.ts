// Folders: shared, unversioned directories on this server, each bound to one
// channel. Whoever may create channels in the community creates one in a
// channel they write in. Its creator and the community's owner, admins and
// maintainers bind it to another channel or delete it, when they write in its
// channel; once that is deleted, without being in any. Members of its channel
// browse and manage what's inside here; its agents use it as ordinary files.
//
// This process keeps the list: BUZZ_FOLDERS, `{"folders": [{community, name,
// channel, owner}]}`, readable by everyone (buzz-acp tells agents the
// Folders of a turn's channel) and written only here. A Folder is
// `<BUZZ_FOLDERS_ROOT>/<community>/<name>/` (the community is the request's
// Host); this process makes the community directories, so agents can't add
// Folders. Everything under the root keeps its group (setgid directories),
// and files written here are group-writable (the unit's umask), so agents
// can change them like their own. Without BUZZ_FOLDERS there are no Folders.
//
// Access stays the relay's decision; this process holds no key. Every request
// carries the user's NIP-98 token for the relay's `POST /query`, signed over
// the user's channel memberships request (memberships.ts). It is sent to
// the relay unchanged; the relay checks the signature, refuses a reused token
// and answers the signer's memberships, each with its role, and whether they
// may create (never an agent; by role, as the community set it). The answer is
// kept for TOKEN_MS under that token. A Folder is readable by members of its
// channel and writable by those who aren't guests, unless the channel is
// archived.
//
//   GET  /buzz-files/folders[?channel][&summary=1]   the user's Folders; with
//                                                    `summary`, each one's
//                                                    files, bytes, last
//                                                    change, newest pictures;
//                                                    and those of deleted
//                                                    channels that the user
//                                                    may move, by name only
//   POST /buzz-files/folders/create?name&channel     a new Folder, yours
//   POST /buzz-files/folders/bind?folder&channel     to another channel
//   POST /buzz-files/folders/delete?folder           with its files
//   GET  /buzz-files/folder/list?folder&path         one directory
//   GET  /buzz-files/folder/count?folder&path        files and bytes inside,
//                                                    and their version
//   GET  /buzz-files/folder/dirs?folder              its subfolders' paths,
//                                                    every level
//   GET  /buzz-files/folder/blob?folder&path[&type][&download]
//                                                    a file's bytes (ranges)
//   POST /buzz-files/folder/upload?folder&path&name[&replace][&was][&create]
//        `was`: the SHA-256 of the file it replaces, refused (409, `changed`)
//        when that is not what is there; `create` makes missing folders
//        body: the file's bytes, written beside and renamed into place
//   POST /buzz-files/folder/mkdir?folder&path
//   POST /buzz-files/folder/move?folder&from&to[&create]  rename or move
//                                                    inside; `create` makes a
//                                                    missing destination
//   POST /buzz-files/folder/delete?folder&path[&was]  a file, or a directory
//        with everything in it; `was`: its version (a file's `size@modified`
//        as listed, a folder's as counted), refused (409, `changed`) when it
//        is another by now
//   GET  /buzz-files/folder/archive/list?folder&path  an archive's entries
//   GET  /buzz-files/folder/archive/entry?folder&path&entry[&type][&download]
//                                                    one of its files
//   GET  /buzz-files/folder/sqlite?folder&path&q[&job]   what `q` asks of a
//                                                    SQLite database (sqlite.ts)
//   GET  /buzz-files/folder/archive/clashes?folder&path  its files already
//                                                    beside it
//   POST /buzz-files/folder/archive/extract?folder&path&to=new|here
//        [&clash=replace|keep]&job               unpacks it into a new
//                                                    folder named after it,
//                                                    or beside it (archives.ts);
//                                                    answers progress lines
//   POST /buzz-files/folder/archive/cancel?folder&job
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  chmod,
  type FileHandle,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, dirname, join, relative } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  clashes,
  extractArchive,
  freeIn,
  listArchive,
  readEntry,
  sendEntry,
  stemOf,
  streamExtract,
} from "./archives";
import { answerDatabase } from "./sqlite";
import {
  openChild,
  openFolders,
  openPath,
  realOf,
  via,
  within,
} from "./anchored";
import { MEMBERSHIPS, WHOLE } from "./memberships";
import { failure, send } from "./reply";
import { cancelUpload, JOB, takeUpload, uploadedBytes } from "./uploads";

const env = process.env;
const REGISTRY = env.BUZZ_FOLDERS;
const ROOT = env.BUZZ_FOLDERS_ROOT ?? "/srv/buzz-folders";
const TOKEN_MS = 50_000;
const MAX_UPLOAD = Number(env.BUZZ_FOLDER_MAX_UPLOAD_MB ?? 2048) * 1024 * 1024;
/** The types a file is served as; anything else is a download. */
/** Types a file may be served as when asked: shown by a browser without
 * running anything; no `+xml` but SVG, which the page shows as an image. */
export const TYPES =
  /^(image\/(svg\+xml|[\w.-]+)|(video|audio)\/[\w.-]+|application\/(json|pdf|octet-stream)|text\/plain)$/;
const NAME = /^[a-zA-Z0-9._-]{1,64}$/;
const CHANNEL =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Membership = { role: string; archived: boolean };
type Access = {
  viewer: string;
  mayCreate: boolean;
  channels: Map<string, Membership>;
  /** The community's owner, an admin or a maintainer. */
  maintains: boolean;
  /** The community's deleted channels. */
  gone: ReadonlySet<string>;
};
type Entry = {
  community: string;
  name: string;
  channel: string;
  /** Who made it; one made on the server's command line has none. */
  owner?: string;
};

/** Each token's check, kept for TOKEN_MS; requests that arrive together
 * with one token share its single relay call (the relay takes a token once). */
const accepted = new Map<string, { access: Promise<Access>; at: number }>();

function signedToken(header: string | undefined, relay: string) {
  const token = header?.match(/^Nostr ([A-Za-z0-9+/=]+)$/)?.[1];
  if (!token) throw failure("Sign-in required", 401);
  let event: { pubkey?: string; tags?: string[][] };
  try {
    event = JSON.parse(Buffer.from(token, "base64").toString("utf8"));
  } catch {
    throw failure("Sign-in required", 401);
  }
  if (event.tags?.find(([name]) => name === "u")?.[1] !== `${relay}/query`)
    throw failure("The sign-in is for another community", 403);
  if (typeof event.pubkey !== "string" || !/^[0-9a-f]{64}$/.test(event.pubkey))
    throw failure("Sign-in required", 401);
  return { token, viewer: event.pubkey };
}

/** The user's channel memberships, as the relay answers them; for routes about
 * `whole` Folders with what those go by (memberships.ts). */
function access(relay: string, header: string | undefined, whole = false) {
  const { token, viewer } = signedToken(header, relay);
  const now = Date.now();
  for (const [key, { at }] of accepted)
    if (now - at > TOKEN_MS) accepted.delete(key);
  const kept = accepted.get(token);
  if (kept) return kept.access;
  const checked = ask(relay, token, viewer, whole);
  accepted.set(token, { access: checked, at: now });
  // A refusal isn't kept: the browser signs a new token and tries again.
  checked.catch(() => accepted.delete(token));
  return checked;
}

async function ask(
  relay: string,
  token: string,
  viewer: string,
  whole: boolean,
) {
  const response = await fetch(`${relay}/query`, {
    method: "POST",
    headers: {
      authorization: `Nostr ${token}`,
      "content-type": "application/json",
    },
    body: MEMBERSHIPS(viewer, whole),
    redirect: "error",
  });
  // 401: the token was used before or is too old; the browser re-signs.
  if (response.status === 401) throw failure("Sign-in expired", 401);
  if (response.status === 403)
    throw failure("You are not a member of this community", 403);
  if (response.status === 429)
    throw failure("Too many requests. Try again in a moment.", 429);
  if (!response.ok)
    throw failure("Unable to check which channels you're in. Try again.", 502);
  const answer = (await response.json()) as {
    event?: { kind?: number; content?: string };
  };
  let content: {
    viewer?: string;
    may_create?: boolean;
    maintains?: boolean;
    gone_channels?: string[];
    channels?: { id: string; role: string; archived: boolean }[];
  };
  try {
    content = JSON.parse(answer.event?.content ?? "");
  } catch {
    throw failure("Unable to check which channels you're in. Try again.", 502);
  }
  if (answer.event?.kind !== 39008 || content.viewer !== viewer)
    throw failure("Unable to check which channels you're in. Try again.", 502);
  return {
    viewer,
    mayCreate: content.may_create === true,
    channels: new Map(
      (content.channels ?? []).map((c) => [
        c.id,
        { role: c.role, archived: c.archived },
      ]),
    ),
    maintains: content.maintains === true,
    gone: new Set(content.gone_channels),
  } satisfies Access;
}

async function registry(): Promise<Entry[]> {
  if (!REGISTRY) return [];
  try {
    const parsed = JSON.parse(await readFile(REGISTRY, "utf8")) as {
      folders?: Entry[];
    };
    return (parsed.folders ?? []).filter(
      (f) =>
        typeof f.community === "string" &&
        typeof f.name === "string" &&
        NAME.test(f.name) &&
        !f.name.startsWith(".") &&
        typeof f.channel === "string" &&
        CHANNEL.test(f.channel) &&
        (f.owner === undefined || /^[0-9a-f]{64}$/.test(f.owner)),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw failure("Unable to read the Folders list", 500);
  }
}

let writing: Promise<unknown> = Promise.resolve();

/** Changes the list, one change at a time, written whole and renamed into
 * place so a reader never sees half of it. */
function changeRegistry<T>(change: (folders: Entry[]) => Promise<T> | T) {
  const run = writing.then(async () => {
    if (!REGISTRY) throw failure("Folders are not set up on this server", 501);
    const folders = await registry();
    const result = await change(folders);
    const temporary = `${REGISTRY}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify({ folders }, null, 2)}\n`, {
      mode: 0o644,
    });
    await chmod(temporary, 0o644);
    await rename(temporary, REGISTRY);
    return result;
  });
  writing = run.catch(() => {});
  return run;
}

const writable = (m: Membership) => m.role !== "guest" && !m.archived;

function needChannel(you: Access, channel: string | null) {
  if (!channel || !CHANNEL.test(channel)) throw failure("Invalid channel", 400);
  const membership = you.channels.get(channel);
  if (!membership || !writable(membership))
    throw failure("You cannot add Folders to that channel", 403);
  return channel;
}

function needName(name: string | null) {
  if (!name || !NAME.test(name) || name.startsWith("."))
    throw failure(
      "A Folder name is letters, digits, dots, dashes and underscores, up to 64, not starting with a dot",
      400,
    );
  return name;
}

async function createFolder(
  community: string,
  you: Access,
  query: URLSearchParams,
) {
  if (!you.mayCreate)
    throw failure(
      "Only the community's owners, admins and maintainers can create Folders",
      403,
    );
  const name = needName(query.get("name"));
  const channel = needChannel(you, query.get("channel"));
  return changeRegistry(async (folders) => {
    if (folders.some((f) => f.community === community && f.name === name))
      throw failure("A Folder with this name already exists", 409);
    const communityDir = join(ROOT, community);
    // setgid, so each Folder below takes the root's group.
    await mkdir(communityDir, { recursive: true, mode: 0o2750 });
    const dir = join(communityDir, name);
    try {
      await mkdir(dir, { mode: 0o2770 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw failure("A Folder with this name already exists", 409);
      throw error;
    }
    await chmod(dir, 0o2770);
    folders.push({ community, name, channel, owner: you.viewer });
    return { name, channel, owner: you.viewer, writable: true };
  });
}

const inCharge = (you: Access, { owner }: Entry) =>
  owner === you.viewer || you.maintains;

/** The Folder `name`, for who may move or delete it. */
function taken(
  folders: Entry[],
  community: string,
  name: string | null,
  you: Access,
) {
  const at = folders.findIndex(
    (f) => f.community === community && f.name === name,
  );
  const entry = folders[at];
  const membership = entry && you.channels.get(entry.channel);
  const gone = entry && you.gone.has(entry.channel) && inCharge(you, entry);
  if (!entry || (!membership && !gone)) throw failure("No such Folder", 404);
  if (!gone && (membership?.role === "guest" || !inCharge(you, entry)))
    throw failure(
      "Only the Folder's creator and the community's owner, admins and maintainers can do that",
      403,
    );
  return at;
}

async function bindFolder(
  community: string,
  you: Access,
  query: URLSearchParams,
) {
  const channel = needChannel(you, query.get("channel"));
  return changeRegistry((folders) => {
    const at = taken(folders, community, query.get("folder"), you);
    (folders[at] as Entry).channel = channel;
    return { ok: true };
  });
}

async function deleteFolder(
  community: string,
  you: Access,
  query: URLSearchParams,
) {
  return changeRegistry(async (folders) => {
    const at = taken(folders, community, query.get("folder"), you);
    const entry = folders[at] as Entry;
    await rm(join(ROOT, community, entry.name), {
      recursive: true,
      force: true,
    });
    folders.splice(at, 1);
    return { ok: true };
  });
}

/** The Folder `name` in this community, if the user may use it. */
async function folder(
  community: string,
  name: string | null,
  you: Access,
  write: boolean,
) {
  if (!name || !NAME.test(name)) throw failure("Invalid Folder", 400);
  const entry = (await registry()).find(
    (f) => f.community === community && f.name === name,
  );
  const membership = entry && you.channels.get(entry.channel);
  if (!entry || !membership)
    throw failure(
      "This Folder doesn't exist, or you need to join its channel to open it.",
      404,
    );
  if (write && !writable(membership))
    throw failure("You cannot change this Folder", 403);
  const dir = join(ROOT, community, entry.name);
  let real: string;
  try {
    real = await realpath(dir);
  } catch {
    throw failure("This Folder is missing on the server", 404);
  }
  return { entry, dir: real };
}

/** What Files leaves out, in step with its `paths.ts`: names starting with a
 * dot, but for the folder that holds a Folder's skills. */
const isHidden = (name: string) => name.startsWith(".") && name !== ".agents";

/** A path inside a Folder: plain segments only. */
function segments(path: string | null) {
  const parts = (path ?? "").split("/").filter(Boolean);
  for (const part of parts)
    if (
      part === "." ||
      part === ".." ||
      part.includes("\0") ||
      part.includes("\\") ||
      part.length > 255
    )
      throw failure("Invalid path", 400);
  return parts;
}

/** A file or folder of the Folder, open, and where it really is. */
type Opened = { handle: FileHandle; real: string };

/** `path` in the Folder `dir`, links followed, opened and then refused
 * unless the open handle really is inside: what is checked is what is
 * used. The caller closes it. */
async function openIn(dir: string, path: string | null): Promise<Opened> {
  const handle = await openPath(join(dir, ...segments(path)));
  if (!handle) throw failure("Not found", 404);
  const real = await realOf(handle).catch(() => "");
  if (!within(dir, real)) {
    await handle.close();
    throw failure("Not found", 404);
  }
  return { handle, real };
}

/** A folder of the Folder, opened as `openIn` does. */
async function openFolderIn(dir: string, path: string | null) {
  const at = await openIn(dir, path);
  if (!(await at.handle.stat()).isDirectory()) {
    await at.handle.close();
    throw failure("Not a folder", 400);
  }
  return at;
}

/** The entry at `path` itself, a link not followed: its folder opened
 * under `dir` and its name, so Delete and Move act on a link, not on what
 * it points to. No name is the Folder itself. */
async function leafIn(dir: string, path: string | null) {
  const parts = segments(path);
  const name = parts.pop() ?? "";
  const parent = await openFolderIn(dir, parts.join("/"));
  if (name && !(await exists(via(parent.handle, name)))) {
    await parent.handle.close();
    throw failure("Not found", 404);
  }
  return { parent, name };
}

/** A new name in an existing folder of the Folder. */
async function newIn(dir: string, path: string | null) {
  const parts = segments(path);
  const name = parts.pop();
  if (!name) throw failure("Invalid name", 400);
  return { parent: await openFolderIn(dir, parts.join("/")), name };
}

async function closing<T>(handle: FileHandle, use: () => Promise<T>) {
  try {
    return await use();
  } finally {
    await handle.close().catch(() => {});
  }
}

async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

/** The refusal for a name that is taken, saying what holds it. */
async function nameTaken(path: string) {
  const folder = await lstat(path).then(
    (found) => found.isDirectory(),
    () => false,
  );
  return failure(
    `A ${folder ? "folder" : "file"} with this name already exists`,
    409,
  );
}

/** `name` in the open folder `dir` gone: a folder emptied one level at a
 * time through its own handle, a link removed, never what it points to. */
async function removeEntry(dir: FileHandle, name: string): Promise<void> {
  const folder = await openChild(dir, name, true);
  if (!folder) {
    await unlink(via(dir, name));
    return;
  }
  await closing(folder, async () => {
    for (const child of await readdir(via(folder)))
      await removeEntry(folder, child);
  });
  await rmdir(via(dir, name));
}

const isUpload = (name: string) => name.startsWith(".buzz-upload-");
/** An upload's temporary file this old was left by a killed server: an
 * upload still running writes to it, which keeps it newer. */
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;

/** Removes a left-over upload temporary that a listing met. */
async function dropStaleUpload(dir: string, path: string | null, name: string) {
  const at = await openFolderIn(dir, path);
  await closing(at.handle, async () => {
    const info = await lstat(via(at.handle, name)).catch(() => undefined);
    if (info && Date.now() - info.mtimeMs > STALE_UPLOAD_MS)
      await removeEntry(at.handle, name);
  });
}

/** Names without image and video sidecars (see `sidecarOf` below), which
 * the client's tiles hide. */
function withoutSidecars(names: string[]) {
  const sidecars = new Set(
    names.filter((name) => MEDIA.test(name)).map(sidecarOf),
  );
  return names.filter((name) => !sidecars.has(name));
}

/** What a listing shows of `name` in the open folder `parent`: what it
 * opens to, if that is inside the Folder; itself, if it cannot be opened and
 * is no link; null otherwise. */
async function describe(parent: FileHandle, name: string, dir: string) {
  const child = await openPath(via(parent, name)).catch(() => null);
  if (!child) {
    const info = await lstat(via(parent, name)).catch(() => null);
    return info && !info.isSymbolicLink()
      ? { info, names: info.isDirectory() ? [] : undefined }
      : null;
  }
  return closing(child, async () => {
    // A link counts only if it stays inside the Folder.
    if (!within(dir, await realOf(child).catch(() => ""))) return null;
    const info = await child.stat();
    const names = info.isDirectory()
      ? (await readdir(via(child)).catch(() => [] as string[])).filter(
          (entry) => !isHidden(entry),
        )
      : undefined;
    return { info, names };
  });
}

async function list(dir: string, path: string | null) {
  const at = await openFolderIn(dir, path);
  return closing(at.handle, async () => {
    const entries = [];
    for (const item of await readdir(via(at.handle))) {
      if (isUpload(item)) {
        void dropStaleUpload(dir, path, item).catch(() => {});
        continue;
      }
      const shown = await describe(at.handle, item, dir);
      if (!shown) continue;
      const { info, names } = shown;
      entries.push({
        name: item,
        type: info.isDirectory() ? "dir" : "file",
        size: info.isDirectory() ? 0 : info.size,
        modified: info.mtime.toISOString(),
        ...(names === undefined
          ? {}
          : { count: names.length, tileCount: withoutSidecars(names).length }),
      });
    }
    return { entries };
  });
}

/** Subfolder paths at every level, hidden ones left out, up to 2000. */
async function dirs(dir: string) {
  const found: string[] = [];
  const walk = async (where: FileHandle, prefix: string) => {
    const entries = await readdir(via(where), { withFileTypes: true });
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!item.isDirectory() || isHidden(item.name)) continue;
      if (found.length >= 2000) return;
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      const sub = await openChild(where, item.name, true);
      if (!sub) continue;
      found.push(path);
      await closing(sub, () => walk(sub, path));
    }
  };
  const root = await openFolderIn(dir, "");
  await closing(root.handle, () => walk(root.handle, ""));
  return { dirs: found };
}

const SUMMARY_ENTRIES = 5000;
const SUMMARY_PREVIEWS = 3;

/** A Folder at a glance, for the list of Folders: its files (hidden ones and
 * sidecars left out) and their bytes, when one last changed, and its newest
 * pictures and videos. Stops after SUMMARY_ENTRIES entries, saying `more`. */
async function summarize(dir: string) {
  let files = 0;
  let bytes = 0;
  let changed = 0;
  let seen = 0;
  let more = false;
  const media: { path: string; changed: number }[] = [];
  const walk = async (where: FileHandle, prefix: string) => {
    const entries = (await readdir(via(where), { withFileTypes: true })).filter(
      (item) => !isHidden(item.name),
    );
    const shown = new Set(withoutSidecars(entries.map((item) => item.name)));
    for (const item of entries) {
      if (more) return;
      if (++seen > SUMMARY_ENTRIES) {
        more = true;
        return;
      }
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) {
        const sub = await openChild(where, item.name, true);
        if (sub) await closing(sub, () => walk(sub, path));
      } else if (item.isFile() && shown.has(item.name)) {
        const info = await lstat(via(where, item.name)).catch(() => null);
        if (!info?.isFile()) continue;
        files++;
        bytes += info.size;
        changed = Math.max(changed, info.mtimeMs);
        if (MEDIA.test(item.name)) media.push({ path, changed: info.mtimeMs });
      }
    }
  };
  const root = await openFolderIn(dir, "");
  await closing(root.handle, () => walk(root.handle, ""));
  return {
    files,
    bytes,
    more,
    modified: changed ? new Date(changed).toISOString() : null,
    media: media.length,
    preview: media
      .sort((a, b) => b.changed - a.changed)
      .slice(0, SUMMARY_PREVIEWS)
      .map((item) => ({
        path: item.path,
        modified: new Date(item.changed).toISOString(),
      })),
  };
}

/** A file's version, as the page puts it together from a listing. */
const versionOf = (info: { size: number; mtime: Date }) =>
  `${info.size}@${info.mtime.toISOString()}`;

/** The files and bytes of `name` in the open folder `parent` (all of `parent`
 * when it has none), and a `version` that any change to them changes: a
 * file's own, a folder's from everything inside it. */
async function measure(parent: FileHandle, name: string, dir: string) {
  let files = 0;
  let bytes = 0;
  const inside: string[] = [];
  const walk = async (where: FileHandle, prefix: string) => {
    for (const item of await readdir(via(where), { withFileTypes: true })) {
      const path = `${prefix}${item.name}`;
      if (item.isDirectory()) {
        inside.push(`${path}/`);
        const sub = await openChild(where, item.name, true);
        if (sub) await closing(sub, () => walk(sub, `${path}/`));
        continue;
      }
      const info = await lstat(via(where, item.name)).catch(() => null);
      if (!info) continue;
      inside.push(`${path}\0${versionOf(info)}`);
      if (!info.isFile()) continue;
      files++;
      bytes += info.size;
    }
  };
  const whole = () => ({
    files,
    bytes,
    version: createHash("sha256")
      .update(inside.sort().join("\0\0"))
      .digest("hex"),
  });
  if (!name) {
    await walk(parent, "");
    return whole();
  }
  const folder = await openChild(parent, name, true);
  if (folder) {
    await closing(folder, () => walk(folder, ""));
    return whole();
  }
  // A link counts as itself, but a listing shows what it leads to.
  const info = await lstat(via(parent, name));
  const listed = await describe(parent, name, dir);
  return {
    files: 1,
    bytes: info.size,
    version: versionOf(listed?.info ?? info),
  };
}

async function count(dir: string, path: string | null) {
  const { parent, name } = await leafIn(dir, path);
  return closing(parent.handle, () => measure(parent.handle, name, dir));
}

async function blob(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { handle, real } = await openIn(dir, query.get("path"));
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw failure("Not a file", 400);
    const asked = query.get("type") ?? "application/octet-stream";
    // Exactly the size it had when opened: a file an agent is still writing
    // never sends more than announced, and one cut short ends the response.
    await sendEntry(request, response, {
      body: (start) => fileFrom(handle, start),
      size: info.size,
      name: basename(real),
      type: TYPES.test(asked) ? asked : "application/octet-stream",
      download: query.has("download"),
      cache: "private, no-cache",
      modified: info.mtime,
    });
  } finally {
    await handle.close();
  }
}

async function* fileFrom(handle: FileHandle, start: number) {
  yield* handle.createReadStream({
    start,
    autoClose: false,
    highWaterMark: 256 * 1024,
  }) as AsyncIterable<Buffer>;
}

/** The largest file read again to see whether it is still what was opened. */
const MAX_COMPARED = 16 * 1024 * 1024;

/** The mode of file `name` in the open folder `dir`, when it still holds the
 * bytes whose SHA-256 is `was`; refused with `changed` when it doesn't, or is
 * gone. */
async function modeOfUnchanged(dir: FileHandle, name: string, was: string) {
  const handle = await openChild(dir, name, false).catch(() => null);
  const mode = await (handle
    ? closing(handle, async () => {
        const found = await handle.stat();
        if (!found.isFile() || found.size > MAX_COMPARED) return null;
        const hash = createHash("sha256").update(await handle.readFile());
        return hash.digest("hex") === was ? found.mode : null;
      })
    : null);
  if (mode === null)
    throw Object.assign(failure("The file changed since you opened it", 409), {
      changed: true,
    });
  return mode;
}

async function upload(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
  viewer: string,
) {
  const [name] = segments(query.get("name"));
  if (!name || segments(query.get("name")).length !== 1 || isUpload(name))
    throw failure("Invalid name", 400);
  if (query.has("create")) await makeParents(dir, segments(query.get("path")));
  const parent = await openFolderIn(dir, query.get("path"));
  return closing(parent.handle, async () => {
    const target = via(parent.handle, name);
    const was = query.get("was");
    const replace = query.has("replace") || was !== null;
    if (!replace && (await exists(target))) throw await nameTaken(target);
    if (
      replace &&
      (await exists(target)) &&
      (await lstat(target)).isDirectory()
    )
      throw await nameTaken(target);
    const temporary = via(parent.handle, `.buzz-upload-${randomUUID()}`);
    const job = query.get("job") ?? "";
    const key = JOB.test(job) ? `${viewer}:${job}` : null;
    return takeUpload(key, request, MAX_UPLOAD, async (body, signal) => {
      try {
        const file = createWriteStream(temporary, { flags: "wx", mode: 0o660 });
        await pipeline(body, file, { signal });
        if (!replace && (await exists(target))) throw await nameTaken(target);
        const mode =
          was === null
            ? await lstat(target).then(
                (found) => (found.isFile() ? found.mode : 0),
                () => 0,
              )
            : await modeOfUnchanged(parent.handle, name, was);
        // A script stays one.
        if (mode & 0o111) await chmod(temporary, 0o660 | (mode & 0o110));
        await rename(temporary, target);
        return { name, size: file.bytesWritten };
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    });
  });
}

async function makeDir(dir: string, path: string | null) {
  const { parent, name } = await newIn(dir, path);
  await closing(parent.handle, async () => {
    const target = via(parent.handle, name);
    if (await exists(target)) throw await nameTaken(target);
    await mkdir(target, { mode: 0o770 });
  });
  return { ok: true };
}

/** Each missing folder of `parts` under the Folder `dir`, made in turn. */
async function makeParents(dir: string, parts: string[]) {
  const root = await openFolderIn(dir, "");
  const last = await closing(root.handle, () =>
    openFolders(root.handle, parts, true),
  );
  if (!last)
    throw failure("That path is already taken by another file or folder", 409);
  await last.close();
}

/** Generated images and videos keep their details in `<stem>.json` beside
 * them (plugins/shared/generated/sidecar.ts); they move, rename and go with the file. */
const MEDIA = /\.(png|jpe?g|webp|gif|avif|bmp|mp4|webm|mov|m4v)$/i;
const sidecarOf = (path: string) => path.replace(/\.[^./\\]+$/, ".json");

/** The details file beside `name` in the open folder `dir`, if it has one. */
async function sidecarBeside(dir: FileHandle, name: string) {
  if (!MEDIA.test(name)) return null;
  const sidecar = sidecarOf(name);
  try {
    return (await lstat(via(dir, sidecar))).isFile() ? sidecar : null;
  } catch {
    return null;
  }
}

async function move(
  dir: string,
  from: string | null,
  to: string | null,
  create: boolean,
) {
  const source = await leafIn(dir, from);
  return closing(source.parent.handle, async () => {
    if (!source.name) throw failure("The Folder itself cannot be moved", 400);
    if (create) await makeParents(dir, segments(to).slice(0, -1));
    const target = await newIn(dir, to);
    return closing(target.parent.handle, async () => {
      const from = via(source.parent.handle, source.name);
      const to = via(target.parent.handle, target.name);
      if (await exists(to)) throw await nameTaken(to);
      const moved = join(source.parent.real, source.name);
      if (within(moved, target.parent.real))
        throw failure(
          "Cannot move folder into itself or one of its subfolders",
          400,
        );
      const sidecar = await sidecarBeside(source.parent.handle, source.name);
      // A new name without an extension has no `.json` of its own to take.
      const sidecarName =
        sidecar && sidecarOf(target.name) !== target.name
          ? sidecarOf(target.name)
          : null;
      const sidecarTo = sidecarName && via(target.parent.handle, sidecarName);
      if (sidecarTo && (await exists(sidecarTo)))
        throw failure(
          `Cannot move or rename: a media details file ${sidecarName} already exists`,
          409,
        );
      await rename(from, to);
      if (sidecar && sidecarTo)
        try {
          await rename(via(source.parent.handle, sidecar), sidecarTo);
        } catch (error) {
          await rename(to, from).catch(() => {});
          throw error;
        }
      return { ok: true };
    });
  });
}

async function remove(dir: string, path: string | null, was: string | null) {
  const { parent, name } = await leafIn(dir, path);
  return closing(parent.handle, async () => {
    if (!name) throw failure("The Folder itself cannot be deleted", 400);
    if (
      was !== null &&
      (await measure(parent.handle, name, dir)).version !== was
    )
      throw Object.assign(failure("It changed since you saw it", 409), {
        changed: true,
      });
    const sidecar = await sidecarBeside(parent.handle, name);
    await removeEntry(parent.handle, name);
    if (sidecar) await unlink(via(parent.handle, sidecar)).catch(() => {});
    return { ok: true };
  });
}

/** Unpackings under way, by user and job, for Cancel. */
const jobs = new Map<string, AbortController>();

/** The archive at `path` in the Folder, open, with its name and the folder
 * it is in, both through their handles; `close` lets both go. */
async function archiveAt(dir: string, path: string | null) {
  const { handle, real } = await openIn(dir, path);
  try {
    if (!(await handle.stat()).isFile()) throw failure("Not a file", 400);
    const beside = await openFolderIn(dir, relative(dir, dirname(real)));
    return {
      handle,
      file: via(handle),
      name: basename(real),
      beside: beside.handle,
      close: async () => {
        await handle.close().catch(() => {});
        await beside.handle.close().catch(() => {});
      },
    };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

async function archiveEntry(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { file, name, close } = await archiveAt(dir, query.get("path"));
  try {
    const path = query.get("entry") ?? "";
    const { size, body } = await readEntry(file, name, path);
    const asked = query.get("type") ?? "application/octet-stream";
    await sendEntry(request, response, {
      body,
      size,
      name: path.split("/").pop() ?? "file",
      type: TYPES.test(asked) ? asked : "application/octet-stream",
      download: query.has("download"),
      cache: "private, no-cache",
    });
  } finally {
    await close();
  }
}

async function extract(
  dir: string,
  query: URLSearchParams,
  response: ServerResponse,
  viewer: string,
) {
  const to = query.get("to");
  const job = query.get("job") ?? "";
  if ((to !== "new" && to !== "here") || !JOB.test(job))
    throw failure("Invalid request", 400);
  const { file, name, beside, close } = await archiveAt(dir, query.get("path"));
  let made: FileHandle | null = null;
  try {
    let folder: string | undefined;
    let into = beside;
    if (to === "new") {
      folder = await freeIn(via(beside), await stemOf(name));
      await mkdir(via(beside, folder), { mode: 0o770 });
      made = await openChild(beside, folder, true);
      if (!made) throw failure("Unable to create the new folder", 409);
      into = made;
    }
    const clash = query.get("clash") === "replace" ? "replace" : "keep";
    await streamExtract(
      response,
      async (signal, progress) => {
        try {
          return {
            ...(await extractArchive(
              file,
              name,
              via(into),
              viewer,
              clash,
              signal,
              progress,
            )),
            ...(folder ? { folder } : {}),
          };
        } catch (error) {
          // An archive that could not be read leaves no empty folder behind;
          // one with files in it (a later failure, a cancel) stays.
          if (folder) await rmdir(via(beside, folder)).catch(() => {});
          throw error;
        }
      },
      jobs,
      `${viewer}:${job}`,
    );
  } finally {
    await made?.close().catch(() => {});
    await close();
  }
}

/** The signed-in community member a Folders token names, as the relay
 * confirms it. */
export async function member(relay: string, header: string | undefined) {
  return (await access(relay, header)).viewer;
}

/** Answers a Folders route, or returns false for any other. */
export async function folders(
  route: string,
  relay: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  if (!route.includes(" /buzz-files/folder")) return false;
  const community = new URL(relay).host;
  const you = await access(
    relay,
    request.headers.authorization,
    WHOLE.includes(route.replace(/^.* \/buzz-files\//, "")),
  );
  if (route === "GET /buzz-files/folders") {
    const channel = query.get("channel");
    const list = (await registry())
      .filter((f) => f.community === community)
      .filter((f) => !channel || f.channel === channel)
      .flatMap((f) => {
        const membership = you.channels.get(f.channel);
        const gone =
          query.get("summary") === "1" &&
          you.gone.has(f.channel) &&
          inCharge(you, f);
        if (!membership && !gone) return [];
        return [
          {
            name: f.name,
            channel: f.channel,
            owner: f.owner ?? null,
            writable: !!membership && writable(membership),
            ...(gone ? { gone } : {}),
            ...(gone || (membership?.role !== "guest" && inCharge(you, f))
              ? { movable: true }
              : {}),
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    // Walking every Folder is for the list that shows it. One missing on
    // the server is listed without its summary.
    const summaries = await Promise.all(
      list.map((f) =>
        query.get("summary") === "1" && !("gone" in f)
          ? realpath(join(ROOT, community, f.name))
              .then(summarize)
              .catch(() => undefined)
          : undefined,
      ),
    );
    send(response, 200, {
      folders: list.map((f, index) => ({
        ...f,
        ...(summaries[index] ? { summary: summaries[index] } : {}),
      })),
    });
    return true;
  }
  if (route === "POST /buzz-files/folders/create") {
    send(response, 200, await createFolder(community, you, query));
    return true;
  }
  if (route === "POST /buzz-files/folders/bind") {
    send(response, 200, await bindFolder(community, you, query));
    return true;
  }
  if (route === "POST /buzz-files/folders/delete") {
    send(response, 200, await deleteFolder(community, you, query));
    return true;
  }
  const write = route.startsWith("POST ");
  const { dir } = await folder(community, query.get("folder"), you, write);
  switch (route) {
    case "GET /buzz-files/folder/list":
      send(response, 200, await list(dir, query.get("path")));
      return true;
    case "GET /buzz-files/folder/dirs":
      send(response, 200, await dirs(dir));
      return true;
    case "GET /buzz-files/folder/count":
      send(response, 200, await count(dir, query.get("path")));
      return true;
    case "GET /buzz-files/folder/blob":
      await blob(dir, query, request, response);
      return true;
    case "POST /buzz-files/folder/upload":
      send(response, 200, await upload(dir, query, request, you.viewer));
      return true;
    case "GET /buzz-files/folder/upload/progress":
      send(response, 200, {
        bytes: uploadedBytes(`${you.viewer}:${query.get("job")}`),
      });
      return true;
    case "POST /buzz-files/folder/upload/cancel":
      cancelUpload(`${you.viewer}:${query.get("job")}`);
      send(response, 200, { ok: true });
      return true;
    case "POST /buzz-files/folder/mkdir":
      send(response, 200, await makeDir(dir, query.get("path")));
      return true;
    case "POST /buzz-files/folder/move":
      send(
        response,
        200,
        await move(
          dir,
          query.get("from"),
          query.get("to"),
          query.has("create"),
        ),
      );
      return true;
    case "POST /buzz-files/folder/delete":
      send(
        response,
        200,
        await remove(dir, query.get("path"), query.get("was")),
      );
      return true;
    case "GET /buzz-files/folder/archive/list": {
      const { file, name, close } = await archiveAt(dir, query.get("path"));
      try {
        send(response, 200, await listArchive(file, name));
      } finally {
        await close();
      }
      return true;
    }
    case "GET /buzz-files/folder/sqlite": {
      const at = await archiveAt(dir, query.get("path"));
      try {
        await answerDatabase(response, query, you.viewer, at.handle, at);
      } finally {
        await at.close();
      }
      return true;
    }
    case "GET /buzz-files/folder/archive/entry":
      await archiveEntry(dir, query, request, response);
      return true;
    case "GET /buzz-files/folder/archive/clashes": {
      const at = await archiveAt(dir, query.get("path"));
      try {
        send(response, 200, await clashes(at.file, at.name, via(at.beside)));
      } finally {
        await at.close();
      }
      return true;
    }
    case "POST /buzz-files/folder/archive/extract":
      await extract(dir, query, response, you.viewer);
      return true;
    case "POST /buzz-files/folder/archive/cancel":
      jobs.get(`${you.viewer}:${query.get("job")}`)?.abort();
      send(response, 200, { ok: true });
      return true;
    default:
      throw failure("Unknown route", 404);
  }
}
