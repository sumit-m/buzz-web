// Folders: shared, unversioned directories on this server, each bound to one
// channel. A member who isn't a guest creates one and owns it; only the
// owner binds it to another channel or deletes it. Members of its channel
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
// and answers the signer's memberships, each with its role. The answer is
// kept for TOKEN_MS under that token. A Folder is readable by members of its
// channel and writable by those who aren't guests, unless the channel is
// archived.
//
//   GET  /buzz-files/folders[?channel]               the user's Folders
//   POST /buzz-files/folders/create?name&channel     a new Folder, yours
//   POST /buzz-files/folders/bind?folder&channel     yours, to another channel
//   POST /buzz-files/folders/delete?folder           yours, with its files
//   GET  /buzz-files/folder/list?folder&path         one directory
//   GET  /buzz-files/folder/count?folder&path        files and bytes inside
//   GET  /buzz-files/folder/dirs?folder              its subfolders' paths,
//                                                    every level
//   GET  /buzz-files/folder/blob?folder&path[&type][&download]
//                                                    a file's bytes (ranges)
//   POST /buzz-files/folder/upload?folder&path&name[&replace]
//        body: the file's bytes, written beside and renamed into place
//   POST /buzz-files/folder/mkdir?folder&path
//   POST /buzz-files/folder/move?folder&from&to[&create]  rename or move
//                                                    inside; `create` makes a
//                                                    missing destination
//   POST /buzz-files/folder/delete?folder&path       a file, or a directory
//                                                    with everything in it
//   GET  /buzz-files/folder/archive/list?folder&path  an archive's entries
//   GET  /buzz-files/folder/archive/entry?folder&path&entry[&type][&download]
//                                                    one of its files
//   GET  /buzz-files/folder/archive/clashes?folder&path  its files already
//                                                    beside it
//   POST /buzz-files/folder/archive/extract?folder&path&to=new|here
//        [&clash=replace|keep]&job               unpacks it into a new
//                                                    folder named after it,
//                                                    or beside it (archives.ts);
//                                                    answers progress lines
//   POST /buzz-files/folder/archive/cancel?folder&job
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join, sep } from "node:path";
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
import { MEMBERSHIPS } from "./memberships";
import { byteRange } from "./range";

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

const failure = (message: string, status: number) =>
  Object.assign(new Error(message), { status });

type Membership = { role: string; archived: boolean };
type Access = { viewer: string; channels: Map<string, Membership> };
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

/** The user's channel memberships, as the relay answers them. */
function access(relay: string, header: string | undefined) {
  const { token, viewer } = signedToken(header, relay);
  const now = Date.now();
  for (const [key, { at }] of accepted)
    if (now - at > TOKEN_MS) accepted.delete(key);
  const kept = accepted.get(token);
  if (kept) return kept.access;
  const checked = ask(relay, token, viewer);
  accepted.set(token, { access: checked, at: now });
  // A refusal isn't kept: the browser signs a new token and tries again.
  checked.catch(() => accepted.delete(token));
  return checked;
}

async function ask(relay: string, token: string, viewer: string) {
  const response = await fetch(`${relay}/query`, {
    method: "POST",
    headers: {
      authorization: `Nostr ${token}`,
      "content-type": "application/json",
    },
    body: MEMBERSHIPS(viewer),
    redirect: "error",
  });
  // 401: the token was used before or is too old; the browser re-signs.
  if (response.status === 401) throw failure("Sign-in expired", 401);
  if (response.status === 403)
    throw failure("You are not a member of this community", 403);
  if (response.status === 429)
    throw failure("Too many requests to the relay; try again in a moment", 429);
  if (!response.ok)
    throw failure("The relay could not check your channels", 502);
  const answer = (await response.json()) as {
    event?: { kind?: number; content?: string };
  };
  let content: {
    viewer?: string;
    channels?: { id: string; role: string; archived: boolean }[];
  };
  try {
    content = JSON.parse(answer.event?.content ?? "");
  } catch {
    throw failure("The relay could not check your channels", 502);
  }
  if (answer.event?.kind !== 39008 || content.viewer !== viewer)
    throw failure("The relay could not check your channels", 502);
  return {
    viewer,
    channels: new Map(
      (content.channels ?? []).map((c) => [
        c.id,
        { role: c.role, archived: c.archived },
      ]),
    ),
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
    throw failure("The Folders list cannot be read", 500);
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
    throw failure("You cannot add folders to that channel", 403);
  return channel;
}

function needName(name: string | null) {
  if (!name || !NAME.test(name) || name.startsWith("."))
    throw failure(
      "A folder name is letters, digits, dots, dashes and underscores, up to 64, not starting with a dot",
      400,
    );
  return name;
}

async function createFolder(
  community: string,
  you: Access,
  query: URLSearchParams,
) {
  const name = needName(query.get("name"));
  const channel = needChannel(you, query.get("channel"));
  return changeRegistry(async (folders) => {
    if (folders.some((f) => f.community === community && f.name === name))
      throw failure("A folder with that name already exists", 409);
    const communityDir = join(ROOT, community);
    // setgid, so each Folder below takes the root's group.
    await mkdir(communityDir, { recursive: true, mode: 0o2750 });
    const dir = join(communityDir, name);
    try {
      await mkdir(dir, { mode: 0o2770 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw failure("A folder with that name already exists", 409);
      throw error;
    }
    await chmod(dir, 0o2770);
    folders.push({ community, name, channel, owner: you.viewer });
    return { name, channel, owner: you.viewer, writable: true };
  });
}

/** The user's own Folder `name`, for the owner's actions. */
function owned(
  folders: Entry[],
  community: string,
  name: string | null,
  you: Access,
) {
  const at = folders.findIndex(
    (f) => f.community === community && f.name === name,
  );
  const entry = folders[at];
  if (!entry || !you.channels.has(entry.channel))
    throw failure("No such folder", 404);
  if (entry.owner !== you.viewer)
    throw failure("Only the folder's owner can do that", 403);
  return at;
}

async function bindFolder(
  community: string,
  you: Access,
  query: URLSearchParams,
) {
  const channel = needChannel(you, query.get("channel"));
  return changeRegistry((folders) => {
    const at = owned(folders, community, query.get("folder"), you);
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
    const at = owned(folders, community, query.get("folder"), you);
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
  if (!name || !NAME.test(name)) throw failure("Invalid folder", 400);
  const entry = (await registry()).find(
    (f) => f.community === community && f.name === name,
  );
  const membership = entry && you.channels.get(entry.channel);
  if (!entry || !membership) throw failure("No such folder", 404);
  if (write && !writable(membership))
    throw failure("You cannot change this folder", 403);
  const dir = join(ROOT, community, entry.name);
  let real: string;
  try {
    real = await realpath(dir);
  } catch {
    throw failure("This folder is missing on the server", 404);
  }
  return { entry, dir: real };
}

/** A path inside a Folder: plain segments only, none hidden. */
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

/** `path` resolved under `dir`, refused if it (or a link in it) leaves. */
async function inside(dir: string, path: string | null) {
  const target = join(dir, ...segments(path));
  let real: string;
  try {
    real = await realpath(target);
  } catch {
    throw failure("Not found", 404);
  }
  if (real !== dir && !real.startsWith(dir + sep))
    throw failure("Not found", 404);
  return real;
}

/** The entry at `path` itself, a link not followed: its parent resolved
 * under `dir`, so Delete and Move act on a link, not on what it points to. */
async function leaf(dir: string, path: string | null) {
  const parts = segments(path);
  const name = parts.pop();
  if (!name) return dir;
  const at = join(await inside(dir, parts.join("/")), name);
  if (!(await exists(at))) throw failure("Not found", 404);
  return at;
}

/** A new name in an existing directory of the Folder. */
async function newPath(dir: string, path: string | null) {
  const parts = segments(path);
  const name = parts.pop();
  if (!name) throw failure("Invalid name", 400);
  const parent = await inside(dir, parts.join("/"));
  if (!(await stat(parent)).isDirectory()) throw failure("Not a folder", 400);
  return join(parent, name);
}

async function exists(path: string) {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

const isUpload = (name: string) => name.startsWith(".buzz-upload-");
/** An upload's temporary file this old was left by a killed server: an
 * upload still running writes to it, which keeps it newer. */
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000;

/** Removes a left-over upload temporary that a listing met. */
async function dropStaleUpload(path: string) {
  const info = await lstat(path).catch(() => undefined);
  if (info && Date.now() - info.mtimeMs > STALE_UPLOAD_MS)
    await rm(path, { force: true, recursive: true }).catch(() => {});
}

/** Names without image and video sidecars (see `sidecarOf` below), which
 * the client's tiles hide. */
function withoutSidecars(names: string[]) {
  const sidecars = new Set(
    names.filter((name) => MEDIA.test(name)).map(sidecarOf),
  );
  return names.filter((name) => !sidecars.has(name));
}

async function list(dir: string, path: string | null) {
  const at = await inside(dir, path);
  if (!(await stat(at)).isDirectory()) throw failure("Not a folder", 400);
  const entries = [];
  for (const item of await readdir(at, { withFileTypes: true })) {
    if (isUpload(item.name)) {
      void dropStaleUpload(join(at, item.name));
      continue;
    }
    const full = join(at, item.name);
    let info: Awaited<ReturnType<typeof stat>>;
    try {
      // A link counts only if it stays inside the Folder.
      const real = await realpath(full);
      if (real !== dir && !real.startsWith(dir + sep)) continue;
      info = await stat(real);
    } catch {
      continue;
    }
    const names = info.isDirectory()
      ? (await readdir(full).catch(() => [] as string[])).filter(
          (name) => !name.startsWith("."),
        )
      : undefined;
    entries.push({
      name: item.name,
      type: info.isDirectory() ? "dir" : "file",
      size: info.isDirectory() ? 0 : info.size,
      modified: info.mtime.toISOString(),
      ...(names === undefined
        ? {}
        : { count: names.length, tileCount: withoutSidecars(names).length }),
    });
  }
  return { entries };
}

/** Subfolder paths at every level, hidden ones left out, up to 2000. */
async function dirs(dir: string) {
  const found: string[] = [];
  const walk = async (where: string, prefix: string) => {
    const entries = await readdir(where, { withFileTypes: true });
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!item.isDirectory() || item.name.startsWith(".")) continue;
      if (found.length >= 2000) return;
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      found.push(path);
      await walk(join(where, item.name), path);
    }
  };
  await walk(dir, "");
  return { dirs: found };
}

async function count(dir: string, path: string | null) {
  const at = await leaf(dir, path);
  let files = 0;
  let bytes = 0;
  const walk = async (where: string) => {
    for (const item of await readdir(where, { withFileTypes: true })) {
      const full = join(where, item.name);
      if (item.isDirectory()) await walk(full);
      else if (item.isFile()) {
        files++;
        bytes += (await stat(full)).size;
      }
    }
  };
  const info = await lstat(at);
  if (info.isDirectory()) await walk(at);
  else {
    files = 1;
    bytes = info.size;
  }
  return { files, bytes };
}

async function blob(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const at = await inside(dir, query.get("path"));
  const info = await stat(at);
  if (!info.isFile()) throw failure("Not a file", 400);
  const download = query.has("download");
  const asked = query.get("type") ?? "application/octet-stream";
  const type =
    !download && TYPES.test(asked) ? asked : "application/octet-stream";
  const name = at.split(sep).pop() ?? "file";
  const headers: Record<string, string | number> = {
    "content-type": type,
    "cache-control": "private, no-cache",
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
    "last-modified": info.mtime.toUTCString(),
    ...(download
      ? {
          "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        }
      : {}),
  };
  const range = byteRange(request.headers.range, info.size);
  if (range) {
    response.writeHead(206, {
      ...headers,
      "content-range": `bytes ${range.start}-${range.end}/${info.size}`,
      "content-length": range.end - range.start + 1,
    });
    await pipeline(
      createReadStream(at, { start: range.start, end: range.end }),
      response,
    );
    return;
  }
  response.writeHead(200, { ...headers, "content-length": info.size });
  await pipeline(createReadStream(at), response);
}

async function upload(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
) {
  const parent = await inside(dir, query.get("path"));
  if (!(await stat(parent)).isDirectory()) throw failure("Not a folder", 400);
  const [name] = segments(query.get("name"));
  if (!name || segments(query.get("name")).length !== 1 || isUpload(name))
    throw failure("Invalid name", 400);
  const target = join(parent, name);
  const replace = query.has("replace");
  if (!replace && (await exists(target)))
    throw failure("A file with that name is already there", 409);
  if (replace && (await exists(target)) && (await lstat(target)).isDirectory())
    throw failure("A folder with that name is already there", 409);
  const declared = Number(request.headers["content-length"] ?? 0);
  if (declared > MAX_UPLOAD) throw failure("The file is too large", 413);
  const temporary = join(parent, `.buzz-upload-${randomUUID()}`);
  let size = 0;
  try {
    await pipeline(
      request,
      async function* (source) {
        for await (const chunk of source as AsyncIterable<Buffer>) {
          size += chunk.length;
          if (size > MAX_UPLOAD) throw failure("The file is too large", 413);
          yield chunk;
        }
      },
      createWriteStream(temporary, { flags: "wx", mode: 0o660 }),
    );
    if (!replace && (await exists(target)))
      throw failure("A file with that name is already there", 409);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return { name, size };
}

async function makeDir(dir: string, path: string | null) {
  const target = await newPath(dir, path);
  if (await exists(target)) throw failure("That name is already there", 409);
  await mkdir(target, { mode: 0o770 });
  return { ok: true };
}

/** Each missing directory of `parts` under `dir`, made in turn. */
async function makeParents(dir: string, parts: string[]) {
  let at = dir;
  for (const part of parts) {
    at = join(at, part);
    try {
      if (!(await lstat(at)).isDirectory())
        throw failure("A file is in the way of that destination", 409);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await mkdir(at, { mode: 0o770 });
    }
  }
}

/** Generated images and videos keep their details in `<stem>.json` beside
 * them (plugins/media/sidecar.ts); they move, rename and go with the file. */
const MEDIA = /\.(png|jpe?g|webp|gif|avif|bmp|mp4|webm|mov|m4v)$/i;
const sidecarOf = (path: string) => path.replace(/\.[^./\\]+$/, ".json");

async function sidecarBeside(path: string) {
  if (!MEDIA.test(path)) return null;
  const sidecar = sidecarOf(path);
  try {
    return (await lstat(sidecar)).isFile() ? sidecar : null;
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
  const source = await leaf(dir, from);
  if (source === dir) throw failure("The folder itself cannot be moved", 400);
  if (create) await makeParents(dir, segments(to).slice(0, -1));
  const target = await newPath(dir, to);
  if (await exists(target)) throw failure("That name is already there", 409);
  if (target.startsWith(source + sep))
    throw failure("A folder cannot go inside itself", 400);
  const sidecar = await sidecarBeside(source);
  // A new name without an extension has no `.json` of its own to take.
  const sidecarTarget =
    sidecar && sidecarOf(target) !== target ? sidecarOf(target) : null;
  if (sidecarTarget && (await exists(sidecarTarget)))
    throw failure("Its details file's name is already there", 409);
  await rename(source, target);
  if (sidecar && sidecarTarget)
    try {
      await rename(sidecar, sidecarTarget);
    } catch (error) {
      await rename(target, source).catch(() => {});
      throw error;
    }
  return { ok: true };
}

async function remove(dir: string, path: string | null) {
  const target = await leaf(dir, path);
  if (target === dir) throw failure("The folder itself cannot be deleted", 400);
  const sidecar = await sidecarBeside(target);
  await rm(target, { recursive: true });
  if (sidecar) await rm(sidecar, { force: true });
  return { ok: true };
}

/** Unpackings under way, by user and job, for Cancel. */
const jobs = new Map<string, AbortController>();
const JOB = /^[\w-]{8,64}$/;

/** The archive at `path` in the Folder, and its name. */
async function archiveAt(dir: string, path: string | null) {
  const file = await inside(dir, path);
  if (!(await stat(file)).isFile()) throw failure("Not a file", 400);
  return { file, name: file.split(sep).pop() ?? "" };
}

async function archiveEntry(
  dir: string,
  query: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const { file, name } = await archiveAt(dir, query.get("path"));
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
}

async function extract(
  dir: string,
  query: URLSearchParams,
  response: ServerResponse,
  viewer: string,
) {
  const { file, name } = await archiveAt(dir, query.get("path"));
  const to = query.get("to");
  const job = query.get("job") ?? "";
  if ((to !== "new" && to !== "here") || !JOB.test(job))
    throw failure("Invalid request", 400);
  const beside = dirname(file);
  let folder: string | undefined;
  let into = beside;
  if (to === "new") {
    folder = await freeIn(beside, await stemOf(name));
    into = join(beside, folder);
    await mkdir(into, { mode: 0o770 });
  }
  const clash = query.get("clash") === "replace" ? "replace" : "keep";
  await streamExtract(
    response,
    async (signal, progress) => {
      try {
        return {
          ...(await extractArchive(file, name, into, clash, signal, progress)),
          ...(folder ? { folder } : {}),
        };
      } catch (error) {
        // An archive that could not be read leaves no empty folder behind;
        // one with files in it (a later failure, a cancel) stays.
        if (folder) await rmdir(into).catch(() => {});
        throw error;
      }
    },
    jobs,
    `${viewer}:${job}`,
  );
}

function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(value));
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
  const you = await access(relay, request.headers.authorization);
  if (route === "GET /buzz-files/folders") {
    const channel = query.get("channel");
    const list = (await registry())
      .filter((f) => f.community === community)
      .filter((f) => !channel || f.channel === channel)
      .flatMap((f) => {
        const membership = you.channels.get(f.channel);
        return membership
          ? [
              {
                name: f.name,
                channel: f.channel,
                owner: f.owner ?? null,
                writable: writable(membership),
              },
            ]
          : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    send(response, 200, { folders: list });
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
      send(response, 200, await upload(dir, query, request));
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
      send(response, 200, await remove(dir, query.get("path")));
      return true;
    case "GET /buzz-files/folder/archive/list": {
      const { file, name } = await archiveAt(dir, query.get("path"));
      send(response, 200, await listArchive(file, name));
      return true;
    }
    case "GET /buzz-files/folder/archive/entry":
      await archiveEntry(dir, query, request, response);
      return true;
    case "GET /buzz-files/folder/archive/clashes": {
      const { file, name } = await archiveAt(dir, query.get("path"));
      send(response, 200, await clashes(file, name, dirname(file)));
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
